import { defineConfig } from 'vite'
import { resolve } from 'node:path'
import { createReceiver } from './receiver.mjs'
import { prepareLegacy } from './legacy.mjs'

const legacy = prepareLegacy()

export default defineConfig({
    root: resolve('pilot'),
    resolve: { alias: { '@pilot/legacy': resolve(legacy, 'src/index.ts') }, dedupe: ['react', 'react-dom'] },
    server: { host: '127.0.0.1', fs: { allow: [legacy, resolve('pilot'), resolve('src'), resolve('node_modules')] } },
    plugins: [{
        name: 'pilot-loopback',
        configureServer(server) {
            let receiver = createReceiver()
            server.middlewares.use((req, res, next) => {
                if (req.url === '/track' || req.url === '/legacy') return receiver.handle(req, res)
                if (req.url !== '/__pilot/records') return next()
                if (req.method === 'DELETE') receiver = createReceiver()
                res.setHeader('Content-Type', 'application/json')
                res.setHeader('Cache-Control', 'no-store')
                res.end(JSON.stringify(receiver.written.slice(-100)))
            })
        },
    }],
})
