import type { Metadata } from "next";
import { SilverRateForm } from "@/components/admin/silver-rate-form";
import { recentRates, silverRatePieces } from "@/lib/admin/silver";
import { formatPKR } from "@/lib/money";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Silver rate" };

const when = new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" });

export default async function SilverRatePage() {
  await requireStaff("silver.set");
  const [rates, pieces] = await Promise.all([recentRates(), silverRatePieces()]);
  const current = rates[0];
  return (
    <>
      <h1 className="font-display text-3xl">Silver rate</h1>
      <p className="mt-2 max-w-prose text-sm text-stone">
        {pieces} {pieces === 1 ? "piece follows" : "pieces follow"} the silver rate. Saving a new rate reprices them on the shop at once.
        Orders already placed keep the price they were placed at.
      </p>
      <div className="mt-8 grid gap-8 lg:grid-cols-2">
        <div className="border border-line bg-paper p-5 sm:p-6">
          <p className="text-sm text-stone">Current rate</p>
          <p className="mt-1 font-display text-4xl">{current ? `${formatPKR(current.ratePaisaPerGram)} a gram` : "Not set"}</p>
          {current && (
            <p className="mt-1 text-xs text-stone">
              Set by {current.setBy.name}, {when.format(current.createdAt)}
            </p>
          )}
          <div className="mt-6">
            <SilverRateForm />
          </div>
        </div>
        {rates.length > 0 && (
          <section aria-labelledby="history" className="border border-line bg-paper p-5 sm:p-6">
            <h2 id="history" className="font-display text-2xl">Recent rates</h2>
            <table className="mt-4 w-full text-sm">
              <thead className="sr-only">
                <tr><th>When</th><th>Rate a gram</th><th>Set by</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rates.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 text-stone">{when.format(r.createdAt)}</td>
                    <td className="py-2">{formatPKR(r.ratePaisaPerGram)}</td>
                    <td className="py-2 text-stone">{r.setBy.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>
    </>
  );
}
