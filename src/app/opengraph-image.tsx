import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

/**
 * The share card used when a page has no photo of its own (WhatsApp, Instagram and Facebook link
 * previews): the diamond and the wordmark from the logo files on ivory, with a thin gold rule.
 * Built once at build time. The brand name is the logo image, never typed in a font.
 */
export const alt = "ZIVAN: 925 sterling silver and fashion jewelry";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// ImageResponse cannot read CSS variables: these mirror the Ivory and ZIVAN Gold tokens in globals.css.
const IVORY = "#f7f4ef";
const GOLD = "#a8997c";

const dataUrl = async (file: string) => `data:image/png;base64,${(await readFile(join(process.cwd(), "public/brand", file))).toString("base64")}`;

export default async function OpengraphImage() {
  const [diamond, wordmark] = await Promise.all([dataUrl("zivan-diamond.png"), dataUrl("zivan-wordmark.png")]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: IVORY }}>
        <img src={diamond} width={130} height={87} alt="" />
        <img src={wordmark} width={520} height={117} alt="" style={{ marginTop: 44 }} />
        <div style={{ width: 120, height: 2, background: GOLD, marginTop: 48 }} />
      </div>
    ),
    size,
  );
}
