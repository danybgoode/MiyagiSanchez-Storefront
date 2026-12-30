import { createHash } from 'node:crypto'
import { encodeImage } from './image-encode'
import { createImageQueue } from './image-queue'
import { LOADER_DEVICE_WIDTHS, LOADER_IMAGE_WIDTHS, type OutputFormat } from './image-variant'
import { readFromR2, uploadToR2 } from './r2'

/**
 * Every resized photo is kept in our own storage, so each size is made once ever, not once per Cloudflare location and
 * again after every eviction. Keys are a hash of everything that decides the pixels; the source URL is immutable.
 */

export type Encoded = { body: Buffer; contentType: string }
type Shape = { width: number; quality: number; format: OutputFormat }

const encodes = createImageQueue<Encoded>(2)

export function variantKey(src: string, { width, quality, format }: Shape): string {
  const hash = createHash('sha256').update(`${src}|${width}|${quality}|${format}`).digest('hex')
  return `variants/v1/${hash}.${format}`
}

export async function readVariant(src: string, shape: Shape): Promise<Encoded | null> {
  const body = await readFromR2(variantKey(src, shape))
  return body ? { body, contentType: `image/${shape.format}` } : null
}

/** Make one size, at most two at a time across the process, and store it without making the visitor wait. */
export function makeVariant(src: string, shape: Shape, load: () => Promise<Buffer>): Promise<Encoded> {
  const key = variantKey(src, shape)
  return encodes(key, async () => {
    const encoded = await encodeImage(await load(), shape)
    const bytes = new Uint8Array(encoded.body)
    void uploadToR2(bytes.buffer, key, encoded.contentType).catch((error) => {
      console.error('[image-variants] store failed:', error instanceof Error ? error.message : error)
    })
    return encoded
  })
}

export async function warmVariants(src: string, source: Buffer): Promise<void> {
  // One after another on purpose: warming must never take both slots from a visitor who is waiting.
  for (const width of [...LOADER_DEVICE_WIDTHS, ...LOADER_IMAGE_WIDTHS]) {
    await makeVariant(src, { width, quality: 75, format: 'webp' }, async () => source)
  }
}
