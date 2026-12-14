// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 16-6 AC4/AC13 — transfos PURES cube fiche → forme Nivo (charts lourds).
 * Couvre la NON-ADDITIVITÉ du bump (assertion explicite), le nest hiérarchie (rollup
 * ascendance → arbre, somme nb_obs), et les cas vides (forme vide digne).
 */
import { describe, it, expect } from 'vitest'
import type { TaxonStatutCubeEspece, TaxonStructureEspece, TaxonSaisonGroupePoint } from '@/types/fiche-taxon'
import {
  cubeStatutsToSankey,
  sankeyGroupesStatutsFromRows,
  cubeStatutsToBumpSeries,
  saisonGroupeToHeatmap,
  journalierToCalendarDays,
  buildTaxoHierarchy,
  capTaxoHierarchy,
  TAXO_AUTRES_LABEL,
  TAXO_NEST_LEVELS,
  type TaxoHierarchyNode,
} from '../heavyChartTransforms'
import { chordGroupesStatutsFromRows } from '../crossFilterDerive'

const statut = (over: Partial<TaxonStatutCubeEspece>): TaxonStatutCubeEspece => ({
  cd_ref: '1', group2_inpn: 'Oiseaux', lrCode: null, protege: false, znieff: false, annees: [], ...over,
})

const structure = (over: Partial<TaxonStructureEspece>): TaxonStructureEspece => ({
  cd_ref: '1', nom_valide: 'Esp', nom_vern: null, group2_inpn: 'Oiseaux',
  famille: 'Turdidae', ordre: 'Passeriformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia',
  annees: [{ an_obs: 2010, nb_obs: 1 }], ...over,
})

describe('cubeStatutsToSankey', () => {
  it('agrège les espèces par couple (groupe → catégorie LR)', () => {
    const especes = [
      statut({ cd_ref: '1', group2_inpn: 'Oiseaux', lrCode: 'VU' }),
      statut({ cd_ref: '2', group2_inpn: 'Oiseaux', lrCode: 'VU' }),
      statut({ cd_ref: '3', group2_inpn: 'Insectes', lrCode: 'LC' }),
    ]
    const { nodes, links } = cubeStatutsToSankey(especes)
    const ovu = links.find(l => l.source === 'Oiseaux' && l.target === 'VU')
    expect(ovu?.value).toBe(2)
    expect(links.find(l => l.source === 'Insectes' && l.target === 'LC')?.value).toBe(1)
    expect(new Set(nodes.map(n => n.id))).toEqual(new Set(['Oiseaux', 'VU', 'Insectes', 'LC']))
  })

  it('code LR absent/non reconnu → bucket « Non évalué »', () => {
    const { links } = cubeStatutsToSankey([statut({ lrCode: null }), statut({ cd_ref: '2', lrCode: 'NE' })])
    expect(links.every(l => l.target === 'Non évalué')).toBe(true)
  })

  it('cube vide → forme vide digne', () => {
    expect(cubeStatutsToSankey([])).toEqual({ nodes: [], links: [] })
  })

  // ── story 18-61 — filtrage réel sur la borne année (AC2/AC3/AC4) ──
  describe('borne année (story 18-61)', () => {
    it('borne vide / nulle → comptage toutes-années identique à l\'existant (non-régression)', () => {
      const especes = [
        statut({ cd_ref: '1', group2_inpn: 'Oiseaux', lrCode: 'VU', annees: [{ an_obs: 1995, nb_obs: 1 }] }),
        statut({ cd_ref: '2', group2_inpn: 'Oiseaux', lrCode: 'VU', annees: [{ an_obs: 2005, nb_obs: 1 }] }),
      ]
      const sans = cubeStatutsToSankey(especes)
      expect(cubeStatutsToSankey(especes, null)).toEqual(sans)
      expect(cubeStatutsToSankey(especes, { min: null, max: null })).toEqual(sans)
      expect(sans.links.find(l => l.source === 'Oiseaux' && l.target === 'VU')?.value).toBe(2)
    })

    it('borne {min:2000} : une espèce observée UNIQUEMENT en 1995 est exclue, une espèce en 2005 incluse', () => {
      const especes = [
        statut({ cd_ref: '1', group2_inpn: 'Oiseaux', lrCode: 'VU', annees: [{ an_obs: 1995, nb_obs: 1 }] }),
        statut({ cd_ref: '2', group2_inpn: 'Oiseaux', lrCode: 'VU', annees: [{ an_obs: 2005, nb_obs: 1 }] }),
      ]
      const { links } = cubeStatutsToSankey(especes, { min: 2000, max: null })
      // seule l'espèce de 2005 compte ⇒ valeur 1 (pas 2)
      expect(links.find(l => l.source === 'Oiseaux' && l.target === 'VU')?.value).toBe(1)
    })

    it('une espèce avec AU MOINS une obs dans la borne est comptée (appartenance, pas re-grain)', () => {
      const especes = [
        statut({ cd_ref: '1', group2_inpn: 'Oiseaux', lrCode: 'VU', annees: [{ an_obs: 1995, nb_obs: 9 }, { an_obs: 2005, nb_obs: 1 }] }),
      ]
      const { links } = cubeStatutsToSankey(especes, { min: 2000, max: null })
      expect(links.find(l => l.source === 'Oiseaux' && l.target === 'VU')?.value).toBe(1)
    })

    it('borne qui exclut TOUTES les espèces → {nodes:[],links:[]} (aucun nœud orphelin, invariant Nivo)', () => {
      const especes = [
        statut({ cd_ref: '1', group2_inpn: 'Oiseaux', lrCode: 'VU', annees: [{ an_obs: 1995, nb_obs: 1 }] }),
        statut({ cd_ref: '2', group2_inpn: 'Insectes', lrCode: 'LC', annees: [{ an_obs: 2005, nb_obs: 1 }] }),
      ]
      const res = cubeStatutsToSankey(especes, { min: 2099, max: 2099 })
      expect(res).toEqual({ nodes: [], links: [] })
      // assertion stricte : aucun nœud sans lien
      expect(res.nodes).toHaveLength(0)
      expect(res.links).toHaveLength(0)
    })

    it('espèce sans aucune année → exclue dès qu\'une borne est posée', () => {
      const especes = [statut({ cd_ref: '1', group2_inpn: 'Oiseaux', lrCode: 'VU', annees: [] })]
      expect(cubeStatutsToSankey(especes, { min: 2000, max: null })).toEqual({ nodes: [], links: [] })
      // sans borne, le comportement historique (comptée verbatim) est préservé
      expect(cubeStatutsToSankey(especes).links).toHaveLength(1)
    })
  })
})

/* ------------------------------------------------------------------ */
/* story S7 (ADR-18Cx-01 D2) — sankeyGroupesStatutsFromRows (grain→{nodes,links}) */
/* ------------------------------------------------------------------ */

describe('sankeyGroupesStatutsFromRows (story S7) — grain-ligne → flux groupe → LR', () => {
  // lrCode keyé cd_ref (statutsParEspece, contrat 17-2). DD/NA présents pour exercer le bucketing.
  const STATUTS: Record<string, { lrCode: string | null }> = {
    '1': { lrCode: 'VU' }, '2': { lrCode: 'LC' }, '3': { lrCode: 'DD' },
    '4': { lrCode: 'NA' }, '5': { lrCode: null }, '6': { lrCode: 'CR' }, '7': { lrCode: 'XX' },
  }

  it('compte les espèces DISTINCTES par couple (cd_ref dédupliqué malgré N lignes)', () => {
    const rows = [
      { cd_ref: '1', group2_inpn: 'Oiseaux', nb_obs: 10 },
      { cd_ref: '1', group2_inpn: 'Oiseaux', nb_obs: 5 }, // même cd_ref → distinct = 1
      { cd_ref: '2', group2_inpn: 'Oiseaux', nb_obs: 3 },
      { cd_ref: '6', group2_inpn: 'Insectes', nb_obs: 20 },
    ]
    const { nodes, links } = sankeyGroupesStatutsFromRows(rows, STATUTS)
    expect(links.find((l) => l.source === 'Oiseaux' && l.target === 'VU')?.value).toBe(1)
    expect(links.find((l) => l.source === 'Oiseaux' && l.target === 'LC')?.value).toBe(1)
    expect(links.find((l) => l.source === 'Insectes' && l.target === 'CR')?.value).toBe(1)
    expect(new Set(nodes.map((n) => n.id))).toEqual(new Set(['Oiseaux', 'VU', 'LC', 'Insectes', 'CR']))
  })

  it('bucketing PROPRE sankey : DD/NA GARDÉS séparés ; null/hors-liste → « Non évalué »', () => {
    const rows = [
      { cd_ref: '3', group2_inpn: 'A', nb_obs: 1 }, // DD
      { cd_ref: '4', group2_inpn: 'A', nb_obs: 1 }, // NA
      { cd_ref: '5', group2_inpn: 'A', nb_obs: 1 }, // null
      { cd_ref: '7', group2_inpn: 'A', nb_obs: 1 }, // XX hors-liste
    ]
    const { links } = sankeyGroupesStatutsFromRows(rows, STATUTS)
    expect(links.find((l) => l.target === 'DD')?.value).toBe(1)
    expect(links.find((l) => l.target === 'NA')?.value).toBe(1)
    // null + hors-liste pliés sur « Non évalué » (2 espèces distinctes)
    expect(links.find((l) => l.target === 'Non évalué')?.value).toBe(2)
  })

  it('group2 nul/vide → bucket « Inconnu » (divergence ASSUMÉE vs chord, parité cubeStatutsToSankey)', () => {
    const rows = [
      { cd_ref: '1', group2_inpn: null, nb_obs: 1 },
      { cd_ref: '2', group2_inpn: '', nb_obs: 1 },
    ]
    const { nodes, links } = sankeyGroupesStatutsFromRows(rows, STATUTS)
    expect(links.every((l) => l.source === 'Inconnu')).toBe(true)
    expect(nodes.some((n) => n.id === 'Inconnu')).toBe(true)
  })

  it('grain vide → forme vide digne (aucun nœud orphelin, invariant Nivo)', () => {
    const res = sankeyGroupesStatutsFromRows([], STATUTS)
    expect(res).toEqual({ nodes: [], links: [] })
    // assertion stricte : tout nœud émis est relié à ≥1 lien
    const { nodes, links } = sankeyGroupesStatutsFromRows([{ cd_ref: '1', group2_inpn: 'Oiseaux', nb_obs: 1 }], STATUTS)
    const linked = new Set(links.flatMap((l) => [l.source, l.target]))
    expect(nodes.every((n) => linked.has(n.id))).toBe(true)
  })

  it('AC8 — parité grain↔cube : sankeyGroupesStatutsFromRows(grain) ≡ cubeStatutsToSankey(cube)', () => {
    // Cube : 1 entrée par cd_ref ; grain équivalent : une ligne par (cd_ref × année), mêmes couples.
    const cube = [
      statut({ cd_ref: '1', group2_inpn: 'Oiseaux', lrCode: 'VU', annees: [{ an_obs: 2019, nb_obs: 10 }, { an_obs: 2020, nb_obs: 5 }] }),
      statut({ cd_ref: '2', group2_inpn: 'Oiseaux', lrCode: 'DD', annees: [{ an_obs: 2020, nb_obs: 3 }] }),
      statut({ cd_ref: '6', group2_inpn: 'Insectes', lrCode: 'CR', annees: [{ an_obs: 2021, nb_obs: 20 }] }),
    ]
    const grain = cube.flatMap((e) => e.annees.map((a) => ({ cd_ref: e.cd_ref, group2_inpn: e.group2_inpn, nb_obs: a.nb_obs })))
    const statuts = Object.fromEntries(cube.map((e) => [e.cd_ref, { lrCode: e.lrCode }]))
    expect(sankeyGroupesStatutsFromRows(grain, statuts)).toEqual(cubeStatutsToSankey(cube))
  })

  it('AC8 — MÊME re-dérivation que le Chord : valeur de lien sankey == Σ cellules chord après projection LR (DD/NA→Non évalué côté chord)', () => {
    // Univers grain-ligne COMMUN + même statutsParEspece. Le sankey GARDE DD/NA séparés, le chord les PLIE
    // dans « Non évalué ». Projection PROUVÉE : pour chaque groupe partagé,
    //   sankey[g][CR..LC] == chord[g][CR..LC]  ET  Σ sankey[g][{DD,NA,Non évalué}] == chord[g]['Non évalué'].
    const ROWS = [
      { cd_ref: '1', group2_inpn: 'Oiseaux', nb_obs: 10 }, // VU
      { cd_ref: '1', group2_inpn: 'Oiseaux', nb_obs: 5 },  // dup cd_ref
      { cd_ref: '2', group2_inpn: 'Oiseaux', nb_obs: 3 },  // LC
      { cd_ref: '3', group2_inpn: 'Oiseaux', nb_obs: 2 },  // DD
      { cd_ref: '4', group2_inpn: 'Oiseaux', nb_obs: 1 },  // NA
      { cd_ref: '5', group2_inpn: 'Oiseaux', nb_obs: 1 },  // null
      { cd_ref: '6', group2_inpn: 'Insectes', nb_obs: 20 }, // CR
    ]
    const sankey = sankeyGroupesStatutsFromRows(ROWS, STATUTS)
    const chord = chordGroupesStatutsFromRows(ROWS, STATUTS)!
    const cidx = (k: string) => chord.keys.indexOf(k)
    const chordCell = (g: string, cat: string) => chord.matrix[cidx(g)][cidx(cat)]
    const sankeyVal = (g: string, cat: string) => sankey.links.find((l) => l.source === g && l.target === cat)?.value ?? 0

    // Groupes partagés (le chord exclut le null-group2 ; ici tous les group2 sont non-null ⇒ ensemble commun).
    const sharedGroups = ['Oiseaux', 'Insectes']
    const NON_EVALUE_SANKEY_CATS = ['DD', 'NA', 'Non évalué'] // pliés sur « Non évalué » côté chord
    for (const g of sharedGroups) {
      for (const cat of ['CR', 'EN', 'VU', 'NT', 'LC']) {
        expect(sankeyVal(g, cat)).toBe(chordCell(g, cat))
      }
      const sankeyNonEvalue = NON_EVALUE_SANKEY_CATS.reduce((s, cat) => s + sankeyVal(g, cat), 0)
      expect(sankeyNonEvalue).toBe(chordCell(g, 'Non évalué'))
    }
    // Contrôle concret : Oiseaux a DD(3)+NA(4)+null(5) = 3 espèces pliées en « Non évalué » côté chord.
    expect(chordCell('Oiseaux', 'Non évalué')).toBe(3)
    expect(sankeyVal('Oiseaux', 'DD')).toBe(1)
    expect(sankeyVal('Oiseaux', 'NA')).toBe(1)
    expect(sankeyVal('Oiseaux', 'Non évalué')).toBe(1)
  })
})

describe('cubeStatutsToBumpSeries — NON-ADDITIVITÉ', () => {
  it('compte des cd_ref DISTINCTS par (année × LR), jamais une somme de cellules', () => {
    const especes = [
      // Espèce VU présente en 2010 ET 2011 → 1 distinct/an (PAS 2 sommés)
      statut({ cd_ref: '1', lrCode: 'VU', annees: [{ an_obs: 2010, nb_obs: 5 }, { an_obs: 2011, nb_obs: 3 }] }),
      // 2ᵉ espèce VU en 2011 seulement → 2011 monte à 2
      statut({ cd_ref: '2', lrCode: 'VU', annees: [{ an_obs: 2011, nb_obs: 1 }] }),
      statut({ cd_ref: '3', lrCode: 'LC', annees: [{ an_obs: 2010, nb_obs: 2 }] }),
    ]
    const { series, yMax } = cubeStatutsToBumpSeries(especes)
    const vu = series.find(s => s.id === 'VU')!
    expect(vu.data).toEqual([{ x: 2010, y: 1 }, { x: 2011, y: 2 }])
    const lc = series.find(s => s.id === 'LC')!
    expect(lc.data).toEqual([{ x: 2010, y: 1 }, { x: 2011, y: null }])
    expect(yMax).toBe(2)
  })

  it('exclut les espèces sans LR réelle', () => {
    const { series } = cubeStatutsToBumpSeries([statut({ lrCode: null, annees: [{ an_obs: 2010, nb_obs: 9 }] })])
    expect(series).toEqual([])
  })
})

describe('saisonGroupeToHeatmap', () => {
  it('matrice mois × group2_inpn (log1p + rawY), lignes triées par total décroissant', () => {
    const saison: TaxonSaisonGroupePoint[] = [
      { mois_obs: 3, group2_inpn: 'Oiseaux', nb_obs: 5 },
      { mois_obs: 3, group2_inpn: 'Oiseaux', nb_obs: 1 },
      { mois_obs: 6, group2_inpn: 'Insectes', nb_obs: 2 },
    ]
    const rows = saisonGroupeToHeatmap(saison)
    expect(rows[0].id).toBe('Oiseaux')
    expect(rows[0].data).toHaveLength(12)
    const mars = rows[0].data[2]
    expect(mars.x).toBe('Mars')
    expect(mars.rawY).toBe(6)
    expect(mars.y).toBeCloseTo(Math.log1p(6))
  })

  it('saison vide → []', () => {
    expect(saisonGroupeToHeatmap([])).toEqual([])
  })
})

describe('journalierToCalendarDays', () => {
  it('{date_iso,nb_obs} → {day,value}', () => {
    expect(journalierToCalendarDays([{ date_iso: '2020-03-15', nb_obs: 42 }])).toEqual([{ day: '2020-03-15', value: 42 }])
  })
})

describe('buildTaxoHierarchy — nest rollup ascendance', () => {
  it('niche regne→…→famille→espèce, somme nb_obs par espèce-feuille', () => {
    const especes = [
      structure({ cd_ref: '1', nom_valide: 'Esp A', famille: 'Turdidae', annees: [{ an_obs: 2010, nb_obs: 3 }, { an_obs: 2011, nb_obs: 2 }] }),
      structure({ cd_ref: '2', nom_valide: 'Esp B', famille: 'Corvidae', annees: [{ an_obs: 2010, nb_obs: 1 }] }),
    ]
    const root = buildTaxoHierarchy(especes)
    expect(root.level).toBe('root')
    const animalia = root.children!.find(c => c.name === 'Animalia')!
    const passeriformes = animalia.children![0].children![0].children!.find(c => c.name === 'Passeriformes')!
    expect(passeriformes.children!.map(c => c.name).sort()).toEqual(['Corvidae', 'Turdidae'])
    const turdidae = passeriformes.children!.find(c => c.name === 'Turdidae')!
    expect(turdidae.children![0].level).toBe('espece')
    expect(turdidae.children![0].value).toBe(5) // 3 + 2
  })

  it('cube vide → root sans enfants', () => {
    const root = buildTaxoHierarchy([])
    expect(root.children).toEqual([])
  })

  /* Verrou de la dépendance CACHÉE dont dépend la borne de `capTaxoHierarchy` (revue adverse
     2026-08-02). Toutes les colonnes d'ascendance sont NULLABLES en base, et c'est le repli
     `|| 'Inconnu'` qui matérialise malgré tout les 5 rangs pour CHAQUE espèce. Deux propriétés
     en découlent, dont le repli de rang dépend sans les énoncer lui-même :
       1. l'arbre est HOMOGÈNE en profondeur ⇒ `truncateAtLevel` trouve toujours son niveau
          cible dans chaque branche (aucune espèce orpheline accrochée plus haut, qui
          survivrait à la troncature et ferait sauter le plafond) ;
       2. les cardinalités sont MONOTONES croissantes du grossier au fin ⇒ le premier niveau
          qualifiant trouvé en partant du fin est bien le plus fin qui tient.
     Un nettoyage plausible (« ne plus afficher Inconnu ») casserait les deux EN SILENCE :
     toutes les autres fixtures renseignent leurs rangs, aucune ne rougirait. Celle-ci si. */
  it('les 5 rangs sont matérialisés même sur colonnes NULLES (« Inconnu ») — prérequis du repli', () => {
    const root = buildTaxoHierarchy([
      structure({ cd_ref: '1', nom_valide: 'Esp A', famille: null, ordre: null, classe: null, phylum: null, regne: null }),
      structure({ cd_ref: '2', nom_valide: 'Esp B', famille: 'Turdidae' }),
    ])
    // La branche entièrement nulle descend bien jusqu'à l'espèce, en 6 niveaux.
    const chemin: string[] = []
    let cursor = root.children!.find((c) => c.name === 'Inconnu')!
    while (cursor) {
      chemin.push(cursor.level)
      cursor = cursor.children?.[0] as typeof cursor
    }
    expect(chemin).toEqual(['regne', 'phylum', 'classe', 'ordre', 'famille', 'espece'])
    // Monotonie des cardinalités : aucun rang ne peut manquer ni être moins peuplé que le
    // rang plus grossier qui le précède.
    const counts = TAXO_NEST_LEVELS.map((l) => nodesAtLevel(root, l).length)
    expect(counts).toEqual([...counts].sort((a, b) => a - b))
    expect(counts.every((n) => n > 0)).toBe(true)
  })
})

/* ------------------------------------------------------------------ */
/* capTaxoHierarchy — repli de rang (S1 lot gel-navigateur)            */
/* ------------------------------------------------------------------ */

/** Somme totale des `value` d'un arbre — sert à prouver la conservation de la masse. */
function totalValue(node: TaxoHierarchyNode): number {
  return (node.value ?? 0) + (node.children ?? []).reduce((s, c) => s + totalValue(c), 0)
}
/** Nœuds d'un niveau donné (le repli se juge sur des cardinalités, pas sur des formes). */
function nodesAtLevel(node: TaxoHierarchyNode, level: string): TaxoHierarchyNode[] {
  const here = node.level === level ? [node] : []
  return [...here, ...(node.children ?? []).flatMap((c) => nodesAtLevel(c, level))]
}

describe('capTaxoHierarchy — repli de rang (S1, AC1/AC3/AC5)', () => {
  it('choisit le niveau le PLUS FIN qui tient dans le budget, et somme les valeurs repliées', () => {
    // 3 ordres × 4 familles × 5 espèces = 60 espèces, 12 familles, 3 ordres.
    const especes: TaxonStructureEspece[] = []
    for (let o = 0; o < 3; o++)
      for (let f = 0; f < 4; f++)
        for (let e = 0; e < 5; e++)
          especes.push(structure({
            cd_ref: `${o}-${f}-${e}`, nom_valide: `Esp ${o}${f}${e}`,
            famille: `Fam ${o}-${f}`, ordre: `Ord ${o}`,
            annees: [{ an_obs: 2010, nb_obs: 1 }],
          }))
    const root = buildTaxoHierarchy(especes)

    // budget 12 : la famille (12 nœuds) tient, l'espèce (60) non ⇒ repli à la FAMILLE.
    const capFamille = capTaxoHierarchy(root, 12)
    expect(nodesAtLevel(capFamille, 'famille')).toHaveLength(12)
    expect(nodesAtLevel(capFamille, 'espece')).toHaveLength(0)
    // Chaque famille repliée porte la somme de ses 5 espèces.
    expect(nodesAtLevel(capFamille, 'famille').every((n) => n.value === 5)).toBe(true)

    // budget 3 : seul l'ordre tient ⇒ repli à l'ORDRE (20 obs par ordre).
    const capOrdre = capTaxoHierarchy(root, 3)
    expect(nodesAtLevel(capOrdre, 'ordre')).toHaveLength(3)
    expect(nodesAtLevel(capOrdre, 'famille')).toHaveLength(0)
    expect(nodesAtLevel(capOrdre, 'ordre').every((n) => n.value === 20)).toBe(true)

    // La masse totale est conservée à chaque niveau de repli — un repli n'est pas une perte.
    expect(totalValue(capFamille)).toBe(60)
    expect(totalValue(capOrdre)).toBe(60)
    expect(totalValue(root)).toBe(60)
  })

  it('conserve le TRONC au-dessus du niveau retenu (root > règne > phylum > classe)', () => {
    const root = buildTaxoHierarchy(
      Array.from({ length: 40 }, (_, i) =>
        structure({ cd_ref: String(i), nom_valide: `E${i}`, famille: `F${i % 8}`, ordre: `O${i % 2}` })),
    )
    const capped = capTaxoHierarchy(root, 2)
    // Le tronc mono-enfant est intact : root → Animalia → Chordata → Aves → 2 ordres feuilles.
    expect(capped.children).toHaveLength(1)
    expect(capped.children![0].name).toBe('Animalia')
    expect(capped.children![0].children![0].name).toBe('Chordata')
    expect(capped.children![0].children![0].children![0].name).toBe('Aves')
    expect(nodesAtLevel(capped, 'ordre')).toHaveLength(2)
  })

  it('identité RÉFÉRENTIELLE quand l’arbre tient déjà dans le budget (AC3)', () => {
    const root = buildTaxoHierarchy([structure({ cd_ref: '1' }), structure({ cd_ref: '2', nom_valide: 'Autre' })])
    // Pas seulement « structurellement égal » : le chemin « rien à faire » ne recopie pas.
    expect(capTaxoHierarchy(root, 150)).toBe(root)
  })

  it('idempotent : cap(cap(x)) === cap(x)', () => {
    const root = buildTaxoHierarchy(
      Array.from({ length: 60 }, (_, i) =>
        structure({ cd_ref: String(i), nom_valide: `E${i}`, famille: `F${i % 12}`, ordre: `O${i % 3}` })),
    )
    const once = capTaxoHierarchy(root, 3)
    expect(capTaxoHierarchy(once, 3)).toEqual(once)
    // …et la seconde passe ne recopie même pas (l'arbre replié tombe sur le chemin identité).
    expect(capTaxoHierarchy(once, 3)).toBe(once)
  })

  /* Le plafond ne doit PAS se laisser désarmer par un niveau ABSENT (revue adverse
     2026-08-02). `capTaxoHierarchy` est EXPORTÉE : rien n'oblige son entrée à venir de
     `buildTaxoHierarchy`, et un arbre sans feuilles `espece` est une entrée légitime.
     Le piège : un niveau absent compte 0, donc « tient dans le budget » ; si le repli
     s'arrêtait au *dernier niveau de la liste* plutôt qu'au *dernier niveau PEUPLÉ*, il
     retiendrait `espece` (absent), tomberait sur le chemin identité et ne replierait RIEN —
     un no-op silencieux, sans exception ni log, sur l'arbre le plus lourd. Ce test construit
     l'arbre à la main, seule façon d'atteindre le cas. */
  it('niveau ABSENT ⇒ ne désarme pas le plafond (le repli vise le niveau peuplé le plus fin)', () => {
    const familles: TaxoHierarchyNode[] = Array.from({ length: 200 }, (_, i) => ({
      name: `F${i}`, level: 'famille', value: i + 1, // feuilles de FAMILLE : aucune espèce
    }))
    const root: TaxoHierarchyNode = {
      name: 'root', level: 'root',
      children: [{ name: 'Animalia', level: 'regne', children: [
        { name: 'Chordata', level: 'phylum', children: [
          { name: 'Aves', level: 'classe', children: [
            { name: 'Passeriformes', level: 'ordre', children: familles },
          ] }] }] }],
    }
    const capped = capTaxoHierarchy(root, 150)

    expect(capped).not.toBe(root) // le repli a bien eu lieu
    expect(nodesAtLevel(capped, 'famille')).toHaveLength(0)
    expect(nodesAtLevel(capped, 'ordre')).toHaveLength(1)
    // Masse conservée : Σ(1..200) = 20 100, reportée sur l'unique feuille d'ordre.
    expect(nodesAtLevel(capped, 'ordre')[0].value).toBe(20_100)
    expect(totalValue(capped)).toBe(20_100)
  })

  /* Test de CARACTÉRISATION, pas de validation — il fige un comportement JUGÉ DÉFECTUEUX, pour
     qu'il ne change pas par accident et qu'il ne disparaisse pas non plus en silence (revue
     adverse 2026-08-02, mesuré).
     Quand le premier niveau BRANCHANT dépasse à lui seul le budget, le niveau retenu est celui
     juste au-dessus — qui ne compte qu'UN nœud : le treemap rend un rectangle unique plein
     cadre. Cas atteignable en production : fiche de rang `ordre` à plus de 150 familles
     (Coleoptera, Diptera sur une grosse instance). `passesHierarchyGate` ne peut pas
     l'attraper : il s'évalue sur l'arbre AVANT repli, où la forme est riche.
     ⛔ Si ce test rougit, ce n'est PAS forcément une régression : ce peut être le correctif
     attendu. Dans ce cas, l'arbitrage produit doit avoir eu lieu (revue navigateur + PO) — voir
     `deferred-work.md`. Ne pas le « réparer » en ajustant l'attendu sans cet arbitrage. */
  it('CARACTÉRISATION — premier niveau branchant hors budget ⇒ repli à UNE feuille (dégénéré)', () => {
    // Profil « fiche d'ordre » : 1 ordre → 200 familles → 3 000 espèces.
    const especes = Array.from({ length: 3_000 }, (_, i) =>
      structure({ cd_ref: String(i), nom_valide: `E${i}`, famille: `F${i % 200}`, ordre: 'Coleoptera' }))
    const capped = capTaxoHierarchy(buildTaxoHierarchy(especes), 150)

    // famille (200) hors budget ⇒ on remonte à l'ordre, qui ne compte qu'UN nœud.
    expect(nodesAtLevel(capped, 'famille')).toHaveLength(0)
    const ordres = nodesAtLevel(capped, 'ordre')
    expect(ordres).toHaveLength(1) // ← la dégénérescence : une seule mark de contenu
    expect(ordres[0].value).toBe(3_000) // masse intégralement conservée, elle
  })

  it('arbre vide / budget inexploitable ⇒ statu quo, jamais une exception', () => {
    const vide = buildTaxoHierarchy([])
    expect(capTaxoHierarchy(vide, 150)).toBe(vide)
    const root = buildTaxoHierarchy([structure({ cd_ref: '1' })])
    expect(capTaxoHierarchy(root, 0)).toBe(root)
    expect(capTaxoHierarchy(root, Number.NaN)).toBe(root)
  })

  it('agrégat « Autres » (AC5) : filet quand AUCUN niveau ne tient dans le budget', () => {
    // 300 frères au niveau le plus GROSSIER (règne) : tous les niveaux dépassent le budget,
    // donc aucun ne qualifie — c'est le seul cas où le filet mord.
    const especes = Array.from({ length: 300 }, (_, i) =>
      structure({ cd_ref: String(i), nom_valide: `E${i}`, regne: `Regne ${i}`, phylum: `P${i}`,
        classe: `C${i}`, ordre: `O${i}`, famille: `F${i}`, annees: [{ an_obs: 2010, nb_obs: i + 1 }] }))
    const capped = capTaxoHierarchy(buildTaxoHierarchy(especes), 150)

    const regnes = capped.children!
    // 150 règnes conservés + UN nœud d'agrégat = 151 enfants.
    expect(regnes).toHaveLength(151)
    expect(regnes[regnes.length - 1].name).toBe(TAXO_AUTRES_LABEL)
    // « Autres » est VISIBLE et PROPORTIONNÉ : il porte la somme réelle des repliés
    // (les 150 plus petites valeurs, nb_obs = 1..150 ⇒ 150 × 151 / 2 = 11 325).
    expect(regnes[regnes.length - 1].value).toBe(11_325)
    // Masse totale conservée : Σ(1..300) = 45 150.
    expect(totalValue(capped)).toBe(45_150)
    // Les conservés sont bien les plus FORTES valeurs, dans leur ordre d'origine (pas réordonnés).
    expect(regnes[0].name).toBe('Regne 150')
    expect(regnes[149].name).toBe('Regne 299')
  })

  /* Le tie-break du filet n'était exercé par AUCUNE assertion (revue adverse 2026-08-02) : la
     fixture de 300 règnes a des valeurs strictement croissantes, donc zéro ex æquo. Or c'est
     précisément l'ex æquo que le tie-break existe pour rendre déterministe — et il l'était par
     `localeCompare()` sans locale, dont le résultat suit l'ICU du process (`fr-FR` en dev,
     souvent `en-US`/`C` en CI ou dans le conteneur Coolify). Ce test mord sur des noms
     accentués et à casse mixte, ceux-là mêmes où les deux collations divergent. */
  it('« Autres » : départage des ex æquo par comparaison BINAIRE, pas par la locale du process', () => {
    // 4 frères de valeur IDENTIQUE, budget 2 ⇒ seuls le tri par nom départage.
    const noms = ['Œdipoda', 'Ægithalos', 'dubia', 'Dubia']
    const especes = noms.map((n, i) =>
      structure({ cd_ref: String(i), nom_valide: `E${i}`, regne: n, phylum: `P${i}`,
        classe: `C${i}`, ordre: `O${i}`, famille: `F${i}`, annees: [{ an_obs: 2010, nb_obs: 10 }] }))
    const regnes = capTaxoHierarchy(buildTaxoHierarchy(especes), 2).children!

    expect(regnes).toHaveLength(3) // 2 conservés + « Autres »
    expect(regnes[regnes.length - 1].name).toBe(TAXO_AUTRES_LABEL)
    // Ordre binaire des points de code UTF-16 : 'Dubia'(D=0x44) < 'dubia'(d=0x64)
    // < 'Ægithalos'(Æ=0xC6) < 'Œdipoda'(Œ=0x152). Les 2 premiers survivent.
    // En collation `fr-FR`, 'Ægithalos' et 'Œdipoda' remonteraient AVANT — c'est exactement
    // la divergence d'environnement que ce test interdit.
    expect(regnes.slice(0, 2).map((r) => r.name)).toEqual(['dubia', 'Dubia'])
    // Masse conservée quoi qu'il arrive : 4 × 10.
    expect(totalValue(capTaxoHierarchy(buildTaxoHierarchy(especes), 2))).toBe(40)
  })
})
