/** Articles in both languages. Plain text with two marks: a line starting with «## » is a heading, «- » a list item. */
import type { Lang } from './catalog'
import { slugify } from './text'

export interface ArticleText { title: string; summary: string; body: string }
export type ArticleData = Record<Lang, ArticleText>
export interface ArticleRow { id: string; slug: string; published: boolean; data: ArticleData; published_at: string | null; updated_at: string }

const blank = (): ArticleText => ({ title: '', summary: '', body: '' })
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim().slice(0, max) : undefined)

export function parseArticle(input: Record<string, unknown>, base?: ArticleData): { ok: true; data: ArticleData } | { ok: false; error: string } {
  const data: ArticleData = { es: { ...blank(), ...base?.es }, en: { ...blank(), ...base?.en } }
  for (const lang of ['es', 'en'] as const) for (const [field, max] of [['title', 120], ['summary', 300], ['body', 20_000]] as const) {
    const v = clean(input[`${field}_${lang}`], max)
    if (v !== undefined) data[lang][field] = v
  }
  if (data.es.title.length < 5) return { ok: false, error: 'Escribe el título en español.' }
  if (data.es.body.length < 40) return { ok: false, error: 'Escribe el texto en español.' }
  return { ok: true, data }
}
export const articleSlug = (data: ArticleData): string => slugify(data.es.title) || 'articulo'

/** An article with no English text is not listed in English: half a translation reads worse than none. */
export const inLanguage = (data: ArticleData, lang: Lang): ArticleText | null => (data[lang]?.title && data[lang]?.body ? data[lang] : null)

export type Block = { kind: 'h' | 'p'; text: string } | { kind: 'ul'; items: string[] }
export function blocks(body: string): Block[] {
  const out: Block[] = []
  for (const part of body.split(/\n\s*\n/)) {
    let para: string[] = [], items: string[] = []
    const flush = () => {
      if (items.length) out.push({ kind: 'ul', items })
      if (para.length) out.push({ kind: 'p', text: para.join(' ') })
      para = []; items = []
    }
    for (const raw of part.split('\n')) {
      const line = raw.trim()
      if (line.startsWith('## ')) { flush(); out.push({ kind: 'h', text: line.slice(3).trim() }) }
      else if (line.startsWith('- ')) { if (para.length) flush(); items.push(line.slice(2).trim()) }
      else if (line) { if (items.length) flush(); para.push(line) }
    }
    flush()
  }
  return out
}
