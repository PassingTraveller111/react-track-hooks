import { afterEach, expect, it, vi } from 'vitest'
import { TrackType } from '../types'
import { resetTrackGlobalConfig, setTrackGlobalConfig } from '../track/config'
import { getFailedTracks, retryFailedTracks } from '../track/core/retryTrack'
import { DestroyBatchTracker, InitBatchTracker, processBatchQueue } from '../track/core/sendBatchTrack'
import { sendTrack } from '../track/core/sendTrack'

const calls = () => vi.mocked(fetch).mock.calls.map(([url, init]) => [url, JSON.parse(String(init?.body))])
const track = (eventName: string) => ({ eventName, type: TrackType.CUSTOM, id: 'same-business-id' })

afterEach(() => {
    resetTrackGlobalConfig()
    DestroyBatchTracker()
    history.replaceState({}, '', '/')
})

it('T1: preserves the original flat single and batch wire formats when options override global settings', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(10)
    setTrackGlobalConfig({ enableBatch: false })
    const context = { eventId: expect.any(String), timestamp: 10, url: location.href,
        referrer: document.referrer, userAgent: navigator.userAgent }
    await sendTrack(track('A'), { enableBatch: true, batchTrackUrl: '/a' })
    await sendTrack(track('S'), { trackUrl: '/s' })
    history.pushState({}, '', '/elsewhere')
    vi.setSystemTime(100)
    setTrackGlobalConfig({ batchTrackUrl: '/new', enableBatch: true })
    await processBatchQueue({ batchTrackUrl: '/wrong' })
    expect(calls()).toEqual([
        ['/s', { ...track('S'), ...context }],
        ['/a', { tracks: [{ ...track('A'), ...context }] }],
    ])
})

it('T2: restores original destinations and protocols after reload, keeping business IDs separate', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 503 }))
    const url = location.href
    await sendTrack(track('A'), { batchTrackUrl: '/a' })
    await sendTrack(track('B'), { batchTrackUrl: '/b' })
    await sendTrack(track('C'), { enableBatch: false, trackUrl: '/c' })
    await processBatchQueue()
    const initial = calls()
    expect(getFailedTracks()).toHaveLength(3)
    resetTrackGlobalConfig()
    history.pushState({}, '', '/next')
    setTrackGlobalConfig({ trackUrl: '/wrong', batchTrackUrl: '/wrong' })
    vi.mocked(fetch).mockClear().mockResolvedValue(new Response(null, { status: 200 }))
    await retryFailedTracks(true)
    expect(calls()).toHaveLength(3)
    for (const [destination, body] of calls()) {
        const original = initial.find(([path]) => path === destination)![1]
        const event = body.tracks?.[0] ?? body
        expect(event).toEqual({ ...(original.tracks?.[0] ?? original), retryTime: expect.any(Number), retryCount: 1 })
        expect(event.url).toBe(url)
        expect(event.id).toBe('same-business-id')
        expect(event.eventId).toBeTruthy()
        expect(event.eventId).not.toBe(event.id)
        expect(!!body.tracks).toBe(destination !== '/c')
    }
    expect(getFailedTracks()).toEqual([])
})

it('T3: confirming A cannot erase a concurrent first failure of B with the same business id', async () => {
    const failed = new Response(null, { status: 503 })
    setTrackGlobalConfig({ enableBatch: false })
    vi.mocked(fetch).mockResolvedValueOnce(failed)
    await sendTrack(track('A'))
    let confirm!: (response: Response) => void
    vi.mocked(fetch).mockImplementationOnce(() => new Promise(resolve => { confirm = resolve }))
    const retry = retryFailedTracks(true)
    await retryFailedTracks(true)
    vi.mocked(fetch).mockResolvedValueOnce(failed)
    await sendTrack(track('B'))
    expect(getFailedTracks()).toHaveLength(2)
    confirm(new Response(null))
    await retry
    expect(getFailedTracks().map(row => row.eventName)).toEqual(['B'])
    await retryFailedTracks(true)
    expect(getFailedTracks()).toEqual([])
})

it('T4: the global switch blocks local overrides, forced retries, timers and visibility flushes', async () => {
    vi.useFakeTimers()
    InitBatchTracker({})
    vi.mocked(fetch).mockRejectedValueOnce(new Error('offline'))
    await sendTrack(track('failed'), { enableBatch: false })
    await sendTrack(track('queued'))
    setTrackGlobalConfig({ enable: false })
    vi.mocked(fetch).mockClear()
    await sendTrack(track('override'), { enableBatch: false, enable: true })
    await retryFailedTracks(true)
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(6000)
    expect(fetch).not.toHaveBeenCalled()
    expect(getFailedTracks()).toHaveLength(1)
    setTrackGlobalConfig({ enable: true, batchTrackUrl: '/changed' })
    await processBatchQueue()
    await retryFailedTracks(true)
    expect(calls().map(([url]) => url)).toEqual(['/api/track/batch', '/api/track'])
})

it('stops the old batch timers on teardown, and resumes accepted events when initialized again', async () => {
    vi.useFakeTimers()
    InitBatchTracker({})
    await sendTrack(track('A'))
    DestroyBatchTracker()
    await vi.advanceTimersByTimeAsync(6000)
    expect(fetch).not.toHaveBeenCalled()
    InitBatchTracker({})
    await vi.advanceTimersByTimeAsync(5000)
    expect(fetch).toHaveBeenCalledTimes(1)
})
