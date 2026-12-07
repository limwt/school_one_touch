export interface School {
  code: string;
  name: string;
  region: string;
}

let cache: School[] | null = null;
let byCode: Map<string, School> | null = null;

/** public/schools.json ( [code, name, region][] ) 을 한 번만 읽어 둔다. */
export async function loadSchools(): Promise<School[]> {
  if (cache) return cache;
  const res = await fetch('./schools.json');
  const rows: [string, string, string][] = await res.json();
  cache = rows.map(([code, name, region]) => ({ code, name, region }));
  byCode = new Map(cache.map((s) => [s.code, s]));
  return cache;
}

export function schoolByCode(code: string): School | undefined {
  return byCode?.get(code);
}

/** "서울고등학교" → "서울고", "가락초등학교" → "가락초" 처럼 학생들이 실제로 부르는 줄임말 */
export function shortName(name: string): string {
  return name.replace(/고등학교$/, '고').replace(/중학교$/, '중').replace(/초등학교$/, '초');
}

const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();

export function searchSchools(list: School[], query: string, max = 30): School[] {
  const q = norm(query);
  if (!q) return [];
  const starts: School[] = [];
  const contains: School[] = [];
  for (const s of list) {
    const full = norm(s.name);
    const short = norm(shortName(s.name));
    if (full.startsWith(q) || short.startsWith(q)) starts.push(s);
    else if (full.includes(q) || norm(s.region + s.name).includes(q)) contains.push(s);
    if (starts.length >= max) break;
  }
  return [...starts, ...contains].slice(0, max);
}
