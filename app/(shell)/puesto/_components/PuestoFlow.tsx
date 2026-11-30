'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { Banner } from '@/components/feedback/Banner'
import BodyPortal from '@/components/ui/BodyPortal'
import LazySignUp from '@/app/components/clerk-lazy/LazySignUp'
import TurnstileWidget from '@/app/(shell)/p2s/_components/TurnstileWidget'
import { runIntake } from '@/lib/prompt-to-shop/client'
import { pushAnalyticsEvent } from '@/lib/analytics-events'
import { marketplaceText, whatsappShareUrl, PUESTO_LISTING_CAP, type CardPreset, type PuestoMode, type RatePeriod } from '@/lib/puesto'
import Cartulina from './Cartulina'

/**
 * The /puesto flow (epic puesto-tier, screens 2–5): landing → photo → the listing writes itself → «Publicar» (sign-up
 * HERE, never before) → the share screen.
 *
 * The draft lives in localStorage so it survives the sign-up: Clerk's sheet is hash-routed over this page, and a
 * Google sign-up leaves and comes back to `/puesto?card=…&resume=1`, where a stored draft publishes by itself. The
 * same hash trick as the shop builder's KeepSheet: a `#/…` hash means a Clerk flow is mid-way and must stay mounted.
 */

type Draft = {
  title: string
  description: string
  category: string
  mode: PuestoMode
  price: string
  ratePeriod: RatePeriod
  leadDays: string
  ship: boolean
  meetPoint: string
  imageUrl: string | null
}

type Published = { url: string; slug: string; opened: boolean; firstListing: boolean }
type Step = 'landing' | 'reading' | 'review' | 'publishing' | 'done'

const STORE_KEY = 'puesto-draft-v1'
const STORE_TTL_MS = 24 * 60 * 60 * 1000

function emptyDraft(preset: CardPreset, mode: PuestoMode | null): Draft {
  return { title: '', description: '', category: preset.category ?? 'otros', mode: mode ?? preset.mode, price: '', ratePeriod: 'dia', leadDays: '', ship: false, meetPoint: '', imageUrl: null }
}

function saveDraft(cardId: string, draft: Draft) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify({ cardId, draft, at: Date.now() })) } catch { /* private mode: the draft lives in memory only */ }
}
function loadDraft(): { cardId: string; draft: Draft } | null {
  try {
    const raw = localStorage.getItem(STORE_KEY)
    if (!raw) return null
    const v = JSON.parse(raw) as { cardId?: string; draft?: Draft; at?: number }
    if (!v.draft || typeof v.at !== 'number' || Date.now() - v.at > STORE_TTL_MS) return null
    return { cardId: v.cardId ?? 'f-pasele', draft: v.draft }
  } catch { return null }
}
function clearDraft() { try { localStorage.removeItem(STORE_KEY) } catch { /* nothing stored */ } }

function subscribeHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}
const readClerkHash = () => window.location.hash.startsWith('#/')
const noClerkHashOnServer = () => false

const MODE_LABEL: Record<PuestoMode, string> = { vender: 'Vender', rentar: 'Rentar', pedido: 'Sobre pedido' }

export default function PuestoFlow({
  cardId, preset, modeOverride, siteKey, signedIn, resume, categories,
}: {
  cardId: string
  preset: CardPreset
  modeOverride: PuestoMode | null
  siteKey: string | null
  signedIn: boolean
  resume: boolean
  categories: Array<{ key: string; label: string }>
}) {
  const [step, setStep] = useState<Step>('landing')
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(preset, modeOverride))
  const [token, setToken] = useState<string | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const [error, setError] = useState<{ message: string; full?: boolean } | null>(null)
  const [published, setPublished] = useState<Published | null>(null)
  const [published1, setPublished1] = useState<Draft | null>(null)
  const [sheet, setSheet] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)
  const autoPublished = useRef(false)
  const clerkHash = useSyncExternalStore(subscribeHash, readClerkHash, noClerkHashOnServer)
  const sheetOpen = !signedIn && (sheet || clerkHash)
  const resumeHref = `/puesto?card=${encodeURIComponent(cardId)}&resume=1`

  const update = (patch: Partial<Draft>) => setDraft((d) => {
    const next = { ...d, ...patch }
    saveDraft(cardId, next)
    return next
  })

  const publish = useCallback(async (d: Draft) => {
    setError(null)
    setStep('publishing')
    try {
      const res = await fetch('/api/puesto/publish', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: d.title, description: d.description, category: d.category, mode: d.mode, price: Number(d.price),
          ratePeriod: d.ratePeriod, leadDays: d.leadDays ? Number(d.leadDays) : undefined,
          delivery: { ship: d.ship, meetPoint: d.meetPoint || undefined }, imageUrl: d.imageUrl ?? undefined,
        }),
      })
      const data = (await res.json().catch(() => null)) as (Published & { ok?: boolean; error?: string; code?: string }) | null
      if (!res.ok || !data?.ok) {
        setStep('review')
        setError({ message: data?.error ?? 'No pudimos publicarlo. Inténtalo de nuevo.', full: data?.code === 'puesto_full' })
        return
      }
      pushAnalyticsEvent(
        data.firstListing ? 'puesto_first_listing' : 'puesto_listing_published',
        { mode: d.mode, card: cardId },
        data.firstListing ? { dedupeKey: `puesto_first_${data.slug}` } : undefined,
      )
      clearDraft()
      setPublished1(d)
      setPublished({ url: data.url, slug: data.slug, opened: data.opened, firstListing: data.firstListing })
      setStep('done')
    } catch {
      setStep('review')
      setError({ message: 'Se cortó la conexión. Inténtalo de nuevo.' })
    }
  }, [cardId])

  // Back from sign-up (or a reload): a stored draft returns to the review, and publishes once if signed in.
  useEffect(() => {
    const stored = loadDraft()
    if (!stored) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore from localStorage after hydration
    setDraft(stored.draft)
    setStep('review')
    if (signedIn && resume && !autoPublished.current) {
      autoPublished.current = true
      void publish(stored.draft)
    }
  }, [signedIn, resume, publish])

  async function onPhoto(file: File | undefined) {
    if (!file) return
    setError(null)
    setStep('reading')
    const answer = await runIntake('photo', { file, turnstileToken: token ?? '', locale: 'es', marketHint: 'mx' }, 'No pudimos leer la foto. Inténtalo de nuevo.')
    setResetKey((k) => k + 1)
    if (!answer.ok) {
      setStep('landing')
      setError({ message: answer.message })
      return
    }
    const row = answer.seedRows[0] as { title?: string; description?: string; category?: string; price?: number; images?: string[] } | undefined
    pushAnalyticsEvent('puesto_photo_read', { card: cardId })
    const next: Draft = {
      ...draft,
      title: row?.title ?? '',
      description: row?.description ?? answer.description,
      category: row?.category && categories.some((c) => c.key === row.category) ? row.category : draft.category,
      price: row?.price ? String(row.price) : '',
      imageUrl: row?.images?.[0] ?? null,
    }
    setDraft(next)
    saveDraft(cardId, next)
    setStep('review')
  }

  function onPublishClick() {
    saveDraft(cardId, draft)
    if (!signedIn) { setSheet(true); return }
    void publish(draft)
  }

  async function copy(text: string, what: string) {
    try { await navigator.clipboard.writeText(text); setCopied(what) } catch { setCopied(null) }
    setTimeout(() => setCopied(null), 1800)
  }

  function another() {
    setPublished(null)
    setDraft(emptyDraft(preset, draft.mode))
    setStep('landing')
  }

  const needsToken = !signedIn && !!siteKey
  const photoReady = !needsToken || !!token
  const reviewValid = draft.title.trim().length >= 5 && Number(draft.price) >= 2 && (draft.ship || draft.meetPoint.trim().length > 0)

  return (
    <main style={{ width: '100%', maxWidth: 560, margin: '0 auto', boxSizing: 'border-box', padding: 'var(--s-6, 24px) var(--s-4, 16px) var(--s-8, 48px)', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 'var(--s-5, 20px)' }}>
      <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void onPhoto(e.target.files?.[0]); e.target.value = '' }} />

      {step === 'landing' && (
        <>
          <Cartulina preset={preset} />
          <h1 className="t-h1" style={{ margin: 0, textAlign: 'center', textWrap: 'balance' }}>Abre tu Puesto con una foto</h1>
          {error && <Banner variant="warning">{error.message}</Banner>}
          <Button variant="primary" size="lg" disabled={!photoReady} onClick={() => fileRef.current?.click()}>
            <i className="iconoir-camera" aria-hidden="true" /> {photoReady ? 'Tómale foto' : 'Un momento…'}
          </Button>
          {needsToken && siteKey ? <div className="flex justify-center"><TurnstileWidget siteKey={siteKey} onToken={setToken} resetKey={resetKey} /></div> : null}
          <button type="button" className="btn btn-ghost" onClick={() => setStep('review')}>o escribe qué vendes</button>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {preset.ticks.map((t) => <li key={t} className="flex gap-2 items-start"><i className="iconoir-check" aria-hidden="true" style={{ color: 'var(--color-success)' }} />{t}</li>)}
          </ul>
          <div className="flex flex-wrap gap-2 justify-center">
            <span className="chip">Gratis</span><span className="chip">Hasta {PUESTO_LISTING_CAP} cosas</span><span className="chip">0% comisión</span>
          </div>
          <p className="t-small" style={{ textAlign: 'center', margin: 0 }}><Link href="/shop/manage">Ya tengo Puesto</Link></p>
        </>
      )}

      {step === 'reading' && (
        <div className="card" style={{ padding: 'var(--s-6, 24px)', textAlign: 'center', display: 'grid', gap: 8 }} role="status">
          <i className="iconoir-sparks" aria-hidden="true" style={{ fontSize: 28 }} />
          <p className="t-h3" style={{ margin: 0 }}>Escribiendo tu anuncio…</p>
          <p className="t-small" style={{ margin: 0 }}>Unos segundos: título, descripción y categoría.</p>
        </div>
      )}

      {(step === 'review' || step === 'publishing') && (
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (reviewValid) onPublishClick() }}>
          <h1 className="t-h2" style={{ margin: 0 }}>Tu anuncio</h1>
          {draft.imageUrl
            // eslint-disable-next-line @next/next/no-img-element -- our own R2 photo, already resized by the intake
            ? <img src={draft.imageUrl} alt="" style={{ width: '100%', maxHeight: 260, objectFit: 'cover', borderRadius: 'var(--r-md, 12px)' }} />
            : <Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={!photoReady}><i className="iconoir-camera" aria-hidden="true" /> Agregar foto</Button>}
          {error && <Banner variant={error.full ? 'info' : 'warning'}>{error.message}{error.full ? <> <Link href="/shop/manage/negocio">Ver Plan Tienda</Link></> : null}</Banner>}
          <label className="grid gap-1"><span className="t-small">Título</span>
            <input className="input" value={draft.title} maxLength={100} onChange={(e) => update({ title: e.target.value })} placeholder="40 sillas plegables blancas" required /></label>
          <div role="radiogroup" aria-label="¿Qué haces con esto?" className="grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
            {(['vender', 'rentar', 'pedido'] as const).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={draft.mode === m} className={draft.mode === m ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'} onClick={() => update({ mode: m })}>{MODE_LABEL[m]}</button>
            ))}
          </div>
          <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label className="grid gap-1"><span className="t-small">{draft.mode === 'pedido' ? 'Precio desde' : 'Precio'}</span>
              <input className="input" inputMode="decimal" value={draft.price} onChange={(e) => update({ price: e.target.value.replace(/[^\d.]/g, '') })} placeholder="$" required /></label>
            {draft.mode === 'rentar' && (
              <label className="grid gap-1"><span className="t-small">Por</span>
                <select className="input" value={draft.ratePeriod} onChange={(e) => update({ ratePeriod: e.target.value as RatePeriod })}>
                  <option value="dia">Día</option><option value="semana">Semana</option><option value="mes">Mes</option>
                </select></label>
            )}
            {draft.mode === 'pedido' && (
              <label className="grid gap-1"><span className="t-small">Listo en (días)</span>
                <input className="input" inputMode="numeric" value={draft.leadDays} onChange={(e) => update({ leadDays: e.target.value.replace(/\D/g, '').slice(0, 3) })} placeholder="3" /></label>
            )}
            {draft.mode === 'vender' && (
              <label className="grid gap-1"><span className="t-small">Categoría</span>
                <select className="input" value={draft.category} onChange={(e) => update({ category: e.target.value })}>
                  {categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                </select></label>
            )}
          </div>
          {draft.mode !== 'vender' && (
            <label className="grid gap-1"><span className="t-small">Categoría</span>
              <select className="input" value={draft.category} onChange={(e) => update({ category: e.target.value })}>
                {categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select></label>
          )}
          <label className="grid gap-1"><span className="t-small">Descripción</span>
            <textarea className="input" rows={4} value={draft.description} maxLength={2000} onChange={(e) => update({ description: e.target.value })} /></label>
          <fieldset className="grid gap-2" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="t-small" style={{ marginBottom: 6 }}>Entrega</legend>
            <label className="flex gap-2 items-center"><input type="checkbox" checked={draft.ship} onChange={(e) => update({ ship: e.target.checked })} /> Envío</label>
            <input className="input" value={draft.meetPoint} maxLength={120} onChange={(e) => update({ meetPoint: e.target.value })} placeholder="Punto de entrega: abajo del reloj, Metro Insurgentes" />
          </fieldset>
          <Button variant="primary" size="lg" type="submit" disabled={!reviewValid || step === 'publishing'}>
            {step === 'publishing' ? 'Publicando…' : 'Publicar'}
          </Button>
          {!signedIn && <p className="t-small" style={{ margin: 0, textAlign: 'center' }}>Para publicar, entra o crea tu cuenta. Es gratis.</p>}
        </form>
      )}

      {step === 'done' && published && published1 && (
        <section className="grid gap-4" aria-live="polite">
          <h1 className="t-h1" style={{ margin: 0, textAlign: 'center' }}>{published.opened ? '¡Tu Puesto ya está abierto!' : 'Publicado en tu Puesto'}</h1>
          {/* eslint-disable-next-line @next/next/no-img-element -- the seller's own QR, generated per request */}
          <img src="/api/sell/shop/qr" alt="Código QR de tu Puesto" width={180} height={180} style={{ margin: '0 auto', border: '1px solid var(--border)', borderRadius: 8 }} />
          <div className="card" style={{ padding: 12, display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
            <a href={published.url} className="t-small" style={{ overflowWrap: 'anywhere' }}>{published.url.replace(/^https?:\/\//, '')}</a>
            <Button size="sm" onClick={() => void copy(published.url, 'link')}>{copied === 'link' ? 'Copiado' : 'Copiar'}</Button>
          </div>
          <a className="btn btn-primary btn-lg" href={whatsappShareUrl(marketplaceText({ title: published1.title, price: Number(published1.price), mode: published1.mode, ratePeriod: published1.ratePeriod }, published.url))} target="_blank" rel="noopener noreferrer">
            <i className="iconoir-chat-bubble" aria-hidden="true" /> Compartir en WhatsApp
          </a>
          <Button onClick={() => void copy(marketplaceText({ title: published1.title, price: Number(published1.price), mode: published1.mode, ratePeriod: published1.ratePeriod }, published.url), 'mp')}>
            {copied === 'mp' ? 'Copiado: pégalo en Marketplace o en tus grupos' : 'Copiar para Marketplace'}
          </Button>
          <Button onClick={another}><i className="iconoir-camera" aria-hidden="true" /> Sube la siguiente</Button>
          <a className="btn btn-ghost btn-sm" href="/api/sell/shop/qr" download>Descargar el QR para tu cartulina</a>
          <Banner variant="neutral">
            <b>Acepta tarjeta.</b> Conéctate en un par de minutos y cobra con tarjeta además de transferencia y efectivo. El cobro con tarjeta tiene su propia tarifa; Miyagi Sánchez no te cobra comisión.{' '}
            <Link href="/shop/manage/settings/pagos/wizard">Conectar</Link>
          </Banner>
          <p className="t-small" style={{ margin: 0, textAlign: 'center' }}><Link href="/shop/manage">Ir a mi panel</Link></p>
        </section>
      )}

      {sheetOpen ? (
        <BodyPortal>
          <div role="dialog" aria-modal="true" aria-labelledby="puesto-signup-title" style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(0,0,0,.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
            <div style={{ width: '100%', maxWidth: 520, background: 'var(--bg)', borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 20, paddingBottom: 'calc(20px + env(safe-area-inset-bottom))', maxHeight: '92vh', overflowY: 'auto', display: 'grid', gap: 12 }}>
              <div className="flex items-start justify-between gap-3">
                <div className="grid gap-1">
                  <h2 id="puesto-signup-title" className="t-h3" style={{ margin: 0 }}>Para publicar, entra</h2>
                  <p className="t-small" style={{ margin: 0 }}>Es gratis. Tu Puesto se abre con tu nombre y tu anuncio queda publicado.</p>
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
    </main>
  )
}
