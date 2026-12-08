// 아이폰 사파리 등은 index.html 을 오래 캐시해서, 창을 닫았다 열어도 예전 버전이 뜨곤 한다.
// 시작할 때와 앱으로 돌아올 때 서버의 version.json 을 캐시 없이 읽어서, 다르면 새 주소로 다시 연다.

declare const __BUILD_ID__: string;
export const BUILD_ID = __BUILD_ID__;

async function check() {
  if (import.meta.env.DEV) return;
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const { id } = (await res.json()) as { id: string };
    if (!id || id === BUILD_ID) return;
    const url = new URL(location.href);
    // 같은 버전으로 이미 한 번 다시 열었는데도 안 바뀌면 무한 새로고침하지 않는다
    if (url.searchParams.get('v') === id) return;
    url.searchParams.set('v', id);
    location.replace(url.toString());
  } catch {
    // 오프라인 등: 지금 버전으로 그냥 진행
  }
}

/** 게임 중에는 새로고침하지 않도록, 홈 화면일 때만 부르면 된다 */
export function watchForUpdates(isIdle: () => boolean) {
  void check();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && isIdle()) void check();
  });
  // 사파리가 뒤로가기 캐시(bfcache)에서 페이지를 그대로 꺼내올 때
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && isIdle()) void check();
  });
}
