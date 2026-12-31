'use client'

import { BuyerCopyText, useBuyerCopy } from '@/app/components/BuyerPresentationContext'
/**
 * ConfiguratorBuyBox — the buy box for a print-configurator (multi-variant,
 * tiered-price) listing (custom-print-products epic, Sprint 2 Story 2.3):
 * the values of each option dimension (Tamaño / Material / Acabado) as buttons,
 * sold-out ones marked, + the price list + a quantity stepper + a live price derived from the price-grid fetched once
 * server-side (`lib/price-grid.ts`'s pure resolver — no per-keystroke network
 * call).
 *
 * Sprint 3 (Story 3.4) added: any custom fields the listing also has —
 * chiefly the `file` artwork-upload field — render via the same
 * `<PersonalizationFields>`/`proceed()` pattern `PersonalizationBuyBox` uses
 * for a flat-price personalizable product. The CTA validates BOTH the
 * variant/tier selection AND any required custom fields before stashing the
 * payload and navigating to /checkout (no more plain, ungated `<Link>`).
 * Negotiation/offers still don't compose with this buy box (Daniel-confirmed
 * Sprint 2 scope call, unaffected by Sprint 3).
 */

import { useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { packSteps } from '@/lib/mixed-packs'
import { checkoutHopHref } from '@/lib/checkout-hop'
import {
  type PriceGrid,
  resolveVariantForOptions,
  resolveTierForQuantity,
  formatPriceGridAmount,
} from '@/lib/price-grid'
import {
  type CustomFieldDef,
  buildPersonalizationPayload,
  validatePersonalization,
  stashPersonalization,
  parseSizeCm,
} from '@/lib/personalization'
import PersonalizationFields, { type PersonalizationFieldsHandle } from '@/app/components/PersonalizationFields'

export default function ConfiguratorBuyBox({
  listingId,
  priceGrid,
  customDomain,
  currency,
  customFields = [],
  packHref = null,
}: {
  listingId: string
  priceGrid: PriceGrid
  customDomain: string | null
  currency: string
  customFields?: CustomFieldDef[]
  /** The shop's «Arma tu paquete», when this product can be mixed with others. */
  packHref?: string | null
}) {
  const copy = useBuyerCopy()
  const router = useRouter()
  const fieldsRef = useRef<PersonalizationFieldsHandle>(null)

  // One dimension title → its available values, in first-seen order.
  const dimensions = useMemo(() => {
    const order: string[] = []
    const values: Record<string, Set<string>> = {}
    for (const v of priceGrid.variants) {
      for (const [title, value] of Object.entries(v.options)) {
        if (!values[title]) {
          values[title] = new Set()
          order.push(title)
        }
        values[title].add(value)
      }
    }
    return order.map((title) => ({ title, values: Array.from(values[title]) }))
  }, [priceGrid])

  const [selected, setSelected] = useState<Record<string, string>>(() => ({
    // Open on something that can be bought; only when everything is gone, on the first.
    ...((priceGrid.variants.find((v) => v.available !== 0) ?? priceGrid.variants[0])?.options ?? {}),
  }))
  const [wanted, setQty] = useState(1)
  const [values, setValues] = useState<Record<string, string>>({})
  const [invalidFieldId, setInvalidFieldId] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const variant = resolveVariantForOptions(priceGrid, selected)
  const room = variant?.available ?? Infinity
  const soldOut = room === 0
  const qty = Math.max(1, Math.min(wanted, room))
  const steps = variant ? packSteps([{ variants: [variant] }]) : []
  const tier = variant ? resolveTierForQuantity(variant.tiers, qty) : null
  const unitCents = tier?.amount ?? null
  const totalCents = unitCents != null ? unitCents * Math.max(1, qty) : null
  const canBuy = !!variant && unitCents != null && !soldOut

  // Best-effort physical size (cm) from whichever selected dimension value
  // parses — feeds the low-res artwork preflight (S3.3); silently absent for
  // a listing with no size-like dimension (no preflight, never confuses).
  const physicalCm = useMemo(() => {
    for (const v of Object.values(selected)) {
      const cm = parseSizeCm(v)
      if (cm) return cm
    }
    return null
  }, [selected])

  function onFieldChange(id: string, value: string) {
    setValues(prev => ({ ...prev, [id]: value }))
    if (invalidFieldId === id && value.trim()) setInvalidFieldId(null)
  }

  function proceed() {
    if (!canBuy) return
    const check = validatePersonalization(customFields, values)
    if (!check.ok) {
      setInvalidFieldId(check.missingFieldId ?? null)
      if (check.missingFieldId) fieldsRef.current?.focusField(check.missingFieldId)
      return
    }
    setLoading(true)
    stashPersonalization(listingId, buildPersonalizationPayload(customFields, values))
    const path = variant
      ? `/checkout?listingId=${encodeURIComponent(listingId)}&variantId=${encodeURIComponent(variant.id)}&qty=${qty}`
      : `/checkout?listingId=${listingId}`
    const href = checkoutHopHref(path, customDomain)
    if (customDomain) window.location.href = href
    else router.push(href)
  }

  const rowStyle: React.CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }
  const labelStyle: React.CSSProperties = { fontSize: 13, color: 'var(--fg-muted)' }
  const stepBtn: React.CSSProperties = {
    width: 44,
    height: 44,
    borderRadius: 8,
    border: '1.5px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--fg)',
    fontSize: 18,
    fontWeight: 700,
    lineHeight: 1,
    cursor: 'pointer',
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Skip the dimension selector entirely for a single-variant listing
          that only has quantity tiers (nothing to choose — the sole variant
          always resolves) — just the qty stepper + live tier price below. */}
      {priceGrid.variants.length > 1 && dimensions.map((dim) => (
        <fieldset key={dim.title} style={{ margin: 0, padding: 0, border: 0, minWidth: 0 }}>
          <legend style={{ ...labelStyle, padding: '0 0 6px' }}>{dim.title}</legend>
          {/* One swipeable row in the phone's fixed bar, so sizes never push the product off the screen. */}
          <div className="flex gap-2 overflow-x-auto md:flex-wrap md:overflow-visible" style={{ scrollbarWidth: 'none' }}>
            {dim.values.map((v) => {
              const on = selected[dim.title] === v
              // With what is chosen in the other options, there is none left.
              const gone = (resolveVariantForOptions(priceGrid, { ...selected, [dim.title]: v })?.available ?? null) === 0
              return (
                <button
                  key={v}
                  type="button"
                  aria-pressed={on}
                  aria-label={gone ? `${v}, ${copy('packs.soldOut')}` : undefined}
                  onClick={() => setSelected((prev) => ({ ...prev, [dim.title]: v }))}
                  style={{
                    flex: 'none',
                    minHeight: 44,
                    minWidth: 44,
                    padding: '0 14px',
                    borderRadius: 10,
                    border: `1.5px solid ${on ? 'var(--fg)' : 'var(--border)'}`,
                    background: on ? 'var(--fg)' : 'var(--bg-elevated)',
                    color: on ? 'var(--fg-inverse)' : gone ? 'var(--fg-muted)' : 'var(--fg)',
                    textDecoration: gone ? 'line-through' : 'none',
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {v}
                </button>
              )
            })}
          </div>
        </fieldset>
      ))}

      {steps.length > 1 && (
        <ul aria-label={copy('packs.priceList')} style={{ display: 'flex', gap: 6, margin: 0, padding: 0, listStyle: 'none', overflowX: 'auto', scrollbarWidth: 'none' }}>
          {steps.map((step, i) => {
            const on = qty >= step.from && (steps[i + 1] === undefined || qty < steps[i + 1].from)
            return (
              <li key={step.from} style={{ flex: '1 0 auto', display: 'grid', padding: '6px 10px', borderRadius: 10, fontSize: 13, lineHeight: 1.35, border: `1.5px solid ${on ? 'var(--fg)' : 'var(--border)'}` }}>
                <span style={{ color: 'var(--fg-muted)' }}>{step.from === 1 ? copy('packs.one') : <BuyerCopyText copyKey="packs.from" values={[step.from]} />}</span>
                <span style={{ fontVariantNumeric: 'tabular-nums' }}><b>{formatPriceGridAmount(step.cents, currency)}</b> <BuyerCopyText copyKey="l.id.ConfiguratorBuyBox.a654c236" /></span>
              </li>
            )
          })}
        </ul>
      )}

      {unitCents != null && steps.length < 2 && (
        <p style={{ fontSize: 12, color: 'var(--fg-muted)', textAlign: 'right' }}>
          {formatPriceGridAmount(unitCents, currency)} <BuyerCopyText copyKey="l.id.ConfiguratorBuyBox.a654c236" /></p>
      )}

      {customFields.length > 0 && (
        <PersonalizationFields
          ref={fieldsRef}
          defs={customFields}
          values={values}
          onChange={onFieldChange}
          invalidFieldId={invalidFieldId}
          listingId={listingId}
          physicalCm={physicalCm}
        />
      )}

      <div style={rowStyle}>
        <div role="group" aria-label={copy('l.id.ConfiguratorBuyBox.8b45d2d3')} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            onClick={() => setQty(Math.max(1, qty - 1))}
            disabled={qty <= 1}
            aria-label={copy('l.id.ConfiguratorBuyBox.7ebd101f')}
            style={{ ...stepBtn, opacity: qty <= 1 ? 0.4 : 1, cursor: qty <= 1 ? 'not-allowed' : 'pointer' }}
          >
            −
          </button>
          <span data-testid="configurator-qty" style={{ minWidth: 32, textAlign: 'center', fontSize: 16, fontWeight: 800 }}>
            {qty}
          </span>
          <button
            type="button"
            onClick={() => setQty(qty + 1)}
            disabled={qty >= room}
            aria-label={copy('l.id.ConfiguratorBuyBox.080e2611')}
            style={{ ...stepBtn, opacity: qty >= room ? 0.4 : 1, cursor: qty >= room ? 'not-allowed' : 'pointer' }}
          >
            +
          </button>
        </div>
      {canBuy ? (
        <button
          type="button"
          onClick={proceed}
          disabled={loading}
          data-testid="configurator-buy-cta"
          className="flex items-center justify-center gap-2 w-full font-semibold py-3 rounded-[var(--r-md)] text-sm disabled:opacity-60 transition-colors"
          style={{ background: 'var(--fg)', color: 'var(--fg-inverse)' }}
        >
          {loading ? (
            <span className="animate-spin inline-block">⟳</span>
          ) : (
            <BuyerCopyText copyKey="l.id.ConfiguratorBuyBox.eb0e2f24" values={[formatPriceGridAmount(totalCents!, currency)]} />
          )}
        </button>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: 'var(--fg-muted)', textAlign: 'center', flex: 1, minHeight: 44, padding: '0 8px' }}>
          <BuyerCopyText copyKey={soldOut ? 'packs.soldOut' : 'l.id.ConfiguratorBuyBox.9f7c850b'} /></div>
      )}
      </div>

      {packHref && priceGrid.mix_group && (
        <Link href={packHref} prefetch={false} style={{ minHeight: 44, display: 'grid', placeItems: 'center', fontSize: 14, lineHeight: 1.3, textDecoration: 'underline', textAlign: 'center', color: 'var(--fg)', textUnderlineOffset: 4 }}>
          <BuyerCopyText copyKey="packs.mixLink" values={[priceGrid.mix_group]} />
        </Link>
      )}
    </div>
  )
}
