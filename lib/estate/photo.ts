import 'server-only'
/**
 * A photo from her phone becomes one clean file: turned the right way up, at most 2400 pixels, and without the hidden
 * data that says where and when it was taken (the exact spot of a house whose location is published as approximate).
 */
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { isR2Configured, uploadToR2 } from '@/lib/r2'
import { MAX_PHOTOS, type PropertyRow } from './property'
import { addPhoto, type EstateSite } from './store'

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024 // more never arrives whole: it is what the server accepts
export async function receivePhoto(site: Pick<EstateSite, 'id'>, row: PropertyRow, req: Request): Promise<{ status: number; body: Record<string, unknown> }> {
  const fail = (status: number, error: string) => ({ status, body: { ok: false, error } })
  if (row.photos.length >= MAX_PHOTOS) return fail(409, `Ya tiene ${MAX_PHOTOS} fotos. Quita alguna para subir más.`)
  if (!isR2Configured()) return fail(503, 'No se pueden guardar fotos en este momento.')
  if (Number(req.headers.get('content-length') ?? 0) > MAX_UPLOAD_BYTES) return fail(413, 'La foto pesa más de 10 MB. Hazla más chica y vuelve a subirla.')
  const raw = Buffer.from(await req.arrayBuffer())
  if (!raw.length || raw.length > MAX_UPLOAD_BYTES) return fail(413, 'La foto pesa más de 10 MB o está vacía.')
  let clean: ArrayBuffer
  try {
    const image = sharp(raw, { limitInputPixels: 80_000_000 })
    const { format } = await image.metadata()
    if (!format || !['jpeg', 'png', 'webp', 'heif', 'avif'].includes(format)) return fail(415, 'Ese archivo no es una foto.')
    clean = await image.rotate().resize(2400, 2400, { fit: 'inside', withoutEnlargement: true }).flatten({ background: 'white' }).jpeg({ quality: 84, mozjpeg: true }).toBuffer().then((b) => new Uint8Array(b).buffer)
  } catch { return fail(415, 'No pudimos abrir esa foto. Prueba con una JPG.') }
  const kind = new URL(req.url).searchParams.get('kind') === 'plan' ? 'plan' : 'photo'
  try {
    const url = await uploadToR2(clean, `estate/${site.id}/${row.id}/${randomUUID()}.jpg`, 'image/jpeg')
    const count = await addPhoto(site, row, { url, kind })
    return count === null ? fail(409, 'No se pudo agregar la foto. Recarga la página.') : { status: 200, body: { ok: true, photo: { url, kind }, count } }
  } catch (error) {
    console.error('[estate] photo not stored:', error)
    return fail(502, 'No se pudo guardar la foto. Intenta de nuevo.')
  }
}
