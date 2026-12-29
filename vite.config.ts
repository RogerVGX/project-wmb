import { defineConfig, transformWithEsbuild } from 'vite';
export default defineConfig({
 base: './',
 plugins: [{ name: 'shared-cts', enforce: 'pre', async transform(code, id) { if (id.endsWith('.cts')) return transformWithEsbuild(code, id, { loader: 'ts' }); } }],
 server: { strictPort: true },
 build: { outDir: 'dist' },
});
