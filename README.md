<p align="center"><img src="brand/nyx-monogram.svg" width="88" alt="Nyx"></p>

<h1 align="center">Nyx</h1>

<p align="center">Friendly JavaScript for everyone. The jQuery idea, rebuilt for people learning to code.</p>

<p align="center"><a href="https://www.chiranjitkarmakar.com/nyx/"><b>Read the documentation »</b></a></p>

Nyx keeps jQuery's short, readable style, explains your mistakes in plain English, and adds tools real apps need: data that remembers, form rules, typo-proof search, money and date formatting, and fetch-based AJAX. It works on any page and on WordPress, next to jQuery.

```html
<script src="nyx.js"></script>
<script>
  nyx(() => {
    nyx("#save").on("click", async (event, button) => {
      await button.busy(nyx.post("/api/save", { name: "Asha" }));
      nyx.toast("Saved", "success");
    });
  });
</script>
```

## Install

With npm:

```bash
npm install nyx-dom
```

```js
import nyx from "nyx-dom";
```

Or from a CDN, with jsDelivr:

```html
<script src="https://cdn.jsdelivr.net/gh/chiranjit2020/nyx@0.3.0/nyx.min.js"
        integrity="sha384-IBYiJCeK9gKhsps2iIHXSKCMSoxAABysWko3Dst/7uP1+44LvSJeCK7O2+M3O5iJ"
        crossorigin="anonymous"></script>
```

or unpkg:

```html
<script src="https://unpkg.com/nyx-dom@0.3.0/nyx.min.js"
        integrity="sha384-IBYiJCeK9gKhsps2iIHXSKCMSoxAABysWko3Dst/7uP1+44LvSJeCK7O2+M3O5iJ"
        crossorigin="anonymous"></script>
```

The `integrity` hash makes the browser refuse the file if it was changed. Each version has its own hash, so copy all three lines together. You only need one of these.

Or download [`nyx.js`](nyx.js) and load it with `<script src="nyx.js"></script>`. On WordPress, install the plugin in [`wordpress/nyx`](wordpress/nyx) instead.

## Nyx explains mistakes

```js
nyx("#sumbit-btn")      // Nothing matches "#sumbit-btn". Did you mean "#submit-btn"?
nyx("#card")            // No element has the id "card", but some have the class. Use ".card".
.on("clik", fn)         // "clik" is not an event I know. Did you mean "click"?
nyx.get("/api/postz")   // Nothing found at /api/postz (404). Check the spelling of the URL.
scroe++                 // That error means: "scroe" doesn't exist here. (app.js, line 7)
```

Messages name the file and line in your own code. `nyx.explain(error)` translates JavaScript's own errors, and `nyx.listen()` shows every message on the page.

## What's inside

| Area | Examples |
|---|---|
| Elements | `text` `html` `value` `attr` `data` `css` `addClass` `show` `hide` |
| Moving around | `parent` `closest` `children` `siblings` `next` `prev` `find` `filter` |
| Events | `on` `once` `off` `trigger` `key("Enter")` `hover` |
| Menus | `pick("active")` `picker("li")` `markCurrent()` |
| Animation | `fadeIn` `slideUp` `animate` `move` `shake` `pulse` `bounce` `wait` `done` |
| Servers | `nyx.get` `nyx.post` `put` `patch` `delete` `.load()` `.send()` `.busy()` |
| WordPress | `nyx.wp.ajax` `nyx.wp.get` `nyx.wp.posts` |
| Time | `nyx.after("2 seconds")` `every` `wait` `countdown` `debounce` `throttle` |
| Formatting | `nyx.money(149999, "INR")` `nyx.number` `nyx.plural` `nyx.ago` `nyx.date` `nyx.locale` |
| State | `nyx.state()` with watch, undo, redo and saving · `nyx.remember()` |
| Forms | `nyx.check("#form", { email: "required, email" })` `nyx.rule` `.showError` `.ok` |
| Search | `nyx.search(list, "rahul kumr")` · `nyx("#list li").search(text)` · `nyx.closest()` |
| Helpers | `toast` `copy` `say` `shortcut` `online` `chart` `appear` |

Full guide with live, editable examples: **[chiranjitkarmakar.com/nyx](https://www.chiranjitkarmakar.com/nyx/)**

## WordPress

1. Copy `wordpress/nyx` into `wp-content/plugins/` and activate **Nyx**.
2. Call your PHP handlers with `nyx.wp.ajax("my_action", data)`. The nonce is added for you.

See [`wordpress/examples`](wordpress/examples) for a complete like button.

## Project layout

```
nyx.js               the library (one file, no dependencies)
docs.html            documentation source (edit this)
index.html           GitHub Pages site, built from docs.html
demo.html            feature demo
wordpress/nyx/       WordPress plugin (contains a copy of nyx.js)
wordpress/examples/  PHP + JS example
tests/               jsdom tests
brand/               logo files
```

## Development

```bash
npm install
npm test            # library tests
npm run build:wp    # copy nyx.js into the WordPress plugin
npm run build:pages # rebuild index.html (the docs site) from docs.html
```

## License

MIT &copy; 2026 Developed by [Chiranjit Karmakar](https://chiranjitkarmakar.com)
