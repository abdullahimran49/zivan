import { Cormorant_Garamond, Jost } from "next/font/google";

/** The shop's two typefaces. Shared by the root layout and the global error page, which renders its own document. */
export const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  weight: ["300", "400", "500"],
  style: ["normal", "italic"],
  display: "swap",
});

export const jost = Jost({
  variable: "--font-jost",
  subsets: ["latin"],
  display: "swap",
});

export const fontClasses = `${cormorant.variable} ${jost.variable} antialiased`;
