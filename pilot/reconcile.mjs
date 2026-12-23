// Reconcile within one run. Neither transport IDs nor receipt order identify a user action.
function key({ caseId, event: e }) {
    return JSON.stringify([caseId, e.pageViewId, e.eventName,
        e.sourceId ?? e.exposureKey ?? e.requestId ?? e.buttonId, e.action ?? e.segment])
}

export function reconcile(expected, actual) {
    const pending = new Map(expected.map(row => [key(row), row]))
    const matched = new Set()
    const diff = []
    for (const row of actual) {
        const id = key(row)
        const want = pending.get(id)
        function report(kind, field = '', expected = '', actual = '') {
            diff.push({ caseId: row.caseId, kind, id, field, expected, actual })
        }
        if (!want) {
            report(matched.has(id) ? 'duplicate' : 'unexpected')
            continue
        }
        pending.delete(id)
        matched.add(id)
        if (want.destination !== row.destination) report('target', 'destination', want.destination, row.destination)
        for (const [field, value] of Object.entries(want.event)) {
            if (row.event[field] !== value) {
                report(field === 'timestamp' ? 'time' : 'field', field, value, row.event[field] ?? null)
            }
        }
    }
    for (const [id, row] of pending) diff.push({ caseId: row.caseId, kind: 'missing', id })
    return diff
}

export function csv(diff) {
    const columns = ['caseId', 'kind', 'id', 'field', 'expected', 'actual']
    const rows = diff.map(d => columns.map(k => '"' + String(d[k] ?? '').replaceAll('"', '""') + '"').join(','))
    return [columns.join(','), ...rows].join('\n') + '\n'
}

// Map only the comparison view. Never rewrite captured, transmitted or stored HTML events.
// The business callback log supplies click ordinals independently of SDK output.
export function compareMarkup(rows, actions) {
    return rows.map(row => {
        const { event } = row
        if (event.eventName === 'trial_click') {
            const click = actions.find(a => a.caseId === row.caseId && a.at === event.timestamp)
            return { ...row, event: { ...event, buttonId: event.id, action: click?.action } }
        }
        if (event.eventName === 'card_exposure') {
            const position = typeof event.position === 'string' && /^(0|[1-9]\d*)$/.test(event.position)
                ? Number(event.position) : null
            return { ...row, event: { ...event, cardId: event.id, position } }
        }
        return row
    })
}
