// GenRank API 읽기. 받은 응답은 cache/에 저장하고 다시 부르지 않는다(문서: "Keep what you read").
// 직접 실행하면(npm run fetch) 새로 끝난 판을 받아 data/에 저장한다.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { digest, unknown } from './lib.mjs';

const BASE = 'https://www.genrank.com/api/v2';
const ROOT = new URL('..', import.meta.url);
const CACHE = new URL('cache/', ROOT);

const env = await readFile(new URL('.env', ROOT), 'utf8').catch(() => '');
const KEY = process.env.GENRANK_API_KEY ?? env.match(/^GENRANK_API_KEY=(.+)$/m)?.[1].trim();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let last = 0;
export let calls = 0;

export async function get(path, { fresh = false, retry = true } = {}) {
  const file = new URL(path.replace(/[^\w.-]+/g, '_') + '.json', CACHE);
  if (!fresh) {
    const hit = await readFile(file, 'utf8').catch(() => null);
    if (hit) return JSON.parse(hit);
  }
  if (!KEY) throw new Error('GENRANK_API_KEY가 없습니다 (.env 또는 환경 변수)');
  // 참가 한도는 분당 30건. 조사 작업 셋이 함께 써도 넘지 않게 7초 간격(일요일 한도 분당 10건은 혼자 쓸 때만 맞음).
  await sleep(Math.max(0, last + 7000 - Date.now()));
  last = Date.now();
  calls++;
  const res = await fetch(BASE + path, { headers: { Authorization: `Bearer ${KEY}` } });
  const text = await res.text();
  if (!res.ok) {
    const wait = Number(res.headers.get('retry-after'));
    if (retry && wait > 0 && wait <= 120 && [429, 503].includes(res.status)) {
      await sleep(wait * 1000);
      return get(path, { fresh, retry: false });
    }
    throw Object.assign(new Error(`${res.status} ${path}: ${text.slice(0, 300)}`), { status: res.status });
  }
  await mkdir(CACHE, { recursive: true });
  await writeFile(file, text);
  return JSON.parse(text);
}

// 질문들의 한 판(ja) 또는 한 주(ko) 답을 모은다. 화면에 쓰는 이름만 남기고 답 원문은 남기지 않는다.
export async function collect(slugs, language, week, load = get) {
  const out = { week, models: {}, questions: {} };
  for (const slug of slugs) {
    let d;
    try {
      d = await load(`/questions/${slug}/results?language=${language}&week=${week}`);
    } catch (e) {
      if (e.status !== 404) throw e; // 그 판에 묻지 않은 질문만 건너뛴다
      console.log(`${week} ${slug}: 이 판에는 답이 없음`);
      continue;
    }
    // 질문이 교체되면 다른 질문의 답이 온다.
    if (d.question.slug !== slug) {
      console.log(`${week} ${slug}: ${d.question.slug} 질문의 답이 와서 건너뜀`);
      continue;
    }
    for (const m of d.models) out.models[m.model_id] = m.name;
    out.questions[slug] = digest(d);
  }
  if (!Object.values(out.questions).some((q) => q.answers.length)) throw new Error(`${week} ${language}: 받은 답이 없습니다`);
  return out;
}

// 몇 문항만 다시 묻는 작은 실행이 같은 목록에 섞여 있어 500문항이 넘는 것만 한 판으로 본다.
export const finished = (runs, after) =>
  [...new Set(runs
    .filter((r) => r.scope === 'national' && r.status === 'completed' && r.questions_total > 500 && r.week_start > after)
    .map((r) => r.week_start))].sort();

// 일본어 답은 한 달에 한 번, 한국어 답은 매주 새로 나온다. /runs에서 끝난 판만 골라 없는 것을 받는다.
async function main() {
  const table = JSON.parse(await readFile(new URL('products.json', ROOT), 'utf8'));
  for (const language of ['ja', 'ko']) {
    const dir = new URL(`data/${language}/`, ROOT);
    await mkdir(dir, { recursive: true });
    const have = (await readdir(dir)).map((f) => f.slice(0, 10)).sort();
    const { runs } = await get(`/runs?language=${language}`, { fresh: true });
    const weeks = finished(runs, have.at(-1) ?? '');
    const slugs = [...new Set(table.shelves.flatMap((s) => s[language] ?? []))];
    for (const week of language === 'ko' ? weeks.slice(-1) : weeks) {
      const out = await collect(slugs, language, week);
      await writeFile(new URL(`${week}.json`, dir), JSON.stringify(out, null, 1) + '\n');
      console.log(`${language} ${week}: 질문 ${Object.keys(out.questions).length}개`);
      if (language === 'ja') console.log(`표에 없는 이름: ${unknown(out, table).join(', ') || '없음'}`);
    }
  }
  console.log(`API 호출 ${calls}건`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
