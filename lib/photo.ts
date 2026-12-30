import r2ImageLoader from './image-loader'
import { LOADER_DEVICE_WIDTHS } from './image-variant'
import { isResizableImage } from './image-hosts'

/**
 * Attributes for a plain `<img>` that shows a shop's photo at the size it is displayed (audit, 2026-12-30: shop and
 * product pages sent the original upload, up to 11 MB, for a 360 px slot).
 *
 * The host is a constant, not `R2_PUBLIC_URL`, because client components need it too and that variable exists only on
 * the server: reading it would render one URL on the server and another in the browser. A photo on any other host is
 * returned untouched, since the resizer answers 400 for it.
 */
export const PHOTO_HOST = 'pub-f9f92a072d404a8ca99c2cb4f4562b04.r2.dev'
const HOSTS = new Set([PHOTO_HOST])

export type PhotoAttrs = { src: string; srcSet?: string; sizes?: string }

/** `sizes` is the CSS width of the slot; the browser picks the smallest file that fills it. */
export function photoAttrs(url: string, sizes: string): PhotoAttrs {
  if (!isResizableImage(url, HOSTS)) return { src: url }
  return {
    src: r2ImageLoader({ src: url, width: 828 }),
    srcSet: LOADER_DEVICE_WIDTHS.map((width) => `${r2ImageLoader({ src: url, width })} ${width}w`).join(', '),
    sizes,
  }
}

/** A logo or thumbnail with one fixed small size. */
export function thumbSrc(url: string, width: 64 | 96 | 384 = 96): string {
  return isResizableImage(url, HOSTS) ? r2ImageLoader({ src: url, width }) : url
}
