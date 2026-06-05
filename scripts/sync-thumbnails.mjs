import { createWriteStream } from "node:fs";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);
const ROOT = new URL("../", import.meta.url);
const DATA_FILE = new URL("../data/rugs.js", import.meta.url);
const ASSET_DIR = new URL("../assets/", import.meta.url);

function parseArgs(argv) {
  const args = {
    all: false,
    ids: new Set(),
    limit: 3,
    force: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--all") args.all = true;
    else if (arg === "--force") args.force = true;
    else if (arg === "--id") args.ids.add(argv[++i]);
    else if (arg === "--limit") args.limit = Number(argv[++i]);
  }

  return args;
}

function readDataScript(text) {
  const match = text.match(/^window\.RUG_DATA = ([\s\S]*);\s*$/);
  if (!match) throw new Error("Could not parse data/rugs.js");
  return JSON.parse(match[1]);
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

async function pathExists(path) {
  try {
    await readFile(path);
    return true;
  } catch {
    return false;
  }
}

async function download(url, destination) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Download failed: ${response.status} ${response.statusText}`);
  }
  await pipeline(response.body, createWriteStream(destination));
}

async function firstImage(zipPath) {
  const { stdout } = await execFileAsync("unzip", ["-Z1", zipPath]);
  return stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /\.(jpe?g|png|webp)$/i.test(line))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .at(0);
}

async function extractImageStream(zipPath, imageName, destination) {
  await execFileAsync("sh", ["-c", `unzip -p "$1" "$2" > "$3"`, "sh", zipPath, imageName, destination]);
  await execFileAsync("sips", ["-Z", "1200", destination]);
}

const args = parseArgs(process.argv.slice(2));
const data = readDataScript(await readFile(DATA_FILE, "utf8"));
const duplicates = duplicateIds(data.rugs);
const candidates = data.rugs.filter((rug) => {
  if (!rug.downloadUrl) return false;
  if (args.ids.size) return args.ids.has(rug.id);
  return true;
});
const selected = args.all || args.ids.size ? candidates : candidates.slice(0, args.limit || 3);

await mkdir(ASSET_DIR, { recursive: true });

console.log(`Preparing ${selected.length} thumbnail${selected.length === 1 ? "" : "s"}.`);
console.log("Run with --all only if you expect a large Dropbox download.");

const results = {
  written: 0,
  skipped: 0,
  failed: [],
};

for (const rug of selected) {
  const name = assetNameForRecord(rug, duplicates);
  const assetPath = fileURLToPath(new URL(`../assets/${name}`, import.meta.url));
  if (!args.force && (await pathExists(assetPath))) {
    console.log(`Skip ${rug.id}: thumbnail already exists`);
    results.skipped += 1;
    continue;
  }

  const tempDir = await mkdtemp(join(tmpdir(), "rug-zip-"));
  const zipPath = join(tempDir, `${name}.zip`);

  try {
    console.log(`Download ${rug.id}`);
    await download(rug.downloadUrl, zipPath);
    const imageName = await firstImage(zipPath);
    if (!imageName) {
      console.log(`No image found for ${rug.id}`);
      continue;
    }
    await extractImageStream(zipPath, imageName, assetPath);
    console.log(`Wrote assets/${name}`);
    results.written += 1;
  } catch (error) {
    console.log(`Failed ${rug.id}: ${error.message}`);
    results.failed.push({ id: rug.id, error: error.message });
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

console.log(
  `Finished. Wrote ${results.written}, skipped ${results.skipped}, failed ${results.failed.length}.`,
);
if (results.failed.length) {
  console.log(JSON.stringify(results.failed, null, 2));
}
console.log("Re-run `node scripts/fetch-notion-data.mjs` so data/rugs.js points to any new thumbnails.");
