/** Paid and not sent yet. An order still waiting for its money is not work for the seller. */
export function countOrdersToPrepare(orders: ReadonlyArray<{ status?: string | null }>): number {
  return orders.filter(({ status }) => status === 'paid' || status === 'processing').length
}
