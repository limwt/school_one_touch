import type Phaser from 'phaser';
import type { GameOverEvent, RunnerScene } from '../game/RunnerScene';
import { showRewardedAd } from '../services/ads';
import { getRanking, MAX_POINTS_PER_SUBMIT } from '../services/ranking';
import { type School, loadSchools, schoolByCode, searchSchools, shortName } from '../services/schools';
import { seasonRemaining } from '../services/season';
import { shareText } from '../services/share';
import { canVibrate, getSettings, type Settings, setSetting, sfx } from '../services/sound';
import { getBest, getSavedSchool, saveSchool, submitBest } from '../services/storage';
import { BUILD_ID, watchForUpdates } from '../services/update';

type ScreenId = 'home' | 'school' | 'revive' | 'result' | 'ranking';

/** 이어달리기 버튼을 기다려주는 시간 (초) */
const REVIVE_WAIT_SEC = 7;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const fmt = (n: number) => n.toLocaleString('ko-KR');

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  return e;
}

export function startApp(game: Phaser.Game) {
  let school: School | null = getSavedSchool();
  let current: ScreenId | null = null;
  const history: ScreenId[] = [];
  let startAfterSelect = false;
  let last: GameOverEvent | null = null;
  let lastRank: number | null = null;

  const schoolsReady = loadSchools();

  // ---------- 화면 전환 ----------
  function show(id: ScreenId | null, push = true) {
    if (current && push) history.push(current);
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('show'));
    current = id;
    if (id) $(`screen-${id}`).classList.add('show');
  }

  function back() {
    show(history.pop() ?? 'home', false);
    if (current === 'home') refreshHome();
  }
  document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', back));

  function scene() {
    return game.scene.getScene('run') as RunnerScene;
  }

  function startRun() {
    if (!school) return;
    history.length = 0;
    show(null, false);
    scene().scene.restart({ mode: 'play', school: shortName(school.name) });
  }

  function goHome() {
    history.length = 0;
    show('home', false);
    scene().scene.restart({ mode: 'idle' });
    refreshHome();
  }

  // ---------- 홈 ----------
  async function refreshHome() {
    const chip = $('home-school');
    chip.classList.toggle('set', !!school);
    chip.querySelector('span')!.textContent = school ? `${school.name} · ${school.region}` : '우리 학교를 선택하세요';
    $('home-best').textContent = fmt(getBest());
    const ranking = await getRanking();
    $('mode-label').textContent =
      ranking.mode === 'local' ? '로컬 모드: 랭킹이 이 기기에만 저장돼요 (Firebase 설정 전)' : '';
    $('home-rank').textContent = '';
    if (school) {
      const r = await ranking.rankOf(school).catch(() => null);
      $('home-rank').textContent = r
        ? `이번 주 우리 학교 전국 ${fmt(r.rank)}위 · ${fmt(r.total)}점`
        : '이번 주 아직 기록이 없어요. 첫 점수를 올려주세요!';
    }
  }

  $('home-school').addEventListener('click', () => {
    startAfterSelect = false;
    openSchoolSelect();
  });
  $('home-start').addEventListener('click', () => {
    if (school) return startRun();
    startAfterSelect = true;
    openSchoolSelect();
  });
  $('home-ranking').addEventListener('click', openRanking);

  // ---------- 소리/진동 설정 ----------
  const toggles = document.querySelectorAll<HTMLButtonElement>('[data-setting]');
  function renderToggles() {
    const st = getSettings();
    toggles.forEach((b) => {
      const key = b.dataset.setting as keyof Settings;
      b.setAttribute('aria-pressed', String(st[key]));
      if (key === 'vibe' && !canVibrate) b.hidden = true; // 아이폰 사파리는 진동을 지원하지 않는다
    });
  }
  toggles.forEach((b) =>
    b.addEventListener('click', () => {
      const key = b.dataset.setting as keyof Settings;
      setSetting(key, !getSettings()[key]);
      renderToggles();
    }),
  );
  renderToggles();

  // 화면 버튼 누를 때 톡 소리
  document.addEventListener('click', (ev) => {
    const t = (ev.target as HTMLElement).closest('button');
    if (t && !t.dataset.setting && !t.disabled) sfx.click();
  });

  // ---------- 학교 선택 ----------
  const search = $<HTMLInputElement>('school-search');

  function openSchoolSelect() {
    show('school');
    search.value = '';
    renderSchools();
    setTimeout(() => search.focus(), 50);
  }

  async function renderSchools() {
    const list = $('school-list');
    const all = await schoolsReady;
    const q = search.value.trim();
    const found = q ? searchSchools(all, q) : all.slice(0, 30);
    list.replaceChildren(
      ...found.map((s) => {
        const li = el('li', '');
        li.append(el('span', 'name', s.name), el('span', 'meta', s.region));
        li.addEventListener('click', () => selectSchool(s));
        return li;
      }),
    );
    $('school-empty').textContent =
      q && !found.length ? '검색 결과가 없어요. 학교 이름을 다시 확인해 주세요.' : q ? '' : `전국 ${fmt(all.length)}개 학교`;
  }
  search.addEventListener('input', renderSchools);

  function selectSchool(s: School) {
    school = s;
    saveSchool(s);
    if (startAfterSelect) {
      startAfterSelect = false;
      startRun();
    } else {
      back();
    }
  }

  // ---------- 이어달리기 ----------
  game.events.on('gameover', (e: GameOverEvent) => {
    if (e.canRevive && e.score > 0) offerRevive(e);
    else onGameOver(e);
  });

  let reviveTimer: ReturnType<typeof setInterval> | null = null;
  let pendingOver: GameOverEvent | null = null;

  function stopReviveTimer() {
    if (reviveTimer) clearInterval(reviveTimer);
    reviveTimer = null;
  }

  function offerRevive(e: GameOverEvent) {
    pendingOver = e;
    $('revive-score').textContent = fmt(e.score);
    const btn = $<HTMLButtonElement>('revive-ad');
    btn.disabled = false;
    let left = REVIVE_WAIT_SEC;
    $('revive-count').textContent = String(left);
    history.length = 0;
    show('revive', false);
    stopReviveTimer();
    reviveTimer = setInterval(() => {
      left--;
      $('revive-count').textContent = String(Math.max(left, 0));
      if (left <= 0) skipRevive();
    }, 1000);
  }

  function skipRevive() {
    stopReviveTimer();
    const e = pendingOver;
    pendingOver = null;
    if (e) onGameOver(e);
  }

  $('revive-skip').addEventListener('click', skipRevive);
  $('revive-ad').addEventListener('click', async () => {
    const btn = $<HTMLButtonElement>('revive-ad');
    if (!pendingOver || btn.disabled) return;
    btn.disabled = true;
    stopReviveTimer();
    const rewarded = await showRewardedAd();
    if (!rewarded) return skipRevive();
    pendingOver = null;
    show(null, false);
    scene().revive();
  });

  // ---------- 결과 ----------
  async function onGameOver(e: GameOverEvent) {
    last = e;
    lastRank = null;
    const isBest = submitBest(e.score);
    $('result-reason').textContent = e.reason;
    $('result-score').textContent = fmt(e.score);
    const bestEl = $('result-best');
    bestEl.textContent = isBest && e.score > 0 ? '🎉 내 최고 기록 갱신!' : `내 최고 기록 ${fmt(getBest())}점`;
    bestEl.classList.toggle('new', isBest && e.score > 0);
    if (isBest && e.score > 0) setTimeout(() => sfx.best(), 150);
    $('result-toast').textContent = '';
    $('result-contrib').textContent = '';
    $('result-rank').textContent = '';
    const adBtn = $<HTMLButtonElement>('result-ad');
    adBtn.disabled = e.score <= 0;
    adBtn.style.display = e.score > 0 ? '' : 'none';
    history.length = 0;
    show('result', false);

    if (!school || e.score <= 0) return;
    const s = school;
    $('result-contrib').textContent = `${shortName(s.name)}에 +${fmt(e.score)}점 기여!`;
    await contribute(s, e.score, true);
  }

  async function contribute(s: School, points: number, countPlay: boolean) {
    const ranking = await getRanking();
    try {
      await ranking.submit(s, Math.min(points, MAX_POINTS_PER_SUBMIT), countPlay);
      const r = await ranking.rankOf(s);
      if (r) {
        lastRank = r.rank;
        $('result-rank').textContent = `이번 주 우리 학교 전국 ${fmt(r.rank)}위 · ${fmt(r.total)}점`;
      }
    } catch (err) {
      console.error(err);
      $('result-rank').textContent = '랭킹 저장에 실패했어요 (인터넷 연결 확인)';
    }
  }

  $('result-ad').addEventListener('click', async () => {
    const btn = $<HTMLButtonElement>('result-ad');
    if (!last || !school || btn.disabled) return;
    btn.disabled = true;
    const rewarded = await showRewardedAd();
    if (!rewarded) {
      btn.disabled = false;
      return;
    }
    btn.style.display = 'none';
    $('result-contrib').textContent = `${shortName(school.name)}에 +${fmt(last.score * 2)}점 기여! (광고 보너스 2배)`;
    await contribute(school, last.score, false);
  });

  $('result-retry').addEventListener('click', startRun);
  $('result-home').addEventListener('click', goHome);
  $('result-ranking').addEventListener('click', openRanking);
  $('result-share').addEventListener('click', async () => {
    if (!last) return;
    const name = school ? shortName(school.name) : '우리 학교';
    const rank = lastRank ? ` 지금 ${name} 이번 주 전국 ${fmt(lastRank)}위!` : '';
    const msg = await shareText(`🏃 매점 러시 ${fmt(last.score)}점 찍음.${rank} ${name} 순위 같이 올리자`);
    $('result-toast').textContent = msg;
  });

  // ---------- 랭킹 ----------
  async function openRanking() {
    show('ranking');
    $('ranking-season').textContent = `매주 월요일 0시 초기화 · 남은 시간 ${seasonRemaining()}`;
    const list = $('ranking-list');
    const mine = $('ranking-mine');
    list.replaceChildren(el('li', 'hint', '불러오는 중…'));
    mine.textContent = '';
    try {
      await schoolsReady;
      const ranking = await getRanking();
      const top = await ranking.top(50);
      const rows: HTMLElement[] = [];
      top.forEach((t, i) => {
        const s = schoolByCode(t.code);
        if (!s) return; // 목록에 없는 코드는 보여주지 않는다
        const li = el('li', t.code === school?.code ? 'me' : '');
        const medal = ['🥇', '🥈', '🥉'][i] ?? String(i + 1);
        const name = el('span', 'name', shortName(s.name));
        name.append(el('div', 'meta', `${s.region} · ${fmt(t.plays)}판`));
        li.append(el('span', 'no', medal), name, el('span', 'pts', fmt(t.total)));
        rows.push(li);
      });
      list.replaceChildren(...(rows.length ? rows : [el('li', 'hint', '이번 주 첫 기록의 주인공이 되어보세요!')]));
      if (school) {
        const r = await ranking.rankOf(school);
        mine.textContent = r
          ? `내 학교 ${shortName(school.name)} · ${fmt(r.rank)}위 · ${fmt(r.total)}점`
          : `내 학교 ${shortName(school.name)} · 아직 기록 없음`;
      }
    } catch (err) {
      console.error(err);
      list.replaceChildren(el('li', 'hint', '랭킹을 불러오지 못했어요 (인터넷 연결 확인)'));
    }
  }

  show('home', false);
  refreshHome();
  $('version').textContent = `버전 ${BUILD_ID}`;
  // 게임 중이나 이어달리기 대기 중에는 새로고침하지 않는다
  watchForUpdates(() => current !== null && current !== 'revive');
}
