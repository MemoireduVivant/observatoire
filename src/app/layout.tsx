// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { Metadata, Viewport } from 'next'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { Inter, Sora } from 'next/font/google'
import '../styles/globals.css'
// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : le layout et
// `withSiteAccess` appellent le même noyau (D1), sur le même état (lecture TTL, jamais
// `unstable_cache` : un repli de coupure y resterait figé, barrière ouverte).
// INV-011 (énoncé canonique: docs/invariants/README.md) @invariant:INV-011
import { lireEtatSiteAccess } from '@/lib/siteAccessEtat'
import { verdictAcces } from '@/lib/siteAccess'
import { barriereActive } from '@/lib/siteAccessCore'
import GardeAccesSite from '@/components/GardeAccesSite'
import ContenuReserve from '@/components/ContenuReserve'
import AccesPage from '@/app/acces/page'
// Story BAS-1 (AC2) — la PORTE UNIQUE des surfaces publiques. Remplace
// `getAdminConfigCached()` un pour un : sans preview, chemin et cache strictement
// inchangés ; avec preview, configuration live + overrides du visiteur.
// ⚠️ Ce fichier est le plus exposé du lot : il porte le thème, le favicon, le footer et
// l'`og:image`, et il est rendu dans l'arbre de CHAQUE page. Sans lui, le réglage le plus
// spectaculaire de la démonstration ne bouge sur aucune surface.
// ⚠️ `site_access` (lue plus bas) ne traverse JAMAIS le preview : elle est retirée à
// l'aiguillage par `CLES_JAMAIS_PREVISUALISABLES`. Sans ce filtre, un `?preview=` ouvrirait
// un observatoire protégé par mot de passe.
import { getAdminConfigForRequest } from '@/lib/adminConfigEffective'
import Footer from '@/components/Footer'
import { getLienCodeSource } from '@/lib/lienCodeSource'
import Toaster from '@/components/ui/Toaster'
import BandeauEtiquette from '@/components/ui/BandeauEtiquette'
import AnalyticsPageView from '@/components/analytics/AnalyticsPageView'
// Story BAS-1bis (AC4) — la valeur du preview descend EN PROP à un provider client, sur le
// patron d'`<AnalyticsPageView>` deux lignes plus bas. ⛔ Jamais `useSearchParams()` côté
// client : il contournerait le gate de BAS-1 (l'URL porte `?preview=` sur TOUTE instance, le
// header seulement sur celle qui pose le flag) et ferait basculer l'arbre du RootLayout en
// rendu client — cf. l'en-tête de `PreviewProvider.tsx` pour les deux raisons complètes.
import { PreviewProvider } from '@/components/PreviewProvider'
import { ProvenanceProvider } from '@/components/ProvenanceProvider'
import { ChargementProvider } from '@/components/ChargementProvider'
import { resolveChargement } from '@/lib/chargement/reglage'
import { ReglagesArbreProvider } from '@/components/ReglagesArbreProvider'
import { resolveReglagesArbre } from '@/lib/especes/reglagesArbre'
import { resolveProvenance } from '@/lib/provenance'
import { resolveTheme, resolveThemeVars } from '@/lib/themeResolve'
import { previewParamCourant } from '@/lib/previewLienServeur'
// Story BAS-4 (D7, AC8) — l'aveu d'un lien de configuration REJETÉ. Sans le flag
// `SANDBOX_ADMIN_ENABLED`, le middleware ne pose pas le header ⇒ le prédicat est faux ⇒ ce
// bandeau n'est JAMAIS rendu : inerte par construction, pas par condition.
import { previewCourantRejete } from '@/lib/adminConfigEffective'
import { PreviewRejeteBanner } from '@/components/PreviewRejeteBanner'
import { GENERIC_PRODUCT_NAME } from '@/lib/productIdentity'
// Story backlog-visites-1-moteur (D1-7, D1-8) : l'amorce des visites guidées, montée SEULEMENT si
// `VISITES_INSTANCE` désigne une visite connue (lecture serveur, à l'exécution). Sans la variable,
// rien n'est rendu : le « vrai zéro » du cadrage §12 (garde `visitesCablage.test.ts`).
import { lireVisitesInstance } from '@/lib/visites/instance'
import VisiteAmorce from '@/components/visites/VisiteAmorce'
import { urlImagePartage } from '@/lib/ogImage'

const inter = Inter({ subsets: ['latin'] })
const sora = Sora({ subsets: ['latin'], variable: '--font-sora' })

const FALLBACK_ICON =
  "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🗺️</text></svg>"

// Story 28-1.6 (V5, D5) — **PRÉREQUIS des zones sûres, jamais commité seul.**
// Sans `viewportFit: 'cover'`, iOS Safari place la webview À L'INTÉRIEUR de la zone sûre et
// `env(safe-area-inset-*)` évalue à `0px` : les six réserves posées par cette story seraient
// **exactement inertes**, passeraient toute la CI (JSDOM n'évalue pas `env()`), seraient
// mergées, et le défaut resterait — désormais couvert par un correctif visible dans le code.
// ⛔ La réciproque est vraie : ce réglage SEUL étend la webview SOUS l'encoche et
// l'indicateur d'accueil, et rend ces ancrages PLUS BAS qu'avant. Les deux moitiés voyagent
// ensemble ; `src/app/__tests__/zonesSures.28-1-6.test.ts` les asserte ensemble.
// ⛔ Ni `maximumScale` ni `userScalable: false` : couper le zoom est un échec WCAG 1.4.4.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export async function generateMetadata(): Promise<Metadata> {
  const config = await getAdminConfigForRequest()
  const baseTitle = config.seo.title || GENERIC_PRODUCT_NAME
  const subtitle = config.seo.subtitle

  // Dériver l'URL de base absolue pour les crawlers sociaux
  // T2 (backlog-hardening-preview-param-base-url) : quand ni `NEXT_PUBLIC_BASE_URL`
  // ni le header `host` (strippé par un CDN) ne sont disponibles, retourner
  // `undefined` plutôt que `"https://"` (URL OG invalide).
  const headersList = await headers()
  const host = headersList.get('host') || ''
  const proto = headersList.get('x-forwarded-proto') || 'https'
  const derivedBaseUrl = process.env.NEXT_PUBLIC_BASE_URL || (host ? `${proto}://${host}` : undefined)

  // og:image : une image envoyée depuis l'écran (data URI) est servie par `/api/og-image`
  // (story backlog-admin-33, D1). D11 : barrière activée, aucune image du tenant (elle pourrait
  // être une carte ou un chiffre). Le produit n'a pas d'image générique : pas d'image du tout.
  const ogImageUrl = urlImagePartage({
    valeur: config.og_image?.data,
    baseUrl: derivedBaseUrl,
    autorisee: !barriereActive(await lireEtatSiteAccess()),
  })
  const description = config.seo.description || 'Observatoire naturaliste'

  return {
    title: subtitle ? `${baseTitle} : ${subtitle}` : baseTitle,
    description,
    robots:
      config.seo.robots === 'index'
        ? { index: true, follow: true }
        : { index: false, follow: false },
    openGraph: {
      type: 'website',
      // Story backlog-admin-33 (D3, D4) : le titre et la description de la page, et pas d'og:url
      // (sans la balise, chaque réseau prend l'adresse partagée, juste sur toutes les pages).
      title: baseTitle,
      description,
      images: ogImageUrl ? [{ url: ogImageUrl }] : [],
    },
    icons: config.favicon?.data
      ? { icon: config.favicon.data }
      : { icon: FALLBACK_ICON },
  }
}

// Pages hors barrière : l'admin (gardé par NextAuth) et la page d'accès elle-même.
// ⛔ `/embed` et `/api` n'y sont plus (AC6) : `/api` est gardée par `withSiteAccess` (le layout ne
// s'exécute pas pour un route handler), `/embed` affiche « Contenu réservé » (D10).
const GATE_EXCLUDED = ['/admin', '/acces']

function sousChemin(pathname: string, prefixe: string): boolean {
  return pathname === prefixe || pathname.startsWith(prefixe + '/')
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const config = await getAdminConfigForRequest()
  // Chaîne BRUTE du header, recopiée telle quelle dans les liens internes (BAS-1bis).
  // Sans le flag `SANDBOX_ADMIN_ENABLED`, le middleware ne pose pas le header ⇒ `null` ⇒ toute
  // la story est un no-op et 100 % des href sortent byte-identiques (AC10).
  const preview = await previewParamCourant()
  const previewRejete = await previewCourantRejete()

  // ── Barrière d'accès d'une instance privée ───────────────────────────────
  // Le pathname est injecté par src/middleware.ts (header `x-pathname`).
  // ⛔ Plus de fail-open (D4). Header absent (proxy qui le retire, middleware court-circuité) :
  // le formulaire d'accès se rend À LA PLACE du contenu. Une redirection vers `/acces` ne
  // conviendrait pas ici : `/acces` passe aussi par ce layout, sans header non plus, et se
  // redirigerait vers elle-même en boucle (signalement client du 2026-05-06,
  // backlog-bugfix-acces-redirect-loop). Fermé, sans boucle.
  const etatAcces = await lireEtatSiteAccess()
  // Ce qui remplace la page quand la barrière la retient sur place (embed, en-tête absent).
  let remplacement: React.ReactNode = null
  if (etatAcces.kind !== 'desactivee') {
    const headersList = await headers()
    const pathname = headersList.get('x-pathname')
    if (pathname && sousChemin(pathname, '/embed')) {
      // D10 : un embed vit dans l'iframe d'un site tiers, sans cookie. Il n'appelle aucune API.
      if (barriereActive(etatAcces)) remplacement = <ContenuReserve />
    } else if (!pathname || !GATE_EXCLUDED.some((p) => sousChemin(pathname, p))) {
      const verdict = await verdictAcces({ classe: 'gated', surface: 'page', entetes: headersList, etat: etatAcces })
      if (verdict.kind === 'refuse') {
        if (!pathname) {
          console.error('[site_access] x-pathname header missing — formulaire d’accès rendu en place (fermé)')
          remplacement = <AccesPage searchParams={Promise.resolve({})} />
        } else {
          // preview-lien-exempt: gate `site_access`, HORS PÉRIMÈTRE ASSUMÉ (BAS-1bis, D9) — la perte de query y est déjà un finding ouvert de BAS-1, `site_access` est retirée du preview à l'aiguillage, et le retour passe par `sanitizeFrom` (anti open-redirect). Sujet à soi.
          redirect(`/acces?from=${encodeURIComponent(pathname)}`)
        }
      }
    }
  }
  // ─────────────────────────────────────────────────────────────────────────

  // Variables du thème : noyau pur `themeResolve.ts` (story backlog-admin-07), seule source des
  // règles dérivées et des replis. ⛔ Aucun repli de couleur en littéral ici (garde
  // `themeReplisCablage.test.ts`) : la route du badge et `/api/site-info` lisent le même noyau.
  const theme = resolveTheme(config.theme)
  const themeVars = resolveThemeVars(theme)
  const visites = lireVisitesInstance()

  return (
    // Story backlog-admin-33 (D5) : l'interface et les données sont en français ; une autre
    // langue serait une traduction, pas un réglage.
    <html lang="fr" style={themeVars as React.CSSProperties}>
      <body className={`${inter.className} ${sora.variable} flex flex-col min-h-screen`}>
        <PreviewProvider valeur={preview}>
          {/* Provenance des chiffres (story A5a) — ⚠️ valeur RÉSOLUE, jamais la brute :
              `resolveProvenance` est le seul juge d'une valeur écrite en SQL, qu'aucun Zod n'a
              vue. ⛔ AUCUN défaut : sans `source`, `null`, et aucune ligne ne s'affiche. L'oublier
              ne casserait RIEN et ne rougirait nulle part : c'est la garde statique
              `provenanceCablage.test.ts` qui monte la garde. */}
          <ProvenanceProvider valeur={resolveProvenance(config.provenance)}>
            {/* Forme, animation et couleurs des chargements (story backlog-chargement-orbes, D2) :
                valeur RÉSOLUE par le même thème que les variables de `<html>`, hex seulement. */}
            <ChargementProvider valeur={resolveChargement(theme)}>
              {/* Couleurs de l'arbre du vivant (story backlog-arbre-couleurs-3, D3-8) : même thème
                  résolu, `?preview=` compris. */}
              <ReglagesArbreProvider valeur={resolveReglagesArbre(theme)}>
              {previewRejete && <PreviewRejeteBanner />}
              <div className="flex-1">
                {/* `{children}` reste écrit tel quel : la garde `layout.previewLiens.test.ts` vérifie
                    que le provider enveloppe la page. */}
                {remplacement ?? <>{children}</>}
              </div>
              {visites && <VisiteAmorce instance={visites} />}
              <Footer text={config.editorial.footer} lienCodeSource={getLienCodeSource()} />
              <Toaster />
              {/* Story backlog-smartphone-10 : l'étiquette tactile des graphiques, une pour la page,
                  rendue par portail dans `document.body` (P3-4). */}
              <BandeauEtiquette />
              {/* AC7 : un 401 de la barrière en cours de visite (cookie expiré, mot de passe changé)
                  renvoie vers `/acces`. Rendu seulement barrière activée : désactivée, rien ne
                  change (D7). */}
              {barriereActive(etatAcces) && <GardeAccesSite />}
              {/* Analytics maison cookieless (story analytics-2) — point d'émission UNIQUE de
                  `page_view` et poseur du hint client `window.__OBS_ANALYTICS_ENABLED__`. Rend
                  `null`. `analytics_config` est déjà résolu par `getAdminConfigForRequest()` ci-dessus
                  (clé de `PUBLIC_CONFIG_KEYS`, défaut `{ enabled: false }`) : aucun fetch de plus.
                  La position (après `{children}`) est sans effet sur le hint — tous les rendus
                  précèdent tous les effets, cf. l'en-tête du composant. */}
              {/* `?.` + repli `false` : ce nœud est dans le RootLayout — un `undefined` ici (entrée de
                  cache `unstable_cache` écrite par un build antérieur à analytics-1, donc sans la clé)
                  ferait tomber TOUTES les pages du site sur `global-error`. Le repli est OFF, dans le
                  sens restrictif du défaut. */}
              <AnalyticsPageView enabled={config.analytics_config?.enabled ?? false} />
              </ReglagesArbreProvider>
            </ChargementProvider>
          </ProvenanceProvider>
        </PreviewProvider>
      </body>
    </html>
  )
}
