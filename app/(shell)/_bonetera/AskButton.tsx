'use client'

import type { ReactNode } from 'react'
import { OPEN_SHOP_CHAT } from '@/components/shop-chat/open-event'

/** Opens the shop's own chat, which answers from the shop's information or passes the question on. */
export default function AskButton({ className, children }: { className?: string; children: ReactNode }) {
  return <button type="button" className={className} onClick={() => window.dispatchEvent(new Event(OPEN_SHOP_CHAT))}>{children}</button>
}
