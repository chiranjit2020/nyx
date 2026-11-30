// Builds the GitHub Pages site from docs.html: one real page per chapter, so search engines
// can find and rank each chapter on its own.
//   index.html                 Getting started
//   <slug>/index.html          every other chapter (e.g. animation/index.html)
//   sitemap.xml                all chapter addresses, for Google Search Console
// docs.html stays a single page (all chapters, #hash links) for previewing.
// Run: npm run build:pages
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const SITE_URL = "https://www.chiranjitkarmakar.com/nyx/";
const AUTHOR = { "@type": "Person", name: "Chiranjit Karmakar", url: "https://chiranjitkarmakar.com" };
const { version } = require("../package.json");

// Chapter id (data-page) -> address. Changing a slug breaks links people already shared, so keep them.
const SLUGS = {
  start: "",
  select: "finding-elements",
  change: "changing-content",
  style: "styles-and-visibility",
  events: "events",
  traverse: "moving-around",
  dimensions: "dimensions",
  animate: "animation",
  ajax: "servers-and-ajax",
  wordpress: "using-wordpress",
  time: "timers-and-delays",
  format: "formatting",
  state: "saving-data-and-state",
  forms: "form-validation",
  search: "searching-lists",
  helpers: "everyday-helpers",
  mistakes: "fixing-mistakes",
  jquery: "coming-from-jquery",
};

const src = fs.readFileSync(path.join(root, "docs.html"), "utf8");

// docs.html = head bits | icon sprite + app shell | <article>s | pager, footer, scripts
const sprite = src.indexOf('<svg width="0"');
const firstArticle = src.indexOf('<article class="page"');
const lastArticleEnd = src.lastIndexOf("</article>") + "</article>".length;
if (sprite < 0 || firstArticle < 0) throw new Error("docs.html doesn't have the expected layout");
const head = src.slice(0, sprite).trim().replace(/<title>[^<]*<\/title>\s*/, "");
const shell = src.slice(sprite, firstArticle);
const tail = src.slice(lastArticleEnd);

const articles = src.slice(firstArticle, lastArticleEnd).split(/(?=<article class="page")/).map((html) => html.trim());
const attr = (html, name) => (html.match(new RegExp(`${name}="([^"]*)"`)) || [])[1] || "";
const plain = (html) => html.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const escAttr = (text) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const clip = (text, max) => (text.length <= max ? text : text.slice(0, text.lastIndexOf(" ", max - 1)).replace(/[,;:.]$/, "") + "…");

const pages = articles.map((html) => {
  const id = attr(html, "data-page");
  if (!(id in SLUGS)) throw new Error(`Add a slug for the chapter "${id}" in scripts/build-pages.js`);
  return {
    id, slug: SLUGS[id], html,
    title: attr(html, "data-title"), group: attr(html, "data-group"), icon: attr(html, "data-icon"), keys: attr(html, "data-keys"),
    heading: plain((html.match(/<h1>([\s\S]*?)<\/h1>/) || [])[1] || ""),
    lede: plain((html.match(/<p class="lede">([\s\S]*?)<\/p>/) || [])[1] || ""),
  };
});
const ids = new Set(pages.map((p) => p.id));
const nav = pages.map(({ id, slug, title, group, icon, keys }) => ({ id, slug, title, group, icon, keys }));

function build(page, i) {
  const depth = page.slug ? 1 : 0;
  const rel = depth ? "../" : "./";
  const url = SITE_URL + (page.slug ? page.slug + "/" : "");
  const isHome = !page.slug;
  const title = isHome ? "Nyx: a beginner-friendly JavaScript library | Getting started" : `${page.heading} | Nyx JavaScript Library`;
  const description = clip(isHome
    ? "Nyx is a free, beginner-friendly JavaScript library inspired by jQuery, with plain-English error messages. " + page.lede
    : page.lede, 160);

  const ld = [
    isHome
      ? { "@context": "https://schema.org", "@type": "SoftwareSourceCode", name: "Nyx", description,
        url, codeRepository: "https://github.com/chiranjit2020/nyx", programmingLanguage: "JavaScript",
        license: "https://opensource.org/licenses/MIT", version, author: AUTHOR }
      : { "@context": "https://schema.org", "@type": "TechArticle", headline: page.heading, description, url,
        image: SITE_URL + "brand/og-image.png", author: AUTHOR, inLanguage: "en",
        isPartOf: { "@type": "WebSite", name: "Nyx Documentation", url: SITE_URL } },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Nyx Documentation", item: SITE_URL },
      ...(isHome ? [] : [{ "@type": "ListItem", position: 2, name: page.heading, item: url }]),
    ] },
  ];

  // Links between chapters (#ajax) become real addresses (../servers-and-ajax/)
  const body = page.html.replace(/href="#([a-z]+)"/g, (m, id) =>
    ids.has(id) ? `href="${rel}${SLUGS[id] ? SLUGS[id] + "/" : ""}"` : m);

  const siteData = { root: rel, current: page.id, pages: nav };
  const end = tail
    .replace('<script src="nyx.js"></script>',
      `<script>window.nyxSite = ${JSON.stringify(siteData)};</script>\n<script src="${rel}nyx.js"></script>`);

  return `<!doctype html>
<!-- Generated from docs.html by scripts/build-pages.js. Edit docs.html, then run: npm run build:pages -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${escAttr(title)}</title>
<meta name="description" content="${escAttr(description)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="${isHome ? "website" : "article"}">
<meta property="og:site_name" content="Nyx Documentation">
<meta property="og:title" content="${escAttr(isHome ? "Nyx: a beginner-friendly JavaScript library" : page.heading + " | Nyx")}">
<meta property="og:description" content="${escAttr(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE_URL}brand/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Nyx: friendly JavaScript for everyone">
<meta name="twitter:card" content="summary_large_image">
<meta name="author" content="Chiranjit Karmakar">
<script type="application/ld+json">${JSON.stringify(ld.length === 1 ? ld[0] : ld)}</script>
<style>
  :root { color-scheme: light; padding-top: env(safe-area-inset-top, 0px); padding-bottom: env(safe-area-inset-bottom, 0px); }
  body { margin: 0; font: 14px/1.5 system-ui, sans-serif; }
  img { max-width: 100%; }
  [hidden] { display: none !important; }
</style>
${head}
</head>
<body>
${shell}${body}${end}
</body>
</html>
`;
}

let total = 0;
pages.forEach((page, i) => {
  const html = build(page, i);
  const dir = path.join(root, page.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), html);
  total += html.length;
});

const today = new Date().toISOString().slice(0, 10);
fs.writeFileSync(path.join(root, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `  <url><loc>${SITE_URL}${p.slug ? p.slug + "/" : ""}</loc><lastmod>${today}</lastmod></url>`).join("\n")}
</urlset>
`);

console.log(`Built ${pages.length} pages (${Math.round(total / 1024)} KB in all) and sitemap.xml`);
