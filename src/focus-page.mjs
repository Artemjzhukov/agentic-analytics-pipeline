// focus-page.mjs — from the agent-orchestrated analytics pipeline (showcase build).
// Ported from the working copy: the only change is that the data root is read
// from CAREER_OPS_ROOT (or the current directory) instead of being hardcoded,
// so this runs from any checkout. See README.md.
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'fs';

// focus-page.mjs — REUSABLE round dashboard for the browser.
// Usage: node focus-page.mjs [YYYY-MM-DD]
//   Reads data/applications.md (tracker) + focus-actions.json (authored "do now"
//   cards) and writes output/focus-<date>.html with every clickable link:
//   action cards, the tracker with report + posting links, and references to the
//   review page and the shortlist form.
const ROOT = (process.env.CAREER_OPS_ROOT || process.cwd()).replace(/\\/g, '/').replace(/\/$/, '') + '/';
const P = ROOT;
const DATE = process.argv[2] || new Date().toISOString().slice(0, 10);
const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const rows = readFileSync(P + 'data/applications.md', 'utf8').split(/\r?\n/)
  .filter((l) => /^\|\s*\d+\s*\|/.test(l))
  .map((l) => l.split('|').map((c) => c.trim()).filter((c, i, a) => i > 0 && i < a.length - 1))
  .map((c) => ({ num: c[0], date: c[1], company: c[2], role: c[3], score: c[4], status: c[5], report: c[7], url: c[9] }));

let actions = [];
try { actions = JSON.parse(readFileSync(P + 'focus-actions.json', 'utf8')); } catch { actions = []; }

const cls = (st) => ({ Applied: 'ok', Evaluated: 'warn', Rejected: 'bad', Discarded: '', SKIP: '' }[st] ?? '');
const sc = (v) => { const n = parseFloat(v) || 0; return n >= 3.5 ? 'ok' : n >= 3 ? 'warn' : 'bad'; };
const rel = (r) => (r || '').replace(/^\[(\d+)\]\((.+)\)$/, '$2').replace(/^\.\.\//, '../');

const trk = rows.map((r) => {
  const rep = rel(r.report);
  const slug = (rep.match(/\/(\d{3})-([a-z0-9-]+)-\d{4}-\d{2}-\d{2}\.md$/) || [])[2] || '';
  const nn = String(r.num).padStart(3, '0');
  const coverName = slug ? `../output/${nn}-${slug}-cover.pdf` : '';
  const cover = coverName && existsSync(P + `output/${nn}-${slug}-cover.pdf`)
    ? `<a href="${esc(coverName)}" target="_blank">письмо</a>`
    : '<span style="color:#8b93a7">—</span>';
  return `  <tr><td>${esc(r.num)}</td><td><b>${esc(r.company)}</b></td><td>${esc(r.role)}</td>`
    + `<td><span class="tag ${sc(r.score)}">${esc(r.score)}</span></td>`
    + `<td><span class="tag ${cls(r.status)}">${esc(r.status)}</span></td>`
    + `<td><a href="${esc(rep)}">отчёт</a></td><td>${cover}</td><td><a href="${esc(r.url)}" target="_blank">вакансия</a></td></tr>`;
}).join('\n');

// Cross-check every action against the tracker, so a card can never claim
// "send" for something already sent (bug reported 2026-10-07).
const stOf = (a) => {
  // An empty company used to match every row (`''.includes('')` is true), so a
  // card with no company — the review-page tool, the scan report — inherited
  // the status of tracker row #1 and rendered with the wrong chip. Return ''.
  const c = String(a.company || '').trim().toLowerCase();
  if (!c) return '';
  const cand = rows.filter((r) => r.company.toLowerCase().includes(c));
  const hit = a.role ? cand.find((r) => r.role.toLowerCase().includes(String(a.role).toLowerCase())) : cand[0];
  return hit ? hit.status : '';
};
const chip = (st) => st === 'Applied' ? '<span class="tag ok">✅ отправлено</span>'
  : st === 'Discarded' ? '<span class="tag">закрыто</span>'
    : st === 'Rejected' ? '<span class="tag bad">отказ</span>'
      : st ? `<span class="tag warn">${esc(st)}</span>` : '<span class="tag warn">ждёт действия</span>';
// Grouping (2026-10-08): the round produced one flat list of 20+ cards and it
// was impossible to tell what needs a reaction from what is already sent,
// already rejected, or pure information. Cards are now bucketed, and closed
// items collapse to a single line instead of a full card.
const PROGRESS = ['Applied', 'Responded', 'Interview', 'Offer'];
const DONE_ST = ['Discarded', 'Rejected', 'SKIP', 'Hired'];
const groupOf = (a, st) => a.group || (DONE_ST.includes(st) ? 'done'
  : PROGRESS.includes(st) ? 'progress'
    : (a.url ? 'action' : 'info'));

const linkFor = (u) => /^https?:/.test(u) ? u : u.replace(/^output\//, '');
const cardHtml = (a) => {
  const st = stOf(a);
  const hasUrl = !!a.url;
  const href = hasUrl ? linkFor(a.url) : '';
  const ext = hasUrl && (/^https?:/.test(a.url) || href.endsWith('.pdf')) ? ' target="_blank"' : '';
  const title = hasUrl ? `<a href="${esc(href)}"${ext}>${esc(a.title)}</a>` : esc(a.title);
  return `  <div class="card"><h3>${title} ${chip(st)}</h3><p>${esc(a.note)}</p></div>`;
};
const lineHtml = (a) => {
  const st = stOf(a);
  const hasUrl = !!a.url;
  const href = hasUrl ? linkFor(a.url) : '';
  const ext = hasUrl && /^https?:/.test(a.url) ? ' target="_blank"' : '';
  const title = hasUrl ? `<a href="${esc(href)}"${ext}>${esc(a.title)}</a>` : esc(a.title);
  return `  <li>${title} ${chip(st)}<span class="mut">${esc(a.note)}</span></li>`;
};

const buckets = { action: [], progress: [], info: [], done: [] };
for (const a of actions) buckets[groupOf(a, stOf(a))].push(a);

const section = (kind, title, hint, items) => (!items.length ? '' :
  `\n<h2>${title} <span class="count">${items.length}</span></h2>\n`
  + (hint ? `<div class="sub">${hint}</div>\n` : '')
  + (kind === 'done'
    ? `<ul class="done">\n${items.map(lineHtml).join('\n')}\n</ul>\n`
    : `<div class="grid">\n${items.map(cardHtml).join('\n')}\n</div>\n`));

const body = [
  section('action', '🔥 Требует реакции', 'то, что двигает поиск сегодня', buckets.action),
  section('progress', '⏳ В процессе — ждём ответа', 'отправлено, ответа пока нет', buckets.progress),
  section('info', '📋 Итоги и справка', 'прочитать и забыть — делать ничего не надо', buckets.info),
  section('done', '✅ Закрыто', 'отказы, отказы кандидата, вопросы, снятые с рассмотрения', buckets.done),
].filter(Boolean).join('');

const summary = `<b>🔥 ${buckets.action.length}</b> требуют реакции · `
  + `<b>⏳ ${buckets.progress.length}</b> в процессе · `
  + `<b>📋 ${buckets.info.length}</b> справка · `
  + `<b>✅ ${buckets.done.length}</b> закрыто`;


// Tools: single STABLE files (no dates) — data/review.html + data/shortlist.txt.
const reviewPage = existsSync(P + 'data/review.html');
const slFile = existsSync(P + 'data/shortlist.txt');
const manual = reviewPage ? `<a href="../data/review.html" target="_blank">страница пролика компаний</a>` : '<i>страница пролика не построена</i>';
const form = slFile ? `<a href="../data/shortlist.txt" target="_blank">форма для пометок (shortlist.txt)</a>` : '<i>форма для пометок не найдена</i>';
const tools = [
  reviewPage ? `<a class="tool" href="../data/review.html" target="_blank"><b>🖱 Пролистать компании вручную</b><span>свежая порция непроверенных, до 60, все ссылки кликабельны</span></a>` : '',
  slFile ? `<a class="tool" href="../data/shortlist.txt" target="_blank"><b>📝 Заметки — просмотр файла</b><span>data/shortlist.txt в браузере только для чтения (правки ниже)</span></a>` : '',
  `<a class="tool" href="http://127.0.0.1:7777" target="_blank"><b>✍️ Заметки — правка в браузере</b><span>двойной клик по edit-notes.cmd рядом с репозиторием → кнопка «Сохранить» пишет файл</span></a>`,
].filter(Boolean).join('\n');

const html = `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>career-ops — фокус ${DATE}</title><style>
:root{--bg:#0f1115;--card:#171a21;--line:#252a34;--fg:#e6e8ee;--mut:#8b93a7;--acc:#5b9dff;--ok:#39c07a;--warn:#e0a33a;--bad:#e2685f}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 -apple-system,Segoe UI,Roboto,sans-serif}
.wrap{max-width:1180px;margin:0 auto;padding:28px 20px 60px}h1{font-size:22px;margin:0 0 4px}
h2{font-size:15px;text-transform:uppercase;letter-spacing:.06em;color:var(--mut);margin:34px 0 12px}
a{color:var(--acc);text-decoration:none}a:hover{text-decoration:underline}.sub{color:var(--mut);font-size:13px;margin-bottom:8px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px}
.card h3{margin:0 0 6px;font-size:15px}.card p{margin:6px 0 0;font-size:13px;color:var(--mut)}
table{width:100%;border-collapse:collapse;font-size:13.5px}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line)}
th{color:var(--mut);font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.05em}tr:hover td{background:#1c2029}
.tag{display:inline-block;font-size:11px;padding:2px 8px;border-radius:99px;border:1px solid var(--line);color:var(--mut)}
.ok{color:var(--ok);border-color:#1e4a33}.warn{color:var(--warn);border-color:#4a3a1e}.bad{color:var(--bad);border-color:#4a2320}
.foot{margin-top:30px;font-size:13px;color:var(--mut)}
.card.closed{opacity:.62}
.tools{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:12px}
.tool{display:block;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:13px 16px;color:var(--fg)}
.tool:hover{border-color:var(--acc);text-decoration:none}
.tool b{display:block;font-size:15px}
.tool span{display:block;color:var(--mut);font-size:12.5px;margin-top:3px}
.strip{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:11px 16px;margin-top:26px;font-size:14px}
.count{background:#1c2029;border:1px solid var(--line);border-radius:99px;padding:1px 9px;font-size:12px;color:var(--mut);text-transform:none;letter-spacing:0}
ul.done{list-style:none;padding:0;margin:0}
ul.done li{padding:7px 2px;border-bottom:1px solid var(--line);font-size:13.5px;opacity:.82}
ul.done .mut{color:var(--mut);margin-left:8px;font-size:12.5px}
</style></head><body><div class="wrap">
<h1>career-ops — фокус на ${DATE}</h1>
<div class="sub">Все ссылки кликабельны. Локальный файл, данные никуда не уходят.</div>
<h2>Инструменты и формы</h2>
<div class="tools">${tools || '  <div class="card"><p>—</p></div>'}</div>
<div class="strip">${summary}</div>
${body}
<h2>Трекер — ${rows.length}</h2>
<table><thead><tr><th>#</th><th>Компания</th><th>Роль</th><th>Скор</th><th>Статус</th><th>Отчёт</th><th>Письмо</th><th>Вакансия</th></tr></thead><tbody>
${trk}
</tbody></table>
<div class="foot">Другие страницы: ${manual} · ${form}</div>
</div></body></html>`;

const out = P + `output/focus-${DATE}.html`;
writeFileSync(out, html, 'utf8');
console.log('wrote ' + out);
console.log('actions: ' + actions.length + ' | tracker rows: ' + rows.length);