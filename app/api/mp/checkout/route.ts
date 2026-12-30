import type { NextRequest } from 'next/server'
import { agentCheckout } from '@/lib/agent-checkout'

/** The payment-link address published to agents. See lib/agent-checkout.ts. */
export async function POST(req: NextRequest) {
  return agentCheckout(req, 'mercadopago')
}
