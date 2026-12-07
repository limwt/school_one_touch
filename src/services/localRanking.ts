import { currentSeason } from './season';
import type { RankingService, SchoolScore } from './ranking';

/** Firebase 설정이 없을 때 쓰는 기기 내 랭킹 (개발·혼자 테스트용) */
export function createLocalRanking(): RankingService {
  const key = () => `sot.local.${currentSeason()}`;
  const load = (): Record<string, SchoolScore> => JSON.parse(localStorage.getItem(key()) ?? '{}');
  const sorted = () => Object.values(load()).sort((a, b) => b.total - a.total);

  return {
    mode: 'local',
    async submit(school, points, countPlay) {
      const all = load();
      const cur = all[school.code] ?? { code: school.code, total: 0, plays: 0 };
      cur.total += points;
      if (countPlay) cur.plays += 1;
      all[school.code] = cur;
      localStorage.setItem(key(), JSON.stringify(all));
    },
    async top(limit) {
      return sorted().slice(0, limit);
    },
    async rankOf(school) {
      const list = sorted();
      const i = list.findIndex((s) => s.code === school.code);
      return i < 0 ? null : { rank: i + 1, total: list[i].total };
    },
  };
}
