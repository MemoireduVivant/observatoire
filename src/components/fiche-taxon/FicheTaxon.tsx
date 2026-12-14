// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Composant racine d'une fiche taxon — dispatcher par rang.
 *
 * Story 8-1 (architecture §2). Story 9-5 : branche supra ajoutée.
 *
 * `id` accepte `number | string` car les VMs `observatoire_*` renvoient
 * `cd_ref::text` — coerce systématiquement en `String(id)` pour normaliser.
 */

import { useMarquePerf } from '@/hooks/useMarquePerf'
import { MARQUE_ARMES } from '@/lib/perfMarks'
import { FicheEspeceContent } from './FicheEspeceContent'
import { FicheTaxonNotImplemented } from './FicheTaxonNotImplemented'
import { FicheTaxonSupraContent } from './FicheTaxonSupraContent'
import { isTaxonRangSupra } from '@/lib/taxonRang'
import { FondCarteProvider } from '@/contexts/FondCarteContext'
import { EpaisseurContoursProvider } from '@/contexts/EpaisseurContoursContext'
import { CouleursContourProvider } from '@/contexts/CouleursContourContext'
import { GrilleMaillesProvider } from '@/contexts/GrilleMaillesContext'
import { FACTEUR_CONTOUR_DEFAUT, couleursContourTheme, type CouleursContour, type FacteurContour } from '@/lib/polygonOutline'
import { fondCarteTenant, type FondCarteTenant } from '@/lib/basemapConfig'
import { MAPTILER_CONFIG } from '@/config/maptiler'
import type { TaxonIdentiteServer } from '@/lib/especeServerData'
import type { RegionRef } from '@/lib/especeStatuts'
import type { AdminVisuConfig } from '@/lib/visu/toggleableVisu'
import type { LayoutMondePublic } from '@/lib/layoutMonde'
import type { KpiPlacement } from '@/lib/kpiPlacement'
// TYPE-ONLY (effacé au runtime) — `adminConfig.ts` importe `pool`.
import type { AdminConfig } from '@/lib/adminConfig'
import type { FicheFilterKey } from '@/lib/filterConfig'
import type { FicheFlagFeatures } from '@/lib/charts/ficheFlags'
import type { StatInfoOverride } from '@/lib/statInfoTypes'
import type { ResolvedStatutsConfig } from '@/lib/statutsConfig'
import type { DefinitionPatrimoniale } from '@/lib/patrimoniale'

/**
 * Rangs taxonomiques supportés (cible Epic 10).
 * `espece` + 5 rangs supra (Story 9-5) ; `genre` non routable (décision D1).
 */
export type TaxonRang = 'espece' | 'genre' | 'famille' | 'ordre' | 'classe' | 'phylum' | 'regne'

export interface FicheTaxonProps {
  rang: TaxonRang
  id: number | string
  fromHref?: string
  /** Mode carte initial lu depuis `?map=` (Story 8-7 AC9). */
  urlMap?: 'points' | 'mailles'
  /** SSR-hint identité taxon supra injectée par la garde serveur (Story 9-5). */
  initialIdentite?: TaxonIdentiteServer | null
  /** SSR-hint région de référence du tenant (story prep-postepic10-7) — priorité
   * LRR/ZDET régionale courante. `undefined` = neutre. Consommé par la branche
   * espèce (badges client) ; la branche supra agrège ses statuts côté serveur. */
  regionRef?: RegionRef
  /** Story `backlog-statuts-s6` — composition des statuts (masques + liste préférée). */
  statutsConfig?: ResolvedStatutsConfig
  /**
   * Définition patrimoniale RÉSOLUE de l'instance (story `backlog-patrimoniale-definition-instance`),
   * pour la case « Patrimoniales seulement » de la liste d'espèces descendantes (branche supra). ⚠️ Requise : un
   * maillon coupé filtrerait selon une autre définition que celle du territoire, en silence.
   */
  definitionPatrimoniale: DefinitionPatrimoniale
  /** SSR-hint admin `visu_config` (story 12-2) — masquage des visus fiche. */
  visuConfig?: AdminVisuConfig
  /**
   * Le monde `espece` de `layout_config` (story `backlog-sommaire-10`, AC1) : déjà stabilisé par
   * `useMondeStable` dans le PageClient, transmis tel quel aux deux Content. Requis, jamais recomposé.
   */
  layoutEspece: LayoutMondePublic<'espece'>
  /** SSR-hint « OÙ le bandeau de chiffres clés s'affiche » (story
   *  `backlog-kpi-placement-2-rendu-fiche`) — valeur RÉSOLUE de `kpi_placement.fiche`, commune
   *  aux DEUX fiches (espèce + 5 rangs supra : elles bougent ENSEMBLE, décision 7). */
  kpiPlacement?: KpiPlacement
  /** Story 14-5 — composition du partage + flags beta RÉSOLUS, descendus RSC → store fiche. */
  shareConfig?: AdminConfig['share_config']
  betaFeatures?: AdminConfig['beta_features']
  /** SSR-hint admin `filters_config_fiche` résolu (story 12-2b) — axes filtres activés/ordonnés. */
  ficheFilterAxes?: FicheFilterKey[]
  /** SSR-hint « Année de début par défaut » (story 12-3) — injecté à l'init vierge du store. */
  defaultYearStart?: number | null
  /** SSR-hint « Afficher l'année en cours » (story 18-29) — flag admin `show_incomplete_year`,
   *  injecté à l'init du store fiche (→ `excludeIncompleteYear`). Cloné sur le seam `defaultYearStart`. */
  showIncompleteYear?: boolean
  /** SSR-hint flags admin par-surface (story 19-2, AC22) — menu d'actions de carte (Info/Plein
   *  écran), threadés jusqu'aux bindings. Défaut `{}` ⇒ cascade `DEFAULT_FICHE`. */
  features?: FicheFlagFeatures
  /** SSR-hint marque tenant (story 19-4, AC14) — `adminConfig.seo.title`, threadé jusqu'aux
   *  bindings pour la carte d'identité PNG. Fallback `GENERIC_PRODUCT_NAME` côté binding. */
  orgName?: string
  /** SSR-hint nom affichable de l'espèce (branche `espece`) — sous-titre de l'écran de
   *  chargement bloquant dès le 1ᵉʳ rendu. Ignoré pour les rangs supra (qui ont `initialIdentite`). */
  initialNom?: string
  /** SSR-hint flag tenant `fiche_config.optin_interactivite_masque` (story opt-in #3, AC5) —
   *  masque le bouton « Activer les filtres » sur les fiches taxon supra volumineuses. */
  optinMasque?: boolean
  /** SSR-hint overrides DB du cadre info monde 'fiche' (story 19-15/19-17, réparation 19-18) —
   *  threadé jusqu'à `resolveStatInfo(key, 'fiche', …)` dans `FicheCrossFilterBindingBase`. */
  statInfoOverrides?: Record<string, StatInfoOverride>
  /** SSR-hint fond de plan du tenant (backlog-carte-credits-4, AC1) : `fondCarteTenant(adminConfig.basemaps)`,
   *  posé en contexte pour la carte des deux branches. Absent ⇒ défaut du produit. */
  fondCarte?: FondCarteTenant
  /** SSR-hint épaisseur des contours (backlog-admin-27) : `resolveOutlineWidthFactor(adminConfig.choropleth_style)`,
   *  posé en contexte pour la carte des deux branches. Absent ⇒ 1, l'épaisseur d'avant le réglage. */
  facteurContour?: FacteurContour
  /** SSR-hint couleurs des contours du thème (backlog-admin-28) : `couleursContourTheme(adminConfig.theme)`,
   *  posé en contexte pour la carte des deux branches. Absent ⇒ les défauts du thème. */
  couleursContour?: CouleursContour
  /** SSR-hint « la base sert la grille de mailles » (backlog-carte-fiche-sans-grille-maille, D4) :
   *  `grilleMailleServiePresente()`, posé en contexte pour la carte des deux branches. Absent ⇒ `true`. */
  grilleMailles?: boolean
}

const FOND_PRODUIT = fondCarteTenant(null, MAPTILER_CONFIG.apiKey)
const COULEURS_PRODUIT = couleursContourTheme(null)

export function FicheTaxon({ rang, id, fromHref, urlMap, initialIdentite, regionRef, statutsConfig, visuConfig, layoutEspece, kpiPlacement, shareConfig, betaFeatures, ficheFilterAxes, defaultYearStart, showIncompleteYear, features, orgName, initialNom, optinMasque, statInfoOverrides, fondCarte, facteurContour, couleursContour, grilleMailles, definitionPatrimoniale }: FicheTaxonProps) {
  // ⛔ TÉMOIN D'INSTRUMENTATION (story B1, AC15) — posé ICI, à la racine commune des
  // trois branches, inconditionnellement et avant elles. Il ne mesure RIEN : il permet
  // de lire l'absence des trois marqueurs de métrique. Sans lui, « la carte n'est jamais
  // montée » (le harnais ne défile pas, et `MontageAuDefilement` la monte sur
  // `IntersectionObserver`) et « ce build n'instrumente pas » rendent tous deux `null`,
  // et le second invalide la lecture là où le premier EST la lecture.
  // ⚠️ Appelé avant les `return` : règle des hooks. Les trois branches l'arment donc,
  // y compris `FicheTaxonNotImplemented` — ce qui est correct, l'instrumentation EST
  // embarquée dans ce build, même sur un rang non rendu.
  useMarquePerf(MARQUE_ARMES)
  return (
    <FondCarteProvider value={fondCarte ?? FOND_PRODUIT}>
      <EpaisseurContoursProvider value={facteurContour ?? FACTEUR_CONTOUR_DEFAUT}>
        <CouleursContourProvider value={couleursContour ?? COULEURS_PRODUIT}>
        <GrilleMaillesProvider value={grilleMailles ?? true}>
        <FicheTaxonBranche rang={rang} id={id} fromHref={fromHref} urlMap={urlMap} initialIdentite={initialIdentite} regionRef={regionRef} statutsConfig={statutsConfig} visuConfig={visuConfig} layoutEspece={layoutEspece} kpiPlacement={kpiPlacement} shareConfig={shareConfig} betaFeatures={betaFeatures} ficheFilterAxes={ficheFilterAxes} defaultYearStart={defaultYearStart} showIncompleteYear={showIncompleteYear} features={features} orgName={orgName} initialNom={initialNom} optinMasque={optinMasque} statInfoOverrides={statInfoOverrides} definitionPatrimoniale={definitionPatrimoniale} />
        </GrilleMaillesProvider>
        </CouleursContourProvider>
      </EpaisseurContoursProvider>
    </FondCarteProvider>
  )
}

/** Le dispatch par rang, sous le fond de carte du tenant. */
function FicheTaxonBranche({ rang, id, fromHref, urlMap, initialIdentite, regionRef, statutsConfig, visuConfig, layoutEspece, kpiPlacement, shareConfig, betaFeatures, ficheFilterAxes, defaultYearStart, showIncompleteYear, features, orgName, initialNom, optinMasque, statInfoOverrides, definitionPatrimoniale }: Omit<FicheTaxonProps, 'fondCarte' | 'facteurContour' | 'couleursContour' | 'grilleMailles'>) {
  if (rang === 'espece')
    return <FicheEspeceContent cdRef={String(id)} fromHref={fromHref} urlMap={urlMap} regionRef={regionRef} statutsConfig={statutsConfig} visuConfig={visuConfig} layoutEspece={layoutEspece} kpiPlacement={kpiPlacement} shareConfig={shareConfig} betaFeatures={betaFeatures} ficheFilterAxes={ficheFilterAxes} defaultYearStart={defaultYearStart} showIncompleteYear={showIncompleteYear} features={features} orgName={orgName} initialNom={initialNom} statInfoOverrides={statInfoOverrides} />
  if (isTaxonRangSupra(rang))
    return (
      <FicheTaxonSupraContent
        rang={rang}
        cdRef={String(id)}
        fromHref={fromHref}
        initialIdentite={initialIdentite}
        visuConfig={visuConfig}
        layoutEspece={layoutEspece}
        kpiPlacement={kpiPlacement}
        shareConfig={shareConfig}
        betaFeatures={betaFeatures}
        ficheFilterAxes={ficheFilterAxes}
        defaultYearStart={defaultYearStart}
        showIncompleteYear={showIncompleteYear}
        features={features}
        orgName={orgName}
        optinMasque={optinMasque}
        statInfoOverrides={statInfoOverrides}
        definitionPatrimoniale={definitionPatrimoniale}
      />
    )
  return <FicheTaxonNotImplemented rang={rang} />
}
