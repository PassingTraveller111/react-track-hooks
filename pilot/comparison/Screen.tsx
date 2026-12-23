import { useRef, type ComponentType } from 'react'

export type Product = { id: string, position: number }
export type Trial = { id: number, submit: (success: (requestId: string) => void) => void }
export type Group = { Card: ComponentType<Product>, Button: ComponentType<Trial> }

// One common starting page. The revision recycles one slot instead of keying by item.
export function Screen({ group: { Card, Button }, revised, id, position }: Product & { group: Group, revised: boolean }) {
    const sequence = useRef(0)
    function submit(success: (requestId: string) => void) {
        const request = ++sequence.current
        if (request !== 2) return
        success('req-2') // simulate a duplicated success response
        success('req-2')
    }
    return <main>
        {Array.from({ length: 10 }, (_, i) => <Button key={i} id={i} submit={submit} />)}
        <section>{revised ? <Card id={id} position={position} /> :
            ['A', 'B'].map((key, i) => <Card key={key} id={key} position={i + 1} />)}</section>
    </main>
}
