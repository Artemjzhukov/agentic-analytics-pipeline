// batch-jd.mjs — from the agent-orchestrated analytics pipeline (showcase build).
// Ported from the working copy: the only change is that the data root is read
// from CAREER_OPS_ROOT (or the current directory) instead of being hardcoded,
// so this runs from any checkout. See README.md.
import { execFileSync } from 'child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';

// batch-jd.mjs — reusable: pull the JD for every pending pipeline URL into
// jds-tmp/ (UTF-8) and emit a compact digest to read, so the (large) JD text
// never has to round-trip through the model context.
// Usage: node batch-jd.mjs
const ROOT = (process.env.CAREER_OPS_ROOT || process.cwd()).replace(/\\/g, '/').replace(/\/$/, '') + '/';
const P = ROOT;
mkdirSync(P + 'jds-tmp', { recursive: true });

const items = readFileSync(P + 'data/pipeline.md', 'utf8')
  .split(/\r?\n/)
  .filter((l) => l.startsWith('- [ ] '))
  .map((l) => {
    const parts = l.slice(6).split('|').map((x) => x.trim());
    return { url: parts[0], company: parts[1] || '?', role: parts[2] || '?' };
  })
  .filter((x) => /^https?:/.test(x.url));

console.log('pending URLs:', items.length);
const index = [];
const digest = [];

items.forEach((it, i) => {
  const n = i + 1;
  let jd = '';
  try { jd = execFileSync('node', [P + 'fetch-jd.mjs', it.url], { encoding: 'utf8', maxBuffer: 24 * 1024 * 1024 }); }
  catch (e) { jd = (e && e.stdout ? e.stdout.toString() : '') || ''; }
  jd = jd.replace(/\uFEFF/g, '').trim();
  writeFileSync(P + `jds-tmp/${n}.txt`, jd + '\n', 'utf8');
  index.push([n, it.url, it.company, it.role, jd.length].join('\t'));

  digest.push(`\n===== ${n} ===== ${it.company} | ${it.role}\n${it.url}`);
  if (!jd) { digest.push('(EMPTY FETCH — нужен browser/Playwright)'); return; }
  digest.push('HEAD: ' + jd.slice(0, 750).replace(/\n/g, ' | '));
  const kw = /(\d+\+?\s?(years|yrs)|experience|salary|compensation|€|£|\$|\bUSD\b|fully remote|remote|hybrid|on-?site|sponsor|visa|authoriz|reside|eligib|located|based in)/i;
  const keys = jd.split('\n').filter((l) => kw.test(l) && l.length < 200);
  digest.push('SIGNALS: ' + [...new Set(keys)].slice(0, 12).join(' // ').slice(0, 1100));
});

writeFileSync(P + 'jds-tmp/index.tsv', index.join('\n') + '\n', 'utf8');
writeFileSync(P + 'jds-tmp/digest.txt', digest.join('\n'), 'utf8');
console.log('index:', P + 'jds-tmp/index.tsv');
console.log('digest chars:', digest.join('\n').length);
console.log(index.map((r) => r.split('\t').slice(0, 4).join(' | ') + ' | ch=' + r.split('\t')[4]).join('\n'));