import { defineConfig } from 'vite';
export default defineConfig({
  build: { target: 'chrome139', modulePreload: false, reportCompressedSize: false },
});
