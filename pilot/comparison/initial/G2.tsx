import type { Product, Trial } from '../Screen'
import { useCard, useTrial } from './business'

export function Card({ id }: Product) {
    const ref = useCard(id)
    return <article ref={ref}>{id}</article>
}

export function Button({ id }: Trial) {
    const click = useTrial(id)
    return <button onClick={click}><i>{id}</i></button>
}
