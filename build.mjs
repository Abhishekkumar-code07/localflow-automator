import * as esbuild from 'esbuild';
import { cp, mkdir, rm } from 'node:fs/promises';

const watch = process.argv.includes('--watch');

const options = {
  entryPoints: {
    'service-worker': 'src/background/service-worker.ts',
    offscreen: 'src/offscreen/offscreen.ts',
    popup: 'src/popup/popup.ts',
    mic: 'src/popup/mic.ts',
  },
  outdir: 'dist',
  bundle: true,
  format: 'esm',
  target: 'chrome116',
  logLevel: 'info',
};

async function copyStatic() {
  await cp('public', 'dist', { recursive: true });
  await cp('src/offscreen/offscreen.html', 'dist/offscreen.html');
  await cp('src/popup/popup.html', 'dist/popup.html');
  await cp('src/popup/popup.css', 'dist/popup.css');
  await cp('src/popup/mic.html', 'dist/mic.html');
}

await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
await copyStatic();

if (watch) {
  // Only TypeScript is watched. Restart the command after editing HTML, CSS or the manifest.
  const context = await esbuild.context(options);
  await context.watch();
} else {
  await esbuild.build(options);
}
