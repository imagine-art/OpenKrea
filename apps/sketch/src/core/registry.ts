import type { AppModule } from './types.ts'

const found = import.meta.glob<AppModule>('../modules/*/index.tsx', { eager: true, import: 'default' })

export const modules: AppModule[] = Object.keys(found)
  .sort()
  .map((path) => found[path])
