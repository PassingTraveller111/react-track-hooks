import { createBrowserTracker } from '../../src/browser'
import { enableDeclarativeTracking } from '../../src/browser/declarative'

const element = (id: string) => document.getElementById(id)!
const root = element('cms')
const card = root.querySelector('article')!
const button = card.querySelector('button')!
const title = element('name')
const route = element('route')
const label = element('label')
const events = element('events')
const swap = element('swap') as HTMLButtonElement
const position = element('position') as HTMLButtonElement
let visit = 1
let dispose = () => {}

const tracker = createBrowserTracker({ trackUrl: '/demo', pageViewId: 'visit-1' }, {
    async transport({ events: batch }) {
        // Standalone demo: render only the local event snapshot, never send a request.
        for (const { eventName, properties, occurredAt, context } of batch) {
            const row = document.createElement('details')
            const title = document.createElement('summary')
            const time = document.createElement('time')
            time.textContent = new Date(occurredAt).toLocaleTimeString('zh-CN', { hour12: false })
            const meta = document.createElement('span')
            meta.textContent = '卡片 ' + properties.id + '  ·  位置 ' + properties.position + '  ·  ' + context.pageViewId
            title.append(time, eventName, meta)
            const data = document.createElement('pre')
            data.textContent = JSON.stringify({ eventName, ...properties, pageViewId: context.pageViewId }, null, 2)
            row.append(title, data)
            row.dataset.event = eventName
            events.prepend(row)
            if (events.childElementCount > 100) events.lastElementChild!.remove()
        }
        updateCount()
    },
})

function updateCount() {
    element('empty').hidden = !!events.childElementCount
    element('count').textContent = String(events.childElementCount)
}

function render() {
    const id = card.dataset.trackId
    const visible = card.isConnected
    element('identity').textContent = visible ? id + ' / 位置 ' + card.dataset.trackPosition : '未挂载'
    title.textContent = id === 'A' ? '山谷徒步指南' : '日落湖畔漫步'
    route.textContent = id === 'A' ? '松林入口 → 山谷栈道 → 湖边营地 · 6.2 公里' : '观景台 → 环湖步道 → 西岸码头 · 3.4 公里'
    swap.disabled = position.disabled = !visible
    element('remove').textContent = visible ? '移除卡片' : '重新挂载'
    element('visit').textContent = '当前访问 · ' + tracker.pageViewId
}

function bind() {
    dispose()
    const mode = document.querySelector<HTMLInputElement>('input[name="mode"]:checked')!.value
    dispose = mode === 'off' ? () => {} : enableDeclarativeTracking(tracker, {
        root, click: true, exposure: mode === 'both', allowedEvents: ['card_click', 'card_exposure'],
    })
    element('tip').textContent = mode === 'both' ? '前台可见至少 50% 满 1 秒后记录曝光。同次访问内每张卡片只记一次，更新位置不会重新计时。' :
        mode === 'click' ? '仅记录卡片按钮的点击，不扫描或观察曝光节点。' : '已解除所有声明式绑定，操作卡片不会产生新记录。'
    element('empty').textContent = mode === 'off' ? '采集已关闭。' : '等待事件。点击卡片按钮' + (mode === 'both' ? '，或保持卡片可见 1 秒。' : '。')
}
document.querySelector('fieldset')!.addEventListener('change', bind)
function expand(value: boolean) {
    route.hidden = !value
    button.setAttribute('aria-expanded', String(value))
    label.textContent = value ? '收起路线' : '查看路线'
}
button.onclick = () => expand(route.hidden)
swap.onclick = () => {
    expand(false)
    // Reuse the same DOM slot. A new business key must start a new interval.
    const id = card.dataset.trackId === 'A' ? 'B' : 'A'
    card.dataset.trackKey = 'recommend/' + id
    card.dataset.trackId = button.dataset.trackId = id
    render()
}
position.onclick = () => {
    card.dataset.trackPosition = button.dataset.trackPosition = card.dataset.trackPosition === '1' ? '2' : '1'
    render()
}
element('remove').onclick = () => {
    if (card.isConnected) card.remove()
    else root.append(card)
    render()
}
element('clear').onclick = () => { events.replaceChildren(); updateCount() }
element('next').onclick = () => {
    dispose()
    tracker.beginPage('visit-' + ++visit)
    bind()
    render()
}
bind()
render()
