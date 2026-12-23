import exposure from 'sa-sdk-javascript/dist/web/plugin/exposure/index.es6.js'
import { sdk, startSender } from './sender'

export { sdk }
export const seen = new Set<string>()
export const completed = new Set<string>()
export let plugin: typeof exposure

export function initialize() {
    startSender()
    plugin = sdk.use(exposure, { area_rate: 0.5, stay_duration: 1, repeated: false })
}
