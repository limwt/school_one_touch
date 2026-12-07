import Phaser from 'phaser';
import { GAME_H, GAME_W, RENDER_SCALE, RunnerScene } from './game/RunnerScene';
import { startApp } from './ui/app';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_W * RENDER_SCALE,
  height: GAME_H * RENDER_SCALE,
  backgroundColor: '#f4ecd8',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [RunnerScene],
});

startApp(game);

// 개발 중 콘솔에서 게임 상태를 들여다보기 위한 핸들 (배포 빌드에는 들어가지 않는다)
if (import.meta.env.DEV) (window as unknown as { __game: Phaser.Game }).__game = game;
