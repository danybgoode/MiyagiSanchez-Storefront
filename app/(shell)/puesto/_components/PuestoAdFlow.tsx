'use client'

import barStyles from './PuestoPreview.module.css'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { Banner } from '@/components/feedback/Banner'
import { Toast, useToast } from '@/components/feedback/Toast'
import BodyPortal from '@/components/ui/BodyPortal'
import LazySignUp from '@/app/components/clerk-lazy/LazySignUp'
import TurnstileWidget from '@/app/(shell)/p2s/_components/TurnstileWidget'
import { runIntake } from '@/lib/prompt-to-shop/client'
import { pushAnalyticsEvent } from '@/lib/analytics-events'
import { PUESTO_LISTING_CAP, type PuestoExample, type PuestoMode } from '@/lib/puesto'
import { priceReady, titleReady, type PuestoAd } from './ad'
import PuestoReading from './PuestoReading'
import PuestoListingPreview from './PuestoListingPreview'
import PuestoDone, { type PublishedListing } from './PuestoDone'

/**
 * `/puesto` v3 (epic puesto-tier, after Daniel's phone walkthrough): the ads promise ONE thing, published. So:
 *   1. describe it in one sentence (or one photo) — the shared intake routes, Turnstile, limits and screen;
 *   2. see the AD as a buyer will — v4 (Daniel 2026-11-30): the listing page itself (`PuestoListingPreview`), every
 *      field editable in place; while the intake writes it, that page's skeleton (`PuestoReading`);
 *   3. «Publicar mi anuncio» — signed out, that button IS the sign-up (Clerk's own sheet, hash-routed over this page);
 *      coming back from it publishes by itself, no second tap;
 *   4. land on the share screen (`PuestoDone`) — the ad first, then sharing its OWN link (v4: the listing, not the shop).
 *
 * The draft lives in localStorage so it survives the sign-up (a Google sign-up leaves and returns to
 * `/puesto?card=…&resume=1`). A `#/…` hash means a Clerk flow is mid-way and its sheet must stay mounted.
 */

type Ad = PuestoAd
type Published = PublishedListing & { firstListing: boolean }
type Step = 'describe' | 'reading' | 'preview' | 'publishing' | 'done'

const STORE_KEY = 'puesto-ad-v3'
const STORE_TTL_MS = 24 * 60 * 60 * 1000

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
  const [readingPhoto, setReadingPhoto] = useState(false)
  const { toast, showToast, dismissToast } = useToast(2400)
  const photoRef = useRef<HTMLInputElement | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const lastStep = useRef<Step>(step)
  const autoPublished = useRef(false)
  const clerkHash = useSyncExternalStore(subscribeHash, readClerkHash, noHashOnServer)
  const sheetOpen = !signedIn && (sheet || clerkHash)
  const resumeHref = `/puesto?card=${encodeURIComponent(cardId)}&resume=1`
  const needsToken = !signedIn && !!siteKey
  const verified = !needsToken || !!token

  // Each screen starts at ITS top (Daniel 2026-11-30: «it kind of jumps down on click»). Leaving «describe» unmounts
  // the cartulina and the promises above and below the box, so the page gets much shorter while the window keeps its
  // scroll offset — the next screen opened half-way down. Bring the flow's top into view on every step change
  // (publishing excepted: the button the visitor just pressed stays under their thumb), after closing the keyboard,
  // whose dismissal is itself a viewport resize. Instant under reduced motion.
  useEffect(() => {
    if (lastStep.current === step) return
    lastStep.current = step
    if (step === 'publishing') return
    const el = rootRef.current
    if (!el) return
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' })
  }, [step])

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
    setReadingPhoto(kind === 'photo')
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

  async function copy(value: string, message: string) {
    try { await navigator.clipboard.writeText(value); showToast(message, 'success') } catch { showToast('No se pudo copiar. Mantén presionado el link para copiarlo.', 'error') }
  }

  function another() {
    setPublished(null)
    setAd(null)
    setText('')
    setStep('describe')
  }

  const canPublish = !!ad && titleReady(ad) && priceReady(ad)

  return (
    <div ref={rootRef} className="grid gap-4" style={{ gridTemplateColumns: 'minmax(0, 1fr)', scrollMarginTop: 88 }}>
      <input ref={photoRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read('photo', f) }} />

      {step === 'describe' ? intro : null}

      {step === 'describe' && (
        <form className="card-panel grid gap-3" style={{ padding: 'var(--s-5, 20px)' }} onSubmit={(e) => { e.preventDefault(); if (text.trim().length >= 3 && verified) void read('text') }}>
          <label htmlFor="puesto-text" className="t-h3" style={{ margin: 0, letterSpacing: 0 }}>¿Qué quieres publicar?</label>
          <textarea id="puesto-text" className="input" rows={3} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder={examples[0]?.text ?? 'Vendo mi bici casi nueva'} style={{ resize: 'vertical', minHeight: 84 }} />
          <div>
            <p className="t-small" style={{ margin: '0 0 var(--s-2)', color: 'var(--fg-muted)' }}>O toca un ejemplo</p>
            <div className="flex flex-wrap gap-2">
              {examples.map((ex) => (
                <button key={ex.label} type="button" className={`chip${text === ex.text ? ' is-selected' : ''}`} aria-pressed={text === ex.text} onClick={() => setText(ex.text)}>{ex.label}</button>
              ))}
            </div>
            {needsToken && siteKey ? <TurnstileWidget siteKey={siteKey} onToken={setToken} resetKey={resetKey} /> : null}
          </div>
          {error && <Banner variant="warning">{error.message}</Banner>}
          <Button type="submit" variant="primary" size="lg" disabled={text.trim().length < 3 || !verified}>Ver mi anuncio <i className="iconoir-arrow-right" aria-hidden="true" /></Button>
          <Button type="button" disabled={!verified} onClick={() => photoRef.current?.click()}><i className="iconoir-camera" aria-hidden="true" /> O tómale foto</Button>
          {needsToken && !token ? <p className="t-small" style={{ margin: 0, color: 'var(--fg-muted)' }}>Un momento: estamos verificando que eres tú.</p> : null}
        </form>
      )}

      {step === 'describe' ? outro : null}

      {step === 'reading' && <PuestoReading photo={readingPhoto} />}

      {(step === 'preview' || step === 'publishing') && ad && (
        <PuestoListingPreview
          ad={ad}
          edit={edit}
          categories={categories}
          busy={step === 'publishing'}
          signedIn={signedIn}
          publishBar={
            <div className={barStyles.bar}>
              {error && <Banner variant={error.full ? 'info' : 'warning'}>{error.message}{error.full ? <> <Link href="/shop/manage/negocio">Ver Plan Tienda</Link></> : null}</Banner>}
              <Button variant="primary" size="lg" className="w-full" loading={step === 'publishing'} disabled={!canPublish} onClick={onPublish}>
                {step === 'publishing' ? 'Publicando' : 'Publicar mi anuncio'}
              </Button>
              {!signedIn ? <p className="t-caption" style={{ margin: 0, textAlign: 'center' }}>Gratis · Solo creas tu cuenta</p> : null}
            </div>
          }
        >
          <div className="card-panel grid gap-3" style={{ padding: 'var(--s-5, 20px)' }}>
            <p className="t-h4" style={{ margin: 0 }}>Publícalo gratis y recibe:</p>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
              {BENEFITS.map((b) => <li key={b} className="flex gap-2 items-start t-small"><i className="iconoir-check" aria-hidden="true" style={{ color: 'var(--success)' }} />{b}</li>)}
            </ul>
          </div>
        </PuestoListingPreview>
      )}

      {step === 'preview' ? (
        <Button variant="ghost" size="sm" onClick={() => { setStep('describe'); setError(null) }}>Empezar de nuevo</Button>
      ) : null}

      {step === 'done' && published && (
        <PuestoDone ad={published.ad} result={published.result} onCopy={(v, m) => void copy(v, m)} onAnother={another} />
      )}

      <Toast toast={toast} onDismiss={dismissToast} />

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
