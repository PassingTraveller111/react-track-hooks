import { expect, it, vi } from 'vitest'
import { createHandoff } from '../../pilot/comparison/handoff'

it('G4 only hands approved fields to the SDK, with no second writer or retry queue', async () => {
    const send = vi.fn()
    const diagnostic = vi.fn()
    const tracker = createHandoff('first', send, diagnostic)
    try {
        tracker.track('trial_click', { buttonId: 0, action: 1, pageViewId: 'spoof', private: 'DO_NOT_CAPTURE' })
        tracker.track('unknown', {})
        tracker.track('trial_click', { buttonId: { private: true } })
        tracker.track('trial_success', { requestId: 'R1' }, { destination: '/wrong' })
        tracker.beginPage('second')
        send.mockImplementationOnce(() => { throw Error('SDK not ready') })
        tracker.track('trial_success', { requestId: 'R2' })
        await tracker.flush()
        await tracker.retry(true)
        expect(send.mock.calls).toEqual([
            ['trial_click', { buttonId: 0, action: 1, pageViewId: 'first' }],
            ['trial_success', { requestId: 'R2', pageViewId: 'second' }],
        ])
        expect(diagnostic.mock.calls.map(([code]) => code).sort()).toEqual(['exhausted', 'rejected', 'rejected', 'rejected'])
        expect(fetch).not.toHaveBeenCalled()
    } finally { await tracker.destroy() }
})
