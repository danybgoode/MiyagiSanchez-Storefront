/**
 * lib/booth.ts — the free US Booth's landing and promise, in one pure place (us-board S2.1 and S2.3).
 *
 * `/us/booth` continues the corkboard flyer a maker tapped (`?poster=wanted`, plus the post's UTMs), the way `/puesto`
 * continues a cartulina. Self-serve from the first tap (Daniel, 2026-12-03: "no ask for a booth or anything manual"):
 * no application, no approval, nobody setting things up by hand, and no sentence here may promise one.
 *
 * Copy is English by address, like `/us/sell`. Every claim below must be true on the day it ships.
 */

export const BOOTH_PATH = '/us/booth'
export const PROMISE_PATH = '/us/promise'

export type BoardPoster = { heading: string; body: string; tab: string }

/** The posters that can bring somebody here. Keys are the ids the posts link with; a key is never renamed or reused. */
export const BOARD_POSTERS: Readonly<Record<string, BoardPoster>> = Object.freeze({
  lost: { heading: 'LOST', body: 'Handmade.\nLast seen around 2014.\nAnswers to “I made this myself.”\nMay be stuck behind 40 pages of the same lamp.', tab: 'made by somebody' },
  found: { heading: 'FOUND', body: 'One person who made the thing.\nHas paint on both elbows.\nVery happy to talk about it.\nClaim at the board.', tab: 'talk to a maker' },
  wanted: { heading: 'WANTED', body: 'Potters. Printmakers. Quilters.\nWhoever makes the tiny hats for cats.\nMust own hands.', tab: 'open a booth' },
  missing: { heading: 'MISSING', body: '$2.80.\nLast seen leaving a $40 order.\nIf found, return to the person who made the mug.', tab: 'keep the sale' },
  roommate: { heading: 'ROOMMATE WANTED', body: 'Quiet ceramics seeks shelf-mates.\nBig window, lots of light.\nNo dropshippers.', tab: 'share the shelf' },
  lessons: { heading: 'LESSONS', body: 'How to read terms of service.\nFirst lesson free:\n“Your work is yours.”\nEnd of course.', tab: 'read ours' },
  quilter: { heading: 'QUILTER SEEKS BUYERS', body: 'Influences: Grandma, bad weather, a 1974 sewing machine.\nNo flakes.', tab: 'hear her out' },
  moving: { heading: 'MOVING?', body: 'Bring your product list.\nOr just the link to your shop.\nYou check every box before it opens.\nPizza not included.', tab: 'move your shop' },
  free: { heading: 'FREE TO GOOD HOME', body: 'One booth.\nHouse-trained.\nNo monthly fee. No cut of the sale.\nNeeds photos.', tab: 'take one' },
  room: { heading: 'ROOM FOR RENT', body: 'In somebody’s kitchen:\none shelf, morning light.\nPrefers a mug with a thumbprint in it.', tab: 'fill the shelf' },
})

export const DEFAULT_POSTER = 'lost'

/** The poster a link carries; anything unknown shows the first one. `Object.hasOwn`: "constructor" is not a poster. */
export function posterFor(raw: string | string[] | undefined): { id: string; poster: BoardPoster } {
  const key = (Array.isArray(raw) ? raw[0] : raw) ?? ''
  const id = Object.hasOwn(BOARD_POSTERS, key) ? key : DEFAULT_POSTER
  return { id, poster: BOARD_POSTERS[id] }
}

/** Headline size in container units: the longest WORD must fit one line, so a heading never breaks mid-word. */
export function posterHeadingSize(heading: string): number {
  const longest = Math.max(...heading.split(' ').map((w) => w.length))
  return Math.min(19, 86 / longest, heading.length > 20 ? 8 : heading.length > 12 ? 10 : 19)
}

/**
 * What the big handmade site itself takes from an order, in cents: $0.20 to list the item and 6.5% of the total, both
 * from its own seller help page, read on 2026-12-03. Card processing is left out ON PURPOSE: both sites have it, so
 * the comparison is only what each marketplace keeps. Ours is zero.
 */
export const BIG_SITE_FEES = Object.freeze({ listingCents: 20, transactionRate: 0.065, checkedOn: '2026-12-03' })
export function bigSiteTakeCents(orderCents: number): number {
  return BIG_SITE_FEES.listingCents + Math.round(orderCents * BIG_SITE_FEES.transactionRate)
}
export const EXAMPLE_ORDER_CENTS = 4000
const usd = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`

export const BOOTH_COPY = Object.freeze({
  metaTitle: 'Get a free booth for what you make — Miyagi Sánchez',
  metaDescription: 'A free booth for people who make things. No listing fee, no monthly fee, no cut of the sale. Buyers pay into your own Stripe account.',
  eyebrow: 'You found the board',
  title: 'Get a free booth.',
  lead: 'For people who make things. No listing fee, no monthly fee, no cut of the sale.',
  start: 'Start with a sentence, a photo, your product list or your shop’s link. You see your booth before you sign up.',
  ticks: [
    'Buyers pay into your own Stripe account',
    'Messages and offers from buyers in one place',
    'As many items as you want',
    'A spot on the US board, beside other makers',
  ],
  feesTitle: `On a ${usd(EXAMPLE_ORDER_CENTS)} order`,
  fees: `The big handmade site keeps ${usd(bigSiteTakeCents(EXAMPLE_ORDER_CENTS))}. We keep $0. Card processing is extra on both.`,
  feesNote: 'Its $0.20 listing fee plus 6.5% of the order, checked December 3, 2026. Ads cost extra there.',
  ruleTitle: 'What goes on the board',
  rule: 'Things made, designed or found by a person. No AI-made art and no dropshipping.',
  promiseTitle: 'Your work stays yours',
  promise: 'We don’t train AI on your photos, words or designs.',
  promiseLink: 'Read the promise',
  haveOne: 'I already have a booth',
  spanish: 'Lee esta página en español',
})

/** The promise, in the order it is read. It names no response time and no human check: nobody does either by hand. */
export const PROMISE_COPY = Object.freeze({
  metaTitle: 'Your work stays yours — Miyagi Sánchez',
  metaDescription: 'What we do, and never do, with the photos, words and designs makers put on the US board.',
  title: 'Your work stays yours.',
  points: [
    { title: 'You own it.', body: 'Your photos, your words and your designs stay yours. We use them to show and sell your work, and for nothing else.' },
    { title: 'We don’t train AI on it.', body: 'We don’t sell it as training data either. Our site tells AI training crawlers to stay out. Some crawlers ignore that, and we can’t promise what strangers do.' },
    { title: 'Our AI tools are optional.', body: 'If you use one, like turning a photo into a listing, what you give it goes to our AI provider to make that result. We only use providers whose terms say they don’t train on it.' },
    { title: 'The board is for people.', body: 'Everything on the US board should be made, designed or found by a person. AI-made art and dropshipped goods don’t belong, and we can take them down.' },
    { title: 'If this changes, we’ll say so first.', body: 'We’ll email every booth before a change to this page takes effect, so you can leave with your work.' },
  ],
  updated: 'December 3, 2026',
  contact: 'Questions, or something to report? Write to hola@miyagisanchez.com.',
  cta: 'Get a free booth',
})
