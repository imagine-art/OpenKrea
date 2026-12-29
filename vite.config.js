import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { defineConfig, normalizePath } from 'vite'

// Vite reads one file at a time, so it cannot tell that a name in an import or
// export list is only a type. SuperSplat's own build uses the full compiler for that.
function scanEditorTypes() {
  const src = resolve('vendor/supersplat/src')
  const code = readdirSync(src, { recursive: true }).filter((file) => file.endsWith('.ts'))
    .map((file) => readFileSync(join(src, file), 'utf8')).join('\n')
  const names = (pattern) => new Set([...code.matchAll(pattern)].map((match) => match[1]))
  const values = names(/^\s*(?:export )?(?:default )?(?:abstract )?(?:async )?(?:class|const|let|function|enum)\s+(\w+)/gm)
  const types = new Set([...names(/^\s*(?:export )?(?:type|interface)\s+(\w+)/gm)].filter((name) => !values.has(name)))
  // Vite writes module ids with forward slashes, also on Windows.
  const folder = normalizePath(src) + '/'
  return {
    name: 'scan-editor-types',
    enforce: 'pre',
    transform(text, id) {
      if (!id.startsWith(folder) || !id.endsWith('.ts')) return
      // Only the editor's own files: a package may export a class under the same name.
      const marked = text.replace(/^((?:import|export)\s*\{)([^}]*)\}(?!\s*from\s*['"][^.])/gm, (all, start, list) =>
        start + list.replace(/(^|,)(\s*)(?!type\s)(\w+)/g, (item, comma, space, name) =>
          types.has(name) ? comma + space + 'type ' + name : item) + '}')
      return { code: marked, map: null }
    },
  }
}

export default defineConfig({
  plugins: [scanEditorTypes()],
  // Keep both embedded editors' keyboard shortcuts and global styles isolated.
  build: {
    rolldownOptions: {
      input: {
        studio: resolve('index.html'),
        layers: resolve('minipaint/index.html'),
        scan: resolve('scan.html'),
      },
    },
  },
  worker: { format: 'es' },
  css: {
    preprocessorOptions: {
      scss: { loadPaths: [resolve('node_modules/@playcanvas/pcui/dist')] },
    },
  },
})
