import { resolve } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  // Isolate the scan editor's keyboard shortcuts, canvas and global PCUI styles.
  build: { rolldownOptions: { input: ['index.html', 'scan.html'] } },
  css: {
    preprocessorOptions: {
      scss: { loadPaths: [resolve('node_modules/@playcanvas/pcui/dist')] },
    },
  },
})
