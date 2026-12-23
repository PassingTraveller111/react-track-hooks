import { StrictMode } from 'react'
import { fireEvent, render } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Screen } from '../../pilot/comparison/Screen'
import * as G1 from '../../pilot/comparison/revised/G1'
import * as G2 from '../../pilot/comparison/revised/G2'

type Binding = { listener: { shouldExpose(node: HTMLElement, props: object): boolean } }
const hooks = vi.hoisted(() => ({
    active: new Map<HTMLElement, Binding>(),
    send: vi.fn(), seen: new Set<string>(), completed: new Set<string>(),
}))
vi.mock('../../pilot/comparison/sensors', () => ({
    sdk: { track: hooks.send }, seen: hooks.seen, completed: hooks.completed,
    plugin: {
        addExposureView: (node: HTMLElement, options: Binding) => {
            expect(hooks.active.has(node)).toBe(false)
            hooks.active.set(node, options)
        },
        removeExposureView: (node: HTMLElement) => { expect(hooks.active.delete(node)).toBe(true) },
    },
}))

it.each([['G1', G1], ['G2', G2]] as const)('R1 %s balances plugin bindings across StrictMode remounts', (_, group) => {
    hooks.seen.clear()
    hooks.completed.clear()
    const tree = (id: string, position: number) => <StrictMode>
        <Screen group={group} revised id={id} position={position} />
    </StrictMode>
    const view = render(tree('A', 1))
    const card = view.container.querySelector('article')!
    expect(hooks.active.size).toBe(1)
    const first = hooks.active.get(card)!
    view.rerender(tree('A', 2))
    expect(hooks.active.get(card)).toBe(first)
    const props = {}
    expect(first.listener.shouldExpose(card, props)).toBe(true)
    expect(props).toEqual({ position: 2 })
    expect(first.listener.shouldExpose(card, props)).toBe(false)
    view.rerender(tree('B', 3))
    expect(hooks.active.size).toBe(1)
    expect(hooks.active.get(card)).not.toBe(first)
    const icon = view.container.querySelector('button i')!
    fireEvent.click(icon)
    fireEvent.click(icon)
    expect(hooks.send.mock.calls.map(([event]) => event)).toEqual(['trial_click', 'trial_click', 'trial_success'])
    view.unmount()
    expect(hooks.active.size).toBe(0)
})
