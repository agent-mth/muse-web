// Builds the static site into public/ from data/editions/**/*.json.
// No dependencies. Run: node scripts/build.mjs
import {
  readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEditions, validate, SECTION_ORDER, SECTION_LABELS } from './validate.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public');
const config = JSON.parse(readFileSync(join(root, 'site.config.json'), 'utf8'));
const SITE = config.siteUrl.replace(/\/$/, '');

const editions = loadEditions();
const errors = validate(editions);
if (errors.length) {
  console.error('Refusing to build, validation failed:\n' + errors.join('\n'));
  process.exit(1);
}
const bySection = Object.fromEntries(
  SECTION_ORDER.map((s) => [s, editions.filter((e) => e.section === s)])
);

const esc = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

const MONTHS = ['January','February','March','April','May','June','July',
  'August','September','October','November','December'];
function dateLabel(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}
const editionUrl = (e) => `/${e.section}/${e.date}/`;
const editionTitle = (e) => `${e.sectionLabel} — ${dateLabel(e.date)}`;

function layout({ title, description, path, current = '', body, bodyClass = '' }) {
  const nav = [
    ...SECTION_ORDER.map((s) => [SECTION_LABELS[s], `/${s}/`, s]),
    ['Archive', '/archive/', 'archive'],
    ['Search', '/search/', 'search'],
  ].map(([label, href, key]) =>
    `<a class="sec-${key}" href="${href}"${current === key ? ' aria-current="page"' : ''}>${label}</a>`
  ).join('');
  return `<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${SITE}${path}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="M News">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE}${path}">
<meta property="og:image" content="${SITE}/assets/og.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/assets/styles.css">
<script>(function(){try{var t=localStorage.getItem('mnews-theme');if(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches)t='dark';if(t)document.documentElement.setAttribute('data-theme',t);}catch(e){}})();</script>
</head>
<body class="${bodyClass}">
<a class="skip" href="#main">Skip to content</a>
<header class="topbar"><div class="topbar-in">
<a class="brand" href="/">M News<span class="dot">.</span></a>
<nav class="topnav" aria-label="Sections">${nav}</nav>
<div class="spacer"></div>
<button class="icon-btn" type="button" data-theme-toggle>Dark</button>
</div></header>
<main id="main">
${body}
</main>
<footer class="site"><div class="wrap">
<div class="foot-grid">
<a class="brand" href="/">M News<span class="dot">.</span></a>
<nav aria-label="Footer">
${SECTION_ORDER.map((s) => `<a href="/${s}/">${SECTION_LABELS[s]}</a>`).join('')}
<a href="/archive/">Archive</a><a href="/search/">Search</a>
</nav>
</div>
<p class="small">M News is a daily summary of Bangladesh, international and cyber-security news, published every morning Dhaka time. Every story links to its original source — read the source for the full report. Summaries are written by M, an AI agent, from published reporting; check important details against the linked sources.</p>
</div></footer>
<script src="/assets/app.js" defer></script>
</body>
</html>
`;
}

function writePage(path, html) {
  const file = path.endsWith('/')
    ? join(out, path, 'index.html')
    : join(out, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

function headlineList(e, limit = 99) {
  return `<ul class="headline-list">${e.items.slice(0, limit).map((it) =>
    `<li><a href="${editionUrl(e)}#item-${it.n}"><span class="n">${it.n}</span><span>${esc(it.headline)}</span></a></li>`
  ).join('')}</ul>`;
}

function tldrList(e) {
  return `<ol class="tldr">${e.tldr.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>`;
}

function sectionPanel(section) {
  const list = bySection[section];
  const label = SECTION_LABELS[section];
  if (!list.length) {
    return `<section class="panel sec-${section}" aria-label="${label}">
<div class="kicker"><a href="/${section}/">${label}</a></div>
<h3>First edition coming</h3>
<div class="empty-state"><strong>No ${label.toLowerCase()} editions yet.</strong><br>
This section starts with the next morning edition. Past Bangladesh and cyber-security editions are already in the <a href="/archive/">archive</a>.</div>
</section>`;
  }
  const e = list[0];
  return `<section class="panel sec-${section}" aria-label="${label}">
<div class="kicker"><a href="/${section}/">${label}</a></div>
<h3><a href="${editionUrl(e)}">${esc(e.items[0].headline)}</a></h3>
<div class="edition-date">Edition of ${dateLabel(e.date)} · ${e.items.length} stories</div>
${headlineList(e, 5)}
<p><a class="read-link" href="${editionUrl(e)}">Read the full edition</a></p>
</section>`;
}

function editionRow(e, showSection = false) {
  return `<li data-archive-row="${e.section}"><a href="${editionUrl(e)}">
<span class="row-date">${showSection ? `<span class="kicker sec-${e.section}">${e.sectionLabel}</span><br>` : ''}${dateLabel(e.date)}</span>
<span class="row-lead">${esc(e.items[0].headline)}</span>
<span class="row-meta">${e.items.length} stories${e.kind === 'log-summary' ? ' · archive summary' : ''} · ${esc(e.tldr[0] || '')}</span>
</a></li>`;
}

// ---------- Front page ----------
function frontPage() {
  const bd = bySection.bangladesh[0];
  const latestDate = editions[0]?.date;
  const recent = editions.slice(0, 8);
  const body = `
<div class="masthead">
<h1>M News</h1>
<p class="tagline">Bangladesh, the world, and cyber security — the day's important news, summarised every morning.</p>
</div>
<div class="dateline"><span>Daily edition · Dhaka morning</span><span>Latest: ${latestDate ? dateLabel(latestDate) : '—'}</span><span>Est. December 2026</span></div>
<div class="wrap">
<div class="front-grid">
${bd ? `<article class="lead sec-bangladesh">
<div class="kicker"><a href="/bangladesh/">Bangladesh</a> · Edition of ${dateLabel(bd.date)}</div>
<h2><a href="${editionUrl(bd)}">${esc(bd.items[0].headline)}</a></h2>
${tldrList(bd)}
<p style="margin-top:18px"><a class="read-link" href="${editionUrl(bd)}">Read the Bangladesh edition</a></p>
</article>` : '<article class="lead"><h2>First edition coming</h2></article>'}
<div class="front-rail">
${sectionPanel('cyber')}
<div style="height:30px"></div>
${sectionPanel('international')}
</div>
</div>
<section aria-label="Recent editions" style="padding:10px 0 0">
<div class="kicker">From the archive</div>
<h2 style="font-family:var(--serif);font-size:30px;margin:6px 0 4px">Recent editions</h2>
<ul class="edition-rows">${recent.map((e) => editionRow(e, true)).join('')}</ul>
<p style="margin-top:18px"><a class="read-link" href="/archive/">Browse the full archive</a> &nbsp;·&nbsp; <a class="read-link" href="/search/">Search every story</a></p>
</section>
</div>`;
  return layout({
    title: 'M News — Bangladesh, International, Cyber security',
    description: 'A daily news summary: Bangladesh, international and cyber-security news, published every morning Dhaka time, with a browsable archive.',
    path: '/', body,
  });
}

// ---------- Section pages ----------
function sectionPage(section) {
  const list = bySection[section];
  const label = SECTION_LABELS[section];
  const blurbs = {
    bangladesh: 'Politics, economy, society, public safety and weather — what is happening in Bangladesh, summarised daily.',
    international: 'Major world politics, economy, conflicts, disasters and big technology and science news, summarised daily.',
    cyber: 'Breaches, actively exploited vulnerabilities, ransomware, patches and AI security — what needs attention, summarised daily.',
  };
  const latest = list[0];
  const body = `<div class="wrap sec-${section}">
<div class="page-head"><div class="kicker">${label}</div><h1>${label}</h1><p>${blurbs[section]}</p></div>
${latest ? `<section aria-label="Latest edition" style="padding-top:22px">
<div class="kicker">Latest edition · ${dateLabel(latest.date)}</div>
<h2 style="font-family:var(--serif);font-size:clamp(26px,4.5vw,38px);line-height:1.15;margin:8px 0 12px"><a href="${editionUrl(latest)}" style="text-decoration:none">${esc(latest.items[0].headline)}</a></h2>
<div class="tldr-box" style="margin-top:14px"><h2>The short version</h2>${tldrList(latest)}</div>
<p style="margin-top:16px"><a class="read-link" href="${editionUrl(latest)}">Read the full edition</a></p>
</section>
<section aria-label="All editions">
<h2 style="font-family:var(--serif);font-size:28px;margin:34px 0 2px">All ${label} editions</h2>
<ul class="edition-rows">${list.map((e) => editionRow(e)).join('')}</ul>
</section>` : `<div class="empty-state" style="margin-top:26px"><strong>The first ${label.toLowerCase()} edition is coming with the next morning update.</strong><br>
Until then, read the latest <a href="/bangladesh/">Bangladesh</a> and <a href="/cyber/">cyber-security</a> editions, or browse the <a href="/archive/">archive</a>.</div>`}
</div>`;
  return layout({
    title: `${label} — M News`,
    description: blurbs[section],
    path: `/${section}/`, current: section, body,
  });
}

// ---------- Edition pages ----------
function itemHtml(it) {
  const field = (label, text) => text
    ? `<div class="field"><h3>${label}</h3>${text.split('\n\n').map((p) => `<p>${esc(p)}</p>`).join('')}</div>`
    : '';
  const sources = (it.source || it.links.length) ? `<div class="sources">
<span class="src-label">Source</span>
${it.source ? `<div>${esc(it.source)}</div>` : ''}
${it.links.length ? `<ul>${it.links.map((l) => {
    let host = l;
    try { host = new URL(l).hostname.replace(/^www\./, ''); } catch { /* keep raw */ }
    return `<li><a href="${esc(l)}" rel="noopener noreferrer" target="_blank">${esc(host)} — original report ↗</a></li>`;
  }).join('')}</ul>` : ''}
</div>` : '';
  return `<article class="item" id="item-${it.n}">
<div class="tags">
${it.priority ? `<span class="tag tag-${it.priority}">${it.priority}</span>` : ''}
${it.topic ? `<span class="tag tag-topic">${esc(it.topic)}</span>` : ''}
</div>
<h2><span class="item-n">${it.n}.</span>${esc(it.headline)}</h2>
${field('What happened', it.what)}
${field('Why it matters', it.why)}
${it.watch ? field(it.watchLabel || 'Watch', it.watch) : ''}
${sources}
</article>`;
}

function editionPage(e) {
  const list = bySection[e.section];
  const idx = list.findIndex((x) => x.date === e.date);
  const newer = idx > 0 ? list[idx - 1] : null;
  const older = idx < list.length - 1 ? list[idx + 1] : null;
  const pn = (ed, label, cls) => ed
    ? `<a class="${cls}" href="${editionUrl(ed)}"><span class="pn-label">${label} · ${dateLabel(ed.date)}</span><div class="pn-title">${esc(ed.items[0].headline)}</div></a>`
    : `<div class="pn-empty ${cls}"><span class="pn-label">${label}</span><div class="pn-title" style="color:var(--muted)">No ${label.toLowerCase()} edition</div></div>`;
  const body = `<div class="wrap sec-${e.section}">
<div class="edition-head">
<div class="kicker"><a href="/${e.section}/">${e.sectionLabel}</a></div>
<h1>${esc(e.items[0].headline)}</h1>
<div class="edition-meta">
<span>Edition of ${dateLabel(e.date)}</span>
${e.publishedLabel ? `<span>Published ${esc(e.publishedLabel)}, Dhaka morning</span>` : ''}
<span>${e.items.length} stories</span>
<button class="icon-btn" type="button" data-copy-link="${SITE}${editionUrl(e)}">Copy link</button>
</div>
${e.kind === 'log-summary' ? '<p class="archive-note">Archive summary: this edition was imported from the daily log, so it lists the stories without the full write-ups.</p>' : ''}
</div>
<div class="edition-grid">
<details class="contents-box" open>
<summary style="cursor:pointer"><h2 style="display:inline">In this edition</h2></summary>
<ol>${e.items.map((it) => `<li><a href="#item-${it.n}">${esc(it.headline)}</a></li>`).join('')}</ol>
</details>
<div>
<div class="tldr-box"><h2>The short version</h2>${tldrList(e)}</div>
${e.items.map(itemHtml).join('')}
${e.bottomLine?.length ? `<section class="bottom-line"><h2>Bottom line</h2><ul>${e.bottomLine.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></section>` : ''}
${e.fullText ? `<details class="original"><summary>Original edition text</summary><pre>${esc(e.fullText)}</pre></details>` : ''}
<nav class="prev-next" aria-label="More editions">
${pn(older, 'Older edition', 'prev')}
${pn(newer, 'Newer edition', 'next')}
</nav>
</div>
</div>
</div>
<script>if(window.innerWidth<980){var d=document.querySelector('.contents-box');if(d)d.removeAttribute('open');}</script>`;
  return layout({
    title: `${editionTitle(e)} — M News`,
    description: e.tldr[0] || e.items[0].headline,
    path: editionUrl(e), current: e.section, body,
  });
}

// ---------- Archive ----------
function archivePage() {
  const groups = new Map();
  for (const e of editions) {
    const [y, m] = e.date.split('-');
    const key = `${MONTHS[Number(m) - 1]} ${y}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  const body = `<div class="wrap">
<div class="page-head"><div class="kicker">Archive</div><h1>Every edition</h1>
<p>Browse past daily summaries by date. ${editions.length} editions so far across Bangladesh, international and cyber security.</p></div>
<div class="chips" role="group" aria-label="Filter by section">
<button class="chip" type="button" data-archive-filter="all" aria-pressed="true">All</button>
${SECTION_ORDER.map((s) => `<button class="chip" type="button" data-archive-filter="${s}" aria-pressed="false">${SECTION_LABELS[s]}</button>`).join('')}
</div>
${[...groups.entries()].map(([key, list]) => `<section class="archive-group" data-archive-group>
<h2>${key}</h2>
<ul class="edition-rows">${list.map((e) => editionRow(e, true)).join('')}</ul>
</section>`).join('')}
</div>`;
  return layout({
    title: 'Archive — M News',
    description: 'Browse every past M News daily edition by date: Bangladesh, international and cyber security.',
    path: '/archive/', current: 'archive', body,
  });
}

// ---------- Search + 404 ----------
function searchPage() {
  const body = `<div class="wrap">
<div class="page-head"><div class="kicker">Search</div><h1>Search the news</h1>
<p>Search headlines and story text across every edition in the archive.</p></div>
<form class="search-form" data-search-form role="search">
<input type="search" name="q" placeholder="Try: Benapole, ransomware, dengue…" aria-label="Search every edition" autocomplete="off">
<button type="submit">Search</button>
</form>
<p class="search-status" data-search-status>Loading the archive index…</p>
<div data-search-results></div>
<noscript><p>Search needs JavaScript. Browse the <a href="/archive/">archive</a> instead.</p></noscript>
</div>`;
  return layout({
    title: 'Search — M News',
    description: 'Search headlines and story text across every M News edition.',
    path: '/search/', current: 'search', body,
  });
}

function notFoundPage() {
  const body = `<div class="wrap">
<div class="page-head"><div class="kicker">404</div><h1>That page is not here</h1>
<p>The edition or page you asked for does not exist — it may not have been published yet.</p></div>
<p style="margin-top:22px"><a class="read-link" href="/">Today's front page</a> &nbsp;·&nbsp;
<a class="read-link" href="/archive/">Browse the archive</a> &nbsp;·&nbsp;
<a class="read-link" href="/search/">Search</a></p>
</div>`;
  return layout({
    title: 'Not found — M News',
    description: 'That page does not exist on M News.',
    path: '/404.html', body,
  });
}

// ---------- Build ----------
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(root, 'assets'), join(out, 'assets'), { recursive: true });
// og.png is stored base64-encoded so the repo stays all-text (snapshot pushes
// are UTF-8 only); decode it into the built site here.
const ogB64 = join(root, 'assets', 'og.png.b64');
if (existsSync(ogB64)) {
  writeFileSync(join(out, 'assets', 'og.png'),
    Buffer.from(readFileSync(ogB64, 'utf8'), 'base64'));
  rmSync(join(out, 'assets', 'og.png.b64'), { force: true });
}

writePage('/', frontPage());
for (const s of SECTION_ORDER) writePage(`/${s}/`, sectionPage(s));
for (const e of editions) writePage(editionUrl(e), editionPage(e));
writePage('/archive/', archivePage());
writePage('/search/', searchPage());
writePage('/404.html', notFoundPage());

const searchIndex = editions.flatMap((e) =>
  e.items.map((it) => ({
    section: e.section,
    sectionLabel: e.sectionLabel,
    date: e.date,
    dateLabel: dateLabel(e.date),
    headline: it.headline,
    topic: it.topic || '',
    text: [it.what, it.why, it.watch, it.source].filter(Boolean).join(' '),
    url: `${editionUrl(e)}#item-${it.n}`,
  }))
);
writeFileSync(join(out, 'search-index.json'), JSON.stringify(searchIndex));

const urls = ['/', ...SECTION_ORDER.map((s) => `/${s}/`), '/archive/', '/search/',
  ...editions.map(editionUrl)];
writeFileSync(join(out, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  urls.map((u) => `<url><loc>${SITE}${u}</loc></url>`).join('\n') + '\n</urlset>\n');
writeFileSync(join(out, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);

console.log(`Built ${urls.length} pages, ${searchIndex.length} searchable stories -> public/`);
