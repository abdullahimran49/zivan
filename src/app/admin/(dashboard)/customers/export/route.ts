import { CustomerError, customersForExport } from "@/lib/admin/customers";
import { csvRupees, toCsv } from "@/lib/admin/csv";
import { allTags, successRate } from "@/lib/customers";
import { formatPkMobile } from "@/lib/pakistan";
import { can } from "@/lib/staff/roles";
import { getStaff } from "@/lib/staff/session";

/**
 * Every customer as a CSV file (Owner only: it holds phone numbers). Answered with a status code
 * rather than a redirect, since a download has no page to land on. Each download is audited.
 * Cells go through toCsv, which defuses spreadsheet formulas typed into names.
 */

const pkDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" });
const plain = (body: string, status: number) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" } });

export async function GET() {
  const staff = await getStaff();
  if (!staff || !staff.twoFactorEnabled) return plain("Sign in to download customers.", 401);
  if (!can(staff.role, "customers.privacy")) return plain("Your role cannot download customers.", 403);
  let rows;
  try {
    rows = await customersForExport(staff);
  } catch (error) {
    if (error instanceof CustomerError) return plain(error.message, 403);
    throw error;
  }
  const header = ["Name", "Mobile", "City", "Orders", "Delivered", "Refused", "Cancelled", "On the way", "Delivered (%)", "Spent (Rs)", "Last order", "Customer since", "Tags", "Cash on delivery"];
  const body = toCsv(
    header,
    rows.map((c) => {
      const rate = successRate(c);
      return [
        c.name,
        formatPkMobile(c.phone),
        c.city,
        c.orders,
        c.delivered,
        c.refused,
        c.cancelled,
        c.open,
        rate === null ? null : Math.round(rate * 100),
        csvRupees(c.spentMinor),
        c.lastOrderAt ? pkDate.format(c.lastOrderAt) : null,
        pkDate.format(c.createdAt),
        allTags(c, c.tags).join("; "),
        c.codBlocked ? "Off" : "Allowed",
      ];
    }),
  );
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="zivan-customers-${pkDate.format(new Date())}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
