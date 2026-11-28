const { JSDOM } = require("jsdom");
const http = require("http");
const fs = require("fs");
const path = require("path");
const root = process.argv[2];

const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { "Content-Type": "text/html" }); return res.end("nope"); }
    const type = file.endsWith(".json") ? "application/json" : file.endsWith(".js") ? "text/javascript" : "text/html";
    res.writeHead(200, { "Content-Type": type }); res.end(data);
  });
});

server.listen(0, async () => {
  const base = `http://localhost:${server.address().port}/`;
  const html = fs.readFileSync(path.join(root, "docs.html"), "utf8");
  const errors = [];
  const vc = new (require("jsdom").VirtualConsole)();
  vc.on("jsdomError", (e) => errors.push("jsdomError: " + e.message));
  vc.on("error", (...a) => errors.push("console.error: " + a.join(" ")));
  const dom = new JSDOM(`<!doctype html><html><head></head><body>${html}</body></html>`, {
    url: base + "docs.html", runScripts: "dangerously", resources: "usable", pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.AbortController = AbortController; w.fetch = (u, i) => fetch(new URL(u, base).href, i); w.matchMedia = () => ({ matches: false }); },
  });
  const w = dom.window;
  await new Promise((r) => w.addEventListener("load", r));
  await new Promise((r) => setTimeout(r, 200));
  const d = w.document;
  console.log("nav links:", d.querySelectorAll("#nav a").length, "| visible pages:",
    [...d.querySelectorAll(".page")].filter((p) => w.getComputedStyle(p).display !== "none").map((p) => p.dataset.page).join(","));
  console.log("code blocks highlighted:", d.querySelectorAll(".code .code-bar").length, "| playgrounds:", d.querySelectorAll(".play-head").length);

  const plays = [...d.querySelectorAll("[data-play]")];
  for (const p of plays) {
    p.querySelector("[data-run]").click();
    await new Promise((r) => setTimeout(r, 400));
    const page = p.closest(".page").dataset.page;
    const out = [...p.querySelectorAll(".play-out li")].slice(1).map((li) => (li.className ? `[${li.className}] ` : "") + li.textContent).join(" | ");
    console.log(`${page.padEnd(10)} ${out || "(no output)"}`);
  }
  // click-through checks
  d.querySelector("#change").click(); console.log("start click ->", d.querySelector("#hello").textContent);
  const kol = [...d.querySelectorAll("#quiz li")].find((li) => li.textContent === "Kolkata"); kol.click(); console.log("quiz ->", d.querySelector("#answer").textContent);
  d.querySelector("#plus5").click(); await new Promise((r) => setTimeout(r, 20)); console.log("score ->", d.querySelector("#score").textContent);
  d.querySelector("#undo").click(); await new Promise((r) => setTimeout(r, 20)); console.log("undo ->", d.querySelector("#score").textContent);
  d.querySelector("#cart .remove").click(); await new Promise((r) => setTimeout(r, 100)); console.log("cart items ->", d.querySelectorAll("#cart li").length);
  w.location.hash = "#wordpress"; await new Promise((r) => setTimeout(r, 50));
  console.log("route ->", d.querySelector("#crumb").textContent, "| current nav:", d.querySelector('#nav a[aria-current="page"]')?.textContent.trim());
  const s = d.querySelector("#nav-search"); s.value = "nonce"; s.dispatchEvent(new w.Event("input"));
  console.log("search 'nonce' ->", [...d.querySelectorAll("#nav a")].map((a) => a.textContent.trim()).join(", "));
  s.value = "animatoin"; s.dispatchEvent(new w.Event("input"));
  console.log("search 'animatoin' ->", [...d.querySelectorAll("#nav a")].map((a) => a.textContent.trim()).join(", "));
  // typo in playground
  const ta = plays[0].querySelector("textarea"); ta.value = 'nyx("#hello").text("x"'; plays[0].querySelector("[data-run]").click();
  await new Promise((r) => setTimeout(r, 50)); console.log("syntax error ->", plays[0].querySelector(".play-out li.error")?.textContent);
  console.log("errors:", errors.filter((e) => !/Nyx:/.test(e)).length ? errors : "none");
  server.close(); process.exit(0);
});
