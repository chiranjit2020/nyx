// Builds nyx.min.js (+ source map) from nyx.js and updates the CDN snippet's
// version and integrity hash in README.md and docs.html.
// Run: npm run build:min
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { minify } = require("terser");

const root = path.join(__dirname, "..");
const { version } = require("../package.json");
const src = fs.readFileSync(path.join(root, "nyx.js"), "utf8");

const fileVersion = (src.match(/version:\s*"([\d.]+)"|\.version\s*=\s*"([\d.]+)"/) || []).slice(1).find(Boolean);
if (fileVersion && fileVersion !== version) {
  throw new Error(`package.json says ${version} but nyx.js says ${fileVersion}. Make them match first.`);
}

const sri = (text) => "sha384-" + crypto.createHash("sha384").update(text, "utf8").digest("base64");

(async () => {
  const out = await minify({ "nyx.js": src }, {
    compress: { passes: 2 },
    mangle: true,
    format: { comments: false, preamble: `/*! Nyx v${version} | MIT | https://github.com/chiranjit2020/nyx */` },
    sourceMap: { filename: "nyx.min.js", url: "nyx.min.js.map" },
  });
  fs.writeFileSync(path.join(root, "nyx.min.js"), out.code + "\n");
  fs.writeFileSync(path.join(root, "nyx.min.js.map"), out.map);

  const min = fs.readFileSync(path.join(root, "nyx.min.js"), "utf8");
  const hashes = { "nyx.js": sri(src), "nyx.min.js": sri(min) };

  // Keep the CDN snippets in step: <script src=".../nyx@X.Y.Z/FILE" integrity="sha384-...">
  // (matches both real HTML and the &quot;-free escaped form shown in docs.html code blocks)
  const snippet = /((?:cdn\.jsdelivr\.net\/gh\/chiranjit2020\/nyx|unpkg\.com\/nyx-dom)@)[\w.-]+(\/(nyx(?:\.min)?\.js)"\s+integrity=")sha384-[A-Za-z0-9+/=]+/g;
  for (const file of ["README.md", "docs.html"]) {
    const p = path.join(root, file);
    const before = fs.readFileSync(p, "utf8");
    const after = before.replace(snippet, (_, a, b, name) => `${a}${version}${b}${hashes[name]}`);
    if (after !== before) fs.writeFileSync(p, after);
  }

  const kb = (n) => (n / 1024).toFixed(1) + " KB";
  const gz = require("zlib").gzipSync(min).length;
  console.log(`nyx.js      ${kb(Buffer.byteLength(src))}  ${hashes["nyx.js"]}`);
  console.log(`nyx.min.js  ${kb(Buffer.byteLength(min))} (${kb(gz)} gzipped)  ${hashes["nyx.min.js"]}`);
  console.log(`\nCDN (after tagging v${version}):`);
  console.log(`<script src="https://cdn.jsdelivr.net/gh/chiranjit2020/nyx@${version}/nyx.min.js"\n        integrity="${hashes["nyx.min.js"]}"\n        crossorigin="anonymous"></script>`);
})().catch((e) => { console.error(e); process.exit(1); });
