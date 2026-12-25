// products.json과 data/로 site/를 만든다. 내용은 모두 HTML에 글로 들어가고, 스크립트는 담기와 보여 주기만 한다.
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { MIN, compare, facts, matches, oldAfter, tally, unknown } from './lib.mjs';

const ROOT = new URL('..', import.meta.url);
const OUT = new URL('site/', ROOT);
const SITE = process.env.SITE_URL ?? 'http://localhost:4173/'; // 배포 주소는 여기 하나로 정한다
const NAME = '일본 편의점 뭐 사지';

const read = async (p) => readFile(new URL(p, ROOT), 'utf8');
const table = JSON.parse(await read('products.json'));
const editions = async (language) => {
  const files = (await readdir(new URL(`data/${language}/`, ROOT))).filter((f) => f.endsWith('.json')).sort();
  return Promise.all(files.slice(-2).map(async (f) => JSON.parse(await read(`data/${language}/${f}`))));
};
const jaRuns = await editions('ja');
const run = jaRuns.at(-1);
const prevRun = jaRuns.length > 1 ? jaRuns[0] : null;

const now = tally(run, table);
const prev = prevRun && tally(prevRun, table);
const { shown, fresh, gone } = compare(now, prev);
const found = facts(run, now, shown);
const byId = Object.fromEntries(table.products.map((p) => [p.id, p]));
const shelves = table.shelves.map((s) => ({
  ...s,
  items: table.products.filter((p) => p.shelf === s.id && shown.includes(p.id)).sort((a, b) => now[b.id].n - now[a.id].n),
  // shortcut: 새 판에서 질문이 교체되면 그 칸과 상품 페이지가 통째로 빠진다. 교체되면 products.json의 질문 이름을 고친다.
})).filter((s) => s.items.length);
if (!shelves.length) throw new Error('진열할 상품이 없습니다');

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const ja = (s) => `<span lang="ja">${esc(s)}</span>`;
const day = (iso) => `${+iso.slice(5, 7)}월 ${+iso.slice(8)}일`;
const full = (iso) => `${iso.slice(0, 4)}년 ${day(iso)}`;
const week = (iso) => `${day(iso)} 주`;
const qUrl = (slug) => `https://www.genrank.com/ko-kr/q/${encodeURIComponent(slug)}#model-answers`;
const out = (url, html) => `<a href="${esc(url)}" rel="noopener">${html}</a>`;
const modelName = (id) => run.models[id] ?? prevRun?.models[id] ?? id;
const jaName = (p) => (p.sub ? `${p.ja} ${p.sub}` : p.ja);
const kanaKo = /[぀-ヿ一-鿿][぀-ヿ一-鿿～]*/g;
// 같은 큰 글자가 둘이면(ジョージア, 三ツ矢) 둘째 줄까지 적어야 갈린다
const shortName = (p) => (table.products.some((o) => o !== p && o.ja.startsWith(p.ja)) ? jaName(p) : p.ja);
const mixed = (s) => esc(s).replace(kanaKo, (m) => `<span lang="ja">${m}</span>`);

const css = await read('src/style.css');
const js = (await read('src/page.js')).replace(/<\//g, '<\\/');

// 글자 수에 맞춘 크기. 로마자는 가나보다 좁다.
const width = (line) => [...line].reduce((n, c) => n + (/[A-Z]/.test(c) ? 0.8 : /[ -~]/.test(c) ? 0.55 : 1), 0);
const COLORS = 7;
// 사진이 있으면 선반 위에 사진을 세우고, 없거나 받지 못하면 색면과 큰 글자로 꾸민 포장을 세운다. 이름은 가격표에 있다.
// 색은 옆 상품과 겹치지 않게 칸 안의 차례로 정한다.
function pack(p, root, lazy) {
  const at = table.shelves.findIndex((s) => s.id === p.shelf);
  const i = at * 2 + Math.max(0, shelves.find((s) => s.id === p.shelf).items.indexOf(p));
  const lines = p.mark || (p.lines ?? [p.ja]);
  const drawn = `pack f-${p.form ?? table.shelves[at].form} c${i % COLORS}`;
  const photo = p.img ? `<img src="${root}${p.img.src}" width="${p.img.w}" height="${p.img.h}"${lazy ? ' loading="lazy"' : ''} alt="${esc(jaName(p))} 포장" onerror="this.parentNode.className='${drawn}'">` : '';
  return `<span class="${p.img ? 'pack photo' : drawn}" lang="ja">${photo}<span class="big" style="--n:${Math.max(2.2, ...lines.map(width)).toFixed(1)};--l:${lines.length}">${lines.map((l) => `<span>${esc(l)}</span>`).join(' ')}</span></span>`;
}
const pick = (p) =>
  `<button type="button" class="pick" data-id="${p.id}" data-ja="${esc(p.ja)}" data-lines="${esc((p.lines ?? [p.ja]).join('|'))}" data-sub="${esc(p.sub ?? '')}" data-read="${esc(p.read)}" data-ko="${esc(p.ko)}"${p.img ? ` data-img="${p.img.src}"` : ''} aria-pressed="false" aria-label="${esc(p.read)} 담기">담기</button>`;
const count = (id) => `<span class="n">AI ${now[id].of}곳 중 <b>${now[id].n}<i>곳</i></b></span>`;
// 이름은 뜻이 끊기는 곳(lines)에서만 줄이 바뀐다
const name = (p) => `${(p.lines ?? [p.ja]).map((l, i, all) => `<span>${esc(l)}</span>${i + 1 === all.length ? '' : p.ja.includes(`${l} ${all[i + 1]}`) ? ' ' : '<wbr>'}`).join('')}${p.sub ? ` <small>${esc(p.sub)}</small>` : ''}`;
const isStore = (p) => /패밀리마트|세븐일레븐|로손/.test(p.maker);
const kinds = (p) => [fresh.includes(p.id) && 'new', found.all.includes(p.id) && 'all', isStore(p) && 'store'].filter(Boolean).join(' ');
const card = (p, root, lazy = true) => `<li class="item" data-kind="${kinds(p)}">
<a href="${root}p/${p.id}/">${pack(p, root, lazy)}<span class="tag">${fresh.includes(p.id) ? '<em>NEW!</em>' : ''}<strong lang="ja">${name(p)}</strong><b class="read">${esc(p.read)}</b><span class="ko">${esc(p.ko)}</span><span class="wk">${week(run.week)} 답</span>${count(p.id)}</span></a>
${pick(p)}</li>`;

const jaSource = (qs) => {
  const q = qs.find((x) => run.questions[x]); // 질문이 둘인 칸도 링크는 하나. 둘째 질문은 칸 페이지에 있다.
  return q ? `<p class="src">출처: ${out(qUrl(q), `<u>GenRank.com, ${week(run.week)}</u>`)}</p>` : '';
};
function page({ path, title: own, description, body }) {
  const title = path ? `${own} | ${NAME}` : `${NAME} | ${own}`;
  const url = new URL(path, SITE).href;
  const old = `<p class="old" id="old" data-after="${oldAfter(run.week)}" hidden>마지막으로 받은 답이 ${week(run.week)} 거예요. 그사이 바뀐 상품이 있을 수 있어요.</p>
`;
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${NAME}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(new URL('og.png', SITE).href)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' fill='%23ffd91a'/%3E%3Cpath d='M6 10h20M6 16h20M6 22h11' stroke='%23111' stroke-width='4'/%3E%3C/svg%3E">
<style>${css}</style>
<script>document.documentElement.className='js'</script>
</head>
<body>
${body.replace('<main', `${old}<main`)}
<footer><div>
<p>일본어로 물었을 때 AI가 답한 상품이에요. 가격표의 숫자는 그 상품을 답한 AI 수예요. 많이 팔리는 차례나 그 가게에 있는지는 알 수 없어요. 알레르기와 성분은 포장 뒷면을 꼭 확인하세요.</p>
<p>${full(run.week)} 주에 AI가 한 답이에요. 한 달에 한 번 새로 나와요. 한글 읽기와 풀이, 옮김은 여기서 붙였어요.</p>
<p>포장 사진은 제조사 공식 페이지에서 가져왔고, 포장은 바뀔 수 있어요.${shelves.some((s) => s.items.some((p) => !p.img)) ? ' 사진이 없는 상품은 글자로 꾸몄어요.' : ''}</p>
<p>출처: <a href="https://www.genrank.com/ko-kr">GenRank.com</a></p>
</div></footer>
<div id="bar" hidden><p id="warn" role="status" hidden></p><button type="button" id="open">담은 것 <b id="count">0</b>개 · 직원에게 보여 주기</button></div>
<div id="sheet" role="dialog" aria-modal="true" aria-label="담은 것" tabindex="-1" data-root="${'../'.repeat(path.split('/').length - 1)}" hidden></div>
<p id="say" role="status"></p>
<script>${js}</script>
</body>
</html>
`;
}

const pages = [];
async function write(path, html) {
  const dir = new URL(path, OUT);
  await mkdir(dir, { recursive: true });
  await writeFile(new URL('index.html', dir), html);
  pages.push(path);
}

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await cp(new URL('img/', ROOT), new URL('img/', OUT), { recursive: true });
await cp(new URL('docs/og.png', ROOT), new URL('og.png', OUT)).catch(() => console.log('docs/og.png가 없어 og 그림 없이 만듭니다'));

const crumb = (root, s) => `<nav class="crumb"><div><a href="${root}">${NAME}</a>${s ? ` <a href="${root}shelf/${s.id}/">${esc(s.name)}</a>` : ''}</div></nav>`;
const aisles = (root, on) => `<nav class="aisles" aria-label="진열 칸"><div>${root === '' ? '<a href="#shelves" class="every" aria-current="true">전체</a>' : ''}${shelves.map((s) => `<a href="${root === '' ? `#${s.id}` : `${root}shelf/${s.id}/`}"${s.id === on ? ' aria-current="page"' : ''}>${esc(s.name)}</a>`).join('')}</div></nav>`;

const packLine = `AI 답 ${found.answers}개 중 포장 얘기를 한 답은 ${found.pack.length}개, 포장 색을 알려 준 답은 ${found.color}개예요.`;
const filters = [['new', 'NEW!', '새로 나온 상품'], ['all', 'AI 모두 답함', 'AI가 모두 답한 상품'], ['store', '편의점 자체 상품', '편의점 자체 상품']]
  .filter(([k]) => shelves.some((s) => s.items.some((p) => kinds(p).split(' ').includes(k))));

// 첫 화면
{
  const lost = gone.map((id) => byId[id]);
  const odd = unknown(run, table);
  const change = prev
    ? `<section class="change"><h2>지난번과 달라진 것</h2>
<p>${day(prevRun.week)}에는 AI ${Object.keys(prevRun.models).length}곳, ${day(run.week)}에는 ${Object.keys(run.models).length}곳에 물었어요.</p>
<ul class="moves">${fresh.map((id) => `<li><em>NEW!</em><a href="p/${id}/">${ja(jaName(byId[id]))}</a> <span>${esc(byId[id].read)}</span></li>`).join('')}${lost.map((p) => `<li><em class="out">OUT</em><b>${ja(jaName(p))}</b> <span>${esc(p.read)}</span></li>`).join('')}</ul>
${lost.length ? '<p class="small">OUT은 지난번에 AI 두 곳 이상이 답했는데 이번에는 한 곳도 답하지 않은 상품이에요.</p>' : ''}
${odd.length ? `<h3>아직 읽기를 못 붙인 이름</h3><ul>${odd.map((n) => `<li>${ja(n)}</li>`).join('')}</ul>` : ''}</section>`
    : '';
  await write('', page({
    path: '', title: `일본어로 물었을 때 AI가 답한 과자와 음료 ${shown.length}개`,
    description: `일본어로 물었을 때 AI가 답한 과자, 빵, 아이스크림, 라면, 음료 ${shown.length}개를 포장지에 적힌 일본어 글자로 보고 찾으세요. 한글 읽기와 풀이가 붙어 있어요.`,
    body: `<header class="hero"><div><h1>${NAME.replace('뭐 사지', '<span>뭐 사지</span>')}</h1>
<p class="hint">일본어로 물었을 때 AI가 답한 ${shown.length}개예요. 진열대에서 같은 포장을 찾아보세요.</p>
<p class="fact"><a href="found/">${packLine}</a></p></div></header>
${aisles('')}
<main id="shelves">
<div class="filter" role="group" aria-label="골라 보기">${filters.map(([k, label, no]) => `<button type="button" data-kind="${k}" data-no="${no}" aria-pressed="false">${label}</button>`).join('')}</div>
<p class="got" id="got" role="status"></p>
<button type="button" id="reset" hidden>전체 보기</button>
${shelves.map((s, n) => `<section class="shelf" id="${s.id}"><div class="sign"><h2><a href="shelf/${s.id}/">${esc(s.name)}</a></h2>${jaSource(s.ja)}</div>
<ul class="row">${s.items.map((p, i) => card(p, '', n > 0 || i > 2)).join('\n')}</ul></section>`).join('\n')}
${change}
</main>`,
  }));
}

// 칸별 쪽
for (const s of shelves) {
  await write(`shelf/${s.id}/`, page({
    path: `shelf/${s.id}/`, title: `일본 ${s.name}, AI가 답한 ${s.items.length}개`,
    description: `${s.items.slice(0, 4).map((p) => `${jaName(p)}(${p.read})`).join(', ')} 등 AI 두 곳 이상이 답한 일본 ${s.name}의 포장 글자, 한글 읽기, 풀이.`,
    body: `${crumb('../../')}<header class="top"><h1>${esc(s.name)}</h1>${jaSource(s.ja)}</header>
${aisles('../../', s.id)}
<main>
<section class="shelf open">
<ul class="row">${s.items.map((p, i) => card(p, '../../', i > 2)).join('\n')}</ul></section>
<section class="text"><h2>무엇을 물었나</h2>
${s.ja.filter((q) => run.questions[q]).map((q) => `<p class="q"><a href="../../q/${q}/">${ja(run.questions[q].text)}</a> ${esc(table.questions[q])}</p><p class="small">${full(run.week)} 주, 답한 AI ${run.questions[q].answers.length}곳</p>`).join('\n')}</section>
</main>`,
  }));
}

// 질문별 쪽
for (const q of Object.keys(run.questions)) {
  const at = shelves.filter((s) => s.ja.includes(q));
  if (!at.length) continue;
  const items = at.flatMap((s) => s.items);
  const { text, answers } = run.questions[q];
  await write(`q/${q}/`, page({
    path: `q/${q}/`, title: `${text} AI ${answers.length}곳의 답`,
    description: `“${table.questions[q]}”를 일본어로 물었을 때 AI ${answers.length}곳이 저마다 꼽은 일본 상품. ${full(run.week)} 기준.`,
    body: `${crumb('../../', at[0])}<header class="top"><h1 lang="ja">${esc(text)}</h1><p>${esc(table.questions[q])}</p></header>
<main><section class="text"><p>${full(run.week)} 주에 AI ${answers.length}곳이 답했어요. 출처: ${out(qUrl(q), 'GenRank.com')}</p>
<div class="cols">${answers.map((a) => {
      const hit = items.filter((p) => a.names.some((n) => matches(p, n)));
      return `<div><h2>${esc(modelName(a.model))}</h2>${hit.length ? `<ul class="names">${hit.map((p) => `<li><a href="../../p/${p.id}/">${ja(jaName(p))}</a><span>${esc(p.read)}</span></li>`).join('')}</ul>` : '<p>진열한 상품은 답하지 않았어요.</p>'}</div>`;
    }).join('\n')}</div></section></main>`,
  }));
}

// 상품별 쪽
for (const s of shelves) {
  const all = table.products.filter((p) => p.shelf === s.id && (p.quote || shown.includes(p.id)));
  for (const p of all) {
    const t = now[p.id];
    const q = p.quote?.q ?? s.ja[0];
    await write(`p/${p.id}/`, page({
      path: `p/${p.id}/`, title: `${jaName(p)} (${p.read})`,
      description: `${jaName(p)}, ${p.read}. ${p.ko}. ${p.maker}. 일본어로 물었을 때 AI ${t.of}곳 중 ${t.n}곳이 답했어요.`,
      body: `${crumb('../../', s)}<main class="one">
<div class="stand">${pack(p, '../../')}
<div class="tag"><h1 lang="ja">${name(p)}</h1><b class="read">${esc(p.read)}</b><span class="ko">${esc(p.ko)}</span><span class="maker">${esc(p.maker)}</span>${count(p.id)}</div>
<div class="acts">${pick(p)}<button type="button" class="ask">직원에게 보여 주기</button></div>
${p.mark ? `<p class="note">포장에서 큰 글자는 로마자예요. <b>${esc(p.mark.join(' ').replace('- ', '-'))}</b> 글자를 찾으세요. 직원에게는 가타카나 이름을 보여 주면 돼요.</p>` : ''}
${p.note ? `<p class="note">${mixed(p.note)}</p>` : ''}
${t.n < MIN ? `<p class="note">이번에는 ${t.n ? '한 곳만 답해서' : '한 곳도 답하지 않아서'} 진열대에서 뺐어요.</p>` : ''}
${p.img ? `<p class="small">${p.imgNote ? `${esc(p.imgNote)} ` : ''}사진: ${out(p.imgFrom, `${esc(p.maker)} 공식 페이지`)}</p>` : ''}</div>
<section class="text">
${p.quote ? `<h2>한줄평</h2>
<div class="said"><p class="tr">${mixed(p.quote.ko)}</p>
<blockquote lang="ja">“${esc(p.quote.ja)}”</blockquote>
<p class="small">${esc(modelName(p.quote.model))}의 답에서. 출처: ${out(qUrl(q), `GenRank.com, ${week(p.quote.week)}`)}</p></div>` : `<p class="small">출처: ${out(qUrl(q), `GenRank.com, ${week(run.week)}`)}</p>`}
<p class="small">상품 이름은 ${out(p.official, `${esc(p.maker)} 공식 페이지`)}에서 확인했어요(${full(table.officialChecked)}).</p>
</section></main>`,
    }));
  }
}

// 답을 세어 찾은 것
{
  const items = shelves.flatMap((s) => s.items);
  const store = items.filter(isStore);
  const src = (q) => out(qUrl(q), `GenRank.com, ${week(run.week)}`);
  const names = (list) => `<ul class="names">${list.map((p) => `<li><a href="../p/${p.id}/">${ja(jaName(p))}</a><span>${esc(p.read)}</span></li>`).join('')}</ul>`;
  const from = (list) => `<p class="small">출처: ${[...new Set(list.map((p) => table.shelves.find((s) => s.id === p.shelf).ja.find((q) => run.questions[q])))].map((q) => `${esc(table.questions[q])} ${src(q)}`).join('<br>')}</p>`;
  await write('found/', page({
    path: 'found/', title: '포장을 알려 준 답은 몇 개였나',
    description: `${packLine} ${full(run.week)} 주에 일본어로 물은 답을 세었어요.`,
    body: `${crumb('../')}<header class="top"><h1>포장을 알려 준 답은 몇 개였나</h1></header>
<main><section class="text">
<p>${packLine} 이름만 알아서는 진열대에서 찾기 어려워서 여기에는 포장 사진을 붙였어요.</p>
${found.pack.map((a) => `<div class="said">${a.pack.map((s) => `${table.packKo[s] ? `<p class="tr">${esc(table.packKo[s])}</p>` : ''}<blockquote lang="ja">“${esc(s)}”</blockquote>`).join('')}
<p class="small">${esc(modelName(a.model))}의 답에서. 출처: ${src(a.q)}</p></div>`).join('\n')}
<h3>질문마다 센 숫자</h3>
<ul class="tally">${Object.entries(run.questions).map(([q, { answers }]) => `<li><a href="../q/${q}/">${esc(table.questions[q])}</a><span>답 ${answers.length}개, 포장 얘기 ${answers.filter((a) => a.pack).length}개</span><span>출처: ${src(q)}</span></li>`).join('')}</ul>
<p class="small">답에 포장, 디자인, 라벨이라는 일본어가 나오면 포장 얘기로 셌어요. 낱개 포장과 라벨 없는 병은 뺐어요. 그 문장에 색 이름이 있으면 색을 알려 준 답이에요.</p>
${found.all.length ? `<h2>AI가 모두 답한 상품은 ${items.length}개 중 ${found.all.length}개</h2>
${names(found.all.map((id) => byId[id]))}
${from(found.all.map((id) => byId[id]))}` : ''}
${prev ? `<h2>${items.length}개 중 ${items.length - fresh.length}개는 지난번 답에도 있었어요</h2>
<p>${week(prevRun.week)} 답과 ${week(run.week)} 답을 맞춰 봤어요.${fresh.length ? ` 이번에 처음 나온 상품은 ${fresh.length}개예요.` : ''}</p>
${fresh.length ? names(fresh.map((id) => byId[id])) + from(fresh.map((id) => byId[id])) : ''}` : ''}
${store.length ? `<h2>편의점 자체 상품은 ${items.length}개 중 ${store.length}개</h2>
<p>옆에 적힌 편의점에서 파는 상품이에요.</p>
<ul class="names">${store.map((p) => `<li><a href="../p/${p.id}/">${ja(jaName(p))}</a><span>${esc(p.maker)}</span></li>`).join('')}</ul>
${from(store)}` : ''}
</section></main>`,
  }));
}

await writeFile(new URL('sitemap.xml', OUT), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((p) => `<url><loc>${esc(new URL(p, SITE).href)}</loc></url>`).join('\n')}\n</urlset>\n`);
await writeFile(new URL('robots.txt', OUT), `User-agent: *\nAllow: /\n\nSitemap: ${new URL('sitemap.xml', SITE).href}\n`);
console.log(`쪽 ${pages.length}개. 상품 ${shown.length}개, 새로 ${fresh.length}, 빠짐 ${gone.length}`);
console.log(`${packLine} 모두 답함 ${found.all.length}`);
console.log(`질문 ${Object.keys(run.questions).length}개 답 ${Object.values(run.questions).reduce((n, q) => n + q.answers.length, 0)}개`);
