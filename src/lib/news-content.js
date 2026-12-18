import sanitizeHtml from "sanitize-html";

const allowedTags = [
  ...sanitizeHtml.defaults.allowedTags,
  "h1",
  "h2",
  "h3",
  "img",
  "u",
];

const allowedImageSizes = new Set(["small", "medium", "large", "full"]);
const allowedImageAlignments = new Set(["left", "center", "right"]);

function normalizePositiveInteger(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? String(parsed) : "";
}

function normalizeImageSize(value) {
  return allowedImageSizes.has(value) ? value : "full";
}

function normalizeImageAlign(value) {
  return allowedImageAlignments.has(value) ? value : "center";
}

export function sanitizeNewsHtml(value) {
  return sanitizeHtml(String(value || "").replace(/\u00a0/g, " "), {
    allowedTags,
    allowedAttributes: {
      a: ["href", "target", "rel"],
      ol: ["start"],
      li: ["value", "data-value"],
      img: ["src", "alt", "title", "data-size", "data-align"],
      span: [{ name: "aria-hidden", values: ["true"] }],
      table: [{ name: "role", values: ["table"] }, "aria-label"],
      thead: [{ name: "role", values: ["rowgroup"] }],
      tbody: [{ name: "role", values: ["rowgroup"] }],
      tr: [{ name: "role", values: ["row"] }],
      th: [{ name: "role", values: ["columnheader", "rowheader"] }, { name: "scope", values: ["col", "row"] }],
      td: [{ name: "role", values: ["cell"] }],
    },
    allowedClasses: {
      div: ["cd-table", "cd-table-w17", "cd-table-w24", "cd-table-w26", "cd-table-w32", "cd-table-w36", "cd-table-w52"],
      td: ["cd-key-value"],
      span: ["cd-mobile-label", "cd-cell-note", "cd-value"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    allowedSchemesByTag: {
      img: ["http", "https"],
    },
    transformTags: {
      a: sanitizeHtml.simpleTransform("a", {
        rel: "noreferrer noopener",
        target: "_blank",
      }),
      ol(tagName, attribs) {
        const start = normalizePositiveInteger(attribs.start);
        return { tagName, attribs: start && start !== "1" ? { ...attribs, start } : {} };
      },
      li(tagName, attribs) {
        const value = normalizePositiveInteger(attribs.value || attribs["data-value"]);
        return { tagName, attribs: value ? { value, "data-value": value } : {} };
      },
      img(tagName, attribs) {
        const size = normalizeImageSize(attribs["data-size"]);
        const align = normalizeImageAlign(attribs["data-align"]);
        const nextAttribs = { ...attribs };

        if (size === "full") {
          delete nextAttribs["data-size"];
        } else {
          nextAttribs["data-size"] = size;
        }

        if (align === "center") {
          delete nextAttribs["data-align"];
        } else {
          nextAttribs["data-align"] = align;
        }

        return { tagName, attribs: nextAttribs };
      },
    },
  });
}

export function getTextFromNewsHtml(value) {
  return sanitizeHtml(String(value || ""), {
    allowedTags: [],
    allowedAttributes: {},
  })
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeNewsPayload(body) {
  const normalizeText = (value) => String(value || "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  const title = normalizeText(body?.title).slice(0, 180);
  const description = sanitizeNewsHtml(body?.description);
  const coverImageUrl = normalizeText(body?.cover_image_url).slice(0, 1000);

  if (!title) return { error: "Title is required." };
  if (!getTextFromNewsHtml(description) && !/<img\b/i.test(description)) return { error: "Description is required." };

  const payload = { title, description, cover_image_url: coverImageUrl || null };
  if (body.title_ru !== undefined || body.description_ru !== undefined) {
    const russianTitle = normalizeText(body.title_ru).slice(0, 180);
    const russianDescription = sanitizeNewsHtml(body.description_ru);
    const hasRussianText = Boolean(getTextFromNewsHtml(russianDescription));
    if (Boolean(russianTitle) !== hasRussianText) {
      return { error: "Provide both the Russian title and article text." };
    }
    payload.title_ru = russianTitle || null;
    payload.description_ru = hasRussianText ? russianDescription : null;
  }
  return { payload };
}

export function getNewsExcerpt(value) {
  let lead = "";
  let shortLead = "";
  sanitizeHtml(String(value || "").replace(/<br\s*\/?>/gi, " "), {
    allowedTags: ["p"],
    allowedAttributes: {},
    exclusiveFilter({ text }) {
      const paragraph = text.replace(/\s+/g, " ").trim();
      if (paragraph !== paragraph.toUpperCase()) {
        if (!shortLead) shortLead = paragraph;
        if (!lead && paragraph.length >= 40) lead = paragraph;
      }
      return false;
    },
  });

  const excerpt = lead || shortLead || getTextFromNewsHtml(value);
  if ([...excerpt].length <= 160) return excerpt;

  const completeWords = excerpt.match(/^.{1,159}(?=\s)/u)?.[0];
  return `${completeWords || [...excerpt].slice(0, 159).join("")}…`;
}
