/* eslint-disable @next/next/no-img-element -- the site's own prepared photos and R2 files, small, behind a login */
export default function Thumb({ url, className = 'h-16 w-22 shrink-0' }: { url?: string; className?: string }) {
  const src = !url ? null : url.startsWith('/estate/') ? `${url}-640.webp` : `/api/img?url=${encodeURIComponent(url)}&w=384`
  return src ? <img src={src} alt="" loading="lazy" className={`${className} rounded-[var(--r-sm)] object-cover`} /> : <span className={`${className} grid place-items-center rounded-[var(--r-sm)] bg-[var(--surface-muted)] text-[var(--fg-muted)]`}><i className="iconoir-media-image" aria-hidden /></span>
}
