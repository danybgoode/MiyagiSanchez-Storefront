/**
 * Save the maker's confirmation of the US board rule. True only when it reached the PUBLIC shop: the board reads the
 * Medusa seller, and a settings save can land in our table without reaching it (`storefront_synced: false`).
 */
export async function saveBoardRule(deps: { fetch: typeof fetch } = { fetch: (...args) => fetch(...args) }): Promise<boolean> {
  try {
    const res = await deps.fetch('/api/sell/shop', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ settings: { board_rule: { accepted: true } } }),
    })
    const data = (await res.json().catch(() => null)) as { storefront_synced?: unknown } | null
    return res.ok && data?.storefront_synced !== false
  } catch {
    return false
  }
}
