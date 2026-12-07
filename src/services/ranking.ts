import type { School } from './schools';

export interface SchoolScore {
  code: string;
  total: number;
  plays: number;
}

export interface RankingService {
  readonly mode: 'online' | 'local';
  /** 학교 점수에 points 를 더한다. countPlay=false 는 광고 보너스처럼 판 수는 늘리지 않는 경우. */
  submit(school: School, points: number, countPlay: boolean): Promise<void>;
  top(limit: number): Promise<SchoolScore[]>;
  /** 이번 시즌 내 학교의 순위 (기록이 없으면 null) */
  rankOf(school: School): Promise<{ rank: number; total: number } | null>;
}

/** 한 번에 학교에 더할 수 있는 최대 점수. firestore.rules 의 값과 맞춰야 한다. */
export const MAX_POINTS_PER_SUBMIT = 200000;

let service: Promise<RankingService> | null = null;

export function getRanking(): Promise<RankingService> {
  if (!service) {
    service = import.meta.env.VITE_FIREBASE_API_KEY
      ? import('./firebaseRanking').then((m) => m.createFirebaseRanking())
      : import('./localRanking').then((m) => m.createLocalRanking());
  }
  return service;
}
