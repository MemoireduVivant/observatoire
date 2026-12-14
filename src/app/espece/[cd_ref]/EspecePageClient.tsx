// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Orchestrateur Client de la route `/espece/[cd_ref]`. Story 8-1.
 *
 * Reçoit les props pré-calculées côté SSR (cdRef numérique validé, fromHref
 * déjà sanitisé via `parseFromHref`) et hydrate le composant racine `<FicheTaxon>`.
 *
 * ⛔ **`initialIdentite` n'est toujours pas sérialisé vers le client, et ce n'est PLUS un
 * report** (story B7, `backlog-perf-depart-anticipe-ronde-1`, AC20). Le commentaire qui
 * vivait ici depuis l'Epic 8 renvoyait à une « Story 8-4 » qui n'a jamais branché ce
 * SSR-hint, et il se trompait deux fois :
 *
 *   1. il annonçait un remède qui n'est pas venu — un lecteur de 2026 était renvoyé vers
 *      une story fermée depuis un an ;
 *   2. « payload léger, cacheable CDN » est **faux sur deux instances sur trois** : mesuré
 *      le 2026-09-20 sur `bas-biodivhdf`, il n'y a **aucun cache partagé devant l'app**
 *      (`next start` nu, pas de `age`, pas de `cache-status`, `netlify-vary` inerte). Le
 *      `s-maxage=86400` n'est lu que sur Netlify.
 *
 * ⇒ **Ce que B7 a fait à la place** : `/api/especes/{cdRef}/identite/` est désormais
 * **ANNONCÉE** par le Server Component (`annoncerRonde1Espece`, appelée dans `page.tsx`
 * avant toute lecture de base), donc le navigateur la demande **sans attendre le
 * JavaScript**. La fenêtre qui motivait le SSR-hint passe de 1 726 ms à 7 ms sous 4×/4g.
 *
 * ⚠️ **Le DÉPLACEMENT côté serveur reste possible et reste chiffré** : il coûterait
 * **130 tests E2E** (`mockEspeceClientAPIs`) et l'extension du bypass E2E aux statuts, la
 * route faisant **2 requêtes SQL** (`taxref` + `v_bdc_status`) là où `page.tsx` n'en a
 * qu'une en main. Item `B7-1` de `deferred-work.md`, avec sa condition de réouverture.
 */

import { FicheTaxon } from '@/components/fiche-taxon/FicheTaxon'
import type { RegionRef } from '@/lib/especeStatuts'
import type { AdminVisuConfig } from '@/lib/visu/toggleableVisu'
import type { LayoutMondePublic } from '@/lib/layoutMonde'
import { useMondeStable } from '@/hooks/useMondeStable'
import type { KpiPlacement } from '@/lib/kpiPlacement'
// TYPE-ONLY (effacé au runtime) — `adminConfig.ts` importe `pool`.
import type { AdminConfig } from '@/lib/adminConfig'
import type { FicheFilterKey } from '@/lib/filterConfig'
import type { FicheFlagFeatures } from '@/lib/charts/ficheFlags'
import type { StatInfoOverride } from '@/lib/statInfoTypes'
import type { ResolvedStatutsConfig } from '@/lib/statutsConfig'
import type { DefinitionPatrimoniale } from '@/lib/patrimoniale'
import type { FondCarteTenant } from '@/lib/basemapConfig'
import type { CouleursContour, FacteurContour } from '@/lib/polygonOutline'

export interface EspecePageClientProps {
  cdRef: number
  fromHref: string | null
  /** Mode carte initial lu depuis `?map=` (Story 8-7 AC9). */
  urlMap?: 'points' | 'mailles'
  /** SSR-hint région de référence du tenant (story prep-postepic10-7). */
  regionRef?: RegionRef
  /** Ce que l'observatoire montre des statuts (story `backlog-statuts-s6`), RÉSOLU serveur. */
  statutsConfig?: ResolvedStatutsConfig
  /** Définition patrimoniale RÉSOLUE de l'instance, relayée à `FicheTaxon` (la branche espèce ne la lit pas). */
  definitionPatrimoniale: DefinitionPatrimoniale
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
  /** SSR-hint flags admin par-surface (story 19-2, AC22) — pilotent le menu d'actions de carte
   *  (Info/Plein écran). Threadés jusqu'aux bindings ; défaut `{}` ⇒ cascade `DEFAULT_FICHE`. */
  features?: FicheFlagFeatures
  /** SSR-hint marque tenant (story 19-4, AC14) — `adminConfig.seo.title`, threadé jusqu'aux
   *  bindings pour la carte d'identité PNG. Fallback `GENERIC_PRODUCT_NAME` côté binding. */
  orgName?: string
  /** SSR-hint nom affichable (nom vernaculaire ∨ scientifique) — sous-titre « Espèce : {nom} »
   *  de l'écran de chargement bloquant dès le 1ᵉʳ rendu (Story 8-4). */
  initialNom?: string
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
}

export default function EspecePageClient({ cdRef, fromHref, urlMap, regionRef, statutsConfig, visuConfig, layoutEspece, kpiPlacement, shareConfig, betaFeatures, ficheFilterAxes, defaultYearStart, showIncompleteYear, features, orgName, initialNom, statInfoOverrides, fondCarte, facteurContour, couleursContour, grilleMailles, definitionPatrimoniale }: EspecePageClientProps) {
  const layoutStable = useMondeStable(layoutEspece)
  return <FicheTaxon rang="espece" id={cdRef} fromHref={fromHref ?? undefined} urlMap={urlMap} regionRef={regionRef} statutsConfig={statutsConfig} visuConfig={visuConfig} layoutEspece={layoutStable} kpiPlacement={kpiPlacement} shareConfig={shareConfig} betaFeatures={betaFeatures} ficheFilterAxes={ficheFilterAxes} defaultYearStart={defaultYearStart} showIncompleteYear={showIncompleteYear} features={features} orgName={orgName} initialNom={initialNom} statInfoOverrides={statInfoOverrides} fondCarte={fondCarte} facteurContour={facteurContour} couleursContour={couleursContour} grilleMailles={grilleMailles} definitionPatrimoniale={definitionPatrimoniale} />
}
