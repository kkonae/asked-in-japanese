// 이름 묶기, 판 비교, 한국어 답 세기. 묶는 규칙은 products.json에 있고 여기서는 그대로 따른다.

export const norm = (s) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}ー]/gu, '');

// 원응답에서 화면에 쓰는 것만 남긴다. 답을 못 준 AI(empty, failed)는 분모에 넣지 않는다.
export function digest(d) {
  const answers = d.responses
    .filter((r) => r.status === 'ok')
    .map((r) => ({ model: r.model_id, names: r.entities.map((e) => e.name) }));
  return { text: d.question.text, answers };
}

export const matches = (p, name) => {
  const n = norm(name);
  return p.words.some((w) => n.includes(norm(w))) && !(p.not ?? []).some((w) => n.includes(norm(w)));
};

// 한 판에서 상품마다 어느 AI가 어떤 이름으로 적었는지. of는 그 칸의 질문에 답한 AI 수.
export function tally(run, { shelves, products }) {
  const out = {};
  for (const s of shelves) {
    const answers = s.ja.flatMap((q) => (run.questions[q]?.answers ?? []).map((a) => ({ ...a, q })));
    const of = new Set(answers.map((a) => a.model)).size;
    for (const p of products.filter((p) => p.shelf === s.id)) {
      const by = {};
      for (const a of answers)
        for (const name of a.names) if (matches(p, name)) (by[a.model] ??= new Set()).add(name);
      out[p.id] = { of, by: Object.fromEntries(Object.entries(by).map(([m, set]) => [m, [...set]])), n: Object.keys(by).length };
    }
  }
  return out;
}

// 두 곳 이상이 답한 상품만 진열한다. 이번 판에 묻지 않은 칸(of가 0)의 상품은 빠졌다고 하지 않는다. 새로 들어온 것은 지난 판에서 한 곳도 답하지 않은 상품,
// 빠진 것은 지난 판에서 두 곳 이상이 답했는데 이번 판에는 한 곳도 답하지 않은 상품이다.
export const MIN = 2;
export function compare(now, prev) {
  const ids = Object.keys(now);
  return {
    shown: ids.filter((id) => now[id].n >= MIN),
    fresh: prev ? ids.filter((id) => now[id].n >= MIN && !prev[id]?.n) : [],
    gone: prev ? ids.filter((id) => now[id].of > 0 && now[id].n === 0 && prev[id]?.n >= MIN) : [],
  };
}

// 표에도 제외 목록에도 없는데 두 곳 이상이 적은 이름. 새 판을 받은 뒤 사람이 products.json에 넣을 후보다.
export function unknown(run, { shelves, products, skip }) {
  const no = new Set(Object.values(skip).flat().map(norm));
  const seen = new Map();
  for (const q of new Set(shelves.flatMap((s) => s.ja)))
    for (const a of run.questions[q]?.answers ?? [])
      for (const name of a.names) {
        const n = norm(name);
        if (no.has(n) || products.some((p) => matches(p, name))) continue;
        const x = seen.get(n) ?? { name, models: new Set() };
        x.models.add(a.model);
        seen.set(n, x);
      }
  return [...seen.values()].filter((x) => x.models.size >= MIN).map((x) => x.name);
}

// 한국어 답에서 많이 나온 이름. 같은 상품의 다른 표기는 koSame으로 묶고 회사·가게 이름은 koSkip으로 뺀다.
export function koTop(question, { koSame, koSkip }, max = 3) {
  const no = koSkip.map(norm);
  const seen = new Map();
  for (const a of question.answers)
    for (const raw of new Set(a.names)) {
      const n = norm(raw);
      if (no.includes(n)) continue;
      const same = Object.entries(koSame).find(([, words]) => words.some((w) => n.includes(norm(w))));
      const name = same?.[0] ?? raw;
      const x = seen.get(norm(name)) ?? { name, models: new Set() };
      x.models.add(a.model);
      seen.set(norm(name), x);
    }
  const all = [...seen.values()].map((x) => ({ name: x.name, n: x.models.size })).sort((a, b) => b.n - a.n);
  return all.filter((x) => x.n >= MIN).slice(0, max);
}

// 한국어 답에 이 상품이 나왔는지. koWords가 없는 상품은 표기를 모르니 나오지 않은 것으로 센다.
export const inKorean = (p, question) =>
  !p.koWords ? 0 : question.answers.filter((a) => a.names.some((n) => p.koWords.some((w) => norm(n).includes(norm(w))))).length;
