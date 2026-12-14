// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// Story BAS-1 (AC2, G5) — porte UNIQUE des surfaces publiques. Le middleware couvre
// `/api/*`, donc cette route reçoit bien le header quand l'URL porte `?preview=`.
// ✅ **Émetteur BRANCHÉ depuis BAS-2 (2026-09-04)** — la note « effet différé » qui vivait ici
// est CADUQUE. Cette route est atteinte décorée par `src/lib/data/choropleth.ts` (hub `fetchApi`),
// et c'est elle qui donne enfin un effet visible à `layers_config` et `choropleth_default` :
// le panneau « Couches » se recompose, la carte s'ouvre sur la métrique prévisualisée.
import { getAdminConfigForRequest, requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { CACHE_AGGREGATES_ADMIN, entetesSelonPreview } from '@/lib/cacheHeaders'
import { resolveAllowedRanks } from '@/lib/choroplethTaxo'
import { gateChoroplethDefault, resolveChoroplethDefault } from '@/lib/choroplethDefault'
import { isLayerBlockVisible, resolveAllowedRampIds, resolveLayersConfig } from '@/lib/layersConfig'
import { resolveChoroplethStyle, resolveOutlineWidthFactor } from '@/lib/choroplethStyle'
import { lireStyleStocke } from '@/lib/choroplethStyleServer'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

// Lecture publique de la policy choroplèthe + de la composition du panneau « Couches »,
// RÉSOLUES (stories backlog-choropleth-b/-d, -rampes-…, -couches-composition-admin). Singleton
// `admin_config` — ce que l'admin règle dans /admin/carte s'applique aux visiteurs anonymes.
//
// ⚠️ **UNE SEULE route, ÉLARGIE, et pas une seconde** (ADR-09) : la Sidebar est un Client
// Component derrière des wrappers `dynamic({ ssr: false })` — un `ClientLoader` ne peut pas lire
// `pool`. Cette route sert déjà la valeur résolue AU MÊME PANNEAU, AU MÊME MOMENT : un
// aller-retour au lieu de deux, et un seul endroit à ne pas oublier.
//
// Cinq valeurs résolues SERVEUR (le client ne voit jamais les formats bruts/legacy) :
//  - `allowed_ranks` : policy de filtre (cascade allowed_ranks | shim max_filter_level | all-dims) ;
//  - `choropleth_default` : quelle analyse la carte d'accueil ouvre par défaut (D). `null` = pas de
//    défaut configuré (vierge) ⇒ le bootstrap accueil ne fait rien (comportement actuel, AC7) ;
//  - `ramps_allowed` : rampes proposées au visiteur (story backlog-rampes-librairie-et-selecteur).
//    ⚠️ `null` = AUCUNE curation ⇒ sélection par défaut (7 rampes, ADR-05). `[]` = curation VIDE
//    ⇒ AUCUN sélecteur (AC7). Deux réponses légitimes et DIFFÉRENTES : sérialiser l'absence en
//    `[]` couperait le sélecteur de toute instance vierge, silencieusement ;
//  - `layers` : composition du panneau (`enabled`/`blocks`/`defaults`). Absente en base ⇒ statu
//    quo strict — une instance vierge rend EXACTEMENT le panneau d'avant (AC1) ;
//  - `choropleth_style` (story backlog-admin-05) : le STYLE de chaque analyse (rampe dépliée,
//    opacité, contours). ⚠️ C'est la seule porte par laquelle le visiteur ANONYME le reçoit :
//    il vivait sur `/api/admin/choropleth-config`, en 401 pour toute requête sans session, et
//    la carte publique peignait les rampes par défaut au lieu de celles du tenant. Clé absente ⇒
//    shim de la table legacy (`lireStyleStocke`), qui ne throw jamais.
//  - `outline_width_factor` (story backlog-admin-26) : l'épaisseur des contours de la carte,
//    champ racine de la même clé. TOUJOURS présent (1 par défaut) : la table legacy ne porte
//    aucune épaisseur, le shim rend donc 1.
export const GET = withSiteAccess(async function GET() {
  const config = await getAdminConfigForRequest()
  // BAS-1, correctif de revue adverse du 2026-09-03 : une reponse PREVISUALISEE ne va jamais
  // dans un cache partage. Le `netlify-vary` de la constante ci-dessous ne liste PAS `preview`,
  // donc le CDN ferait collapser `/api/choropleth-ui` et `/api/choropleth-ui?preview=<b64>` sur
  // la MEME entree, et servirait la configuration d'un visiteur a tous les autres 24 h durant.
  const enPreview = await requetePorteUnPreview()
  const layers = resolveLayersConfig(config.layers_config)
  // ⚠️ La clé brute de la porte, preview compris : une charge qui porte `choropleth_style`
  // remplace la base ET court-circuite la table (le shim ne lit que l'ABSENCE).
  const lecture = await lireStyleStocke(config.choropleth_style)
  return Response.json(
    {
      allowed_ranks: resolveAllowedRanks(config.choropleth_ui),
      // ⚠️ NORMALISATION À LA LECTURE (ADR-04 / AC8) : le défaut n'est servi que si le bloc
      // `choropleth` est exposé. Sans ce gate, un tenant qui retire le bloc en gardant son
      // `choropleth_default` en base auto-active une carte que le visiteur ne peut NI changer
      // NI éteindre — le panneau qui portait « Désactiver la carte choroplèthe » a disparu.
      // ⚠️ Gate à la LECTURE, jamais à l'écriture : l'état incohérent reste LÉGAL en base et
      // n'est jamais réparé (AC14). Même doctrine qu'`app_mode`/`default_world`.
      // ⚠️ Le prédicat est `isLayerBlockVisible`, PAS `layers.blocks` : `enabled: false`
      // masque tout l'encart en laissant `blocks` à son défaut (5 blocs), donc un gate écrit
      // sur le seul tableau servait le défaut à un tenant qui a masqué le panneau entier.
      // Le gate prend désormais ce BOOLÉEN directement — passer un tableau était l'invitation
      // à lui repasser `layers.blocks` un jour (2ᵉ revue adverse).
      choropleth_default: gateChoroplethDefault(
        resolveChoroplethDefault(config.choropleth_default),
        isLayerBlockVisible(layers, 'choropleth'),
      ),
      ramps_allowed: resolveAllowedRampIds(config.layers_config),
      layers,
      choropleth_style: resolveChoroplethStyle(lecture.stocke),
      outline_width_factor: resolveOutlineWidthFactor(lecture.stocke),
      // Présent SEULEMENT quand la table existe mais n'a pas pu être lue : les défauts servis
      // ci-dessus ne sont alors pas le style du tenant, et `/admin/carte` bloque l'enregistrement.
      ...(lecture.illisible ? { choropleth_style_illisible: true } : {}),
    },
    // ⚠️ `CACHE_AGGREGATES_ADMIN`, PAS `CACHE_AGGREGATES` : cette route ne sert AUCUN agrégat
    // de VM — elle sert cinq valeurs d'`admin_config` résolues, qui changent au clic dans
    // /admin/carte. Avec le `max-age=86400` de la constante générique, le réglage reste
    // invisible 24 h dans le navigateur de l'admin qui vient de le poser (échec muet : POST 200,
    // toast vert, panneau inchangé). Cf. la note de `CACHE_AGGREGATES_ADMIN`.
    // ⚠️ Shim illisible : jamais en cache public, un échec passager servirait les défauts à
    // tous les visiteurs pendant 24 h au CDN.
    { headers: entetesSelonPreview(CACHE_AGGREGATES_ADMIN, enPreview || lecture.illisible) },
  )
}, ACCES)
