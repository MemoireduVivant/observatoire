// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — PRÉDICAT UNIQUE d'épinglage du bandeau KPI + ses DEUX points d'exclusion
 * (story `backlog-kpi-placement-2-rendu-fiche`, AC1/AC4/AC5/AC7/AC12).
 *
 * ⚠️ Ce fichier garde la moitié PURE de la story. La moitié de RENDU (une seule occurrence
 * du bandeau, ordre du DOM) vit dans `src/components/fiche-taxon/__tests__/kpiEpingleRendu.test.tsx`.
 */
import { describe, it, expect } from 'vitest'
import {
  ficheKpiEpingle,
  ficheUnifiedSlots,
  ficheAnalyticalKeys,
  seedFicheVisibilityAdmin,
  ficheComposeStatsOrder,
  FICHE_NON_GRID_KEYS,
  FICHE_KPI_KEY,
} from '../ficheVisibility'
import { ordreHistoriqueFiche } from '@/test/ordreHistoriqueFiche'

describe('ficheKpiEpingle — prédicat UNIQUE (AC1)', () => {
  it('`entete` + KPI non masqué ⇒ vrai', () => {
    expect(ficheKpiEpingle('entete', {})).toBe(true)
    expect(ficheKpiEpingle('entete', { hidden: { 'fiche.map': true } })).toBe(true)
  })

  it('`flux` ⇒ faux, quelle que soit la config admin (statu quo du parc)', () => {
    expect(ficheKpiEpingle('flux', {})).toBe(false)
    expect(ficheKpiEpingle('flux', { hidden: {} })).toBe(false)
  })

  it('KPI MASQUÉ par l’admin ⇒ faux MÊME en `entete` (AC8 — décision 5)', () => {
    expect(ficheKpiEpingle('entete', { hidden: { 'fiche.kpi': true } })).toBe(false)
  })

  it('`visuConfig` absent ⇒ le placement seul décide (INV-E)', () => {
    expect(ficheKpiEpingle('entete')).toBe(true)
    expect(ficheKpiEpingle('flux')).toBe(false)
  })

  /**
   * ⛔ **Le SECOND gate admin — celui que la première version du prédicat ignorait** (relevé en
   * revue adverse le 2026-09-02, avant livraison).
   *
   * `ficheRenderableVisus` compose DEUX gates : `isVisibleByAdmin` ET `passesRangThresholdGate`.
   * Le prédicat ne portait que le premier, si bien qu'un `visu_config.min_rang['fiche.kpi']`
   * était honoré en mode `'flux'` (le bandeau disparaissait hors fenêtre de rang) et IGNORÉ en
   * mode `'entete'` (il restait peint). Un réglage admin dont l'effet dépend d'un AUTRE réglage
   * admin, sans un mot — et divergent entre les deux jumeaux, puisque l'espèce (`rang === null`)
   * n'a pas de fenêtre de rang. Les deux cas ci-dessous sont la seule chose qui l'empêche de
   * revenir.
   */
  it('HORS fenêtre de rang ⇒ faux MÊME en `entete` (gate `min_rang`, parité avec le mode `flux`)', () => {
    const conf = { min_rang: { [FICHE_KPI_KEY]: 'ordre' }, min_rang_sens: { [FICHE_KPI_KEY]: 'bas' } }
    // `sens: 'bas'` + seuil `ordre` ⇒ fenêtre des rangs INFÉRIEURS ou égaux à `ordre` : `regne`
    // (plus haut) en sort, `famille` (plus bas) y reste. Même sémantique que le chipset en `flux`.
    expect(ficheAnalyticalKeys('taxon', conf as never, ordreHistoriqueFiche(conf as never), 'regne', false)).not.toContain(FICHE_KPI_KEY)
    expect(ficheKpiEpingle('entete', conf as never, 'regne')).toBe(false)
    // Témoin : DANS la fenêtre, le bandeau s'épingle normalement — sinon le test ci-dessus serait
    // vrai pour une mauvaise raison (un gate qui refuse tout).
    expect(ficheAnalyticalKeys('taxon', conf as never, ordreHistoriqueFiche(conf as never), 'famille', false)).toContain(FICHE_KPI_KEY)
    expect(ficheKpiEpingle('entete', conf as never, 'famille')).toBe(true)
  })

  it('fiche ESPÈCE (`rang` null) ⇒ le gate de rang est un no-op, jamais un masquage par surprise', () => {
    const conf = { min_rang: { [FICHE_KPI_KEY]: 'ordre' }, min_rang_sens: { [FICHE_KPI_KEY]: 'bas' } }
    expect(ficheKpiEpingle('entete', conf as never, null)).toBe(true)
  })
})

/**
 * ⛔ **Le cul-de-sac ouvert PAR la story : un cadre « Statistiques » à titre et à vide.**
 *
 * Avant `backlog-kpi-placement-2`, l'ensemble des clés du chipset ne pouvait PAS être vide :
 * `fiche.kpi` est `defaultVisible` + `adminControllable`, donc quoi que l'admin masque, il restait
 * toujours au moins une chip. La SORTIE du KPI du chipset en mode `'entete'` (AC7) rend l'ensemble
 * vide ATTEIGNABLE — un tenant qui épingle le bandeau et masque toutes les autres analytiques
 * obtenait une card `modern-card` avec son titre, son chevron `aria-expanded` et rien dedans.
 *
 * C'est exactement ce que la doctrine `isCouchesPanelVisible` interdit (« zéro bloc rendable ⇒
 * aucun encart, jamais une card à titre et à vide ; un `aria-expanded` qui déplie du vide est le
 * pire cas d'a11y de la série »). Le remède vit dans `FicheStatsToggle` (`return null`) ; ce test
 * garde la CONDITION qui le déclenche, qui est ici, dans le noyau pur.
 */
describe('Chipset — l’ensemble vide est atteignable en `entete`, et il ne doit RIEN rendre', () => {
  it('épinglé + toutes les autres analytiques masquées ⇒ ZÉRO clé de chipset', () => {
    const analytiques = ficheAnalyticalKeys('espece', {}, [], null, false)
    const hidden: Record<string, boolean> = {}
    for (const k of analytiques) if (k !== FICHE_KPI_KEY) hidden[k] = true
    // En `flux`, il RESTE le KPI : la card a une chip, elle est légitime.
    expect(ficheAnalyticalKeys('espece', { hidden }, ordreHistoriqueFiche({ hidden }), null, false)).toEqual([FICHE_KPI_KEY])
    // En `entete`, plus rien — c'est le cas que `FicheStatsToggle` doit refuser de peindre.
    expect(ficheAnalyticalKeys('espece', { hidden }, ordreHistoriqueFiche({ hidden }), null, true)).toEqual([])
  })
})

describe('Point d’exclusion n°1 — le flux de slots (AC4/AC12)', () => {
  it('épinglé ⇒ la grille `analytics` est toujours émise UNE fois (les autres analytiques s’y replient)', () => {
    const flux = ficheUnifiedSlots('espece', {}, [], null, false)
    const entete = ficheUnifiedSlots('espece', {}, [], null, true)
    expect(flux.filter((s) => s.kind === 'analytics')).toHaveLength(1)
    expect(entete.filter((s) => s.kind === 'analytics')).toHaveLength(1)
  })

  it('épinglé + KPI seule analytique visible ⇒ AUCUN slot `analytics` (pas de case fantôme)', () => {
    // Toutes les analytiques masquées SAUF le KPI : en `flux` la grille est émise (le KPI y vit),
    // en `entete` elle ne doit plus l’être — sinon la grille rendrait une case vide.
    const analytiques = ficheAnalyticalKeys('espece', {}, [], null, false)
    const hidden: Record<string, boolean> = {}
    for (const k of analytiques) if (k !== FICHE_KPI_KEY) hidden[k] = true
    expect(ficheUnifiedSlots('espece', { hidden }, ordreHistoriqueFiche({ hidden }), null, false).some((s) => s.kind === 'analytics')).toBe(true)
    expect(ficheUnifiedSlots('espece', { hidden }, ordreHistoriqueFiche({ hidden }), null, true).some((s) => s.kind === 'analytics')).toBe(false)
  })

  it('`FICHE_NON_GRID_KEYS` reste `{fiche.especes}` — NON muté (AC12, F3)', () => {
    ficheUnifiedSlots('taxon', {}, [], null, true)
    ficheAnalyticalKeys('taxon', {}, [], null, true)
    expect([...FICHE_NON_GRID_KEYS]).toEqual(['fiche.especes'])
  })

  it('`fiche.especes` garde son slot dédié dans les DEUX modes (AC13)', () => {
    for (const epingle of [false, true]) {
      expect(ficheUnifiedSlots('taxon', {}, [], null, epingle).filter((s) => s.kind === 'especes')).toHaveLength(1)
    }
  })

  it('mode `flux` ⇒ slots STRICTEMENT identiques à l’appel sans le paramètre (AC3)', () => {
    for (const ctx of ['espece', 'taxon'] as const) {
      expect(ficheUnifiedSlots(ctx, {}, [], null, false)).toEqual(ficheUnifiedSlots(ctx, {}, []))
    }
  })
})

describe('Chipset et seed — le KPI épinglé en sort (AC7)', () => {
  it('épinglé ⇒ `fiche.kpi` disparaît des clés du chipset, sur les DEUX contextes', () => {
    for (const ctx of ['espece', 'taxon'] as const) {
      expect(ficheAnalyticalKeys(ctx, {}, [], null, false)).toContain(FICHE_KPI_KEY)
      expect(ficheAnalyticalKeys(ctx, {}, [], null, true)).not.toContain(FICHE_KPI_KEY)
    }
  })

  it('épinglé ⇒ le seed du store ne porte plus la clé (ni `statsOrder`, ni `visibleStats`)', () => {
    for (const ctx of ['espece', 'taxon'] as const) {
      const flux = seedFicheVisibilityAdmin(ctx, {}, [], null, false)
      expect(flux.statsOrder).toContain(FICHE_KPI_KEY)
      expect(flux.visibleStats[FICHE_KPI_KEY]).toBe(true)
      const entete = seedFicheVisibilityAdmin(ctx, {}, [], null, true)
      expect(entete.statsOrder).not.toContain(FICHE_KPI_KEY)
      expect(entete.visibleStats[FICHE_KPI_KEY]).toBeUndefined()
    }
  })

  it('épinglé ⇒ la RECOMPOSITION taxon (cubes arrivés) ne réintroduit pas la clé', () => {
    const cube = { statutsEspeces: [], structureEspeces: [], structureSaison: [], rang: 'ordre' as const }
    expect(ficheComposeStatsOrder('taxon', {}, [], cube, false)).toContain(FICHE_KPI_KEY)
    expect(ficheComposeStatsOrder('taxon', {}, [], cube, true)).not.toContain(FICHE_KPI_KEY)
  })

  it('mode `flux` ⇒ seed et compose BYTE-IDENTIQUES à l’appel sans le paramètre (AC3)', () => {
    const cube = { statutsEspeces: [], structureEspeces: [], structureSaison: [], rang: 'ordre' as const }
    expect(seedFicheVisibilityAdmin('taxon', {}, [], null, false)).toEqual(seedFicheVisibilityAdmin('taxon', {}, []))
    expect(ficheComposeStatsOrder('taxon', {}, [], cube, false)).toEqual(ficheComposeStatsOrder('taxon', {}, [], cube))
  })
})
