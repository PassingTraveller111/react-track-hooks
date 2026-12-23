declare module 'sa-sdk-javascript/dist/web/sensorsdata.es6.js' {
    const sdk: {
        use<T extends object>(plugin: T, options: object): T
        init(config: object): void
        track(event: string, properties: object): void
    }
    export default sdk
}
declare module 'sa-sdk-javascript/dist/web/plugin/exposure/index.es6.js' {
    const plugin: {
        exposureViews: unknown[]
        addExposureView(element: HTMLElement, options: {
            eventName: string, properties: object,
            listener?: { shouldExpose: (node: HTMLElement, params: Record<string, unknown>) => boolean }
        }): void
        removeExposureView(element: HTMLElement): void
    }
    export default plugin
}
