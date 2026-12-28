// One-time archive importer: parses the structured plain-text daily summaries
// (the old email format) into edition JSON under data/editions/<section>/.
//
// Usage:
//   node scripts/import-archive.mjs <section> <summary-date YYYY-MM-DD> <text-file>
//   node scripts/import-archive.mjs --all   (imports the known archive paths)
//
// The parser never drops content silently: it verifies the CONTENTS count
// against the parsed item count and stores a cleaned full-text fallback in
// every edition JSON.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export const SECTIONS = {
  bangladesh: 'Bangladesh',
  international: 'International',
  cyber: 'Cyber security',
};

function normalize(raw) {
  let text = raw.replace(/\u00a0/g, ' ').replace(/\r\n/g, '\n');
  const lines = text.split('\n');
  const blankRatio = lines.filter((l) => l.trim() === '').length / lines.length;
  // Some recovered editions have a blank line between every line.
  if (blankRatio > 0.35) text = lines.filter((l) => l.trim() !== '').join('\n');
  return text.trim();
}

// Join hard-wrapped lines: a line indented by 2+ spaces continues the
// previous line; a blank line starts a new paragraph.
function unwrap(block) {
  const paras = [];
  let cur = '';
  for (const line of block.split('\n')) {
    if (line.trim() === '') {
      if (cur) paras.push(cur.trim());
      cur = '';
    } else if (/^\s{2,}/.test(line) && cur) {
      cur += ' ' + line.trim();
    } else {
      if (cur) paras.push(cur.trim());
      cur = line.trim();
    }
  }
  if (cur) paras.push(cur.trim());
  return paras.filter(Boolean);
}

// Numbered list ("1. ...", continuation lines indented) -> array of strings.
function numberedList(block) {
  const items = [];
  let cur = null;
  for (const line of block.split('\n')) {
    const m = line.match(/^\s*(\d+)\.\s+(.*)$/);
    if (m) {
      if (cur !== null) items.push(cur.trim());
      cur = m[2];
    } else if (cur !== null && line.trim()) {
      cur += ' ' + line.trim();
    }
  }
  if (cur !== null) items.push(cur.trim());
  return items;
}

function sectionBlock(text, startRe, endRes) {
  const start = text.search(startRe);
  if (start === -1) return '';
  const rest = text.slice(start);
  let end = rest.length;
  for (const re of endRes) {
    const idx = rest.slice(1).search(re);
    if (idx !== -1) end = Math.min(end, idx + 1);
  }
  return rest.slice(0, end);
}

export function parseEdition(raw, section, date) {
  const text = normalize(raw);
  const warnings = [];

  const dhakaLine = (text.match(/^Dhaka:\s*(.+)$/m) || [])[1] || '';
  const publishedLabel = dhakaLine.replace(/,\s*8:00\s*(am|AM).*$/i, '').trim();

  const tldrMatch = text.match(/^TL;DR$\n-{10,}\n([\s\S]*?)\n-{10,}\nCONTENTS$/m);
  const tldr = tldrMatch ? numberedList(tldrMatch[1]) : [];

  const contentsBlock = sectionBlock(text, /^CONTENTS$/m, [/^={10,}$/m]);
  const contents = numberedList(contentsBlock);

  const bottomBlock = sectionBlock(text, /^BOTTOM LINE$/m, [/^Next scheduled updates:$/m]);
  const bottomLine = unwrap(
    bottomBlock.replace(/^BOTTOM LINE$/m, '').replace(/^-{10,}$/gm, '')
  ).map((p) => p.replace(/^-\s*/, ''));

  // Items: split on "[n] Headline" lines.
  const itemRe = /^\[(\d+)\]\s+(.+)$/gm;
  const starts = [...text.matchAll(itemRe)];
  const items = starts.map((m, i) => {
    const from = m.index + m[0].length;
    let to = i + 1 < starts.length ? starts[i + 1].index : text.length;
    const bottomIdx = text.indexOf('\nBOTTOM LINE', from);
    if (bottomIdx !== -1 && bottomIdx < to) to = bottomIdx;
    const body = text.slice(from, to).replace(/^-{10,}$/gm, '').replace(/={10,}/g, '');

    const priority = ((body.match(/^Priority:\s*(\w+)/m) || [])[1] || '').toUpperCase();
    const topic = ((body.match(/^Topic:\s*(.+)$/m) || [])[1] || '').trim();

    const field = (label) => {
      const re = new RegExp(`^${label}:$`, 'm');
      const block = sectionBlock(body, re, [
        /^(What happened|Why it matters|Watch|Action|Source|Link):$/m,
      ]);
      return unwrap(block.replace(re, '')).join('\n\n');
    };

    const linksBlock = sectionBlock(body, /^Link:$/m, [/^(What happened|Why it matters|Watch|Action|Source):$/m]);
    const links = [...linksBlock.matchAll(/https?:\/\/[^\s)]+/g)].map((x) => x[0].replace(/[.,;]+$/, ''));

    const watch = field('Watch');
    const action = field('Action');
    return {
      n: Number(m[1]),
      headline: m[2].trim(),
      priority: ['HIGH', 'MEDIUM', 'LOW'].includes(priority) ? priority : '',
      topic,
      what: field('What happened'),
      why: field('Why it matters'),
      watchLabel: action ? 'Action' : watch ? 'Watch' : '',
      watch: action || watch,
      source: field('Source'),
      links: [...new Set(links)],
    };
  });

  if (contents.length && contents.length !== items.length) {
    warnings.push(`CONTENTS count ${contents.length} != parsed items ${items.length}`);
  }
  if (!tldr.length) warnings.push('no TL;DR parsed');
  for (const it of items) {
    if (!it.what && !it.why) warnings.push(`item ${it.n} has no what/why`);
  }

  // Cleaned full-text fallback: drop mail-only lines.
  const fullText = text
    .replace(/^Next scheduled updates:[\s\S]*$/m, '')
    .replace(/\nM\s*$/, '')
    .trim();

  return {
    edition: {
      section,
      sectionLabel: SECTIONS[section],
      date,
      publishedLabel,
      kind: 'full',
      tldr,
      contents,
      items,
      bottomLine,
      fullText,
    },
    warnings,
  };
}

export function writeEdition(edition) {
  const dir = join(root, 'data', 'editions', edition.section);
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${edition.date}.json`);
  writeFileSync(path, JSON.stringify(edition, null, 2) + '\n');
  return path;
}

function importOne(section, date, file) {
  const raw = readFileSync(file, 'utf8');
  const { edition, warnings } = parseEdition(raw, section, date);
  const path = writeEdition(edition);
  console.log(
    `${section} ${date}: ${edition.items.length} items, ${edition.tldr.length} tldr -> ${path}` +
      (warnings.length ? `  WARNINGS: ${warnings.join('; ')}` : '')
  );
  return warnings;
}

const args = process.argv.slice(2);
if (args[0] === '--all') {
  const home = process.env.HOME;
  let allWarnings = [];
  for (let d = 10; d <= 27; d++) {
    const date = `2026-12-${d}`;
    allWarnings.push(...importOne('bangladesh', date,
      `${home}/workspace/goals/bangladesh-news-email-updates/hidden_files/email-${date}.txt`));
  }
  const cyberSaved = [10, 11, 15, 17, 19, 20, 21, 22, 23, 24];
  for (const d of cyberSaved) {
    const date = `2026-12-${d}`;
    allWarnings.push(...importOne('cyber', date,
      `${home}/workspace/goals/cyber-security-news-email-updates/hidden_files/${date}-email.txt`));
  }
  for (const d of [12, 13, 14, 16, 18, 25, 26, 27]) {
    const date = `2026-12-${d}`;
    const file = `/tmp/m-news-recovery/cyber-${date}.txt`;
    if (!existsSync(file)) { console.log(`cyber ${date}: recovered file missing, skipped`); continue; }
    allWarnings.push(...importOne('cyber', date, file));
  }
  console.log(allWarnings.length ? `TOTAL WARNINGS: ${allWarnings.length}` : 'No warnings.');
} else if (args.length === 3) {
  importOne(args[0], args[1], args[2]);
} else if (process.argv[1] && process.argv[1].endsWith('import-archive.mjs')) {
  console.error('Usage: node scripts/import-archive.mjs --all | <section> <YYYY-MM-DD> <file>');
  process.exit(1);
}
