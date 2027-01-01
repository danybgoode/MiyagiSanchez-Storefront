'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { PendingMark } from '@/app/components/LinkPending'

const ROOT = '/shop/manage/inmobiliaria'
const MAIN = [
  { label: 'Contactos', href: ROOT, icon: 'iconoir-user' },
  { label: 'Propiedades', href: `${ROOT}/propiedades`, icon: 'iconoir-home-simple' },
  { label: 'Portales', href: `${ROOT}/portales`, icon: 'iconoir-megaphone' },
  { label: 'Artículos', href: `${ROOT}/articulos`, icon: 'iconoir-page' },
  { label: 'Mi sitio', href: `${ROOT}/sitio`, icon: 'iconoir-settings' },
]
const ACCOUNT = [
  { label: 'Trabajar con Claude', href: '/shop/manage/settings/agentes', icon: 'iconoir-sparks' },
  { label: 'Tu dominio', href: '/shop/manage/canal-propio', icon: 'iconoir-internet' },
  { label: 'Tu plan', href: '/shop/manage/plan', icon: 'iconoir-credit-card' },
]
const isOn = (href: string, at: string) => (href === ROOT ? at === ROOT || at.startsWith(`${ROOT}/contactos`) : at === href || at.startsWith(`${href}/`))

/** An agency sells no products: its panel has five places, all of them on the phone's bar. */
export default function EstateNav({ waiting, siteUrl }: { waiting: number; siteUrl: string }) {
  const at = usePathname() ?? ''
  const rail = (e: { label: string; href: string; icon: string }) => {
    const on = isOn(e.href, at)
    return (
      <Link key={e.href} href={e.href} aria-current={on ? 'page' : undefined} className="pressable flex items-center gap-2.5 rounded-[var(--r-lg)] px-3 py-2 text-sm no-underline" style={{ color: on ? 'var(--accent-ink)' : 'var(--fg-muted)', background: on ? 'var(--accent-soft)' : 'transparent', fontWeight: on ? 600 : 400 }}>
        <i className={e.icon} style={{ fontSize: 18, lineHeight: 1 }} aria-hidden />{e.label}
        {e.href === ROOT && waiting > 0 && <span className="badge badge-warning ml-auto">{waiting}</span>}
        <PendingMark />
      </Link>
    )
  }
  return (
    <>
      <nav aria-label="Tu inmobiliaria" className="hidden md:flex flex-col gap-1 w-[200px] shrink-0 sticky top-4 self-start">
        {MAIN.map(rail)}
        <hr className="my-3 border-[var(--border)]" />
        {ACCOUNT.map(rail)}
        <a href={siteUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 px-3 py-2 text-sm no-underline text-[var(--accent)]"><i className="iconoir-open-new-window" style={{ fontSize: 18, lineHeight: 1 }} aria-hidden />Ver mi sitio</a>
      </nav>
      <nav aria-label="Tu inmobiliaria" className="glass-liquid flex md:hidden" style={{ position: 'fixed', bottom: 'max(16px, env(safe-area-inset-bottom))', left: '50%', transform: 'translateX(-50%)', width: 'calc(100% - 24px)', maxWidth: 480, height: 58, zIndex: 100, alignItems: 'stretch', padding: '0 4px', borderRadius: 28 }}>
        {MAIN.map((e) => {
          const on = isOn(e.href, at)
          return (
            <Link key={e.href} href={e.href} aria-current={on ? 'page' : undefined} className="pressable relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 no-underline" style={{ color: on ? 'var(--accent)' : 'var(--fg-muted)' }}>
              <i className={e.icon} style={{ fontSize: 20, lineHeight: 1 }} aria-hidden />
              <span style={{ fontSize: 11 }}>{e.label}</span>
              {e.href === ROOT && waiting > 0 && <span aria-hidden style={{ position: 'absolute', top: 9, left: 'calc(50% + 8px)', width: 8, height: 8, borderRadius: 'var(--r-pill)', background: 'var(--warning)' }} />}
              <PendingMark />
            </Link>
          )
        })}
      </nav>
    </>
  )
}
/** The bar holds the five daily places; the rest of her account sits at the foot of «Mi sitio» on a phone. */
export function AccountLinks({ siteUrl }: { siteUrl: string }) {
  return (
    <div className="grid gap-1 md:hidden">
      <a href={siteUrl} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center gap-2.5 no-underline text-[var(--accent)]"><i className="iconoir-open-new-window" aria-hidden />Ver mi sitio</a>
      {ACCOUNT.map((e) => <Link key={e.href} href={e.href} className="flex min-h-11 items-center gap-2.5 no-underline"><i className={e.icon} aria-hidden />{e.label}</Link>)}
    </div>
  )
}
