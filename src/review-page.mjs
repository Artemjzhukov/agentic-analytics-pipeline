// review-page.mjs — from the agent-orchestrated analytics pipeline (showcase build).
// Ported from the working copy: the only change is that the data root is read
// from CAREER_OPS_ROOT (or the current directory) instead of being hardcoded,
// so this runs from any checkout. See README.md.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'fs';

// review-page.mjs — REUSABLE manual-review builder, single stable files.
// Usage: node review-page.mjs
//   * data/shortlist.txt      — THE notes file (no date). Reviewed = has a note.
//   * data/review.html        — THE clickable page (no date): a FRESH portion of
//                               un-reviewed companies, up to CAP, so they can be
//                               worked through gradually.
// Company pool = every company ever listed in data/companies-manual-review-*.html
//   (their <b>Company</b> cells) — the big list — minus anything already noted in
//   shortlist.txt (reviewed) and minus anything enabled in portals.yml (auto-scanned).
const ROOT = (process.env.CAREER_OPS_ROOT || process.cwd()).replace(/\\/g, '/').replace(/\/$/, '') + '/';
const P = ROOT;
const CAP = 60;
const norm = (s) => String(s).replace(/\s+/g, '').toLowerCase();

// ---- 1. Consolidate every note the user ever wrote into data/shortlist.txt ----
const dated = readdirSync(P + 'data').filter((x) => /^shortlist-\d{4}-\d{2}-\d{2}\.txt$/.test(x)).sort();
const sources = [...dated, 'shortlist.txt'].filter((f) => existsSync(P + 'data/' + f));
const notes = new Map();
for (const f of sources) {
  for (const line of readFileSync(P + 'data/' + f, 'utf8').split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('#') || line.startsWith('-')) continue;
    const p = line.split('|').map((x) => x.trim());
    if (p.length < 2 || !norm(p[0])) continue;
    const prev = notes.get(norm(p[0]));
    notes.set(norm(p[0]), { name: p[0], url: p[1] || prev?.url || '', note: p[2] || prev?.note || '' });
  }
}
const reviewed = [...notes.values()].filter((n) => n.note);

// ---- 2. Company pool: a stable persistent file + every review page ever built
//         (the big list), capturing each row's own URL so it stays clickable.
const pool = new Map();      // norm -> display name
const poolUrls = new Map();  // norm -> url
// 2a. stable pool file from previous runs (survives dated-page cleanup)
if (existsSync(P + 'data/review-pool.txt')) {
  for (const l of readFileSync(P + 'data/review-pool.txt', 'utf8').split(/\r?\n/)) {
    if (!l.trim() || l.startsWith('#')) continue;
    const [name, url] = l.split('|').map((x) => (x || '').trim());
    if (name) { pool.set(norm(name), name); if (url) poolUrls.set(norm(name), url); }
  }
}
// 2b. dated review pages
for (const f of readdirSync(P + 'data').filter((x) => /^companies-manual-review-.*\.html$/.test(x))) {
  const h = readFileSync(P + 'data/' + f, 'utf8');
  for (const row of h.matchAll(/<tr class="row"[^>]*>([\s\S]*?)<\/tr>/g)) {
    const nm = row[1].match(/<b>([^<]+)<\/b>/);
    if (!nm) continue;
    const k = norm(nm[1]);
    if (!k || /\d{3}/.test(nm[1])) continue;
    pool.set(k, nm[1].trim());
    const u = row[1].match(/href="(https?:[^"]+)"/);
    if (u && !poolUrls.has(k)) poolUrls.set(k, u[1]);
  }
}
// plus the section B names of the newest dated shortlist (companies not on any page yet)
if (dated.length) {
  const newest = readFileSync(P + 'data/' + dated[dated.length - 1], 'utf8').split(/\r?\n/);
  const a = newest.findIndex((l) => /^## B\./.test(l)), b = newest.findIndex((l) => /^## [C-Z]\./.test(l));
  for (const l of newest.slice(a + 1, b > 0 ? b : newest.length)) {
    if (!l.trim() || l.startsWith('#')) continue;
    const name = l.split('|')[0].trim();
    if (name) pool.set(norm(name), name);
  }
}

// ---- 3. Exclusions: already reviewed, or already auto-scanned ----
const yml = readFileSync(P + 'portals.yml', 'utf8');
const enabled = new Set();
{
  // Block-accurate: only `enabled: true` INSIDE the entry's own block counts
  // (a forward-window regex would steal the next entry's flag).
  const L = yml.split(/\r?\n/);
  for (let i = 0; i < L.length; i++) {
    const m = L[i].match(/^  - name:\s*(.+)$/);
    if (!m) continue;
    let end = i + 1;
    while (end < L.length && !/^  - name:/.test(L[end]) && !/^[a-z_]+:/.test(L[end])) end++;
    if (L.slice(i, end).some((l) => /^\s{4}enabled:\s*true\s*$/.test(l))) enabled.add(norm(m[1].trim()));
  }
}
const reviewedKeys = new Set([...notes.keys()].filter((k) => notes.get(k).note));

const candidates = [...pool.entries()]
  .filter(([k]) => !reviewedKeys.has(k) && !enabled.has(k))
  .map(([, name]) => name)
  .sort((x, y) => x.localeCompare(y));

const shown = candidates.slice(0, CAP);
console.log(`pool ${pool.size} | reviewed ${reviewedKeys.size} | auto-scanned ${enabled.size} | candidates ${candidates.length} | shown ${shown.length}`);

// ---- 4. careers_url per company (for the clickable links) ----
const ymlLines = yml.split(/\r?\n/);
const urls = new Map();
for (let i = 0; i < ymlLines.length; i++) {
  const m = ymlLines[i].match(/^  - name:\s*(.+)$/);
  if (!m) continue;
  for (let k = i + 1; k < ymlLines.length && !/^  - name:/.test(ymlLines[k]) && !/^[a-z_]+:/.test(ymlLines[k]); k++) {
    const u = ymlLines[k].match(/^\s{4}careers_url:\s*(\S+)/);
    if (u) { urls.set(norm(m[1].trim()), u[1]); break; }
  }
}

// ---- 5. Write the stable notes file (fresh portion + everything reviewed) ----
const HEAD = `# Пролик компаний — заметки (ЕДИНЫЙ файл, без даты)
#
# Формат: Компания | URL | примечание
# Пометки: интересно / мусор / не IT / есть Грузия / remote-friendly / стажировка
# Компания с примечанием автоматически исчезает со страницы пролика.
# ↓↓↓ впиши вывод напротив компании, остальное не трогай ↓↓↓

## К проверке (свежая порция — ${shown.length})
${shown.map((n) => `${n} | ${urls.get(norm(n)) || ''} |`).join('\n')}

## Проверено ранее (${reviewed.length}) — эти исключены со страницы
${reviewed.sort((a, b) => a.name.localeCompare(b.name)).map((n) => `${n.name} | ${n.url} | ${n.note}`).join('\n')}
`;
writeFileSync(P + 'data/shortlist.txt', HEAD, 'utf8');

// ---- 6. Render the stable clickable page ----
const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const rowsHtml = shown.map((n, i) => {
  const u = poolUrls.get(norm(n)) || urls.get(norm(n));
  return `<tr class="row" data-name="${esc(norm(n))}"><td>${i + 1}</td><td><b>${esc(n)}</b></td>`
    + `<td>${u ? `<a href="${esc(u)}" target="_blank">${esc(u)}</a>` : '<i style="color:#999">нет ссылки — гуглить вручную</i>'}</td></tr>`;
}).join('\n');

const more = candidates.length > shown.length
  ? `<b>${candidates.length - shown.length}</b> ещё ждут своей очереди — они появятся здесь, как только закроешь часть текущих.`
  : `Это все оставшиеся — пул исчерпан.`;

const html = `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Пролик компаний вручную</title><style>
body{font-family:Segoe UI,Arial,sans-serif;margin:24px;max-width:1100px;color:#111}
h1{font-size:20px;margin:0 0 6px}input#q{width:320px;padding:8px;font-size:14px;margin:10px 0}
table{border-collapse:collapse;width:100%;font-size:13px}td,th{border:1px solid #ddd;padding:6px 9px;text-align:left}
th{background:#444;color:#fff;position:sticky;top:0}tr:nth-child(even){background:#f7f8fa}
a{color:#1a73e8;text-decoration:none;word-break:break-all}a:hover{text-decoration:underline}
.legend{font-size:13px;color:#555;margin:6px 0 14px;line-height:1.5}
.form{background:#fff7e6;border-left:4px solid #e0a33a;padding:10px 14px;border-radius:0 8px 8px 0;margin:12px 0 18px}
.form a{font-weight:600}
</style></head><body>
<h1>Пролик компаний вручную — ${shown.length} шт.</h1>
<div class="legend">Компании, которые сканер не берёт автоматически. Уже проверенные (с примечанием) сюда не попадают.</div>
<div class="form">📝 Выводы пиши здесь: <a href="shortlist.txt" target="_blank">data/shortlist.txt</a> — как только у компании появится примечание, она исчезнет с этой страницы.</div>
<input id="q" placeholder="фильтр по названию…" ><span id="cnt"></span>
<table><tr><th>#</th><th>Компания</th><th>Ссылка</th></tr>
${rowsHtml}
</table>
<div class="legend" style="margin-top:16px">${more}</div>
<script>
const q=document.getElementById('q');
q.addEventListener('input',()=>{const v=q.value.toLowerCase().replace(/\\s+/g,'');let n=0;
document.querySelectorAll('tr.row').forEach(tr=>{const s=!v||tr.dataset.name.includes(v);tr.style.display=s?'':'none';if(s)n++;});
document.getElementById('cnt').textContent=' показано: '+n;});
</script></body></html>`;
writeFileSync(P + 'data/review.html', html, 'utf8');

// ---- 7. Persist the pool so it survives any cleanup of the dated pages ----
writeFileSync(P + 'data/review-pool.txt',
  '# Пул компаний для ручного пролика (стабильный файл, обновляется автоматически)\n' +
  '# Формат: Компания | ссылка\n' +
  [...pool.entries()].sort((a, b) => a[1].localeCompare(b[1]))
    .map(([k, name]) => `${name} | ${poolUrls.get(k) || ''}`).join('\n') + '\n', 'utf8');

console.log('wrote data/shortlist.txt, data/review.html, data/review-pool.txt (' + pool.size + ' companies)');
