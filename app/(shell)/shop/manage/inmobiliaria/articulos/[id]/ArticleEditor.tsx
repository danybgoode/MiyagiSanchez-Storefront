'use client'
import { useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import type { ArticleData } from '@/lib/estate/article'
import { Area, Input, Section } from '../../_components/fields'
import { usePanel } from '../../_components/usePanel'

export default function ArticleEditor({ id, data, published, url }: { id: string | null; data: ArticleData | null; published: boolean; url: string | null }) {
  const { run, busy, toast } = usePanel()
  const router = useRouter(), form = useRef<HTMLFormElement>(null)
  async function save(publish: boolean) {
    const r = await run('save_article', { ...Object.fromEntries(new FormData(form.current!)), id: id ?? '', published: publish })
    if (r.ok && !id) router.replace(`/shop/manage/inmobiliaria/articulos/${(r.data as { id: string }).id}`)
  }
  return (
    <form ref={form} className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void save(published) }}>
      <Section title="En español">
        <Input label="Título" name="title_es" defaultValue={data?.es.title} maxLength={120} required />
        <Input label="Resumen" name="summary_es" defaultValue={data?.es.summary} maxLength={300} hint="Una o dos frases. Es lo que se lee en Google." />
        <Area label="Texto" name="body_es" defaultValue={data?.es.body} rows={14} hint="Deja una línea vacía entre párrafos. Empieza una línea con ## para un subtítulo, o con un guion para una lista." />
      </Section>
      <Section title="En inglés" lead="Si lo dejas vacío, el artículo no aparece en el sitio en inglés.">
        <Input label="Título en inglés" name="title_en" defaultValue={data?.en.title} maxLength={120} />
        <Input label="Resumen en inglés" name="summary_en" defaultValue={data?.en.summary} maxLength={300} />
        <Area label="Texto en inglés" name="body_en" defaultValue={data?.en.body} rows={8} />
      </Section>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" type="button" loading={busy === 'save_article'} onClick={() => save(true)}>{published ? 'Guardar cambios' : 'Publicar'}</Button>
        <Button type="button" disabled={busy !== null} onClick={() => save(false)}>{published ? 'Quitar del sitio' : 'Guardar borrador'}</Button>
        {url && <a href={url} target="_blank" rel="noopener noreferrer" className="text-sm">Ver en mi sitio</a>}
      </div>
      {toast}
    </form>
  )
}
