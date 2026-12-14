// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  ficheAnalyticalKeys,
  ficheComposeStatsOrder,
  ficheEditorialKeys,
  ficheUnifiedSlots,
  ficheLowVolumeReadableKeys,
  ficheRenderableVisus,
  ficheRenderableDefaultOrder,
  ficheOrderVisibleStats,
  passesRangThresholdGate,
  FICHE_NON_GRID_KEYS,
  seedFicheVisibilityAdmin,
  isFicheCubeDependent,
  type FicheGateCube,
} from '../ficheVisibility'
import type { TaxonSaisonGroupePoint } from '@/types/fiche-taxon'
import type { AdminVisuConfig } from '../toggleableVisu'
import type { AdminVisuConfigHistorique } from '@/test/ordreHistorique'
import { visuConfigToFicheItems } from '../adminVisuEditor'
import {
  ficheAnalyticalEntries,
  EDITORIAL_ORDER,
  FICHE_PROMOTED_KEYS,
} from '@/lib/fiches/registry'
import { ordreHistoriqueFiche } from '@/test/ordreHistoriqueFiche'

describe('ficheAnalyticalKeys — chipset admin-aware (union 18-6)', () => {
  it('config vide → UNION analytique = ficheRenderableVisus (18-6 AC2, INV-E)', () => {
    // Le chipset énumère désormais l'union (natives analytiques ∪ promues rendables),
    // strictement identique au catalogue rendu `ficheRenderableVisus` (convergence de source).
    for (const ctx of ['espece', 'taxon'] as const) {
      expect(ficheAnalyticalKeys(ctx, {}, [])).toEqual(ficheRenderableVisus(ctx, {}, []))
      // contient une native analytique ET une promue (fin du « promue rendue sans chip », P2)
      expect(ficheAnalyticalKeys(ctx, {}, [])).toContain('fiche.kpi')
      expect(ficheAnalyticalKeys(ctx, {}, [])).toContain('phenologie')
    }
  })

  it('une visu masquée disparaît du chipset', () => {
    const keys = ficheAnalyticalKeys('espece', { hidden: { 'fiche.pheno': true } }, ordreHistoriqueFiche({ hidden: { 'fiche.pheno': true } }))
    expect(keys).not.toContain('fiche.pheno')
    expect(keys).toContain('fiche.kpi')
  })

  it('ordre admin appliqué (puis reste en ordre registre)', () => {
    const keys = ficheAnalyticalKeys('espece', {}, ordreHistoriqueFiche({ order: { fiche: ['fiche.map', 'fiche.kpi'] } }))
    expect(keys.slice(0, 2)).toEqual(['fiche.map', 'fiche.kpi'])
  })
})

describe('ficheLowVolumeReadableKeys — crochet « lisible à faible volume » (story 18-1)', () => {
  it('espèce : la carte (fiche.map) est rendable sous le seuil (config vide / INV-E)', () => {
    expect(ficheLowVolumeReadableKeys('espece')).toEqual(['fiche.map'])
  })

  it('taxon : la carte est flaggée pour les deux contextes (crochet partagé)', () => {
    expect(ficheLowVolumeReadableKeys('taxon')).toContain('fiche.map')
  })

  it('un masquage admin retire la représentation du fallback (respect tenant)', () => {
    expect(ficheLowVolumeReadableKeys('espece', { hidden: { 'fiche.map': true } })).toEqual([])
  })

  it("n'expose JAMAIS une visu non flaggée (le KPI n'est pas lisible à faible volume)", () => {
    expect(ficheLowVolumeReadableKeys('espece')).not.toContain('fiche.kpi')
    expect(ficheLowVolumeReadableKeys('espece')).not.toContain('fiche.statutsDetail')
  })
})

describe('ficheEditorialKeys — zone éditoriale admin-aware', () => {
  it('config vide → EDITORIAL_ORDER exact (INV-E)', () => {
    expect(ficheEditorialKeys({}, [])).toEqual(EDITORIAL_ORDER)
  })

  it('un bloc éditorial masqué disparaît', () => {
    const keys = ficheEditorialKeys({ hidden: { 'fiche.apropos': true } },ordreHistoriqueFiche({ hidden: { 'fiche.apropos': true } }))
    expect(keys).not.toContain('fiche.apropos')
    expect(keys).toContain('fiche.repartitionMonde')
    expect(keys).toContain('fiche.galeriePhotos')
  })

  it('ne contient jamais fiche.especes ni les visus analytiques', () => {
    const keys = ficheEditorialKeys({}, ordreHistoriqueFiche({ order: { fiche: ['fiche.especes', 'fiche.kpi', 'fiche.apropos'] } }))
    expect(keys).not.toContain('fiche.especes')
    expect(keys).not.toContain('fiche.kpi')
    expect(keys[0]).toBe('fiche.apropos') // ordre admin respecté pour les éditoriaux
  })
})

describe('ficheUnifiedSlots — flux unifié inter-familles (fix 12-6)', () => {
  it('config vide espèce → analytique PUIS éditoriaux (INV-E, iso ancien rendu 2-zones)', () => {
    // Story v3-s1 : la Capsule (fiche.capsule, éditorial, FICHE_NATIVE_ORDER:5) MÈNE le contenu
    // par défaut (avant la grille analytique) — en config vide, ordre de lecture 5 < kpi 10.
    expect(ficheUnifiedSlots('espece', {}, [])).toEqual([
      { kind: 'editorial', key: 'fiche.capsule' },
      { kind: 'analytics' },
      { kind: 'editorial', key: 'fiche.positionTaxo' },
      { kind: 'editorial', key: 'fiche.apropos' },
      { kind: 'editorial', key: 'fiche.repartitionMonde' },
      { kind: 'editorial', key: 'fiche.galeriePhotos' },
    ])
  })

  it('config vide taxon → analytique, éditoriaux, PUIS table espèces en dernier (INV-E)', () => {
    expect(ficheUnifiedSlots('taxon', {}, [])).toEqual([
      { kind: 'editorial', key: 'fiche.capsule' }, // v3-s1 : Capsule en tête (ordre 5)
      { kind: 'analytics' },
      { kind: 'editorial', key: 'fiche.positionTaxo' },
      { kind: 'editorial', key: 'fiche.apropos' },
      { kind: 'editorial', key: 'fiche.repartitionMonde' },
      { kind: 'editorial', key: 'fiche.galeriePhotos' },
      { kind: 'especes' },
    ])
  })

  it('ordre admin éditoriaux EN TÊTE → ils passent AU-DESSUS de la grille (story 18-14, dé-épinglage)', () => {
    // Décision PO 2026-06-20 : l'épinglage 0e66eca est INVERSÉ — les éditoriaux placés avant la
    // 1ʳᵉ stat (ici phenologie) passent au-dessus de la grille de graphes. Filtres + chipset sont
    // épinglés en tête par le COMPOSANT (hors slots) ; la grille `analytics` s'émet à la position
    // de phenologie. L'admin réordonne désormais l'intégralité du contenu, éditoriaux compris.
    const order = {
      fiche: [
        'fiche.positionTaxo', 'fiche.apropos', 'fiche.repartitionMonde', 'fiche.galeriePhotos',
        'phenologie', 'fiche.kpi', 'fiche.map', 'fiche.statutsDetail',
        'fiche.especes',
      ],
    }
    // Story v3-s1 : fiche.capsule ABSENTE de cet `order.fiche` custom → appendée par A.8 (éditorial, en fin).
    expect(ficheUnifiedSlots('espece', {}, ordreHistoriqueFiche({ order }))).toEqual([
      { kind: 'editorial', key: 'fiche.positionTaxo' },
      { kind: 'editorial', key: 'fiche.apropos' },
      { kind: 'editorial', key: 'fiche.repartitionMonde' },
      { kind: 'editorial', key: 'fiche.galeriePhotos' },
      { kind: 'analytics' },
      { kind: 'editorial', key: 'fiche.capsule' },
    ])
    expect(ficheUnifiedSlots('taxon', {}, ordreHistoriqueFiche({ order }))).toEqual([
      { kind: 'editorial', key: 'fiche.positionTaxo' },
      { kind: 'editorial', key: 'fiche.apropos' },
      { kind: 'editorial', key: 'fiche.repartitionMonde' },
      { kind: 'editorial', key: 'fiche.galeriePhotos' },
      { kind: 'analytics' },
      { kind: 'especes' },
      { kind: 'editorial', key: 'fiche.capsule' },
    ])
  })

  it('groupe analytique INSÉCABLE : une clé analytique isolée plus loin ne crée pas un 2ᵉ groupe', () => {
    // Ordre COMPLET où une clé analytique native (fiche.map) est intercalée APRÈS un éditorial :
    // elle doit se replier dans le groupe analytique unique émis à la 1ʳᵉ clé (fiche.kpi).
    // Story 18-6 : `ficheUnifiedSlots` délègue désormais à `ficheGetAdminOrder` (union natives ∪
    // promues). Les promues SONT analytiques → repliées dans le même groupe épinglé ; elles ne
    // produisent aucun slot propre (ni éditorial ni table). Le groupe reste émis à la 1ʳᵉ clé
    // analytique de l'ordre (ici fiche.kpi), les promues appendées par A.8 s'y replient aussi.
    const order = {
      fiche: [
        'fiche.kpi', 'fiche.apropos', 'fiche.map', 'fiche.positionTaxo',
        'fiche.statutsDetail',
        'fiche.repartitionMonde', 'fiche.galeriePhotos', 'fiche.especes',
      ],
    }
    const slots = ficheUnifiedSlots('espece', {}, ordreHistoriqueFiche({ order }))
    expect(slots.filter((s) => s.kind === 'analytics')).toHaveLength(1)
    // émis à la position de la PREMIÈRE clé native analytique (fiche.kpi), avant les éditoriaux suivants
    // Story v3-s1 : fiche.capsule absente de l'ordre custom → appendée par A.8 (éditorial en fin).
    expect(slots).toEqual([
      { kind: 'analytics' },
      { kind: 'editorial', key: 'fiche.apropos' },
      { kind: 'editorial', key: 'fiche.positionTaxo' },
      { kind: 'editorial', key: 'fiche.repartitionMonde' },
      { kind: 'editorial', key: 'fiche.galeriePhotos' },
      { kind: 'editorial', key: 'fiche.capsule' },
    ])
  })

  it('toute la famille analytique masquée (natives ∪ promues) → AUCUN slot analytique (18-6)', () => {
    // Story 18-6 : la SUPPRESSION du cadre exige de masquer TOUTE la famille analytique (l'union),
    // pas seulement les natives — sinon une promue subsistante épingle le cadre (cf. test AC6 ci-dessous).
    const hidden = Object.fromEntries(ficheAnalyticalKeys('espece', {}, []).map((k) => [k, true]))
    const slots = ficheUnifiedSlots('espece', { hidden }, ordreHistoriqueFiche({ hidden }))
    expect(slots.some((s) => s.kind === 'analytics')).toBe(false)
    // Story v3-s1 : capsule (éditorial, non masquée) mène toujours (ordre 5) ; analytiques masquées.
    expect(slots).toEqual([
      { kind: 'editorial', key: 'fiche.capsule' },
      { kind: 'editorial', key: 'fiche.positionTaxo' },
      { kind: 'editorial', key: 'fiche.apropos' },
      { kind: 'editorial', key: 'fiche.repartitionMonde' },
      { kind: 'editorial', key: 'fiche.galeriePhotos' },
    ])
  })

  it('AC6 — tous natifs analytiques masqués mais ≥1 promue visible → cadre TOUJOURS émis en 1ᵉʳ', () => {
    // Régression à empêcher : avant 18-6, le prédicat d'émission ne comptait que les natives →
    // masquer les natives supprimait le cadre alors qu'une promue restait rendue. Désormais le set
    // `analytical` est l'union : une promue visible suffit à épingler le cadre filtres+stats.
    const hidden = Object.fromEntries(ficheAnalyticalEntries('espece').map((e) => [e.key, true]))
    const slots = ficheUnifiedSlots('espece', { hidden }, ordreHistoriqueFiche({ hidden }))
    expect(slots.some((s) => s.kind === 'analytics')).toBe(true)
    // Story v3-s1 : la Capsule (éditorial, non masquée par ce hidden analytique) MÈNE désormais (ordre 5) ;
    // le cadre analytique reste émis (≥1 promue visible), juste APRÈS elle (index 1).
    expect(slots[0]).toEqual({ kind: 'editorial', key: 'fiche.capsule' })
    expect(slots[1]).toEqual({ kind: 'analytics' })
  })

  it('un bloc éditorial masqué disparaît du flux', () => {
    const slots = ficheUnifiedSlots('espece', { hidden: { 'fiche.apropos': true } }, ordreHistoriqueFiche({ hidden: { 'fiche.apropos': true } }))
    expect(slots).not.toContainEqual({ kind: 'editorial', key: 'fiche.apropos' })
    expect(slots).toContainEqual({ kind: 'editorial', key: 'fiche.repartitionMonde' })
    expect(slots).toContainEqual({ kind: 'editorial', key: 'fiche.galeriePhotos' })
  })

  it('masquage POLICY par-stat du duo : une seule des 2 clés demi-écran reste (16-10 AC5)', () => {
    // L'admin masque galeriePhotos → seul repartitionMonde subsiste dans les slots résolus.
    const slots = ficheUnifiedSlots('espece', { hidden: { 'fiche.galeriePhotos': true } }, ordreHistoriqueFiche({ hidden: { 'fiche.galeriePhotos': true } }))
    expect(slots).toContainEqual({ kind: 'editorial', key: 'fiche.repartitionMonde' })
    expect(slots).not.toContainEqual({ kind: 'editorial', key: 'fiche.galeriePhotos' })
  })

  it('espèce : fiche.especes JAMAIS émis même si présent dans l\'ordre admin (taxon-only)', () => {
    const slots = ficheUnifiedSlots('espece', {}, ordreHistoriqueFiche({ order: { fiche: ['fiche.especes', 'fiche.kpi'] } }))
    expect(slots.some((s) => s.kind === 'especes')).toBe(false)
  })

  it('taxon : fiche.statutsDetail (espèce-only) ignoré, aucun slot fantôme', () => {
    const order = {
      fiche: [
        'fiche.statutsDetail', 'fiche.kpi', 'fiche.apropos', 'phenologie', 'fiche.map',
        'fiche.positionTaxo', 'fiche.repartitionMonde', 'fiche.galeriePhotos', 'fiche.especes',
      ],
    }
    const slots = ficheUnifiedSlots('taxon', {}, ordreHistoriqueFiche({ order }))
    // statutsDetail en tête n'émet RIEN (espèce-only) ; le groupe analytique démarre à fiche.kpi.
    // Story v3-s1 : fiche.capsule absente de l'ordre custom → appendée par A.8 (éditorial en fin).
    expect(slots).toEqual([
      { kind: 'analytics' },
      { kind: 'editorial', key: 'fiche.apropos' },
      { kind: 'editorial', key: 'fiche.positionTaxo' },
      { kind: 'editorial', key: 'fiche.repartitionMonde' },
      { kind: 'editorial', key: 'fiche.galeriePhotos' },
      { kind: 'especes' },
      { kind: 'editorial', key: 'fiche.capsule' },
    ])
  })

  // ── DRIFT-TOLERANCE (hardening) : config admin PÉRIMÉE référençant des clés de visu
  //    supprimées par un refactor (16-10/16-11). Reproduit la config réelle observée en base
  //    (order.fiche avec fiche.pheno/topTerritoires/enQuelquesMots morts + fiche.especes en tête).
  //    Le contrat : clés mortes PURGÉES (jamais de slot fantôme), clés du registre absentes de la
  //    config APPENDÉES, aucun crash. Verrouille la robustesse de getAdminOrder ↔ ficheUnifiedSlots.
  it('config admin périmée (clés supprimées) → purge silencieuse + nouvelles clés appendées', () => {
    const STALE = {
      fiche: [
        'fiche.especes',          // valide (taxon-only) → en tête
        'fiche.pheno',            // SUPPRIMÉE (16-11) → doit être purgée
        'fiche.kpi',              // valide → déclenche le groupe analytique
        'fiche.topTerritoires',   // SUPPRIMÉE (16-11) → purgée
        'fiche.apropos',          // valide
        'fiche.enQuelquesMots',   // SUPPRIMÉE (16-10) → purgée
        'fiche.map',              // valide (analytique, replié)
        'fiche.positionTaxo',     // valide
        'fiche.statutLr',         // SUPPRIMÉE (2026-08-06) → purgée
        'fiche.statutsDetail',    // espèce-only → ignorée en contexte taxon
      ],
    }
    const slots = ficheUnifiedSlots('taxon', {}, ordreHistoriqueFiche({ order: STALE }))

    // Aucune clé morte ne fuit en slot éditorial.
    const editorialKeys = slots.filter((s) => s.kind === 'editorial').map((s: any) => s.key)
    expect(editorialKeys).not.toContain('fiche.pheno')
    expect(editorialKeys).not.toContain('fiche.topTerritoires')
    expect(editorialKeys).not.toContain('fiche.enQuelquesMots')

    // Story 18-14 (dé-épinglage) : un seul groupe analytique (insécable), émis à la 1ʳᵉ clé
    // analytique (`fiche.kpi`). `fiche.especes`, listée AVANT kpi, passe désormais au-dessus de
    // la grille (l'ordre admin gouverne l'intégralité du contenu) ; nouvelles clés appendées.
    expect(slots.filter((s) => s.kind === 'analytics')).toHaveLength(1)
    expect(slots).toEqual([
      { kind: 'especes' },
      { kind: 'analytics' },
      { kind: 'editorial', key: 'fiche.apropos' },
      { kind: 'editorial', key: 'fiche.positionTaxo' },
      // repartitionMonde + galeriePhotos + capsule (v3-s1) ABSENTES de la config périmée → appendées par
      // getAdminOrder dans l'ordre de lecture A.8 : capsule (5) avant repartitionMonde/galeriePhotos (999).
      { kind: 'editorial', key: 'fiche.capsule' },
      { kind: 'editorial', key: 'fiche.repartitionMonde' },
      { kind: 'editorial', key: 'fiche.galeriePhotos' },
    ])
  })
})

describe('ficheRenderableDefaultOrder — défaut visible PAR CONTEXTE (story 18-22)', () => {
  it('INV-E — config vide ⇒ curation par contexte INCHANGÉE', () => {
    const espece = ficheRenderableDefaultOrder('espece', {}, [])
    expect(espece).toContain('fiche.kpi')
    expect(espece).toContain('phenologie')
    expect(espece).toContain('calendarObs')
    // radialBarPheno/observationsAnnuelles : espèce-capables mais HORS curation espèce
    expect(espece).not.toContain('radialBarPheno')
    expect(espece).not.toContain('observationsAnnuelles')
  })

  it('AC7 espèce — admin pose radialBarPheno/observationsAnnuelles défaut-visible espèce ⇒ apparaissent', () => {
    const cfg: AdminVisuConfig = {
      visible_by_default: { radialBarPheno: 'both', observationsAnnuelles: 'both' },
    }
    const espece = ficheRenderableDefaultOrder('espece', cfg, ordreHistoriqueFiche(cfg))
    expect(espece).toContain('radialBarPheno')
    expect(espece).toContain('observationsAnnuelles')
  })

  it('AC7 taxon — admin pose calendarObs défaut-visible taxon ⇒ apparaît (curation taxon=false)', () => {
    // Baseline : calendarObs HORS FICHE_DEFAULT_VISIBLE.taxon
    expect(ficheRenderableDefaultOrder('taxon', {}, [])).not.toContain('calendarObs')
    const cfg: AdminVisuConfig = { visible_by_default: { calendarObs: 'taxon' } }
    expect(ficheRenderableDefaultOrder('taxon', cfg, ordreHistoriqueFiche(cfg))).toContain('calendarObs')
  })

  it('AC7 réciproque — défaut "espece" sort une promue du seed espèce sans la rétablir ailleurs', () => {
    // phenologie est curé visible sur les DEUX contextes ; override "espece" la retire du défaut taxon.
    const cfg: AdminVisuConfig = { visible_by_default: { phenologie: 'espece' } }
    expect(ficheRenderableDefaultOrder('espece', cfg, ordreHistoriqueFiche(cfg))).toContain('phenologie')
    expect(ficheRenderableDefaultOrder('taxon', cfg, ordreHistoriqueFiche(cfg))).not.toContain('phenologie')
  })

  it('rétro-compat — legacy boolean true ⇒ visible sur les deux contextes', () => {
    const cfg: AdminVisuConfig = { visible_by_default: { radialBarPheno: true } }
    expect(ficheRenderableDefaultOrder('espece', cfg, ordreHistoriqueFiche(cfg))).toContain('radialBarPheno')
    expect(ficheRenderableDefaultOrder('taxon', cfg, ordreHistoriqueFiche(cfg))).toContain('radialBarPheno')
  })
})

describe('seedFicheVisibilityAdmin — seed du store', () => {
  // Story 16-11 : bascule effectuée — seed promu (phenologie+calendarObs pour espèce,
  // phenologie+listesRouges+waffleStatuts+heatmapGroupe pour taxon).
  it('config vide espèce → seed promu (kpi, phenologie, calendarObs, carte, détail des statuts)', () => {
    const seed = seedFicheVisibilityAdmin('espece', {}, [])
    expect(seed.statsOrder).toEqual([
      // `fiche.statutsDetail` garde l'ordre 51 : le 50 est vacant depuis le retrait du badge
      // consolidé (2026-08-06), seul l'ordre RELATIF compte — story `backlog-statuts-s3`.
      'fiche.kpi', 'phenologie', 'calendarObs', 'fiche.map', 'fiche.statutsDetail',
    ])
    expect(seed.statsOrder).not.toContain('fiche.pheno')
    expect(seed.statsOrder).not.toContain('fiche.topTerritoires')
  })

  it('config vide taxon → seed de montage 6 clés non-cube (cube-dependent différé C.4)', () => {
    // Le cluster cube (listesRouges, statutsReglementaires, waffleStatuts, sankeyGroupesStatuts,
    // bumpStatutsLR, heatmapGroupe, sunburstTaxo, treemapTaxo) est dans FICHE_DEFAULT_VISIBLE.taxon
    // MAIS cube-dependent (seedFicheVisibilityAdmin les filtre, anti-saut C.4) → seed réduit. Ils
    // réintègrent statsOrder quand ficheComposeStatsOrder est appelé après arrivée du cube.
    // Story 18-3 (wahoo) : les 4 temporelles seedées sont TOUTES non-cube → rejoignent le montage
    // dans l'ordre A.8 : radialBarPheno (24), observationsAnnuelles (30), richesseAnnuelle (34),
    // entre phenologie (20) et fiche.map (41). Les 4 nouvelles cube (treemap/statutsReglementaires/
    // sankey/bump) restent différées.
    // Story 18-26 : fiche.especes (défaut-on taxon, non cube-dependent, readingOrder 999 → fin)
    // rejoint le seed de montage. Rendue HORS grille (slot séparé) mais PRÉSENTE dans statsOrder.
    const seed = seedFicheVisibilityAdmin('taxon', {}, [])
    expect(seed.statsOrder).toEqual([
      'fiche.kpi', 'phenologie', 'radialBarPheno', 'observationsAnnuelles', 'richesseAnnuelle', 'fiche.map',
      'fiche.especes',
    ])
    expect(seed.statsOrder.every((k) => !isFicheCubeDependent(k))).toBe(true)
  })

  it('une visu defaultVisible masquée n\'est PAS seedée visible', () => {
    const seed = seedFicheVisibilityAdmin('espece', { hidden: { 'fiche.kpi': true } }, ordreHistoriqueFiche({ hidden: { 'fiche.kpi': true } }))
    expect(seed.statsOrder).not.toContain('fiche.kpi')
    expect(seed.visibleStats['fiche.kpi']).toBeUndefined()
    expect(seed.statsOrder).toContain('phenologie')
  })

  it('18-6 AC1 chemin render — une PROMUE masquée est absente du seed (statsOrder)', () => {
    // Chemin : ficheRenderableDefaultOrder → ficheRenderableVisus → fichePromotedRenderableKeys
    // → isVisibleByAdmin. Ce test verrouille la moitié render d'AC1 (la moitié chipset est
    // couverte par FicheStatsToggle.test.tsx l.44-48 : "promue masquée admin disparaît du chipset").
    const seed = seedFicheVisibilityAdmin('espece', { hidden: { phenologie: true } }, ordreHistoriqueFiche({ hidden: { phenologie: true } }))
    expect(seed.statsOrder).not.toContain('phenologie')
    expect(seed.visibleStats['phenologie']).toBeUndefined()
    expect(seed.statsOrder).toContain('fiche.kpi') // native non masquée toujours seedée
    expect(seed.statsOrder).toContain('calendarObs') // autre promue toujours seedée
  })

  it('ordre admin devient l\'ordre par défaut du seed (clés listées en tête)', () => {
    const seed = seedFicheVisibilityAdmin('espece', {}, ordreHistoriqueFiche({ order: { fiche: ['fiche.map', 'fiche.kpi'] } }))
    expect(seed.statsOrder.indexOf('fiche.map')).toBeLessThan(seed.statsOrder.indexOf('fiche.kpi'))
  })
})

describe('INVARIANT 18-6 (AC8) — rendu ⟹ énumérable admin ET chipset', () => {
  // Source unique des clés énumérables admin = la projection de l'éditeur (`visuConfigToFicheItems`).
  const adminKeys = new Set(visuConfigToFicheItems({}).map((i) => i.key))

  for (const ctx of ['espece', 'taxon'] as const) {
    // `ficheRenderableVisus` = catalogue analytique RENDU (natives analytiques ∪ promues rendables).
    const rendered = ficheRenderableVisus(ctx, {}, [])
    const chipset = new Set(ficheAnalyticalKeys(ctx, {}, []))

    it(`[${ctx}] toute clé rendue (incl. FICHE_PLACEMENT) est au chipset ET dans l'éditeur admin`, () => {
      for (const key of rendered) {
        expect(chipset.has(key), `${key} rendu mais absent du chipset`).toBe(true)
        expect(adminKeys.has(key), `${key} rendu mais absent de l'éditeur admin`).toBe(true)
      }
    })
  }

  it('les 26 promues FICHE_PLACEMENT sont TOUTES énumérables dans l\'éditeur admin (P1 résolu)', () => {
    expect(FICHE_PROMOTED_KEYS).toHaveLength(26) // 18-45 : +bumpFamilles (13→14) ; 18-46 : +areaBumpFamilles (14→15) ; 18-47 : +groupes (15→16) ; 18-49 : +scatterRichesse (16→17) ; 18-50 : +swarmplotEspeces (17→18) ; 18-51 : +radarComparaison (18→19) ; 18-52 : +chordStatuts (19→20) ; 18-53 : +evolutionGroupes (20→21) ; 18-54 : +funnelFraicheur (21→22, placement omis par 16-8, corrigé) ; 18-55 : +pieGroupes (22→23) ; 18-56 : +topEspeces (23→24) ; 18-57 : +effortRichesse (24→25) ; 18-58 : +decouvertesAnnuelles (25→26)
    for (const k of FICHE_PROMOTED_KEYS) {
      expect(adminKeys.has(k), `promue ${k} absente de l'éditeur admin`).toBe(true)
    }
  })

  it('garde multi-tenant (AC4) : config order.fiche aux 9 natives seules → les promues taxon restent rendues+chipset (appendées A.8)', () => {
    // Tenant seedé AVANT l'élargissement : order.fiche ne liste que les 9 natives. La base UNION
    // appende les promues manquantes par A.8 — jamais d'omission silencieuse.
    const nativesOnly = {
      order: {
        fiche: [
          'fiche.kpi', 'fiche.map', 'fiche.statutsDetail', 'fiche.accumulationObs',
          'fiche.positionTaxo', 'fiche.apropos', 'fiche.repartitionMonde',
          'fiche.galeriePhotos', 'fiche.especes',
        ],
      },
    }
    const chipsetTaxon = ficheAnalyticalKeys('taxon', {}, ordreHistoriqueFiche(nativesOnly))
    const promotedTaxon = ficheRenderableVisus('taxon', {}, []).filter((k) => FICHE_PROMOTED_KEYS.includes(k))
    for (const k of promotedTaxon) {
      expect(chipsetTaxon, `promue ${k} omise par la garde multi-tenant`).toContain(k)
    }
  })
})

describe('ficheComposeStatsOrder — gate cardinalité heatmapGroupe (story 18-7)', () => {
  const saisonPoint = (over: Partial<TaxonSaisonGroupePoint>): TaxonSaisonGroupePoint => ({
    mois_obs: 6, group2_inpn: 'Oiseaux', nb_obs: 1, ...over,
  })

  const cube = (saison: TaxonSaisonGroupePoint[]): FicheGateCube => ({
    statutsEspeces: [],
    structureEspeces: [],
    structureSaison: saison,
    rang: 'classe',
  })

  it('saison mono-groupe ⇒ heatmapGroupe absent du statsOrder', () => {
    const monoGroupe = [
      saisonPoint({ mois_obs: 3, group2_inpn: 'Oiseaux' }),
      saisonPoint({ mois_obs: 9, group2_inpn: 'Oiseaux' }),
    ]
    const order = ficheComposeStatsOrder('taxon', {}, [], cube(monoGroupe))
    expect(order).not.toContain('heatmapGroupe')
  })

  it('saison ≥2 groupes ⇒ heatmapGroupe présent (aucune régression)', () => {
    const multiGroupe = [
      saisonPoint({ group2_inpn: 'Oiseaux' }),
      saisonPoint({ group2_inpn: 'Mammifères' }),
    ]
    const order = ficheComposeStatsOrder('taxon', {}, [], cube(multiGroupe))
    expect(order).toContain('heatmapGroupe')
  })

  it('contexte espèce ⇒ base renvoyée telle quelle (AC6, pas de heatmapGroupe taxon-only)', () => {
    const order = ficheComposeStatsOrder('espece', {}, [], cube([saisonPoint({})]))
    expect(order).not.toContain('heatmapGroupe')
  })
})

describe('ficheComposeStatsOrder — gate cardinalité group2 pieGroupes (story 18-55, AC9)', () => {
  const saisonPoint = (over: Partial<TaxonSaisonGroupePoint>): TaxonSaisonGroupePoint => ({
    mois_obs: 6, group2_inpn: 'Oiseaux', nb_obs: 1, ...over,
  })
  // pieGroupes est defaultVisible:false → activé admin pour entrer dans la base composée. rang:'phylum'
  // pour PASSER le gate de rang `minRang:'phylum'` et ISOLER le gate de cardinalité group2 (jumeau groupes).
  const enablePie: AdminVisuConfig = { visible_by_default: { pieGroupes: 'taxon' } }
  const cube = (saison: TaxonSaisonGroupePoint[]): FicheGateCube => ({
    statutsEspeces: [],
    structureEspeces: [],
    structureSaison: saison,
    rang: 'phylum',
  })

  it('phylum mono-group2 ⇒ pieGroupes ABSENT du statsOrder (passe minRang mais dégénère, pas de demi-case)', () => {
    const mono = [saisonPoint({ mois_obs: 3 }), saisonPoint({ mois_obs: 9 })]
    expect(ficheComposeStatsOrder('taxon', enablePie, ordreHistoriqueFiche(enablePie), cube(mono))).not.toContain('pieGroupes')
  })

  it('phylum ≥2 group2 ⇒ pieGroupes présent (aucune régression)', () => {
    const multi = [saisonPoint({ group2_inpn: 'Oiseaux' }), saisonPoint({ group2_inpn: 'Mammifères' })]
    expect(ficheComposeStatsOrder('taxon', enablePie, ordreHistoriqueFiche(enablePie), cube(multi))).toContain('pieGroupes')
  })

  it('contexte espèce ⇒ pieGroupes jamais composé (taxon-only, availableContexts:[taxon])', () => {
    const multi = [saisonPoint({ group2_inpn: 'Oiseaux' }), saisonPoint({ group2_inpn: 'Mammifères' })]
    expect(ficheComposeStatsOrder('espece', enablePie, ordreHistoriqueFiche(enablePie), cube(multi))).not.toContain('pieGroupes')
  })
})

describe('pieGroupes — gate de rang minRang:phylum (story 18-55, AC7)', () => {
  it('défaut phylum, sens "haut" ⇒ visible règne+phylum, masqué classe/ordre/famille', () => {
    for (const r of ['regne', 'phylum'] as const) {
      expect(passesRangThresholdGate('pieGroupes', r)).toBe(true)
    }
    for (const r of ['classe', 'ordre', 'famille'] as const) {
      expect(passesRangThresholdGate('pieGroupes', r)).toBe(false)
    }
  })

  it('contexte espèce (rang null) ⇒ true (seuil ignoré ; espèce exclue en amont par availableContexts:[taxon])', () => {
    expect(passesRangThresholdGate('pieGroupes', null)).toBe(true)
  })

  it('override admin visu_config.min_rang.pieGroupes=classe ⇒ visible à la classe (AC7)', () => {
    const cfg: AdminVisuConfig = { min_rang: { pieGroupes: 'classe' } }
    expect(passesRangThresholdGate('pieGroupes', 'classe', cfg)).toBe(true) // borne INCLUSE
    expect(passesRangThresholdGate('pieGroupes', 'ordre', cfg)).toBe(false)
  })
})

describe('scatterRichesse — gate de rang minRang:ordre (story 18-49, AC7)', () => {
  it('défaut ordre, sens "haut" ⇒ visible règne…ordre, masqué famille', () => {
    for (const r of ['regne', 'phylum', 'classe', 'ordre'] as const) {
      expect(passesRangThresholdGate('scatterRichesse', r)).toBe(true)
    }
    expect(passesRangThresholdGate('scatterRichesse', 'famille')).toBe(false)
  })

  it('contexte espèce (rang null) ⇒ true (seuil ignoré hors fiche supra ; exclu en amont par availableContexts)', () => {
    expect(passesRangThresholdGate('scatterRichesse', null)).toBe(true)
  })

  it('override admin visu_config.min_rang.scatterRichesse=classe ⇒ masqué à l’ordre (AC7)', () => {
    const cfg: AdminVisuConfig = { min_rang: { scatterRichesse: 'classe' } }
    expect(passesRangThresholdGate('scatterRichesse', 'classe', cfg)).toBe(true) // borne INCLUSE
    expect(passesRangThresholdGate('scatterRichesse', 'ordre', cfg)).toBe(false)
  })
})

describe('ficheComposeStatsOrder — gate cardinalité famille scatterRichesse (story 18-49, AC9)', () => {
  // scatterRichesse est defaultVisible:false → activé admin pour entrer dans la base composée.
  const enableScatter: AdminVisuConfig = { visible_by_default: { scatterRichesse: 'taxon' } }
  const espece = (famille: string, cd_ref: string) => ({
    cd_ref, nom_valide: `e${cd_ref}`, nom_vern: null, group2_inpn: 'Oiseaux',
    famille, ordre: 'O0', classe: 'C0', phylum: 'P0', regne: 'Animalia',
    annees: [{ an_obs: 2020, nb_obs: 10 }],
  })
  const cube = (familles: string[]): FicheGateCube => ({
    statutsEspeces: [],
    structureEspeces: familles.map((f, i) => espece(f, String(1000 + i))) as unknown as FicheGateCube['structureEspeces'],
    structureSaison: [],
    rang: 'ordre',
  })

  it('ordre mono-famille (< 2 familles) ⇒ scatterRichesse ABSENT du statsOrder (pas de demi-case)', () => {
    const order = ficheComposeStatsOrder('taxon', enableScatter, ordreHistoriqueFiche(enableScatter), cube(['F0', 'F0', 'F0']))
    expect(order).not.toContain('scatterRichesse')
  })

  it('ordre ≥ 2 familles ⇒ scatterRichesse présent', () => {
    const order = ficheComposeStatsOrder('taxon', enableScatter, ordreHistoriqueFiche(enableScatter), cube(['F0', 'F1']))
    expect(order).toContain('scatterRichesse')
  })
})

describe('radarComparaison — gate de rang minRang:ordre (story 18-51, AC8)', () => {
  it('défaut ordre, sens "haut" ⇒ visible règne…ordre, masqué famille', () => {
    for (const r of ['regne', 'phylum', 'classe', 'ordre'] as const) {
      expect(passesRangThresholdGate('radarComparaison', r)).toBe(true)
    }
    expect(passesRangThresholdGate('radarComparaison', 'famille')).toBe(false)
  })

  it('contexte espèce (rang null) ⇒ true (seuil ignoré ; espèce exclue en amont par availableContexts:[taxon])', () => {
    expect(passesRangThresholdGate('radarComparaison', null)).toBe(true)
  })

  it('override admin visu_config.min_rang.radarComparaison=classe ⇒ masqué à l’ordre (AC8)', () => {
    const cfg: AdminVisuConfig = { min_rang: { radarComparaison: 'classe' } }
    expect(passesRangThresholdGate('radarComparaison', 'classe', cfg)).toBe(true) // borne INCLUSE
    expect(passesRangThresholdGate('radarComparaison', 'ordre', cfg)).toBe(false)
  })
})

describe('ficheComposeStatsOrder — PAS de gate cardinalité pour radarComparaison (story 18-51, AC9, Δ#3)', () => {
  // radarComparaison est defaultVisible:false → activé admin pour entrer dans la base composée.
  const enableRadar: AdminVisuConfig = { visible_by_default: { radarComparaison: 'taxon' } }
  const espece = (famille: string, cd_ref: string) => ({
    cd_ref, nom_valide: `e${cd_ref}`, nom_vern: null, group2_inpn: 'Oiseaux',
    famille, ordre: 'O0', classe: 'C0', phylum: 'P0', regne: 'Animalia',
    annees: [{ an_obs: 2020, nb_obs: 10 }],
  })
  const cube = (familles: string[]): FicheGateCube => ({
    statutsEspeces: [],
    structureEspeces: familles.map((f, i) => espece(f, String(1000 + i))) as unknown as FicheGateCube['structureEspeces'],
    structureSaison: [],
    rang: 'ordre',
  })

  it('ordre MONO-FAMILLE ⇒ radarComparaison PRÉSENT (le radar tolère 1 série — pas de gate cardinalité)', () => {
    const order = ficheComposeStatsOrder('taxon', enableRadar, ordreHistoriqueFiche(enableRadar), cube(['F0', 'F0', 'F0']))
    expect(order).toContain('radarComparaison')
  })

  it('ordre ≥ 2 familles ⇒ radarComparaison présent (idem)', () => {
    const order = ficheComposeStatsOrder('taxon', enableRadar, ordreHistoriqueFiche(enableRadar), cube(['F0', 'F1']))
    expect(order).toContain('radarComparaison')
  })
})

describe('ordre admin STRICT, sans repli (story 18-14 ; repli retiré du store par la story backlog-sommaire-11b)', () => {
  // Le vrai `visuConfig.order.fiche` dumpé depuis admin_config (« Modifié le 20/06 », 22 clés) —
  // ordre custom NON trivial (statuts/structure réordonnés vs lecture A.8).
  const CUSTOM: AdminVisuConfigHistorique = {
    order: {
      fiche: [
        'fiche.positionTaxo', 'fiche.apropos', 'fiche.galeriePhotos', 'fiche.kpi',
        'fiche.accumulationObs', 'fiche.statutsDetail', 'fiche.repartitionMonde', 'fiche.map',
        'fiche.especes', 'phenologie', 'radialBarPheno', 'observationsAnnuelles',
        'richesseAnnuelle', 'calendarObs', 'heatmapGroupe', 'sunburstTaxo', 'treemapTaxo',
        'listesRouges', 'statutsReglementaires', 'waffleStatuts', 'sankeyGroupesStatuts',
        'bumpStatutsLR',
      ],
    },
  }

  // Avant la story 11b, seules les paires de `full` gardaient l'ordre admin (le packing remontait
  // des `half`). Le store ne replie plus : TOUTES les clés, `half` compris, gardent l'ordre admin.
  for (const cfg of [CUSTOM, {} as AdminVisuConfigHistorique]) {
    const label = cfg.order ? 'config CUSTOM' : 'config VIDE (défaut A.8)'
    for (const context of ['espece', 'taxon'] as const) {
      it(`AC2/AC3 — ${context}, ${label} : toutes les clés en ordre admin strict, half compris`, () => {
        const all = ficheRenderableVisus(context, cfg, ordreHistoriqueFiche(cfg))
        const melange = [...all].reverse()
        expect(ficheOrderVisibleStats(context, cfg, ordreHistoriqueFiche(cfg), melange)).toEqual(all)
      })
    }
  }

  it('AC1 — le seed dérive du résolveur canonique (ordre admin)', () => {
    const seedOrder = seedFicheVisibilityAdmin('espece', CUSTOM, ordreHistoriqueFiche(CUSTOM)).statsOrder
    expect(seedOrder).toEqual(ficheOrderVisibleStats('espece', CUSTOM, ordreHistoriqueFiche(CUSTOM), seedOrder))
  })

  it('AC1 — le compose taxon dérive du résolveur canonique', () => {
    const cube: FicheGateCube = {
      statutsEspeces: Array.from({ length: 50 }, (_, i) => ({
        cd_ref: i, nom: `e${i}`, group2_inpn: 'Oiseaux',
        listeRouge: i % 2 === 0 ? 'EN' : null, statutReglementaire: null, znieff: false,
      })) as unknown as FicheGateCube['statutsEspeces'],
      structureEspeces: [] as unknown as FicheGateCube['structureEspeces'],
      structureSaison: [] as unknown as FicheGateCube['structureSaison'],
      rang: 'classe',
    }
    const composed = ficheComposeStatsOrder('taxon', CUSTOM, ordreHistoriqueFiche(CUSTOM), cube)
    expect(ficheOrderVisibleStats('taxon', CUSTOM, ordreHistoriqueFiche(CUSTOM), composed)).toEqual(composed)
  })

  it('AC2 — plus d’exception half-fill dans le store : [half, full, half] garde l’ordre admin', () => {
    // Story 11b : la demi-page orpheline n'est plus comblée ici ; c'est l'affichage qui apparie.
    expect(ficheOrderVisibleStats('taxon', CUSTOM, ordreHistoriqueFiche(CUSTOM), ['listesRouges', 'treemapTaxo', 'sunburstTaxo'])).toEqual([
      'sunburstTaxo', 'treemapTaxo', 'listesRouges',
    ])
  })

  it('AC2 — sur le vrai catalogue taxon, le treemap (full) reste entre sunburst (half) et listesRouges (half)', () => {
    const ordered = ficheOrderVisibleStats('taxon', CUSTOM, ordreHistoriqueFiche(CUSTOM), ficheRenderableVisus('taxon', CUSTOM, ordreHistoriqueFiche(CUSTOM)))
    expect(ordered.filter((k) => ['sunburstTaxo', 'treemapTaxo', 'listesRouges'].includes(k))).toEqual([
      'sunburstTaxo', 'treemapTaxo', 'listesRouges',
    ])
  })

  // ⚠️ L'ex-AC5 « la mention statuts synthétique reste dans la zone statuts après re-tri » est
  // SUPPRIMÉ avec la mention elle-même (story `backlog-statuts-c3`) : `ficheOrderVisibleStats`
  // n'a plus de cas particulier pour elle. Ce qui subsiste de la propriété — une clé hors
  // catalogue est ordonnée sans erreur, en queue — est couvert ci-dessous.
  it('AC5 — une clé hors catalogue est ordonnée sans erreur, appendée après le catalogue', () => {
    const ordered = ficheOrderVisibleStats('taxon', CUSTOM, ordreHistoriqueFiche(CUSTOM), ['fiche.kpi', '__horsCatalogue', 'phenologie'])
    // ⚠️ Les deux clés de référence doivent être PRÉSENTES avant d'être comparées : une
    // régression qui les ferait DISPARAÎTRE rendrait `indexOf` à `-1`, et les deux assertions
    // suivantes passeraient trivialement (tout index ≥ 0 est > -1). Relevé en revue adverse —
    // un test d'ordre qui survit à la perte de ce qu'il ordonne ne prouve plus rien.
    expect(ordered).toEqual(expect.arrayContaining(['fiche.kpi', 'phenologie', '__horsCatalogue']))
    expect(ordered.indexOf('__horsCatalogue')).toBeGreaterThan(ordered.indexOf('fiche.kpi'))
    expect(ordered.indexOf('__horsCatalogue')).toBeGreaterThan(ordered.indexOf('phenologie'))
    // …et « appendée » veut dire EN QUEUE, pas « quelque part après ces deux-là ».
    expect(ordered[ordered.length - 1]).toBe('__horsCatalogue')
  })
})

describe('fiche.especes pilotable dans le chipset + HORS grille (story 18-26)', () => {
  it('AC1 — fiche.especes ∈ catalogue analytique/rendable/défaut taxon ; ABSENT sur espèce', () => {
    // userToggleable → entre dans les 3 catalogues taxon (chipset, rendable, défaut-on).
    expect(ficheAnalyticalKeys('taxon', {}, [])).toContain('fiche.especes')
    expect(ficheRenderableVisus('taxon', {}, [])).toContain('fiche.especes')
    expect(ficheRenderableDefaultOrder('taxon', {}, [])).toContain('fiche.especes')
    // taxon-only : jamais sur la fiche espèce (aucun chip, aucun défaut).
    expect(ficheAnalyticalKeys('espece', {}, [])).not.toContain('fiche.especes')
    expect(ficheRenderableVisus('espece', {}, [])).not.toContain('fiche.especes')
    expect(ficheRenderableDefaultOrder('espece', {}, [])).not.toContain('fiche.especes')
  })

  it('AC1 — seedFicheVisibilityAdmin(taxon) inclut fiche.especes dans statsOrder (défaut-on)', () => {
    expect(seedFicheVisibilityAdmin('taxon', {}, []).statsOrder).toContain('fiche.especes')
  })

  it('AC3 — FICHE_NON_GRID_KEYS contient fiche.especes (exclusion structurelle de la grille)', () => {
    expect(FICHE_NON_GRID_KEYS.has('fiche.especes')).toBe(true)
  })

  it('AC3/AC4 — ficheUnifiedSlots émet UN slot especes, jamais une case grille fantôme pour la table', () => {
    // Bien que userToggleable, fiche.especes ne tombe PAS dans le slot `analytics` : elle a son
    // propre slot pleine largeur (`especes`), émis EXACTEMENT une fois. Aucun double rendu.
    const slots = ficheUnifiedSlots('taxon', {}, [])
    expect(slots.filter((s) => s.kind === 'especes')).toHaveLength(1)
    // Régression INV-E préservée : capsule (v3-s1) → analytique → éditoriaux → table en dernier.
    expect(slots).toEqual([
      { kind: 'editorial', key: 'fiche.capsule' },
      { kind: 'analytics' },
      { kind: 'editorial', key: 'fiche.positionTaxo' },
      { kind: 'editorial', key: 'fiche.apropos' },
      { kind: 'editorial', key: 'fiche.repartitionMonde' },
      { kind: 'editorial', key: 'fiche.galeriePhotos' },
      { kind: 'especes' },
    ])
  })

  it('AC5 — défaut OFF admin (per-contexte taxon) : fiche.especes sort du défaut mais reste énumérable (chip)', () => {
    const cfg: AdminVisuConfig = { visible_by_default: { 'fiche.especes': 'none' } }
    // Défaut OFF → hors du seed/défaut, mais TOUJOURS un chip (activable par le visiteur).
    expect(ficheRenderableDefaultOrder('taxon', cfg, ordreHistoriqueFiche(cfg))).not.toContain('fiche.especes')
    expect(ficheAnalyticalKeys('taxon', cfg, ordreHistoriqueFiche(cfg))).toContain('fiche.especes')
    // Le slot reste émis (position admin) — le RENDU sera gaté par le store côté composant.
    expect(ficheUnifiedSlots('taxon', cfg, ordreHistoriqueFiche(cfg)).some((s) => s.kind === 'especes')).toBe(true)
  })

  it('AC5 — hidden admin masque TOTALEMENT : ni chip, ni slot especes', () => {
    const cfg: AdminVisuConfig = { hidden: { 'fiche.especes': true } }
    expect(ficheAnalyticalKeys('taxon', cfg, ordreHistoriqueFiche(cfg))).not.toContain('fiche.especes')
    expect(ficheUnifiedSlots('taxon', cfg, ordreHistoriqueFiche(cfg)).some((s) => s.kind === 'especes')).toBe(false)
  })
})

// ─── Seuil de rang par visu (story backlog-fiche-admin-seuil-rang-visu, T4/T6) ───

describe('passesRangThresholdGate — prédicat unique (AC2/AC3/AC4/AC5)', () => {
  it('AC5 — contexte ESPÈCE (rangCourant=null) ⇒ toujours visible (seuil ignoré)', () => {
    expect(passesRangThresholdGate('phenologie', null, { min_rang: { phenologie: 'ordre' } })).toBe(true)
  })

  it('AC2 — aucun seuil (ni override ni défaut registry) ⇒ visible à tous les rangs', () => {
    for (const r of ['regne', 'phylum', 'classe', 'ordre', 'famille'] as const) {
      expect(passesRangThresholdGate('phenologie', r)).toBe(true)
    }
  })

  it('AC3 — seuil=ordre, sens "haut" (défaut) ⇒ visible règne…ordre, masqué famille', () => {
    const cfg: AdminVisuConfig = { min_rang: { phenologie: 'ordre' } }
    expect(passesRangThresholdGate('phenologie', 'regne', cfg)).toBe(true)
    expect(passesRangThresholdGate('phenologie', 'classe', cfg)).toBe(true)
    expect(passesRangThresholdGate('phenologie', 'ordre', cfg)).toBe(true) // borne INCLUSE
    expect(passesRangThresholdGate('phenologie', 'famille', cfg)).toBe(false)
  })

  it('AC4 — sens "bas" inverse : masqué au-dessus du seuil, visible dès le seuil et en dessous', () => {
    const cfg: AdminVisuConfig = {
      min_rang: { phenologie: 'ordre' },
      min_rang_sens: { phenologie: 'bas' },
    }
    expect(passesRangThresholdGate('phenologie', 'classe', cfg)).toBe(false)
    expect(passesRangThresholdGate('phenologie', 'ordre', cfg)).toBe(true) // borne INCLUSE
    expect(passesRangThresholdGate('phenologie', 'famille', cfg)).toBe(true)
  })

  it('FAIL-OPEN : seuil invalide (JSONB hors-app) ⇒ visible', () => {
    const cfg = { min_rang: { phenologie: 'genre' } } as unknown as AdminVisuConfig
    expect(passesRangThresholdGate('phenologie', 'famille', cfg)).toBe(true)
  })
})

describe('Gate seuil de rang composé dans les résolveurs (AC9 — point unique)', () => {
  const cfg: AdminVisuConfig = { min_rang: { phenologie: 'ordre' } }

  it('ficheRenderableVisus(taxon, classe) GARDE phenologie ; (taxon, famille) la RETIRE', () => {
    expect(ficheRenderableVisus('taxon', cfg, ordreHistoriqueFiche(cfg), 'classe')).toContain('phenologie')
    expect(ficheRenderableVisus('taxon', cfg, ordreHistoriqueFiche(cfg), 'famille')).not.toContain('phenologie')
  })

  it('chipset (ficheAnalyticalKeys) suit le gate : absente à famille, présente à classe', () => {
    expect(ficheAnalyticalKeys('taxon', cfg, ordreHistoriqueFiche(cfg), 'classe')).toContain('phenologie')
    expect(ficheAnalyticalKeys('taxon', cfg, ordreHistoriqueFiche(cfg), 'famille')).not.toContain('phenologie')
  })

  it('rang omis (défaut null) ⇒ aucun filtrage (rétro-compat dure des call-sites)', () => {
    expect(ficheRenderableVisus('taxon', cfg, ordreHistoriqueFiche(cfg))).toContain('phenologie')
  })

  it('SUBSTITUT E2E — un éditorial seuillé disparaît du flux unifié à famille, présent à classe', () => {
    // Injection `visu_config` impossible en E2E bypass-sans-DB (lecture admin in-process) ; on
    // exerce le résolveur EXACT que `FicheTaxonSupraExplorable` mappe (`ficheUnifiedSlots`).
    const edCfg: AdminVisuConfig = { min_rang: { 'fiche.apropos': 'ordre' } }
    const slotsClasse = ficheUnifiedSlots('taxon', edCfg, ordreHistoriqueFiche(edCfg), 'classe')
    const slotsFamille = ficheUnifiedSlots('taxon', edCfg, ordreHistoriqueFiche(edCfg), 'famille')
    expect(slotsClasse.some((s) => s.kind === 'editorial' && s.key === 'fiche.apropos')).toBe(true)
    expect(slotsFamille.some((s) => s.kind === 'editorial' && s.key === 'fiche.apropos')).toBe(false)
  })

  it('seed du store gate aussi à famille (montage cohérent avec le rendu)', () => {
    const seedFamille = seedFicheVisibilityAdmin('taxon', cfg, ordreHistoriqueFiche(cfg), 'famille')
    expect(seedFamille.statsOrder).not.toContain('phenologie')
    const seedClasse = seedFicheVisibilityAdmin('taxon', cfg, ordreHistoriqueFiche(cfg), 'classe')
    expect(seedClasse.statsOrder).toContain('phenologie')
  })
})

describe('AC8 — passesHierarchyGate conservé, INDÉPENDANT de min_rang', () => {
  // Cube avec une vraie profondeur (≥3 enfants directs, ≥2 niveaux) qui passerait le gate
  // hiérarchique à un rang haut — mais à `famille` le rang dégénère par construction.
  const structureEspeces = Array.from({ length: 6 }, (_, i) => ({
    cd_ref: String(1000 + i),
    nom_valide: `Espece ${i}`,
    nom_vern: null,
    group2_inpn: 'Oiseaux',
    famille: `F${i}`,
    ordre: `O${i % 3}`,
    classe: 'C0',
    phylum: 'P0',
    regne: 'Animalia',
    annees: [{ an_obs: 2020, nb_obs: 10 }],
  })) as unknown as FicheGateCube['structureEspeces']
  const baseCube: FicheGateCube = {
    statutsEspeces: [],
    structureEspeces,
    structureSaison: [],
    rang: 'famille',
  }

  it('sunburstTaxo masqué à famille SANS min_rang (gate hiérarchique seul)', () => {
    expect(ficheComposeStatsOrder('taxon', {}, [], baseCube)).not.toContain('sunburstTaxo')
  })

  it('sunburstTaxo masqué à famille AVEC min_rang posé (gate hiérarchique inchangé)', () => {
    const cfg: AdminVisuConfig = { min_rang: { sunburstTaxo: 'regne' } }
    expect(ficheComposeStatsOrder('taxon', cfg, ordreHistoriqueFiche(cfg), baseCube)).not.toContain('sunburstTaxo')
  })
})
