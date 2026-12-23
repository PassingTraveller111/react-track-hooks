import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'

export const baseline = '8f75e7eb21ffc2f3a65838c510412d009092b278'

// Only the interactive pilot and its production build resolve this alias.
// Keep the pinned source outside the published package, sharing the host React.
export function prepareLegacy() {
    const root = resolve('.pilot')
    mkdirSync(root, { recursive: true })
    const directory = mkdtempSync(resolve(root, 'pinned-'))
    process.once('exit', () => rmSync(directory, { recursive: true, force: true }))
    const input = execFileSync('git', ['archive', baseline, 'src'])
    execFileSync('tar', ['-xf', '-', '-C', directory], { input })
    return directory
}
