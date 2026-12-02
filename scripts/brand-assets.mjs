// Builds derived brand assets from the extracted logo parts in public/brand.
// Temporary until the client supplies vector (SVG) logo files.
import sharp from "sharp";

const dir = "public/brand";

// White wordmark for dark backgrounds: keep the alpha, paint every pixel white.
const { data, info } = await sharp(`${dir}/zivan-wordmark.png`)
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });
for (let i = 0; i < data.length; i += 4) {
  data[i] = 255;
  data[i + 1] = 255;
  data[i + 2] = 255;
}
await sharp(data, { raw: info }).png().toFile(`${dir}/zivan-wordmark-white.png`);

// App icon: gold diamond centred on white.
const diamond = await sharp(`${dir}/zivan-diamond.png`)
  .resize(400, 400, { fit: "inside" })
  .toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: "#ffffff" } })
  .composite([{ input: diamond, gravity: "center" }])
  .png()
  .toFile("src/app/icon.png");

// Apple touch icon.
await sharp("src/app/icon.png").resize(180, 180).toFile("src/app/apple-icon.png");

console.log("brand assets written");
