import { createRoot } from 'react-dom/client'
import { StrictMode, useState } from 'react'
import { App } from './App'
import { createSession } from './session'
import './style.css'

const root = createRoot(document.getElementById('root')!)
let session = createSession()
function Demo() {
    const [revision, setRevision] = useState(0)
    function reset() {
        void session.tracker.destroy()
        session = createSession()
        setRevision(revision + 1)
    }
    return <App session={session} revision={revision} reset={reset}/>
}
root.render(<StrictMode><Demo /></StrictMode>)
if (import.meta.hot) import.meta.hot.dispose(() => {
    root.unmount()
    void session.tracker.destroy()
})
