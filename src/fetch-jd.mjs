// fetch-jd.mjs — minimal standalone JD fetcher for the showcase build.
// Fetches a URL, strips tags/scripts/styles, decodes entities and prints the text
// on stdout. Exits 1 with empty stdout when the page yields nothing, so a caller
// can fall back to a browser. In the full pipeline this is backed by per-ATS API
// extractors (Greenhouse/Lever/Ashby/Workday) that skip HTML entirely.
const url = process.argv[2];
if (!url) { console.error('Usage: node fetch-jd.mjs <url>'); process.exit(1); }

const decode = (s) => s
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
  .replace(/&apos;|&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&mdash;/g, '\u2014').replace(/&ndash;/g, '\u2013')
  .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));

const html = await (await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' } })).text();
const text = decode(html
  .replace(/<script[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<br\s*\/?>/gi, '\n')
  .replace(/<\/(p|div|h1|h2|h3|h4|h5|li|tr|section|ul|ol)>/gi, '\n')
  .replace(/<[^>]+>/g, ' '))
  .replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

if (!text) process.exit(1);
console.log(text);
