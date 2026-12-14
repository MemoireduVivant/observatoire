// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route Next.js — fiche espèce. Server Component léger.
 *
 * Story 8-1 (architecture §3.2). Miroir exact de
 * [territoire/[type]/[code]/page.tsx](../territoire/[type]/[code]/page.tsx).
 *
 * Responsabilités côté serveur :
 *   1. Valider le path param `cd_ref` (entier strictement positif borné).
 *   2. Vérifier l'existence du taxon via `getEspeceIdentite()` (1 round-trip
 *      DB cheap, indexé sur taxonomie.taxref.cd_ref).
 *   3. Sanitizer `?from=` via `parseFromHref()` (whitelist territoire).
 *   4. `generateMetadata()` produit un `<title>` SEO-friendly.
 *   5. Forwarder les props au wrapper Client (`EspecePageClientLoader`).
 *
 * Pas d'accès `window` ici (Server Component) — toute logique browser vit
 * dans `EspecePageClient` via le wrapper `dynamic({ ssr: false })`.
 *
 * Story 9-2 : passe `await headers()` à `getEspeceIdentite` pour activer le
 * bypass E2E signé (inerte si OBS_E2E_BYPASS_SECRET absent — aucun changement
 * en prod/dev normal).
 */
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { headers } from 'next/headers'
import EspecePageClientLoader from './EspecePageClientLoader'
import { getEspeceIdentite } from '@/lib/especeServerData'
import { parseFromHref } from '@/lib/parseFromHref'
import { parseCdRef } from '@/lib/validateCdRef'
import { annoncerRonde1Espece } from '@/lib/fiches/annoncerRonde1'
// Story BAS-1 (AC2) — porte UNIQUE des surfaces publiques (`getAdminConfigCached` un
// pour un). Sans preview : chemin et cache d'aujourd'hui, à l'identique.
import { getAdminConfigForRequest, getMondesPrevisualises } from '@/lib/adminConfigEffective'
import { resolveStatutsConfig } from '@/lib/statutsConfig'
import { resolveBetaFeatures } from '@/lib/betaFeatures'
import { getStatInfoOverrides } from '@/lib/statInfo'
import { resolveKpiPlacement } from '@/lib/kpiPlacement'
import { resolveLayoutConfig } from '@/lib/layoutConfig'
import { fondCarteTenant } from '@/lib/basemapConfig'
import { MAPTILER_CONFIG } from '@/config/maptiler'
import { resolveOutlineWidthFactor } from '@/lib/choroplethStyle'
import { couleursContourTheme } from '@/lib/polygonOutline'
import { grilleMailleServiePresente } from '@/lib/grilleMaillesServeur'
import { resolveFicheFilterAxes } from '@/lib/filterConfig'
import { assertMondeActif } from '@/lib/appMode'
import { normaliserAnneeDebut } from '@/lib/anneeDebut'
import { resolveEspeceTitle } from '@/lib/seoEspece'
import { GENERIC_PRODUCT_NAME } from '@/lib/productIdentity'
import { nomFrancaisEspece } from '@/lib/nomVernaculaire'
// Note : getEspeceIdentite est wrappé dans React.cache — les deux appels
// (generateMetadata + EspecePage) partagent un seul round-trip DB par requête.

interface PageProps {
  params: Promise<{ cd_ref: string }>
  searchParams: Promise<{ from?: string; map?: string }>
}

/** Whitelist du mode carte URL (Story 8-7 AC9). */
function parseUrlMap(raw: string | undefined): 'points' | 'mailles' | undefined {
  if (raw === 'points' || raw === 'mailles') return raw
  return undefined
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { cd_ref } = await params
  const cdRefNum = parseCdRef(cd_ref)
  if (cdRefNum === null) return { title: 'Espèce introuvable — Observatoire' }
  const reqHeaders = await headers()
  const [identite, adminConfig] = await Promise.all([
    getEspeceIdentite(cdRefNum, reqHeaders),
    getAdminConfigForRequest(),
  ])
  if (!identite) return { title: 'Espèce introuvable — Observatoire' }
  const siteTitle = resolveEspeceTitle(adminConfig.seo) || GENERIC_PRODUCT_NAME
  // `nomVern` est la LISTE concaténée TaxRef, pas un nom (story
  // `backlog-titre-fiche-nom-vernaculaire`). Le `<title>` doit dire ce que dit le
  // H1 — sinon l'onglet, le partage natif et le référencement rendent « Citron
  // (Le), Limon (Le), Piéride du Nerprun (La) » quand la page affiche « Citron ».
  // Série `backlog-noms-fr` (D-N1) : la description porte le nom français puis le latin, le
  // latin seul sans nom français (jamais deux fois le même nom).
  const nomFr = nomFrancaisEspece(identite.cdRef, identite.nomVern)
  const noms = nomFr ? `${nomFr}, ${identite.nomValide}` : identite.nomValide
  return {
    title: `${nomFr || identite.nomValide} — ${siteTitle}`,
    description: `Fiche espèce : ${noms} (cd_ref ${identite.cdRef})`,
  }
}

export default async function EspecePage({ params, searchParams }: PageProps) {
  // Story 12-1 (AC3) — garde du monde Espèces : redirige (307) vers la home du
  // monde actif si `app_mode = 'territoire'`. Fail-open `'dual'` ⇒ pas de DB en CI.
  // Story backlog-admin-04a (AC5) — le mode prévisualisé passe EN ARGUMENT (jamais lu dans appMode.ts).
  const { appMode: apercuMode } = await getMondesPrevisualises()
  await assertMondeActif('espece', apercuMode)
  const { cd_ref } = await params
  const { from, map } = await searchParams
  const cdRefNum = parseCdRef(cd_ref)
  if (cdRefNum === null) return notFound()
  // Story B7 (D6b, AC05) — ANNONCE de la ronde 1, au plus tôt : le navigateur lance les
  // 3 requêtes de données sans attendre d'avoir téléchargé 2,4 Mo de JavaScript (fenêtre
  // mesurée à 1 726 ms sous 4×/4g). ⛔ Sa POSITION est le remède : après la garde de
  // périmètre et la validation de `cd_ref`, mais AVANT les quatre lectures qui suivent —
  // identité, configuration admin, beta, surcharges. Reculée d'un cran,
  // elle part une fois la course lancée et ampute son propre gain ; avancée d'un cran,
  // elle fait télécharger 544 Ko à un tenant dont le monde Espèces est coupé.
  // ⚠️ Un maillon coupé ici laisse la page parfaitement NORMALE et la fenêtre OUVERTE :
  // le gardien est statique (`annonceRonde1Cablage.test.ts`), pas un test de rendu.
  await annoncerRonde1Espece(cdRefNum)
  const reqHeaders = await headers()
  const identite = await getEspeceIdentite(cdRefNum, reqHeaders)
  if (!identite) return notFound()
  const safeFrom = parseFromHref(from)
  const urlMap = parseUrlMap(map)
  // Story `backlog-carte-fiche-sans-grille-maille` (D1, AC14) : la base sert-elle la grille de
  // mailles des fiches ? Lecture LANCÉE ici, attendue après la configuration : elle court en
  // parallèle, aucun aller-retour séquentiel de plus avant le rendu (cache de 5 min par processus).
  // Elle ne rejette jamais (repli `true` sur panne). Sans grille, la carte s'ouvre sur les observations.
  const grilleMaillesLue = grilleMailleServiePresente()
  const adminConfig = await getAdminConfigForRequest()
  // Story 14-5 (D4) — flags beta RÉSOLUS serveur (cascade env>DB>défaut), descendus en prop
  // jusqu'au store fiche. Le gate DOIT être câblé côté fiche : `share_config.fiche.tabs`
  // autorise `pdf`/`fiche_synthese`, donc sans lui ces onglets rendraient.
  // Story BAS-1 (AC12) — court-circuit du bac à sable : la valeur du visiteur, déjà en main
  // dans `adminConfig`, entre AVANT la cascade `BETA_*`. Sans cet argument, un
  // `?preview={"beta_features":…}` serait accepté par Zod, mergé par l'aiguillage, et **lu par
  // personne** : curseur mort dans la démonstration, suite verte.
  // ⚠️ L'oublier ne casse RIEN et ne rougit nulle part (l'argument est optionnel) — c'est le
  // test de câblage qui monte la garde, pas le compilateur.
  const betaFeatures = await resolveBetaFeatures(adminConfig.beta_features)
  // SSR-hint région de référence du tenant (story prep-postepic10-7) : pilote la
  // priorité LRR/ZDET « régionale courante » des badges de statut. Défaut neutre
  // (`[]`) si non configurée — jamais Picardie par défaut.
  const regionRef = adminConfig.region_ref?.cd_sig ?? []
  // SSR-hint « ce que l'observatoire montre des statuts » (story `backlog-statuts-s6`) :
  // Liste rouge préférée (b) + masques de familles et de listes du bloc statuts (c/d).
  // ⚠️ Valeur RÉSOLUE, jamais la brute — `resolveStatutsConfig` est le seul juge, et une
  // instance vierge rend le statu quo strict (tout visible, aucune préférence).
  const statutsConfig = resolveStatutsConfig(adminConfig.statuts_config)
  // SSR-hint filtres fiche activés/ordonnés par l'admin (story 12-2b). Défaut (clé vide) =
  // les 3 axes lieu/mois/année dans l'ordre du registre (INV-E, comportement actuel).
  const ficheFilterAxes = resolveFicheFilterAxes(adminConfig.filters_config_fiche)
  // SSR-hint « Année de début par défaut » (story 12-3) — consommé à l'init VIERGE du
  // store factory fiche pour pré-remplir « Depuis l'année » + pastille amovible. Clé absente
  // ou illisible ⇒ `null`, aucun défaut (INV-E).
  // Story backlog-admin-03 — lue dans la configuration EFFECTIVE déjà en main, comme
  // `show_incomplete_year` juste en dessous : un `?preview=` qui règle l'année agit ici aussi.
  const defaultYearStart = normaliserAnneeDebut(adminConfig.features.default_year_start)
  // SSR-hint « Afficher l'année en cours » (story 18-29) — flag admin GLOBAL `show_incomplete_year`,
  // descendu le long du seam `defaultYearStart` jusqu'au store fiche (→ `excludeIncompleteYear`).
  // Même clé que le territoire (pas de toggle distinct, D2). Défaut `false` (DEFAULT_ADMIN_CONFIG).
  const showIncompleteYear = adminConfig.features.show_incomplete_year
  // SSR-hint overrides DB du cadre info monde 'fiche' (story 19-15/19-17, réparation 19-18) —
  // slice 'fiche' de `getStatInfoOverrides()`, threadée jusqu'à `resolveStatInfo(key, 'fiche', …)`
  // dans `FicheCrossFilterBindingBase` (miroir exact du câblage territoire `ZoneDashboards`).
  const statInfoOverrides = await getStatInfoOverrides()
  // SSR-hint « OÙ le bandeau de chiffres clés s'affiche » (story
  // `backlog-kpi-placement-2-rendu-fiche`). ⚠️ Valeur RÉSOLUE, jamais la brute — `resolveKpiPlacement`
  // est le seul juge d'un JSONB illisible, et une instance vierge rend `'flux'` (statu quo strict).
  // Le SSR-hint descend par le MÊME seam que `visuConfig` (props sérialisées depuis ce Server
  // Component) : aucune route HTTP, donc aucun `Cache-Control` à faire mentir (piège n°2 de la story 1).
  const kpiPlacement = resolveKpiPlacement('fiche', adminConfig.kpi_placement)
  // Story `backlog-sommaire-10` (AC1) : le monde `espece` de `layout_config`, RÉSOLU ici sur la
  // configuration effective (preview du bac à sable compris) : sans ligne, la dérivation historique
  // de `visu_config.order.fiche`. Seule la projection publique descend, par le même chemin que
  // `visuConfig` ; le PageClient la stabilise (`useMondeStable`) et chaque Content en tire l'ordre
  // des visus une fois. Gardien : `layoutCablage.test.ts`.
  const { blocs, presentation, origine } = resolveLayoutConfig('espece', adminConfig.layout_config, {
    stats_config: adminConfig.stats_config,
    visu_config: adminConfig.visu_config,
  })
  const layoutEspece = { blocs, presentation, origine }
  const grilleMailles = await grilleMaillesLue
  return (
    <EspecePageClientLoader
      cdRef={cdRefNum}
      fromHref={safeFrom}
      urlMap={urlMap}
      regionRef={regionRef}
      statutsConfig={statutsConfig}
      definitionPatrimoniale={statutsConfig.patrimoniale}
      visuConfig={adminConfig.visu_config}
      layoutEspece={layoutEspece}
      kpiPlacement={kpiPlacement}
      shareConfig={adminConfig.share_config}
      betaFeatures={betaFeatures}
      ficheFilterAxes={ficheFilterAxes}
      defaultYearStart={defaultYearStart}
      showIncompleteYear={showIncompleteYear}
      features={adminConfig.features}
      orgName={adminConfig.seo?.title}
      // Fond de la carte de la fiche : celui du tenant (backlog-carte-credits-4, AC1).
      fondCarte={fondCarteTenant(adminConfig.basemaps, MAPTILER_CONFIG.apiKey)}
      // Épaisseur des contours réglée par l'admin (backlog-admin-27).
      facteurContour={resolveOutlineWidthFactor(adminConfig.choropleth_style)}
      // Couleur des contours du thème du tenant, les deux tons (backlog-admin-28, AC3).
      couleursContour={couleursContourTheme(adminConfig.theme)}
      // La base sert la grille de mailles des fiches (backlog-carte-fiche-sans-grille-maille, D4).
      grilleMailles={grilleMailles}
      initialNom={nomFrancaisEspece(identite.cdRef, identite.nomVern) || identite.nomValide}
      statInfoOverrides={statInfoOverrides.fiche}
    />
  )
}
