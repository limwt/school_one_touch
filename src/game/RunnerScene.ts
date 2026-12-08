import Phaser from 'phaser';
import { createKidTextures, TEX_SCALE } from './character';
import { haptic, music, sfx } from '../services/sound';

/** 게임 좌표계 크기. 실제 캐버스는 RENDER_SCALE 배로 그려서 폰에서 선명하게 보인다. */
export const GAME_W = 450;
export const GAME_H = 800;
export const RENDER_SCALE = 2;

/** 모든 글자를 캐버스 해상도에 맞춰 선명하게 */
const txt = (style: Phaser.Types.GameObjects.Text.TextStyle = {}): Phaser.Types.GameObjects.Text.TextStyle => ({
  resolution: RENDER_SCALE,
  ...style,
});
const UI_FONT = 'Pretendard, sans-serif';
const GROUND_Y = 600;
const PLAYER_X = 110;

const GRAVITY = 2600;
const JUMP_V = 960;
const DOUBLE_JUMP_V = 820;

/** 1점 = 20px */
const PX_PER_POINT = 20;

// ---- 속도: 시간이 지날수록 빨라지다가 MAX 근처에서 멈춘다 (30초 ≈ 570, 1분 ≈ 660, 2분 ≈ 740) ----
const SPEED_START = 390;
const SPEED_GAIN = 370;
const SPEED_TAU_SEC = 45;

// ---- 피버: 간식으로 게이지를 채우면 5초간 무적 + 1.5배속 + 점수 2배 ----
const FEVER_MAX = 100;
const FEVER_SEC = 5;
const FEVER_SPEED = 1.5;
const FEVER_SCORE = 2;
/** 피버/이어달리기 직후 무적 시간 (바로 부딪혀 죽는 억울함 방지) */
const GRACE_SEC = 1.2;
const REVIVE_GRACE_SEC = 2;
const SMASH_POINTS = 30;

type Mode = 'idle' | 'play';

export interface GameOverEvent {
  score: number;
  reason: string;
  /** 광고 보고 이어달리기가 가능한지 (한 판에 1번) */
  canRevive: boolean;
}

interface ObstacleType {
  emoji: string;
  size: number;
  reason: string;
  /** 시작 후 이 초부터 등장 */
  fromSec: number;
}

const OBSTACLES: ObstacleType[] = [
  { emoji: '📚', size: 46, reason: '쌓아둔 문제집에 걸려 넘어졌다', fromSec: 0 },
  { emoji: '🗑️', size: 54, reason: '복도 쓰레기통과 정면충돌', fromSec: 0 },
  { emoji: '🚧', size: 58, reason: '공사 중인 복도로 돌진했다', fromSec: 4 },
  { emoji: '👨‍🏫', size: 74, reason: '복도에서 뛰다 선생님께 딱 걸렸다', fromSec: 8 },
];
const DOUBLE_FROM_SEC = 14;

interface ItemType {
  emoji: string;
  value: number;
  /** 피버 게이지 충전량 */
  fever: number;
}
const ITEMS: ItemType[] = [
  { emoji: '🍞', value: 10, fever: 3 },
  { emoji: '🥛', value: 10, fever: 3 },
  { emoji: '🍙', value: 15, fever: 4 },
];
const STAR: ItemType = { emoji: '⭐', value: 50, fever: 12 };

interface Entity {
  obj: Phaser.GameObjects.Text;
  kind: 'obstacle' | 'item';
  /** 판정 박스 반폭/반높이 (보이는 크기보다 작게 해서 억울한 충돌을 줄인다) */
  hw: number;
  hh: number;
  item?: ItemType;
  reason: string;
  /** 피버 중 쏟아지는 간식: 놓쳐도 콤보가 안 끊긴다 */
  rain?: boolean;
  /** 이미 플레이어를 지나쳤는지 (콤보 끊김 판정은 한 번만) */
  passed?: boolean;
}

export class RunnerScene extends Phaser.Scene {
  private mode: Mode = 'idle';
  private schoolLabel = '';

  private player!: Phaser.GameObjects.Sprite;
  private shadow!: Phaser.GameObjects.Ellipse;
  private airborne = false;
  private wall!: Phaser.GameObjects.TileSprite;
  private floor!: Phaser.GameObjects.TileSprite;
  private scoreText!: Phaser.GameObjects.Text;
  private hintText?: Phaser.GameObjects.Text;
  private comboText!: Phaser.GameObjects.Text;
  private gaugeFill!: Phaser.GameObjects.Rectangle;
  private gaugeLabel!: Phaser.GameObjects.Text;
  private feverTint!: Phaser.GameObjects.Rectangle;

  private entities: Entity[] = [];
  private speed = 0;
  private speedMul = 1;
  private elapsed = 0;
  private distance = 0;
  private points = 0;
  private nextSpawnAt = 0;
  private y = GROUND_Y;
  private vy = 0;
  private jumps = 0;
  private dead = false;
  private revived = false;

  private combo = 0;
  private gauge = 0;
  private feverLeft = 0;
  private graceLeft = 0;
  private fxTimer = 0;
  private rainTimer = 0;

  constructor() {
    super('run');
  }

  init(data: { mode?: Mode; school?: string }) {
    this.mode = data.mode ?? 'idle';
    this.schoolLabel = data.school ?? '';
    this.entities = [];
    this.speed = this.mode === 'play' ? SPEED_START : 160;
    this.speedMul = 1;
    this.elapsed = 0;
    this.distance = 0;
    this.points = 0;
    this.nextSpawnAt = 700;
    this.y = GROUND_Y;
    this.vy = 0;
    this.jumps = 0;
    this.dead = false;
    this.revived = false;
    this.airborne = false;
    this.combo = 0;
    this.gauge = 0;
    this.feverLeft = 0;
    this.graceLeft = 0;
    this.fxTimer = 0;
    this.rainTimer = 0;
  }

  create() {
    // 캐버스는 RENDER_SCALE 배 크기, 카메라를 그만큼 확대해서 게임 좌표는 450x800 그대로 쓴다
    this.cameras.main.setZoom(RENDER_SCALE).centerOn(GAME_W / 2, GAME_H / 2);

    this.makeTextures();
    createKidTextures(this);
    if (!this.anims.exists('kid-run')) {
      this.anims.create({
        key: 'kid-run',
        frames: [{ key: 'kid-run0' }, { key: 'kid-run1' }, { key: 'kid-run2' }, { key: 'kid-run1' }],
        frameRate: 12,
        repeat: -1,
      });
    }

    this.wall = this.add.tileSprite(0, 0, GAME_W, GROUND_Y, 'wall').setOrigin(0, 0);
    this.floor = this.add.tileSprite(0, GROUND_Y, GAME_W, GAME_H - GROUND_Y, 'floor').setOrigin(0, 0);
    this.feverTint = this.add.rectangle(0, 0, GAME_W, GAME_H, 0xff7a1a, 0).setOrigin(0, 0).setDepth(3);

    this.shadow = this.add.ellipse(PLAYER_X + 2, GROUND_Y + 3, 46, 10, 0x000000, 0.18).setDepth(9);
    this.player = this.add
      .sprite(PLAYER_X, GROUND_Y + 4, 'kid-run0')
      .setOrigin(0.5, 1)
      .setScale(1 / TEX_SCALE)
      .setDepth(10);
    this.player.play('kid-run');
    this.player.anims.timeScale = this.mode === 'play' ? 1 : 0.7;

    const play = this.mode === 'play';
    this.scoreText = this.add
      .text(GAME_W - 20, 22, '', txt({ fontFamily: UI_FONT, fontSize: '40px', fontStyle: '900', color: '#1e2a4a' }))
      .setOrigin(1, 0)
      .setDepth(20)
      .setVisible(play);
    this.comboText = this.add
      .text(GAME_W - 20, 70, '', txt({ fontFamily: UI_FONT, fontSize: '20px', fontStyle: '900', color: '#e8590c', stroke: '#ffffff', strokeThickness: 4 }))
      .setOrigin(1, 0)
      .setDepth(20);

    // 피버 게이지 (왼쪽 위)
    this.add.rectangle(20, 74, 170, 16, 0x1e2a4a, 0.25).setOrigin(0, 0.5).setDepth(20).setVisible(play);
    this.gaugeFill = this.add.rectangle(20, 74, 170, 16, 0xff7a1a).setOrigin(0, 0.5).setDepth(21).setScale(0, 1).setVisible(play);
    this.gaugeLabel = this.add
      .text(198, 74, '피버', txt({ fontFamily: UI_FONT, fontSize: '15px', fontStyle: '900', color: '#1e2a4a' }))
      .setOrigin(0, 0.5)
      .setDepth(21)
      .setVisible(play);

    if (play) music.start();
    else music.stop();

    if (play) {
      this.add
        .text(20, 30, this.schoolLabel, txt({ fontFamily: UI_FONT, fontSize: '20px', fontStyle: '700', color: '#1e2a4a' }))
        .setDepth(20);
      this.hintText = this.add
        .text(GAME_W / 2, 300, '탭 = 점프\n공중에서 한 번 더 탭 = 2단 점프\n\n간식을 모으면 🔥매점 피버!', txt({
          fontFamily: UI_FONT, fontSize: '22px', fontStyle: '700', color: '#1e2a4a', align: 'center',
          backgroundColor: '#ffffffcc', padding: { x: 16, y: 12 },
        }))
        .setOrigin(0.5)
        .setDepth(20);
      this.input.on('pointerdown', () => this.jump());
      this.input.keyboard?.on('keydown-SPACE', () => this.jump());
      this.input.keyboard?.on('keydown-UP', () => this.jump());
    }
  }

  private makeTextures() {
    if (this.textures.exists('wall')) return;

    // 복도 벽: 크림색 벽 + 창문 + 게시판 + 초록 걸레받이
    const g = this.make.graphics({}, false);
    g.fillStyle(0xf4ecd8).fillRect(0, 0, 300, GROUND_Y);
    g.fillStyle(0x6b9e78).fillRect(0, 450, 300, GROUND_Y - 450);
    g.fillStyle(0x4f7d5b).fillRect(0, 444, 300, 8);
    g.fillStyle(0x8a6a4a).fillRect(24, 110, 136, 176);
    g.fillStyle(0xbfe3f5).fillRect(32, 118, 120, 160);
    g.fillStyle(0xe4f4fb).fillRect(36, 122, 40, 70);
    g.fillStyle(0x8a6a4a).fillRect(89, 118, 6, 160).fillRect(32, 195, 120, 6);
    g.fillStyle(0x9c6b3e).fillRect(196, 180, 84, 96);
    g.fillStyle(0xd9b48a).fillRect(201, 185, 74, 86);
    g.fillStyle(0xffffff).fillRect(208, 192, 26, 32).fillRect(240, 200, 28, 22);
    g.fillStyle(0xffe27a).fillRect(214, 232, 30, 28);
    g.generateTexture('wall', 300, GROUND_Y);
    g.clear();

    // 복도 바닥: 나무 마루
    g.fillStyle(0xc9a06a).fillRect(0, 0, 80, 200);
    g.fillStyle(0xb48955).fillRect(78, 0, 2, 200);
    g.fillStyle(0x8f6a3f).fillRect(0, 0, 80, 6);
    g.fillStyle(0xd6b07c).fillRect(0, 6, 80, 3);
    g.generateTexture('floor', 80, 200);
    g.destroy();
  }

  private jump() {
    if (this.mode !== 'play' || this.dead) return;
    if (this.hintText) {
      this.hintText.destroy();
      this.hintText = undefined;
    }
    if (this.jumps === 0) {
      this.vy = -JUMP_V;
      this.jumps = 1;
      sfx.jump();
    } else if (this.jumps === 1) {
      this.vy = -DOUBLE_JUMP_V;
      this.jumps = 2;
      sfx.doubleJump();
      // 2단 점프: 한 바퀴 빙글
      this.player.setOrigin(0.5, 0.55);
      this.tweens.add({
        targets: this.player,
        angle: { from: 0, to: 360 },
        duration: 360,
        ease: 'Cubic.out',
        onComplete: () => this.player.setAngle(0).setOrigin(0.5, 1),
      });
    }
  }

  get score(): number {
    return Math.floor(this.points);
  }

  get fever(): boolean {
    return this.feverLeft > 0;
  }

  private get comboMul(): number {
    return this.combo >= 30 ? 3 : this.combo >= 10 ? 2 : 1;
  }

  update(_time: number, deltaMs: number) {
    const dt = Math.min(deltaMs, 50) / 1000;
    if (this.dead) return;

    const dx = this.speed * dt;
    this.wall.tilePositionX += dx * 0.5; // 벽은 천천히 → 원근감
    this.floor.tilePositionX += dx;

    if (this.mode !== 'play') return;

    // 속도: 시간 기준으로 올라간다 (피버로 멀리 가도 기본 난이도는 그대로)
    this.elapsed += dt;
    const base = SPEED_START + SPEED_GAIN * (1 - Math.exp(-this.elapsed / SPEED_TAU_SEC));
    const target = this.fever ? FEVER_SPEED : 1;
    this.speedMul += (target - this.speedMul) * Math.min(1, dt * 5);
    this.speed = base * this.speedMul;

    this.distance += dx;
    this.points += (dx / PX_PER_POINT) * (this.fever ? FEVER_SCORE : 1);

    this.updateFever(dt);

    // 점프 물리 (직접 계산: 원버튼 게임이라 이게 제일 예측 가능하다)
    this.vy += GRAVITY * dt;
    this.y += this.vy * dt;
    if (this.y >= GROUND_Y) {
      this.y = GROUND_Y;
      this.vy = 0;
      this.jumps = 0;
    }
    this.updatePlayerLook();

    if (this.distance >= this.nextSpawnAt) this.spawn();

    // 판정 박스: 몸통+다리 위주. 머리 끝과 가방은 살짝 닿아도 봐준다.
    const pLeft = PLAYER_X - 14;
    const pRight = PLAYER_X + 16;
    const pTop = this.y - 56;
    const pBottom = this.y - 2;
    const pcx = PLAYER_X;
    const pcy = this.y - 30;

    for (let i = this.entities.length - 1; i >= 0; i--) {
      const e = this.entities[i];
      e.obj.x -= dx;

      // 피버 중엔 가까운 간식이 빨려 들어온다
      if (this.fever && e.kind === 'item') {
        const ddx = pcx - e.obj.x;
        const ddy = pcy - e.obj.y;
        if (ddx * ddx + ddy * ddy < 230 * 230) {
          const pull = Math.min(1, dt * 9);
          e.obj.x += ddx * pull;
          e.obj.y += ddy * pull;
        }
      }

      if (e.obj.x < -80) {
        e.obj.destroy();
        this.entities.splice(i, 1);
        continue;
      }
      if (e.kind === 'item' && !e.passed && e.obj.x < PLAYER_X - 40) {
        e.passed = true;
        if (!e.rain && !this.fever) this.breakCombo();
      }

      // 장애물은 아래 기준, 아이템은 가운데 기준으로 판정
      const cy = e.kind === 'obstacle' ? e.obj.y - e.hh : e.obj.y;
      const hit =
        e.obj.x + e.hw > pLeft && e.obj.x - e.hw < pRight && cy + e.hh > pTop && cy - e.hh < pBottom;
      if (!hit) continue;

      if (e.kind === 'item') {
        this.collect(e);
        this.entities.splice(i, 1);
      } else if (this.fever) {
        this.smash(e);
        this.entities.splice(i, 1);
      } else if (this.graceLeft <= 0) {
        this.die(e.reason);
        return;
      }
    }

    this.scoreText.setText(this.score.toLocaleString('ko-KR'));
  }

  // ---------------- 피버 / 콤보 ----------------

  private collect(e: Entity) {
    const item = e.item!;
    this.combo++;
    const gained = item.value * this.comboMul * (this.fever ? FEVER_SCORE : 1);
    this.points += gained;
    this.popText(`+${gained}`, e.obj.x, e.obj.y);
    e.obj.destroy();
    sfx.collect(this.combo, item === STAR);
    if (!e.rain) haptic(8);

    // 피버 때 쏟아진 간식은 피버가 끝난 뒤에 먹어도 게이지를 채우지 않는다
    if (!this.fever && !e.rain) {
      this.gauge = Math.min(FEVER_MAX, this.gauge + item.fever);
      if (this.gauge >= FEVER_MAX) this.startFever();
    }
    this.refreshCombo();
  }

  private breakCombo() {
    if (this.combo >= 5) {
      this.popText('콤보 끊김', PLAYER_X + 40, this.y - 110, '#6b6f7d');
      sfx.comboBreak();
    }
    this.combo = 0;
    this.refreshCombo();
  }

  private refreshCombo() {
    if (this.combo < 3) {
      this.comboText.setText('');
      return;
    }
    const mul = this.comboMul;
    this.comboText.setText(`${this.combo} 콤보${mul > 1 ? ` ×${mul}` : ''}`);
    this.tweens.killTweensOf(this.comboText);
    this.comboText.setScale(1.25);
    this.tweens.add({ targets: this.comboText, scale: 1, duration: 120 });
  }

  private startFever() {
    this.feverLeft = FEVER_SEC;
    this.gauge = FEVER_MAX;
    this.cameras.main.flash(180, 255, 220, 120);
    sfx.fever();
    music.setFever(true);
    haptic([40, 40, 80]);

    const banner = this.add
      .text(GAME_W / 2, 250, '🔥 매점 피버! 🔥', txt({
        fontFamily: UI_FONT, fontSize: '44px', fontStyle: '900', color: '#ff5a1a', stroke: '#ffffff', strokeThickness: 8,
      }))
      .setOrigin(0.5)
      .setDepth(30)
      .setScale(0.2);
    this.tweens.add({ targets: banner, scale: 1, duration: 260, ease: 'Back.out' });
    this.tweens.add({ targets: banner, alpha: 0, y: 220, delay: 900, duration: 300, onComplete: () => banner.destroy() });
  }

  private updateFever(dt: number) {
    if (this.graceLeft > 0) this.graceLeft -= dt;

    if (this.fever) {
      this.feverLeft -= dt;
      this.gauge = (Math.max(0, this.feverLeft) / FEVER_SEC) * FEVER_MAX;
      this.feverTint.setAlpha(0.1 + 0.08 * Math.sin(this.elapsed * 18));
      this.gaugeLabel.setText('피버!').setColor(Math.floor(this.elapsed * 8) % 2 ? '#ff5a1a' : '#1e2a4a');

      // 잔상 + 속도선
      this.fxTimer -= dt;
      if (this.fxTimer <= 0) {
        this.fxTimer = 0.045;
        this.afterImage();
        this.speedLine();
      }
      // 간식 비
      this.rainTimer -= dt;
      if (this.rainTimer <= 0) {
        this.rainTimer = 0.11;
        this.addItem(Phaser.Utils.Array.GetRandom(ITEMS), GAME_W + 30, Phaser.Math.Between(360, 570), true);
      }

      if (this.feverLeft <= 0) {
        this.feverLeft = 0;
        this.gauge = 0;
        this.graceLeft = GRACE_SEC;
        this.feverTint.setAlpha(0);
        music.setFever(false);
        this.gaugeLabel.setText('피버').setColor('#1e2a4a');
        this.player.setAlpha(1);
      }
    }

    // 무적 시간 동안 깜빡깜빡
    if (!this.fever) this.player.setAlpha(this.graceLeft > 0 ? (Math.floor(this.elapsed * 14) % 2 ? 0.35 : 1) : 1);

    this.gaugeFill.setScale(this.gauge / FEVER_MAX, 1);
    this.gaugeFill.setFillStyle(this.fever ? 0xff3d1a : this.gauge >= 80 ? 0xffa21a : 0xff7a1a);
  }

  private afterImage() {
    const ghost = this.add
      .image(this.player.x, this.player.y, this.player.texture.key)
      .setOrigin(this.player.originX, this.player.originY)
      .setScale(this.player.scaleX, this.player.scaleY)
      .setAngle(this.player.angle)
      .setTint(0xffb347)
      .setAlpha(0.45)
      .setDepth(8);
    this.tweens.add({ targets: ghost, alpha: 0, x: ghost.x - 60, duration: 260, onComplete: () => ghost.destroy() });
  }

  private speedLine() {
    const y = Phaser.Math.Between(120, GROUND_Y - 10);
    const line = this.add.rectangle(GAME_W + 20, y, Phaser.Math.Between(40, 110), 3, 0xffffff, 0.8).setOrigin(0, 0.5).setDepth(4);
    this.tweens.add({ targets: line, x: -120, duration: 260, onComplete: () => line.destroy() });
  }

  /** 피버 중 부딪힌 장애물은 날아간다 */
  private smash(e: Entity) {
    const gained = SMASH_POINTS * FEVER_SCORE;
    this.points += gained;
    this.popText(`쾅! +${gained}`, e.obj.x, e.obj.y - 60);
    this.cameras.main.shake(80, 0.006);
    sfx.smash();
    haptic(25);
    const obj = e.obj;
    obj.setOrigin(0.5, 0.5).setY(obj.y - obj.height / 2);
    this.tweens.add({
      targets: obj,
      x: obj.x + 260,
      y: obj.y - 360,
      angle: 540,
      alpha: 0,
      duration: 600,
      ease: 'Quad.out',
      onComplete: () => obj.destroy(),
    });
  }

  // ---------------- 캐릭터 ----------------

  /** 점프/착지 모습, 그림자, 달리기 속도 */
  private updatePlayerLook() {
    const air = this.y < GROUND_Y;
    // 2단 점프 회전 중엔 회전축이 몸 가운데라 위치를 그만큼 올려준다
    const spinning = this.player.originY !== 1;
    this.player.y = spinning ? this.y + 4 - this.player.displayHeight * (1 - this.player.originY) : this.y + 4;

    if (air && !this.airborne) {
      this.player.anims.stop();
      this.player.setTexture('kid-jump');
    } else if (!air && this.airborne) {
      this.player.play('kid-run');
      // 착지할 때 살짝 찌그러졌다 펴지기
      const base = 1 / TEX_SCALE;
      this.tweens.add({
        targets: this.player,
        scaleX: { from: base * 1.15, to: base },
        scaleY: { from: base * 0.85, to: base },
        duration: 140,
        ease: 'Back.out',
      });
    }
    this.airborne = air;
    this.player.anims.timeScale = this.speed / 340;

    const h = GROUND_Y - this.y;
    const k = Math.max(0.35, 1 - h / 260);
    this.shadow.setScale(k).setAlpha(0.18 * k + 0.05);
  }

  // ---------------- 장애물 / 간식 배치 ----------------

  private spawn() {
    const pool = OBSTACLES.filter((o) => this.elapsed >= o.fromSec);
    const pick = () => Phaser.Utils.Array.GetRandom(pool);
    const x = GAME_W + 60;
    const r = Math.random();
    // 0 → 1 로 올라가는 난이도 (약 90초에 최대)
    const hard = Math.min(1, Math.max(0, (this.elapsed - DOUBLE_FROM_SEC) / 75));
    const doubleRate = this.elapsed > DOUBLE_FROM_SEC ? 0.18 + 0.17 * hard : 0;
    const tripleRate = this.elapsed > 40 ? 0.1 * hard : 0;

    if (r < tripleRate) {
      // 세 개 연달아: 2단 점프로 길게 넘어야 한다
      this.addObstacle(pick(), x);
      this.addObstacle(pick(), x + 58);
      this.addObstacle(pick(), x + 116);
      this.addItemArc(x + 58, 3);
    } else if (r < tripleRate + doubleRate) {
      this.addObstacle(pick(), x);
      this.addObstacle(pick(), x + 62);
      this.addItemArc(x + 31, 3);
    } else {
      this.addObstacle(pick(), x);
      if (r < 0.65) this.addItemArc(x, r > 0.6 ? 1 : 3, r > 0.6);
    }

    // 착지할 시간 + 여유. 시간이 갈수록 여유가 줄어서 장애물이 촘촘해진다.
    const airTime = (2 * JUMP_V) / GRAVITY;
    const minGap = this.speed * airTime + 140 - 60 * hard;
    this.nextSpawnAt = this.distance + Phaser.Math.Between(minGap, minGap + 360 - 160 * hard);

    // 바닥에도 간식을 깔아둔다 (안 뛰어도 먹을 수 있는 보상)
    if (Math.random() < 0.45) {
      const mid = x + (this.nextSpawnAt - this.distance) / 2;
      this.addItem(Phaser.Utils.Array.GetRandom(ITEMS), mid, GROUND_Y - 30);
    }
  }

  private addObstacle(t: ObstacleType, x: number) {
    const obj = this.add.text(x, GROUND_Y + 4, t.emoji, txt({ fontSize: `${t.size}px` })).setOrigin(0.5, 1).setDepth(5);
    this.entities.push({ obj, kind: 'obstacle', hw: obj.width * 0.3, hh: obj.height * 0.36, reason: t.reason });
  }

  /** 점프 궤적 위에 간식을 아치 모양으로 */
  private addItemArc(x: number, count: number, star = false) {
    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) / 2) * 52;
      const lift = 150 - Math.abs(off) * 0.9;
      this.addItem(star ? STAR : Phaser.Utils.Array.GetRandom(ITEMS), x + off, GROUND_Y - 40 - lift);
    }
  }

  private addItem(t: ItemType, x: number, y: number, rain = false) {
    const obj = this.add.text(x, y, t.emoji, txt({ fontSize: '34px' })).setOrigin(0.5).setDepth(6);
    if (!rain) this.tweens.add({ targets: obj, y: y - 6, duration: 400, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    this.entities.push({ obj, kind: 'item', hw: 20, hh: 20, item: t, reason: '', rain });
  }

  private popText(text: string, x: number, y: number, color = '#e8590c') {
    const t = this.add
      .text(x, y, text, txt({ fontFamily: UI_FONT, fontSize: '24px', fontStyle: '900', color, stroke: '#ffffff', strokeThickness: 4 }))
      .setOrigin(0.5)
      .setDepth(15);
    this.tweens.add({ targets: t, y: y - 50, alpha: 0, duration: 500, onComplete: () => t.destroy() });
  }

  // ---------------- 넘어짐 / 이어달리기 ----------------

  private die(reason: string) {
    this.dead = true;
    this.tweens.killTweensOf(this.player);
    this.player.anims.stop();
    this.player.setTexture('kid-hurt').setAngle(-8).setOrigin(0.5, 1).setScale(1 / TEX_SCALE).setAlpha(1);
    this.player.y = this.y + 4;
    this.tweens.add({ targets: this.player, y: this.player.y - 26, duration: 160, yoyo: true, ease: 'Quad.out' });
    this.popText('으앗!', PLAYER_X + 10, this.y - 100);
    this.cameras.main.shake(220, 0.012);
    sfx.die();
    music.stop();
    haptic([90, 50, 140]);
    const score = this.score;
    this.scoreText.setText(score.toLocaleString('ko-KR'));
    this.time.delayedCall(700, () => {
      this.game.events.emit('gameover', { score, reason, canRevive: !this.revived } satisfies GameOverEvent);
    });
  }

  /** 광고 보고 이어달리기: 화면 위 장애물을 치우고 잠깐 무적으로 다시 출발 (한 판에 1번) */
  revive() {
    if (!this.dead || this.revived) return;
    this.revived = true;
    for (const e of this.entities) if (e.kind === 'obstacle') e.obj.destroy();
    this.entities = this.entities.filter((e) => e.kind !== 'obstacle');
    this.nextSpawnAt = this.distance + 500;
    this.tweens.killTweensOf(this.player);
    this.player.setAngle(0).setOrigin(0.5, 1).setScale(1 / TEX_SCALE);
    this.airborne = !this.airborne; // 다음 프레임에 run/jump 모습을 다시 맞추게
    this.vy = 0;
    this.graceLeft = REVIVE_GRACE_SEC;
    this.dead = false;
    this.popText('이어 달리기!', PLAYER_X + 60, this.y - 110);
    sfx.revive();
    music.start();
  }
}
