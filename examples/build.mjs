import { build } from 'vite'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { alias } from './vite.config.mjs'

// Inline JS, CSS and vector art for a static host or file://. No runtime CDN.
for (const [page, entry, output] of [
    ['index.html', 'react/main.tsx', 'dist'],
    ['html/index.html', 'html/main.ts', 'dist/html'],
]) {
    const [part] = await build({
        configFile: false, logLevel: 'error', resolve: { alias },
        define: { 'process.env.NODE_ENV': JSON.stringify('production') },
        build: { write: false, lib: { entry: 'examples/' + entry, formats: ['iife'], name: 'TrackDemo' } },
    })
    const js = part.output.find(f => f.type === 'chunk')
    const css = part.output.find(f => f.fileName.endsWith('.css'))
    if (entry.startsWith('html/') && Object.keys(js.modules).some(name => /node_modules\/react(-dom)?\//.test(name))) {
        throw Error('Native example imported React')
    }
    const template = readFileSync('examples/' + page, 'utf8')
    const html = template.replace('</head>', () => '<style>' + css.source + '</style></head>')
        .replace(/<script type="module"[^>]+><\/script>/, () =>
            '<script>' + js.code.replace(/<\/script/gi, '<\\/script') + '</script>')
    mkdirSync('examples/' + output, { recursive: true })
    writeFileSync('examples/' + output + '/index.html', html)
    console.log('Built examples/' + output + '/index.html')
}
