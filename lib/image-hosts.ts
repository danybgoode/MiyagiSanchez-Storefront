/**
 * The hosts `/api/img` may fetch and resize: our own storage, nothing else. One list for the route AND for pages that
 * must decide before rendering — a photo on any other host gets a 400 from the resizer, so it has to load directly.
 */
export function resizableImageHosts(env: Record<string, string | undefined> = process.env): Set<string> {
  const hosts = new Set<string>()
  for (const raw of [env.R2_PUBLIC_URL, env.NEXT_PUBLIC_SUPABASE_URL]) {
    if (!raw) continue
    try { hosts.add(new URL(raw).hostname) } catch { /* ignore malformed env */ }
  }
  return hosts
}

export function isResizableImage(url: string, hosts: Set<string> = resizableImageHosts()): boolean {
  try {
    const u = new URL(url)
    // `/api/img` refuses a non-canonical spelling (query, fragment, percent escape), so such a photo loads directly.
    return u.protocol === 'https:' && hosts.has(u.hostname) && !/[?#%]/.test(url) && u.toString() === url
  } catch {
    return false
  }
}
