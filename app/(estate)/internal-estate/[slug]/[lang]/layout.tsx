import type { Viewport } from 'next'
import { Bricolage_Grotesque } from 'next/font/google'
import './estate.css'

/**
 * The root of a real estate agency's own site (epic real-estate-agency, D3). Deliberately none of the platform's shell:
 * no account, no cart, no theme, no analytics of ours. A page here is its own words, pictures and one small form.
 */
const type = Bricolage_Grotesque({ subsets: ['latin'], axes: ['wdth'], display: 'swap', variable: '--es-type' })

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0c2f33' }

export default async function EstateLayout({ children, params }: { children: React.ReactNode; params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return <html lang={lang === 'en' ? 'en' : 'es-MX'} className={type.variable}><body>{children}</body></html>
}
