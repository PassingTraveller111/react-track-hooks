const paths = {
    preview: 'M4 3l6.5 17 2.7-6.8L20 10.5 4 3zM14 14l6 6',
    code: 'M7 7l-5 5 5 5m10-10 5 5-5 5m-3-13-4 16',
    heart: 'M20.6 5.9c-2.5-2.5-6.4-2.2-8.6.6-2.2-2.8-6.1-3.1-8.6-.6-2.3 2.3-2.1 5.9.2 8.2l8.4 7.1 8.4-7.1c2.3-2.3 2.5-5.9.2-8.2z',
    pin: 'M20 10c0 5.5-8 12-8 12s-8-6.5-8-12a8 8 0 1 1 16 0zM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0z',
    clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0zM12 6v6l4 2',
    star: 'M12 2l3 6.4 7 .9-5.2 5 1.3 7.2-6.1-3.4-6.1 3.4 1.3-7.2-5.2-5 7-.9z',
    right: 'M9 5l7 7-7 7', left: 'M15 5l-7 7 7 7', down: 'M5 9l7 7 7-7',
    arrow: 'M4 12h16m-6-6 6 6-6 6', external: 'M6 18 18 6M7 6h11v11',
    reset: 'M3 11a9 9 0 1 1 2 7M3 4v7h7', close: 'M6 6l12 12M6 18 18 6',
    activity: 'M2 12h5l3-9 4 18 3-9h5',
    bin: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
    filter: 'M3 5h18l-7 8v6l-4 2v-8L3 5z',
    copy: 'M9 9h12v12H9zM15 5V3H3v12h2', check: 'M4 12l5 5L20 6',
    eye: 'M1.8 12s3.6-7 10.2-7 10.2 7 10.2 7-3.6 7-10.2 7S1.8 12 1.8 12zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0z',
    render: 'm12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
    box: 'M3 7l9-5 9 5v10l-9 5-9-5V7Zm0 0 9 5 9-5m-9 5v10M7.5 4.5l9 5',
    spark: 'M12 2l2.4 7.5L22 12l-7.6 2.5L12 22l-2.5-7.5L2 12l7.5-2.5Z',
    offline: 'M3 3l18 18M2 8a16 16 0 0 1 3-2m4-1a16 16 0 0 1 13 3M5 12a11 11 0 0 1 4-2m5 0a11 11 0 0 1 5 2M8 16a6 6 0 0 1 8 0M12 20h.01',
    shield: 'M12 2 3 6v5c0 6 5 9 9 11 4-2 9-5 9-11V6Z M8 12l3 3 5-6',
    download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
    moon: 'M21 13A9.5 9.5 0 0 1 11 3 9.5 9.5 0 1 0 21 13Z',
    sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0zM12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5M18.5 18.5 20 20M4 20l1.5-1.5M18.5 5.5 20 4',
    plus: 'M5 12h14M12 5v14', minus: 'M5 12h14',
    github: 'M12 .7a11.5 11.5 0 0 0-3.64 22.41c.58.11.79-.25.79-.55v-2.14c-3.22.7-3.89-1.36-3.89-1.36-.53-1.34-1.29-1.7-1.29-1.7-1.05-.72.08-.71.08-.71 1.16.08 1.78 1.19 1.78 1.19 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.56-.29-5.26-1.28-5.26-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a10.97 10.97 0 0 1 5.77 0c2.2-1.49 3.16-1.18 3.16-1.18.64 1.59.24 2.76.12 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.7 5.39-5.27 5.68.42.36.78 1.06.78 2.14v3.18c0 .31.21.67.8.55A11.5 11.5 0 0 0 12 .7Z',
}
export type IconName = keyof typeof paths
export function Icon({ name, size = 18, filled = false }: { name: IconName, size?: number, filled?: boolean }) {
    return <svg role="presentation" aria-hidden="true" width={size} height={size} viewBox="0 0 24 24"
        stroke={name === 'github' ? 'none' : 'currentColor'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
        fill={filled || name === 'github' ? 'currentColor' : 'none'}><path d={paths[name]} /></svg>
}

export function Logo() {
    return <svg width="35" height="35" viewBox="0 0 36 36" aria-hidden="true">
        <rect width="36" height="36" rx="11" fill="#6048f4"/>
        <path fill="none" stroke="white" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" d="M6 19h5l4-10 6 18 4-11h5"/>
    </svg>
}
