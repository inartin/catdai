import assert from "node:assert/strict";
import sharp from "sharp";
import { renderReportJpeg } from "../src/lib/report-svg.mjs";
import { pdf } from "../src/theme/runtime.mjs";

async function renderGlyph(glyph, weight) {
  const { bytes } = await renderReportJpeg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64">
      <rect width="64" height="64" fill="white"/>
      <text x="8" y="44" font-family="${pdf.reportFont}" font-size="38" font-weight="${weight}">${glyph}</text>
    </svg>`,
  );
  const pixels = await sharp(bytes).greyscale().raw().toBuffer();
  assert(pixels.some((value) => value < 128), `${glyph} at weight ${weight} should be visible`);
  return pixels;
}

for (const weight of [400, 700]) {
  assert(!(await renderGlyph("ș", weight)).equals(await renderGlyph("s", weight)), "Romanian comma below should render");
  assert(!(await renderGlyph("я", weight)).equals(await renderGlyph("ж", weight)), "Cyrillic glyphs should be distinct");
}
assert(!(await renderGlyph("ș", 400)).equals(await renderGlyph("ș", 700)), "Regular and bold should render differently");
