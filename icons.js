// Hand-drawn 12x12 pixel icons, drawn as crisp SVG so they match the Jersey pixel font and the quad art.
// Each row is 12 characters; '.' is transparent, every other letter is a colour from PAL.
// PixelIcons.svg('corn') returns markup; any element with data-px="corn" is filled in on load.
// The share text keeps real emoji, since it is pasted into other apps as plain text.
;(function () {
  const PAL = {
    k: '#3a2414', // outline
    w: '#fff3d6', // cream
    y: '#f7c843', // corn yellow
    o: '#e0902c', // kernel shadow
    R: '#d63a2a', // popcorn-bucket red
    l: '#a6dc5e', // leaf light
    g: '#4caf3a', // leaf
    G: '#2e7a2a', // leaf dark
    b: '#9a6a36', // dirt
    B: '#6b4320', // dirt dark
    d: '#f2b632', // bell gold
    D: '#b8801a', // bell shadow
    O: '#ff6728', // Illini orange
    p: '#ffd0a8', // orange-ear kernel shine
    r: '#c9470f', // orange-ear shadow
    n: '#142447', // Illini navy
    s: '#c4cbd8', // steel
  }
  const ART = {
    popcorn: [
      '..kkk.kkkk..',
      '.kwwwkwwwwk.',
      '.kwwykwywwk.',
      'kwywwwwwwywk',
      'kkkkkkkkkkkk',
      '.kRwRwRwRwk.',
      '.kRwRwRwRwk.',
      '..kRwRwRwk..',
      '..kRwRwRwk..',
      '..kRwRwRwk..',
      '..kRwRwRwk..',
      '..kkkkkkkk..',
    ],
    sprout: [
      '............',
      '............',
      '..kkk..kkk..',
      '.kllgkkgllk.',
      '..kggkkggk..',
      '...kkGGkk...',
      '....kGGk....',
      '....kGGk....',
      '..kkbGGbkk..',
      '.kbbbbbBbbk.',
      'kbBbbbbbbBbk',
      'kkkkkkkkkkkk',
    ],
    knee: [
      '............',
      '.....kk.....',
      '....kllk....',
      '.kk.kgGk.kk.',
      'klgkkgGkkglk',
      '.kggkgGkggk.',
      '..kkkgGkkk..',
      '....kgGk....',
      '..kkbgGbkk..',
      '.kbbbbbBbbk.',
      'kbBbbbbbbBbk',
      'kkkkkkkkkkkk',
    ],
    stalk: [
      '.....kk.....',
      '...kkyykk...',
      '..kyykkyyk..',
      '...kkgGkk...',
      '....kgGk..kk',
      'kk..kgGkkklk',
      'klkkkgGkggk.',
      '.kggkgGkkk..',
      '..kkkgGk..kk',
      '....kgGkkklk',
      '....kgGkggk.',
      '...kkkkkkk..',
    ],
    fire: [   // the streak flame
      '.....k......',
      '....kOk.....',
      '....kOOk....',
      '...kOOOk.k..',
      '..kOOyOkkOk.',
      '..kOyyOOOOk.',
      '.kROyyyOOORk',
      '.kROywwyOORk',
      '.kROywwyyORk',
      '..kRyyyyORk.',
      '...kRRRRRk..',
      '....kkkkk...',
    ],
    bell: [
      '.....kk.....',
      '....kddk....',
      '...kdyddk...',
      '..kdyddddk..',
      '..kdydddDk..',
      '..kdydddDk..',
      '.kdyddddDDk.',
      '.kdyddddDDk.',
      'kddddddddDDk',
      'kkkkkkkkkkkk',
      '.....kyk....',
      '......k.....',
    ],
    // Cornillion: the glowing orange ear from the game (style.css #world .tip.gold), not a plain yellow cob.
    corn: [
      '....kkkk....',
      '...kpOOrk...',
      '..kpOpOOrk..',
      '..kOOOpOrk..',
      '..kpOpOOrk..',
      '..kOOOpOrk..',
      'kkkpOpOOrkkk',
      'kgkOOOpOrkgk',
      'kggkpOOrkggk',
      '.kggkOrkggk.',
      '..kGggggGk..',
      '...kkkkkk...',
    ],
    miss: [
      '............',
      '............',
      '............',
      '............',
      '............',
      '............',
      '....kkkk....',
      '..kkbbbbkk..',
      '.kbbBbbbBbk.',
      'kbBbbbBbbbbk',
      'kbbbBbbbbBbk',
      'kkkkkkkkkkkk',
    ],
    target: [
      '...kkkkkk...',
      '.kkOOOOOOkk.',
      '.kOOwwwwOOk.',
      'kOOwwOOwwOOk',
      'kOwwOnnOwwOk',
      'kOwOnnnnOwOk',
      'kOwOnnnnOwOk',
      'kOwwOnnOwwOk',
      'kOOwwOOwwOOk',
      '.kOOwwwwOOk.',
      '.kkOOOOOOkk.',
      '...kkkkkk...',
    ],
    timer: [
      '.....kk.....',
      '....kssk..k.',
      '...kkkkkkkkk',
      '..kwwwwwwk..',
      '.kwwwwnwwwk.',
      '.kwwwwnwwwk.',
      '.kwwwwnwwwk.',
      '.kwwwwnnnwk.',
      '.kwwwwwwwwk.',
      '.kwwwwwwwwk.',
      '..kwwwwwwk..',
      '...kkkkkk...',
    ],
    calendar: [
      '..kk....kk..',
      'kkkkkkkkkkkk',
      'kOOOOOOOOOOk',
      'kOOOOOOOOOOk',
      'kkkkkkkkkkkk',
      'kwwwwwwwwwwk',
      'kwnwwnwwnwwk',
      'kwwwwwwwwwwk',
      'kwnwwnwwOwwk',
      'kwwwwwwwwwwk',
      'kwnwwnwwwwwk',
      'kkkkkkkkkkkk',
    ],
    up: [
      '.....kk.....',
      '....kwwk....',
      '....kwwk....',
      '...kwwwk....',
      'kkkkwwwkkkk.',
      'kOkwwwwwwwwk',
      'kOkwwwwwwkk.',
      'kOkwwwwwwwwk',
      'kOkwwwwwwkk.',
      'kOkwwwwwwwwk',
      'kOkwwwwwwkk.',
      'kkkkkkkkkk..',
    ],
  }
  ART.down = ART.up.slice().reverse()

  const cache = {}
  function svg(name, label) {
    const rows = ART[name]
    if (!rows) return ''
    if (!cache[name]) {
      let rects = ''
      rows.forEach((row, y) => {
        for (let x = 0; x < row.length;) {
          const c = row[x]
          let n = 1
          while (row[x + n] === c) n++
          if (c !== '.' && PAL[c]) rects += `<rect x="${x}" y="${y}" width="${n}" height="1" fill="${PAL[c]}"/>`
          x += n
        }
      })
      cache[name] = rects
    }
    const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'
    return `<svg class="px px-${name}" viewBox="0 0 12 12" shape-rendering="crispEdges" ${a11y}>${cache[name]}</svg>`
  }
  function fill(root) {
    for (const node of (root || document).querySelectorAll('[data-px]')) node.innerHTML = svg(node.dataset.px)
  }
  const api = { svg, fill, ART, PAL }
  if (typeof module !== 'undefined') module.exports = api
  if (typeof window !== 'undefined') {
    window.PixelIcons = api
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => fill())
    else fill()
  }
})()
