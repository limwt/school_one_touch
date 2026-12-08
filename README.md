# 매점 러시 - 학교 대항전

쉬는 시간 10분, 매점까지 달려라! 탭 한 번으로 점프하는 원터치 러너.
**내 점수가 우리 학교 점수에 더해지고**, 매주 월요일 0시(한국 시간)에 학교 랭킹이 초기화된다.

- 게임: Phaser 4 + TypeScript + Vite
- 랭킹: Firebase Firestore (설정 전에는 기기 안에서만 저장되는 로컬 모드)
- 광고: 지금은 웹 테스트용 가짜 보상형 광고, 안드로이드 빌드 때 AdMob으로 교체

## 실행

```bash
npm install
npm run dev        # http://localhost:5173
```

`npm run dev`는 `--host`로 떠서, 같은 Wi-Fi에 있는 휴대폰에서 터미널에 찍히는 `Network:` 주소로 바로 해볼 수 있다.

## 폰에서 테스트 (GitHub Pages)

`main`에 push하면 GitHub Actions가 빌드해서 아래 주소로 자동 배포한다. 링크만 보내면 누구나 폰 브라우저에서 바로 플레이할 수 있다.

https://limwt.github.io/school_one_touch/

처음 한 번은 저장소 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 바꿔야 한다.

## 학교 목록 (나이스 API)

`public/schools.json`에 전국 초·중·고등학교가 들어 있다. 형식은 `[학교코드, 학교명, "시도 시군구 (구)"]`이다.
신설·폐교를 반영하려면 학기마다 한 번씩 다시 받는다.

1. https://open.neis.go.kr 인증키를 `.env`의 `NEIS_KEY=`에 넣는다 (`.env`는 git에 올라가지 않는다)
2. 아래 명령을 실행한다

```bash
npm run schools
```

## Firebase 랭킹 켜기 (친구들과 같이 테스트할 때 필요)

1. https://console.firebase.google.com 에서 프로젝트 생성
2. **Authentication → 로그인 방법 → 익명** 사용 설정
3. **Firestore Database** 생성 (리전: `asia-northeast3` 서울)
4. Firestore **규칙** 탭에 `firestore.rules` 내용을 붙여넣고 게시
5. 프로젝트 설정 → 내 앱 → 웹 앱 추가 → 나온 값을 `.env.example`을 복사한 `.env`에 채우기
6. `npm run dev` 다시 실행. 홈 화면의 "로컬 모드" 문구가 사라지면 연결된 것

## 폴더 구조

```
src/
  main.ts                  Phaser 게임 생성 + UI 시작
  game/RunnerScene.ts      게임 본체 (점프, 장애물, 아이템, 점수)
  ui/app.ts                홈/학교 선택/결과/랭킹 화면
  services/
    ranking.ts             랭킹 인터페이스 (Firebase ↔ 로컬 자동 선택)
    firebaseRanking.ts     Firestore 구현
    localRanking.ts        기기 내 구현
    schools.ts             학교 목록 로딩/검색
    season.ts              주간 시즌 계산 (KST)
    ads.ts                 보상형 광고 (현재 가짜)
    share.ts               자랑하기 (공유 시트/클립보드)
    sound.ts               효과음·배경음악(Web Audio 합성)·진동·설정
  style.css
public/schools.json        학교 목록 [코드, 이름, 지역]
firestore.rules            Firestore 보안 규칙
scripts/fetch-schools.mjs  나이스 학교 목록 다운로드
```

## 다음 단계

- [ ] 친구 테스트: Firebase Hosting(또는 GitHub Pages)에 올려서 링크로 배포
- [ ] 난이도·재미 튜닝 (`RunnerScene.ts` 상단 상수)
- [x] 효과음/BGM/진동 (Web Audio 합성, 홈 화면에서 켜고 끄기)
- [ ] Capacitor로 안드로이드 앱 빌드 + AdMob 보상형/전면 광고
- [ ] 구글 플레이 콘솔 등록 (개발자 등록비 $25, 비공개 테스트 12명·14일 조건 확인)

## 알려진 한계

- 점수를 클라이언트가 직접 올리는 구조라 조작이 가능하다. 규칙으로 한 번에 200,000점까지만 허용해 피해를 줄였고,
  사용자가 늘면 Cloud Functions로 서버 검증과 사용자별 제출 횟수 제한을 넣어야 한다.
