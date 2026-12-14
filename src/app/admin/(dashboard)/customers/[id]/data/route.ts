import { CustomerError, customerDataExport } from "@/lib/admin/customers";
import { can } from "@/lib/staff/roles";
import { getStaff } from "@/lib/staff/session";

/**
 * A copy of everything the shop holds about one customer (a data request), as a JSON file.
 * Owner only; every download is audited. Status codes, not redirects.
 */

const ID = /^[a-z0-9]{10,40}$/;
const plain = (body: string, status: number) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });

export async function GET(_request: Request, { params }: RouteContext<"/admin/customers/[id]/data">) {
  const staff = await getStaff();
  if (!staff || !staff.twoFactorEnabled) return plain("Sign in to download customer data.", 401);
  if (!can(staff.role, "customers.privacy")) return plain("Your role cannot do this.", 403);
  const { id } = await params;
  if (!ID.test(id)) return plain("No such customer.", 404);
  let data;
  try {
    data = await customerDataExport(staff, id);
  } catch (error) {
    if (error instanceof CustomerError) return plain("No such customer.", 404);
    throw error;
  }
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="zivan-customer-data-${id}.json"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
