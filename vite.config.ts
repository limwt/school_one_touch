import { defineConfig } from 'vite';

// base './' 로 두면 GitHub Pages 하위 경로와 Capacitor(안드로이드 앱) 양쪽에서 그대로 동작한다.
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 2000 },
});
