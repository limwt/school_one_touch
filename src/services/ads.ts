/**
 * 보상형 광고. 지금은 웹 테스트용 가짜 광고(3초 카운트다운)이고,
 * 안드로이드 빌드 단계에서 AdMob(@capacitor-community/admob)으로 바꾼다.
 * 끝까지 봐서 보상을 줘야 하면 true 를 돌려준다.
 */
export function showRewardedAd(): Promise<boolean> {
  return new Promise((resolve) => {
    const el = document.getElementById('ad-overlay')!;
    const count = document.getElementById('ad-count')!;
    const close = document.getElementById('ad-close') as HTMLButtonElement;
    let left = 3;
    count.textContent = String(left);
    close.disabled = true;
    close.textContent = '광고 시청 중…';
    el.classList.add('show');
    const timer = setInterval(() => {
      left--;
      count.textContent = String(Math.max(left, 0));
      if (left <= 0) {
        clearInterval(timer);
        close.disabled = false;
        close.textContent = '보상 받기';
      }
    }, 1000);
    close.onclick = () => {
      el.classList.remove('show');
      resolve(true);
    };
  });
}
