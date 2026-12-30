import localFont from 'next/font/local'

// Both SIL Open Font License. `preload: false`: ShopRenderer imports this for ONE shop, and every other shop's page
// must not download it.
export const chango = localFont({ src: './fonts/chango.woff2', weight: '400', variable: '--bn-chango', preload: false, display: 'swap' })
export const archivo = localFont({ src: './fonts/archivo.woff2', weight: '100 900', variable: '--bn-archivo', preload: false, display: 'swap' })
