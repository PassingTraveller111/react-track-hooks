// Test project only. No autoTrack, profile calls, real project or external collector.
import sensors from 'sa-sdk-javascript/dist/web/sensorsdata.es6.js'

export const sdk = sensors
export function startSender() {
    if (location.hostname !== '127.0.0.1') throw new Error('Loopback only')
    sdk.init({
        server_url: location.origin + '/sa?project=pilot', send_type: 'ajax',
        show_log: false, batch_send: false, is_track_single_page: false, cross_subdomain: false,
    })
}
