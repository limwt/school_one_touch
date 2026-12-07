/** 공유 시트(모바일) → 안 되면 클립보드 복사. 화면에 띄울 안내 문구를 돌려준다. */
export async function shareText(text: string): Promise<string> {
  const url = location.href.split('#')[0];
  if (navigator.share) {
    try {
      await navigator.share({ title: '매점 러시', text, url });
      return '';
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return '';
    }
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${url}`);
    return '복사했어요! 단톡방에 붙여넣기 하세요';
  } catch {
    return '이 브라우저는 공유를 지원하지 않아요';
  }
}
