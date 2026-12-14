import type { Metadata, Viewport } from "next";
import { fontClasses } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  // Absolute base for canonical and social links. Vercel sets VERCEL_PROJECT_PRODUCTION_URL; override with NEXT_PUBLIC_SITE_URL.
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ??
      (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000"),
  ),
  title: {
    default: "ZIVAN | Silver and Fashion Jewelry",
    template: "%s | ZIVAN",
  },
  description:
    "925 sterling silver and fashion jewelry, designed to be worn every day. Cash on delivery across Pakistan.",
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={fontClasses}>
      <body className="flex min-h-dvh flex-col">{children}</body>
    </html>
  );
}
