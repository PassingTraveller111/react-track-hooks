// Original vector postcards. The deterministic detail keeps every build self-contained.
function postcard(scene: number) {
    let seed = 881 + scene
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647
    const times = (n: number, draw: (i: number) => string) => Array.from({ length: n }, (_, i) => draw(i)).join('')
    const path = (d: string, fill: string, opacity = 1) => `<path d="${d}" fill="${fill}" opacity="${opacity}"/>`
    const circle = (x: number, y: number, r: number, color: string) =>
        `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`
    const grad = (id: string, a: string, b: string) =>
        `<linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`
    const [top, sky, light, water, far, mid, near, dark] = [
        ['#519de0','#ffe6c3','#fff7d9','#328bc5','#86a9c6','#467eb1','#23507e','#152e53'],
        ['#ff865e','#ffe39c','#fff5b7','#ca5271','#da7372','#a95573','#64446e','#34284b'],
        ['#49b5d8','#fff5c8','#fffadc','#139c9a','#69b7b9','#2a9392','#12665f','#0c4149'],
    ][scene]
    const range = (height: number, color: string, scale: number) => {
        const phase = rand() * 12
        return path('M-10 400 ' + times(95, i =>
            `L${i * 10 - 8} ${(height + scale * (.45 * Math.cos(i * .115 + phase) + .18 * Math.sin(i * .24) + rand() * .12)).toFixed()}`) +
            'V405H0Z', color)
    }
    const clouds = times(11, i => {
        const x = rand() * 900, y = 20 + rand() * 210, scale = .35 + rand() * .8
        return `<g transform="translate(${x} ${y}) scale(${scale})" opacity="${i % 3 ? .68 : .34}">` +
            path('M-105 0Q-80 -4 -52 -5Q-47 -15 -32 -14Q-20 -35 4 -25Q18 -16 22 -9Q36 -13 47 -5L120 0Z', light) +
            path('M-12 6h82l-46 3H-38Z', light) + '</g>'
    })
    const peaks = scene === 0 ?
        path('M35 296Q179 242 268 150L312 98L338 94L355 100Q420 169 481 210Q532 243 672 294Z','#487cb6') +
        path('M48 292L186 222L262 158L312 98L329 99L293 177L306 179L235 243Z','#6a9bc8') +
        path('M355 100L408 179L433 197L426 202L531 262L655 292Q563 261 474 204Z','#30558e') +
        path('M124 261L249 177L276 149L313 97L336 94L356 99L415 159L473 205L423 183L435 199L395 168L387 171L375 158L388 186L365 165L361 172L342 144L329 186L322 178L299 209L306 182L282 199L292 169L265 186L267 176L207 222L219 207Z','#fff7e7') +
        path('M339 95L354 100L423 166L472 205L429 187L387 152L393 167L367 149L358 143L370 165L344 135L341 149L327 168L338 122L327 129Z','#c6d9eb') +
        path('M286 203L237 247L275 204L299 179ZM380 174L426 224L401 206ZM336 181L316 211L324 187Z','#99c4dd') :
        times(7, i => {
            const x = i * 149 - 8, y = 92 + rand() * 125
            return `<g transform="translate(${x} ${y})">` + path('M-180 204L0 0L67 65L79 60L230 232Z', mid) +
                path('M0 0L-20 48L-14 48L-96 179L-176 207Z',far) +
                path('M-68 77L0 0L66 65L35 54L21 61L14 43L-5 67L-7 45Z',light) + '</g>'
        })
    const ripples = times(135, i => {
        const x = rand() * 920, y = 310 + rand() * 145, w = rand() * 64 + 6
        return path(`M${x} ${y}l${w} -.6l-9 ${rand() * 2 + 1}Z`, i % 4 ? light : near, .18 + rand() * .42)
    })
    const pines = (x: number, y: number, h: number, color: string) =>
        `<g transform="translate(${x} ${y}) scale(${h / 100})">` +
        path('M-2 0V-14L-22 -12L-13 -22L-22 -18L-10 -36L-17 -33L-8 -51L-13 -48L-4 -70L-8 -67L0 -100L8 -70L5 -71L14 -49L9 -52L18 -34L11 -36L21 -18L14 -21L22 -12L2 -14V0Z',color) + '</g>'
    const shore = times(110, i => pines(i * 9, 316 + rand() * 5, 12 + rand() * 35, near))
    const pagoda = `<g transform="translate(685 38)">
        <path d="M0 0L4 87H-4Z M-3 51L-16 71H16L3 51Z" fill="${dark}"/>
        ${times(8, i => `<ellipse cy="${18 + i * 4.6}" rx="${2 + i * .75}" ry="1.4" fill="${dark}"/>`)}
        ${times(5, i => `<g transform="translate(0 ${58 + i * 54}) scale(${.67 + i * .095} 1)">
          <path fill="#b6382f" d="M-70 31H70V112H-70Z"/>
          <path fill="#ff7550" d="M-70 35H3V112H-70Z"/>
          <path fill="#ffe1ac" d="M-59 50H-9V78H-59Z"/>
          <path fill="#542736" d="M12 48H60V79H12Z"/>
          <path stroke="#9f312c" stroke-width="6" d="M-43 49v31m18-31v31M25 45V80M44 45V80"/>
          <path fill="#d7432d" d="M-96 65L0 70L96 65V75L0 80L-96 75Z"/>
          <path fill="#ec512c" d="M-106 32L0 40L106 32L90 49L0 57L-90 49Z"/>
          <path fill="#512e3b" d="M-109 29L0 38L110 29L99 38L0 48L-99 38Z"/>
          <path fill="#193655" d="M-121 24Q-69 33 0 -5Q67 34 121 24L108 34L0 44L-108 34Z"/>
          <path fill="#355478" d="M-121 24Q-69 33 0 -5L-12 24L-95 32Z"/>
          <path d="M-120 24L0 34L120 24" stroke="#f9b777" fill="none" stroke-width="2.7"/>
        </g>`)}
    </g>`
    const boat = (x: number, y: number, s: number) => `<g transform="translate(${x} ${y}) scale(${s})">
        <path d="M-33 0H35L23 9H-25Z" fill="${dark}"/><path d="M0 -77V-4H-30ZM4 -60L24 -5H4Z" fill="${light}"/>
        <path d="M-24 15H30L3 19L16 24H-17Z" fill="${light}" opacity=".55"/></g>`
    const clusters = (x: number, y: number, size: number) => times(7, i => {
        const px = x + (rand() - .5) * size * 2, py = y + (rand() - .5) * size
        return circle(px, py, size * (rand() * .3 + .25), ['#cc5977','#eb7a8e','#f5919f','#ffb1b3','#ffc1bc','#ffd4cd','#ffe7d5'][i])
    })
    const flowers = scene === 0 ?
        path('M0 53Q75 77 134 30L189 18L132 39L96 65L180 70L239 42L183 78L68 74L0 123Z',dark) +
        times(18,i => clusters(i * 13, 26 + Math.sin(i * .43) * 30, 32)) +
        times(15,i => clusters(i * 16, 434 - Math.cos(i * .15) * 49, 39)) +
        times(16,i => clusters(683 + i * 16, 455 - i * 6, 46)) +
        times(27,() => circle(rand() * 256, rand() * 300, 1 + rand() * 3, '#ffd4cf')) : ''
    const cabin = `<g transform="translate(657 327)">
        <path d="M0 0V-69L45 -120L93 -69V0Z" fill="#e79d58"/><path d="M93 0V-69H194V0Z" fill="#995332"/>
        <path fill="#4c383a" d="M-12 -64L45 -134H151L206 -64H89L45 -113L2 -64Z"/>
        <path d="M34 0V-43H60V0M12 -66H27V-45H12ZM65 -66H80V-45H65Z" fill="${dark}"/>
        ${times(4, i => `<rect x="${102 + i * 23}" y="-54" height="32" width="14" fill="${light}"/>`)}
    </g>`
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 450">
        <defs>${grad('sky',top,sky)}${grad('lake',scene === 1 ? '#ffb76a' : '#96dded',water)}
        <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".54" numOctaves="3" stitchTiles="stitch"/></filter></defs>
        <path d="M0 0H900V450H0Z" fill="url(#sky)"/>
        ${circle(scene === 0 ? 493 : 378, 107, scene === 1 ? 82 : 52, scene === 0 ? '#ffce80' : light)}
        ${clouds}${range(240, far, 68)}${peaks}${range(268,mid,85)}${range(303,near,42)}
        ${shore}<path d="M0 314H900V450H0Z" fill="url(#lake)"/>${ripples}
        ${path('M0 331L39 322L83 337L125 347L208 358L0 365ZM900 290L782 329L681 333L583 346L527 362L900 360Z',near)}
        ${scene === 0 ? pagoda : scene === 2 ? cabin : boat(579, 390, 1.7)}
        ${boat(346,376,.52)}${boat(431,354,.3)}
        ${times(30,i=>pines(547 + i*13,410-i*1.8,40+rand()*48+(i>20?rand()*204:0),dark))}
        ${path('M0 430L117 409L236 440L452 449L550 409L747 375L900 317V450H0Z',dark)}
        ${times(18, i=>pines(i*12-15,449,rand()*92+200-i*11,dark))}
        ${times(7,i => `<path transform="translate(${391 + i*24} ${48+rand()*38}) scale(${.55 + rand()*.45})" d="M-12 0Q-4 -2 0 5Q3 -2 12 -3" fill="none" stroke="${near}" stroke-width="2.7"/>`)}
        ${flowers}<path d="M0 0H900V450H0Z" filter="url(#grain)" opacity=".095"/>
    </svg>`
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}

export const trips = [
    { id: 'fuji', name: '富士山 · 河口湖', location: '日本，山梨县', days: 3, price: 2680, score: '4.9' },
    { id: 'como', name: '科莫湖 · 晚霞帆影', location: '意大利，伦巴第', days: 5, price: 5980, score: '4.8' },
    { id: 'alps', name: '阿尔卑斯 · 湖畔木屋', location: '瑞士，因特拉肯', days: 4, price: 4680, score: '4.9' },
].map((trip, index) => ({ ...trip, art: postcard(index) }))
