import { readFileSync } from 'node:fs'
import { evaluate } from './rollout.mjs'

const args = process.argv.slice(2)
const filename = args.find(arg => !arg.startsWith('--')) ?? 'docs/fixtures/rollout/pending.json'
const result = evaluate(JSON.parse(readFileSync(filename, 'utf8')))
console.log(JSON.stringify(result, null, 2))
if (args.includes('--require-ready') && result.decision !== 'READY_FOR_REVIEW') process.exitCode = 2
