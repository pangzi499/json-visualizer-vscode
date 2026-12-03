import * as esbuild from 'esbuild';
import * as fs from 'node:fs';
import * as path from 'node:path';

const isWatch = process.argv.includes('--watch');

const copyJqWasmPlugin = {
  name: 'copy-jq-wasm',
  setup(build) {
    build.onEnd(() => {
      const srcDir = path.resolve('node_modules/jq-web');
      const outDir = path.resolve('dist');
      if (!fs.existsSync(srcDir)) return;
      fs.mkdirSync(outDir, { recursive: true });
      for (const file of fs.readdirSync(srcDir)) {
        if (file.endsWith('.wasm') || file === 'jq.wasm.js' || file === 'jq.js') {
          fs.copyFileSync(path.join(srcDir, file), path.join(outDir, file));
        }
      }
    });
  },
};

const ctx = await esbuild.context({
  entryPoints: ['src/extension/extension.ts'],
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'cjs',
  outfile: 'dist/extension.js',
  external: ['vscode'],
  minify: !isWatch,
  sourcemap: isWatch,
  plugins: [copyJqWasmPlugin],
});

if (isWatch) {
  await ctx.watch();
  console.log('[esbuild] Watching extension...');
} else {
  await ctx.rebuild();
  await ctx.dispose();
  console.log('[esbuild] Built extension.');
}
