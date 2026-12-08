import { execSync } from 'node:child_process';
import { defineConfig, type Plugin } from 'vite';

// 빌드마다 바뀌는 버전 (커밋 앞 7자리 + 시각). 폰 브라우저가 예전 화면을 붙잡고 있을 때 새 버전을 알아채는 데 쓴다.
function buildId(): string {
  let sha = 'dev';
  try {
    sha = execSync('git rev-parse --short HEAD').toString().trim();
  } catch {}
  const t = new Date(Date.now() + 9 * 3600_000).toISOString().slice(5, 16).replace(/[-T:]/g, ''); // KST MMDDHHmm
  return `${sha}-${t}`;
}
const BUILD_ID = buildId();

/** dist/version.json 을 같이 만든다 */
const versionFile = (): Plugin => ({
  name: 'version-file',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ id: BUILD_ID }) });
  },
});

// base './' 로 두면 GitHub Pages 하위 경로와 Capacitor(안드로이드 앱) 양쪽에서 그대로 동작한다.
export default defineConfig({
  base: './',
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  plugins: [versionFile()],
  build: { chunkSizeWarningLimit: 2000 },
});
