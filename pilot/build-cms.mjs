import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { build } from 'vite'

// Inline the JS and CSS so the example can be served as one file or opened offline.
const [bundle] = await build({
    configFile: false, logLevel: 'error',
    build: { write: false, lib: { entry: 'pilot/cms/demo.ts', formats: ['iife'], name: 'CMSDemo' } },
})
const script = bundle.output.find(file => file.type === 'chunk')
if (Object.keys(script.modules).some(path => /node_modules\/react(-dom)?\//.test(path))) throw new Error('CMS build loaded React')
const read = file => readFileSync('pilot/cms/' + file, 'utf8')
const html = read('index.html')
    .replace('<link rel="stylesheet" href="./style.css">', () => '<style>' + read('style.css') + '</style>')
    .replace('<script type="module" src="./demo.ts"></script>', () => '<script>' + script.code + '</script>')
mkdirSync('.pilot/cms', { recursive: true })
writeFileSync('.pilot/cms/index.html', html)
console.log('Standalone CMS demo: .pilot/cms/index.html')
