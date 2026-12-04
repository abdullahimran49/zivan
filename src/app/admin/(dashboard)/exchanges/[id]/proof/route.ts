import { db } from "@/lib/db";
import { readPrivateFile } from "@/lib/media/private-files";
import { can } from "@/lib/staff/roles";
import { getStaff } from "@/lib/staff/session";

/**
 * A refund receipt. Private: signed-in staff with 2FA who manage orders only, answered with a
 * status code (not a redirect). The key comes from the database, never from the URL, and the
 * response is sandboxed and never cached.
 */
export async function GET(_request: Request, { params }: RouteContext<"/admin/exchanges/[id]/proof">) {
  const staff = await getStaff();
  if (!staff || !staff.twoFactorEnabled) return new Response("Sign in first.", { status: 401, headers: plain });
  if (!can(staff.role, "orders.manage")) return new Response("Not allowed.", { status: 403, headers: plain });
  const { id } = await params;
  if (!/^[a-z0-9]{10,40}$/.test(id)) return new Response("Not found.", { status: 404, headers: plain });
  const e = await db.exchange.findUnique({ where: { id }, select: { refundProof: true } });
  const body = e?.refundProof ? await readPrivateFile(e.refundProof) : null;
  if (!body) return new Response("Not found.", { status: 404, headers: plain });
  return new Response(Buffer.from(body), {
    headers: {
      "Content-Type": "image/webp",
      "Content-Disposition": `inline; filename="refund-receipt-${id}.webp"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; sandbox",
      "Referrer-Policy": "no-referrer",
    },
  });
}

const plain = { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" };
