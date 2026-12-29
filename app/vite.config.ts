import { defineConfig } from 'vite';
export default defineConfig({
  build: {
    target: 'chrome139', modulePreload: false, reportCompressedSize: false,
    // What is needed at the start stays in one file: in pieces it compresses worse and asks the server more often.
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'first', tags: ['$initial'] }] } } },
  },
});
