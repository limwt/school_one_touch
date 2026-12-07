import type Phaser from 'phaser';

/**
 * 주인공: 큰 머리 2등신 학생 (교복 + 주황 책가방 + 빨간 운동화).
 * 이미지 파일 없이 코드로 그려서 텍스처로 굽는다. 프레임 = 달리기 3장 + 점프 + 넘어짐.
 * 고해상도 화면에서도 선명하도록 TEX_SCALE 배로 크게 그리고, 스프라이트는 1/TEX_SCALE 로 줄여 쓴다.
 */
export const TEX_SCALE = 2;
const W = 64;
const H = 84;

const C = {
  skin: 0xffe1c7,
  skinShade: 0xf2c4a2,
  hair: 0x3b2a22,
  hairHi: 0x5c4236,
  navy: 0x2f3f70,
  navyDark: 0x223056,
  white: 0xffffff,
  ribbon: 0xff5a5f,
  bag: 0xffa94d,
  bagDark: 0xe8790c,
  shoe: 0xff6b6b,
  shoeSole: 0xffffff,
  eye: 0x2d2a3a,
  mouth: 0x9c3d3d,
  blush: 0xff8fa3,
};

type Pt = [number, number];
type Face = 'happy' | 'open' | 'hurt';

interface Pose {
  /** 앞다리/뒷다리 발 위치 */
  front: Pt;
  back: Pt;
  /** 앞팔/뒷팔 손 위치 (상체 기준, bob 적용 전) */
  handF: Pt;
  handB: Pt;
  /** 상체 위아래 흔들림 */
  bob: number;
  face: Face;
}

export const KID_FRAMES: Record<string, Pose> = {
  'kid-run0': { front: [45, 77], back: [21, 73], handF: [27, 58], handB: [45, 55], bob: 0, face: 'happy' },
  'kid-run1': { front: [37, 79], back: [30, 79], handF: [39, 60], handB: [30, 60], bob: -2.5, face: 'happy' },
  'kid-run2': { front: [24, 73], back: [43, 77], handF: [45, 55], handB: [27, 58], bob: 0, face: 'happy' },
  'kid-jump': { front: [42, 71], back: [27, 69], handF: [55, 45], handB: [16, 47], bob: -1, face: 'open' },
  'kid-hurt': { front: [46, 79], back: [22, 79], handF: [57, 49], handB: [11, 50], bob: 1, face: 'hurt' },
};

export function createKidTextures(scene: Phaser.Scene) {
  for (const [key, pose] of Object.entries(KID_FRAMES)) {
    if (scene.textures.exists(key)) continue;
    const g = scene.make.graphics({}, false);
    drawKid(g, pose);
    g.generateTexture(key, W * TEX_SCALE, H * TEX_SCALE);
    g.destroy();
  }
}

function drawKid(g: Phaser.GameObjects.Graphics, p: Pose) {
  const s = TEX_SCALE;
  const circle = (x: number, y: number, r: number, c: number, a = 1) => g.fillStyle(c, a).fillCircle(x * s, y * s, r * s);
  const ellipse = (x: number, y: number, w: number, h: number, c: number, a = 1) =>
    g.fillStyle(c, a).fillEllipse(x * s, y * s, w * s, h * s);
  const rrect = (x: number, y: number, w: number, h: number, r: number, c: number) =>
    g.fillStyle(c).fillRoundedRect(x * s, y * s, w * s, h * s, r * s);
  const tri = (a: Pt, b: Pt, d: Pt, c: number) => g.fillStyle(c).fillTriangle(a[0] * s, a[1] * s, b[0] * s, b[1] * s, d[0] * s, d[1] * s);
  /** 끝이 둥근 팔다리 */
  const limb = (a: Pt, b: Pt, w: number, c: number) => {
    g.lineStyle(w * s, c).lineBetween(a[0] * s, a[1] * s, b[0] * s, b[1] * s);
    circle(a[0], a[1], w / 2, c);
    circle(b[0], b[1], w / 2, c);
  };
  const up = (pt: Pt): Pt => [pt[0], pt[1] + p.bob];

  const hipF: Pt = [36, 63];
  const hipB: Pt = [30, 63];
  const shoulderF = up([38, 51]);
  const shoulderB = up([29, 51]);

  const leg = (hip: Pt, foot: Pt, skin: number) => {
    limb(hip, foot, 6, skin);
    circle(foot[0], foot[1] - 2, 3.4, C.white); // 양말
    ellipse(foot[0] + 3, foot[1] + 0.5, 13, 7.5, C.shoe); // 운동화
    ellipse(foot[0] + 3, foot[1] + 3, 13, 2.4, C.shoeSole);
  };

  // 뒤쪽부터 그린다: 뒷팔 → 뒷다리 → 가방 → 앞다리 → 몸통 → 앞팔 → 머리
  limb(shoulderB, up(p.handB), 5.5, C.navyDark);
  circle(...up(p.handB), 3.2, C.skinShade);
  leg(hipB, p.back, C.skinShade);

  rrect(13, 44 + p.bob, 13, 19, 5, C.bag);
  rrect(13, 44 + p.bob, 13, 7, 4, C.bagDark);
  circle(19.5, 54 + p.bob, 1.6, C.white);

  leg(hipF, p.front, C.skin);

  // 교복 상의 + 흰 깃 + 빨간 리본
  rrect(23, 45 + p.bob, 22, 21, 8, C.navy);
  tri(up([27.5, 45]), up([40.5, 45]), up([34, 53]), C.white);
  tri(up([30, 50]), up([30, 56.5]), up([34, 53.2]), C.ribbon);
  tri(up([38, 50]), up([38, 56.5]), up([34, 53.2]), C.ribbon);
  circle(34, 53.2 + p.bob, 1.8, C.ribbon);
  g.lineStyle(1.4 * s, C.navyDark).lineBetween(26 * s, (46 + p.bob) * s, 26 * s, (62 + p.bob) * s); // 가방끈

  limb(shoulderF, up(p.handF), 5.5, C.navy);
  circle(...up(p.handF), 3.2, C.skin);

  drawHead(g, p, circle, ellipse, tri);
}

function drawHead(
  g: Phaser.GameObjects.Graphics,
  p: Pose,
  circle: (x: number, y: number, r: number, c: number, a?: number) => unknown,
  ellipse: (x: number, y: number, w: number, h: number, c: number, a?: number) => unknown,
  tri: (a: Pt, b: Pt, d: Pt, c: number) => unknown,
) {
  const s = TEX_SCALE;
  const b = p.bob;

  circle(34, 27 + b, 22, C.hair); // 뒷머리
  ellipse(37, 31 + b, 36, 34, C.skin); // 얼굴
  ellipse(36, 15 + b, 37, 15, C.hair); // 앞머리
  tri([39, 13 + b], [47, 13 + b], [44, 21 + b], C.hair); // 삐친 앞머리
  tri([27, 13 + b], [34, 13 + b], [29, 20 + b], C.hair);
  ellipse(28, 11 + b, 10, 4, C.hairHi, 0.9); // 머리 윤기
  tri([31, 7 + b], [38, 1 + b], [37, 8 + b], C.hair); // 바보털

  ellipse(37, 39 + b, 7, 3.6, C.blush, 0.55);
  ellipse(51.5, 39 + b, 6, 3.4, C.blush, 0.55);

  const eyes: Pt[] = [[39, 31 + b], [49, 31 + b]];
  if (p.face === 'hurt') {
    // >  < 눈
    g.lineStyle(1.8 * s, C.eye);
    const [l, r] = eyes;
    g.lineBetween((l[0] - 2.5) * s, (l[1] - 2.6) * s, (l[0] + 2.2) * s, l[1] * s);
    g.lineBetween((l[0] + 2.2) * s, l[1] * s, (l[0] - 2.5) * s, (l[1] + 2.6) * s);
    g.lineBetween((r[0] + 2.5) * s, (r[1] - 2.6) * s, (r[0] - 2.2) * s, r[1] * s);
    g.lineBetween((r[0] - 2.2) * s, r[1] * s, (r[0] + 2.5) * s, (r[1] + 2.6) * s);
    ellipse(45, 40 + b, 4.5, 4, C.mouth);
    return;
  }

  for (const [x, y] of eyes) {
    ellipse(x, y, 5.2, 7.4, C.eye);
    circle(x + 1, y - 1.8, 1.4, C.white);
    circle(x - 1, y + 1.8, 0.7, C.white);
  }

  if (p.face === 'open') {
    ellipse(45, 39.5 + b, 5.5, 5, C.mouth);
    ellipse(45, 41 + b, 3.4, 1.8, 0xff9a9a);
  } else {
    g.lineStyle(1.6 * s, C.mouth);
    g.beginPath();
    g.arc(45 * s, 37.4 * s + b * s, 2.8 * s, 0.25, Math.PI - 0.25);
    g.strokePath();
  }
}
