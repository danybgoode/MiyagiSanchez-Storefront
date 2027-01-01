'use client'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Banner } from '@/components/feedback/Banner'
import { usePhotoUpload } from '@/app/components/estate/usePhotoUpload'
import type { Photo } from '@/lib/estate/property'
import { Section } from '../../_components/fields'
import Thumb from '../../_components/Thumb'
import type { usePanel } from '../../_components/usePanel'

export default function Photos({ id, photos, run, busy }: { id: string; photos: Photo[] } & Pick<ReturnType<typeof usePanel>, 'run' | 'busy'>) {
  const router = useRouter()
  const { state, upload } = usePhotoUpload(`/api/estate/photos/${id}`, () => router.refresh())
  const save = (next: Photo[], removed: string[] = []) => run('set_photos', { property: id, photos: next, removed }, { quiet: true })
  const swap = (i: number, j: number) => { const next = [...photos]; [next[i], next[j]] = [next[j], next[i]]; void save(next) }
  return (
    <Section title="Fotos" lead="La primera es la portada.">
      <label className={`btn btn-secondary w-fit cursor-pointer ${state.busy ? 'pointer-events-none opacity-60' : ''}`}>
        <i className="iconoir-media-image-plus" aria-hidden />Subir fotos
        <input type="file" accept="image/*" multiple className="sr-only" disabled={state.busy} onChange={(e) => { void upload(e.target.files); e.target.value = '' }} />
      </label>
      {state.busy && <p role="status" className="text-sm"><span>Subiendo fotos:</span> {state.done}/{state.total}</p>}
      {state.problems.length > 0 && <Banner variant="danger"><ul className="list-disc pl-4">{state.problems.map((x) => <li key={x}>{x}</li>)}</ul></Banner>}
      {photos.length > 0 && (
        <ul className="grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3">
          {photos.map((photo, i) => (
            <li key={photo.url} className="grid gap-1">
              <div className="relative"><Thumb url={photo.url} className="aspect-[4/3] w-full" />{i === 0 && <span className="badge badge-info absolute left-2 top-2">Portada</span>}{photo.kind === 'plan' && <span className="badge badge-neutral absolute right-2 top-2">Plano</span>}</div>
              <div className="flex items-center justify-between">
                <span className="flex">
                  <Button variant="ghost" size="sm" aria-label="Mover antes" disabled={i === 0 || busy !== null} onClick={() => swap(i, i - 1)}><i className="iconoir-arrow-left" aria-hidden /></Button>
                  <Button variant="ghost" size="sm" aria-label="Mover después" disabled={i === photos.length - 1 || busy !== null} onClick={() => swap(i, i + 1)}><i className="iconoir-arrow-right" aria-hidden /></Button>
                </span>
                <span className="flex">
                  <Button variant="ghost" size="sm" disabled={busy !== null} onClick={() => save(photos.map((x, k) => (k === i ? { ...x, kind: x.kind === 'plan' ? 'photo' : 'plan' } : x)))}>{photo.kind === 'plan' ? 'Es foto' : 'Es plano'}</Button>
                  <Button variant="ghost" size="sm" aria-label="Quitar foto" disabled={busy !== null} onClick={() => save(photos.filter((_, k) => k !== i), [photo.url])}><i className="iconoir-trash" aria-hidden /></Button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}
