import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { default: "Staff", template: "%s | ZIVAN staff" },
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** Everything under /admin is for staff only, never indexed. */
export default function AdminRoot({ children }: LayoutProps<"/admin">) {
  return <div className="flex min-h-dvh flex-1 flex-col bg-ivory text-ink">{children}</div>;
}
