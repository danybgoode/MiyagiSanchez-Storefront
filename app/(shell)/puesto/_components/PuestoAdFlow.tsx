'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { Banner } from '@/components/feedback/Banner'
import BodyPortal from '@/components/ui/BodyPortal'
import LazySignUp from '@/app/components/clerk-lazy/LazySignUp'
import TurnstileWidget from '@/app/(shell)/p2s/_components/TurnstileWidget'
import { runIntake } from '@/lib/prompt-to-shop/client'
import { pushAnalyticsEvent } from '@/lib/analytics-events'
import { marketplaceText, whatsappShareUrl, PUESTO_LISTING_CAP, type PuestoExample, type PuestoMode, type RatePeriod } from '@/lib/puesto'

/**
 * `/puesto` v3 (epic puesto-tier, after Daniel's phone walkthrough): the ads promise ONE thing, published. So:
 *   1. describe it in one sentence (or one photo) — the shared intake routes, Turnstile, limits and screen;
 *   2. see the AD as a buyer will — every field editable in place, nothing required;
 *   3. «Publicar mi anuncio» — signed out, that button IS the sign-up (Clerk's own sheet, hash-routed over this page);
 *      coming back from it publishes by itself, no second tap;
 *   4. land on the share screen — the moment of value, and the campaign's conversion (the first live listing).
 *
 * The draft lives in localStorage so it survives the sign-up (a Google sign-up leaves and returns to
 * `/puesto?card=…&resume=1`). A `#/…` hash means a Clerk flow is mid-way and its sheet must stay mounted.
 */

type Ad = {
  title: string
  description: string
  category: string
  mode: PuestoMode
  price: string
  ratePeriod: RatePeriod
  imageUrl: string | null
}
type Published = { url: string; slug: string; opened: boolean; firstListing: boolean; productId: string }
type Step = 'describe' | 'reading' | 'preview' | 'publishing' | 'done'

const STORE_KEY = 'puesto-ad-v3'
const STORE_TTL_MS = 24 * 60 * 60 * 1000
const MODE_LABEL: Record<PuestoMode, string> = { vender: 'Vendo', rentar: 'Rento', pedido: 'Sobre pedido' }
const PERIOD_LABEL: Record<RatePeriod, string> = { dia: 'día', semana: 'semana', mes: 'mes' }

/** What signing up gets them, said next to the one button (Daniel: "encourage them here"). */
const BENEFITS = [
  'Tu Puesto con tu nombre y un link para compartir',
  'Un chat que contesta «¿sigue disponible?» por ti',
  'Ofertas: tú decides si aceptas',
  'Cobra con tarjeta, transferencia o efectivo',
  `Hasta ${PUESTO_LISTING_CAP} cosas gratis, sin comisión`,
]

function save(cardId: string, ad: Ad) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify({ cardId, ad, at: Date.now() })) } catch { /* private mode: memory only */ }
}
function load(): Ad | null {
  try {
    const raw = localStorage.getItem(STORE_KEY)
    if (!raw) return null
    const v = JSON.parse(raw) as { ad?: Ad; at?: number }
    return v.ad && typeof v.at === 'number' && Date.now() - v.at < STORE_TTL_MS ? v.ad : null
  } catch { return null }
}
function clear() { try { localStorage.removeItem(STORE_KEY) } catch { /* nothing stored */ } }

function subscribeHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}
const readClerkHash = () => window.location.hash.startsWith('#/')
const noHashOnServer = () => false

function priceLine(ad: Ad): string {
  const n = Number(ad.price)
  if (!Number.isFinite(n) || n <= 0) return 'Pon tu precio'
  const p = `$${n.toLocaleString('es-MX')}`
  return ad.mode === 'rentar' ? `${p} por ${PERIOD_LABEL[ad.ratePeriod]}` : ad.mode === 'pedido' ? `Desde ${p}` : p
}

export default function PuestoAdFlow({ cardId, siteKey, signedIn, resume, examples, categories, intro, outro }: {
  cardId: string
  siteKey: string | null
  signedIn: boolean
  resume: boolean
  examples: readonly PuestoExample[]
  categories: Array<{ key: string; label: string }>
  /** The ad's cartulina and the headline: shown on the first step only, so the preview is about THEIR ad. */
  intro?: ReactNode
  /** The card's three promises and the chips, under the first step only. */
  outro?: ReactNode
}) {
  const [step, setStep] = useState<Step>('describe')
  const [text, setText] = useState('')
  const [ad, setAd] = useState<Ad | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const [error, setError] = useState<{ message: string; full?: boolean } | null>(null)
  const [published, setPublished] = useState<{ result: Published; ad: Ad } | null>(null)
  const [sheet, setSheet] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)
  const photoRef = useRef<HTMLInputElement | null>(null)
  const autoPublished = useRef(false)
  const clerkHash = useSyncExternalStore(subscribeHash, readClerkHash, noHashOnServer)
  const sheetOpen = !signedIn && (sheet || clerkHash)
  const resumeHref = `/puesto?card=${encodeURIComponent(cardId)}&resume=1`
  const needsToken = !signedIn && !!siteKey
  const verified = !needsToken || !!token

  const edit = (patch: Partial<Ad>) => setAd((a) => {
    if (!a) return a
    const next = { ...a, ...patch }
    save(cardId, next)
    return next
  })

  const publish = useCallback(async (a: Ad) => {
    setError(null)
    setStep('publishing')
    try {
      const res = await fetch('/api/puesto/publish', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: a.title, description: a.description, category: a.category, mode: a.mode, price: Number(a.price),
          ratePeriod: a.ratePeriod, delivery: { ship: false }, imageUrl: a.imageUrl ?? undefined,
        }),
      })
      const data = (await res.json().catch(() => null)) as (Published & { ok?: boolean; error?: string; code?: string }) | null
      if (!res.ok || !data?.ok) {
        setStep('preview')
        setError({ message: data?.error ?? 'No pudimos publicarlo. Inténtalo de nuevo.', full: data?.code === 'puesto_full' })
        return
      }
      pushAnalyticsEvent(
        data.firstListing ? 'puesto_first_listing' : 'puesto_listing_published',
        { mode: a.mode, card: cardId },
        data.firstListing ? { dedupeKey: `puesto_first_${data.slug}` } : undefined,
      )
      clear()
      setPublished({ result: data, ad: a })
      setStep('done')
    } catch {
      setStep('preview')
      setError({ message: 'Se cortó la conexión. Inténtalo de nuevo.' })
    }
  }, [cardId])

  // Back from the sign-up (or a reload): a stored ad returns to the preview, and publishes once if signed in.
  useEffect(() => {
    const stored = load()
    if (!stored) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore from localStorage after hydration
    setAd(stored)
    setStep('preview')
    if (signedIn && resume && !autoPublished.current) {
      autoPublished.current = true
      void publish(stored)
    }
  }, [signedIn, resume, publish])

  async function read(kind: 'text' | 'photo', file?: File) {
    setError(null)
    setStep('reading')
    const answer = await runIntake(kind, { text: kind === 'text' ? text.trim() : undefined, file, turnstileToken: token ?? '', locale: 'es', marketHint: 'mx' }, 'No pudimos leerlo. Inténtalo de nuevo.')
    setToken(null)
    setResetKey((k) => k + 1)
    if (!answer.ok) { setStep('describe'); setError({ message: answer.message }); return }
    const row = answer.seedRows[0] as { title?: string; description?: string; category?: string; price?: number; images?: string[]; listing_type?: string } | undefined
    if (!row?.title) { setStep('describe'); setError({ message: 'No pudimos armar tu anuncio con eso. Cuéntanos un poco más.' }); return }
    pushAnalyticsEvent('puesto_photo_read', { card: cardId, input: kind })
    const mode: PuestoMode = answer.mode ?? (row.listing_type === 'rental' ? 'rentar' : 'vender')
    const next: Ad = {
      title: row.title,
      description: row.description ?? '',
      category: row.category && categories.some((c) => c.key === row.category) ? row.category : 'otros',
      mode,
      price: row.price ? String(row.price) : '',
      ratePeriod: 'dia',
      imageUrl: row.images?.[0] ?? null,
    }
    setAd(next)
    save(cardId, next)
    setStep('preview')
  }

  function onPublish() {
    if (!ad) return
    save(cardId, ad)
    if (!signedIn) { setSheet(true); return }
    void publish(ad)
  }

  async function copy(value: string, what: string) {
    try { await navigator.clipboard.writeText(value); setCopied(what) } catch { setCopied(null) }
    setTimeout(() => setCopied(null), 1800)
  }

  function another() {
    setPublished(null)
    setAd(null)
    setText('')
    setStep('describe')
  }

  const canPublish = !!ad && ad.title.trim().length >= 5 && Number(ad.price) >= 2 && step !== 'publishing'

  return (
    <div className="grid gap-4" style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <input ref={photoRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read('photo', f) }} />

      {step === 'describe' ? intro : null}

      {step === 'describe' && (
        <form className="card-panel grid gap-3" style={{ padding: 'var(--s-5, 20px)' }} onSubmit={(e) => { e.preventDefault(); if (text.trim().length >= 3 && verified) void read('text') }}>
          <label htmlFor="puesto-text" className="t-h3" style={{ margin: 0, letterSpacing: 0 }}>¿Qué quieres publicar?</label>
          <textarea id="puesto-text" className="input" rows={3} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder={examples[0]?.text ?? 'Vendo mi bici casi nueva'} style={{ resize: 'vertical', minHeight: 84 }} />
          <div>
            <p className="t-small" style={{ margin: '0 0 var(--s-2)', color: 'var(--fg-muted)' }}>O toca un ejemplo</p>
            <div className="flex flex-wrap gap-2">
              {examples.map((ex) => <button key={ex.label} type="button" className="chip" onClick={() => setText(ex.text)}>{ex.label}</button>)}
            </div>
            {needsToken && siteKey ? <TurnstileWidget siteKey={siteKey} onToken={setToken} resetKey={resetKey} /> : null}
          </div>
          {error && <Banner variant="warning">{error.message}</Banner>}
          <Button type="submit" variant="primary" size="lg" disabled={text.trim().length < 3 || !verified}>Ver mi anuncio <i className="iconoir-arrow-right" aria-hidden="true" /></Button>
          <button type="button" className="btn btn-secondary" disabled={!verified} onClick={() => photoRef.current?.click()}><i className="iconoir-camera" aria-hidden="true" /> O tómale foto</button>
          {needsToken && !token ? <p className="t-small" style={{ margin: 0, color: 'var(--fg-muted)' }}>Un momento: estamos verificando que eres tú.</p> : null}
        </form>
      )}

      {step === 'describe' ? outro : null}

      {step === 'reading' && (
        <div className="card" style={{ padding: 'var(--s-6, 24px)', textAlign: 'center', display: 'grid', gap: 8 }} role="status">
          <i className="iconoir-sparks" aria-hidden="true" style={{ fontSize: 28 }} />
          <p className="t-h3" style={{ margin: 0 }}>Escribiendo tu anuncio…</p>
          <p className="t-small" style={{ margin: 0 }}>Título, descripción, categoría y un precio sugerido.</p>
        </div>
      )}

      {(step === 'preview' || step === 'publishing') && ad && (
        <section className="grid gap-4" aria-labelledby="puesto-preview-title">
          <h2 id="puesto-preview-title" className="t-h2" style={{ margin: 0 }}>Así se verá tu anuncio</h2>
          <article className="card-tile" style={{ overflow: 'hidden' }}>
            {ad.imageUrl
              // eslint-disable-next-line @next/next/no-img-element -- the visitor's own photo, already on our bucket
              ? <img src={ad.imageUrl} alt="" className="w-full object-cover" style={{ height: 240 }} />
              : <div className="w-full flex flex-col items-center justify-center gap-1" style={{ height: 180, background: 'var(--bg-sunk)', color: 'var(--fg-muted)' }}>
                  <i className="iconoir-camera" aria-hidden="true" style={{ fontSize: 30 }} />
                  <span className="t-small">Agrega una foto después de publicar</span>
                </div>}
            <div className="p-3 grid gap-2">
              <div className="flex flex-wrap gap-2">
                {(['vender', 'rentar', 'pedido'] as const).map((m) => (
                  <button key={m} type="button" className="chip" aria-pressed={ad.mode === m} style={ad.mode === m ? { background: 'var(--fg)', color: 'var(--bg)', borderColor: 'var(--fg)' } : undefined} onClick={() => edit({ mode: m })}>{MODE_LABEL[m]}</button>
                ))}
              </div>
              <input className="input" aria-label="Título" value={ad.title} maxLength={100} onChange={(e) => edit({ title: e.target.value })} style={{ fontWeight: 600 }} />
              <div className="flex gap-2 items-center flex-wrap">
                <label className="t-price flex items-center gap-1" style={{ fontSize: 'var(--t-lg, 20px)' }}>
                  {ad.mode === 'pedido' ? 'Desde $' : '$'}
                  <input className="input" aria-label="Precio" inputMode="decimal" value={ad.price} onChange={(e) => edit({ price: e.target.value.replace(/[^\d.]/g, '') })} style={{ width: 120 }} />
                </label>
                {ad.mode === 'rentar' && (
                  <select className="input" aria-label="Por" value={ad.ratePeriod} onChange={(e) => edit({ ratePeriod: e.target.value as RatePeriod })} style={{ width: 'auto' }}>
                    <option value="dia">por día</option><option value="semana">por semana</option><option value="mes">por mes</option>
                  </select>
                )}
                <select className="input" aria-label="Categoría" value={ad.category} onChange={(e) => edit({ category: e.target.value })} style={{ width: 'auto' }}>
                  {categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                </select>
              </div>
              <textarea className="input" aria-label="Descripción" rows={3} maxLength={2000} value={ad.description} onChange={(e) => edit({ description: e.target.value })} />
              <p className="t-small" style={{ margin: 0, color: 'var(--fg-muted)' }}>{priceLine(ad)} · Tu Puesto en Miyagi Sánchez</p>
            </div>
          </article>

          {error && <Banner variant={error.full ? 'info' : 'warning'}>{error.message}{error.full ? <> <Link href="/shop/manage/negocio">Ver Plan Tienda</Link></> : null}</Banner>}

          <div className="card-panel grid gap-3" style={{ padding: 'var(--s-5, 20px)' }}>
            <p className="t-h3" style={{ margin: 0, letterSpacing: 0 }}>Publícalo gratis y recibe:</p>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
              {BENEFITS.map((b) => <li key={b} className="flex gap-2 items-start"><i className="iconoir-check" aria-hidden="true" style={{ color: 'var(--color-success)' }} />{b}</li>)}
            </ul>
            <Button variant="primary" size="lg" disabled={!canPublish} onClick={onPublish}>
              {step === 'publishing' ? 'Publicando…' : 'Publicar mi anuncio'}
            </Button>
            {!signedIn ? <p className="t-small" style={{ margin: 0, textAlign: 'center', color: 'var(--fg-muted)' }}>Solo te pedimos crear tu cuenta. Es gratis.</p> : null}
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setStep('describe'); setError(null) }}>Empezar de nuevo</button>
        </section>
      )}

      {step === 'done' && published && (
        <section className="grid gap-4" aria-live="polite">
          <h2 className="t-h1" style={{ margin: 0, textAlign: 'center' }}>¡Tu anuncio ya está publicado!</h2>
          <p className="t-small" style={{ margin: 0, textAlign: 'center' }}>{published.result.opened ? 'Y tu Puesto ya está abierto. ' : ''}Compártelo donde ya vendes:</p>
          <a className="btn btn-primary btn-lg" href={whatsappShareUrl(marketplaceText({ title: published.ad.title, price: Number(published.ad.price), mode: published.ad.mode, ratePeriod: published.ad.ratePeriod }, published.result.url))} target="_blank" rel="noopener noreferrer">
            <i className="iconoir-chat-bubble" aria-hidden="true" /> Compartir en WhatsApp
          </a>
          <Button onClick={() => void copy(marketplaceText({ title: published.ad.title, price: Number(published.ad.price), mode: published.ad.mode, ratePeriod: published.ad.ratePeriod }, published.result.url), 'mp')}>
            <i className="iconoir-copy" aria-hidden="true" /> {copied === 'mp' ? 'Copiado: pégalo en Marketplace o en tus grupos' : 'Copiar para Marketplace'}
          </Button>
          <div className="card" style={{ padding: 12, display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
            <a href={published.result.url} className="t-small" style={{ overflowWrap: 'anywhere' }}>{published.result.url.replace(/^https?:\/\//, '')}</a>
            <Button size="sm" onClick={() => void copy(published.result.url, 'link')}>{copied === 'link' ? 'Copiado' : 'Copiar'}</Button>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- the seller's own QR, generated per request */}
          <img src="/api/sell/shop/qr" alt="Código QR de tu Puesto" width={160} height={160} style={{ margin: '0 auto', border: '1px solid var(--border)', borderRadius: 8 }} />
          <Button variant="secondary" onClick={another}><i className="iconoir-plus" aria-hidden="true" /> Sube la siguiente</Button>
          <div className="grid gap-2">
            {!published.ad.imageUrl ? (
              <Link className="btn btn-ghost" href={`/sell/edit/${encodeURIComponent(published.result.productId)}`}><i className="iconoir-camera" aria-hidden="true" /> Agrega una foto</Link>
            ) : null}
            <Banner variant="neutral">
              <b>Acepta tarjeta.</b> Conéctate en un par de minutos. El cobro con tarjeta tiene su propia tarifa; Miyagi Sánchez no te cobra comisión.{' '}
              <Link href="/shop/manage/settings/pagos/wizard">Conectar</Link>
            </Banner>
          </div>
          <p className="t-small" style={{ margin: 0, textAlign: 'center' }}><Link href="/shop/manage">Ir a mi Puesto</Link></p>
        </section>
      )}

      {sheetOpen ? (
        <BodyPortal>
          <div role="dialog" aria-modal="true" aria-labelledby="puesto-signup-title" style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgb(0 0 0 / 0.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
            <div style={{ width: '100%', maxWidth: 520, background: 'var(--bg)', borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 20, paddingBottom: 'calc(20px + env(safe-area-inset-bottom))', maxHeight: '92vh', overflowY: 'auto', display: 'grid', gap: 12 }}>
              <div className="flex items-start justify-between gap-3">
                <div className="grid gap-1">
                  <h2 id="puesto-signup-title" className="t-h3" style={{ margin: 0 }}>Crea tu cuenta y tu anuncio se publica</h2>
                  <p className="t-small" style={{ margin: 0 }}>Es gratis. Tu Puesto se abre con tu nombre.</p>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" aria-label="Cerrar" onClick={() => { setSheet(false); if (window.location.hash.startsWith('#/')) history.replaceState(null, '', window.location.pathname + window.location.search) }}>
                  <i className="iconoir-xmark" aria-hidden="true" />
                </button>
              </div>
              <div className="flex justify-center">
                <LazySignUp routing="hash" fallbackRedirectUrl={resumeHref} signInFallbackRedirectUrl={resumeHref} signInUrl={`/sign-in?redirect_url=${encodeURIComponent(resumeHref)}`} />
              </div>
            </div>
          </div>
        </BodyPortal>
      ) : null}
    </div>
  )
}
