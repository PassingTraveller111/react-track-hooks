import { setImmediate as settled } from 'node:timers/promises'

// Virtual wall time, real promises. Flush microtasks between every input and network completion.
export function installClock(window, epoch) {
    let now = 0, id = 0
    const timers = new Map()
    function schedule(fn, ms, repeat, args) {
        const wait = Math.max(Number(ms) || 0, repeat ? 1 : 0)
        timers.set(++id, { fn, at: now + wait, repeat: repeat ? wait : 0, args })
        return id
    }
    const Native = window.Date
    // The SDK uses advancing native time to initialize its anonymous device ID.
    // Only freeze event timestamps after the client has finished initialization.
    class SimulatedDate extends Native {
        constructor(...args) { super(...(args.length ? args : [epoch + now])) }
        static now() { return epoch + now }
    }
    window.setTimeout = (fn, ms, ...args) => schedule(fn, ms, false, args)
    window.setInterval = (fn, ms, ...args) => schedule(fn, ms, true, args)
    window.clearTimeout = window.clearInterval = key => timers.delete(key)
    async function advance(to) {
        if (to < now) throw new Error('Clock must be monotonic')
        for (let i = 0; i < 100000; i++) {
            let next, key
            for (const [k, timer] of timers) if (timer.at <= to && (!next || timer.at < next.at)) {
                next = timer
                key = k
            }
            if (!next) {
                now = to
                return
            }
            now = next.at
            if (next.repeat) next.at += next.repeat
            else timers.delete(key)
            next.fn(...next.args)
            await settled()
        }
        throw new Error('Unbounded timer loop')
    }
    return { now: () => now, advance, start() { window.Date = SimulatedDate } }
}
