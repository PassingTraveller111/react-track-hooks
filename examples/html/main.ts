import { createBrowserTracker } from 'react-track-hooks/browser'
import { enableDeclarativeTracking } from 'react-track-hooks/browser/declarative'
import { trips } from '../shared/landscape'
import '../shared/example.css'

const root = document.querySelector<HTMLElement>('#trips')!
const article = root.querySelector('article')!
const favorite = article.querySelector('button')!
const list = document.querySelector('#events')!
const saved = new Set<string>()
let index = 0

const tracker = createBrowserTracker({ trackUrl: '/demo' }, {
    async transport({ events }) {
        for (const { eventName, properties } of events) {
            const row = document.createElement('pre')
            row.textContent = eventName + '\n' + JSON.stringify(properties, null, 2)
            list.prepend(row)
            if (list.childElementCount > 30) list.lastElementChild?.remove()
        }
    },
})

function render() {
    const trip = trips[index]
    article.dataset.trackKey = article.dataset.trackId = favorite.dataset.trackId = trip.id
    article.dataset.trackPosition = String(index + 1)
    article.querySelector('img')!.src = trip.art
    article.querySelector('h2')!.textContent = trip.name
    favorite.setAttribute('aria-pressed', String(saved.has(trip.id)))
    favorite.textContent = saved.has(trip.id) ? '取消收藏' : '收藏行程'
}
favorite.onclick = () => {
    const { id } = trips[index]
    if (saved.has(id)) saved.delete(id)
    else saved.add(id)
    render()
}
document.getElementById('next')!.onclick = () => {
    index = (index + 1) % trips.length
    render()
}
render()
const dispose = enableDeclarativeTracking(tracker, {
    root, click: true, exposure: true, allowedEvents: ['favorite_click', 'trip_exposure'],
})
function unmount() {
    dispose()
    void tracker.destroy()
}
window.addEventListener('pagehide', event => { if (!event.persisted) unmount() })
if (import.meta.hot) import.meta.hot.dispose(unmount)
