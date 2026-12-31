/**
 * Bonetera Nacional's prints: a print is a knitting chart (row, column → colour number) plus its yarns. Pure data and
 * functions, so the drawing, the product matching and the shared-design links can be tested without a browser.
 * Approved design: artifacts hub `miyagisanchez/2026-12-30-bonetera-nacional-website`.
 */
export type Chart = (row: number, col: number) => number
export interface Print { name: string; yarns: string[]; heel: string; chart: Chart }

/** A chart typed as rows of digits; `stagger` shifts every other band so motifs do not line up. */
const motif = (rows: string[], width: number, height: number, stagger = 0): Chart => (r, c) => {
  const shifted = c + (Math.floor(r / height) % 2) * stagger
  const digit = rows[r % height]?.[((shifted % width) + width) % width]
  return digit && digit !== '.' ? Number(digit) : 0
}

const concha: Chart = (r, c) => {
  const x = ((c + (Math.floor(r / 7) % 2) * 6) % 12) - 5.5
  const y = 7 - (r % 7)
  const d = Math.hypot(x, y * 1.05)
  if (d > 7.1) return 0
  if (d > 5.9) return 1
  return Math.abs(x) < 0.9 || Math.abs(Math.abs(x) - y * 0.75 - 0.6) < 0.7 ? 1 : 0
}
const SARAPE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 4, 4, 3, 3, 2, 2, 1, 1, 0, 0, 0, 0, 5, 0, 5]
const rombo: Chart = (r, c) => {
  const x = Math.abs((c % 12) - 5.5), y = Math.abs((r % 14) - 6.5) * 0.86
  const l = Math.abs(((c + 6) % 12) - 5.5), m = Math.abs(((r + 7) % 14) - 6.5) * 0.86
  return Math.abs(l + m - 6) < 0.55 ? 2 : x + y < 5.4 ? 1 : 0
}
const noche: Chart = (r, c) => {
  const x = ((c + 2) % 24) - 14, y = (r % 40) - 12, star = (r * 37 + c * 101 + r * c * 13) % 61
  if (Math.hypot(x, y) < 5.2 && Math.hypot(x - 2.6, y - 1.6) > 4.3) return 1
  return star === 7 ? 1 : star === 23 ? 2 : 0
}

export const PRINTS = {
  concha: { name: 'Concha', yarns: ['#ff7fae', '#fff1e2'], heel: '#8a4b2a', chart: concha },
  vocho: {
    name: 'Vocho', yarns: ['#13a7a1', '#ffc814', '#fff6df', '#1b1836'], heel: '#ffc814',
    chart: motif(['............', '...22222....', '..2323332...', '.111211211..', '11111211111.', '1331111331..', '.33....33...'], 12, 10, 6),
  },
  mantel: { name: 'Mantel de fonda', yarns: ['#fff8ee', '#f2747a', '#d3122e'], heel: '#d3122e', chart: (r, c) => ((r >> 2) & 1) + ((c >> 2) & 1) },
  milpa: {
    name: 'Milpa', yarns: ['#5b2a86', '#ffcf33', '#fff0a8', '#3cb44a'], heel: '#ffcf33',
    chart: motif(['....2....', '...121...', '..31213..', '.3312133.', '.3312133.', '..33133..', '...333...', '....3....'], 12, 11, 6),
  },
  cebra: { name: 'Paso de cebra', yarns: ['#17151f', '#fbf7ee'], heel: '#ffc814', chart: (r) => (r >> 2) & 1 },
  sarape: { name: 'Sarape', yarns: ['#1d1a4a', '#7a1fa2', '#e0218a', '#ff5a36', '#ffb400', '#22c1b5'], heel: '#e0218a', chart: (r) => SARAPE[r % 28] },
  chile: {
    name: 'Chile de árbol', yarns: ['#fff1d6', '#e3172c', '#ff8a7a', '#1f8a3f'], heel: '#1f8a3f',
    chart: motif(['......33..', '.....33...', '....111...', '...1111...', '..1111....', '..1121....', '.1121.....', '.111......', '11........'], 12, 12, 6),
  },
  danzon: { name: 'Danzón', yarns: ['#1c2a6b', '#e94f2d', '#ffd9a0'], heel: '#e94f2d', chart: rombo },
  cascarita: { name: 'Cascarita', yarns: ['#fbf7ee', '#0f7a3d'], heel: '#d3122e', chart: (r) => ((r > 9 && r < 13) || (r > 15 && r < 19) ? 1 : 0) },
  velador: { name: 'Velador', yarns: ['#14183f', '#ffd75e', '#8fa3ff'], heel: '#ffd75e', chart: noche },
  liso: { name: 'Liso', yarns: ['#fbf7ee', '#fbf7ee'], heel: '#d3122e', chart: () => 0 },
} satisfies Record<string, Print>

export type PrintId = keyof typeof PRINTS
export type Garment = 'sock' | 'boxer' | 'brief' | 'tee'
/** Width ÷ height of each drawing, so the page can hold its place before a stitch is drawn. */
export const ASPECT: Record<Garment, number> = { sock: 0.794, boxer: 1.22, brief: 1.3, tee: 0.92 }
export const isPrintId = (id: string): id is PrintId => Object.hasOwn(PRINTS, id)
/** The ten prints that hang on the line, in order. `liso` exists for plain garments and the designer. */
export const LINE_PRINTS = (Object.keys(PRINTS) as PrintId[]).filter((id) => id !== 'liso')

// ── Which drawing a real product gets ───────────────────────────────────────
const GARMENT_WORDS: Array<[RegExp, Garment]> = [
  [/\bcalcet(?:in|ines|a|as)\b/, 'sock'],
  [/\bboxers?\b/, 'boxer'],
  [/\b(?:trusas?|calzon(?:es)?|pantaletas?)\b/, 'brief'],
  [/\b(?:playeras?|camisetas?)\b/, 'tee'],
]
const PRINT_WORDS: Record<PrintId, RegExp> = {
  concha: /\bconchas?\b/, vocho: /\bvochos?\b/, mantel: /\bmantel(?:es)?\b/, milpa: /\bmilpas?\b/, cebra: /\bcebras?\b/,
  sarape: /\bsarapes?\b/, chile: /\bchiles?\b/, danzon: /\bdanzon\b/, cascarita: /\bcascaritas?\b/, velador: /\bvelador\b/, liso: /\blis[oa]s?\b/,
}
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Read the garment and print from the product's own title and tags. No print named ⇒ null, and the shop shows its photo. */
export function drawingFor(product: { title: string; tags?: string[] | null }): { garment: Garment; print: PrintId } | null {
  const words = plain([product.title, ...(product.tags ?? [])].join(' '))
  const garment = GARMENT_WORDS.find(([pattern]) => pattern.test(words))?.[1]
  const print = (Object.keys(PRINT_WORDS) as PrintId[]).find((id) => PRINT_WORDS[id].test(words))
  return garment && print ? { garment, print } : null
}

/** The ready picture of that drawing, for a list of products. */
export function drawnPicture(product: { title: string; tags?: string[] | null }): string | null {
  const drawn = drawingFor(product)
  return drawn && `/bonetera/${drawn.garment}-${drawn.print}.webp`
}

/** Socks (and anything we cannot name) hang on the first line; underwear and T-shirts on the second. */
export const isUnderwear = (product: { title: string; tags?: string[] | null }): boolean => {
  const words = plain([product.title, ...(product.tags ?? [])].join(' '))
  const garment = GARMENT_WORDS.find(([pattern]) => pattern.test(words))?.[1]
  return !!garment && garment !== 'sock'
}

// ── A buyer's own design, carried in the link's #fragment ───────────────────
// The fragment never reaches the server, so the page stays one shared saved copy however many designs are passed around.
export const YARNS = ['#e3172c', '#ff7fae', '#ff8a1f', '#ffc814', '#0f7a3d', '#22c1b5', '#1f63d1', '#3a1f6b', '#17151f', '#fffaf0', '#8a4b2a', '#8f8794'] as const
export const DESIGN_PRINTS = ['nombre', 'liso', 'concha', 'danzon', 'mantel', 'chile', 'cebra', 'vocho', 'milpa', 'cascarita', 'velador', 'sarape'] as const
export type DesignPrint = (typeof DESIGN_PRINTS)[number]
export interface Design { print: DesignPrint; text: string; base: string; draw: string; heel: string }
export const DEFAULT_DESIGN: Design = { print: 'nombre', text: 'Lupita', base: '#1f63d1', draw: '#ffc814', heel: '#e3172c' }
export const MAX_NAME = 10

const yarn = (value: string | null, fallback: string) => YARNS.find((y) => y === `#${value}`) ?? fallback

export function encodeDesign(d: Design): string {
  const params = new URLSearchParams({ dibujo: d.print, hilos: [d.base, d.draw, d.heel].map((c) => c.slice(1)).join('-') })
  if (d.print === 'nombre') params.set('nombre', d.text)
  return `#${params}`
}

/** Reads a link's fragment. Anything unknown falls back, so a mangled link still opens a sock. */
export function decodeDesign(hash: string): Design {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const wanted = params.get('dibujo')
  const print = DESIGN_PRINTS.find((id) => id === wanted) ?? DEFAULT_DESIGN.print
  const own = print !== 'nombre' && !params.has('hilos') ? PRINTS[print] : null
  // A link that names only the print («diseña con este dibujo») starts in that print's own colours.
  if (own) {
    return {
      print,
      text: DEFAULT_DESIGN.text,
      base: closestYarn(own.yarns[0]),
      draw: closestYarn(own.yarns[print === 'mantel' ? 2 : 1]),
      heel: closestYarn(own.heel),
    }
  }
  const [base, draw, heel] = (params.get('hilos') ?? '').split('-')
  return {
    print,
    text: [...(params.get('nombre') ?? DEFAULT_DESIGN.text)].slice(0, MAX_NAME).join(''),
    base: yarn(base ?? null, DEFAULT_DESIGN.base), draw: yarn(draw ?? null, DEFAULT_DESIGN.draw), heel: yarn(heel ?? null, DEFAULT_DESIGN.heel),
  }
}

export const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
function closestYarn(hex: string): string {
  const [r, g, b] = rgb(hex)
  const far = (y: string) => { const [p, q, s] = rgb(y); return (r - p) ** 2 + (g - q) ** 2 + (b - s) ** 2 }
  return [...YARNS].sort((a, b2) => far(a) - far(b2))[0]
}
const between = (a: string, b: string) => '#' + rgb(a).map((v, i) => ((v + rgb(b)[i]) >> 1).toString(16).padStart(2, '0')).join('')

/** The buyer's three yarns, spread over however many the chart uses. */
export function designPrint(d: Design, cols: number): Print {
  if (d.print === 'nombre') return { name: d.text, yarns: [d.base, d.draw], heel: d.heel, chart: nameChart(d.text, cols) }
  const { chart, name } = PRINTS[d.print]
  const yarns = d.print === 'mantel' ? [d.base, between(d.base, d.draw), d.draw]
    : d.print === 'vocho' ? [d.base, d.draw, '#fffaf0', '#17151f']
    : [d.base, d.draw, d.heel, d.heel, d.draw, d.heel]
  return { name, yarns, heel: d.heel, chart }
}

// ── Knitted lettering: 5×7 letters, one base-32 digit per row ───────────────
const LETTERS: Record<string, number[]> = Object.fromEntries(
  ('Aehhvhhh|Buhhuhhu|Cehggghe|Duhhhhhu|Evgguggv|Fvgguggg|Gehgnhhf|Hhhhvhhh|Ie44444e|J72222ic|Khikokih|Lggggggv|Mhrllhhh|Nhpljhhh|Ñe0hpljh|Oehhhhhe'
    + '|Puhhuggg|Qehhhlid|Ruhhukih|Sfgge11u|Tv444444|Uhhhhhhe|Vhhhhha4|Whhhllrh|Xhha4ahh|Yhha4444|Zv1248gv|0ehjlphe|14c4444e|2eh1248v|3v2421he'
    + '|426aiv22|5vgu11he|668guhhe|7v124888|8ehhehhe|9ehhf12c|!4444404|?eh12404|.0000004|&cik8lid|-000v000')
    .split('|')
    .map((entry) => [entry[0], [...entry.slice(1)].map((d) => parseInt(d, 32))]),
)
LETTERS[' '] = [0, 0, 0, 0, 0, 0, 0]
/** Text as the machine can knit it: capitals, accents dropped except Ñ, unknown signs left as a gap. */
export const knittable = (text: string) => text.toUpperCase().replace(/[^Ñ]/g, (ch) => ch.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))

const on = (letter: string, x: number, y: number) => x >= 0 && x < 5 && y >= 0 && y < 7 ? ((LETTERS[letter]?.[y] ?? 0) >> (4 - x)) & 1 : 0

/** A name running down the leg, tops of the letters towards the instep (column 0), each stitch block 2×2. */
export function nameChart(text: string, cols: number): Chart {
  const word = `${knittable(text.trim()) || 'TU NOMBRE'} `, top = (cols - 14) >> 1
  return (r, c) => {
    if (c < top || c >= top + 14) return 0
    const along = Math.floor(r / 2) % (word.length * 6)
    return on(word[Math.floor(along / 6)], along % 6, (c - top) >> 1)
  }
}
/** The same letters running across a waistband. */
export const bandChart = (text: string): Chart => (r, c) => on(text[Math.floor(c / 6) % text.length], c % 6, r)
