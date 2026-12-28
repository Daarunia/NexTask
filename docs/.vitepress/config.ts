import { defineConfig, type HeadConfig } from 'vitepress'

/**
 * Site de NexTask (VitePress), en anglais à la racine et en français sous fr/.
 * Publié sur GitHub Pages par .github/workflows/pages.yml.
 */

// Constantes
const BASE = '/NexTask/'
const SITE_URL = `https://daarunia.github.io${BASE}`
const REPO_URL = 'https://github.com/Daarunia/NexTask'
const DOWNLOAD_URL = `${REPO_URL}/releases/latest`
const SHARE_IMAGE = `${SITE_URL}screenshots/board-light.png`

// Adresse publique d'une page à partir de son fichier Markdown
function pageUrl(relativePath: string): string {
  return SITE_URL + relativePath.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '.html')
}

// Données structurées de l'accueil, lues par les moteurs de recherche
function structuredData(lang: 'en' | 'fr', description: string): HeadConfig {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'NexTask',
    description,
    inLanguage: lang,
    applicationCategory: 'ProductivityApplication',
    operatingSystem: 'Windows, macOS, Linux',
    url: lang === 'fr' ? `${SITE_URL}fr/` : SITE_URL,
    downloadUrl: DOWNLOAD_URL,
    screenshot: SHARE_IMAGE,
    license: 'https://www.apache.org/licenses/LICENSE-2.0',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
    author: { '@type': 'Person', name: 'Maxime Van Eygen', url: 'https://github.com/Daarunia' },
  }
  return ['script', { type: 'application/ld+json' }, JSON.stringify(data)]
}

export default defineConfig({
  title: 'NexTask',
  base: BASE,
  sitemap: { hostname: SITE_URL },

  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${BASE}assets/icon.svg` }],
    ['link', { rel: 'apple-touch-icon', href: `${BASE}assets/icon-256.png` }],
    ['meta', { name: 'theme-color', content: '#7c3aed' }],
  ],

  // Adresse canonique, version dans l'autre langue et aperçu de partage de chaque page
  transformHead({ pageData, title, description }) {
    if (pageData.isNotFound) return []

    const english = pageData.relativePath.replace(/^fr\//, '')
    const lang = english === pageData.relativePath ? 'en' : 'fr'
    const url = pageUrl(pageData.relativePath)
    const head: HeadConfig[] = [
      ['link', { rel: 'canonical', href: url }],
      ['link', { rel: 'alternate', hreflang: 'en', href: pageUrl(english) }],
      ['link', { rel: 'alternate', hreflang: 'fr', href: pageUrl(`fr/${english}`) }],
      ['link', { rel: 'alternate', hreflang: 'x-default', href: pageUrl(english) }],
      ['meta', { property: 'og:type', content: 'website' }],
      ['meta', { property: 'og:site_name', content: 'NexTask' }],
      ['meta', { property: 'og:locale', content: lang === 'fr' ? 'fr_FR' : 'en_US' }],
      ['meta', { property: 'og:title', content: title }],
      ['meta', { property: 'og:description', content: description }],
      ['meta', { property: 'og:url', content: url }],
      ['meta', { property: 'og:image', content: SHARE_IMAGE }],
      ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    ]
    if (english === 'index.md') head.push(structuredData(lang, description))
    return head
  },

  themeConfig: {
    logo: '/assets/icon.svg',
    socialLinks: [{ icon: 'github', link: REPO_URL }],
    search: {
      provider: 'local',
      options: {
        locales: {
          fr: {
            translations: {
              button: { buttonText: 'Rechercher', buttonAriaLabel: 'Rechercher' },
              modal: {
                displayDetails: 'Afficher le détail',
                resetButtonTitle: 'Effacer la recherche',
                backButtonTitle: 'Fermer la recherche',
                noResultsText: 'Aucun résultat pour',
                footer: { selectText: 'ouvrir', navigateText: 'naviguer', closeText: 'fermer' },
              },
            },
          },
        },
      },
    },
  },

  locales: {
    root: {
      label: 'English',
      lang: 'en',
      themeConfig: {
        nav: [
          { text: 'Features', link: '/features' },
          { text: 'AI assistants', link: '/ai-assistants' },
          { text: 'Release notes', link: '/changelog' },
          { text: 'Download', link: DOWNLOAD_URL, noIcon: true },
        ],
        sidebar: [
          {
            text: 'Using NexTask',
            items: [
              { text: 'Features', link: '/features' },
              { text: 'Keyboard shortcuts', link: '/shortcuts' },
              { text: 'AI assistants', link: '/ai-assistants' },
            ],
          },
          { text: 'Versions', items: [{ text: 'Release notes', link: '/changelog' }] },
        ],
        footer: {
          message: `Free and open source, under the Apache 2.0 license. <a href="${REPO_URL}/issues">Report an issue</a>`,
          copyright: 'Made by <a href="https://github.com/Daarunia">Daarunia</a>',
        },
      },
    },
    fr: {
      label: 'Français',
      lang: 'fr',
      themeConfig: {
        nav: [
          { text: 'Fonctionnalités', link: '/fr/features' },
          { text: 'Assistants IA', link: '/fr/ai-assistants' },
          { text: 'Notes de version', link: '/fr/changelog' },
          { text: 'Télécharger', link: DOWNLOAD_URL, noIcon: true },
        ],
        sidebar: [
          {
            text: 'Utiliser NexTask',
            items: [
              { text: 'Fonctionnalités', link: '/fr/features' },
              { text: 'Raccourcis clavier', link: '/fr/shortcuts' },
              { text: 'Assistants IA', link: '/fr/ai-assistants' },
            ],
          },
          { text: 'Versions', items: [{ text: 'Notes de version', link: '/fr/changelog' }] },
        ],
        footer: {
          message: `Gratuit et open source, sous licence Apache 2.0. <a href="${REPO_URL}/issues">Signaler un problème</a>`,
          copyright: 'Créé par <a href="https://github.com/Daarunia">Daarunia</a>',
        },
        outline: { label: 'Sur cette page' },
        docFooter: { prev: 'Page précédente', next: 'Page suivante' },
        returnToTopLabel: 'Retour en haut',
        sidebarMenuLabel: 'Menu',
        darkModeSwitchLabel: 'Thème',
        lightModeSwitchTitle: 'Passer au thème clair',
        darkModeSwitchTitle: 'Passer au thème sombre',
        langMenuLabel: 'Changer de langue',
        skipToContentLabel: 'Aller au contenu',
        notFound: {
          title: 'Page introuvable',
          quote: "Cette page n'existe pas, ou plus.",
          linkLabel: "Aller à l'accueil",
          linkText: "Retour à l'accueil",
        },
      },
    },
  },
})
