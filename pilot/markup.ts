import type { BrowserTracker } from '../src/browser'
import { enableDeclarativeTracking } from '../src/browser/declarative'
import type { Submit } from './Pilot'

// Static CMS markup. The application owns request results and active stay.
export function mountMarkup(tracker: BrowserTracker, stay: boolean, submit: Submit) {
    const container = document.body.appendChild(document.createElement('section'))
    container.innerHTML = `
        <article data-track-exposure="card_exposure" data-track-scope="page" data-track-key="recommend/A"
            data-track-threshold="0.5" data-track-duration="1000" data-track-id="A" data-track-position="1">
            <button data-track-click="trial_click" data-track-id="trial" data-track-position="hero">
                立即试用 <span data-icon>↗</span>
            </button>
        </article>
        <button data-unrelated>其他操作</button><input value="DO_NOT_CAPTURE">`
    const article = container.querySelector('article')!
    const button = container.querySelector('button')!
    const completed = new Set<string>()
    let action = 0
    function start() {
        const requestId = 'req-' + ++action
        submit(requestId, ok => {
            if (!ok || completed.has(requestId)) return
            completed.add(requestId)
            tracker.track('trial_success', { requestId, result: 'ok' })
        })
    }
    button.addEventListener('click', start)
    const dispose = enableDeclarativeTracking(tracker, {
        root: container, click: true, exposure: true, allowedEvents: ['trial_click', 'card_exposure'],
    })
    const stop = stay ? tracker.stay.observe({ eventName: 'page_stay' }) : undefined
    return {
        container,
        swap(id: string) {
            article.dataset.trackId = id
            article.dataset.trackKey = 'recommend/' + id
        },
        unmount() {
            dispose()
            stop?.()
            button.removeEventListener('click', start)
            container.remove()
        },
    }
}
