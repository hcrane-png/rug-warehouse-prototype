import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";

const PAGE_ID = "1e94b7cd-2f0a-80d2-971f-dd611146ca29";
const COLLECTION_ID = "1e94b7cd-2f0a-803e-b439-000b84628abf";
const COLLECTION_VIEW_ID = "1e94b7cd-2f0a-806d-a51c-000cdf6684b1";
const SPACE_ID = "75cd4f42-7332-4f1e-9238-f9b23d667bb0";
const ENDPOINT = "https://rayvisuals.notion.site/api/v3/queryCollection";

const PROPERTY_IDS = {
  title: "title",
  size: "LEi<",
  year: "Zp[X",
  country: "dJ}?",
  style: "UL>>",
  material: "KJb|",
  price: "nhQB",
  sold: "S:]=",
  images: "hSj{",
};

const requestBody = {
  clientType: "notion_app",
  collectionView: {
    id: COLLECTION_VIEW_ID,
    spaceId: SPACE_ID,
  },
  source: {
    type: "collection",
    id: COLLECTION_ID,
    spaceId: SPACE_ID,
  },
  loader: {
    userTimeZone: "America/Denver",
    archiveStatus: "NON_ARCHIVED",
    searchQuery: "",
    sort: [
      { property: PROPERTY_IDS.size, direction: "ascending" },
      { property: PROPERTY_IDS.title, direction: "ascending" },
    ],
    filter: {
      operator: "and",
      filters: [
        {
          filter: {
            value: { type: "exact", value: false },
            operator: "checkbox_is",
          },
          property: PROPERTY_IDS.sold,
        },
      ],
    },
    reducers: {
      collection_group_results: {
        type: "results",
        limit: 500,
      },
    },
  },
};

function extractText(value) {
  if (!Array.isArray(value)) return "";

  const parts = [];
  const walk = (node) => {
    if (typeof node === "string") {
      parts.push(node);
      return;
    }

    if (Array.isArray(node)) {
      for (const child of node) walk(child);
    }
  };

  walk(value);
  return parts
    .join("")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parsePrice(text) {
  const cleaned = text.replace(/[^0-9.]/g, "");
  if (!cleaned) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

function downloadUrl(url) {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes("dropbox.com")) {
      parsed.searchParams.set("dl", "1");
      return parsed.toString();
    }
  } catch {}
  return url;
}

function assetName(id) {
  const safeId = String(id || "rug")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `rug-${safeId || "item"}.jpg`;
}

function shortRecordId(blockId) {
  return String(blockId || "")
    .replace(/[^a-z0-9]/gi, "")
    .slice(-12)
    .toLowerCase();
}

function duplicateIds(rugs) {
  const counts = new Map();
  for (const rug of rugs) counts.set(rug.id, (counts.get(rug.id) || 0) + 1);
  return new Set([...counts].filter(([, count]) => count > 1).map(([id]) => id));
}

function assetNameForRecord(rug, duplicates) {
  if (!duplicates.has(rug.id)) return assetName(rug.id);

  const base = assetName(rug.id).replace(/\.jpg$/, "");
  const suffix = shortRecordId(rug.notionBlockId);
  return `${base}-${suffix || "duplicate"}.jpg`;
}

function localThumbnail(rug, duplicates) {
  const name = assetNameForRecord(rug, duplicates);
  const path = new URL(`../assets/${name}`, import.meta.url);
  return existsSync(path) ? `assets/${name}` : "";
}

function readRecord(block) {
  const props = block.properties ?? {};
  const title = extractText(props[PROPERTY_IDS.title]);
  const imageUrl = extractText(props[PROPERTY_IDS.images]);
  const priceText = extractText(props[PROPERTY_IDS.price]);
  const soldText = extractText(props[PROPERTY_IDS.sold]).toLowerCase();

  return {
    id: title || block.id,
    notionBlockId: block.id,
    size: extractText(props[PROPERTY_IDS.size]),
    country: extractText(props[PROPERTY_IDS.country]),
    year: extractText(props[PROPERTY_IDS.year]),
    style: extractText(props[PROPERTY_IDS.style]),
    material: extractText(props[PROPERTY_IDS.material]),
    price: parsePrice(priceText),
    sold: ["yes", "true", "1", "checked"].includes(soldText),
    imageUrl,
    downloadUrl: downloadUrl(imageUrl),
    thumbnail: "",
  };
}

function sortRugs(a, b) {
  const sizeOrder = ["5 x 7", "6 x 9", "8 x 10", "9 x 12", "10 x 14"];
  const sizeCompare = sizeOrder.indexOf(a.size) - sizeOrder.indexOf(b.size);
  if (sizeCompare !== 0) return sizeCompare;

  return a.id.localeCompare(b.id, undefined, { numeric: true, sensitivity: "base" });
}

function summarize(rugs) {
  const priced = rugs.filter((rug) => Number.isFinite(rug.price));
  return {
    total: rugs.length,
    priced: priced.length,
    missingPrice: rugs.length - priced.length,
    sizes: Object.fromEntries(
      ["5 x 7", "6 x 9", "8 x 10", "9 x 12", "10 x 14"].map((size) => [
        size,
        rugs.filter((rug) => rug.size === size).length,
      ]),
    ),
    priceMin: priced.length ? Math.min(...priced.map((rug) => rug.price)) : null,
    priceMax: priced.length ? Math.max(...priced.map((rug) => rug.price)) : null,
  };
}

const response = await fetch(ENDPOINT, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "x-notion-space-id": SPACE_ID,
  },
  body: JSON.stringify(requestBody),
});

if (!response.ok) {
  throw new Error(`Notion query failed: ${response.status} ${response.statusText}`);
}

const payload = await response.json();
const blocks = payload.recordMap?.block ?? {};
const rugs = Object.values(blocks)
  .map((entry) => entry?.value?.value)
  .filter((block) => block?.type === "page" && block.parent_id === COLLECTION_ID)
  .map(readRecord)
  .filter((rug) => rug.id)
  .sort(sortRugs);
const duplicates = duplicateIds(rugs);
const rugsWithThumbnails = rugs.map((rug) => ({
  ...rug,
  thumbnail: localThumbnail(rug, duplicates),
}));

const data = {
  source: {
    pageId: PAGE_ID,
    collectionId: COLLECTION_ID,
    collectionViewId: COLLECTION_VIEW_ID,
    fetchedAt: new Date().toISOString(),
    originalUrl: "https://rayvisuals.notion.site/rugdatabase?v=2c04b7cd2f0a800e8240000c6de2b0da",
  },
  summary: summarize(rugsWithThumbnails),
  rugs: rugsWithThumbnails,
};

await mkdir(new URL("../data/", import.meta.url), { recursive: true });
await writeFile(
  new URL("../data/rugs.js", import.meta.url),
  `window.RUG_DATA = ${JSON.stringify(data, null, 2)};\n`,
);

console.log(`Wrote ${rugs.length} rugs to data/rugs.js`);
