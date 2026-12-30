import 'server-only'

/**
 * Living Shop — what each optional section actually has behind it (epic 07, Story 3.2).
 *
 * A nav link is rendered where the seller's CONFIG and the shop's DATA agree, so
 * something has to answer the data half. This does — once per render, from
 * values the page has already fetched, so a coherent nav costs no extra query.
 *
 * `policies` is derived, not authored: the shop has a Políticas page exactly when
 * the existing Devoluciones setting yields a real returns window. There is no
 * `policies` field in settings and adding one would fork the truth — the same
 * reason the shipped `/politicas` route already gates on `returnsWindowLabel`.
 */

import { authoredAboutBody, wellFormedFaqItems } from '@/lib/shop-content'
import { returnsWindowLabel } from '@/lib/trust-signals'
import type { SectionAvailability } from './types'

export interface AvailabilityInputs {
  settings: Record<string, unknown>
  /** Collections the page already resolved; passing them avoids a second read. */
  collectionCount: number
}

export function resolveSectionAvailability(input: AvailabilityInputs): SectionAvailability {
  const about = input.settings.about as { body?: string } | null | undefined
  const faq = input.settings.faq as { items?: Array<{ question?: string; answer?: string }> } | null | undefined
  const returnsPolicy = input.settings.returns_policy as { window?: string } | null | undefined

  return {
    collections: input.collectionCount > 0,
    about: !!authoredAboutBody(about),
    faq: wellFormedFaqItems(faq?.items).length > 0,
    policies: !!returnsWindowLabel(returnsPolicy?.window),
  }
}
