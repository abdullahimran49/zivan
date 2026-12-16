import { TEMPLATE_HEADER, TEMPLATE_ROWS } from "@/lib/admin/bulk-import";
import { toCsv } from "@/lib/admin/csv";
import { can } from "@/lib/staff/roles";
import { getStaff } from "@/lib/staff/session";

/**
 * The bulk upload template: the columns the import reads and two example pieces. Answered with a
 * status code rather than a redirect, since a download has no page to land on.
 */
const plain = (body: string, status: number) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });

export async function GET() {
  const staff = await getStaff();
  if (!staff || !staff.twoFactorEnabled) return plain("Sign in to download the template.", 401);
  if (!can(staff.role, "catalog.edit")) return plain("Your role cannot add pieces.", 403);
  // toCsv starts with a byte-order mark, so Excel opens the file as UTF-8 (Urdu names stay readable).
  return new Response(toCsv(TEMPLATE_HEADER, TEMPLATE_ROWS), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="zivan-pieces-template.csv"', "Cache-Control": "private, no-store" },
  });
}
