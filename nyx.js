/*!
 * Nyx v0.3.0
 * Friendly JavaScript for everyone. Inspired by jQuery.
 * (c) 2026 Developed by Chiranjit Karmakar (https://chiranjitkarmakar.com)
 * MIT License
 *
 * Big idea: every function reads like plain English, and when you make a
 * mistake, Nyx explains what went wrong and how to fix it.
 *
 * Contents
 *    1. Friendly messages (Nyx talks to you)
 *    2. Finding elements:            nyx("#id")
 *    3. Working with elements:       .text() .css() .on() .find() ...
 *    4. Animation:                   .fadeIn() .slideUp() .animate() .wait()
 *    5. Talking to servers (AJAX):   nyx.get() nyx.post() .load()
 *    6. WordPress:                   nyx.wp.ajax() nyx.wp.get()
 *    7. Timers and delays:       nyx.after("2 seconds", ...)
 *    8. Formatting:                  nyx.money() nyx.ago() nyx.number()
 *    9. Memory and smart state:      nyx.remember() nyx.state()
 *   10. Form checking:               nyx.check() nyx.rule()
 *   11. Typo-proof search:           nyx.search()
 *   12. Everyday helpers:            toast, copy, say, shortcut, online, chart
 */
(function (global) {
  "use strict";

  const previousNyx = global.nyx;
  const previousNyxCap = global.Nyx;

  /* ================================================================== *
   * 1. Friendly messages
   * ================================================================== */

  const messageListeners = [];

  // Where nyx.js itself lives, so messages can point at YOUR file and line instead
  const ownScript = (() => {
    const cur = typeof document !== "undefined" && document.currentScript;
    return cur && cur.src ? cur.src.split(/[?#]/)[0] : "";
  })();
  const FRAME_URL = /((?:https?|file):\/\/[^\s()]+?):(\d+):\d+/;
  // The first line of the stack that isn't inside Nyx: { file, line }, or null
  function callerLocation(stack) {
    if (!ownScript || !stack) return null;
    let leftNyx = false;
    for (const frame of String(stack).split("\n")) {
      // Code made from text (like the docs' examples) has no real file: Chrome writes "eval at ... <anonymous>:3:5",
      // Firefox writes "... > AsyncFunction:3:5"
      const madeFromText = /\beval at\b|<anonymous>:\d|\s>\s/.test(frame);
      const m = madeFromText ? null : frame.match(FRAME_URL);
      // Functions named __nyx... count as Nyx's own too (the docs' examples wrap Nyx in them)
      const inNyx = (m && m[1].split(/[?#]/)[0] === ownScript) || /__nyx/.test(frame);
      if (inNyx) { leftNyx = true; continue; }
      if (!leftNyx) continue;
      if (madeFromText) return null;
      if (!m) continue;
      return { file: m[1].split(/[?#]/)[0].split("/").pop() || m[1], line: Number(m[2]), url: m[1] };
    }
    return null;
  }

  // level: "tip" | "warn" | "error"
  function tell(level, message, hint, where) {
    if (where === undefined) where = callerLocation(new Error().stack);
    const entry = { level, message, hint: hint || "", where: where || null, time: new Date() };
    if (!nyx.quietMode) {
      const place = where ? ` (${where.file}, line ${where.line})` : "";
      const text = "Nyx: " + message + place + (hint ? "\n  -> " + hint : "");
      if (level === "error") console.error(text);
      else if (level === "warn") console.warn(text);
      else console.info(text);
    }
    messageListeners.forEach((fn) => { try { fn(entry); } catch (e) { /* a listener broke; ignore */ } });
    return entry;
  }

  // How many single-letter edits turn word a into word b? (Levenshtein distance)
  function distance(a, b) {
    a = String(a).toLowerCase();
    b = String(b).toLowerCase();
    const row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let prev = row[0];
      row[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const keep = row[j];
        row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = keep;
      }
    }
    return row[b.length];
  }

  // Pick the word from `choices` closest to `word`, if it is close enough.
  function closest(word, choices) {
    let best = null;
    let bestScore = Infinity;
    choices.forEach((choice) => {
      const d = distance(word, choice);
      if (d < bestScore) { bestScore = d; best = choice; }
    });
    const allowed = Math.max(2, Math.floor(String(word).length / 3));
    return bestScore <= allowed ? best : null;
  }

  const unique = (list) => [...new Set(list)];
  const isElement = (x) => x && x.nodeType === 1;

  /* ================================================================== *
   * 2. Finding elements
   * ================================================================== */

  function nyx(what, inside) {
    // nyx(function) runs code when the page is ready
    if (typeof what === "function") return nyx.ready(what);
    if (what instanceof NyxList) return what;
    if (what == null) return new NyxList([], "");
    if (isElement(what) || what === document || what === window) return new NyxList([what], "");
    if (what instanceof NodeList || what instanceof HTMLCollection || Array.isArray(what)) {
      return new NyxList(unique(Array.from(what)).filter(Boolean), "");
    }
    if (typeof what === "string") {
      const text = what.trim();
      if (text.startsWith("<")) return new NyxList(fromHTML(text), "");
      const root = inside ? nyx(inside).get() : document;
      let found;
      try {
        found = root ? Array.from(root.querySelectorAll(text)) : [];
      } catch (e) {
        tell("error", `"${text}" is not a valid selector.`,
          "Use #name for an id, .name for a class, or a tag like button.");
        return new NyxList([], text);
      }
      if (found.length === 0 && nyx.explainMissing) explainMissing(text);
      return new NyxList(found, text);
    }
    tell("error", `I don't know how to find "${what}".`, 'Pass a selector string like "#menu" or ".card".');
    return new NyxList([], "");
  }

  // Attributes that would run text as code: on... handlers and javascript: links.
  const URL_ATTRS = ["href", "src", "action", "formaction", "poster", "data", "xlink:href"];
  function unsafeAttr(name, value) {
    const n = String(name).toLowerCase();
    if (/^on[a-z]/.test(n)) {
      tell("error", `Nyx won't set "${name}" from text, because text in an ${n} attribute runs as code.`,
        `Give a function instead: .on("${n.slice(2)}", () => { ... })`);
      return true;
    }
    if (URL_ATTRS.includes(n) && /^javascript:/i.test(String(value).replace(/[\s\u0000-\u001f]+/g, ""))) {
      tell("error", `Nyx won't put a "javascript:" address in ${name}, because opening it runs code.`,
        'Use a real address like "https://..." or "page.html". For actions, use .on("click", ...).');
      return true;
    }
    return false;
  }

  function fromHTML(html) {
    const t = document.createElement("template");
    t.innerHTML = html;
    return Array.from(t.content.children);
  }

  // When nothing matches, figure out the most likely mistake.
  function explainMissing(selector) {
    if (document.readyState === "loading") {
      return tell("warn", `Nothing matches "${selector}" yet, because the page is still loading.`,
        "Wrap your code in nyx(() => { ... }) so it runs when the page is ready.");
    }
    const m = selector.match(/^([#.]?)([\w-]+)$/);
    if (!m) {
      return tell("warn", `Nothing on the page matches "${selector}".`,
        "Check the spelling, or check that the element exists yet.");
    }
    const [, prefix, name] = m;
    const ids = new Set();
    const classes = new Set();
    const tags = new Set();
    document.querySelectorAll("*").forEach((el) => {
      if (el.id) ids.add(el.id);
      el.classList.forEach((c) => classes.add(c));
      tags.add(el.tagName.toLowerCase());
    });

    // Right name, wrong symbol: "#card" when it's really ".card"
    if (prefix === "#" && classes.has(name)) {
      return tell("warn", `No element has the id "${name}", but some have the class "${name}".`, `Use ".${name}" instead of "#${name}".`);
    }
    if (prefix === "." && ids.has(name)) {
      return tell("warn", `No element has the class "${name}", but one has the id "${name}".`, `Use "#${name}" instead of ".${name}".`);
    }
    if (prefix === "" && (ids.has(name) || classes.has(name))) {
      const fix = ids.has(name) ? "#" + name : "." + name;
      return tell("warn", `"${name}" has no # or . in front, so I looked for a <${name}> tag.`, `Did you mean "${fix}"?`);
    }

    // Probably a typo
    const pool = prefix === "#" ? ids : prefix === "." ? classes : tags;
    const guess = closest(name, Array.from(pool));
    if (guess) return tell("warn", `Nothing matches "${selector}".`, `Did you mean "${prefix}${guess}"?`);
    tell("warn", `Nothing matches "${selector}".`,
      "Check the spelling. If the element is added later, run this code after it exists.");
  }

  /* ================================================================== *
   * 3. Working with elements
   * ================================================================== */

  const KNOWN_EVENTS = ["click", "dblclick", "input", "change", "submit", "reset", "keydown", "keyup",
    "mouseenter", "mouseleave", "mouseover", "mouseout", "mousemove", "mousedown", "mouseup",
    "focus", "blur", "focusin", "focusout", "scroll", "resize", "load", "error", "contextmenu",
    "touchstart", "touchend", "touchmove", "pointerdown", "pointerup", "pointermove", "wheel",
    "dragstart", "dragover", "drop", "copy", "paste", "animationend", "transitionend", "visibilitychange"];

  const handlers = new WeakMap();      // element -> [{ event, fn, real, capture }]
  const savedDisplay = new WeakMap();  // element -> display value before hide()
  const queues = new WeakMap();        // element -> animation queue (a Promise)

  const toKebab = (prop) => prop.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
  // Numbers mean pixels, except for properties that have no unit. Match whole names, so "borderRadius" isn't mistaken for "order".
  const isUnitless = (prop) => /^(opacity|z-index|flex|flex-grow|flex-shrink|order|font-weight|line-height|scale|zoom|fill-opacity|stroke-opacity)$/.test(toKebab(prop));

  // .hide(400, fn) is jQuery style. In Nyx, hide/show/toggle are instant and animations have their own names.
  function instantOnly(name, fade, slide) {
    tell("warn", `.${name}() is instant, so it doesn't take a speed or a function.`,
      `For a smooth version, use .${fade}("400ms") or .${slide}("400ms"). To run code afterwards, add .done(() => { ... }).`);
  }

  function isVisible(el) {
    return !el.hidden && getComputedStyle(el).display !== "none";
  }
  function showEl(el) {
    el.hidden = false;
    const before = savedDisplay.get(el);
    if (before && before !== "none") el.style.display = before;
    else el.style.removeProperty("display");
    if (getComputedStyle(el).display === "none") el.style.display = "block";
  }
  function hideEl(el) {
    if (isVisible(el)) savedDisplay.set(el, el.style.display);
    el.style.display = "none";
  }

  // Read data-* values as numbers, true/false or objects when they look like one
  function readData(raw) {
    if (raw == null) return undefined;
    if (raw === "true") return true;
    if (raw === "false") return false;
    if (raw === "null") return null;
    if (raw !== "" && !isNaN(Number(raw))) return Number(raw);
    if (/^[[{]/.test(raw)) { try { return JSON.parse(raw); } catch (e) { /* keep text */ } }
    return raw;
  }

  /* Sizes. axis is "Width" or "Height"; layer is "content", "padding", "border" or "margin". */
  const tidySize = (n) => Math.round(n * 1000) / 1000;
  const isWindow = (el) => el === el.window;
  // How thick an element's padding, border, margin and scroll bar are, both sides together
  function edges(el, axis) {
    const cs = getComputedStyle(el);
    const sum = (make) => (axis === "Width" ? ["left", "right"] : ["top", "bottom"])
      .reduce((total, side) => total + (parseFloat(cs.getPropertyValue(make(side))) || 0), 0);
    const border = sum((side) => `border-${side}-width`);
    const inline = cs.display === "inline";
    const bar = inline || !el.clientWidth ? 0 : Math.max(0, Math.round(el["offset" + axis] - el["client" + axis] - border) || 0);
    return { cs, inline, border, bar, padding: sum((side) => "padding-" + side), margin: sum((side) => "margin-" + side) };
  }
  function readSize(el, axis, layer) {
    if (isWindow(el)) return layer === "content" || layer === "padding" ? el.document.documentElement["client" + axis] : el["inner" + axis];
    if (el.nodeType === 9) {
      const root = el.documentElement, body = el.body || root;
      return Math.max(root["scroll" + axis], body["scroll" + axis], root["offset" + axis], body["offset" + axis], root["client" + axis]);
    }
    if (!el.getClientRects || !el.getClientRects().length) return 0; // hidden, or not on the page
    const e = edges(el, axis);
    // The CSS size, unlike getBoundingClientRect, isn't changed by transforms such as scale and rotate
    const css = parseFloat(e.cs[axis.toLowerCase()]);
    let outer;
    if (e.inline || isNaN(css)) outer = el["offset" + axis] || el.getBoundingClientRect()[axis.toLowerCase()];
    else outer = e.cs.boxSizing === "border-box" ? css : css + e.padding + e.border + e.bar;
    if (layer === "border") return tidySize(outer);
    if (layer === "margin") return tidySize(outer + e.margin);
    return tidySize(Math.max(0, outer - e.border - e.bar - (layer === "content" ? e.padding : 0)));
  }
  function writeSize(el, axis, layer, px) {
    const e = edges(el, axis);
    let size = px; // becomes the number to put in CSS
    if (layer === "margin") size -= e.margin;
    if (layer === "margin" || layer === "border") size -= e.border + e.bar;
    if (layer !== "content") size -= e.padding;
    size = Math.max(0, size) + e.bar;
    if (e.cs.boxSizing === "border-box") size += e.padding + e.border;
    el.style[axis.toLowerCase()] = tidySize(size) + "px";
  }
  function sizeOf(list, name, axis, layer, v) {
    if (v === undefined) return list.length ? readSize(list.elements[0], axis, layer) : 0;
    return list.each(function (item, i) {
      if (isWindow(this) || this.nodeType === 9) {
        tell("warn", `.${name}() can measure the ${isWindow(this) ? "window" : "page"}, but can't resize it.`, `To change an element, use its selector: nyx("#box").${name}(300)`);
        return;
      }
      let size = typeof v === "function" ? v.call(this, readSize(this, axis, layer), i) : v;
      if (typeof size === "string" && /^\s*-?[\d.]+(px)?\s*$/.test(size)) size = parseFloat(size);
      if (typeof size === "number" && isFinite(size)) {
        if (size < 0) tell("warn", `.${name}() can't make a size smaller than 0, so it used 0.`, "Check the maths that gave " + size + ".");
        writeSize(this, axis, layer, Math.max(0, size));
      } else if (typeof size === "string") this.style[axis.toLowerCase()] = size; // "50%", "auto", "" and friends: as in CSS
      else tell("error", `.${name}() needs a number of pixels, but got ${size}.`, `Example: nyx("#box").${name}(300)`);
    });
  }
  // .outerWidth(true) is jQuery's way to include the margin. Nyx has its own name for that.
  function outerSize(list, axis, v, margin) {
    const ask = typeof v === "boolean";
    const withMargin = ask ? v : margin === true;
    if (withMargin && firstTime("outer" + axis + "(true)")) {
      tell("tip", `.outer${axis}(true) is jQuery's way to include the margin. In Nyx, use .full${axis}().`, `Example: nyx("#box").full${axis}()`);
    }
    return sizeOf(list, (withMargin ? "full" : "outer") + axis, axis, withMargin ? "margin" : "border", ask ? undefined : v);
  }

  class NyxList {
    constructor(elements, selector) {
      this.elements = elements;
      this.selector = selector;
      this.length = elements.length;
      elements.forEach((el, i) => { this[i] = el; });
    }

    /* ---------- looping and picking ---------- */

    each(fn) { this.elements.forEach((el, i) => fn.call(el, nyx(el), i)); return this; }
    map(fn) { return this.elements.map((el, i) => fn.call(el, nyx(el), i)); }
    count() { return this.length; }
    exists() { return this.length > 0; }
    get(i = 0) { return this.elements[i < 0 ? this.length + i : i]; }
    all() { return this.elements.slice(); }
    eq(i) { const el = this.get(i); return nyx(el ? [el] : []); }
    first() { return this.eq(0); }
    last() { return this.eq(-1); }
    index() {
      const el = this.elements[0];
      return el && el.parentElement ? Array.from(el.parentElement.children).indexOf(el) : -1;
    }

    /* ---------- moving around the page (traversal) ---------- */

    find(selector) {
      const out = [];
      this.elements.forEach((el) => el.querySelectorAll && out.push(...el.querySelectorAll(selector)));
      return new NyxList(unique(out), selector);
    }
    parent(selector) {
      return this._pick((el) => el.parentElement, selector);
    }
    parents(selector) {
      const out = [];
      this.elements.forEach((el) => {
        let p = el.parentElement;
        while (p) { if (!selector || p.matches(selector)) out.push(p); p = p.parentElement; }
      });
      return nyx(unique(out));
    }
    closest(selector) { return this._pick((el) => el.closest && el.closest(selector)); }
    children(selector) {
      const out = [];
      this.elements.forEach((el) => out.push(...Array.from(el.children || []).filter((c) => !selector || c.matches(selector))));
      return nyx(unique(out));
    }
    siblings(selector) {
      const out = [];
      this.elements.forEach((el) => {
        if (!el.parentElement) return;
        out.push(...Array.from(el.parentElement.children).filter((c) => c !== el && (!selector || c.matches(selector))));
      });
      return nyx(unique(out));
    }
    next(selector) { return this._pick((el) => el.nextElementSibling, selector); }
    prev(selector) { return this._pick((el) => el.previousElementSibling, selector); }
    filter(test) {
      const fn = typeof test === "function" ? (el, i) => test.call(el, nyx(el), i) : (el) => el.matches(test);
      // A list's elements are already unique, so a filtered copy skips the duplicate check
      return new NyxList(this.elements.filter(fn), "");
    }
    // The opposite of filter, in a single pass: keep the elements that don't match
    not(test) {
      const drop = typeof test === "function" ? (el, i) => test.call(el, nyx(el), i) : (el) => el.matches(test);
      return new NyxList(this.elements.filter((el, i) => !drop(el, i)), "");
    }
    is(selector) { return this.elements.some((el) => el.matches && el.matches(selector)); }
    has(selector) { return new NyxList(this.elements.filter((el) => el.querySelector(selector)), ""); }
    _pick(step, selector) {
      const out = this.elements.map(step).filter((el) => el && (!selector || el.matches(selector)));
      return nyx(unique(out));
    }

    /* ---------- reading and writing content ---------- */

    text(value) {
      if (value === undefined) return this.elements.map((el) => el.textContent).join("");
      return this.each(function (item, i) { this.textContent = typeof value === "function" ? value.call(this, this.textContent, i) : value; });
    }
    html(value) {
      if (value === undefined) return this.length ? this.elements[0].innerHTML : "";
      return this.each(function () { this.innerHTML = value; });
    }
    value(v) {
      if (v === undefined) {
        const el = this.elements[0];
        if (!el) return "";
        if (el.type === "checkbox") return el.checked;
        // A file box: the chosen File (or a list of them), not the browser's fake "C:\fakepath\..." text
        if (el.type === "file") return el.multiple ? Array.from(el.files || []) : (el.files && el.files[0]) || null;
        if (el.multiple) return Array.from(el.selectedOptions).map((o) => o.value);
        return el.value;
      }
      return this.each(function () {
        if (this.type === "checkbox") this.checked = !!v;
        else if (this.type === "file") {
          // Browsers only let the visitor pick files. Code can only clear the choice.
          if (v === "" || v === null) this.value = "";
          else tell("warn", "A file box can't be filled in by code.", 'Browsers only let the visitor choose a file. You can clear it with .value("").');
        } else this.value = v;
      });
    }
    val(v) { jqueryHabit("val", ".value()", 'nyx("#name").value()'); return this.value(v); } // works, but Nyx's name is .value()
    attr(name, value) {
      if (typeof name === "object") { Object.entries(name).forEach(([k, v]) => this.attr(k, v)); return this; }
      if (value === undefined) return this.length ? this.elements[0].getAttribute(name) : null;
      if (value !== null && value !== false && unsafeAttr(name, value)) return this;
      return this.each(function () {
        if (value === null || value === false) this.removeAttribute(name);
        else this.setAttribute(name, value === true ? "" : value);
      });
    }
    removeAttr(name) { return this.each(function () { this.removeAttribute(name); }); }
    prop(name, value) {
      if (value === undefined) return this.length ? this.elements[0][name] : undefined;
      return this.each(function () { this[name] = value; });
    }
    data(key, value) {
      const el = this.elements[0];
      if (key === undefined) {
        if (!el) return {};
        const out = {};
        Object.keys(el.dataset).forEach((k) => { out[k] = readData(el.dataset[k]); });
        return out;
      }
      const name = key.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      if (value === undefined) return el ? readData(el.dataset[name]) : undefined;
      return this.each(function () {
        this.dataset[name] = typeof value === "object" ? JSON.stringify(value) : value;
      });
    }

    /* ---------- style ---------- */

    css(prop, value) {
      if (typeof prop === "object") { Object.entries(prop).forEach(([k, v]) => this.css(k, v)); return this; }
      if (value === undefined) return this.length ? getComputedStyle(this.elements[0]).getPropertyValue(toKebab(prop)) : "";
      if (typeof value === "number" && !isUnitless(prop)) value += "px";
      return this.each(function () { this.style.setProperty(toKebab(prop), value); });
    }
    addClass(name) { return this.each(function () { this.classList.add(...name.split(/\s+/).filter(Boolean)); }); }
    removeClass(name) { return this.each(function () { this.classList.remove(...name.split(/\s+/).filter(Boolean)); }); }
    toggleClass(name, force) { return this.each(function () { this.classList.toggle(name, force); }); }
    hasClass(name) { return this.elements.some((el) => el.classList.contains(name)); }

    /* ---------- the "active" item in a menu, tabs or list ---------- */

    // Put the class on this item and take it off its siblings: item.pick("active")
    pick(name = "active") {
      const el = this.elements[0];
      if (!el) return this;
      if (el.parentElement) {
        Array.from(el.parentElement.children).forEach((other) => {
          if (other === el) return;
          other.classList.remove(name);
          if (other.getAttribute("aria-current") === "true") other.removeAttribute("aria-current");
        });
      }
      el.classList.add(name);
      if (!el.hasAttribute("aria-current")) el.setAttribute("aria-current", "true");
      return this;
    }
    // Clicking any matching child picks it, including children added later: nyx("#nav").picker("li")
    picker(childSelector, name = "active") {
      if (typeof childSelector !== "string") {
        tell("error", ".picker() needs to know which children can be picked.", 'Example: nyx("#nav").picker("li", "active")');
        return this;
      }
      this.find(childSelector).filter("." + name).each((item) => item.pick(name));
      return this.on("click", childSelector, (event, item) => { item.pick(name); });
    }
    // Mark the link to the page you're on: nyx("#nav a").markCurrent("active")
    markCurrent(name = "active") {
      const clean = (path) => path.replace(/\/index\.(html?|php)$/i, "/").replace(/\/+$/, "") || "/";
      const here = new URL(location.href);
      const herePath = clean(here.pathname);
      const items = this.elements.map((el) => {
        const link = el.matches("a[href]") ? el : el.querySelector("a[href]");
        if (!link) return { el, link: null, score: 0 };
        const url = new URL(link.getAttribute("href"), location.href);
        if (url.origin !== here.origin) return { el, link, score: 0 };
        const path = clean(url.pathname);
        const raw = link.getAttribute("href");
        // A "#section" link only matches when that section is the one in the address bar
        if (raw.includes("#") && url.hash) {
          return { el, link, score: path === herePath && url.hash === here.hash ? 3 : 0 };
        }
        if (url.search && url.search !== here.search) return { el, link, score: 0 };
        if (path === herePath) return { el, link, score: 2 };
        // Inside a section: /blog/my-post keeps "Blog" (/blog) marked. Home (/) never matches this way.
        if (path !== "/" && herePath.startsWith(path + "/")) return { el, link, score: 1 + path.length / 1e6 };
        return { el, link, score: 0 };
      });
      const best = Math.max(0, ...items.map((i) => i.score));
      const winners = best >= 2 ? items.filter((i) => i.score === best)
        : best > 0 ? [items.find((i) => i.score === best)] : [];
      items.forEach(({ el, link }) => {
        const on = winners.some((w) => w.el === el);
        el.classList.toggle(name, on);
        if (!link) return;
        if (on) link.setAttribute("aria-current", "page");
        else if (link.getAttribute("aria-current") === "page") link.removeAttribute("aria-current");
      });
      return this;
    }

    /* ---------- size and position ---------- */

    // width/height: the content. inner: + padding. outer: + padding and border. full: + margin too.
    width(v) { return sizeOf(this, "width", "Width", "content", v); }
    height(v) { return sizeOf(this, "height", "Height", "content", v); }
    innerWidth(v) { return sizeOf(this, "innerWidth", "Width", "padding", v); }
    innerHeight(v) { return sizeOf(this, "innerHeight", "Height", "padding", v); }
    outerWidth(v, margin) { return outerSize(this, "Width", v, margin); }
    outerHeight(v, margin) { return outerSize(this, "Height", v, margin); }
    fullWidth(v) { return sizeOf(this, "fullWidth", "Width", "margin", v); }
    fullHeight(v) { return sizeOf(this, "fullHeight", "Height", "margin", v); }
    // Where is it on the page? { top, left } in pixels from the top-left of the document
    offset() {
      const el = this.elements[0];
      if (!el) return { top: 0, left: 0 };
      const r = el.getBoundingClientRect();
      return { top: r.top + window.scrollY, left: r.left + window.scrollX };
    }
    scrollTo() {
      const el = this.elements[0];
      if (el) el.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" });
      return this;
    }

    /* ---------- showing and hiding ---------- */

    show(...extra) {
      if (extra.length) instantOnly("show", "fadeIn", "slideDown");
      return this.each(function () { showEl(this); });
    }
    hide(...extra) {
      if (extra.length) instantOnly("hide", "fadeOut", "slideUp");
      return this.each(function () { hideEl(this); });
    }
    toggle(force, ...extra) {
      // Only true or false are allowed. A speed or callback (jQuery style) would otherwise count as "true".
      if ((force !== undefined && typeof force !== "boolean") || extra.length) {
        instantOnly("toggle", "fadeToggle", "slideToggle");
        force = undefined;
      }
      return this.each(function () {
        const makeVisible = force === undefined ? !isVisible(this) : force;
        makeVisible ? showEl(this) : hideEl(this);
      });
    }
    visible() { return this.elements.some(isVisible); }

    /* ---------- adding and removing ---------- */

    append(content) { return this._insert(content, "beforeend"); }
    prepend(content) { return this._insert(content, "afterbegin"); }
    before(content) { return this._insert(content, "beforebegin"); }
    after(content) { return this._insert(content, "afterend"); }
    appendTo(target) { const t = nyx(target).get(); if (t) this.elements.forEach((el) => t.appendChild(el)); return this; }
    replaceWith(content) {
      this._insert(content, "beforebegin");
      return this.remove();
    }
    clone() { return nyx(this.elements.map((el) => el.cloneNode(true))); }
    empty() { return this.each(function () { this.replaceChildren(); }); }
    remove() { this.elements.forEach((el) => el.remove()); return this; }
    _insert(content, where) {
      this.elements.forEach((el, i) => {
        if (typeof content === "string" || typeof content === "number") { el.insertAdjacentHTML(where, String(content)); return; }
        const nodes = nyx(content).elements;
        // the same element can only be in one place: clone it for every target after the first
        const list = where === "afterbegin" || where === "afterend" ? nodes.slice().reverse() : nodes;
        list.forEach((child) => el.insertAdjacentElement(where, i === 0 ? child : child.cloneNode(true)));
      });
      return this;
    }

    /* ---------- events ---------- */

    // .on("click", fn)   or   .on("click", ".child", fn) for items that are added later
    // Your function gets (event, item) where item is the clicked element, ready to use.
    on(event, childSelector, fn, _once) {
      if (typeof childSelector === "function") { fn = childSelector; childSelector = null; }
      if (typeof fn !== "function") {
        tell("error", `.on("${event}") needs a function to run.`, `Example: .on("${event}", () => { ... })`);
        return this;
      }
      event.split(/\s+/).filter(Boolean).forEach((name) => {
        if (!KNOWN_EVENTS.includes(name) && !name.includes("-") && !name.includes(":")) {
          const guess = closest(name, KNOWN_EVENTS);
          if (guess) tell("warn", `"${name}" is not an event I know.`, `Did you mean "${guess}"?`);
        }
        if (this.length === 0) {
          tell("tip", `You added a "${name}" listener, but "${this.selector}" matched nothing, so it will never run.`);
        }
        this.elements.forEach((el) => {
          const real = function (e) {
            let target = el;
            if (childSelector) {
              target = e.target.closest ? e.target.closest(childSelector) : null;
              if (!target || !el.contains(target)) return;
            }
            if (_once) off(el, name, fn);
            const result = fn.call(target, e, nyx(target));
            if (result === false) { e.preventDefault(); e.stopPropagation(); }
          };
          // focus/blur don't bubble, so listen in the capture phase for child selectors
          const capture = !!childSelector && (name === "focus" || name === "blur");
          el.addEventListener(name, real, capture);
          if (!handlers.has(el)) handlers.set(el, []);
          handlers.get(el).push({ event: name, fn, real, capture });
        });
      });
      return this;
    }
    once(event, childSelector, fn) {
      if (typeof childSelector === "function") return this.on(event, null, childSelector, true);
      return this.on(event, childSelector, fn, true);
    }
    // .off("click") removes all click listeners added by Nyx; .off("click", fn) removes one
    off(event, fn) {
      this.elements.forEach((el) => (event ? event.split(/\s+/) : [null]).forEach((name) => off(el, name, fn)));
      return this;
    }
    // Pretend an event happened: .trigger("click") or .trigger("cart:updated", { count: 3 })
    trigger(event, detail) {
      return this.each(function () {
        if (detail === undefined && typeof this[event] === "function" && ["click", "focus", "blur", "submit", "reset"].includes(event)) {
          event === "submit" && this.requestSubmit ? this.requestSubmit() : this[event]();
        } else {
          this.dispatchEvent(new CustomEvent(event, { bubbles: true, cancelable: true, detail }));
        }
      });
    }
    click(fn) { return fn ? this.on("click", fn) : this.trigger("click"); }
    hover(enter, leave) {
      this.on("mouseenter", enter);
      return leave ? this.on("mouseleave", leave) : this;
    }
    // .key("Enter", fn) runs fn when that key is pressed inside the element
    key(name, fn) {
      const want = name.toLowerCase() === "space" ? " " : name.toLowerCase();
      return this.on("keydown", function (e, item) {
        if (e.key.toLowerCase() === want) return fn.call(this, e, item);
      });
    }
    focus() { const el = this.elements[0]; if (el) el.focus(); return this; }

    // Run fn once each element scrolls into view
    appear(fn) {
      if (typeof fn !== "function") {
        tell("error", ".appear() needs a function to run when the element scrolls into view.", 'Example: nyx(".card").appear((card) => card.fadeIn())');
        return this;
      }
      const io = new IntersectionObserver((entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) { io.unobserve(en.target); fn.call(en.target, nyx(en.target)); }
        });
      });
      this.elements.forEach((el) => io.observe(el));
      return this;
    }

    /* ---------- forms ---------- */

    // All the form's fields as one object: { name: "Asha", email: "..." }
    formData() {
      const form = this.elements[0];
      if (!form || form.tagName !== "FORM") {
        tell("error", ".formData() works on a <form> element.", 'Example: nyx("#signup").formData()');
        return {};
      }
      const out = {};
      // defineProperty + hasOwn: field names like "__proto__" or "toString" stay ordinary keys
      new FormData(form).forEach((v, k) => {
        const value = Object.prototype.hasOwnProperty.call(out, k) ? [].concat(out[k], v) : v;
        Object.defineProperty(out, k, { value, enumerable: true, writable: true, configurable: true });
      });
      return out;
    }
    // Send a form to its action URL without reloading the page
    send(options = {}) {
      const form = this.elements[0];
      if (!form || form.tagName !== "FORM") {
        tell("error", ".send() works on a <form> element.");
        return Promise.reject(new Error("Not a form"));
      }
      const method = (form.getAttribute("method") || "GET").toUpperCase();
      const url = form.getAttribute("action") || location.href;
      const data = method === "GET" ? this.formData() : new FormData(form);
      return request(method, url, data, options);
    }
    reset() { return this.each(function () { if (this.reset) this.reset(); }); }

    /* ---------- busy state ---------- */

    // await nyx("#save").busy(nyx.post(...))
    // Disables the element and shows "Loading…" until the work is finished.
    busy(work, label = "Loading…") {
      const saved = this.elements.map((el) => ({ el, html: el.innerHTML, disabled: el.disabled }));
      saved.forEach(({ el }) => {
        el.disabled = true;
        el.setAttribute("aria-busy", "true");
        if (label && el.children.length === 0) el.textContent = label;
      });
      const done = () => saved.forEach(({ el, html, disabled }) => {
        el.disabled = disabled;
        el.removeAttribute("aria-busy");
        if (label && el.children.length === 0) el.innerHTML = html;
      });
      return Promise.resolve(typeof work === "function" ? work() : work)
        .then((v) => { done(); return v; }, (e) => { done(); throw e; });
    }
  }

  function off(el, name, fn) {
    const list = handlers.get(el);
    if (!list) return;
    handlers.set(el, list.filter((h) => {
      const match = (!name || h.event === name) && (!fn || h.fn === fn);
      if (match) el.removeEventListener(h.event, h.real, h.capture);
      return !match;
    }));
  }

  // nyx.create("button", { text: "Save", class: "primary", onclick: fn })
  nyx.create = function (tag, props = {}) {
    const el = document.createElement(tag);
    Object.entries(props).forEach(([k, v]) => {
      if (k === "text") el.textContent = v;
      else if (k === "html") el.innerHTML = v;
      else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
      else if (!unsafeAttr(k, v)) el.setAttribute(k, v);
    });
    return nyx(el);
  };

  nyx.ready = function (fn) {
    if (document.readyState !== "loading") fn(nyx);
    else document.addEventListener("DOMContentLoaded", () => fn(nyx));
  };

  /* ================================================================== *
   * 4. Animation
   *    Animations on the same element wait for each other, like a queue:
   *    nyx("#box").fadeOut().wait("1 second").fadeIn()
   * ================================================================== */

  function reduceMotion() {
    return !!(global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }
  // People who ask their computer for less motion get near-instant animations
  const animTime = (time) => (reduceMotion() ? 1 : toMs(time));

  function queue(list, task) {
    list.elements.forEach((el) => {
      const before = queues.get(el) || Promise.resolve();
      const next = before.then(() => task(el)).catch((e) => {
        tell("error", "An animation stopped early: " + e.message);
      });
      queues.set(el, next);
    });
    return list;
  }

  function play(el, frames, time, easing = "ease") {
    if (!el.animate) return Promise.resolve();
    return el.animate(frames, { duration: animTime(time), easing }).finished.catch(() => {});
  }

  function slide(el, open, time) {
    if (open) { if (isVisible(el)) return Promise.resolve(); showEl(el); }
    else if (!isVisible(el)) return Promise.resolve();
    const cs = getComputedStyle(el);
    const full = {
      height: el.getBoundingClientRect().height + "px",
      paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom,
      marginTop: cs.marginTop, marginBottom: cs.marginBottom,
    };
    const flat = { height: "0px", paddingTop: "0px", paddingBottom: "0px", marginTop: "0px", marginBottom: "0px" };
    const oldOverflow = el.style.overflow;
    const oldBox = el.style.boxSizing;
    el.style.overflow = "hidden";
    el.style.boxSizing = "border-box";
    return play(el, open ? [flat, full] : [full, flat], time, "ease-in-out").then(() => {
      el.style.overflow = oldOverflow;
      el.style.boxSizing = oldBox;
      if (!open) hideEl(el);
    });
  }

  Object.assign(NyxList.prototype, {
    fadeIn(time = "300ms") {
      return queue(this, (el) => {
        if (isVisible(el) && getComputedStyle(el).opacity !== "0") return;
        showEl(el);
        return play(el, [{ opacity: 0 }, { opacity: 1 }], time, "ease-out");
      });
    },
    fadeOut(time = "300ms") {
      return queue(this, (el) => {
        if (!isVisible(el)) return;
        return play(el, [{ opacity: 1 }, { opacity: 0 }], time, "ease-in").then(() => hideEl(el));
      });
    },
    fadeToggle(time = "300ms") {
      return queue(this, (el) => (isVisible(el)
        ? play(el, [{ opacity: 1 }, { opacity: 0 }], time).then(() => hideEl(el))
        : (showEl(el), play(el, [{ opacity: 0 }, { opacity: 1 }], time))));
    },
    slideDown(time = "300ms") { return queue(this, (el) => slide(el, true, time)); },
    slideUp(time = "300ms") { return queue(this, (el) => slide(el, false, time)); },
    slideToggle(time = "300ms") { return queue(this, (el) => slide(el, !isVisible(el), time)); },

    // .animate({ width: 300, opacity: 0.5 }, "1 second")
    animate(props, time = "400ms", easing = "ease") {
      return queue(this, (el) => {
        const cs = getComputedStyle(el);
        const from = {};
        const to = {};
        Object.entries(props).forEach(([k, v]) => {
          const key = k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
          from[key] = cs[key];
          to[key] = typeof v === "number" && !isUnitless(key) ? v + "px" : String(v);
        });
        return play(el, [from, to], time, easing).then(() => Object.assign(el.style, to));
      });
    },
    // .move(100, 0) slides the element 100px right (relative to where it started)
    move(x = 0, y = 0, time = "400ms") {
      return queue(this, (el) => {
        const to = `translate(${x}px, ${y}px)`;
        return play(el, [{ transform: el.style.transform || "translate(0, 0)" }, { transform: to }], time, "ease-in-out")
          .then(() => { el.style.transform = to; });
      });
    },
    // Attention-getters: great for wrong answers, new messages, success states
    shake(time = "400ms") {
      return queue(this, (el) => play(el, [0, -8, 8, -6, 6, -3, 0].map((x) => ({ transform: `translateX(${x}px)` })), time));
    },
    pulse(time = "400ms") {
      return queue(this, (el) => play(el, [{ transform: "scale(1)" }, { transform: "scale(1.08)" }, { transform: "scale(1)" }], time));
    },
    bounce(time = "600ms") {
      return queue(this, (el) => play(el, [0, -14, 0, -6, 0].map((y) => ({ transform: `translateY(${y}px)` })), time, "ease-out"));
    },
    // Pause the queue: .fadeOut().wait("1 second").fadeIn()
    wait(time) { return queue(this, () => new Promise((r) => setTimeout(r, toMs(time)))); },
    // .done(fn) or  await nyx("#box").fadeOut().done()
    done(fn) {
      const all = Promise.all(this.elements.map((el) => queues.get(el) || Promise.resolve()));
      return all.then(() => (fn ? fn.call(this, this) : this)).then(() => undefined);
    },
    // Jump every running animation to its end
    stop() {
      return this.each(function () { (this.getAnimations ? this.getAnimations() : []).forEach((a) => a.finish()); });
    },
  });

  /* ================================================================== *
   * 5. Talking to servers (AJAX, built on fetch)
   * ================================================================== */

  class NyxRequestError extends Error {
    constructor(message, hint, status, data, url) {
      super(message);
      this.name = "NyxRequestError";
      this.hint = hint;
      this.status = status;
      this.data = data;
      this.url = url;
    }
  }
  nyx.RequestError = NyxRequestError;

  // Settings used by every request. Change them once: nyx.defaults.headers["X-Token"] = "..."
  nyx.defaults = { timeout: "30 seconds", headers: {}, retry: 0, credentials: "same-origin" };

  const responseCache = new Map();  // url -> { time, data }
  const latestRequests = new Map(); // name -> AbortController

  // Turn { a: 1, tags: ["x", "y"], user: { name: "A" } } into a=1&tags[]=x&tags[]=y&user[name]=A
  // (the style PHP and WordPress understand)
  function addParams(params, value, prefix) {
    if (value == null) return params;
    if (Array.isArray(value)) value.forEach((v) => addParams(params, v, prefix + "[]"));
    else if (typeof value === "object" && !(value instanceof Blob)) {
      Object.entries(value).forEach(([k, v]) => addParams(params, v, prefix ? `${prefix}[${k}]` : k));
    } else if (typeof value === "boolean") params.append(prefix, value ? "1" : "0");
    else params.append(prefix, value);
    return params;
  }
  function withQuery(url, data) {
    if (!data || (typeof data === "object" && !Object.keys(data).length)) return url;
    const qs = (data instanceof URLSearchParams ? data : addParams(new URLSearchParams(), data, "")).toString();
    return qs ? url + (url.includes("?") ? "&" : "?") + qs : url;
  }

  function explainStatus(status, url, data) {
    const server = data && typeof data === "object" && (data.message || (data.data && data.data.message));
    const said = server ? ` The server said: "${server}"` : "";
    const table = {
      400: ["The server didn't accept the request (400)." + said, "Check the data you sent: names, types and required fields."],
      401: ["You need to be logged in to do this (401)." + said, "Log in first. In WordPress, send the REST nonce (nyx.wp does this for you)."],
      403: ["The server refused the request (403)." + said, "You may not have permission, or your security nonce expired. Reload the page and try again."],
      404: [`Nothing found at ${url} (404).`, "Check the spelling of the URL and that the file or route exists."],
      405: [`${url} doesn't accept this kind of request (405).`, "Try nyx.get instead of nyx.post, or the other way round."],
      408: ["The server gave up waiting (408).", "Try again in a moment."],
      413: ["What you sent is too big (413).", "Send a smaller file or less data."],
      422: ["The server couldn't use the data you sent (422)." + said, "Check required fields and their format."],
      429: ["Too many requests, too fast (429).", "Wait a little, or use nyx.debounce so you send fewer requests."],
    };
    // WordPress REST API errors carry a code that says exactly what went wrong
    const wpCode = data && typeof data === "object" && data.code;
    const params = data && typeof data === "object" && data.data && data.data.params;
    const wpParams = params && typeof params === "object" ? " " + Object.values(params).join(" ") : said;
    const wpHints = {
      rest_cookie_invalid_nonce: ["WordPress rejected the security check (rest_cookie_invalid_nonce).", "The page is old or cached, so its REST nonce expired. Reload the page."],
      rest_no_route: [`WordPress has no REST route at ${url} for this kind of request (rest_no_route).`, "Check the spelling, e.g. \"wp/v2/posts\", and that it accepts GET or POST. Custom routes need register_rest_route() in PHP."],
      rest_not_logged_in: ["You need to be logged in to do this (rest_not_logged_in).", "Log in to WordPress first. nyx.wp sends your login for you."],
      rest_forbidden: ["You're logged in, but not allowed to do this (rest_forbidden).", "Your user role doesn't have permission. Try with an Administrator or Editor account."],
      rest_cannot_create: ["You're not allowed to create this (rest_cannot_create)." + said, "Your user role doesn't have permission, or you're logged out."],
      rest_cannot_edit: ["You're not allowed to edit this (rest_cannot_edit)." + said, "Your user role doesn't have permission, or you're logged out."],
      rest_invalid_param: ["WordPress didn't accept some of the data you sent (rest_invalid_param)." + wpParams, "Fix that value. The details are also in error.data.data.params."],
      rest_missing_callback_param: ["Some required data is missing (rest_missing_callback_param)." + said, "Check data.data.params on the error to see which field is missing."],
      rest_post_invalid_id: ["There's no post with that ID (rest_post_invalid_id).", "Check the number in the address."],
    };
    if (wpHints[wpCode]) return wpHints[wpCode];
    if (table[status]) return table[status];
    if (status >= 500) {
      return [`The server had a problem (${status}).` + said,
        "This is a bug on the server, not in your JavaScript. In WordPress, turn on WP_DEBUG to see the PHP error."];
    }
    return [`The request to ${url} failed (${status}).` + said, ""];
  }

  function parseBody(text, type, as) {
    if (as === "text") return text;
    const trimmed = text.trim();
    const looksJson = /json/i.test(type) || /^[[{]/.test(trimmed) || /^(true|false|null|-?\d+(\.\d+)?)$/.test(trimmed);
    if (looksJson && trimmed) {
      try { return JSON.parse(trimmed); } catch (e) {
        if (/json/i.test(type) || as === "json") throw new Error(trimmed.startsWith("<") ? "html" : "bad-json");
      }
    }
    if (as === "json") throw new Error(trimmed.startsWith("<") ? "html" : "bad-json");
    return text;
  }

  async function request(method, url, data, options = {}) {
    const opts = Object.assign({}, nyx.defaults, options);
    opts.headers = Object.assign({}, nyx.defaults.headers, options.headers);
    method = method.toUpperCase();
    url = String(url);

    if (!url || url === "undefined") {
      const err = new NyxRequestError("No URL was given.", 'Example: nyx.get("/api/posts")', 0, null, url);
      tell("error", err.message, err.hint);
      throw err;
    }

    const init = { method, headers: opts.headers, credentials: opts.credentials };
    if (method === "GET" || method === "HEAD") {
      url = withQuery(url, data);
    } else if (data != null) {
      if (isElement(data) && data.tagName === "FORM") init.body = new FormData(data);
      else if (data instanceof FormData || data instanceof URLSearchParams || data instanceof Blob || typeof data === "string") init.body = data;
      else if (opts.as === "form" || /admin-ajax\.php/.test(url)) init.body = addParams(new URLSearchParams(), data, "");
      else {
        init.body = JSON.stringify(data);
        if (!Object.keys(init.headers).some((h) => h.toLowerCase() === "content-type")) init.headers["Content-Type"] = "application/json";
      }
    }

    // Cached answer?
    const cacheKey = method + " " + url;
    if (opts.cache && method === "GET") {
      const hit = responseCache.get(cacheKey);
      if (hit && Date.now() - hit.time < toMs(opts.cache)) return clone(hit.data);
    }

    // { latest: "search" } cancels the previous request with the same name
    const controller = new AbortController();
    if (opts.latest) {
      const prev = latestRequests.get(opts.latest);
      if (prev) prev.abort("replaced");
      latestRequests.set(opts.latest, controller);
    }
    init.signal = controller.signal;

    const fail = (message, hint, status, body) => {
      const err = new NyxRequestError(message, hint, status, body, url);
      if (!opts.quiet) tell("error", message, hint);
      throw err;
    };

    for (let attempt = 0; ; attempt++) {
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; controller.abort("timeout"); }, toMs(opts.timeout));
      let res;
      try {
        res = await fetch(url, init);
      } catch (e) {
        clearTimeout(timer);
        if (controller.signal.aborted && !timedOut) return new Promise(() => {}); // replaced by a newer request: ignore
        if (timedOut) fail(`${url} took longer than ${opts.timeout} to answer.`, `Try again, or allow more time: { timeout: "60 seconds" }.`, 0, null);
        if (attempt < opts.retry) { await wait(500 * (attempt + 1)); continue; }
        const crossSite = /^https?:/i.test(url) && !url.startsWith(location.origin);
        fail(`I couldn't reach ${url}.`,
          crossSite ? "Check your internet connection. If it's another website, it may not allow requests from your site (CORS)."
            : "Check your internet connection and that the server is running.", 0, null);
      }

      let text;
      try {
        text = await res.text();
      } catch (e) {
        clearTimeout(timer);
        if (controller.signal.aborted && !timedOut) return new Promise(() => {});
        fail(`${url} stopped sending its answer halfway.`, "Try again.", res.status, null);
      }
      clearTimeout(timer);
      if (opts.latest && latestRequests.get(opts.latest) === controller) latestRequests.delete(opts.latest);

      let body;
      try {
        body = parseBody(text, res.headers.get("content-type") || "", opts.as);
      } catch (e) {
        if (e.message === "html") {
          fail(`${url} sent back a web page instead of data.`,
            "The URL may be wrong, or the server hit an error. In WordPress this often means a PHP error or notice.", res.status, text);
        }
        fail(`${url} sent data that isn't valid JSON.`, "The server code has a bug, or printed something extra before the data.", res.status, text);
      }

      if (!res.ok && !opts.anyStatus) {
        if (res.status >= 500 && attempt < opts.retry) { await wait(500 * (attempt + 1)); continue; }
        const [message, hint] = explainStatus(res.status, url, body);
        fail(message, hint, res.status, body);
      }

      if (opts.cache && method === "GET") responseCache.set(cacheKey, { time: Date.now(), data: clone(body) });
      return opts.full ? { data: body, status: res.status, headers: res.headers } : body;
    }
  }

  // nyx.get("/api/posts")                        -> the data
  // nyx.get("/api/posts", { page: 2 })           -> /api/posts?page=2
  // nyx.get("/api/posts", null, { cache: "5 minutes" })
  nyx.get = (url, params, options) => request("GET", url, params, options);
  nyx.post = (url, data, options) => request("POST", url, data, options);
  nyx.put = (url, data, options) => request("PUT", url, data, options);
  nyx.patch = (url, data, options) => request("PATCH", url, data, options);
  nyx.delete = (url, data, options) => request("DELETE", url, data, options);
  // nyx.request({ method: "POST", url: "/api", data: {...}, timeout: "10 seconds" })
  nyx.request = (o = {}) => request(o.method || "GET", o.url, o.data, o);
  nyx.clearCache = () => responseCache.clear();

  // nyx("#news").load("news.html")   or   .load("news.html #latest") for one part of the page
  NyxList.prototype.load = function (url, options) {
    const [address, part] = String(url).trim().split(/\s+(.+)/);
    return request("GET", address, null, Object.assign({ as: "text" }, options)).then((html) => {
      let out = html;
      if (part) {
        const doc = new DOMParser().parseFromString(html, "text/html");
        const pieces = doc.querySelectorAll(part);
        if (!pieces.length) tell("warn", `${address} loaded, but nothing in it matches "${part}".`);
        out = Array.from(pieces).map((n) => n.outerHTML).join("");
      }
      this.html(out);
      return this;
    });
  };

  /* ================================================================== *
   * 6. WordPress
   *    The Nyx plugin prints window.nyxWP = { ajaxUrl, restUrl, nonce, restNonce }.
   *    Without the plugin, Nyx falls back to WordPress's usual addresses.
   * ================================================================== */

  function wpConfig() {
    const c = global.nyxWP || {};
    const root = (c.restUrl || (global.wpApiSettings && global.wpApiSettings.root) || "/wp-json/");
    return {
      ajaxUrl: c.ajaxUrl || global.ajaxurl || "/wp-admin/admin-ajax.php",
      restUrl: root.endsWith("/") || root.includes("rest_route=") ? root : root + "/",
      nonce: c.nonce || "",
      restNonce: c.restNonce || (global.wpApiSettings && global.wpApiSettings.nonce) || "",
    };
  }

  function restCall(method, path, data, options = {}) {
    const c = wpConfig();
    const clean = String(path).replace(/^\/+/, "");
    const url = c.restUrl.includes("rest_route=") ? c.restUrl.replace(/\/?$/, "/") + clean : c.restUrl + clean;
    const headers = Object.assign({}, options.headers);
    if (c.restNonce) headers["X-WP-Nonce"] = c.restNonce;
    return request(method, url, data, Object.assign({}, options, { headers }));
  }

  nyx.wp = {
    config: wpConfig,

    // nyx.wp.ajax("like_post", { post_id: 12 })
    // PHP side: add_action("wp_ajax_like_post", ...) and wp_send_json_success($data)
    ajax(action, data = {}, options = {}) {
      if (!action || typeof action !== "string") {
        tell("error", "nyx.wp.ajax needs an action name.", 'Example: nyx.wp.ajax("like_post", { post_id: 12 })');
        return Promise.reject(new Error("Missing action"));
      }
      const c = wpConfig();
      // A form (or FormData) is sent as-is, so file fields work too
      if (data instanceof NyxList) data = data.elements[0] || {};
      let payload;
      if (data instanceof FormData || (isElement(data) && data.tagName === "FORM")) {
        payload = data instanceof FormData ? data : new FormData(data);
        payload.set("action", action);
        if (c.nonce && !payload.has("nonce")) payload.set("nonce", c.nonce);
      } else {
        payload = Object.assign({ action }, c.nonce ? { nonce: c.nonce } : {}, data);
      }
      const settings = Object.assign({}, options, { as: "form", full: true, anyStatus: true });
      return request("POST", c.ajaxUrl, payload, settings).then(({ data: body, status }) => {
        const fail = (message, hint, extra = body) => {
          if (!options.quiet) tell("error", message, hint);
          throw new NyxRequestError(message, hint, status, extra, c.ajaxUrl);
        };
        if (typeof body === "string") {
          const text = body.trim();
          // PHP printed a warning (or a whole error page) before, or instead of, the answer
          if (text.startsWith("<")) {
            const said = text.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().split(/(?=[{[])/)[0].trim().slice(0, 200);
            fail(`WordPress sent a web page instead of data for "${action}". It said: "${said}"`,
              "This is a PHP warning or error. Fix the line it names, or turn on WP_DEBUG and WP_DEBUG_LOG to see it in wp-content/debug.log.");
          }
          // echo json_encode(...) without wp_die(): WordPress adds a 0 at the end
          if (/^[[{][\s\S]*[\]}]\s*0$/.test(text)) {
            fail(`The answer for "${action}" has an extra 0 at the end.`,
              "Your PHP printed the data but didn't stop. Use wp_send_json_success($data) instead of echo, or call wp_die() after echo.");
          }
        }
        if (body === 0 || body === "0") {
          const hint = `Add this in PHP: add_action("wp_ajax_${action}", "your_function"); and add_action("wp_ajax_nopriv_${action}", ...) for logged-out visitors.`;
          if (!options.quiet) tell("error", `WordPress has no handler for the action "${action}" (it answered 0).`, hint);
          throw new NyxRequestError(`WordPress has no handler for "${action}".`, hint, status, body, c.ajaxUrl);
        }
        if (body === -1 || body === "-1") {
          const hint = "The page may be old (security nonces expire) or cached. Reload the page. In PHP, check the names match: check_ajax_referer(\"nyx\", \"nonce\").";
          if (!options.quiet) tell("error", "WordPress rejected the security check (it answered -1).", hint);
          throw new NyxRequestError("WordPress rejected the security check.", hint, status, body, c.ajaxUrl);
        }
        if (body && typeof body === "object" && "success" in body) {
          if (body.success) return body.data;
          const msg = (body.data && (body.data.message || (typeof body.data === "string" ? body.data : ""))) || "The action failed.";
          const hint = `Your PHP called wp_send_json_error() for "${action}".`;
          if (!options.quiet) tell("error", `WordPress said: ${msg}`, hint);
          throw new NyxRequestError(msg, hint, status, body.data, c.ajaxUrl);
        }
        if (status >= 400) {
          const [message, hint] = explainStatus(status, c.ajaxUrl, body);
          if (!options.quiet) tell("error", message, hint);
          throw new NyxRequestError(message, hint, status, body, c.ajaxUrl);
        }
        return body;
      });
    },

    // REST API: nyx.wp.get("wp/v2/posts", { per_page: 5 })
    get: (path, params, options) => restCall("GET", path, params, options),
    post: (path, data, options) => restCall("POST", path, data, options),
    put: (path, data, options) => restCall("PUT", path, data, options),
    delete: (path, data, options) => restCall("DELETE", path, data, options),

    // Shortcuts for the most common content
    posts: (params, options) => restCall("GET", "wp/v2/posts", params, options),
    pages: (params, options) => restCall("GET", "wp/v2/pages", params, options),
    search: (text, params, options) => restCall("GET", "wp/v2/search", Object.assign({ search: text }, params), options),
  };

  /* ================================================================== *
   * 7. Timers and delays
   * ================================================================== */

  // "2 seconds" -> 2000, "1.5 hours" -> 5400000, "a minute" -> 60000, "1 minute 30 seconds" -> 90000
  // Returns null when the text can't be read.
  const TIME_PART = /^\s*(an?|\d*\.?\d+)\s*(ms|milliseconds?|s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?|d|days?|w|weeks?)\b/;
  function parseTime(time) {
    if (typeof time === "number") return Number.isFinite(time) && time >= 0 ? time : null;
    let rest = String(time == null ? "" : time).trim().toLowerCase();
    if (/^\d*\.?\d+$/.test(rest)) return parseFloat(rest); // "500" means milliseconds, like 500
    rest = rest.replace(/,|\band\b/g, " ");
    let total = 0;
    let parts = 0;
    while (rest.trim()) {
      const m = rest.match(TIME_PART);
      if (!m) return null;
      const n = m[1].startsWith("a") ? 1 : parseFloat(m[1]);
      const u = m[2];
      const unit = u === "ms" || u.startsWith("milli") ? 1
        : u[0] === "s" ? 1000
          : u[0] === "m" ? 60000
            : u[0] === "h" ? 3600000
              : u[0] === "d" ? 86400000 : 604800000;
      total += n * unit;
      parts++;
      rest = rest.slice(m[0].length);
    }
    return parts ? total : null;
  }
  const timeHint = 'Try "500ms", "2 seconds", "5 minutes", "1 hour" or "1 minute 30 seconds".';
  const JQUERY_SPEEDS = { slow: "600ms", fast: "200ms", normal: "400ms", _default: "400ms" };
  function toMs(time) {
    const ms = parseTime(time);
    if (ms === null) {
      if (typeof time === "string" && JQUERY_SPEEDS[time.trim().toLowerCase()]) {
        const like = JQUERY_SPEEDS[time.trim().toLowerCase()];
        tell("warn", `"${time}" is a jQuery speed. Nyx uses real times.`, `jQuery's "${time.trim()}" is "${like}". Write that instead.`);
        return toMs(like);
      }
      tell("error", `I can't read the time "${time}".`, timeHint);
      return 0;
    }
    return ms;
  }
  nyx.time = toMs;

  const wait = (time) => new Promise((resolve) => setTimeout(resolve, toMs(time)));
  // await nyx.wait("2 seconds")
  nyx.wait = wait;

  // Shared checks for nyx.after and nyx.every. Returns the milliseconds, or null after explaining the problem.
  function timerArgs(name, time, fn) {
    const example = name === "after" ? 'nyx.after("2 seconds", () => {\n  // your code\n});' : 'nyx.every("5 seconds", () => {\n  // your code\n});';
    if (typeof time === "function") {
      tell("error", `nyx.${name}() takes the time first, then the function.`, "Example:\n" + example);
      return null;
    }
    if (typeof fn !== "function") {
      tell("error", `nyx.${name}() needs a function to run${name === "after" ? " later" : ""}.`,
        "Wrap your code in () => { }. Writing print(\"hi\") on its own runs it straight away, instead of later.\nExample:\n" + example);
      return null;
    }
    const ms = parseTime(time);
    if (ms === null) {
      tell("error", `I can't read the time "${time}".`, timeHint);
      return null;
    }
    if (typeof time === "number" && time > 0 && time < 100) {
      tell("warn", `nyx.${name}(${time}, ...) means ${time} milliseconds, which is almost no time at all.`, `Did you mean "${time} seconds"?`);
    }
    return ms;
  }
  const noTimer = { stop() {}, cancel() {} };

  // nyx.after("2 seconds", () => ...)  ->  { stop }
  nyx.after = function (time, fn) {
    const ms = timerArgs("after", time, fn);
    if (ms === null) return noTimer;
    const id = setTimeout(fn, ms);
    const stop = () => clearTimeout(id);
    return { stop, cancel: stop };
  };

  // nyx.every("1 second", (count) => ...)  ->  { stop }. count is 1, 2, 3...
  nyx.every = function (time, fn) {
    const ms = timerArgs("every", time, fn);
    if (ms === null) return noTimer;
    let count = 0;
    const id = setInterval(() => fn(++count), ms);
    const stop = () => clearInterval(id);
    return { stop, cancel: stop };
  };

  // Wait until typing stops: input.on("input", nyx.debounce("300ms", search))
  nyx.debounce = function (time, fn) {
    let id;
    return function (...args) {
      clearTimeout(id);
      id = setTimeout(() => fn.apply(this, args), toMs(time));
    };
  };

  // At most once per period: window.on("scroll", nyx.throttle("100ms", update))
  nyx.throttle = function (time, fn) {
    let last = 0;
    let id;
    return function (...args) {
      const now = Date.now();
      const gap = toMs(time);
      clearTimeout(id);
      if (now - last >= gap) { last = now; fn.apply(this, args); }
      else id = setTimeout(() => { last = Date.now(); fn.apply(this, args); }, gap - (now - last));
    };
  };

  // nyx.countdown(new Date("2027-01-01"), left => ..., () => ...)
  nyx.countdown = function (until, onTick, onDone) {
    let end;
    if (until instanceof Date) end = until.getTime();
    else if (parseTime(until) !== null) end = Date.now() + parseTime(until);       // "10 minutes"
    else if (typeof until === "string" && parseDate(until)) end = parseDate(until).getTime(); // "2027-02-15T10:00"
    if (end === undefined || isNaN(end)) {
      tell("error", `nyx.countdown() can't read the date or time "${until instanceof Date ? "Invalid Date" : until}".`,
        'Count down to a date: nyx.countdown("2027-02-15T10:00", ...) (year-month-day, then the time).\nOr for a length of time: nyx.countdown("10 minutes", ...)');
      return noTimer;
    }
    let timer = null;
    function tick() {
      const ms = Math.max(0, end - Date.now());
      const s = Math.floor(ms / 1000);
      const left = {
        days: Math.floor(s / 86400),
        hours: Math.floor((s % 86400) / 3600),
        minutes: Math.floor((s % 3600) / 60),
        seconds: s % 60,
        total: ms,
      };
      left.text = [
        left.days && left.days + "d", (left.days || left.hours) && left.hours + "h",
        (left.days || left.hours || left.minutes) && left.minutes + "m", left.seconds + "s",
      ].filter(Boolean).join(" ");
      if (onTick) onTick(left);
      if (ms === 0) { if (timer) timer.stop(); if (onDone) onDone(); return true; }
      return false;
    }
    if (!tick()) timer = nyx.every("1 second", tick);
    const stop = () => timer && timer.stop();
    return { stop, cancel: stop };
  };

  /* ================================================================== *
   * 8. Formatting
   * ================================================================== */

  const CURRENCY_LOCALE = { INR: "en-IN", USD: "en-US", EUR: "de-DE", GBP: "en-GB", JPY: "ja-JP", AUD: "en-AU", CAD: "en-CA", BDT: "bn-BD" };
  const COMMON_CURRENCIES = ["INR", "USD", "EUR", "GBP", "JPY", "AUD", "CAD", "BDT", "AED", "SGD", "CNY", "NPR", "LKR", "PKR", "CHF", "NZD", "ZAR", "SAR", "MYR", "THB"];
  const CURRENCY_WORDS = {
    "₹": "INR", RS: "INR", "RS.": "INR", RUPEE: "INR", RUPEES: "INR", "$": "USD", DOLLAR: "USD", DOLLARS: "USD",
    "€": "EUR", EURO: "EUR", EUROS: "EUR", "£": "GBP", POUND: "GBP", POUNDS: "GBP", "¥": "JPY", YEN: "JPY", "৳": "BDT", TAKA: "BDT",
  };

  // The visitor's own language settings are used unless you choose one: nyx.locale = "en-IN"
  nyx.locale = undefined;

  // Read a number for formatting. Text from an input works too: "1299.50" or "1,49,999".
  function readNumber(value, name) {
    let n = value;
    if (typeof value === "string" && value.trim() !== "") n = Number(value.replace(/[,\s]/g, ""));
    if (typeof n === "number" && Number.isFinite(n)) return n;
    const shown = typeof value === "string" ? `"${value}"` : String(value);
    tell("error", `nyx.${name}() needs a number, but got ${value === "" ? "empty text" : shown}.`,
      typeof value === "string" && /[^\d.,\s-]/.test(value)
        ? "Give just the digits, without symbols or words: 1299.50, not \"₹1299.50\"."
        : "Check the value. If it comes from an input, make sure the input isn't empty.");
    return null;
  }

  // Read a date: a Date, a timestamp, or text like "2026-11-29" or "2026-11-29T15:45".
  // "2026-11-29" means that day in the visitor's own time zone (plain JavaScript would use London time).
  function parseDate(value) {
    if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
    if (typeof value === "number") return Number.isFinite(value) ? new Date(value) : null;
    if (typeof value !== "string") return null;
    const day = value.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (day) return new Date(+day[1], +day[2] - 1, +day[3]);
    if (/^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(value.trim())) return null; // 29/11/2026: day or month first? Too risky.
    const t = Date.parse(value);
    return isNaN(t) ? null : new Date(t);
  }
  function readDate(value, name) {
    const d = parseDate(value);
    if (d) return d;
    const shown = value instanceof Date ? "Invalid Date" : typeof value === "string" ? `"${value}"` : String(value);
    tell("error", `nyx.${name}() can't read the date ${shown}.`,
      'Write dates as year-month-day: "2026-11-29", or with a time: "2026-11-29T15:45". A Date or Date.now() works too.');
    return null;
  }

  // Unknown style names get a "Did you mean" instead of being silently ignored
  function readStyle(style, styles, name, fallback) {
    if (style === undefined || style === null || styles.includes(style)) return style == null ? fallback : style;
    const guess = closest(String(style), styles);
    tell("warn", `"${style}" is not a style nyx.${name}() knows.`,
      (guess ? `Did you mean "${guess}"? ` : "") + "Styles: " + styles.map((x) => `"${x}"`).join(", ") + ".");
    return fallback;
  }

  function currencyCode(currency) {
    const raw = String(currency).trim().toUpperCase();
    if (CURRENCY_WORDS[raw]) {
      tell("warn", `Use the 3-letter code "${CURRENCY_WORDS[raw]}" instead of "${currency}".`, `Example: nyx.money(500, "${CURRENCY_WORDS[raw]}")`);
      return CURRENCY_WORDS[raw];
    }
    const known = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("currency") : null;
    if (/^[A-Z]{3}$/.test(raw) && (!known || known.includes(raw))) return raw;
    const sorted = (w) => w.split("").sort().join("");
    const guess = COMMON_CURRENCIES.find((c) => sorted(c) === sorted(raw)) || closest(raw, COMMON_CURRENCIES);
    tell("error", `"${currency}" is not a currency code I know.`,
      (guess ? `Did you mean "${guess}"? ` : "") + 'Use a 3-letter code like "INR", "USD" or "EUR".');
    return null;
  }

  // nyx.money(149999, "INR") -> "₹1,49,999.00";  nyx.money(499, "INR", { decimals: 0 }) -> "₹499"
  nyx.money = function (amount, currency = "USD", options = {}) {
    if (typeof options !== "object" || options === null) {
      tell("warn", "nyx.money()'s third value should be options in { }.", 'Example: nyx.money(499, "INR", { decimals: 0 })');
      options = {};
    }
    const n = readNumber(amount, "money");
    if (n === null) return "";
    const code = currencyCode(currency);
    if (!code) return nyx.number(n);
    const opts = { style: "currency", currency: code };
    if (options.decimals !== undefined) opts.minimumFractionDigits = opts.maximumFractionDigits = options.decimals;
    return new Intl.NumberFormat(options.locale || nyx.locale || CURRENCY_LOCALE[code] || undefined, opts).format(n);
  };

  // nyx.number(1234567) -> "1,234,567";  "short" -> "1.2M";  "percent" (0.25) -> "25%"
  nyx.number = function (value, style) {
    const n = readNumber(value, "number");
    if (n === null) return "";
    style = readStyle(style, ["short", "percent"], "number", "plain");
    const opts = style === "short" ? { notation: "compact", maximumFractionDigits: 1 }
      : style === "percent" ? { style: "percent", maximumFractionDigits: 1 } : {};
    return new Intl.NumberFormat(nyx.locale, opts).format(n);
  };

  // nyx.plural(3, "student") -> "3 students";  nyx.plural(1, "child", "children") -> "1 child"
  nyx.plural = function (count, word, many) {
    const n = readNumber(count, "plural");
    if (n === null) return "";
    if (typeof word !== "string" || !word) {
      tell("error", "nyx.plural() needs the word to count.", 'Example: nyx.plural(3, "student") gives "3 students".');
      return String(n);
    }
    if (Math.abs(n) === 1) return nyx.number(n) + " " + word;
    if (!many) {
      many = /(s|x|z|ch|sh)$/i.test(word) ? word + "es"
        : /[^aeiou]y$/i.test(word) ? word.slice(0, -1) + "ies" : word + "s";
    }
    return nyx.number(n) + " " + many;
  };

  // nyx.ago(date) -> "5 minutes ago" / "yesterday" / "in 2 days"
  nyx.ago = function (date) {
    const d = readDate(date, "ago");
    if (!d) return "";
    const diff = (d.getTime() - Date.now()) / 1000;
    const rtf = new Intl.RelativeTimeFormat(nyx.locale, { numeric: "auto" });
    const steps = [[60, "second"], [3600, "minute", 60], [86400, "hour", 3600], [604800, "day", 86400],
      [2629800, "week", 604800], [31557600, "month", 2629800], [Infinity, "year", 31557600]];
    const abs = Math.abs(diff);
    if (abs < 10) return /^en/.test(rtf.resolvedOptions().locale) ? "just now" : rtf.format(0, "second");
    for (const [limit, unit, size = 1] of steps) {
      if (abs < limit) return rtf.format(Math.round(diff / size), unit);
    }
  };

  // nyx.date(d) -> "29 Nov 2026";  "short" -> "29/11/2026";  "long" -> "Sunday, 29 November 2026";
  // "time" -> "3:45 pm";  "datetime" -> "29 Nov 2026, 3:45 pm"
  const DATE_STYLES = {
    short: { dateStyle: "short" }, medium: { dateStyle: "medium" }, long: { dateStyle: "full" },
    time: { timeStyle: "short" }, datetime: { dateStyle: "medium", timeStyle: "short" },
  };
  nyx.date = function (date, style) {
    const d = readDate(date, "date");
    if (!d) return "";
    style = readStyle(style, Object.keys(DATE_STYLES), "date", "medium");
    return new Intl.DateTimeFormat(nyx.locale, DATE_STYLES[style]).format(d);
  };

  // nyx.escape('<b>hi</b>') -> "&lt;b&gt;hi&lt;/b&gt;"  (safe to put into .html())
  nyx.escape = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ================================================================== *
   * 9. Memory and smart state
   * ================================================================== */

  // nyx.remember("name", "Asha") saves;  nyx.remember("name") reads it back
  // Saved in this browser (localStorage) under "nyx:name", so it survives a refresh.
  let storageWarned = false;
  function storageKey(key, name) {
    if (typeof key === "string" && key.trim()) return "nyx:" + key;
    tell("error", `nyx.${name}() needs a name for the value, in quotes.`, `Example: nyx.${name}("theme"${name === "remember" ? ', "dark"' : ""})`);
    return null;
  }
  nyx.remember = function (key, value) {
    const k = storageKey(key, "remember");
    if (!k) return undefined;
    if (value === undefined) {
      try {
        const raw = localStorage.getItem(k);
        return raw == null ? undefined : JSON.parse(raw);
      } catch (e) {
        return undefined; // storage blocked, or the saved text was damaged
      }
    }
    if (typeof value === "function") {
      tell("error", `nyx.remember("${key}", ...) can't save a function.`, "Save data instead: text, numbers, true/false, lists and objects.");
      return value;
    }
    if (value instanceof NyxList || isElement(value)) {
      tell("error", `nyx.remember("${key}", ...) can't save a page element.`, `Save what you need from it instead, like its text: nyx.remember("${key}", nyx("#name").text())`);
      return value;
    }
    try {
      localStorage.setItem(k, JSON.stringify(value));
    } catch (e) {
      const full = e && (e.name === "QuotaExceededError" || e.code === 22);
      if (full) tell("error", `I couldn't save "${key}": this browser's storage for the site is full.`, "Each site gets about 5 MB. Forget values you no longer need with nyx.forget().");
      else if (!storageWarned) {
        storageWarned = true;
        tell("warn", "This browser isn't letting the page save anything, so nyx.remember() won't last after a refresh.",
          "This happens in some private windows, or when cookies and site data are blocked. Everything else keeps working.");
      }
    }
    return value;
  };
  nyx.forget = function (key) {
    const k = storageKey(key, "forget");
    if (!k) return;
    try { localStorage.removeItem(k); } catch (e) { /* storage blocked: nothing was saved anyway */ }
  };

  const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

  /*
   * const cart = nyx.state({ items: [] }, { remember: "cart" })
   * cart.items.push({ name: "Pen", price: 20 })            // change it like normal data
   * cart.watch(s => nyx("#count").text(s.items.length))    // runs now and after every change
   * cart.undo()  cart.redo()  cart.reset()
   */
  const STATE_METHODS = ["watch", "undo", "redo", "canUndo", "canRedo", "reset", "toJSON"];
  nyx.state = function (initial, options = {}) {
    if (!initial || typeof initial !== "object") {
      const name = typeof initial === "number" ? "count" : typeof initial === "string" ? "text" : "value";
      tell("error", "nyx.state() needs an object in { }, with a name for each value.",
        `Example: nyx.state({ ${name}: ${initial === undefined ? 0 : JSON.stringify(initial)} }), then use state.${name}.`);
      initial = {};
    }
    Object.keys(options).forEach((k) => {
      if (k !== "remember") tell("warn", `"${k}" is not a nyx.state() option.`, (closest(k, ["remember"]) ? 'Did you mean "remember"? ' : "") + 'Example: nyx.state({ score: 0 }, { remember: "game" })');
    });
    const clash = Object.keys(initial).filter((k) => STATE_METHODS.includes(k));
    if (clash.length) {
      tell("error", `"${clash[0]}" can't be a name in nyx.state(), because .${clash[0]}() is one of its tools.`,
        `Choose another name, like "${clash[0]}Value". Reserved names: ${STATE_METHODS.join(", ")}.`);
    }
    const start = clone(initial);
    const data = clone(initial);
    if (options.remember) {
      const saved = nyx.remember(options.remember);
      if (saved && typeof saved === "object") Object.assign(data, saved);
    }
    const watchers = [];
    const past = [];
    const future = [];
    const proxies = new WeakMap();
    let scheduled = false;
    let timeTravel = false;

    function flush() {
      scheduled = false;
      if (options.remember) nyx.remember(options.remember, data);
      watchers.forEach((fn) => fn(root));
    }
    function beforeChange() {
      if (!scheduled) {
        scheduled = true;
        if (!timeTravel) { past.push(clone(data)); future.length = 0; if (past.length > 100) past.shift(); }
        queueMicrotask(flush);
      }
    }
    function replaceWith(snapshot) {
      if (Array.isArray(data)) { data.length = 0; data.push(...snapshot); return; }
      Object.keys(data).forEach((k) => delete data[k]);
      Object.assign(data, snapshot);
    }

    const api = {
      // Runs fn now and after every change. Returns { stop } to stop watching.
      watch(fn) {
        if (typeof fn !== "function") {
          tell("error", ".watch() needs a function to run after every change.", "Example: cart.watch((c) => nyx(\"#count\").text(c.items.length));");
          return { stop() {} };
        }
        watchers.push(fn);
        fn(root);
        return { stop() { const i = watchers.indexOf(fn); if (i >= 0) watchers.splice(i, 1); } };
      },
      undo() {
        if (!past.length) return false;
        future.push(clone(data));
        replaceWith(past.pop());
        timeTravel = true; beforeChange(); timeTravel = false;
        return true;
      },
      redo() {
        if (!future.length) return false;
        past.push(clone(data));
        replaceWith(future.pop());
        timeTravel = true; beforeChange(); timeTravel = false;
        return true;
      },
      canUndo() { return past.length > 0; },
      canRedo() { return future.length > 0; },
      reset() { beforeChange(); replaceWith(clone(start)); },
      toJSON() { return clone(data); },
    };

    function wrap(obj, isRoot) {
      if (proxies.has(obj)) return proxies.get(obj);
      const p = new Proxy(obj, {
        get(target, key) {
          if (isRoot && key in api) return api[key];
          const v = target[key];
          return v && typeof v === "object" ? wrap(v, false) : v;
        },
        set(target, key, value) {
          if (target[key] === value) return true;
          beforeChange();
          target[key] = value && typeof value === "object" ? clone(value) : value;
          return true;
        },
        deleteProperty(target, key) {
          beforeChange();
          delete target[key];
          return true;
        },
      });
      proxies.set(obj, p);
      return p;
    }
    const root = wrap(data, true);
    return root;
  };

  /* ================================================================== *
   * 10. Form checking
   * ================================================================== */

  const RULES = {
    "required": (v, arg, form, control) => {
      if (String(v).trim() !== "") return true;
      const first = control && fieldElements(control)[0];
      if (first && first.type === "checkbox" && fieldElements(control).length === 1) return 'Tick "{field}" to continue.';
      if (first && (first.type === "radio" || first.type === "checkbox" || first.tagName === "SELECT")) return "Choose an option for {field}.";
      return "{field} is required.";
    },
    "email": (v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) || "{field} doesn't look like an email address.",
    "number": (v) => !v || !isNaN(Number(v)) || "{field} must be a number.",
    "whole number": (v) => !v || /^-?\d+$/.test(v.trim()) || "{field} must be a whole number, without decimals.",
    "phone": (v) => !v || /^\+?[\d\s()-]{7,16}$/.test(v) || "{field} doesn't look like a phone number.",
    "url": (v) => !v || /^https?:\/\/\S+\.\S+/.test(v) || "{field} must start with http:// or https://.",
    "letters": (v) => !v || /^[\p{L}\s.'-]+$/u.test(v) || "{field} can only have letters and spaces.",
    "min": (v, n) => !v || v.length >= +n || `{field} needs at least ${n} characters.`,
    "max": (v, n) => !v || v.length <= +n || `{field} can have at most ${n} characters.`,
    "at least": (v, n) => !v || Number(v) >= +n || `{field} must be ${n} or more.`,
    "at most": (v, n) => !v || Number(v) <= +n || `{field} must be ${n} or less.`,
    "has number": (v) => !v || /\d/.test(v) || "{field} needs at least one number.",
    "has uppercase": (v) => !v || /[A-Z]/.test(v) || "{field} needs at least one capital letter.",
    "has lowercase": (v) => !v || /[a-z]/.test(v) || "{field} needs at least one small letter.",
    "has symbol": (v) => !v || /[^\w\s]/.test(v) || "{field} needs at least one symbol, like ! or @.",
    "same as": (v, other, form) => {
      const o = form.elements[other];
      return !o || v === fieldValue(o) || `{field} must match ${fieldName(o)}.`;
    },
  };
  // Rules that need a number after them, and the one that needs a field name
  const NUMBER_RULES = ["min", "max", "at least", "at most"];
  const FIELD_RULES = ["same as"];
  let RULE_NAMES = [];
  const sortRules = () => { RULE_NAMES = Object.keys(RULES).sort((a, b) => b.length - a.length); };
  sortRules();

  // nyx.rule("not admin", (value) => value !== "admin" || "{field} can't be admin.")
  nyx.rule = function (name, fn) {
    const clean = typeof name === "string" ? name.trim().toLowerCase().replace(/\s+/g, " ") : "";
    if (!clean || typeof fn !== "function") {
      tell("error", "nyx.rule() needs a name and a function.",
        'Example: nyx.rule("not admin", (value) => value !== "admin" || "{field} can\'t be admin.")');
      return;
    }
    if (RULES[clean]) tell("warn", `The rule "${clean}" already exists. Your version replaces it.`);
    RULES[clean] = fn;
    sortRules();
  };

  // The value of a form field. Radio buttons share one name; a ticked box counts as filled in.
  function fieldValue(control) {
    if (typeof RadioNodeList !== "undefined" && control instanceof RadioNodeList) {
      const boxes = Array.from(control);
      if (boxes.some((b) => b.type === "checkbox")) return boxes.filter((b) => b.checked).map((b) => b.value).join(",");
      return control.value;
    }
    if (control.type === "checkbox") return control.checked ? control.value || "on" : "";
    if (control.type === "radio") return control.checked ? control.value : "";
    if (control.multiple && control.selectedOptions) return Array.from(control.selectedOptions).map((o) => o.value).join(",");
    return control.value;
  }
  const fieldElements = (control) =>
    (typeof RadioNodeList !== "undefined" && control instanceof RadioNodeList ? Array.from(control) : [control]);

  function fieldName(control) {
    const els = fieldElements(control);
    const input = els[0];
    // A group of radio buttons or checkboxes is named by its <fieldset>'s <legend>
    const legend = els.length > 1 && input.closest("fieldset") && input.closest("fieldset").querySelector("legend");
    const label = !legend && input.id && document.querySelector(`label[for="${input.id}"]`);
    const wrap = !legend && !label && els.length === 1 && input.closest("label");
    const text = (legend && legend.textContent) || (label && label.textContent) || (wrap && wrap.textContent)
      || input.getAttribute("aria-label") || input.placeholder || input.name;
    return text.trim().replace(/\s*\*$/, "").replace(/:$/, "");
  }

  function parseRules(text, field, form) {
    if (typeof text !== "string") {
      tell("error", `The rules for "${field}" should be text in quotes.`, `Example: ${field}: "required, min 2"`);
      return [];
    }
    return text.split(",").map((s) => s.trim()).filter(Boolean).map((raw) => {
      const token = raw.toLowerCase().replace(/\s+/g, " ");
      const name = RULE_NAMES.find((r) => token === r || token.startsWith(r + " "));
      if (!name) {
        const guess = closest(token.replace(/\s+\S*\d\S*$/, ""), RULE_NAMES);
        tell("error", `"${raw}" is not a rule I know (field "${field}").`,
          guess ? `Did you mean "${guess}"?` : "Rules I know: " + Object.keys(RULES).join(", "));
        return null;
      }
      // Keep the original capitals after the rule name: "same as newPassword"
      const arg = raw.replace(/\s+/g, " ").slice(name.length).trim();
      if (NUMBER_RULES.includes(name) && (arg === "" || isNaN(Number(arg)))) {
        tell("error", `The rule "${name}" needs a number after it (field "${field}").`, `Example: "${name} ${name.startsWith("at") ? 18 : 8}"`);
        return null;
      }
      if (FIELD_RULES.includes(name) && !form.elements[arg]) {
        const names = Array.from(form.elements).map((el) => el.name).filter(Boolean);
        const guess = closest(arg, names);
        tell("error", `"${raw}": the form has no field named "${arg}" (field "${field}").`,
          guess ? `Did you mean "same as ${guess}"?` : "Write the other field's name, like \"same as password\".");
        return null;
      }
      return { name, arg };
    }).filter(Boolean);
  }

  let errorStyleAdded = false;
  function addErrorStyle() {
    if (errorStyleAdded) return;
    errorStyleAdded = true;
    const style = document.createElement("style");
    // :where() keeps these weak, so any CSS of your own wins
    style.textContent = ':where(.nyx-error){display:block;color:#d70015;font-size:.85em;margin-top:4px}'
      + ':where(input,select,textarea)[aria-invalid="true"]{border-color:#d70015}';
    document.head.prepend(style);
  }

  /*
   * nyx.check("#signup", {
   *   email: "required, email",
   *   password: "required, min 8, has number",
   * }).submit(data => { ... })   // only runs when everything is valid
   */
  const noCheck = { ok: () => false, submit() { return this; }, showError() { return this; } };
  nyx.check = function (formSelector, rules) {
    const form = nyx(formSelector).get();
    if (!form) return noCheck;
    if (form.tagName !== "FORM") {
      tell("error", `nyx.check() works on a <form>, but "${formSelector}" is a <${form.tagName.toLowerCase()}>.`, "Wrap your inputs in a <form> and check that instead.");
      return noCheck;
    }
    if (!rules || typeof rules !== "object") {
      tell("error", "nyx.check() needs the rules in { }, one line per field name.", 'Example: nyx.check("#signup", { email: "required, email" })');
      return noCheck;
    }
    form.noValidate = true; // Nyx shows the messages, so the browser's own pop-ups would only get in the way
    addErrorStyle();
    const parsed = {};
    Object.entries(rules).forEach(([name, text]) => {
      if (!form.elements[name]) {
        const names = Array.from(form.elements).map((el) => el.name).filter(Boolean);
        const guess = closest(name, names);
        tell("error", `The form has no field named "${name}".`,
          guess ? `Did you mean "${guess}"?` : `Give the input a name, like <input name="${name}">.`);
        return;
      }
      parsed[name] = parseRules(text, name, form);
    });

    // Where a field's message goes: after the field (or its <label>), or at the end of its group's <fieldset>
    function noteFor(name) {
      const control = form.elements[name];
      const els = fieldElements(control);
      const id = ((els.length === 1 && els[0].id) || "nyx-" + name) + "-error";
      let note = document.getElementById(id);
      if (!note) {
        note = document.createElement("small");
        note.className = "nyx-error";
        note.id = id;
        note.hidden = true;
        const last = els[els.length - 1];
        const set = els.length > 1 && last.closest("fieldset");
        if (set) set.appendChild(note);
        else (last.closest("label") || last).insertAdjacentElement("afterend", note);
        els.forEach((el) => el.setAttribute("aria-describedby", id));
      }
      return note;
    }
    function show(name, problem) {
      const note = noteFor(name);
      note.textContent = problem || "";
      note.hidden = !problem;
      fieldElements(form.elements[name]).forEach((el) => el.setAttribute("aria-invalid", problem ? "true" : "false"));
    }
    function checkField(name) {
      const control = form.elements[name];
      const value = fieldValue(control);
      let problem = null;
      for (const rule of parsed[name]) {
        const result = RULES[rule.name](value, rule.arg, form, control);
        if (result !== true && result !== undefined) {
          problem = String(result === false ? "{field} isn't right." : result).replace("{field}", fieldName(control));
          break;
        }
      }
      show(name, problem);
      return problem;
    }

    const touched = new Set();
    Object.keys(parsed).forEach((name) => {
      fieldElements(form.elements[name]).forEach((el) => {
        const recheck = () => { touched.add(name); checkField(name); };
        el.addEventListener("blur", recheck);
        el.addEventListener("change", recheck);
        el.addEventListener("input", () => {
          if (touched.has(name)) checkField(name);
          Object.keys(parsed).forEach((other) => {
            if (touched.has(other) && parsed[other].some((r) => r.name === "same as" && r.arg === name)) checkField(other);
          });
        });
      });
    });

    const api = {
      // Check every field now. Puts the cursor in the first field with a problem.
      ok(focus = true) {
        let first = null;
        Object.keys(parsed).forEach((name) => {
          touched.add(name);
          if (checkField(name) && !first) first = fieldElements(form.elements[name])[0];
        });
        if (first && focus) first.focus();
        return !first;
      },
      // Runs fn(data, form) when the form is sent and every rule passes
      submit(fn) {
        if (typeof fn !== "function") {
          tell("error", ".submit() needs a function to run when the form is sent.", "Example: .submit((data) => { print(data); })");
          return api;
        }
        form.addEventListener("submit", (e) => {
          e.preventDefault();
          if (api.ok()) fn(nyx(form).formData(), form);
        });
        return api;
      },
      // Show your own message under a field, or the server's answer: showError("email", error). Typing in the field clears it.
      showError(name, message) {
        if (!form.elements[name]) {
          tell("error", `.showError(): the form has no field named "${name}".`);
          return api;
        }
        // Given the error from a failed request, show the server's own words when it sent some
        if (message && typeof message === "object" && typeof message.message === "string") {
          const said = message.data && typeof message.data === "object" && (message.data.message || (message.data.data && message.data.data.message));
          message = said || message.message;
        }
        show(name, message);
        const first = fieldElements(form.elements[name])[0];
        if (message && first.focus) first.focus();
        return api;
      },
    };
    return api;
  };

  /* ================================================================== *
   * 11. Typo-proof search
   * ================================================================== */

  function wordScore(text, word) {
    if (text.includes(word)) return text.indexOf(word) === 0 ? 0 : 1;
    if (word.length < 3) return null;
    let best = Infinity;
    text.split(/[\s,.-]+/).forEach((w) => {
      const d = Math.min(distance(w, word), distance(w.slice(0, word.length), word));
      best = Math.min(best, d);
    });
    const allowed = Math.floor(word.length / 4) + 1;
    return best <= allowed ? 2 + best : null;
  }

  // Lowercase, and ignore accents, so "Bengalūru" matches "bengaluru"
  const plainText = (v) => String(v == null ? "" : v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const searchWords = (query) => plainText(query).trim().split(/\s+/).filter(Boolean);

  // Score every item; items missing a word are dropped. Exact matches push out typo matches.
  function rank(items, textOf, words) {
    const scored = [];
    items.forEach((item, index) => {
      const text = textOf(item);
      let total = 0;
      let exact = true;
      for (const w of words) {
        const sc = wordScore(text, w);
        if (sc === null) return;
        if (sc > 1) exact = false;
        total += sc;
      }
      scored.push({ item, index, total, exact });
    });
    return scored.some((r) => r.exact) ? scored.filter((r) => r.exact) : scored;
  }

  // Read "city" or "address.city" from an object
  const readPath = (item, path) => String(path).split(".").reduce((v, k) => (v == null ? v : v[k]), item);

  // nyx.search(people, "rahul kumr", ["name", "city"]) -> matching people, best first
  nyx.search = function (list, query, keys) {
    if (list instanceof NyxList) {
      tell("error", "nyx.search() searches a list of data. For elements on the page, use .search() on them.", 'Example: nyx("#cities li").search("kolkata")');
      return [];
    }
    if (!Array.isArray(list)) {
      tell("error", "nyx.search() needs a list in [ ] to search.", 'Example: nyx.search(["Kolkata", "Delhi"], "kolkta")');
      return [];
    }
    if (typeof keys === "string") {
      tell("warn", `Put the field names in a list: ["${keys}"].`, `Example: nyx.search(students, "asha", ["${keys}"])`);
      keys = [keys];
    }
    if (keys !== undefined && !Array.isArray(keys)) {
      tell("error", "The third value of nyx.search() should be a list of field names.", 'Example: nyx.search(students, "asha", ["name", "city"])');
      return [];
    }
    if (keys && list.length && typeof list[0] === "object") {
      const known = Object.keys(list[0]);
      keys.forEach((k) => {
        if (!list.some((item) => item && readPath(item, k) !== undefined)) {
          const guess = closest(String(k).split(".")[0], known);
          tell("warn", `No item in the list has a field called "${k}".`, guess ? `Did you mean "${guess}"?` : "Fields in the first item: " + known.join(", "));
        }
      });
    }
    const words = searchWords(query);
    if (!words.length) return list.slice();
    const textOf = (item) => plainText(keys
      ? keys.map((k) => readPath(item, k)).filter((v) => v != null).join(" ")
      : (item && typeof item === "object" ? Object.values(item).join(" ") : item));
    return rank(list, textOf, words).sort((a, b) => a.total - b.total || a.index - b.index).map((r) => r.item);
  };

  // nyx("#cities li").search("kolkta") -> the elements whose text matches, in page order
  NyxList.prototype.search = function (query) {
    const words = searchWords(query);
    if (!words.length) return new NyxList(this.elements.slice(), this.selector);
    const kept = rank(this.elements, (el) => plainText(el.textContent), words).sort((a, b) => a.index - b.index);
    return new NyxList(kept.map((r) => r.item), this.selector);
  };

  // nyx.closest("mumbay", cities) -> "Mumbai", or null when nothing is close enough
  nyx.closest = function (word, choices) {
    if (!Array.isArray(choices)) {
      tell("error", "nyx.closest() needs a list of choices in [ ].", 'Example: nyx.closest("mumbay", ["Mumbai", "Delhi"])');
      return null;
    }
    return closest(String(word == null ? "" : word), choices.map(String));
  };

  /* ================================================================== *
   * 12. Everyday helpers
   * ================================================================== */

  // nyx.toast("Saved!", "success")   types: info, success, warn, error
  let toastBox = null;
  nyx.toast = function (message, type = "info", time = "3 seconds") {
    if (!toastBox) {
      const style = document.createElement("style");
      style.textContent = `
        .nyx-toasts{position:fixed;right:0;bottom:0;z-index:99999;display:flex;flex-direction:column;gap:8px;
          padding:16px max(16px,env(safe-area-inset-right,0px)) calc(16px + env(safe-area-inset-bottom,0px)) 16px;pointer-events:none}
        .nyx-toast{pointer-events:auto;max-width:320px;padding:10px 14px;border-radius:10px;font:500 14px/1.4 -apple-system,system-ui,sans-serif;
          color:#fff;background:#2c2c2e;box-shadow:0 8px 24px rgba(0,0,0,.25);border-left:4px solid #0a84ff}
        .nyx-toast.success{border-left-color:#30d158}.nyx-toast.error{border-left-color:#ff453a}.nyx-toast.warn{border-left-color:#ff9f0a}`;
      document.head.appendChild(style);
      toastBox = document.createElement("div");
      toastBox.className = "nyx-toasts";
      toastBox.setAttribute("role", "status");
      document.body.appendChild(toastBox);
    }
    const TYPES = ["info", "success", "warn", "error"];
    if (!TYPES.includes(type)) {
      const guess = closest(String(type), TYPES);
      tell("warn", `"${type}" is not a toast type.`, (guess ? `Did you mean "${guess}"? ` : "") + 'Types: "info", "success", "warn", "error".');
      type = guess || "info";
    }
    const t = nyx.create("div", { class: "nyx-toast " + type, text: message });
    if (type === "error") t.attr("role", "alert");
    toastBox.appendChild(t.get());
    t.fadeIn("200ms").wait(time).fadeOut("300ms").done(() => t.remove());
    return t;
  };

  // nyx.copy("text").then(ok => ...)
  nyx.copy = async function (text) {
    if (text instanceof NyxList || isElement(text)) {
      tell("error", "nyx.copy() copies text, not an element.", 'Copy the element\'s text instead: nyx.copy(nyx("#code").text())');
      return false;
    }
    if (text && typeof text === "object") text = JSON.stringify(text, null, 2); // lists and objects: copy them as readable JSON
    text = String(text == null ? "" : text);
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
      ta.remove();
      return ok;
    }
  };

  // nyx.say("Hello class") reads text aloud. await it to wait until it's finished; .stop() stops it.
  nyx.say = function (text, { rate = 1, pitch = 1, lang } = {}) {
    let utterance = null;
    const speech = new Promise((resolve) => {
      if (!("speechSynthesis" in global)) {
        tell("warn", "This browser can't read text aloud.");
        return resolve(false);
      }
      speechSynthesis.cancel();
      utterance = new SpeechSynthesisUtterance(String(text == null ? "" : text));
      utterance.rate = rate; utterance.pitch = pitch;
      if (lang) utterance.lang = lang;
      utterance.onend = () => resolve(true);
      utterance.onerror = () => resolve(false);
      speechSynthesis.speak(utterance);
    });
    speech.stop = () => { if (utterance && "speechSynthesis" in global) speechSynthesis.cancel(); };
    return speech;
  };
  nyx.quiet = () => "speechSynthesis" in global && speechSynthesis.cancel(); // stops any speech

  // nyx.shortcut("mod+k", fn)   "mod" means Ctrl on Windows, Cmd on Mac
  const MODIFIERS = { ctrl: "ctrl", control: "ctrl", mod: "mod", cmd: "meta", command: "meta", meta: "meta",
    shift: "shift", alt: "alt", option: "alt" };
  const KEY_NAMES = { esc: "escape", escape: "escape", enter: "enter", return: "enter", space: " ", spacebar: " ",
    up: "arrowup", down: "arrowdown", left: "arrowleft", right: "arrowright", tab: "tab", del: "delete", delete: "delete", backspace: "backspace" };
  const typingIn = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  nyx.shortcut = function (combo, fn) {
    const none = { stop() {} };
    if (typeof combo !== "string" || !combo.trim()) {
      tell("error", "nyx.shortcut() needs the keys, like \"mod+k\".", 'Example: nyx.shortcut("mod+k", () => nyx("#search").focus())');
      return none;
    }
    if (typeof fn !== "function") {
      tell("error", `nyx.shortcut("${combo}") needs a function to run.`, `Example: nyx.shortcut("${combo}", () => { ... })`);
      return none;
    }
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    const parts = combo.toLowerCase().split("+").map((p) => p.trim());
    let key = parts.pop() || "+";
    key = KEY_NAMES[key] || key;
    const mods = [];
    for (const p of parts) {
      if (!MODIFIERS[p]) {
        const guess = closest(p, Object.keys(MODIFIERS));
        tell("error", `"${p}" in "${combo}" is not a key I know.`, (guess ? `Did you mean "${guess}"? ` : "") + "Use ctrl, cmd, mod, shift or alt, joined with +.");
        return none;
      }
      mods.push(MODIFIERS[p]);
    }
    const want = {
      ctrl: mods.includes("ctrl") || (mods.includes("mod") && !isMac),
      meta: mods.includes("meta") || (mods.includes("mod") && isMac),
      shift: mods.includes("shift"),
      alt: mods.includes("alt"),
    };
    // On a Mac, Alt+K types "˚", so letters and digits are also matched by the key's position
    const code = /^[a-z]$/.test(key) ? "Key" + key.toUpperCase() : /^[0-9]$/.test(key) ? "Digit" + key : null;
    const handler = (e) => {
      const pressed = (e.key || "").toLowerCase();
      if ((pressed === key || (code && e.code === code)) && e.ctrlKey === want.ctrl && e.metaKey === want.meta &&
        e.shiftKey === want.shift && e.altKey === want.alt) {
        // A single key like "/" shouldn't fire while someone is typing in a box (Esc still does: it means "cancel")
        if (!want.ctrl && !want.meta && !want.alt && key !== "escape" && typingIn(document.activeElement)) return;
        e.preventDefault();
        fn(e);
      }
    };
    document.addEventListener("keydown", handler);
    return { stop: () => document.removeEventListener("keydown", handler) };
  };

  // nyx.online(isOnline => ...) runs now and whenever the connection changes
  nyx.online = function (fn) {
    if (typeof fn !== "function") {
      tell("error", "nyx.online() needs a function to run when the connection changes.", "Example: nyx.online((online) => nyx(\"#offline\").toggle(!online))");
      return { stop() {} };
    }
    const on = () => fn(true);
    const off = () => fn(false);
    fn(navigator.onLine);
    global.addEventListener("online", on);
    global.addEventListener("offline", off);
    return { stop() { global.removeEventListener("online", on); global.removeEventListener("offline", off); } };
  };

  // nyx.chart("#box", { Food: 120, Travel: 60 }, { format: v => "$" + v })
  nyx.chart = function (selector, data, { format = (v) => nyx.number(v), color = "currentColor" } = {}) {
    const box = nyx(selector).get();
    if (!box) return nyx(null);
    if (!data || typeof data !== "object") {
      tell("error", "nyx.chart() needs the data as an object: names and numbers.", 'Example: nyx.chart("#marks", { Maths: 92, Science: 85 })');
      return nyx(box);
    }
    const rows = (Array.isArray(data) ? data : Object.entries(data)).map(([label, v]) => [String(label), v]);
    const bad = rows.find(([, v]) => typeof v !== "number" || !Number.isFinite(v));
    if (bad) {
      tell("error", `nyx.chart(): the value for "${bad[0]}" is ${JSON.stringify(bad[1])}, not a number.`,
        "Every value must be a number. Values from inputs are text: use Number(...) first.");
      return nyx(box);
    }
    const max = Math.max(1, ...rows.map(([, v]) => v));
    const rowH = 30;
    const longest = Math.max(0, ...rows.map(([label]) => label.length));
    const labelW = Math.min(180, Math.max(60, longest * 7.5 + 14)); // room for the longest label
    const width = 400 + Math.max(0, labelW - 96);
    const barMax = width - labelW - 90;
    const esc = nyx.escape;
    const bars = rows.map(([label, v], i) => {
      const y = i * rowH;
      const w = Math.max(2, (Math.max(0, v) / max) * barMax);
      return `<text x="${labelW - 8}" y="${y + 19}" text-anchor="end" fill="currentColor" font-size="13">${esc(label)}</text>
        <rect x="${labelW}" y="${y + 6}" width="${w.toFixed(1)}" height="18" rx="3" fill="${esc(color)}"/>
        <text x="${labelW + w + 6}" y="${y + 19}" fill="currentColor" font-size="13" style="font-variant-numeric:tabular-nums">${esc(format(v))}</text>`;
    }).join("");
    const summary = "Bar chart: " + rows.map(([label, v]) => label + " " + format(v)).join(", ");
    box.innerHTML = `<svg viewBox="0 0 ${width} ${Math.max(rowH, rows.length * rowH)}" width="100%" role="img" aria-label="${esc(summary)}">${bars}</svg>`;
    return nyx(box);
  };

  // .fadeOut(400, fn) is jQuery's way. In Nyx the function would be ignored, so explain .done(fn) instead.
  ["fadeIn", "fadeOut", "fadeToggle", "slideDown", "slideUp", "slideToggle", "animate", "move", "shake", "pulse", "bounce", "wait"].forEach((name) => {
    const original = NyxList.prototype[name];
    if (!original) return;
    NyxList.prototype[name] = function (...args) {
      if (args.some((a) => typeof a === "function")) {
        tell("warn", `.${name}() doesn't take a function. To run code after it, add .done(...).`,
          `Example: nyx("#box").${name}(${name === "animate" ? '{ opacity: 0.5 }, "400ms"' : name === "move" ? '100, 0' : name === "wait" ? '"1 second"' : '"400ms"'}).done(() => { ... })`);
        args = args.filter((a) => typeof a !== "function");
      }
      return original.apply(this, args);
    };
  });

  /*
   * jQuery habits. Nyx has its own names; when jQuery's turn up, Nyx says what to write instead.
   * Each habit is explained once per page, so the console doesn't fill up.
   */
  // Told once per line of your code. Code without a file (like the docs' examples) is told once per run.
  const habitsTold = new Set();
  const habitsThisTurn = new Set();
  function firstTime(key) {
    const where = callerLocation(new Error().stack);
    const id = key + (where ? " @ " + where.url + ":" + where.line : "");
    const seen = where ? habitsTold : habitsThisTurn;
    if (seen.has(id)) return false;
    seen.add(id);
    if (!where && habitsThisTurn.size === 1) setTimeout(() => habitsThisTurn.clear(), 0);
    return true;
  }
  function jqueryHabit(name, nyxWay, example) {
    if (!firstTime(name)) return;
    tell("tip", `.${name}() is jQuery's name. In Nyx, use ${nyxWay}.`, example ? "Example: " + example : "");
  }
  // jQuery methods Nyx doesn't have: explain once, then do the Nyx equivalent so the page keeps working
  const LIST_HABITS = {
    delay: ['.wait("1 second")', 'nyx("#box").fadeOut().wait("1 second").fadeIn()', function (ms) { return this.wait(ms); }],
    size: [".count()", 'nyx("li").count()', function () { return this.count(); }],
    one: [".once()", 'nyx("#btn").once("click", () => { ... })', function (...a) { return this.once(...a); }],
    serialize: [".formData()", 'nyx("#signup").formData()', function () {
      const form = this.elements[0];
      return form && form.tagName === "FORM" ? new URLSearchParams(new FormData(form)).toString() : "";
    }],
    serializeArray: [".formData()", 'nyx("#signup").formData()', function () {
      const data = this.formData();
      return Object.entries(data).flatMap(([name, v]) => [].concat(v).map((value) => ({ name, value })));
    }],
    bind: [".on()", 'nyx("#btn").on("click", () => { ... })', function (...a) { return this.on(...a); }],
    live: [".on() with a child selector", 'nyx("#list").on("click", "li", (event, item) => { ... })', function (...a) { return this.on(...a); }],
    delegate: [".on() with a child selector", 'nyx("#list").on("click", "li", (event, item) => { ... })', function (sel, event, fn) { return this.on(event, sel, fn); }],
    unbind: [".off()", 'nyx("#btn").off("click")', function (...a) { return this.off(...a); }],
    die: [".off()", 'nyx("#list").off("click")', function (...a) { return this.off(...a); }],
    undelegate: [".off()", 'nyx("#list").off("click")', function (sel, event, fn) { return this.off(event, fn); }],
    promise: [".done(fn)", 'nyx("#box").fadeOut().done(() => { ... })', function () { return this; }],
    position: [".offset()", 'nyx("#box").offset().top', function () { return this.offset(); }],
    end: ["a variable for the first list", 'const list = nyx("#list"); list.find("li").hide(); list.addClass("done");', function () { return this; }],
    addBack: ["a variable for the first list", 'const list = nyx("#list");', function () { return this; }],
  };
  Object.entries(LIST_HABITS).forEach(([name, [way, example, run]]) => {
    if (NyxList.prototype[name]) return;
    NyxList.prototype[name] = function (...args) { jqueryHabit(name, way, example); return run.apply(this, args); };
  });
  // jQuery's $.something helpers: explain, then do the job the plain JavaScript way
  const NYX_HABITS = {
    ajax: ["nyx.request({ url, method, data })", (o = {}) => nyx.request(Object.assign({}, o, { method: o.method || o.type || "GET" }))],
    getJSON: ["nyx.get(url)", (url, data) => nyx.get(url, data)],
    each: ["list.forEach((item) => { ... })", (list, fn) => { Array.from(list || []).forEach((v, i) => fn.call(v, i, v)); return list; }],
    extend: ["Object.assign(target, more)", (...objs) => Object.assign(...objs)],
    trim: ['text.trim()', (t) => String(t == null ? "" : t).trim()],
    isArray: ["Array.isArray(value)", (v) => Array.isArray(v)],
    parseJSON: ["JSON.parse(text)", (t) => JSON.parse(t)],
  };
  Object.entries(NYX_HABITS).forEach(([name, [way, run]]) => {
    if (nyx[name]) return;
    nyx[name] = function (...args) {
      if (firstTime("$." + name)) tell("tip", `nyx.${name}() copies jQuery's $.${name}(). In Nyx, use ${way}.`);
      return run(...args);
    };
  });

  // Listen to Nyx's own messages (great for showing them on the page). Returns { stop }.
  nyx.listen = function (fn) {
    if (typeof fn !== "function") {
      tell("error", "nyx.listen() needs a function to run for each message.", "Example: nyx.listen((m) => nyx(\"#log\").append(nyx.create(\"li\", { text: m.message })))");
      return { stop() {} };
    }
    messageListeners.push(fn);
    return { stop() { const i = messageListeners.indexOf(fn); if (i >= 0) messageListeners.splice(i, 1); } };
  };

  /*
   * JavaScript's own errors, in plain English.
   * nyx.explain(error) -> { message, hint } or null.  Uncaught errors are explained in the console
   * automatically; turn that off with nyx.explainErrors = false.
   */
  const JS_ERRORS = [
    [/^(?:ReferenceError: )?(\$|jQuery) is not defined/, (m) => [`${m[1]} is jQuery's name, and jQuery isn't on this page.`,
      'With Nyx, write nyx(...) instead: nyx("#menu") rather than $("#menu").']],
    [/\.(done|fail|always|success|error|then)\(?\.{0,3}\)? is not a function|(?:^|\.)(done|fail|always|success)\b.* is not a function/, (m) => [`.${m[1] || m[2]}() on a request is jQuery's style.`,
      "Nyx requests use await: try { const data = await nyx.get(url); } catch (error) { ... }"]],
    [/^(?:ReferenceError: )?([\w$]+) is not defined/, (m) => [`"${m[1]}" doesn't exist here.`,
      `Check the spelling (capital letters count), and that you created it with const or let before using it. Text needs quotes: "${m[1]}".`]],
    [/Cannot read propert(?:y|ies) of (undefined|null)(?: \(reading '([^']+)'\))?|can't access property "([^"]+)",? .* is (undefined|null)|(\S+) is (undefined|null)$/, (m) => {
      const prop = m[2] || m[3];
      return [`You used ${prop ? "." + prop : "something"} on a value that is empty (${m[1] || m[4] || m[6]}).`,
        "Usually: a name with a typo, a selector or search that found nothing, or data that hasn't arrived yet (a missing await)."];
    }],
    [/([\w$.]+) is not a function/, (m) => [`${m[1]} is not a function, so it can't be called with ( ).`,
      "Check the method's spelling and capitals, and that you're calling it on the right thing."]],
    [/await is only valid in async functions|await is a reserved word|await.* only valid/, () => ["await was used outside an async function.",
      "Add async to the function around it: async () => { ... }"]],
    [/Assignment to constant variable|invalid assignment to const/, () => ["A const was given a new value.",
      "Use let instead of const for values that change, like counters."]],
    [/Cannot access '([^']+)' before initialization|can't access lexical declaration '([^']+)' before initialization/, (m) => [`"${m[1] || m[2]}" was used before the line that creates it.`,
      "Move the const or let line above the place where it's used."]],
    [/is not iterable/, () => ["You tried to loop over something that isn't a list.", "Check that the value is an array, like [1, 2, 3]. Data from a server may need await."]],
    [/Unexpected end of input|missing \} after|expected '}'/, () => ["The code ends too early: a { ( or [ is never closed.", "Count your brackets: every { needs a }, every ( needs a )."]],
    [/missing \) after argument list|Unexpected token|expected expression|Unexpected identifier|Unexpected string|unterminated string|Invalid or unexpected token/, () => ["JavaScript couldn't read this code: something is missing or extra.",
      "Look near the line it names for a missing comma, quote or bracket, or an extra one."]],
  ];
  nyx.explain = function (error) {
    if (!error) return null;
    if (error.name === "NyxRequestError") return { message: error.message, hint: error.hint || "" };
    const text = String(error.message || error);
    for (const [pattern, describe] of JS_ERRORS) {
      const m = text.match(pattern);
      if (m) { const [message, hint] = describe(m); return { message, hint }; }
    }
    return null;
  };
  nyx.explainErrors = true;
  function explainUncaught(error, where) {
    if (!nyx.explainErrors || !error || error.name === "NyxRequestError") return; // Nyx already explained its own
    const help = nyx.explain(error);
    if (help) tell("tip", "That error means: " + help.message, help.hint, where || callerLocation(error.stack) || null);
  }
  if (typeof global.addEventListener === "function") {
    global.addEventListener("error", (e) => {
      if (e.filename && !/^(https?|file):/.test(e.filename)) return; // browser extensions: not your code
      // Errors in code made from text (like the docs' examples) have no real file to point at
      const frames = String((e.error && e.error.stack) || "").split("\n").filter((l) => /:\d+:\d+|\s>\s/.test(l));
      const fromText = frames.length && /\beval at\b|<anonymous>:\d|\s>\s/.test(frames[0]);
      const where = !fromText && e.filename && e.lineno ? { file: e.filename.split(/[?#]/)[0].split("/").pop(), line: e.lineno, url: e.filename } : null;
      explainUncaught(e.error || { message: e.message }, where);
    });
    global.addEventListener("unhandledrejection", (e) => explainUncaught(e.reason));
  }

  // Settings
  nyx.explainMissing = true; // set to false to stop "Nothing matches" messages
  nyx.quietMode = false;     // set to true to stop Nyx writing to the console

  nyx.help = function () {
    console.info([
      "Nyx cheat sheet",
      '  nyx("#id").text("Hi")            change text',
      '  nyx(".btn").on("click", fn)      react to clicks',
      '  nyx("#nav").picker("li")         clicked item gets the "active" class',
      '  nyx("#nav a").markCurrent()      mark the link to the page you are on',
      '  nyx("#box").fadeOut()            animate',
      '  await nyx.get("/api/posts")      load data from a server',
      '  await nyx.post("/api", data)     send data to a server',
      '  nyx.wp.ajax("action", data)      WordPress admin-ajax',
      '  nyx.after("2 seconds", fn)       wait, then run',
      '  nyx.money(99, "INR")             format money',
      '  nyx.date(d)  nyx.ago(d)          show dates, "5 minutes ago"',
      '  nyx.plural(3, "student")         "3 students"',
      '  nyx("#box").outerWidth()         measure an element',
      "  nyx.state({...})                 data that remembers and can undo",
      '  nyx.check("#form", rules)        check a form with short rules',
      '  nyx.rule("name", fn)             make your own form rule',
      "  nyx.search(list, text)           search that forgives typos",
      '  nyx("li").search(text)           the matching elements on the page',
      '  nyx.toast("Saved")               small pop-up message',
      '  nyx.explain(error)               an error in plain English',
    ].join("\n"));
  };

  // If another script already uses the name "nyx", give it back: const N = nyx.noConflict();
  nyx.noConflict = function () {
    global.nyx = previousNyx;
    global.Nyx = previousNyxCap;
    return nyx;
  };

  nyx.version = "0.3.0";
  nyx.List = NyxList;

  if (typeof module === "object" && module && module.exports) module.exports = nyx;
  global.nyx = nyx;
  global.Nyx = nyx;
})(typeof window !== "undefined" ? window : globalThis);
