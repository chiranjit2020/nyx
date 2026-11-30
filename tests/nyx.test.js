const { JSDOM } = require("jsdom");
const http = require("http");
const fs = require("fs");
let pass = 0, failN = 0;
const ok = (c, m) => { c ? pass++ : (failN++, console.log("FAIL:", m)); };

const server = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  let body = ""; req.on("data", d => body += d); req.on("end", () => {
    const send = (code, type, txt) => { res.writeHead(code, { "Content-Type": type }); res.end(txt); };
    if (u.pathname === "/students.json") return send(200, "application/json", JSON.stringify([{ name: "Asha" }, { name: "Ravi" }]));
    if (u.pathname === "/echo") return send(200, "application/json", JSON.stringify({ method: req.method, query: u.search, type: req.headers["content-type"] || "", body, nonce: req.headers["x-wp-nonce"] || "" }));
    if (u.pathname === "/page.html") return send(200, "text/html", "<html><body><div id='latest'><p>News!</p></div><p>other</p></body></html>");
    if (u.pathname === "/broken") return send(200, "application/json", "<br><b>Warning</b>: PHP notice {oops");
    if (u.pathname === "/html-instead") return send(200, "text/html", "<!doctype html><p>login</p>");
    if (u.pathname === "/boom") return send(500, "text/plain", "err");
    if (u.pathname === "/slow") return setTimeout(() => send(200, "application/json", "{}"), 300);
    if (u.pathname === "/wp-admin/admin-ajax.php") {
      const p = new URLSearchParams(body);
      if (p.get("action") === "like") return send(200, "application/json", JSON.stringify({ success: true, data: { likes: 5, got: p.get("post_id"), nonce: p.get("nonce"), tags: p.getAll("tags[]") } }));
      if (p.get("action") === "bad") return send(200, "application/json", JSON.stringify({ success: false, data: { message: "Not allowed" } }));
      if (p.get("action") === "expired") return send(403, "text/html", "-1");
      if (p.get("action") === "notice") return send(200, "text/html", '<br />\n<b>Warning</b>:  Undefined variable $post in <b>functions.php</b> on line <b>14</b><br />\n{"success":true,"data":1}');
      if (p.get("action") === "nodie") return send(200, "text/html", '{"likes":3}0');
      return send(400, "text/html", "0");
    }
    if (u.pathname === "/wp-json/wp/v2/nope") return send(404, "application/json", JSON.stringify({ code: "rest_no_route", message: "No route was found matching the URL and request method.", data: { status: 404 } }));
    if (u.pathname === "/wp-json/wp/v2/old") return send(403, "application/json", JSON.stringify({ code: "rest_cookie_invalid_nonce", message: "Cookie check failed", data: { status: 403 } }));
    if (u.pathname.startsWith("/wp-json/wp/v2/posts")) return send(200, "application/json", JSON.stringify({ path: u.pathname, q: u.search, nonce: req.headers["x-wp-nonce"] }));
    send(404, "text/html", "not found");
  });
});

server.listen(0, async () => {
  const port = server.address().port;
  const base = `http://localhost:${port}`;
  const dom = new JSDOM(`<!doctype html><body>
    <ul id="list"><li class="a">1</li><li class="b">2</li><li class="a">3</li></ul>
    <div id="box" style="display:flex">box</div><div id="hid" hidden>hidden</div>
    <form id="f" action="/echo" method="post"><input name="name" id="nm" value="Asha"><label for="nm">Name</label>
      <input name="email" value="bad"><input type="checkbox" name="agree" checked></form>
    <button id="btn" data-post="12" data-info='{"a":1}'>Like</button><div id="news"></div>
  </body>`, { url: base + "/", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  w.fetch = (u, i) => fetch(new URL(u, base).href, i);
  w.AbortController = AbortController;
  w.console = { info() {}, warn() {}, error() {}, log: console.log };
  w.eval(fs.readFileSync(process.argv[2], "utf8"));
  const nyx = w.nyx, msgs = [];
  nyx.listen(m => msgs.push(m));
  const last = () => msgs[msgs.length - 1] || {};

  while (w.document.readyState === "loading") await new Promise(r => setTimeout(r, 10));
  try {
    ok(nyx("li").count() === 3, "count");
    nyx("#lst"); ok(/#list/.test(last().hint), "typo hint " + last().hint);
    nyx("#a"); ok(/\.a/.test(last().hint), "class hint");
    nyx("#btn").on("clik", () => {}); ok(/click/.test(last().hint), "event hint");

    ok(nyx(".b").next().text() === "3", "next");
    ok(nyx(".b").prev().text() === "1", "prev");
    ok(nyx(".b").siblings().count() === 2, "siblings");
    ok(nyx(".b").parent().attr("id") === "list", "parent");
    ok(nyx(".b").closest("ul").is("#list"), "closest");
    ok(nyx("#list").children(".a").count() === 2, "children filter");
    ok(nyx("li").filter(".a").count() === 2 && nyx("li").not(".a").count() === 1, "filter/not");
    ok(nyx("li").not((item, i) => i === 0).text() === "23" && nyx("li").not(".nothing").count() === 3, "not with a function and no matches");
    ok(nyx("li").eq(-1).text() === "3" && nyx(".b").index() === 1, "eq/index");
    ok(nyx("li").parents("body").count() === 1, "parents");

    nyx("#list").append("<li>4</li>").prepend("<li>0</li>");
    ok(nyx("#list li").first().text() === "0" && nyx("#list li").last().text() === "4", "append/prepend");
    nyx(".b").before("<li id='bb'>b-</li>").after("<li id='ba'>b+</li>");
    ok(nyx(".b").prev().attr("id") === "bb" && nyx(".b").next().attr("id") === "ba", "before/after");
    ok(nyx("#btn").data("post") === 12 && nyx("#btn").data("info").a === 1, "data parse");
    ok(nyx("[name=agree]").value() === true, "checkbox value");
    nyx("body").append('<input type="file" id="pick"><input type="file" id="picks" multiple>');
    ok(nyx("#pick").value() === null && Array.isArray(nyx("#picks").value()) && nyx("#picks").value().length === 0, "file value");
    nyx("#pick").value(""); ok(nyx("#pick").value() === null, "file clear");

    nyx("#box").css({ borderRadius: 12, padding: 4, opacity: 0.5, fontWeight: 700, zIndex: 3 });
    const bs = nyx("#box").get().style;
    ok(bs.borderRadius === "12px" && bs.padding === "4px" && bs.opacity === "0.5" && bs.fontWeight === "700" && bs.zIndex === "3", "css numbers and units");
    nyx("#box").css({ borderRadius: "", padding: "", opacity: "", fontWeight: "", zIndex: "" });
    nyx("#box").hide(); ok(w.getComputedStyle(nyx("#box").get()).display === "none", "hide");
    nyx("#box").show(); ok(nyx("#box").get().style.display === "flex", "show restores flex");
    nyx("#hid").toggle(); ok(nyx("#hid").visible(), "toggle hidden attr");
    const heard = []; let hearing = true; nyx.listen((m) => { if (hearing) heard.push(m.message); });
    nyx("#hid").toggle("slow"); ok(!nyx("#hid").visible(), "toggle('slow') toggles instead of forcing show");
    nyx("#hid").show(400, () => {}); ok(nyx("#hid").visible(), "show(speed) still shows");
    ok(heard.length === 2 && heard.every((t) => t.includes("is instant")), "warns about speed arguments");
    hearing = false;

    let n = 0; const fn = () => n++;
    nyx("#btn").on("click", fn).trigger("click"); nyx("#btn").off("click", fn).trigger("click");
    ok(n === 1, "on/off " + n);
    let o = 0; nyx("#btn").once("click", () => o++); nyx("#btn").click().click(); ok(o === 1, "once");
    let d = ""; nyx("#list").on("click", "li", function (e, item) { d = item.text(); });
    nyx("#list li").last().trigger("click"); ok(d === "4", "delegation");
    let cd = null; nyx("#btn").on("cart:updated", e => cd = e.detail.count).trigger("cart:updated", { count: 3 }); ok(cd === 3, "custom event");

    const fd = nyx("#f").formData(); ok(fd.name === "Asha" && fd.agree === "on", "formData");

    const order = [];
    await nyx("#box").fadeOut().done(() => order.push("faded"));
    ok(!nyx("#box").visible() && order[0] === "faded", "fadeOut hides");
    await nyx("#box").fadeIn().wait("50ms").animate({ width: 120, opacity: 0.5 }).done();
    ok(nyx("#box").get().style.width === "120px" && nyx("#box").get().style.opacity === "0.5", "animate commits");
    await nyx("#box").animate({ borderRadius: 10, fontWeight: 600 }).done();
    ok(nyx("#box").get().style.borderRadius === "10px" && nyx("#box").get().style.fontWeight === "600", "animate units");
    nyx("#box").css({ borderRadius: "", fontWeight: "" });
    await nyx("#box").slideUp().done(); ok(!nyx("#box").visible(), "slideUp");
    await nyx("#box").slideToggle().done(); ok(nyx("#box").visible(), "slideToggle");
    // separate nyx() calls still queue on the same element
    const seq = [];
    nyx("#box").wait("40ms").done(() => seq.push(1));
    await nyx("#box").fadeOut().done(() => seq.push(2));
    ok(seq.join() === "1,2", "per-element queue " + seq);

    const r = await nyx("#btn").busy(nyx.wait("20ms").then(() => "x"));
    ok(r === "x" && !nyx("#btn").get().disabled && nyx("#btn").text() === "Like", "busy restores");

    const s = await nyx.get("/students.json"); ok(s.length === 2, "get json");
    const q = await nyx.get("/echo", { page: 2, tags: ["a", "b"] }); ok(q.query === "?page=2&tags%5B%5D=a&tags%5B%5D=b", "query " + q.query);
    const p = await nyx.post("/echo", { name: "A" }); ok(p.type.includes("json") && JSON.parse(p.body).name === "A", "post json");
    const sf = await nyx("#f").send(); ok(sf.method === "POST", "form send");
    try { await nyx.get("/studnets.json"); ok(false, "404 should throw"); } catch (e) { ok(e.status === 404 && /Nothing found/.test(e.message), "404 msg"); }
    try { await nyx.get("/broken"); ok(false, "broken"); } catch (e) { ok(/web page instead of data/.test(e.message) && /PHP/.test(e.hint), "html before json: " + e.message); }
    try { await nyx.get("/html-instead", null, { as: "json" }); ok(false, "html"); } catch (e) { ok(/web page instead/.test(e.message), "html instead: " + e.message); }
    try { await nyx.get("/boom", null, { retry: 1 }); ok(false, "500"); } catch (e) { ok(e.status === 500 && /WP_DEBUG/.test(e.hint), "500 hint"); }
    try { await nyx.get("http://localhost:1/x", null, { quiet: true }); ok(false, "net"); } catch (e) { ok(/couldn't reach/.test(e.message), "network " + e.message); }
    try { await nyx.get("/slow", null, { timeout: "50ms", quiet: true }); ok(false, "timeout"); } catch (e) { ok(/took longer/.test(e.message), "timeout " + e.message); }

    let first = "pending"; nyx.get("/slow", null, { latest: "s" }).then(() => first = "resolved", () => first = "rejected");
    const second = await nyx.get("/students.json", null, { latest: "s" }); await nyx.wait("400ms");
    ok(second.length === 2 && first === "pending", "latest ignores older: " + first);

    const c1 = await nyx.get("/echo", { c: 1 }, { cache: "1 minute" }); c1.method = "changed";
    const c2 = await nyx.get("/echo", { c: 1 }, { cache: "1 minute" }); ok(c2.method === "GET", "cache returns copy");

    await nyx("#news").load("/page.html #latest"); ok(nyx("#news p").text() === "News!", "load fragment");

    w.nyxWP = { ajaxUrl: "/wp-admin/admin-ajax.php", restUrl: base + "/wp-json/", nonce: "N1", restNonce: "R1" };
    const like = await nyx.wp.ajax("like", { post_id: 12, tags: ["x", "y"] });
    ok(like.likes === 5 && like.got === "12" && like.nonce === "N1" && like.tags.join() === "x,y", "wp.ajax " + JSON.stringify(like));
    try { await nyx.wp.ajax("missing"); ok(false, "missing"); } catch (e) { ok(/wp_ajax_missing/.test(e.hint || ""), "wp 0: " + e.message + " | " + e.hint); }
    try { await nyx.wp.ajax("bad"); ok(false, "bad"); } catch (e) { ok(e.message === "Not allowed", "wp error " + e.message); }
    try { await nyx.wp.ajax("expired"); ok(false, "expired"); } catch (e) { ok(e.status === 403, "wp -1 " + e.message); }
    const posts = await nyx.wp.posts({ per_page: 3 }); ok(posts.path === "/wp-json/wp/v2/posts" && posts.q === "?per_page=3" && posts.nonce === "R1", "wp rest " + JSON.stringify(posts));
    try { await nyx.wp.ajax("notice", {}, { quiet: true }); ok(false, "notice"); } catch (e) { ok(/web page instead of data/.test(e.message) && /Undefined variable \$post in functions\.php on line 14/.test(e.message) && !/success/.test(e.message), "wp notice: " + e.message); }
    try { await nyx.wp.ajax("nodie", {}, { quiet: true }); ok(false, "nodie"); } catch (e) { ok(/extra 0/.test(e.message) && /wp_send_json_success/.test(e.hint), "wp no die: " + e.message); }
    { // a form goes out as FormData with action + nonce added (jsdom's FormData can't cross into Node's fetch, so look at it here)
      const realFetch = w.fetch; let sent;
      w.fetch = (u, i) => { sent = i.body; return Promise.resolve(new Response('{"success":true,"data":"ok"}', { headers: { "Content-Type": "application/json" } })); };
      const up = await nyx.wp.ajax("upload", nyx("#f"));
      w.fetch = realFetch;
      ok(up === "ok" && sent instanceof w.FormData && sent.get("action") === "upload" && sent.get("nonce") === "N1" && sent.get("name") === "Asha", "wp.ajax form");
    }
    try { await nyx.wp.get("wp/v2/nope", null, { quiet: true }); ok(false, "nope"); } catch (e) { ok(/rest_no_route/.test(e.message) && /register_rest_route/.test(e.hint), "rest_no_route: " + e.message); }
    try { await nyx.wp.get("wp/v2/old", null, { quiet: true }); ok(false, "old"); } catch (e) { ok(/rest_cookie_invalid_nonce/.test(e.message) && /Reload/.test(e.hint), "rest nonce: " + e.message); }
    w.nyxWP.restUrl = base + "/index.php?rest_route=/";
    try { await nyx.wp.posts({ per_page: 1 }, { quiet: true }); ok(false, "rest_route"); } catch (e) { ok(/rest_route=\/wp\/v2\/posts&per_page=1/.test(e.url), "rest_route url " + e.url); }

    { // formatting
      ok(nyx.money(149999, "INR") === "₹1,49,999.00", "money inr " + nyx.money(149999, "INR"));
      ok(nyx.money("1,299.5", "usd") === "$1,299.50", "money from text " + nyx.money("1,299.5", "usd"));
      ok(nyx.money(499, "INR", { decimals: 0 }) === "₹499", "money decimals " + nyx.money(499, "INR", { decimals: 0 }));
      ok(nyx.money("₹500", "INR") === "" && /without symbols/.test(last().hint), "money bad text " + last().message);
      ok(nyx.money("", "INR") === "" && /empty text/.test(last().message), "money empty");
      nyx.money(5, "IRN"); ok(/not a currency code/.test(last().message) && /"INR"/.test(last().hint), "currency typo " + last().hint);
      ok(nyx.money(5, "Rs") === "₹5.00" && /"INR"/.test(last().message), "currency word " + last().message);
      ok(nyx.number(2500000, "short") === "2.5M" && nyx.number(0.256, "percent") === "25.6%", "number styles");
      nyx.number(5, "compact"); ok(/not a style/.test(last().message) && /"short"/.test(last().hint), "number style typo " + last().hint);
      ok(nyx.plural(1, "student") === "1 student" && nyx.plural(3, "student") === "3 students" && nyx.plural(0, "class") === "0 classes"
        && nyx.plural(2, "city") === "2 cities" && nyx.plural(2, "day") === "2 days" && nyx.plural(1500, "child", "children") === "1,500 children", "plural");
      ok(nyx.date("29/11/2026") === "" && /year-month-day/.test(last().hint), "date dd/mm rejected");
      ok(nyx.ago("someday") === "" && /can't read the date/.test(last().message), "ago bad date");
      nyx.locale = "en-IN";
      ok(nyx.date("2026-11-29") === "29 Nov 2026", "date local day " + nyx.date("2026-11-29"));
      ok(nyx.date("2026-11-29T15:45", "datetime").startsWith("29 Nov 2026") && /3:45/.test(nyx.date("2026-11-29T15:45", "time")), "datetime/time");
      nyx.date("2026-11-29", "full"); ok(/not a style/.test(last().message), "date style typo");
      ok(nyx.number(1234567) === "12,34,567", "locale grouping " + nyx.number(1234567));
      nyx.locale = undefined;
      ok(nyx.ago(Date.now() - nyx.time("3 hours")) === "3 hours ago" && nyx.ago(Date.now() - nyx.time("1 day")) === "yesterday", "ago");
    }
    { // remember / forget / state
      const tick = () => new Promise((r) => setTimeout(r, 0));
      nyx.remember("theme", "dark"); ok(nyx.remember("theme") === "dark" && w.localStorage.getItem("nyx:theme") === '"dark"', "remember text");
      nyx.remember("marks", [90, 80]); ok(nyx.remember("marks").join() === "90,80", "remember list");
      nyx.forget("theme"); ok(nyx.remember("theme") === undefined, "forget");
      nyx.remember(() => 1); ok(/needs a name/.test(last().message), "remember no name");
      nyx.remember("fn", () => 1); ok(/can't save a function/.test(last().message), "remember function");
      nyx.remember("el", nyx("#btn")); ok(/can't save a page element/.test(last().message) && /\.text\(\)/.test(last().hint), "remember element");
      const bad = nyx.state(0); ok(/needs an object/.test(last().message) && /count: 0/.test(last().hint) && typeof bad.watch === "function", "state number " + last().hint);
      nyx.state({ reset: false }); ok(/"reset" can't be a name/.test(last().message), "state reserved name");
      nyx.state({ a: 1 }, { remeber: "x" }); ok(/Did you mean "remember"/.test(last().hint), "state option typo");
      const list = nyx.state([1, 2, 3]);
      list.pop(); await tick(); list.undo(); await tick(); ok(list.toJSON().join() === "1,2,3", "array undo " + JSON.stringify(list.toJSON()));
      list.redo(); await tick(); ok(JSON.stringify(list.toJSON()) === "[1,2]", "array redo " + JSON.stringify(list.toJSON()));
      const game = nyx.state({ score: 0 }, { remember: "game" });
      let seen = [];
      const watcher = game.watch((g) => seen.push(g.score));
      game.score++; game.score += 5; await tick();
      ok(seen.join() === "0,6", "watch batches " + seen);
      ok(nyx.remember("game").score === 6, "state remembered");
      watcher.stop(); game.score = 10; await tick(); ok(seen.join() === "0,6", "watch stop");
      ok(game.canUndo() && game.undo() && game.score === 6, "undo");
      game.reset(); await tick(); ok(game.score === 0 && nyx.remember("game").score === 0, "reset");
      const again = nyx.state({ score: 0 }, { remember: "game" }); ok(again.score === 0, "state loads saved");
      nyx.forget("game");
    }
    { // search
      const cities = ["Kolkata", "Mumbai", "Delhi", "Bengalūru", "Howrah"];
      ok(nyx.search(cities, "kolkta").join() === "Kolkata", "search typo");
      ok(nyx.search(cities, "bengaluru").join() === "Bengalūru", "search accents");
      ok(nyx.search(cities, undefined).length === 5 && nyx.search(cities, "  ").length === 5, "search empty query");
      const people = [{ name: "Rahul Kumar", city: "Kolkata", address: { pin: "700001" } }, { name: "Asha Roy", city: "Howrah", address: { pin: "711101" } }];
      ok(nyx.search(people, "rahul kumr", ["name"]).length === 1, "search objects");
      ok(nyx.search(people, "711101", ["address.pin"])[0].name === "Asha Roy", "search nested path");
      ok(nyx.search(people, "howrah")[0].name === "Asha Roy", "search all fields");
      nyx.search(people, "x", ["nmae"]); ok(/no item in the list has a field called "nmae"/i.test(last().message) && /"name"/.test(last().hint), "search key typo " + last().hint);
      ok(nyx.search(people, "asha", "name").length === 1 && /\["name"\]/.test(last().message), "search key as text");
      ok(nyx.search(null, "x").length === 0 && /needs a list/.test(last().message), "search no list");
      nyx("body").append('<ul id="sl"><li>Kolkata</li><li>Mumbai</li><li>Howrah</li><li>Kolar</li></ul>');
      const hits = nyx("#sl li").search("kol");
      ok(hits.count() === 2 && hits.eq(0).text() === "Kolkata" && hits.eq(1).text() === "Kolar", "element search page order");
      ok(nyx("#sl li").search("").count() === 4, "element search empty");
      ok(nyx("#sl li").search("mumbay").text() === "Mumbai", "element search typo");
      nyx("#sl").remove();
      ok(nyx.closest("mumbay", cities) === "Mumbai" && nyx.closest("zzz", cities) === null, "closest");
    }
    { // helpers
      nyx.toast("Hi", "sucess"); ok(/not a toast type/.test(last().message) && /"success"/.test(last().hint), "toast type typo");
      ok(w.document.querySelector(".nyx-toast.success"), "toast falls back to the guess");
      ok((await nyx.copy(nyx("#btn"))) === false && /not an element/.test(last().message), "copy element");
      const key = (opts) => w.document.dispatchEvent(new w.KeyboardEvent("keydown", Object.assign({ bubbles: true }, opts)));
      let hits = 0;
      const sc = nyx.shortcut("control+k", () => hits++);
      key({ key: "k", ctrlKey: true }); ok(hits === 1, "shortcut control alias");
      sc.stop(); key({ key: "k", ctrlKey: true }); ok(hits === 1, "shortcut stop");
      const slash = nyx.shortcut("/", () => hits++);
      key({ key: "/" }); ok(hits === 2, "single key shortcut");
      const box = w.document.createElement("input"); w.document.body.appendChild(box); box.focus();
      key({ key: "/" }); ok(hits === 2, "single key ignored while typing");
      const escWhileTyping = nyx.shortcut("esc", () => hits += 10); key({ key: "Escape" }); ok(hits === 12, "esc works while typing"); escWhileTyping.stop(); hits = 2;
      box.remove(); slash.stop();
      const alt = nyx.shortcut("alt+k", () => hits++);
      key({ key: "˚", code: "KeyK", altKey: true }); ok(hits === 3, "alt shortcut by key position"); alt.stop();
      const esc = nyx.shortcut("esc", () => hits++); key({ key: "Escape" }); ok(hits === 4, "esc name"); esc.stop();
      nyx.shortcut("contrl+k", () => {}); ok(/not a key I know/.test(last().message) && /"control"|"ctrl"/.test(last().hint), "shortcut modifier typo " + last().hint);
      nyx.shortcut("mod+k"); ok(/needs a function/.test(last().message), "shortcut no fn");
      nyx("body").append('<div id="ch"></div>');
      nyx.chart("#ch", { Maths: 92, "Environmental Studies": 70 });
      const svg = w.document.querySelector("#ch svg");
      ok(svg && /Maths 92, Environmental Studies 70/.test(svg.getAttribute("aria-label")), "chart summary label");
      ok(+w.document.querySelector("#ch rect").getAttribute("x") > 96, "chart room for long labels");
      nyx.chart("#ch", { Maths: "92" }); ok(/not a number/.test(last().message) && /Number\(/.test(last().hint), "chart text value");
      nyx("#ch").remove();
      const seen = [];
      const net = nyx.online((on) => seen.push(on));
      w.dispatchEvent(new w.Event("offline")); net.stop(); w.dispatchEvent(new w.Event("online"));
      ok(seen.length === 2 && seen[1] === false, "online + stop " + seen);
      nyx("#btn").appear(); ok(/needs a function/.test(last().message), "appear no fn");
    }
    { // plain-English JavaScript errors, listen().stop()
      const ex = (msg) => (nyx.explain(new Error(msg)) || {}).message || "";
      ok(/"totl" doesn't exist/.test(ex("totl is not defined")), "explain not defined");
      ok(/\.text on a value that is empty \(undefined\)/.test(ex("Cannot read properties of undefined (reading 'text')")), "explain undefined chrome");
      ok(/\.text on a value that is empty/.test(ex(`can't access property "text", box is undefined`)), "explain undefined firefox");
      ok(/nyx\.tost is not a function/.test(ex("nyx.tost is not a function")), "explain not a function");
      ok(/outside an async function/.test(ex("await is only valid in async functions and the top level bodies of modules")), "explain await");
      ok(/const was given a new value/.test(ex("Assignment to constant variable.")), "explain const");
      ok(/before the line that creates it/.test(ex("Cannot access 'score' before initialization")), "explain TDZ");
      ok(/couldn't read this code/.test(ex("missing ) after argument list")), "explain syntax");
      ok(/ends too early/.test(ex("Unexpected end of input")), "explain end of input");
      ok(nyx.explain(new Error("Something else entirely")) === null, "explain unknown");
      const before = msgs.length;
      w.dispatchEvent(new w.ErrorEvent("error", { error: new Error("scroe is not defined"), message: "scroe is not defined", filename: base + "/app.js", lineno: 12 }));
      const tip = msgs[msgs.length - 1];
      ok(msgs.length === before + 1 && tip.level === "tip" && /"scroe" doesn't exist/.test(tip.message) && tip.where && tip.where.file === "app.js" && tip.where.line === 12, "uncaught error explained " + JSON.stringify(tip));
      nyx.explainErrors = false;
      w.dispatchEvent(new w.ErrorEvent("error", { error: new Error("x is not defined"), message: "x is not defined" }));
      ok(msgs.length === before + 1, "explainErrors off");
      nyx.explainErrors = true;
      const got = []; const l = nyx.listen((m) => got.push(m)); nyx("#nope-1"); l.stop(); nyx("#nope-2");
      ok(got.length === 1, "listen stop");
    }
    { // jQuery habits
      const before = msgs.length;
      const chain = nyx("#btn").delay(500);
      ok(chain.count() === 1 && /\.delay\(\) is jQuery's name/.test(last().message) && /\.wait\("1 second"\)/.test(last().message), "delay habit " + last().message);
      nyx("#btn").delay(500); ok(msgs.length === before + 1, "habit told once");
      ok(nyx("#nm").val() === "Asha" && /\.val\(\) is jQuery's name/.test(last().message) && /\.value\(\)/.test(last().message), "val works with a tip");
      ok(nyx("#btn").size() === 1 && /\.count\(\)/.test(last().message), "size habit does the job");
      ok(nyx("#f").serialize() === "name=Asha&email=bad&agree=on", "serialize habit " + nyx("#f").serialize());
      let ones = 0; nyx("#btn").one("click", () => ones++); nyx("#btn").trigger("click"); nyx("#btn").trigger("click"); ok(ones === 1, "one habit");
      ok(nyx.trim("  hi ") === "hi" && /text\.trim\(\)/.test(last().message), "nyx.trim habit");
      const got = await nyx.getJSON("/students.json"); ok(got.length === 2 && /nyx\.get\(url\)/.test(last().message), "getJSON habit");
      const ex = (msg) => (nyx.explain(new Error(msg)) || {}).message || "";
      ok(/jQuery's name/.test(ex("$ is not defined")) && /jQuery's name/.test(ex("jQuery is not defined")), "explain $ not defined");
      ok(/jQuery's style/.test(ex("nyx.get(...).done is not a function")) && /jQuery's style/.test(ex("request.fail is not a function")), "explain .done " + ex("nyx.get(...).done is not a function"));
      ok(/"scroe" doesn't exist/.test(ex("scroe is not defined")), "plain not defined still works");
      ok(nyx.time("slow") === 600 && /jQuery speed/.test(last().message) && /"600ms"/.test(last().hint), "slow speed hint");
      nyx("#btn").stop(); nyx("#btn").fadeOut(400, () => {}); ok(/doesn't take a function/.test(last().message) && /\.done/.test(last().message), "animation callback habit");
      nyx("#btn").stop().show();
    }
    ok(nyx.time("2 seconds") === 2000, "time");
    ok(nyx.time("1 minute 30 seconds") === 90000 && nyx.time("1h 30m") === 5400000 && nyx.time("2 minutes and 5 seconds") === 125000, "time combos");
    ok(nyx.time("a week") === 604800000 && nyx.time("500") === 500 && nyx.time(".5s") === 500, "time week/plain/decimal");
    nyx.time("5 minuts"); ok(/can't read the time "5 minuts"/.test(last().message), "time typo " + last().message);
    { // timers: argument mistakes are explained and nothing runs
      let ran = 0;
      const h1 = nyx.every("5 minuts", () => ran++); ok(/can't read the time/.test(last().message) && typeof h1.stop === "function", "every bad time");
      nyx.after(() => ran++, "1 second"); ok(/time first/.test(last().message), "after order " + last().message);
      nyx.after("10ms", undefined); ok(/needs a function/.test(last().message) && /straight away/.test(last().hint), "after no fn " + last().message);
      const h2 = nyx.after(5, () => ran++); ok(/5 milliseconds/.test(last().message) && /"5 seconds"/.test(last().hint), "after tiny number");
      const counts = [];
      const h3 = nyx.every("20ms", (n) => { counts.push(n); if (n === 3) h3.stop(); });
      await nyx.wait("120ms");
      ok(counts.join() === "1,2,3" && ran === 1, "every count + stop " + counts + " ran=" + ran);
      let late = 0; const h4 = nyx.after("30ms", () => late++); h4.stop(); await nyx.wait("50ms"); ok(late === 0, "after stop");
      h2.cancel();
      nyx.countdown(new Date("15/02/2027"), () => {}); ok(/can't read the date/.test(last().message) && /2027-02-15/.test(last().hint), "countdown invalid date " + last().message);
      let lastLeft; nyx.countdown("2099-01-01T00:00", (left) => { lastLeft = left; }).stop(); ok(lastLeft && lastLeft.days > 1000, "countdown date string");
      let short; nyx.countdown("7 seconds", (left) => { short = short || left.text; }).stop(); ok(short === "7s" || short === "6s", "countdown short text " + short);
      let done = false; nyx.countdown("10ms", () => {}, () => { done = true; }); await nyx.wait("1100ms"); ok(done, "countdown duration done");
    }
    const chk = nyx.check("#f", { name: "required, min 2", email: "required, email", nmae: "required" });
    ok(/Did you mean "name"/.test(last().hint), "check field typo " + last().hint);
    ok(chk.ok(false) === false && /email address/.test(nyx("#f .nyx-error").text()), "check messages");
    nyx.check("#f", { name: "requird" }); ok(/required/.test(last().hint), "rule typo " + last().hint);
    { // form rules: groups, checkboxes, separate messages, custom rules, server messages
      nyx("body").append(`<form id="g"><label for="g-mail">Email</label><input id="g-mail" name="email" type="email" required>
        <label for="g-pw">New password</label><input id="g-pw" name="newPassword"><label for="g-pw2">Repeat it</label><input id="g-pw2" name="again">
        <fieldset><legend>Class</legend><label><input type="radio" name="grade" value="8"> 8</label><label><input type="radio" name="grade" value="9"> 9</label></fieldset>
        <label><input type="checkbox" name="agree"> I agree to the rules</label><input name="user" value="admin"><button>Go</button></form>`);
      nyx.rule("not admin", (v) => v !== "admin" || "{field} can't be admin.");
      const g = nyx.check("#g", { email: "required, email", newPassword: "required, min 3", again: "same as newPassword", grade: "required", agree: "required", user: "not admin" });
      ok(w.document.getElementById("g").noValidate === true, "check turns off browser popups");
      ok(g.ok(false) === false, "group form invalid");
      const msg = (id) => (w.document.getElementById(id) || {}).textContent;
      ok(msg("g-mail-error") === "Email is required." && msg("g-pw-error") === "New password is required.", "separate messages " + msg("g-mail-error") + " | " + msg("g-pw-error"));
      ok(msg("nyx-grade-error") === "Choose an option for Class." && w.document.getElementById("nyx-grade-error").parentElement.tagName === "FIELDSET", "radio group message " + msg("nyx-grade-error"));
      ok(msg("nyx-agree-error") === 'Tick "I agree to the rules" to continue.', "checkbox required " + msg("nyx-agree-error"));
      ok(/can't be admin/.test(msg("nyx-user-error")), "custom rule " + msg("nyx-user-error"));
      const f2 = w.document.getElementById("g");
      f2.elements.email.value = "a@b.co"; f2.elements.newPassword.value = "abc"; f2.elements.again.value = "abd";
      f2.querySelector('[value="9"]').checked = true; f2.elements.agree.checked = true; f2.elements.user.value = "asha";
      ok(g.ok(false) === false && /must match New password/.test(msg("g-pw2-error")), "same as camelCase " + msg("g-pw2-error"));
      f2.elements.again.value = "abc"; ok(g.ok(false) === true, "all valid now");
      g.showError("email", "This email is already registered."); ok(msg("g-mail-error") === "This email is already registered." && f2.elements.email.getAttribute("aria-invalid") === "true", "showError");
      const serverErr = Object.assign(new Error("The server couldn't use the data you sent (422)."), { data: { message: "Taken already." } });
      g.showError("email", serverErr); ok(msg("g-mail-error") === "Taken already.", "showError with error " + msg("g-mail-error"));
      nyx.check("#g", { newPassword: "min" }); ok(/needs a number/.test(last().message), "min without number");
      nyx.check("#g", { again: "same as newpasword" }); ok(/same as newPassword/.test(last().hint), "same as typo " + last().hint);
      nyx("#g").remove();
    }

    // pick / picker
    nyx("body").append('<ul id="tabs"><li class="active">A</li><li>B</li><li>C</li></ul>');
    nyx("#tabs li").eq(2).pick();
    ok(nyx("#tabs .active").count() === 1 && nyx("#tabs li").eq(2).hasClass("active") && nyx("#tabs li").eq(2).attr("aria-current") === "true", "pick");
    nyx("#tabs").picker("li", "on");
    nyx("#tabs").append("<li>D</li>"); nyx("#tabs li").last().click();
    ok(nyx("#tabs .on").count() === 1 && nyx("#tabs li").last().hasClass("on"), "picker works for items added later");
    nyx("#tabs li").first().click();
    ok(nyx("#tabs li").first().hasClass("on") && !nyx("#tabs li").last().hasClass("on") && nyx("#tabs li").last().attr("aria-current") === null, "picker moves the class");

    // markCurrent
    nyx("body").append('<nav id="site"><a href="/">Home</a><a href="/blog/">Blog</a><a href="/about.html">About</a><a href="https://other.example/blog">Out</a></nav><ul id="side"><li><a href="#one">One</a></li><li><a href="#two">Two</a></li></ul>');
    w.history.pushState({}, "", "/blog/my-post");
    nyx("#site a").markCurrent();
    ok(nyx("#site .active").text() === "Blog" && nyx("#site .active").attr("aria-current") === "page", "markCurrent section " + nyx("#site .active").text());
    w.history.pushState({}, "", "/index.html");
    nyx("#site a").markCurrent();
    ok(nyx("#site .active").text() === "Home" && nyx("#site [aria-current]").count() === 1, "markCurrent home via index.html");
    w.history.pushState({}, "", "/about.html");
    nyx("#site a").markCurrent("here");
    ok(nyx("#site .here").text() === "About" && nyx("#site .active").count() === 1, "markCurrent custom class");
    w.history.pushState({}, "", "/#two");
    nyx("#side li").markCurrent();
    ok(nyx("#side li.active").text() === "Two" && nyx("#side a[aria-current]").text() === "Two", "markCurrent hash on li");
    w.history.pushState({}, "", "/");

    // security: text never becomes code
    const sec = nyx.create("a", { href: "javascript:alert(1)", onclick: "alert(1)", text: "x" });
    ok(!sec.attr("href") && !sec.attr("onclick"), "create blocks javascript: href and on* text");
    sec.attr("href", " java\tscript:alert(1)"); ok(!sec.attr("href"), "attr blocks disguised javascript:");
    sec.attr("onmouseover", "alert(1)"); ok(!sec.attr("onmouseover"), "attr blocks on* text");
    sec.attr("href", "page.html"); ok(sec.attr("href") === "page.html", "attr allows normal links");
    sec.attr("open", ""); ok(sec.attr("open") === "", "attr allows names starting with o");
    const pf = w.document.createElement("form");
    pf.innerHTML = '<input name="__proto__" value="p"><input name="toString" value="t"><input name="tag" value="a"><input name="tag" value="b">';
    const pd = nyx(pf).formData();
    ok(Object.getPrototypeOf(pd) === w.Object.prototype && pd.__proto__ === "p" && pd.toString === "t" && pd.tag.join() === "a,b", "formData keeps odd field names as plain keys");

    // Dimensions (jsdom has no layout, so pretend the boxes are on the page)
    for (const sizing of ["content-box", "border-box"]) {
      const el = w.document.createElement("div"), box = nyx(el), whole = sizing === "border-box";
      el.style.cssText = `box-sizing:${sizing};width:${whole ? 150 : 100}px;height:${whole ? 100 : 50}px;padding:20px;border:5px solid red;margin:10px`;
      w.document.body.append(el);
      ok(box.outerWidth() === 0, "an element with no box measures 0");
      el.getClientRects = () => [{}];
      ok([box.width(), box.innerWidth(), box.outerWidth(), box.fullWidth()].join() === "100,140,150,170", sizing + " widths");
      ok([box.height(), box.innerHeight(), box.outerHeight(), box.fullHeight()].join() === "50,90,100,120", sizing + " heights");
      ok(box.outerWidth(true) === 170 && box.outerHeight(false) === 100, sizing + " jQuery margin flag");
      for (const m of ["width", "innerWidth", "outerWidth", "fullWidth", "height", "innerHeight", "outerHeight", "fullHeight"]) {
        ok(box[m](300) === box && box[m]() === 300, sizing + " set " + m);
        box[m]((old) => old + 20); ok(box[m]() === 320, sizing + " function " + m);
      }
      box.width("80px"); ok(box.width() === 80, sizing + " px text");
      box.width(-5); ok(box.width() === 0, "negative becomes 0");
      box.width("50%"); ok(el.style.width === "50%", "percent");
      box.width(NaN); ok(el.style.width === "50%", "NaN refused");
      box.width(""); ok(el.style.width === "", "empty text removes the size");
      box.remove();
    }
    ok(nyx(w).outerWidth() === w.innerWidth && typeof nyx(w).width() === "number" && typeof nyx(w.document).height() === "number", "window and document sizes");
    ok(nyx(w).width(100).length === 1, "resizing the window only warns");

    const N = nyx.noConflict(); ok(w.nyx === undefined && N.version === "0.3.0", "noConflict");
  } catch (e) { failN++; console.log("CRASH", e); }
  console.log(`${pass} passed, ${failN} failed`);
  server.close(); process.exit(failN ? 1 : 0);
});
