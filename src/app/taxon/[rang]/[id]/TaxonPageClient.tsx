// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Orchestrateur Client de la route `/taxon/[rang]/[id]`. Story 9-5.
 *
 * Miroir exact de `EspecePageClient.tsx` (Epic 8). Reçoit les props
 * pré-calculées côté SSR et hydrate le dispatcher `<FicheTaxon>`.
 */

import type { DefinitionPatrimoniale } from '@/lib/patrimoniale'
import { FicheTaxon } from '@/components/fiche-taxon/FicheTaxon'
import type { TaxonIdentiteServer } from '@/lib/especeServerData'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import type { AdminVisuConfig } from '@/lib/visu/toggleableVisu'
import type { LayoutMondePublic } from '@/lib/layoutMonde'
import { useMondeStable } from '@/hooks/useMondeStable'
import type { KpiPlacement } from '@/lib/kpiPlacement'
// TYPE-ONLY (effacé au runtime) — `adminConfig.ts` importe `pool`.
import type { AdminConfig } from '@/lib/adminConfig'
import type { FicheFilterKey } from '@/lib/filterConfig'
import type { FicheFlagFeatures } from '@/lib/charts/ficheFlags'
import type { StatInfoOverride } from '@/lib/statInfoTypes'
import type { FondCarteTenant } from '@/lib/basemapConfig'
import type { CouleursContour, FacteurContour } from '@/lib/polygonOutline'

export interface TaxonPageClientProps {
  rang: TaxonRangSupra
  cdRef: number
  fromHref: string | null
  initialIdentite: TaxonIdentiteServer
  /** SSR-hint admin `visu_config` (story 12-2) — masquage des visus fiche. */
  visuConfig?: AdminVisuConfig
  /**
   * Le monde `espece` de `layout_config`, RÉSOLU par la page serveur (story `backlog-sommaire-10`,
   * AC1). Requis, jamais de défaut : stabilisé ici par `useMondeStable` (un rechargement RSC, à
   * chaque bascule de carte, rend des props neuves de même valeur), puis transmis tel quel.
   * Gardien : `layoutCablage.test.ts`.
   */
  layoutEspece: LayoutMondePublic<'espece'>
  /** SSR-hint « OÙ le bandeau de chiffres clés s'affiche » (story
   *  `backlog-kpi-placement-2-rendu-fiche`) — valeur RÉSOLUE de `kpi_placement.fiche`.
   *  ⚠️ Maillon d'un câblage MUET : coupé, la page reste normale et le réglage inerte. */
  kpiPlacement?: KpiPlacement
  /** Story 14-5 — composition du partage + flags beta RÉSOLUS, descendus RSC → store fiche. */
  shareConfig?: AdminConfig['share_config']
  betaFeatures?: AdminConfig['beta_features']
  /** SSR-hint admin `filters_config_fiche` résolu (story 12-2b) — axes filtres activés/ordonnés. */
  ficheFilterAxes?: FicheFilterKey[]
  /** SSR-hint « Année de début par défaut » (story 12-3) — injecté à l'init vierge du store. */
  defaultYearStart?: number | null
  /** SSR-hint « Afficher l'année en cours » (story 18-29) — flag admin `show_incomplete_year`. */
  showIncompleteYear?: boolean
  /** SSR-hint flags admin par-surface (story 19-2, AC22) — menu d'actions de carte (Info/Plein écran). */
  features?: FicheFlagFeatures
  /** SSR-hint marque tenant (story 19-4, AC14) — `adminConfig.seo.title` pour la carte PNG. */
  orgName?: string
  /** SSR-hint flag tenant `fiche_config.optin_interactivite_masque` (story opt-in #3, AC5). */
  optinMasque?: boolean
  /** SSR-hint overrides DB du cadre info monde 'fiche' (story 19-15/19-17, réparation 19-18) —
   *  threadé jusqu'à `resolveStatInfo(key, 'fiche', …)` dans `FicheCrossFilterBindingBase`. */
  statInfoOverrides?: Record<string, StatInfoOverride>
  /** SSR-hint fond de plan du tenant (backlog-carte-credits-4, AC1) : `fondCarteTenant(adminConfig.basemaps)`. */
  fondCarte?: FondCarteTenant
  /** Épaisseur des contours (backlog-admin-27) : `resolveOutlineWidthFactor(adminConfig.choropleth_style)`. */
  facteurContour?: FacteurContour
  /** Couleurs des contours du thème (backlog-admin-28) : `couleursContourTheme(adminConfig.theme)`. */
  couleursContour?: CouleursContour
  /** SSR-hint « la base sert la grille de mailles » (backlog-carte-fiche-sans-grille-maille) : `grilleMailleServiePresente()`. */
  grilleMailles?: boolean
  /**
   * Définition patrimoniale RÉSOLUE de l'instance (story `backlog-patrimoniale-definition-instance`),
   * pour la case « Patrimoniales seulement » de la liste d'espèces descendantes. ⚠️ Requise : un
   * maillon coupé filtrerait selon une autre définition que celle du territoire, en silence.
   */
  definitionPatrimoniale: DefinitionPatrimoniale
}

export default function TaxonPageClient({ rang, cdRef, fromHref, initialIdentite, visuConfig, layoutEspece, kpiPlacement, shareConfig, betaFeatures, ficheFilterAxes, defaultYearStart, showIncompleteYear, features, orgName, optinMasque, statInfoOverrides, fondCarte, facteurContour, couleursContour, grilleMailles, definitionPatrimoniale }: TaxonPageClientProps) {
  const layoutStable = useMondeStable(layoutEspece)
  return (
    <FicheTaxon
      rang={rang}
      id={cdRef}
      fromHref={fromHref ?? undefined}
      initialIdentite={initialIdentite}
      visuConfig={visuConfig}
      layoutEspece={layoutStable}
      kpiPlacement={kpiPlacement}
      ficheFilterAxes={ficheFilterAxes}
      defaultYearStart={defaultYearStart}
      showIncompleteYear={showIncompleteYear}
      features={features}
      orgName={orgName}
      optinMasque={optinMasque}
      statInfoOverrides={statInfoOverrides}
      fondCarte={fondCarte}
      facteurContour={facteurContour}
      couleursContour={couleursContour}
      grilleMailles={grilleMailles}
      definitionPatrimoniale={definitionPatrimoniale}
    />
  )
}
