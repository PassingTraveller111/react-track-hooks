import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { createReceiver } from './receiver.mjs'
import { compareMarkup, csv, reconcile } from './reconcile.mjs'
import { baseline } from './legacy.mjs'

const legacy = process.argv.includes('--baseline')
const commit = legacy ? baseline : 'HEAD'
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const runId = (legacy ? 'legacy-' : 'current-') + new Date().toISOString().replaceAll(':', '-')
const output = resolve('.pilot', runId)
const frozenExpected = readFileSync('docs/fixtures/pilot/expected.jsonl', 'utf8')
const cwd = legacy ? mkdtempSync(join(tmpdir(), 'track-baseline-')) : process.cwd()
const read = path => readFileSync(join(cwd, path))
const json = (path, value) => writeFileSync(join(output, path), JSON.stringify(value, null, 2) + '\n')
const run = {
    runId, commit: git('rev-parse', commit), dirty: !legacy && !!git('status', '--porcelain'),
    node: process.version, npm: execFileSync('npm', ['-v'], { encoding: 'utf8' }).trim(),
    platform: process.platform, arch: process.arch, checks: {},
}
mkdirSync(output, { recursive: true })
console.log(output)

function fingerprint(directory) {
    const hash = createHash('sha256')
    const files = readdirSync(join(cwd, directory), { recursive: true })
        .filter(file => /\.(?:tsx?|jsx?|mjs|css|html)$/.test(file)).sort()
    for (const file of files) hash.update(file).update(read(join(directory, file)))
    return hash.digest('hex')
}

function check(...args) {
    const child = spawnSync('npm', args, {
        cwd, stdio: 'inherit', timeout: 180000,
        env: { ...process.env, PILOT_OUTPUT: output, PILOT_LEGACY: legacy ? '1' : '' },
    })
    run.checks['npm ' + args.join(' ')] = child.status ?? child.signal
    if (child.status !== 0) throw child.error ?? new Error('npm ' + args.join(' ') + ' failed')
}

// Replay the serialized requests over loopback after the virtual clock stops.
// These are functional checks, so HTTP wall time is deliberately excluded.
async function record(mode) {
    const raw = JSON.parse(readFileSync(join(output, mode + '.json')))
    const { seed, scenarios, expected, captured, attempts } = raw
    if (expected.map(row => JSON.stringify(row)).join('\n') + '\n' !== frozenExpected) {
        throw new Error(mode + ' changed the frozen pilot expectations. Check docs/fixtures/pilot/expected.jsonl')
    }
    const receiver = createReceiver()
    const server = createServer(receiver.handle)
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
    try {
        for (const { caseId, body, destination, offline } of attempts) {
            if (offline) continue
            const result = await fetch('http://127.0.0.1:' + server.address().port + destination, {
                method: 'POST', headers: { 'x-case-id': caseId, 'content-type': 'application/json' },
                body: JSON.stringify(body),
            })
            if (!result.ok) throw new Error('unexpected HTTP ' + result.status)
        }
    } finally {
        server.close()
    }
    const { requests, received, written } = receiver
    mkdirSync(join(output, mode))
    for (const [name, rows] of Object.entries({ expected, captured, attempts, requests, received, written })) {
        writeFileSync(join(output, mode, name + '.jsonl'), rows.map(r => JSON.stringify(r)).join('\n') + '\n')
    }
    const compared = mode === 'html' ? compareMarkup(written, raw.actions) : written
    if (mode === 'html') {
        json('html/actions.json', raw.actions)
        json('html/compared.json', compared)
    }
    const diff = reconcile(expected, compared)
    writeFileSync(join(output, mode, 'diff.csv'), csv(diff))
    json('inputs.json', { seed, scenarios, batchSize: 2, batchInterval: 5000, enableBatch: ['T1'],
        threshold: 0.5, requiredVisibleMs: 1000, minStayMs: 2000 })
    run[mode] = { expected: expected.length, captured: captured.length, attempts: attempts.length,
        requests: requests.length, received: received.length, written: written.length, differences: diff.length }
    console.log(mode, run[mode])
    if (!legacy && !['manual', 'compat'].includes(mode) && diff.length) throw new Error(mode + ' receiver mismatch')
    rmSync(join(output, mode + '.json'))
}

try {
    if (legacy) {
        const archive = execFileSync('git', ['archive', commit, 'src', 'package.json', 'package-lock.json',
            'tsconfig.json', 'vitest.config.ts', 'rollup.config.js'])
        execFileSync('tar', ['-xf', '-'], { cwd, input: archive })
        cpSync('docs/fixtures/legacy-probes.tsx', join(cwd, 'docs/fixtures/legacy-probes.test.tsx'))
        cpSync('pilot', join(cwd, 'pilot'), { recursive: true })
        check('ci', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline',
            '--registry=https://registry.npmjs.org', '--replace-registry-host=always')
    }
    const lock = JSON.parse(read('package-lock.json'))
    run.sourceSHA256 = fingerprint('src')
    run.pilotSHA256 = fingerprint('pilot')
    run.version = JSON.parse(read('package.json')).version
    run.lockVersion = lock.version
    run.lockSHA256 = createHash('sha256').update(read('package-lock.json')).digest('hex')
    run.reactVersion = lock.packages['node_modules/react'].version
    for (const name of ['vitest', 'jsdom']) run[name] = lock.packages['node_modules/' + name].version
    check('run', 'typecheck')
    check('test', '--', 'src/__tests__', '--silent')
    if (legacy) check('test', '--', 'docs/fixtures/legacy-probes.test.tsx', '--silent')
    check('run', 'build', ...(legacy ? ['--', '--forceExit'] : []))
    const esm = read('dist/index.esm.js')
    run.esm = { bytes: esm.length, gzip9: gzipSync(esm, { level: 9 }).length }
    check('test', '--', 'pilot', '--silent')
    await record('manual')
    await record('hooks')
    if (!legacy) for (const mode of ['browser', 'compat', 'react', 'html']) await record(mode)
} finally {
    json('run.json', run)
    if (legacy) rmSync(cwd, { recursive: true, force: true })
}
