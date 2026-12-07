import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import {
  collection, doc, getCountFromServer, getDoc, getDocs, getFirestore,
  increment, limit as qLimit, orderBy, query, serverTimestamp, setDoc, where,
} from 'firebase/firestore';
import { currentSeason } from './season';
import type { RankingService, SchoolScore } from './ranking';

/**
 * Firestore 구조:  seasons/{2026-W49}/schools/{학교코드} = { total, plays, updatedAt }
 * 학교 이름은 저장하지 않고 앱에 들어 있는 학교 목록에서 찾는다.
 * (누가 임의로 이상한 이름을 써 넣어도 화면에 나오지 않게)
 */
export function createFirebaseRanking(): RankingService {
  const env = import.meta.env;
  const app = initializeApp({
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  });
  const auth = getAuth(app);
  const db = getFirestore(app);
  let ready: Promise<unknown> | null = null;
  const signIn = () => (ready ??= signInAnonymously(auth).catch((e) => { ready = null; throw e; }));

  const col = () => collection(db, 'seasons', currentSeason(), 'schools');

  return {
    mode: 'online',
    async submit(school, points, countPlay) {
      await signIn();
      await setDoc(
        doc(col(), school.code),
        { total: increment(points), plays: increment(countPlay ? 1 : 0), updatedAt: serverTimestamp() },
        { merge: true },
      );
    },
    async top(limit) {
      const snap = await getDocs(query(col(), orderBy('total', 'desc'), qLimit(limit)));
      return snap.docs.map((d) => ({ code: d.id, ...(d.data() as Omit<SchoolScore, 'code'>) }));
    },
    async rankOf(school) {
      const mine = await getDoc(doc(col(), school.code));
      if (!mine.exists()) return null;
      const total = (mine.data() as SchoolScore).total;
      const higher = await getCountFromServer(query(col(), where('total', '>', total)));
      return { rank: higher.data().count + 1, total };
    },
  };
}
