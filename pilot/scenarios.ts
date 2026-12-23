// 时间、动作和应报行由脚本给定，不从采集结果反推。每个场景都从 /pilot、0 ms 开始。
export const seed = 42
export const pageViewId = 'visit-' + seed
export const button = { buttonId: 'trial', position: 'hero' }
export const card = (id: string) => ({ cardId: id, position: 1, exposureKey: 'recommend/' + id })

type Action = 'click' | 'failure' | 'success' | 'unrelated' | 'scroll' | 'hide' | 'show'
    | 'swap' | 'active' | 'unmount' | 'wait' | 'enqueue' | 'navigate' | 'offline' | 'online'
export type Step = [at: number, action: Action, value?: string | number, expected?: Record<string, unknown>]
export const scenarios: Record<string, Step[]> = {
    C1: [
        [0, 'unrelated'],
        [10, 'click', 1, { eventName: 'trial_click', ...button, action: 1 }],
        [20, 'failure', 1],
        [30, 'click', 2, { eventName: 'trial_click', ...button, action: 2 }],
        [40, 'success', 2, { eventName: 'trial_success', requestId: 'req-2', result: 'ok' }],
        [50, 'success', 2],
    ],
    'E1-10': [[0, 'scroll', 0.1], [100, 'scroll', 0]],
    'E1-49': [[0, 'scroll', 0.49], [2000, 'unmount']],
    'E1-999': [[0, 'scroll', 0.5], [999, 'unmount']],
    'E1-1000': [
        [0, 'scroll', 0.5],
        [1000, 'wait', 0, { eventName: 'card_exposure', ...card('A') }],
    ],
    E2: [
        [0, 'scroll', 0.1], [200, 'scroll', 0.6], [800, 'hide'],
        [2000, 'show'], [2000, 'scroll', 0.7],
        [3000, 'wait', 0, { eventName: 'card_exposure', ...card('A') }], [4100, 'unmount'],
    ],
    E3: [
        [0, 'scroll', 0.6], [600, 'swap', 'B'], [600, 'scroll', 0.6],
        [1600, 'wait', 0, { eventName: 'card_exposure', ...card('B') }],
    ],
    S1: [
        [0, 'wait'], [3000, 'active'],
        [3000, 'hide', 0, { eventName: 'page_stay', segment: 1, stayTime: 3000 }], [3000, 'unmount'],
    ],
    'S1-short': [[0, 'wait'], [1900, 'active'], [1900, 'hide'], [1900, 'unmount']],
    T1: [
        [0, 'enqueue', 'A', { eventName: 'A', sourceId: 'A' }],
        [20, 'enqueue', 'B', { eventName: 'B', sourceId: 'B' }],
        [40, 'navigate'], [6020, 'wait'],
    ],
    'T2-offline': [
        [0, 'offline'], [10, 'click', 1, { eventName: 'trial_click', ...button, action: 1 }],
        [10010, 'online'],
    ],
}

export function expectedRows(caseId: string) {
    return scenarios[caseId].flatMap(([timestamp, , , expected]) => expected ? [{
        caseId,
        destination: caseId === 'T1' ? '/' + String(expected.sourceId).toLowerCase() : '/track',
        event: { pageViewId, timestamp, ...expected, ...(caseId === 'T1' ? { url: location.origin + '/pilot' } : {}) },
    }] : [])
}
