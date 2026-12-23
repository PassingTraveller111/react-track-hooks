// 浏览器验收使用真实的默认实例和生命周期入口，不挂载 React。
export { setTrackGlobalConfig } from '../src/track/config'
export { sendTrack } from '../src/track/core/sendTrack'
export { InitBatchTracker, processBatchQueue } from '../src/track/core/sendBatchTrack'
export { getFailedTracks, retryFailedTracks } from '../src/track/core/retryTrack'
