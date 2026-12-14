// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route Next.js — fiche taxon supra. Server Component léger.
 *
 * Story 9-5. Miroir exact de `app/espece/[cd_ref]/page.tsx` (Epic 8).
 *
 * Responsabilités côté serveur :
 *   1. Valider `rang` ∈ whitelist supra (isTaxonRangSupra) → notFound.
 *   2. Valider `id` → entier strictement positif borné (parseCdRef) → notFound.
 *   3. Vérifier l'existence + cohérence rang↔cd_ref via getTaxonIdentite → notFound.
 *   4. Sanitizer `?from=` via parseFromHref.
 *   5. generateMetadata SEO-friendly.
 *   6. Forwarder les props au wrapper Client (TaxonPageClientLoader).
 */
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { headers } from 'next/headers'
import TaxonPageClientLoader from './TaxonPageClientLoader'
import { getTaxonIdentite } from '@/lib/especeServerData'
import { isTaxonRangSupra, RANG_LIBELLE } from '@/lib/taxonRang'
import { parseFromHref } from '@/lib/parseFromHref'
import { parseCdRef } from '@/lib/validateCdRef'
import { annoncerRonde1Taxon } from '@/lib/fiches/annoncerRonde1'
// Story BAS-1 (AC2) — porte UNIQUE des surfaces publiques (`getAdminConfigCached` un
// pour un). Sans preview : chemin et cache d'aujourd'hui, à l'identique.
import { getAdminConfigForRequest, getMondesPrevisualises } from '@/lib/adminConfigEffective'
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
import { resolveStatutsConfig } from '@/lib/statutsConfig'
import { nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'

interface PageProps {
  params: Promise<{ rang: string; id: string }>
  searchParams: Promise<{ from?: string }>
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { rang, id } = await params
  if (!isTaxonRangSupra(rang)) return { title: 'Taxon introuvable — Observatoire' }
  const cdRefNum = parseCdRef(id)
  if (cdRefNum === null) return { title: 'Taxon introuvable — Observatoire' }
  const reqHeaders = await headers()
  const [identite, adminConfig] = await Promise.all([
    getTaxonIdentite(rang, cdRefNum, reqHeaders),
    getAdminConfigForRequest(),
  ])
  if (!identite) return { title: 'Taxon introuvable — Observatoire' }
  const libelleRang = RANG_LIBELLE[rang] ?? rang
  const siteTitle = resolveEspeceTitle(adminConfig.seo) || GENERIC_PRODUCT_NAME
  // Série `backlog-noms-fr` (D-N1) : le `<title>` dit ce que dit le H1 (« Oiseaux »), comme celui
  // de la fiche espèce ; la description porte les deux noms, le latin seul sans nom français.
  const nom = nomAffichableTaxon({ rang, latin: identite.lbNom })
  const noms = nom.secondaire === null ? nom.principal : `${nom.principal}, ${nom.secondaire}`
  return {
    title: `${nom.principal} — ${libelleRang} — ${siteTitle}`,
    description: `Fiche ${libelleRang.toLowerCase()} : ${noms} (cd_ref ${identite.cdRef})`,
  }
}

export default async function TaxonPage({ params, searchParams }: PageProps) {
  // Story 12-1 (AC3) — garde du monde Espèces (les rangs supra en font partie).
  // Story backlog-admin-04a (AC5) — le mode prévisualisé passe EN ARGUMENT (jamais lu dans appMode.ts).
  const { appMode: apercuMode } = await getMondesPrevisualises()
  await assertMondeActif('espece', apercuMode)
  const { rang, id } = await params
  const { from } = await searchParams
  if (!isTaxonRangSupra(rang)) return notFound()
  const cdRef = parseCdRef(id)
  if (cdRef === null) return notFound()
  // Story B7 (D6b, AC05) — ANNONCE de la ronde 1, au plus tôt : le navigateur lance les
  // 3 requêtes de données sans attendre d'avoir téléchargé 2,4 Mo de JavaScript (fenêtre
  // mesurée à 1 707 ms sous 4×/4g). ⛔ Sa POSITION est le remède : après la garde de
  // périmètre et la validation de `rang`/`id`, mais AVANT les quatre lectures qui suivent —
  // identité, configuration admin, beta, surcharges. Reculée d'un cran,
  // elle part une fois la course lancée et ampute son propre gain ; avancée d'un cran,
  // elle fait télécharger 544 Ko à un tenant dont le monde Espèces est coupé.
  // ⚠️ Un maillon coupé ici laisse la page parfaitement NORMALE et la fenêtre OUVERTE :
  // le gardien est statique (`annonceRonde1Cablage.test.ts`), pas un test de rendu.
  await annoncerRonde1Taxon(rang, cdRef)
  const reqHeaders = await headers()
  const identite = await getTaxonIdentite(rang, cdRef, reqHeaders)
  if (!identite) return notFound()
  const safeFrom = parseFromHref(from)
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
  // SSR-hint filtres fiche activés/ordonnés par l'admin (story 12-2b) — cf. page espèce.
  const ficheFilterAxes = resolveFicheFilterAxes(adminConfig.filters_config_fiche)
  // SSR-hint « Année de début par défaut » (story 12-3) — cf. page espèce : configuration
  // effective (preview compris), clé absente ou illisible ⇒ `null`.
  const defaultYearStart = normaliserAnneeDebut(adminConfig.features.default_year_start)
  // SSR-hint « Afficher l'année en cours » (story 18-29) — flag admin GLOBAL `show_incomplete_year`,
  // cf. page espèce. Cloné sur le seam `defaultYearStart`.
  const showIncompleteYear = adminConfig.features.show_incomplete_year
  // SSR-hint flag tenant « masquer l'opt-in interactivité » (story opt-in #3, AC5) — absent ⇒
  // bouton visible (deep-merge `fiche_config` sur le défaut `false`).
  const optinMasque = adminConfig.fiche_config?.optin_interactivite_masque ?? false
  // SSR-hint overrides DB du cadre info monde 'fiche' (story 19-15/19-17, réparation 19-18) —
  // cf. page espèce.
  const statInfoOverrides = await getStatInfoOverrides()
  // SSR-hint « OÙ le bandeau de chiffres clés s'affiche » — cf. page espèce. La clé `kpi_placement`
  // n'a qu'UN champ `fiche` pour les DEUX fiches (espèce + 5 rangs supra) : elles bougent ENSEMBLE.
  const kpiPlacement = resolveKpiPlacement('fiche', adminConfig.kpi_placement)
  // Story `backlog-sommaire-10` (AC1) : le monde `espece` de `layout_config` — cf. page espèce. Il
  // sert les DEUX fiches (espèce et rangs supra, D-S6), comme `order.fiche` avant lui.
  const { blocs, presentation, origine } = resolveLayoutConfig('espece', adminConfig.layout_config, {
    stats_config: adminConfig.stats_config,
    visu_config: adminConfig.visu_config,
  })
  const layoutEspece = { blocs, presentation, origine }
  const grilleMailles = await grilleMaillesLue
  // Story `backlog-patrimoniale-definition-instance` (AC4) : la définition patrimoniale de
  // l'instance, RÉSOLUE ici (preview du bac à sable compris), pour la liste d'espèces descendantes.
  const definitionPatrimoniale = resolveStatutsConfig(adminConfig.statuts_config).patrimoniale
  return (
    <TaxonPageClientLoader
      rang={rang}
      cdRef={cdRef}
      fromHref={safeFrom}
      initialIdentite={identite}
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
      optinMasque={optinMasque}
      statInfoOverrides={statInfoOverrides.fiche}
      definitionPatrimoniale={definitionPatrimoniale}
    />
  )
}
