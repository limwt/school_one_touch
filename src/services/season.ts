/**
 * 시즌 = 한국 시간 기준 한 주(월요일 00:00 ~ 일요일 24:00). ISO 주차 "2026-W49" 형식.
 * 매주 랭킹이 새로 시작돼서 작은 학교도 해볼 만하고, 매주 다시 들어올 이유가 생긴다.
 */
const KST = 9 * 60 * 60 * 1000;

/** UTC 메서드로 읽으면 한국 시간 값이 나오는 Date */
function kstDate(now: number): Date {
  return new Date(now + KST);
}

export function currentSeason(now = Date.now()): string {
  const d = kstDate(now);
  const day = d.getUTCDay() || 7; // 월=1 ... 일=7
  const thursday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 4 - day));
  const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((thursday.getTime() - yearStart) / 86400000 + 1) / 7);
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** 이번 시즌 종료까지 남은 시간, 예: "2일 5시간" */
export function seasonRemaining(now = Date.now()): string {
  const d = kstDate(now);
  const day = d.getUTCDay() || 7;
  const nextMonday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + (8 - day));
  const ms = nextMonday - d.getTime();
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  return days > 0 ? `${days}일 ${hours}시간` : `${hours}시간 ${Math.floor((ms % 3600000) / 60000)}분`;
}
