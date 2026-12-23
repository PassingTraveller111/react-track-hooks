// 仅在 8f75e7e 的临时副本中运行。断言记录旧行为，目标行为见评估方案。
import { act, cleanup, render, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { MockIntersectionObserver } from '../../src/__tests__/setup'
import { resetTrackGlobalConfig, setTrackGlobalConfig } from '../../src/track/config'
import { DestroyBatchTracker } from '../../src/track/core/sendBatchTrack'
import { sendTrack } from '../../src/track/core/sendTrack'
import { useTrackExposure } from '../../src/track/hooks/useTrackExposure'
import { useTrackPageStay } from '../../src/track/hooks/useTrackPageStay'
import { TrackType } from '../../src/types'

function visibility(value: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value })
  document.dispatchEvent(new Event('visibilitychange'))
}

function requests() {
  return vi.mocked(fetch).mock.calls.map(([url, init]) => ({
    url, body: JSON.parse(String(init?.body)),
  }))
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(0)
  resetTrackGlobalConfig()
  setTrackGlobalConfig({ enableBatch: false })
  visibility('visible')
})

afterEach(() => {
  cleanup()
  DestroyBatchTracker()
  resetTrackGlobalConfig()
  vi.clearAllTimers()
  vi.useRealTimers()
})

it('E1 · 阈值 50%，模拟首次相交仅 10%', () => {
  function Card() {
    const ref = useTrackExposure<HTMLDivElement>('card_exposure', {}, { exposureThreshold: 0.5 })
    return <div ref={ref} />
  }
  const { container } = render(<Card />)
  const target = container.firstElementChild!
  act(() => MockIntersectionObserver.instances[0].trigger([
    { isIntersecting: true, intersectionRatio: 0.1, target },
  ]))
  expect(requests().map(r => r.body.intersectionRatio)).toEqual([0.1])
})

it('S1 · 活跃三秒，切到后台后立即卸载', () => {
  const { unmount } = renderHook(() => useTrackPageStay('page_stay'))
  act(() => {
    vi.advanceTimersByTime(3000)
    window.dispatchEvent(new Event('mousedown'))
    visibility('hidden')
  })
  unmount()
  expect(requests().map(r => r.body.stayTime)).toEqual([3000, 3000])
})

it('T1 · 批量阈值为两条，事件 A 和 B 分别指定不同地址', async () => {
  setTrackGlobalConfig({ enableBatch: true, batchConfig: { batchSize: 2 } })
  await sendTrack({ eventName: 'A', type: TrackType.CUSTOM }, { batchTrackUrl: '/a' })
  await sendTrack({ eventName: 'B', type: TrackType.CUSTOM }, { batchTrackUrl: '/b' })
  await vi.advanceTimersByTimeAsync(6000)
  expect(requests().map(r => [r.url, r.body.tracks.map((e: { eventName: string }) => e.eventName)]))
    .toEqual([['/b', ['A', 'B']]])
})
