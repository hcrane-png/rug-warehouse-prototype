# Rug Warehouse Prototype

Static prototype for turning the public Notion rug database into a browsable catalog.

Live site: https://hcrane-png.github.io/rug-warehouse-prototype/

Open `index.html` in a browser, or run a simple local server from this folder:

```bash
python3 -m http.server 8080
```

Refresh the data from Notion:

```bash
node scripts/fetch-notion-data.mjs
```

Extract real thumbnails from Dropbox zips:

```bash
node scripts/sync-thumbnails.mjs --limit 3
node scripts/sync-thumbnails.mjs --id 299
```

Use `--all` only when you actually want to download every Dropbox folder zip.

Notes:

- The Notion database stores image links as Dropbox folder URLs, not direct image URLs.
- `assets/rug-299.jpg` is a real sample thumbnail extracted from rug 299's Dropbox zip.
- The rest of the thumbnails are structured placeholders until Dropbox folders are synced with `scripts/sync-thumbnails.mjs` or replaced by direct image URLs.
