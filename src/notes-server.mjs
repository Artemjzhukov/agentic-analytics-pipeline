// notes-server.mjs — from the agent-orchestrated analytics pipeline (showcase build).
// Ported from the working copy: the only change is that the data root is read
// from CAREER_OPS_ROOT (or the current directory) instead of being hardcoded,
// so this runs from any checkout. See README.md.
import { readFileSync, writeFileSync, existsSync, copyFileSync } from 'fs';
import { createServer } from 'http';

// notes-server.mjs — tiny LOCAL editor for the notes file, so notes can be typed
// in the BROWSER instead of Notepad / the terminal (problem reported 2026-10-07:
// a file:// link only displays a .txt, it cannot be edited).
//
// Usage:  node notes-server.mjs [port]        (default 7777)
//   GET  /       → textarea holding data/shortlist.txt + Save button (Ctrl+S)
//   POST /save   → body is the new text; a one-file backup is taken first
//
// Safety: binds 127.0.0.1 only, and writes ONLY data/shortlist.txt. Nothing else
// in the repo is reachable through it — there is no path parameter at all.
const ROOT = (process.env.CAREER_OPS_ROOT || process.cwd()).replace(/\\/g, '/').replace(/\/$/, '') + '/';
const P = ROOT;
const FILE = P + 'data/shortlist.txt';
const BACKUP = P + 'data/.shortlist-backup.txt';
const PORT = Number(process.argv[2]) || 7777;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function page(text) {
  return '<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>Заметки по компаниям — редактор</title><style>'
    + 'body{margin:0;font:14px/1.5 Segoe UI,Arial,sans-serif;background:#0f1115;color:#e6e8ee;display:flex;flex-direction:column;height:100vh}'
    + 'header{padding:12px 18px;border-bottom:1px solid #252a34;display:flex;gap:14px;align-items:center;flex-wrap:wrap}'
    + 'h1{font-size:16px;margin:0}'
    + 'button{background:#5b9dff;color:#08111f;border:0;border-radius:8px;padding:9px 18px;font-size:14px;font-weight:600;cursor:pointer}'
    + 'button:hover{filter:brightness(1.1)}'
    + '#s{font-size:13px;color:#8b93a7}#n{font-size:12px;color:#8b93a7;margin-left:auto}'
    + 'textarea{flex:1;width:100%;box-sizing:border-box;border:0;outline:0;resize:none;padding:14px 18px;'
    + 'font:13px/1.6 Consolas,"Courier New",monospace;background:#12151c;color:#e6e8ee;white-space:pre}'
    + 'a{color:#5b9dff;text-decoration:none}a:hover{text-decoration:underline}'
    + '</style></head><body>'
    + '<header><h1>📝 Заметки по компаниям</h1>'
    + '<button id="b">Сохранить (Ctrl+S)</button><span id="s">правки пишутся в data/shortlist.txt</span>'
    + '<span id="n"></span>'
    + '<a href="http://127.0.0.1:7777/review" target="_blank">страница пролика</a>'
    + '</header>'
    + '<textarea id="t" spellcheck="false">' + esc(text) + '</textarea>'
    + '<script>'
    + 'var t=document.getElementById("t"),s=document.getElementById("s"),dirty=false;'
    + 'function cnt(){document.getElementById("n").textContent=t.value.split("\\n").length+" строк";}'
    + 'async function save(){s.textContent="сохранение…";try{'
    + 'var r=await fetch("/save",{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:t.value});'
    + 'if(r.ok){dirty=false;s.textContent="✓ сохранено ("+new Date().toLocaleTimeString()+")";}else{s.textContent="✗ ошибка сохранения";}'
    + '}catch(e){s.textContent="✗ сервер не отвечает";}}'
    + 'document.getElementById("b").addEventListener("click",save);'
    + 'document.addEventListener("keydown",function(e){if((e.ctrlKey||e.metaKey)&&e.key==="s"){e.preventDefault();save();}});'
    + 't.addEventListener("input",function(){dirty=true;cnt();});'
    + 'window.addEventListener("beforeunload",function(e){if(dirty){e.preventDefault();e.returnValue="";}});'
    + 'cnt();'
    + '</script></body></html>';
}

const server = createServer((req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url.startsWith('/?'))) {
    const text = existsSync(FILE) ? readFileSync(FILE, 'utf8') : '';
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(page(text));
    return;
  }
  if (req.method === 'GET' && req.url === '/review') {
    res.writeHead(302, { Location: 'http://127.0.0.1:7777/review.html' });
    res.end();
    return;
  }
  if (req.method === 'GET' && req.url === '/review.html') {
    const f = P + 'data/review.html';
    if (!existsSync(f)) { res.writeHead(404); res.end('review.html не построен — запусти node review-page.mjs'); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(readFileSync(f, 'utf8'));
    return;
  }
  if (req.method === 'POST' && req.url === '/save') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 5e6) req.destroy(); });
    req.on('end', () => {
      try {
        if (existsSync(FILE)) copyFileSync(FILE, BACKUP);   // one-step undo
        writeFileSync(FILE, body, 'utf8');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"ok":true}');
        console.log('[notes] saved ' + body.split('\n').length + ' lines → data/shortlist.txt');
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end('{"ok":false}');
        console.error('[notes] save failed:', e.message);
      }
    });
    return;
  }
  res.writeHead(404); res.end('not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('notes editor → http://127.0.0.1:' + PORT);
  console.log('editing: ' + FILE);
  console.log('writes only that file. Ctrl+C to stop.');
});
