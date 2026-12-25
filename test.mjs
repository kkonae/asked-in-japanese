import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { compare, digest, facts, matches, norm, oldAfter, packTalk, saysColor, tally, unknown } from './src/lib.mjs';
import { collect, finished } from './src/genrank.mjs';

const json = async (p) => JSON.parse(await readFile(new URL(p, import.meta.url), 'utf8'));
const table = await json('products.json');
const jaFiles = (await readdir(new URL('data/ja/', import.meta.url))).sort();

const small = {
  shelves: [{ id: 's', ja: ['q1', 'q2'] }],
  products: [
    { id: 'tea', shelf: 's', words: ['生茶'], not: ['ほうじ'] },
    { id: 'hoji', shelf: 's', words: ['生茶ほうじ'] },
    { id: 'oi', shelf: 's', words: ['おいお茶'] },
  ],
  skip: { 가게: ['ローソン'] },
};
const run = (names) => ({ questions: { q1: { answers: Object.entries(names).map(([model, n]) => ({ model, names: n })) } } });

test('이름 묶기: 전각과 공백과 물결표가 달라도 같은 상품으로, not에 걸리면 다른 상품으로 센다', () => {
  assert.equal(norm('ＭＯＷ （バニラ）'), norm('mow バニラ'));
  const r = tally(run({ A: ['キリン 生茶', '生茶 ほうじ煎茶'], B: ['お〜いお茶 緑茶'], C: ['お～いお茶', 'お～いお茶 濃い茶'] }), small);
  assert.deepEqual([r.tea.n, r.hoji.n, r.oi.n, r.oi.of], [1, 1, 2, 3]);
  assert.deepEqual(r.oi.by.C, ['お～いお茶', 'お～いお茶 濃い茶']);
});

test('같은 AI가 두 질문에서 답해도 한 곳으로 센다', () => {
  const r = tally({ questions: { q1: { answers: [{ model: 'A', names: ['生茶'] }] }, q2: { answers: [{ model: 'A', names: ['生茶'] }, { model: 'B', names: [] }] } } }, small);
  assert.deepEqual([r.tea.n, r.tea.of], [1, 2]);
});

test('판 비교: 들어온 것과 빠진 것. 이번 판에 묻지 않은 칸은 빠졌다고 하지 않는다', () => {
  const v = (n, of = 6) => ({ n, of });
  assert.deepEqual(compare({ a: v(2), b: v(0), c: v(1), d: v(3) }, { a: v(0), b: v(2), c: v(4), d: v(1) }), { shown: ['a', 'd'], fresh: ['a'], gone: ['b'] });
  assert.deepEqual(compare({ b: v(0, 0) }, { b: v(5) }).gone, []);
  assert.deepEqual(compare({ a: v(2) }, null), { shown: ['a'], fresh: [], gone: [] });
});

test('표에 없는데 두 곳 이상이 적은 이름만 알린다', () => {
  assert.deepEqual(unknown(run({ A: ['新商品', 'ローソン', '生茶'], B: ['新 商品', 'ローソン', '一つだけ'] }), small), ['新商品']);
});

test('포장 얘기: 링크 줄, 낱개 포장, 라벨 없는 병은 세지 않고 표시와 각주는 뗀다', () => {
  assert.deepEqual(packTalk('- **赤いパッケージ**が目印です。[1] 甘い。\n個包装で便利。\nラベルレス 24本\n[0] [ラベル](https://a.b)'), ['赤いパッケージが目印です。']);
  assert.deepEqual([saysColor('赤いパッケージ'), saysColor('筒状のパッケージ')], [true, false]);
});

test('센 숫자: 답 수, 포장 얘기, 색, 모두 답한 상품. 자료가 오래됐는지는 7주로 본다', () => {
  const r = { questions: { q1: { answers: [{ model: 'A', names: [], pack: ['赤いラベル'] }, { model: 'B', names: [], pack: ['筒状のパッケージ'] }] }, q2: { answers: [{ model: 'A', names: [] }] } } };
  const f = facts(r, { a: { n: 2, of: 2 }, b: { n: 2, of: 3 } }, ['a', 'b']);
  assert.deepEqual([f.answers, f.pack.length, f.color, f.all], [3, 2, 1, ['a']]);
  assert.equal(oldAfter('2026-11-29'), '2027-01-17');
});

test('받기: 답을 못 준 AI는 빼고, 다른 질문의 답과 없는 판은 건너뛴다', async () => {
  const d = (slug) => ({ question: { slug, text: 't' }, models: [{ model_id: 'A', name: 'a' }], responses: [{ model_id: 'A', status: 'ok', response_text: '원문', entities: [{ name: '生茶', slug: 'x' }] }, { model_id: 'B', status: 'empty', entities: [] }] });
  assert.deepEqual(digest(d('q1')), { text: 't', answers: [{ model: 'A', names: ['生茶'] }] });
  const load = async (path) => {
    if (path.includes('/gone/')) throw Object.assign(new Error('404'), { status: 404 });
    if (path.includes('/broken/')) throw Object.assign(new Error('500'), { status: 500 });
    return d(path.includes('/moved/') ? 'other' : 'q1');
  };
  assert.deepEqual(Object.keys((await collect(['q1', 'moved', 'gone'], 'ja', '2027-01-01', load)).questions), ['q1']);
  await assert.rejects(collect(['moved'], 'ja', '2027-01-01', load), /받은 답이 없습니다/);
  await assert.rejects(collect(['q1', 'broken'], 'ja', '2027-01-01', load), /500/);
});

test('끝난 판만 고르고, 몇 문항만 다시 물은 실행은 뺀다', () => {
  const r = (week_start, o) => ({ week_start, scope: 'national', status: 'completed', questions_total: 1600, ...o });
  assert.deepEqual(finished([r('2027-01-01'), r('2027-01-01', { questions_total: 20 }), r('2027-01-08', { status: 'running' }), r('2027-01-15', { questions_total: 49 }), r('2026-11-29')], '2026-11-29'), ['2027-01-01']);
});

test('products.json: 빠진 칸이 없고, 이름 하나가 두 상품에 들어가지 않는다', async () => {
  const ids = table.products.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const p of table.products) {
    for (const k of ['ja', 'read', 'ko', 'maker', 'official']) assert.ok(p[k], `${p.id} ${k}`);
    assert.ok(table.shelves.some((s) => s.id === p.shelf), p.id);
    if (p.lines) assert.equal(p.lines.join('').replaceAll(' ', ''), p.ja.replaceAll(' ', ''), p.id);
    if (p.mark) assert.match(p.mark.join(''), /^[A-Za-zäé-]+$/, `${p.id} mark는 로마자만`);
    assert.doesNotMatch(p.read, /[぀-ヿ一-鿿]/, `${p.id} 한글 읽기에 일본어가 섞임`);
    if (p.quote) for (const k of ['ja', 'ko', 'model', 'week', 'q']) assert.ok(p.quote[k], `${p.id} quote.${k}`);
  }
  for (const f of jaFiles) {
    const run = await json(`data/ja/${f}`);
    for (const s of table.shelves)
      for (const q of s.ja)
        for (const a of run.questions[q]?.answers ?? [])
          for (const n of a.names) {
            const hit = table.products.filter((p) => p.shelf === s.id && matches(p, n)).map((p) => p.id);
            assert.ok(hit.length < 2, `${n}: ${hit}`);
          }
  }
});

// JPEG의 SOF 조각에 적힌 [너비, 높이]
function jpegSize(b) {
  for (let i = 2; i < b.length; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
}
test('포장 사진: 파일이 있고, 적힌 크기가 맞고, 받은 공식 페이지가 적혀 있다', async () => {
  for (const p of table.products.filter((p) => p.img)) {
    assert.deepEqual(jpegSize(await readFile(new URL(p.img.src, import.meta.url))), [p.img.w, p.img.h], p.id);
    assert.match(p.imgFrom ?? '', /^https:/, p.id);
  }
});

test('인용한 AI가 그 판에서 그 상품을 실제로 답했다', async () => {
  for (const p of table.products.filter((p) => p.quote && jaFiles.includes(`${p.quote.week}.json`))) {
    const { questions } = await json(`data/ja/${p.quote.week}.json`);
    const a = questions[p.quote.q].answers.find((a) => a.model === p.quote.model);
    assert.ok(a?.names.some((n) => matches(p, n)), p.id);
  }
});

// 답 원문은 저장소에 없어서 원응답(cache/)이 있는 곳에서만 돈다.
test('인용은 답 원문에 있는 그대로다', async (t) => {
  for (const p of table.products.filter((p) => p.quote)) {
    const tail = p.quote.week === '2026-11-29' ? '' : `_week_${p.quote.week}`;
    const d = await json(`cache/_questions_${p.quote.q}_results_language_ja${tail}.json`).catch(() => null);
    if (!d || d.week_start !== p.quote.week) return t.skip('cache/가 없음');
    const text = d.responses.find((r) => r.model_id === p.quote.model).response_text.replace(/\*\*/g, '').replace(/\s*\[\d+\]/g, '');
    assert.ok(text.includes(p.quote.ja), p.id);
  }
});
