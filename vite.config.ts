import { defineConfig } from 'vite-plus';

export default defineConfig({
  build: {
    outDir: 'dist/widget',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022',
    lib: {
      entry: 'src/main.ts',
      name: 'XeneonRadioWidget',
      formats: ['iife'],
      fileName: () => 'scripts/app.js',
      cssFileName: 'styles/style',
    },
  },
  lint: {
    ignorePatterns: ['dist/**', 'docs/**', '.specify/**', 'specs/**'],
  },
  fmt: {
    semi: true,
    singleQuote: true,
    ignorePatterns: [
      'dist/**',
      'docs/**',
      '.specify/**',
      'specs/**',
      'stations.json',
      '*.md',
      'src/template/index.html',
    ],
  },
});
