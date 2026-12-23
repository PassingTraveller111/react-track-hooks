import type { Product, Trial } from '../Screen'
import { useCard, useTrial } from './business'

export function Card({ id, position }: Product) {
    const ref = useCard(id, position)
    return <article ref={ref}>{id}</article>
}

export function Button(props: Trial) {
    const click = useTrial(props)
    return <button onClick={click}><i>{props.id}</i></button>
}
