// products.json과 data/로 site/를 만든다. 내용은 모두 HTML에 글로 들어가고, 스크립트는 담기와 보여 주기만 한다.
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { MIN, compare, inKorean, koTop, matches, norm, tally, unknown } from './lib.mjs';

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
const ko = (await editions('ko')).at(-1);

const now = tally(run, table);
const prev = prevRun && tally(prevRun, table);
const { shown, fresh, gone } = compare(now, prev);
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
const qUrl = (slug) => `https://www.genrank.com/ko-kr/q/${encodeURIComponent(slug)}#model-answers`;
const out = (url, html) => `<a href="${esc(url)}" rel="noopener">${html}</a>`;
const host = (url) => new URL(url).hostname.replace(/^www\./, '');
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
const card = (p, root, lazy = true) => `<li class="item">
<a href="${root}p/${p.id}/">${pack(p, root, lazy)}<span class="tag">${fresh.includes(p.id) ? '<em>이번 판에 새로</em>' : ''}<strong lang="ja">${name(p)}</strong><b class="read">${esc(p.read)}</b><span class="ko">${esc(p.ko)}</span>${count(p.id)}</span></a>
${pick(p)}</li>`;

const koNames = (s, max = 3) => koTop(ko.questions[s.ko], table, max);
const hasKo = (s) => Boolean(s.ko && ko.questions[s.ko]?.answers.length);
const asked = (q) => `${ja(run.questions[q]?.text ?? '')} ${esc(table.questions[q])}`;
// 묻는 말에 따라 갈린 답을 나란히. 답 보기 링크는 저마다 자기 칸에 둔다.
const source = (slugs, when) => slugs.length > 1
  ? `<dd class="src"><span>GenRank.com, ${when}</span><div>${slugs.map((q, i) => out(qUrl(q), `<u>답 ${i + 1}</u>`)).join(' ')}</div></dd>`
  : slugs.length ? `<dd class="src">${out(qUrl(slugs[0]), `<span>GenRank.com</span> <u>${when} 답 보기</u>`)}</dd>` : '';
const koSource = (s) => source([s.ko], `${day(ko.week)} 주`);
const jaSource = (qs) => source(qs.filter((q) => run.questions[q]), `${day(run.week)} 판`);
const versus = (s) => `<dl class="versus"><div>${hasKo(s)
  ? `<dt>한국어로 물으면</dt>${koNames(s).map((x) => `<dd>${esc(x.name)}</dd>`).join('')}${koSource(s)}`
  : `<dt>일본어로 물은 말</dt><dd class="q">${asked(s.ja[0])}</dd>`}</div><div><dt>일본어로 물으면</dt>${s.items.slice(0, 3).map((p) => `<dd>${ja(shortName(p))}</dd>`).join('')}${jaSource(s.ja)}</div></dl>`;
// 한국 상품이 일본어 답에 나온 경우. 겹치는 것도 숨기지 않는다.
function koreanInJapanese(s) {
  const answers = s.ja.flatMap((q) => run.questions[q]?.answers ?? []);
  return Object.entries(table.koInJa)
    .map(([name, words]) => ({ name, n: new Set(answers.filter((a) => a.names.some((x) => words.some((w) => norm(x).includes(norm(w))))).map((a) => a.model)).size }))
    .filter((x) => x.n && hasKo(s) && koNames(s, 99).some((k) => norm(k.name).includes(norm(x.name)) || norm(x.name).includes(norm(k.name))));
}

function page({ path, title: own, description, body }) {
  const title = path ? `${own} | ${NAME}` : `${NAME} | ${own}`;
  const url = new URL(path, SITE).href;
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
${body}
<footer><div>
<p>일본어로 물었을 때 AI가 답한 상품이에요. 가격표의 숫자는 그 상품을 답한 AI 수예요. 많이 팔리는 차례나 그 가게에 있는지는 알 수 없어요. 알레르기와 성분은 포장 뒷면을 꼭 확인하세요.</p>
<p>일본어 답은 ${full(run.week)} 판, 한국어 답은 ${full(ko.week)} 주. 일본어 답은 한 달에 한 번, 한국어 답은 매주 새로 나와요. 한글 읽기와 풀이, 옮김은 여기서 붙였어요.</p>
<p>포장 사진은 제조사 공식 페이지에서 가져왔고, 포장은 바뀔 수 있어요.${shelves.some((s) => s.items.some((p) => !p.img)) ? ' 사진이 없는 상품은 글자로 꾸몄어요.' : ''}</p>
<p>출처: <a href="https://www.genrank.com/ko-kr">GenRank.com</a></p>
</div></footer>
<div id="bar" hidden><button type="button" id="open">담은 것 <b id="count">0</b>개 · 직원에게 보여 주기</button></div>
<div id="sheet" role="dialog" aria-modal="true" aria-label="담은 것" tabindex="-1" data-root="${path && '../../'}" hidden></div>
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
const aisles = (root, on) => `<nav class="aisles" aria-label="진열 칸"><div>${shelves.map((s) => `<a href="${root === '' ? `#${s.id}` : `${root}shelf/${s.id}/`}"${s.id === on ? ' aria-current="page"' : ''}>${esc(s.name)}</a>`).join('')}</div></nav>`;

// 첫 화면 머리의 손글씨 가격표 두 장
function pop({ s, mine, theirs }) {
  const lines = mine.lines ?? [mine.ja];
  return `<div class="pop"><p class="ask-it">맛있는 ${esc(s.name)}, AI한테 물어봤어요.</p>
<p class="mine"><span>한국어로 물으면</span> <b style="--n:${Math.max(3, width(theirs.name)).toFixed(1)}">${esc(theirs.name)}</b></p>
<p class="theirs"><span>일본어로 물으면</span> ${mine.img ? `<img src="${mine.img.src}" width="${mine.img.w}" height="${mine.img.h}" alt="" onerror="this.parentNode.removeChild(this)">` : ''}<b lang="ja" style="--n:${Math.max(3, ...lines.map(width)).toFixed(1)};--l:${Math.max(2, lines.length)}">${lines.map((l) => `<span>${esc(l)}</span>`).join('')}</b></p></div>`;
}

// 첫 화면
{
  // 양쪽에 겹치지 않는 이름을 하나씩 뽑는다
  const lead = shelves.filter(hasKo).map((s) => ({
    s,
    mine: s.items.find((p) => !inKorean(p, ko.questions[s.ko])),
    theirs: koNames(s, 9).find((k) => !s.items.some((p) => p.koWords?.some((w) => norm(k.name).includes(norm(w))))),
  })).find((x) => x.mine && x.theirs);
  const lost = gone.map((id) => byId[id]);
  const odd = unknown(run, table);
  const change = prev
    ? `<section class="change"><h2>지난 판과 달라진 것</h2>
<p>${day(prevRun.week)} 판은 AI ${Object.keys(prevRun.models).length}곳, ${day(run.week)} 판은 ${Object.keys(run.models).length}곳에 물은 답이에요.</p>
${fresh.length ? `<h3>새로 들어왔어요</h3><ul>${fresh.map((id) => `<li><a href="p/${id}/">${ja(jaName(byId[id]))}</a> ${esc(byId[id].read)}</li>`).join('')}</ul>` : ''}
${lost.length ? `<h3>빠졌어요</h3><p>지난 판에서 두 곳 이상이 답했는데 이번에는 한 곳도 답하지 않았어요. 이름을 확인해 둔 것만 적어요.</p><ul>${lost.map((p) => `<li>${ja(jaName(p))} ${esc(p.read)}. ${esc(p.ko)}</li>`).join('')}</ul>` : ''}
${odd.length ? `<h3>아직 읽기를 못 붙인 이름</h3><ul>${odd.map((n) => `<li>${ja(n)}</li>`).join('')}</ul>` : ''}</section>`
    : '';
  await write('', page({
    path: '', title: `일본어로 물었을 때 AI가 답한 과자와 음료 ${shown.length}개`,
    description: `일본어로 물었을 때 AI가 답한 과자, 빵, 아이스크림, 라면, 음료 ${shown.length}개를 포장지에 적힌 일본어 글자로 보고 찾으세요. 한글 읽기와 풀이가 붙어 있어요.`,
    body: `<header class="hero"><div><h1>${NAME.replace('뭐 사지', '<span>뭐 사지</span>')}</h1>
${lead ? pop(lead) : ''}
<p class="hint">아래 ${shown.length}개는 일본어로 물었을 때 AI가 답한 거예요. 진열대에서 같은 글자를 찾아보세요.</p></div></header>
${aisles('')}
<main>
${shelves.map((s, n) => `<section class="shelf" id="${s.id}"><div class="sign"><h2><a href="shelf/${s.id}/">${esc(s.name)}</a></h2>${versus(s)}</div>
<ul class="row">${s.items.map((p, i) => card(p, '', n > 0 || i > 2)).join('\n')}</ul></section>`).join('\n')}
${change}
</main>`,
  }));
}

// 칸별 쪽
for (const s of shelves) {
  const also = koreanInJapanese(s);
  const both = hasKo(s) ? s.items.filter((p) => inKorean(p, ko.questions[s.ko])) : [];
  await write(`shelf/${s.id}/`, page({
    path: `shelf/${s.id}/`, title: `일본 ${s.name}, AI가 답한 ${s.items.length}개`,
    description: `${s.items.slice(0, 4).map((p) => `${jaName(p)}(${p.read})`).join(', ')} 등 AI 두 곳 이상이 답한 일본 ${s.name}의 포장 글자, 한글 읽기, 풀이.`,
    body: `${crumb('../../')}<header class="top"><h1>${esc(s.name)}</h1></header>
${aisles('../../', s.id)}
<main>
<section class="shelf open"><div class="sign">${versus(s)}</div>
<ul class="row">${s.items.map((p, i) => card(p, '../../', i > 2)).join('\n')}</ul></section>
<section class="text"><h2>무엇을 물었나</h2>
${hasKo(s) ? `<h3>한국어</h3><p class="q">${esc(ko.questions[s.ko].text)}</p><p class="small">${full(ko.week)} 주, 답한 AI ${ko.questions[s.ko].answers.length}곳</p>
<p>여러 AI가 꼽은 것: ${koNames(s, 8).map((x) => `${esc(x.name)} ${x.n}곳`).join(', ')}</p>` : '<p>같은 뜻으로 물은 한국어 질문은 없어요.</p>'}
<h3>일본어</h3>${s.ja.filter((q) => run.questions[q]).map((q) => `<p class="q"><a href="../../q/${q}/">${ja(run.questions[q].text)}</a> ${esc(table.questions[q])}</p><p class="small">${full(run.week)} 판, 답한 AI ${run.questions[q].answers.length}곳</p>`).join('\n')}
${both.length ? `<p>양쪽에 다 나온 것: ${both.map((p) => `${ja(p.ja)}(한국어 답 ${inKorean(p, ko.questions[s.ko])}곳, 일본어 답 ${now[p.id].n}곳)`).join(', ')}</p>` : ''}
${also.length ? `<p>한국에서 익숙한 ${also.map((x) => `${esc(x.name)}(${x.n}곳)`).join(', ')}도 일본어 답에 있었어요. 한국에서 살 수 있어 진열하지 않았어요.</p>` : ''}</section>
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
    description: `“${table.questions[q]}”를 일본어로 물었을 때 AI ${answers.length}곳이 저마다 꼽은 일본 상품. ${full(run.week)} 판.`,
    body: `${crumb('../../', at[0])}<header class="top"><h1 lang="ja">${esc(text)}</h1><p>${esc(table.questions[q])}</p></header>
<main><section class="text"><p>${full(run.week)} 판에서 AI ${answers.length}곳이 답했어요. ${out(qUrl(q), 'GenRank.com에서 답 전체 보기')}</p>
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
    const k = hasKo(s) ? inKorean(p, ko.questions[s.ko]) : 0;
    const cite = p.quote?.cite;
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
${t.n < MIN ? `<p class="note">이번 판에서는 ${t.n ? '한 곳만 답해서' : '한 곳도 답하지 않아서'} 진열대에서 뺐어요.</p>` : ''}
${p.img ? `<p class="small">${p.imgNote ? `${esc(p.imgNote)} ` : ''}사진: ${out(p.imgFrom, `${esc(p.maker)} 공식 페이지`)}</p>` : ''}</div>
<section class="text">
${p.quote ? `<h2>AI가 한 말</h2>
<div class="said"><blockquote lang="ja">“${esc(p.quote.ja)}”</blockquote>
<p class="tr">${mixed(p.quote.ko)}</p>
<p class="small">${esc(modelName(p.quote.model))}, ${full(p.quote.week)} 판. ${cite ? `이 답에 달린 링크: ${out(cite, esc(host(cite)))}` : '이 답에 달린 링크에서는 이 상품 이름을 찾지 못했어요.'}</p></div>` : ''}
<h2>무엇을 물었나</h2>
<dl class="versus"><div><dt>한국어로 물으면</dt>${hasKo(s) ? `<dd class="q">“${esc(ko.questions[s.ko].text)}”</dd>${koNames(s).map((x) => `<dd>${esc(x.name)} ${x.n}곳</dd>`).join('')}
<dd class="q">${k ? `이 상품도 AI ${ko.questions[s.ko].answers.length}곳 중 ${k}곳의 답에 있었어요.` : '이 상품은 없었어요.'}</dd>${koSource(s)}` : '<dd class="q">같은 뜻으로 물은 한국어 질문이 없어 견주지 못했어요.</dd>'}</div>
<div><dt>일본어로 물으면</dt><dd class="q"><a href="../../q/${q}/">${ja(run.questions[q]?.text ?? '')}</a> ${esc(table.questions[q])}</dd><dd>${ja(shortName(p))} ${t.n}곳</dd>${jaSource([q])}</div></dl>
${t.n ? `<h2>AI마다 적은 이름</h2>
<ul class="names">${Object.entries(t.by).map(([m, names]) => `<li><span>${esc(modelName(m))}</span><span>${names.map(ja).join('<br>')}</span></li>`).join('')}</ul>` : ''}
<p class="small">상품 이름은 ${out(p.official, `${esc(p.maker)} 공식 페이지`)}에서 확인했어요(${full(table.officialChecked)}).</p>
</section></main>`,
    }));
  }
}

await writeFile(new URL('sitemap.xml', OUT), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((p) => `<url><loc>${esc(new URL(p, SITE).href)}</loc></url>`).join('\n')}\n</urlset>\n`);
await writeFile(new URL('robots.txt', OUT), `User-agent: *\nAllow: /\n\nSitemap: ${new URL('sitemap.xml', SITE).href}\n`);
const paired = shelves.filter(hasKo);
console.log(`쪽 ${pages.length}개. 상품 ${shown.length}개, 새로 ${fresh.length}, 빠짐 ${gone.length}, 한국어 답과 겹침 ${paired.flatMap((s) => s.items.filter((p) => inKorean(p, ko.questions[s.ko]))).length}`);
console.log(`일본어 질문 ${Object.keys(run.questions).length}개 답 ${Object.values(run.questions).reduce((n, q) => n + q.answers.length, 0)}개, 한국어 질문 ${paired.length}개 답 ${paired.reduce((n, s) => n + ko.questions[s.ko].answers.length, 0)}개`);
