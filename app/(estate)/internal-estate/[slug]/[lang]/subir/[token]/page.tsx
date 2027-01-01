import type { Metadata } from 'next'
import { propertyByPhotoLink } from '@/lib/estate/store'
import { MAX_PHOTOS } from '@/lib/estate/property'
import Uploader from './Uploader'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Subir fotos', robots: { index: false, follow: false }, referrer: 'no-referrer' }

/** The page behind the link Claude gives her (D15): one property, one button, 24 hours. */
export default async function UploadPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const row = await propertyByPhotoLink(token)
  if (!row) return <main className="es-missing"><h1>Este enlace ya venció</h1><p>Duran 24 horas. Pide uno nuevo.</p></main>
  return <main className="es-upload"><h1>{row.data.title.es || `Propiedad ${row.ref}`}</h1><Uploader token={token} have={row.photos.length} max={MAX_PHOTOS} /></main>
}
