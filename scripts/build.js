const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const root = path.resolve(__dirname, "..");
const site = "https://natphx.com";
const email = "archive@natphx.com";
const required = ["category", "object", "code", "material", "process", "image", "state"];

// Every work is either still here or with a collector. Change the wording here
// and in _admin/admin.js; the old words keep working.
const here = "IN ARCHIVE";
const collected = "PRIVATE COLLECTION";
const oldStates = { AVAILABLE: here, RELEASED: here, SOLD: collected };

function readWorks() {
  const file = path.join(root, "works.json");
  const text = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`works.json has a typing mistake (often a missing comma or quote): ${error.message}`);
  }
  if (!Array.isArray(data.works) || data.works.length === 0) {
    throw new Error("works.json needs a non-empty works array.");
  }
  for (const work of data.works) {
    const state = String(work.state || "").trim().toUpperCase();
    work.state = oldStates[state] || state;
  }
  return groups(data.works).flatMap((group) => group.works);
}

function fail(errors) {
  console.error(errors.map((error) => `- ${error}`).join("\n"));
  process.exit(1);
}

function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function blank(value) {
  return value === undefined || value === null || String(value).trim() === "" || String(value).trim() === "-";
}

function webpPath(image) {
  return image.replace(/\.(png|jpe?g|webp)$/i, ".webp");
}

function posix(value) {
  return value.replace(/\\/g, "/");
}

// Original photos stay on this computer. A fresh clone only has the WebP copies.
function photoProblem(code, image) {
  if (!/\.(png|jpe?g|webp)$/i.test(image)) return `${code}: ${image} must be a JPG, PNG or WebP file.`;
  if (!fs.existsSync(path.join(root, image)) && !fs.existsSync(path.join(root, webpPath(image)))) {
    return `${code}: image not found at ${image}.`;
  }
  return "";
}

// One photo can be used twice, so convert it once. On Windows, sharp's file
// cache also keeps the WebP open, which would block writing it again.
sharp.cache(false);
const prepared = new Map();

function preparePhoto(image) {
  if (!prepared.has(image)) prepared.set(image, convertPhoto(image));
  return prepared.get(image);
}

// Converting is slow, so a photo is only converted again when it has changed.
// Copying a file keeps its old modified time, so the change time counts too.
function isFresh(source, target) {
  if (!fs.existsSync(target)) return false;
  const { mtimeMs, ctimeMs } = fs.statSync(source);
  return fs.statSync(target).mtimeMs >= Math.max(mtimeMs, ctimeMs);
}

async function convertPhoto(image) {
  const source = path.join(root, image);
  const display = posix(webpPath(image));
  const target = path.join(root, display);
  if (source !== target && fs.existsSync(source) && !isFresh(source, target)) {
    await sharp(source)
      .rotate()
      .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 90, effort: 6 })
      .toFile(target);
  }
  const { width, height } = await sharp(target).metadata();
  return { src: display, width, height };
}

function thumbPath(work) {
  return `assets/thumbs/${work.code.toLowerCase()}.webp`;
}

// Small copies for the list, one per work.
async function writeThumbs(works) {
  const dir = path.join(root, "assets", "thumbs");
  fs.mkdirSync(dir, { recursive: true });
  const keep = new Set(works.map((work) => path.basename(thumbPath(work))));
  for (const name of fs.readdirSync(dir)) {
    if (!keep.has(name)) fs.rmSync(path.join(dir, name), { force: true });
  }
  await Promise.all(works.map((work) => sharp(path.join(root, work.photo.src))
    .resize({ width: 600, height: 800, fit: "cover" })
    .webp({ quality: 82, effort: 4 })
    .toFile(path.join(root, thumbPath(work)))));
}

async function prepareImages(works) {
  const errors = [];
  const seen = new Set();
  for (const work of works) {
    const name = work.code || "(missing code)";
    for (const key of required) {
      if (blank(work[key])) errors.push(`${name} is missing ${key}.`);
    }
    if (work.state && ![here, collected].includes(work.state)) errors.push(`${name}: state must be ${here} or ${collected}.`);
    if (work.code && seen.has(work.code)) errors.push(`Duplicate code ${work.code}.`);
    if (work.code) seen.add(work.code);
    if (work.code && !/^[A-Z0-9]+(?:-[A-Z0-9]+)+$/.test(work.code)) {
      errors.push(`${work.code} should look like FW-RB-03.`);
    }
    if (work.details !== undefined && !Array.isArray(work.details)) {
      errors.push(`${name}: details must be a list, like ["assets/Hemp/Hemp_Robe_01_Detail_01.jpg"].`);
      continue;
    }
    for (const image of [work.image, ...(work.details || [])]) {
      const problem = blank(image) ? "" : photoProblem(name, image);
      if (problem) errors.push(problem);
    }
  }
  if (errors.length) fail(errors);

  for (const work of works) {
    work.photo = await preparePhoto(work.image);
    work.detailPhotos = [];
    for (const image of work.details || []) work.detailPhotos.push(await preparePhoto(image));
  }
}

// Works of one category stay together wherever they sit in works.json.
function groups(works) {
  const result = new Map();
  for (const work of works) {
    const key = String(work.category || "").trim().toLowerCase();
    if (!result.has(key)) result.set(key, { category: work.category, works: [] });
    result.get(key).works.push(work);
  }
  return [...result.values()];
}

function slugifyCategory(name) {
  return String(name || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function sectionsHtml(works) {
  const grouped = groups(works);
  const tiles = grouped.map((group) => {
    const slug = slugifyCategory(group.category);
    const tileFile = `assets/tiles/${slug}.webp`;
    const src = fs.existsSync(path.join(root, tileFile)) ? tileFile : thumbPath(group.works[0]);
    return `        <a class="tile" href="#${slug}"><img src="${src}" alt="" loading="lazy" /><span>${esc(group.category)}</span></a>`;
  }).join("\n");
  const collection = `    <section id="collection"><h2>Collection</h2>\n      <div class="tiles">\n${tiles}\n      </div>\n    </section>`;
  const materialSections = grouped.map((group) => {
    const items = group.works.map((work) =>
      `        <a href="archive/${work.code.toLowerCase()}/"><img src="${thumbPath(work)}" alt="" loading="lazy" /><small>${esc(work.code)}<br /><b>${esc(work.object)}</b></small></a>`
    ).join("\n");
    return `    <section id="${slugifyCategory(group.category)}"><h2>${esc(group.category)}</h2>\n      <div class="works">\n${items}\n      </div>\n    </section>`;
  }).join("\n");
  return `${collection}\n${materialSections}`;
}

function writeIndex(works) {
  const file = path.join(root, "index.html");
  const html = fs.readFileSync(file, "utf8");
  const marker = /<!-- archive-list -->[\s\S]*?<!-- \/archive-list -->/;
  if (!marker.test(html)) throw new Error("Could not find the archive list in index.html.");
  const next = html
    .replace(marker, () => `<!-- archive-list -->\n${sectionsHtml(works)}\n    <!-- /archive-list -->`)
    .replace(/(&copy; NATPHX <span id="year">)\d{4}/, `$1${new Date().getFullYear()}`);
  fs.writeFileSync(file, next);
}

function rows(work) {
  const fields = [
    ["MATERIAL", work.material],
    ["PROCESS", work.process],
    ["DIMENSIONS", work.dimensions],
    ["THICKNESS", work.thickness],
    ["WEIGHT", work.weight],
    ["EDITION", work.seq],
  ];
  const lines = fields
    .filter(([, value]) => !blank(value))
    .map(([label, value]) => `            <div class="card-row"><span class="field-label">${label}</span><span class="field-value">${esc(value)}</span></div>`);
  const gone = work.state === collected;
  lines.push(`            <div class="card-row"><span class="field-label">STATE</span><span class="field-value"><i class="card-state-dot ${gone ? "is-collected" : "is-here"}"></i>${esc(work.state)}</span></div>`);
  return lines.join("\n");
}

function detailsHtml(work) {
  if (!work.detailPhotos.length) return "";
  const items = work.detailPhotos.map((photo, index) => `          <button type="button" class="detail-img" data-zoom>
            <img src="../../${photo.src}" width="${photo.width}" height="${photo.height}" loading="lazy" alt="${esc(work.object)}, detail ${index + 1}" />
          </button>`).join("\n");
  return `        <div id="card-details">\n${items}\n        </div>`;
}

function writeWork(work, index, works) {
  const prev = works[(index - 1 + works.length) % works.length];
  const next = works[(index + 1) % works.length];
  const slug = work.code.toLowerCase();
  const description = `${work.object}, ${work.code}. ${work.material}. ${work.process}. One-of-one handmade, plant-dyed garment in the NATPHX archive.`;
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "CreativeWork",
    name: work.object,
    identifier: work.code,
    material: work.material,
    description,
    image: `${site}/${work.photo.src}`,
    url: `${site}/archive/${slug}/`,
    creator: { "@type": "Organization", name: "NATPHX", url: site },
  }).replace(/</g, "\\u003c");
  const mailHref = `mailto:${email}?subject=${encodeURIComponent(`${work.code} ${work.object}`)}`;
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>${esc(work.object)} — ${esc(work.code)} — NATPHX</title>
    <meta name="description" content="${esc(description)}" />
    <link rel="canonical" href="${site}/archive/${slug}/" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#0e0e0c" />
    <meta property="og:title" content="${esc(work.object)} — NATPHX" />
    <meta property="og:description" content="${esc(description)}" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${site}/archive/${slug}/" />
    <meta property="og:image" content="${site}/${work.photo.src}" />
    <meta name="twitter:card" content="summary_large_image" />
    <script type="application/ld+json">${jsonLd}</script>
    <link rel="icon" type="image/png" href="../../assets/icon-96.png" />
    <link rel="apple-touch-icon" href="../../assets/icon-180.png" />
    <link rel="stylesheet" href="../../style.css" />
    <link rel="prefetch" href="../../${prev.photo.src}" />
    <link rel="prefetch" href="../../${next.photo.src}" />
  </head>
  <body class="work-page">
    <div id="bg"></div>
    <script>(function(){try{var s=["b5","c2","e3","j","k","l"];var a=(new URLSearchParams(location.search).get("bg")||"").toLowerCase();var p=s.indexOf(a)>-1?a:"";if(!p){try{p=sessionStorage.getItem("natphx-bg")||"";}catch(e){}}if(s.indexOf(p)<0)p=s[Math.floor(Math.random()*s.length)];try{sessionStorage.setItem("natphx-bg",p);}catch(e){}var b=document.getElementById("bg");if(b)b.style.backgroundImage="url(../../assets/bg/"+p+".webp)";if(document.body)document.body.dataset.bg=p;}catch(e){}})();</script>
    <div id="shade"></div>
    <a id="card-close" href="../../index.html#${slugifyCategory(work.category)}">[ CLOSE ]</a>
    <a id="card-prev" href="../${prev.code.toLowerCase()}/index.html" aria-label="Previous, ${esc(prev.object)}">[ ← ]</a>
    <a id="card-next" href="../${next.code.toLowerCase()}/index.html" aria-label="Next, ${esc(next.object)}">[ → ]</a>
    <main id="object-card">
      <button type="button" id="card-img" data-zoom>
        <img src="../../${work.photo.src}" width="${work.photo.width}" height="${work.photo.height}" alt="${esc(`${work.object}, ${work.material}, ${work.process}`)}" />
      </button>
      <div id="card-fields">
        <header class="card-header">
          <p class="card-kicker">${esc(work.category)}</p>
          <h1 class="card-title">${esc(work.object)}</h1>
          <p class="card-code">${esc(work.code)}</p>
        </header>
${rows(work)}
${detailsHtml(work)}
        <a id="card-email" href="${mailHref}">${email}</a>
      </div>
    </main>
    <dialog id="img-fullscreen" aria-label="Full photograph">
      <img id="img-fs-photo" alt="" />
      <button type="button" id="img-fs-close">[ CLOSE ]</button>
    </dialog>
    <audio id="click-sound" src="../../assets/click.wav" preload="auto"></audio>
    <script src="../../app.js"></script>
  </body>
</html>
`;
  const dir = path.join(root, "archive", slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), html);
}

function removeRetired(works) {
  const keep = new Set(works.map((work) => work.code.toLowerCase()));
  const archive = path.join(root, "archive");
  if (!fs.existsSync(archive)) return;
  for (const name of fs.readdirSync(archive)) {
    const dir = path.join(archive, name);
    if (fs.statSync(dir).isDirectory() && !keep.has(name)) fs.rmSync(dir, { recursive: true, force: true });
  }
}

function removeUnusedPhotos(works) {
  const used = new Set(works.flatMap((work) => [work.photo.src, ...work.detailPhotos.map((photo) => photo.src)]));
  const assets = path.join(root, "assets");
  if (!fs.existsSync(assets)) return;
  for (const entry of fs.readdirSync(assets, { withFileTypes: true })) {
    if (!entry.isDirectory() || ["thumbs", "fonts", "bg", "ig", "tiles"].includes(entry.name)) continue;
    const dir = path.join(assets, entry.name);
    for (const file of fs.readdirSync(dir)) {
      if (!file.toLowerCase().endsWith(".webp")) continue;
      const rel = `assets/${entry.name}/${file}`;
      if (!used.has(rel)) fs.rmSync(path.join(dir, file), { force: true });
    }
  }
}

function writeSitemap(works) {
  const urls = [`  <url><loc>${site}/</loc></url>`]
    .concat(works.map((work) => `  <url><loc>${site}/archive/${work.code.toLowerCase()}/</loc></url>`));
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>
`;
  fs.writeFileSync(path.join(root, "sitemap.xml"), xml);
}

(async () => {
  // A work with a new owner is not on the site at all. The admin keeps its record in a private file.
  const works = readWorks().filter((work) => work.state !== collected);
  await prepareImages(works);
  await writeThumbs(works);
  writeIndex(works);
  removeRetired(works);
  removeUnusedPhotos(works);
  works.forEach(writeWork);
  writeSitemap(works);
  console.log(`Built ${works.length} works.`);
})().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
