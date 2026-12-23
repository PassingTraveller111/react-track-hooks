import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// Resolve the package's public entry names against the checkout while developing.
export const alias = [
    ...['core', 'browser', 'browser/declarative'].map(name => ({
        find: 'react-track-hooks/' + name, replacement: resolve('src', name, 'index.ts'),
    })).reverse(),
    { find: /^react-track-hooks$/, replacement: resolve('src/index.ts') },
]
export default defineConfig({
    root: resolve('examples'),
    resolve: { alias, dedupe: ['react', 'react-dom'] },
    server: { host: '127.0.0.1', fs: { allow: [resolve('examples'), resolve('src'), resolve('node_modules')] } },
})
