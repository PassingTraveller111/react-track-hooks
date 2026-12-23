// One receiver per run. Only an explicit eventId enables idempotent writes.
export function createReceiver(faults = {}) {
    const requests = [], received = [], written = []
    const seen = new Set()

    async function accept({ caseId, destination, body }) {
        const number = requests.length + 1
        const { status = 200, delay = 0, drop = false, reject = [], omit = [] } = faults[number] ?? {}
        const receipt = { confirmed: [], rejected: [] }
        requests.push({ number, caseId, destination, body, status, drop, delay })
        for (const event of body.tracks ?? [body]) {
            const row = { number, caseId, destination, event }
            received.push(row)
            if (status < 200 || status >= 300) continue
            if (event.eventId) {
                if (reject.includes(event.eventId)) {
                    receipt.rejected.push(event.eventId)
                    continue
                }
                if (!omit.includes(event.eventId)) receipt.confirmed.push(event.eventId)
                const key = JSON.stringify([destination, event.eventId])
                if (seen.has(key)) continue
                seen.add(key)
            }
            written.push(row)
        }
        if (delay) await new Promise(resolve => setTimeout(resolve, delay))
        if (drop) throw new Error('ack lost')
        return body.receipt === true && status === 200 ? receipt : status
    }

    async function handle(req, res) {
        if (req.method !== 'POST') return res.writeHead(405).end()
        let raw = ''
        req.setEncoding('utf8')
        for await (const chunk of req) {
            raw += chunk
            if (raw.length > 1024 * 1024) return res.writeHead(413).end()
        }
        let body
        try { body = JSON.parse(raw) } catch { return res.writeHead(400).end() }
        const events = body?.tracks ?? [body]
        if (!Array.isArray(events) || events.some(e => typeof e?.eventName !== 'string')) {
            return res.writeHead(400).end()
        }
        try {
            const status = await accept({ caseId: req.headers['x-case-id'] ?? 'live', destination: req.url, body })
            if (typeof status === 'number') res.writeHead(status).end()
            else res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(status))
        } catch {
            res.destroy()
        }
    }
    return { requests, received, written, accept, handle }
}
