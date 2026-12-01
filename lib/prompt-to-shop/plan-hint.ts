/**
 * The Puesto hint on a builder draft (epic puesto-tier v2, 2026-11-30): a draft started on `/puesto` keeps as a free
 * Puesto instead of a shop with the Negocio trial.
 *
 * Kept in this browser, keyed by draft, like the market choice (`ClaimRunner`'s `p2s.market.<id>`), because the draft
 * itself never leaves this phone before the keep (the device cookie is its owner). Not a privilege: a Puesto is the
 * smaller, free plan that anyone can open from `/puesto`, so a hand-set hint gains nothing — and the claim only acts
 * on it for a shop the keep CREATES (an existing shop keeps its plan).
 */

export type PlanHint = 'puesto'

const key = (draftId: string) => `p2s.plan.${draftId}`

export function readPlanHintValue(raw: unknown): PlanHint | null {
  return raw === 'puesto' ? 'puesto' : null
}

export function rememberPlanHint(draftId: string, hint: PlanHint | null | undefined): void {
  if (!hint) return
  try { window.localStorage.setItem(key(draftId), hint) } catch { /* private mode: the keep falls back to a shop */ }
}

export function readPlanHint(draftId: string | null | undefined): PlanHint | null {
  if (!draftId || typeof window === 'undefined') return null
  try { return readPlanHintValue(window.localStorage.getItem(key(draftId))) } catch { return null }
}
