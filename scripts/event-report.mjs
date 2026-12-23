import { writeFileSync } from 'node:fs';
const html = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
export function report({ sample, state, base, usd }) {
  const events = new Map();
  sample.articles.forEach((a, i) => {
    const anchor = state.anchors[i];
    if (!events.has(anchor)) events.set(anchor, []);
    events.get(anchor).push(a);
  });
  const groups = [...events.values()].sort((a, b) => b.length - a.length);
  const multi = groups.filter((g) => g.length > 1).length;
  const file = base + '.html';
  const row = (a) =>
    `<li><small>${html(a.source)} · ${new Date(a.date).toISOString().slice(5, 16).replace('T', ' ')} UTC · #${a.id | 0}</small><br>${html(a.title)}<p>${html(a.excerpt)}</p></li>`;
  writeFileSync(
    file,
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
 <title>ZiB · Event review</title>
 <style>
 body{font:16px/1.5 system-ui;background:#111720;color:#eef3fc;max-width:920px;margin:auto;padding:24px}
 header{position:sticky;top:0;background:#111720;padding:14px 0;border-bottom:1px solid #495869}
 h1{font-size:26px;margin:0}small,p,output{color:#a6bad1}p{font-size:14px;margin:4px 0}
 input,select{padding:10px;background:#1f2938;color:inherit;border:1px solid #48576b;border-radius:6px;margin:6px 6px 6px 0}
 details{border-bottom:1px solid #354254;padding:14px 0}summary{cursor:pointer;font-weight:600}
 b{color:#65dfce;margin:0 12px 0 4px}li{margin:12px 0}ul{padding-left:24px}body{overflow-wrap:anywhere}
 </style>
 <h1>ZiB · Event review</h1>
 <small>${html(sample.start)} — ${html(sample.end)} · ${html(state.model)} · $${usd.toFixed(5)} estimated from token usage</small>
 <header>${sample.articles.length} articles · ${multi} groups · ${groups.length - multi} singletons · ${sample.articles.length - groups.length} fewer feed rows<br>
 <input type="search" placeholder="Search any member" aria-label="Search any member">
 <select aria-label="Filter"><option>All events</option><option>Groups only</option><option>Singletons only</option></select>
 <output></output></header>
 ${groups.map((g) => `<details data-size="${g.length}"><summary><b>${g.length}×</b>${html(g[0].title)}</summary><ul>${g.map(row).join('')}</ul></details>`).join('')}
 <script>
 const search=document.querySelector('input'),filter=document.querySelector('select')
 function update(){
 let count=0
 const term=search.value.trim().toLowerCase()
 for(const d of document.querySelectorAll('details')){
 const single=d.dataset.size==='1'
 d.hidden=(filter.selectedIndex===1&&single)||(filter.selectedIndex===2&&!single)||!d.textContent.toLowerCase().includes(term)
 if(!d.hidden)count++
 d.open=!!term&&!d.hidden
 }
 document.querySelector('output').value=count+' events'
 }
 search.oninput=filter.onchange=update;update()
 </script></html>`
  );
  console.log(file, multi, 'groups,', groups.length - multi, 'singletons');
}
