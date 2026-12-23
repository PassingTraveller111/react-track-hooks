import { execFileSync } from 'node:child_process'
import { copyFileSync, symlinkSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// Check the publishable tarball in an empty consumer, outside this repo's dependency tree.
const cwd = mkdtempSync(join(tmpdir(), 'track-consumer-'))
try {
    const [tarball] = JSON.parse(execFileSync('npm', ['pack', '--json', '--ignore-scripts',
        '--pack-destination', cwd, '--cache', join(cwd, 'cache')], { encoding: 'utf8' }))
    const pkg = join(cwd, 'node_modules/react-track-hooks')
    mkdirSync(pkg, { recursive: true })
    execFileSync('tar', ['-xzf', tarball.filename, '--strip-components=1', '-C', pkg], { cwd })
    execFileSync(process.execPath, ['--input-type=module', '-e', `
        import { createRequire } from 'node:module'
        import assert from 'node:assert/strict'
        import { createTracker } from 'react-track-hooks/core'
        import { createBrowserTracker } from 'react-track-hooks/browser'
        import { enableDeclarativeTracking } from 'react-track-hooks/browser/declarative'
        const require = createRequire(import.meta.url)
        assert.throws(() => require.resolve('react'), { code: 'MODULE_NOT_FOUND' })
        assert.equal(typeof enableDeclarativeTracking, 'function')
        assert.equal(typeof require('react-track-hooks/browser/declarative').enableDeclarativeTracking, 'function')
        assert.equal('enableDeclarativeTracking' in require('react-track-hooks/browser'), false)
        for (const factory of [createBrowserTracker, require('react-track-hooks/browser').createBrowserTracker]) {
            assert.equal(typeof factory, 'function')
            assert.throws(() => factory({ trackUrl: '/test' }), /requires a browser/)
        }
        for (const factory of [createTracker, require('react-track-hooks/core').createTracker]) {
            const calls = []
            const tracker = factory({ trackUrl: '/test' }, { transport: async r => { calls.push(r) } })
            assert.ok(tracker.track('A').accepted)
            await tracker.flush()
            assert.equal(calls[0].destination, '/test')
        }
    `], { cwd, stdio: 'inherit' })
    writeFileSync(join(cwd, 'consumer.mts'), `
        import { createTracker, type TrackResult } from 'react-track-hooks/core'
        const tracker = createTracker({ trackUrl: '/test' }, { transport: async ({ body }) => { JSON.parse(body) } })
        import { createBrowserTracker, type BrowserTracker } from 'react-track-hooks/browser'
        const browser: BrowserTracker = createBrowserTracker({ trackUrl: '/test' })
        browser.exposure.observe(document.body, {
            eventName: 'card', exposureKey: 'K', scope: 'page', duration: 1000,
        })
        browser.stay.observe({ eventName: 'stay' })
        import { enableDeclarativeTracking, type DeclarativeOptions } from 'react-track-hooks/browser/declarative'
        const options: DeclarativeOptions = { root: document, click: true, exposure: true }
        const dispose: () => void = enableDeclarativeTracking(browser, options)
        // @ts-expect-error at least one collector must be explicitly enabled
        enableDeclarativeTracking(browser, { root: document })
        dispose()
        const result: TrackResult = tracker.track('A')
    `)
    execFileSync(resolve('node_modules/.bin/tsc'), ['--noEmit', '--strict', '--target', 'ES2020',
        '--module', 'NodeNext', 'consumer.mts'], { cwd, stdio: 'inherit' })
    // Only now give the temporary project a React host. Both root formats must
    // render on the server without listeners or a client tracker being created.
    for (const peer of ['react', 'react-dom', '@types']) {
        symlinkSync(resolve('node_modules', peer), join(cwd, 'node_modules', peer), 'dir')
    }
    copyFileSync('pilot/consumer.tsx', join(cwd, 'consumer.tsx'))
    execFileSync(resolve('node_modules/.bin/tsc'), ['--noEmit', '--strict', '--target', 'ES2020',
        '--module', 'NodeNext', '--jsx', 'react-jsx', 'consumer.tsx'], { cwd, stdio: 'inherit' })
    execFileSync(process.execPath, ['--input-type=module', '-e', `
        import { createRequire } from 'node:module'
        import assert from 'node:assert/strict'
        import React from 'react'
        import { renderToString } from 'react-dom/server'
        import * as root from 'react-track-hooks'
        import * as esm from 'react-track-hooks/dist/index.esm.js'
        const cjs = createRequire(import.meta.url)('react-track-hooks')
        assert.equal(root.TrackerProvider, cjs.TrackerProvider)
        for (const api of [esm, cjs]) {
            assert.equal(typeof api.useTracker, 'function')
            function Page() {
                const ref = api.useTrackExposure('legacy')
                api.useTrackPageStay('stay')
                api.useTrackInit({ trackUrl: '/test' })
                return React.createElement('div', { ref }, 'ready')
            }
            assert.equal(renderToString(React.createElement(Page)), '<div>ready</div>')
        }
    `], { cwd, stdio: 'inherit' })
    console.log('Packed Core, Browser and declarative entry without React, legacy + modern TSX, ESM/CJS and React SSR passed')
} finally {
    rmSync(cwd, { recursive: true, force: true })
}
