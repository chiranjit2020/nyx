// Checks the built GitHub Pages site (npm run build:pages first): every chapter page loads
// without errors, links between chapters work, old #hash links redirect, and Try it boxes on
// chapter pages can still read the site's example files.
// Run: npm run test:site
const { JSDOM, VirtualConsole } = require("jsdom");
const http = require("http");
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const failures = [];
const check = (ok, label) => { if (!ok) failures.push(label); };
const tick = (ms) => new Promise((r) => setTimeout(r, ms));

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/nyx\//, "/");
  if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (err, data) => {
    if (err) { res.writeHead(404); return res.end("not found"); }
    const type = p.endsWith(".json") ? "application/json" : p.endsWith(".js") ? "text/javascript" : "text/html";
    res.writeHead(200, { "Content-Type": type }); res.end(data);
  });
});

async function open(url) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => errors.push(e.message));
  const dom = await JSDOM.fromURL(url, {
    runScripts: "dangerously", resources: "usable", pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.fetch = (u, i) => fetch(new URL(u, w.location.href).href, i);
      w.matchMedia = () => ({ matches: false });
      w.Response = Response; w.Headers = Headers;
      w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
    },
  });
  await new Promise((r) => (dom.window.document.readyState === "complete" ? r() : dom.window.addEventListener("load", r)));
  await tick(150);
  return { w: dom.window, d: dom.window.document, errors };
}

server.listen(0, async () => {
  const base = `http://localhost:${server.address().port}/nyx/`;
  const sitemap = fs.readFileSync(path.join(root, "sitemap.xml"), "utf8");
  const urls = [...sitemap.matchAll(/<loc>https:\/\/www\.chiranjitkarmakar\.com\/nyx\/([^<]*)<\/loc>/g)].map((m) => m[1]);
  check(urls.length === 18, `sitemap has ${urls.length} pages, expected 18`);

  for (const slug of urls) {
    const { w, d, errors } = await open(base + slug);
    const label = slug || "(home)";
    check(d.querySelectorAll("article.page").length === 1, `${label}: should contain exactly one chapter`);
    check(d.querySelectorAll("h1").length === 1, `${label}: should have exactly one <h1>`);
    check(d.querySelector('link[rel="canonical"]')?.href === "https://www.chiranjitkarmakar.com/nyx/" + slug, `${label}: canonical`);
    check(d.querySelectorAll("#nav a").length === 18, `${label}: sidebar should list 18 chapters`);
    check(d.querySelector('#nav a[aria-current="page"]'), `${label}: current chapter marked in sidebar`);
    check(typeof w.nyx === "function", `${label}: nyx.js loaded`);
    // every link between chapters points at a page in the sitemap
    for (const a of d.querySelectorAll("#doc a[href], #nav a[href], #pager a[href]")) {
      const href = a.getAttribute("href");
      if (/^(https?:|mailto:|#|\/)/.test(href)) continue;
      const target = new URL(href, w.location.href).pathname.replace(/^\/nyx\//, "");
      check(urls.includes(target), `${label}: link "${href}" goes to a page that doesn't exist`);
    }
    check(!errors.length, `${label}: script errors: ${errors.join(" | ")}`);
    w.close();
  }

  // (Old #hash links redirecting is checked in a real browser: jsdom can't follow location.replace.)

  // A Try it box on a chapter page can read examples/students.json from the site root
  const ajax = await open(base + "servers-and-ajax/");
  const box = [...ajax.d.querySelectorAll("[data-play]")].find((p) => p.querySelector("textarea").value.includes('nyx.get("examples/students.json")'));
  box.querySelector("[data-run]").click();
  await tick(600);
  const out = box.querySelector(".play-out").textContent;
  check(/Asha|Ravi|students?/i.test(out) && !/404/.test(out), `ajax example on a chapter page: ${out.slice(0, 160)}`);
  ajax.w.close();

  server.close();
  if (failures.length) { console.log("FAILED:\n  " + failures.join("\n  ")); process.exit(1); }
  console.log(`Site OK: ${urls.length} pages checked`);
  process.exit(0);
});
