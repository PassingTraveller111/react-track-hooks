import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Screen } from '../comparison/Screen'

// Same business tree, plus extra visible slots to stress mount, reuse and unmount in one task.
export function prepare(group, wrap = page => page, remaining = () => null) {
    window.measure = size => {
        const root = createRoot(document.getElementById('root'))
        function render(updated) {
            const page = <>
                <Screen revised group={group} id={updated ? 'new0' : 'A'} position={updated ? 2 : 1} />
                {Array.from({ length: size - 1 }, (_, i) => <group.Card key={i}
                    id={(updated && i < 19 ? 'new' : 'card') + (i + 1)} position={i + 2} />)}
            </>
            flushSync(() => root.render(wrap(page)))
        }
        render(false)
        const before = document.querySelector('article')
        render(true)
        const reused = before === document.querySelector('article') && before.textContent === 'new0'
        const count = document.querySelectorAll('article').length
        const buttons = document.querySelectorAll('button').length
        root.unmount()
        return { reused, count, buttons, remaining: remaining() }
    }
}
