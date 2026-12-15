import { fileURLToPath } from "node:url";
import { renderAsync } from "@resvg/resvg-js";
import sharp from "sharp";

const font = {
  loadSystemFonts: false,
  fontFiles: [
    fileURLToPath(new URL("./pdf-fonts/LiberationSans-Regular.ttf", import.meta.url)),
    fileURLToPath(new URL("./pdf-fonts/LiberationSans-Bold.ttf", import.meta.url)),
  ],
};

export async function renderReportJpeg(svg) {
  const image = await renderAsync(svg, { font });
  const { width, height } = image;
  const bytes = await sharp(image.pixels, { raw: { width, height, channels: 4 } })
    .jpeg({ quality: 94 })
    .toBuffer();
  return { bytes, width, height };
}
