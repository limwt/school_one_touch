import Phaser from 'phaser';
import { createKidTextures, TEX_SCALE } from './character';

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

/** 1점 = 20px. 시작 속도로 초당 약 17점 */
const PX_PER_POINT = 20;

type Mode = 'idle' | 'play';

export interface GameOverEvent {
  score: number;
  reason: string;
}

interface ObstacleType {
  emoji: string;
  size: number;
  reason: string;
  /** 이 점수부터 등장 */
  from: number;
}

const OBSTACLES: ObstacleType[] = [
  { emoji: '📚', size: 46, reason: '쌓아둔 문제집에 걸려 넘어졌다', from: 0 },
  { emoji: '🗑️', size: 54, reason: '복도 쓰레기통과 정면충돌', from: 0 },
  { emoji: '🚧', size: 58, reason: '공사 중인 복도로 돌진했다', from: 80 },
  { emoji: '👨‍🏫', size: 74, reason: '복도에서 뛰다 선생님께 딱 걸렸다', from: 150 },
];

const ITEMS = [
  { emoji: '🍞', value: 10 },
  { emoji: '🥛', value: 10 },
  { emoji: '🍙', value: 15 },
];
const STAR = { emoji: '⭐', value: 50 };

interface Entity {
  obj: Phaser.GameObjects.Text;
  kind: 'obstacle' | 'item';
  /** 판정 박스 (보이는 크기보다 작게 해서 억울한 충돌을 줄인다) */
  hw: number;
  hh: number;
  value: number;
  reason: string;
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

  private entities: Entity[] = [];
  private speed = 0;
  private distance = 0;
  private bonus = 0;
  private nextSpawnAt = 0;
  private y = GROUND_Y;
  private vy = 0;
  private jumps = 0;
  private dead = false;

  constructor() {
    super('run');
  }

  init(data: { mode?: Mode; school?: string }) {
    this.mode = data.mode ?? 'idle';
    this.schoolLabel = data.school ?? '';
    this.entities = [];
    this.speed = this.mode === 'play' ? 340 : 160;
    this.distance = 0;
    this.bonus = 0;
    this.nextSpawnAt = 700;
    this.y = GROUND_Y;
    this.vy = 0;
    this.jumps = 0;
    this.dead = false;
    this.airborne = false;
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

    this.shadow = this.add.ellipse(PLAYER_X + 2, GROUND_Y + 3, 46, 10, 0x000000, 0.18).setDepth(9);
    this.player = this.add
      .sprite(PLAYER_X, GROUND_Y + 4, 'kid-run0')
      .setOrigin(0.5, 1)
      .setScale(1 / TEX_SCALE)
      .setDepth(10);
    this.player.play('kid-run');
    this.player.anims.timeScale = this.mode === 'play' ? 1 : 0.7;

    this.scoreText = this.add
      .text(GAME_W - 20, 24, '', txt({ fontFamily: UI_FONT, fontSize: '40px', fontStyle: '900', color: '#1e2a4a' }))
      .setOrigin(1, 0)
      .setDepth(20)
      .setVisible(this.mode === 'play');

    if (this.mode === 'play') {
      this.add
        .text(20, 34, this.schoolLabel, txt({ fontFamily: UI_FONT, fontSize: '20px', fontStyle: '700', color: '#1e2a4a' }))
        .setDepth(20);
      this.hintText = this.add
        .text(GAME_W / 2, 300, '탭 = 점프\n공중에서 한 번 더 탭 = 2단 점프', txt({
          fontFamily: UI_FONT, fontSize: '24px', fontStyle: '700', color: '#1e2a4a', align: 'center',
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
    } else if (this.jumps === 1) {
      this.vy = -DOUBLE_JUMP_V;
      this.jumps = 2;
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

  private get score(): number {
    return Math.floor(this.distance / PX_PER_POINT) + this.bonus;
  }

  update(_time: number, deltaMs: number) {
    const dt = Math.min(deltaMs, 50) / 1000;
    if (this.dead) return;

    const dx = this.speed * dt;
    this.wall.tilePositionX += dx * 0.5; // 벽은 천천히 → 원근감
    this.floor.tilePositionX += dx;

    if (this.mode !== 'play') return;

    // 처음엔 느리게, 점점 빨라지되 끝없이 빨라지진 않게
    this.distance += dx;
    this.speed = 340 + 360 * (1 - Math.exp(-this.distance / 30000));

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

    for (let i = this.entities.length - 1; i >= 0; i--) {
      const e = this.entities[i];
      e.obj.x -= dx;
      if (e.obj.x < -80) {
        e.obj.destroy();
        this.entities.splice(i, 1);
        continue;
      }
      // 장애물은 아래 기준, 아이템은 가운데 기준으로 판정
      const cy = e.kind === 'obstacle' ? e.obj.y - e.hh : e.obj.y;
      const hit =
        e.obj.x + e.hw > pLeft && e.obj.x - e.hw < pRight && cy + e.hh > pTop && cy - e.hh < pBottom;
      if (!hit) continue;

      if (e.kind === 'item') {
        this.bonus += e.value;
        this.popText(`+${e.value}`, e.obj.x, e.obj.y);
        e.obj.destroy();
        this.entities.splice(i, 1);
      } else {
        this.die(e.reason);
        return;
      }
    }

    this.scoreText.setText(String(this.score));
  }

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

  private spawn() {
    const score = this.score;
    const pool = OBSTACLES.filter((o) => score >= o.from);
    const x = GAME_W + 60;
    const r = Math.random();

    if (score > 250 && r < 0.18) {
      // 두 개 연달아: 길게 날아야 해서 2단 점프가 필요할 수 있다
      this.addObstacle(Phaser.Utils.Array.GetRandom(pool), x);
      this.addObstacle(Phaser.Utils.Array.GetRandom(pool), x + 62);
      this.addItemArc(x + 31, 3);
    } else {
      this.addObstacle(Phaser.Utils.Array.GetRandom(pool), x);
      if (r < 0.55) this.addItemArc(x, r < 0.08 ? 1 : 3, r < 0.08);
    }

    // 착지할 시간 + 약간의 여유. 속도가 빨라질수록 간격도 넓힌다.
    const airTime = (2 * JUMP_V) / GRAVITY;
    const minGap = this.speed * airTime + 140;
    this.nextSpawnAt = this.distance + Phaser.Math.Between(minGap, minGap + 380);

    // 가끔 바닥에도 간식을 깔아둔다 (안 뛰어도 먹을 수 있는 보상)
    if (Math.random() < 0.35) {
      const mid = x + (this.nextSpawnAt - this.distance) / 2;
      this.addItem(Phaser.Utils.Array.GetRandom(ITEMS), mid, GROUND_Y - 30);
    }
  }

  private addObstacle(t: ObstacleType, x: number) {
    const obj = this.add.text(x, GROUND_Y + 4, t.emoji, txt({ fontSize: `${t.size}px` })).setOrigin(0.5, 1).setDepth(5);
    this.entities.push({ obj, kind: 'obstacle', hw: obj.width * 0.3, hh: obj.height * 0.36, value: 0, reason: t.reason });
  }

  /** 점프 궤적 위에 아이템을 아치 모양으로 */
  private addItemArc(x: number, count: number, star = false) {
    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) / 2) * 52;
      const lift = 150 - Math.abs(off) * 0.9;
      this.addItem(star ? STAR : Phaser.Utils.Array.GetRandom(ITEMS), x + off, GROUND_Y - 40 - lift);
    }
  }

  private addItem(t: { emoji: string; value: number }, x: number, y: number) {
    const obj = this.add.text(x, y, t.emoji, txt({ fontSize: '34px' })).setOrigin(0.5).setDepth(6);
    this.tweens.add({ targets: obj, y: y - 6, duration: 400, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    this.entities.push({ obj, kind: 'item', hw: 20, hh: 20, value: t.value, reason: '' });
  }

  private popText(text: string, x: number, y: number) {
    const t = this.add
      .text(x, y, text, txt({ fontFamily: UI_FONT, fontSize: '24px', fontStyle: '900', color: '#e8590c', stroke: '#ffffff', strokeThickness: 4 }))
      .setOrigin(0.5)
      .setDepth(15);
    this.tweens.add({ targets: t, y: y - 50, alpha: 0, duration: 500, onComplete: () => t.destroy() });
  }

  private die(reason: string) {
    this.dead = true;
    this.tweens.killTweensOf(this.player);
    this.player.anims.stop();
    this.player.setTexture('kid-hurt').setAngle(-8).setOrigin(0.5, 1).setScale(1 / TEX_SCALE);
    this.player.y = this.y + 4;
    this.tweens.add({ targets: this.player, y: this.player.y - 26, duration: 160, yoyo: true, ease: 'Quad.out' });
    this.popText('으앗!', PLAYER_X + 10, this.y - 100);
    this.cameras.main.shake(220, 0.012);
    navigator.vibrate?.(120);
    const score = this.score;
    this.scoreText.setText(String(score));
    this.time.delayedCall(700, () => {
      this.game.events.emit('gameover', { score, reason } satisfies GameOverEvent);
    });
  }
}
