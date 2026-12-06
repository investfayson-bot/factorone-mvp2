import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'FactorOne',
    short_name: 'FactorOne',
    start_url: '/dashboard/financeiro/caixa',
    display: 'standalone',
    background_color: '#F7F4EE',
    theme_color: '#13201D',
    lang: 'pt-BR',
    icons: [{ src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' }],
  }
}
