import type { School } from './schools';

const KEY_SCHOOL = 'sot.school';
const KEY_BEST = 'sot.best';

export function getSavedSchool(): School | null {
  try {
    const raw = localStorage.getItem(KEY_SCHOOL);
    return raw ? (JSON.parse(raw) as School) : null;
  } catch {
    return null;
  }
}

export function saveSchool(s: School): void {
  localStorage.setItem(KEY_SCHOOL, JSON.stringify(s));
}

export function getBest(): number {
  return Number(localStorage.getItem(KEY_BEST) ?? 0) || 0;
}

/** 최고 기록을 갱신했으면 true */
export function submitBest(score: number): boolean {
  if (score <= getBest()) return false;
  localStorage.setItem(KEY_BEST, String(score));
  return true;
}
