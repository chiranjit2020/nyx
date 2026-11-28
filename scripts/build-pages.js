// Builds index.html (the GitHub Pages site) from docs.html.
// docs.html is written as a page body; this wraps it in a full HTML document.
// Run: npm run build:pages
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(root, "docs.html"), "utf8");

// Everything before the icon sprite (title, meta, fonts, styles) belongs in <head>
const split = src.indexOf('<svg width="0"');
if (split < 0) throw new Error("Could not find the icon sprite in docs.html");
const head = src.slice(0, split).trim();
const body = src.slice(split).trim();

const html = `<!doctype html>
<!-- Generated from docs.html by scripts/build-pages.js. Edit docs.html, then run: npm run build:pages -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="description" content="Nyx: friendly JavaScript for everyone. A beginner-friendly library inspired by jQuery, with plain-English error messages.">
<style>
  :root { color-scheme: light; padding-top: env(safe-area-inset-top, 0px); padding-bottom: env(safe-area-inset-bottom, 0px); }
  body { margin: 0; font: 14px/1.5 system-ui, sans-serif; }
  img { max-width: 100%; }
  [hidden] { display: none !important; }
</style>
${head}
</head>
<body>
${body}
</body>
</html>
`;

fs.writeFileSync(path.join(root, "index.html"), html);
console.log("Built index.html (" + Math.round(html.length / 1024) + " KB)");
