// 나이스 교육정보 개방포털에서 전국 초·중·고등학교 목록을 받아 public/schools.json 으로 저장한다.
// 사용법:  .env 에 NEIS_KEY=발급받은키 를 적고  npm run schools
//         (또는 환경변수 NEIS_KEY 로 넘겨도 된다)
// 키 없이 실행하면 API가 샘플 몇 건만 돌려주므로 개발용 목록만 만들어진다.
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const envFile = fileURLToPath(new URL('../.env', import.meta.url));
if (!process.env.NEIS_KEY && existsSync(envFile)) process.loadEnvFile(envFile);

const KEY = process.env.NEIS_KEY ?? '';
const KINDS = ['초등학교', '중학교', '고등학교'];
const PAGE = 1000;

const SIDO_SHORT = {
  서울특별시: '서울', 부산광역시: '부산', 대구광역시: '대구', 인천광역시: '인천',
  광주광역시: '광주', 대전광역시: '대전', 울산광역시: '울산', 세종특별자치시: '세종',
  경기도: '경기', 강원특별자치도: '강원', 강원도: '강원', 충청북도: '충북', 충청남도: '충남',
  전북특별자치도: '전북', 전라북도: '전북', 전라남도: '전남', 경상북도: '경북',
  경상남도: '경남', 제주특별자치도: '제주',
};

async function fetchPage(kind, page) {
  const url = new URL('https://open.neis.go.kr/hub/schoolInfo');
  if (KEY) url.searchParams.set('KEY', KEY);
  url.searchParams.set('Type', 'json');
  url.searchParams.set('pIndex', String(page));
  url.searchParams.set('pSize', String(PAGE));
  url.searchParams.set('SCHUL_KND_SC_NM', kind);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  if (!json.schoolInfo) return { total: 0, rows: [] };
  const total = json.schoolInfo[0].head[0].list_total_count;
  return { total, rows: json.schoolInfo[1].row };
}

function shortSido(name = '') {
  // 통합 행정구역 표기 "전남광주통합특별시(전남)" → 괄호 안의 옛 시도명 "전남"
  const inParen = name.match(/\(([^)]+)\)$/);
  if (inParen) return SIDO_SHORT[inParen[1]] ?? inParen[1];
  return SIDO_SHORT[name] ?? name;
}

function region(row) {
  const sido = shortSido(row.LCTN_SC_NM);
  // 도로명주소 "경기도 성남시 분당구 ..." → "성남시 분당구" (구가 있는 시는 구까지)
  const parts = (row.ORG_RDNMA ?? '').split(' ');
  const sigungu = parts[1] ?? '';
  const gu = sigungu.endsWith('시') && parts[2]?.endsWith('구') ? parts[2] : '';
  return [sido, sigungu, gu].filter(Boolean).join(' ');
}

const schools = new Map();
for (const kind of KINDS) {
  let page = 1;
  for (;;) {
    const { total, rows } = await fetchPage(kind, page);
    // 코드가 비어 있는 시험용 데이터 등은 뺀다 (firestore.rules 의 코드 형식과 같게)
    for (const r of rows.filter((r) => /^[A-Z0-9]{7,10}$/.test(r.SD_SCHUL_CODE?.trim() ?? ''))) schools.set(r.SD_SCHUL_CODE, [r.SD_SCHUL_CODE, r.SCHUL_NM, region(r)]);
    console.log(`${kind} ${page}페이지: ${rows.length}건 (전체 ${total})`);
    if (!KEY || rows.length < PAGE || page * PAGE >= total) break;
    page++;
  }
}

const list = [...schools.values()].sort((a, b) => a[1].localeCompare(b[1], 'ko'));
await writeFile(new URL('../public/schools.json', import.meta.url), JSON.stringify(list));
console.log(`public/schools.json 저장: ${list.length}개 학교${KEY ? '' : ' (키 없음: 샘플 목록)'}`);
