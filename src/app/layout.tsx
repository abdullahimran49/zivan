import type { Metadata, Viewport } from "next";
import { isIndexable, siteUrl } from "@/lib/seo";
import { fontClasses } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  // Absolute base for canonical and social links (src/lib/seo.ts): NEXT_PUBLIC_SITE_URL, else Vercel's production domain.
  metadataBase: new URL(siteUrl()),
  title: {
    default: "ZIVAN | Silver and Fashion Jewelry",
    template: "%s | ZIVAN",
  },
  description:
    "925 sterling silver and fashion jewelry, designed to be worn every day. Cash on delivery across Pakistan.",
  // Link previews on WhatsApp, Instagram and Facebook. Pages with photos (products) set their own images.
  openGraph: { siteName: "ZIVAN", locale: "en_PK", type: "website" },
  twitter: { card: "summary_large_image" },
  // Preview and staging deployments are never indexed (robots.txt closes them too).
  ...(isIndexable() ? {} : { robots: { index: false, follow: false } }),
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
