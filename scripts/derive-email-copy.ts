import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

/**
 * Every Spanish fragment a US maker or buyer can receive by email (us-board S3.2), read from `lib/email.ts` itself, so a
 * sentence added to an order email without its English is a failing spec and not a Spanish line in somebody's inbox.
 *
 * A fragment is the text between two HTML tags, because that is what `lib/email-english.ts` can match in a finished email;
 * each `${…}` in it becomes `{0}`, `{1}`… counted per fragment.
 */

/** Senders no US shop, maker or buyer can trigger, or that already carry their own English. */
export const NOT_US_SENDERS: ReadonlySet<string> = new Set([
  // Their own English, chosen by market or locale.
  'sendShopClaimLink', 'sendShopClaimedWelcome', 'sendShopCreatedWelcome', 'sendP2sNudge', 'sendAccountWelcome',
  'sendSweepstakesVerificationCode', 'sendSweepstakesWinner', 'sendSweepstakesConsolation', 'sendEventVerificationCode',
  'sendEventRegistrationConfirmation', 'sendFoundingOperatorApplicationRejected', 'sendFoundingOperatorActivationInvitationWithOutcome',
  // Mexico only: the paid plans, promoters, the print edition, Mercado Libre, manuscript calls, the monthly plan.
  'sendNegocioTrialNotice', 'sendBusinessCheckin', 'sendP2sDraftLink', 'sendPromoterReceipt', 'sendMerchantCloseReceipt', 'sendPreviewApprovalCode',
  'sendPromoterApplicationReceivedToAdmin', 'sendPromoterApplicationApproved', 'sendPromoterApplicationRejected', 'sendPromoterTransferApproved',
  'sendPromoterTransferRejected', 'sendFoundingOperatorApplicationReceivedToAdmin', 'sendReferralReward', 'sendMlOrderEventToSeller',
  'sendPrintAdReceivedToBuyer', 'sendPrintAdReceivedToMiyagi', 'sendPrintAdPaymentPending', 'sendPrintAdApproved', 'sendPrintAdRejected',
  'sendPrintPaymentReportedToMiyagi', 'sendPrintPaymentReportedToBuyer', 'sendPrintSocialReceived',
  'sendLaunchpadVerificationCode', 'sendLaunchpadStatusEmail', 'sendLaunchpadPublishedEmail', 'sendLaunchpadCampaignVoteCode',
  'sendLaunchpadCampaignCouponEmail', 'sendLaunchpadCampaignResultEmail', 'sendLaunchpadCampaignVoterUnmet',
  // Written by a person at send time.
  'sendPlatformBroadcast',
  // Not an email: the sample banner is for our own admin, and the footer has its English beside it.
  'sampleBanner', 'html',
  // Plumbing with no copy in it.
  'resend', 'getSellerEmailResult', 'getSellerEmail', 'esc', 'plainLine', 'send', 'sendWithResult', 'cancelScheduledEmail', 'formatEventEmailDate', 'runAsSampleSend', 'brandFor',
])

function literalText(node: ts.Node): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text
  if (ts.isTemplateExpression(node)) return node.head.text + node.templateSpans.map((s) => `\u0000${s.literal.text}`).join('')
  return null
}

/** A path, an idempotency key, a CSS declaration, an entity, a locale or a time zone: in the source as a string, never on screen. */
const NOT_COPY = /^(?:\{0\})?\/|^[a-z-]+\/(?:\{0\})?|^&\w+;|^&ldquo;|;$|^#|^[a-z]{2}-[A-Z]{2}$|^[A-Z][a-z]+\/[A-Z]|^(?:es|en|medium|short|long|numeric|warn|info|file|sensible|mxn|usd|MXN|USD)$|^[a-z]+(?:[-_][a-z]+)+$|^https?:|^mailto:/

/** The fragments of one literal: split on tags, placeholders numbered per fragment. */
export function emailFragments(text: string): string[] {
  return text.split(/<[^>]*>/).map((part) => {
    let n = 0
    return part.replace(/\u0000/g, () => `{${n++}}`).replace(/\s+/g, ' ').trim()
  }).filter((part) => /\p{L}{2}/u.test(part.replace(/\{\d+\}/g, '')) && !NOT_COPY.test(part))
}

export function deriveEmailCopy(source: string): string[] {
  const parsed = ts.createSourceFile('email.ts', source, ts.ScriptTarget.Latest, true)
  const found = new Set<string>()
  for (const statement of parsed.statements) {
    if (!ts.isFunctionDeclaration(statement) || NOT_US_SENDERS.has(statement.name?.text ?? '')) continue
    const visit = (node: ts.Node) => {
      // What goes to the log, and what is compared, is not copy.
      if (ts.isCallExpression(node) && /^console\./.test(node.expression.getText(parsed))) return
      if (ts.isBinaryExpression(node) && /^[!=]==?$/.test(node.operatorToken.getText(parsed))) return
      if (ts.isTypeNode(node)) return
      const text = literalText(node)
      if (text !== null) for (const fragment of emailFragments(text)) found.add(fragment)
      ts.forEachChild(node, visit)
    }
    if (statement.body) visit(statement.body)
  }
  return [...found].sort()
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.stdout.write(deriveEmailCopy(readFileSync('lib/email.ts', 'utf8')).map((s, i) => `${i}|${s}`).join('\n') + '\n')
}
