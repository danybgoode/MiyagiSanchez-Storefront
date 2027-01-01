import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { literalUiCandidates } from './derive-buyer-locale-population'

/**
 * Every directory whose TSX renders INSIDE the seller-copy boundary.
 *
 * `components/seller` is here because the boundary is mounted by the layout and
 * translates whatever is beneath it — but it can only translate strings this scan
 * collected. When the depth pass moved shared seller components out of
 * `app/(shell)/shop/manage` into `components/seller`, their copy silently left the
 * population and an English portal started rendering Spanish undo toasts, with
 * every gate still green. A root list that is narrower than the boundary's reach
 * is the failure mode to watch: if a seller component lands somewhere new, it
 * belongs here on the same commit.
 */
const SELLER_PORTAL_DIRS = [
  'app/(shell)/shop/manage',
  'app/(shell)/sell',
  'components/seller',
] as const

/**
 * Modules outside the portal whose words the portal shows (us-board S3.1). They are not `.tsx` screens, so the directory
 * walk never saw them, and a US maker read their readiness reasons, return states and setup steps in Spanish.
 *
 * Left out on purpose: modules only a Mexican shop can reach (the paid plans, Mercado Libre, the in-person counter, the
 * monthly business plan), and `prompt-to-shop`, which carries its own English.
 */
export const SELLER_SHARED_COPY = [
  'components/ConnectAgentPanel.tsx', 'components/SlugField.tsx', 'components/SuccessCard.tsx',
  'app/components/AgentHandoff.tsx',
  // A real estate agency's panel: its refusals and what is missing to publish are written in these.
  'app/components/estate/CityPicker.tsx', 'app/components/estate/usePhotoUpload.ts', 'lib/estate/areas.ts', 'lib/estate/article.ts', 'lib/estate/catalog.ts',
  'app/(shell)/shop/manage/inmobiliaria/_components/labels.ts',
  'lib/estate/inbox.ts', 'lib/estate/ml.ts', 'lib/estate/ml-state.ts', 'lib/estate/open.ts', 'lib/estate/operations.ts', 'lib/estate/property.ts', 'lib/estate/site.ts',
  'lib/business-shape.ts', 'lib/catalog-import.ts', 'lib/ensure-shop.ts', 'lib/event-seats.ts', 'lib/evento-preset.ts',
  'lib/listing-attributes.ts', 'lib/listing-readiness.ts', 'lib/manual-payment-state.ts', 'lib/notifications/preferences.ts',
  'lib/offers.ts', 'lib/opciones.ts', 'lib/order-urgency.ts', 'lib/personalization.ts', 'lib/pickup-appointment.ts',
  'lib/publication-state.ts', 'lib/refund-state.ts', 'lib/sale-channel.ts', 'lib/in-person/order-source.ts', 'lib/seller-nav.ts', 'lib/settings-import.ts', 'lib/setup-apply.ts',
  'lib/setup-guide.ts', 'lib/setup-spec.ts', 'lib/share-kit/copy.ts', 'lib/shop-presentation/sections.ts',
  'lib/shop-settings/helpers.ts', 'lib/shop-settings/taxonomy.ts', 'lib/shop-settings/theme-presets.ts', 'lib/slug.ts',
  'lib/support-widget.ts', 'lib/trust-inputs.ts', 'lib/wall/validate.ts',
] as const

/** Routes whose error sentence the portal shows as it arrives. `route.ts` files only. The counter (`api/shop`) is Mexico's. */
export const SELLER_API_DIRS = ['app/api/sell', 'app/api/orders', 'app/api/offers', 'app/api/stripe', 'app/api/conversations', 'app/api/estate'] as const

const SPANISH_WORD = /(?:^|[\s«(¿¡])(?:a|al|aún|con|de|del|el|en|es|esta?|la|las|lo|los|más|no|para|por|que|se|si|sin|su|sus|te|tu|tus|un|una|y|ya)(?=[\s.,:;»)?!]|$)/giu

/**
 * Does this literal read as a Spanish sentence or label? Used on every string in the portal, so it must not need a list of
 * the places copy can hide: a switch's `label=`, `errs.title = '…'`, a reason returned by a helper. Over-collecting is
 * harmless (an entry nothing renders never matches); under-collecting is a Spanish phrase in an English dashboard.
 */
export function readsAsSpanish(value: string): boolean {
  const text = value.trim()
  if (!/\p{L}{2}/u.test(text) || /^(?:https?:|[/.#@]|[\w-]+\()/.test(text)) return false
  // Accents and Spanish punctuation settle it, unless it is one lowercase token (a key like `categoría`).
  if (/[áéíóúñ¿¡«»]/iu.test(text)) return /\s/.test(text) || /^\p{Lu}/u.test(text)
  const words = text.match(SPANISH_WORD)?.length ?? 0
  if (words === 0) return false
  // A style-class list, a column list or an event name: lowercase tokens joined by `-`, `:`, `_` or commas.
  if (/^\p{Ll}/u.test(text) && (/[\w]+[-:_][\w]/.test(text) || words < 2)) return false
  return /\s/.test(text)
}

/** Every literal in a file that reads as Spanish copy, wherever it sits; import paths and object keys are not copy. */
export function spanishCopyCandidates(source: string, file = 'fixture.tsx'): string[] {
  const found = new Set<string>()
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)) {
      const isKey = ts.isPropertyAssignment(node.parent) && node.parent.name === node
      // Multi-line templates are prompts for the merchant's own AI and file formats, not screen text.
      const value = normalizedTemplate(node)
      if (!isKey && value !== null && !value.includes('\n')) {
        const text = value.replace(/&apos;/g, "'").replace(/\s+/g, ' ').trim()
        if (readsAsSpanish(text)) found.add(text)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(parsed)
  return [...found].sort()
}

export interface SellerLocalePopulation {
  readonly generatedBy: 'scripts/derive-seller-locale-population.ts'
  readonly direct: string[]
  readonly files: Array<{ file: string; keys: string[] }>
  readonly entries: Array<{ key: string; source: string }>
}

function filesBelow(root: string): string[] {
  if (!existsSync(root)) return []
  return readdirSync(root).flatMap((name) => {
    const absolute = path.join(root, name)
    return statSync(absolute).isDirectory() ? filesBelow(absolute) : [absolute]
  })
}

function relative(root: string, absolute: string): string {
  return path.relative(root, absolute).split(path.sep).join('/')
}

/** Stable, path-safe key for one original string. The source stays the SSOT. */
export function sellerCopyKey(source: string): string {
  return `s_${createHash('sha256').update(source).digest('hex').slice(0, 16)}`
}

// `absolute` is Next's `title: { absolute: '…' }` — the form a page title takes when it already carries the brand
// and must not get the layout template's second copy (2026-11-13). It is still the tab title the seller reads.
const COPY_PROPERTY_NAMES = new Set([
  'absolute', 'action', 'body', 'bullets', 'caption', 'cta', 'description', 'desc', 'eyebrow',
  'empty', 'error', 'es', 'features', 'helper', 'hint', 'items', 'label', 'lead',
  'errorMsg', 'message', 'name', 'note', 'placeholder', 'steps', 'sub', 'subtitle', 'success',
  'text', 'title', 'warning',
])

/**
 * Calls whose string arguments reach the user.
 *
 * `showToast` is listed explicitly: it is the portal's single most common way to
 * say something to a merchant (60+ call sites), and because it is neither an
 * `alert` nor a `set*` state setter, the original pattern collected none of them
 * — every toast in the merchant hub stayed Spanish for an English portal while
 * the population spec passed. Matching a NAME, not a shape, is the weakness here:
 * a new helper needs adding, so prefer routing user-facing text through one of
 * these rather than inventing a sibling.
 */
const COPY_SETTERS = /^(?:alert|confirm|showToast|toast|notify|set(?:Error|Message|Toast|Notice|Feedback|[A-Z].*(?:Error|Message|Toast|Notice|Feedback)))$/

function normalizedTemplate(expression: ts.Expression): string | null {
  if (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression)) return expression.text
  if (!ts.isTemplateExpression(expression)) return null
  return expression.templateSpans.reduce(
    (value, span, index) => `${value}{${index}}${span.literal.text}`,
    expression.head.text,
  )
}

function addExpressionStrings(expression: ts.Expression, add: (value: string) => void): void {
  if (ts.isParenthesizedExpression(expression) || ts.isAsExpression(expression) ||
      ts.isTypeAssertionExpression(expression) || ts.isNonNullExpression(expression)) {
    addExpressionStrings(expression.expression, add)
    return
  }
  const value = normalizedTemplate(expression)
  if (value !== null) {
    add(value)
    return
  }
  if (ts.isConditionalExpression(expression)) {
    addExpressionStrings(expression.whenTrue, add)
    addExpressionStrings(expression.whenFalse, add)
    return
  }
  if (
    ts.isBinaryExpression(expression) &&
    [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.AmpersandAmpersandToken]
      .includes(expression.operatorToken.kind)
  ) {
    addExpressionStrings(expression.left, add)
    addExpressionStrings(expression.right, add)
    return
  }
  if (ts.isArrayLiteralExpression(expression)) {
    for (const element of expression.elements) {
      if (ts.isExpression(element)) addExpressionStrings(element, add)
    }
  }
}

/**
 * Copy that reaches JSX indirectly through status/config tables or client state.
 * A JSX-only walk misses these even though the browser eventually renders them.
 */
export function indirectSellerUiCandidates(source: string, file = 'fixture.tsx'): string[] {
  const found = new Set<string>()
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const add = (raw: string) => {
    const value = raw.replace(/&apos;/g, "'").replace(/\s+/g, ' ').trim()
    if (/[\p{L}]/u.test(value)) found.add(value)
  }

  function visit(node: ts.Node) {
    if (ts.isPropertyAssignment(node)) {
      const name = node.name.getText(parsed).replace(/["']/g, '')
      if (COPY_PROPERTY_NAMES.has(name)) addExpressionStrings(node.initializer, add)
    }
    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText(parsed).split('.').at(-1) ?? ''
      // FIRST argument only. These helpers take the message first and a
      // machine-readable variant/type second (`showToast(msg, 'success')`), and
      // collecting every argument put literals like "success" and "error" into
      // the population, where they would be matched against real page text.
      if (COPY_SETTERS.test(callee) && node.arguments.length > 0) {
        addExpressionStrings(node.arguments[0], add)
      }
    }
    if (
      ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) &&
      /(?:labels|options|steps|statuses|types)$/i.test(node.name.text) && node.initializer
    ) {
      addExpressionStrings(node.initializer, add)
    }
    ts.forEachChild(node, visit)
  }
  visit(parsed)
  return [...found].sort()
}

export function deriveSellerLocalePopulation(root: string): SellerLocalePopulation {
  const direct = SELLER_PORTAL_DIRS
    .flatMap((dir) => filesBelow(path.join(root, dir)))
    .filter((file) => file.endsWith('.tsx'))
    .map((file) => relative(root, file))
    .concat(SELLER_SHARED_COPY)
    .concat(SELLER_API_DIRS.flatMap((dir) => filesBelow(path.join(root, dir))).filter((file) => file.endsWith('route.ts')).map((file) => relative(root, file)))
    .sort()

  const sourceByKey = new Map<string, string>()
  const files = direct.flatMap((file) => {
    const source = readFileSync(path.join(root, file), 'utf8')
    const candidates = [...new Set([
      // The older collectors take every string in a JSX or config position, whatever its language: that is how one-word
      // labels («Pagos») are found on a screen or in a shared module. In a route they would collect column and event names.
      ...(!file.startsWith('app/api/') ? [...literalUiCandidates(source, file), ...indirectSellerUiCandidates(source, file)] : []),
      ...spanishCopyCandidates(source, file),
    ])].sort()
    if (candidates.length === 0) return []
    const keys = candidates.map((source) => {
      const key = sellerCopyKey(source)
      const previous = sourceByKey.get(key)
      if (previous && previous !== source) {
        throw new Error(`Seller-copy key collision for ${key}: ${JSON.stringify(previous)} / ${JSON.stringify(source)}`)
      }
      sourceByKey.set(key, source)
      return key
    })
    return [{ file, keys }]
  })

  const entries = [...sourceByKey]
    .map(([key, source]) => ({ key, source }))
    .sort((a, b) => a.key.localeCompare(b.key))

  return {
    generatedBy: 'scripts/derive-seller-locale-population.ts',
    direct,
    files,
    entries,
  }
}

export function serializeSellerLocalePopulation(population: SellerLocalePopulation): string {
  return `${JSON.stringify(population, null, 2)}\n`
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : ''
if (invokedPath === fileURLToPath(import.meta.url)) {
  const root = process.cwd()
  const output = path.join(root, 'locales/seller-population.json')
  writeFileSync(output, serializeSellerLocalePopulation(deriveSellerLocalePopulation(root)))
  process.stdout.write(`Wrote ${relative(root, output)}\n`)
}
