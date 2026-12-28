// Validates every edition JSON and regenerates data/index.json.
// Run before every publish:  node scripts/validate.mjs
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SECTION_ORDER = ['bangladesh', 'international', 'cyber'];
export const SECTION_LABELS = {
  bangladesh: 'Bangladesh',
  international: 'International',
  cyber: 'Cyber security',
};

// Personal data must never reach the public site.
const FORBIDDEN = [
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/, // any email address
  /account_id/i,
  /Next scheduled updates/i,
];

export function loadEditions() {
  const editions = [];
  for (const section of SECTION_ORDER) {
    const dir = join(root, 'data', 'editions', section);
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
      editions.push(JSON.parse(readFileSync(join(dir, file), 'utf8')));
    }
  }
  return editions.sort((a, b) => b.date.localeCompare(a.date));
}

export function validate(editions) {
  const errors = [];
  const seen = new Set();
  for (const e of editions) {
    const id = `${e.section}/${e.date}`;
    if (!SECTION_ORDER.includes(e.section)) errors.push(`${id}: unknown section`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date || '')) errors.push(`${id}: bad date`);
    if (seen.has(id)) errors.push(`${id}: duplicate edition`);
    seen.add(id);
    if (!Array.isArray(e.tldr) || !e.tldr.length) errors.push(`${id}: empty tldr`);
    if (!Array.isArray(e.items) || !e.items.length) errors.push(`${id}: empty items`);
    if (e.contents && e.contents.length && e.contents.length !== e.items.length) {
      errors.push(`${id}: contents ${e.contents.length} != items ${e.items.length}`);
    }
    for (const it of e.items || []) {
      if (!it.headline) errors.push(`${id} item ${it.n}: no headline`);
      for (const link of it.links || []) {
        if (!/^https?:\/\//.test(link)) errors.push(`${id} item ${it.n}: bad link ${link}`);
      }
    }
    const blob = JSON.stringify(e);
    for (const re of FORBIDDEN) {
      if (re.test(blob)) errors.push(`${id}: forbidden personal/mail pattern ${re}`);
    }
  }
  return errors;
}

if (process.argv[1] && process.argv[1].endsWith('validate.mjs')) {
  const editions = loadEditions();
  const errors = validate(editions);
  if (errors.length) {
    console.error('VALIDATION FAILED:\n' + errors.join('\n'));
    process.exit(1);
  }
  const index = {
    generatedFrom: 'scripts/validate.mjs',
    sections: SECTION_ORDER.map((s) => ({
      section: s,
      label: SECTION_LABELS[s],
      editions: editions
        .filter((e) => e.section === s)
        .map((e) => ({
          date: e.date,
          publishedLabel: e.publishedLabel,
          kind: e.kind,
          lead: e.items[0]?.headline || '',
          itemCount: e.items.length,
          tldr: e.tldr,
        })),
    })),
  };
  writeFileSync(join(root, 'data', 'index.json'), JSON.stringify(index, null, 2) + '\n');
  const counts = SECTION_ORDER.map(
    (s) => `${s}: ${editions.filter((e) => e.section === s).length}`
  ).join(', ');
  console.log(`OK — ${editions.length} editions (${counts}). data/index.json updated.`);
}
