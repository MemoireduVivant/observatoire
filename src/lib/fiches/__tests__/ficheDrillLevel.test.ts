// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  TAXO_CHAIN,
  MAILLON_STORE_AXIS,
  getFicheDrillLevel,
  isFicheDrillLeaf,
  popTaxoChain,
  terminalRangFor,
  resolveDrill,
  type TaxoCol,
  type DrillAscendanceRow,
} from '../ficheDrillLevel'
import { EMPTY_FICHE_FILTERS, reduceFicheFilterEvent } from '../filterEngine'
import type { FicheFilterState } from '../types'
import type { TaxonRang } from '@/components/fiche-taxon/FicheTaxon'
import type { FicheFilterEvent } from '@/types/fiche'

/** État de filtre fiche vierge (clone mutable — jamais la constante figée). */
const empty = (): FicheFilterState => ({ ...EMPTY_FICHE_FILTERS })

/** Pose un filtre `groupe` (axe store group2_inpn). */
const withGroupe = (value: string): FicheFilterState => ({ ...empty(), groupe: value })

/** Pose un filtre `taxo` ciblant une colonne (maillon linnéen). */
const withTaxo = (col: TaxoCol, value: string): FicheFilterState => ({
  ...empty(),
  taxo: [value],
  taxoCol: col === 'group2' ? null : (col as 'regne' | 'phylum' | 'classe' | 'ordre' | 'famille'),
})

describe('getFicheDrillLevel — table de vérité §6 (état plancher, un cas par rang)', () => {
  it('regne : chaîne phylum→…→famille, départ phylum, feuille famille', () => {
    const r = getFicheDrillLevel('regne', empty())
    expect(r.chain).toEqual(['phylum', 'classe', 'group2', 'ordre', 'famille'])
    expect(r.floor).toBe('phylum')
    expect(r.currentCol).toBeNull() // au plancher
    expect(r.nextCol).toBe('phylum') // prochaine descente = floor
  })

  it('phylum (ex. Mollusques) : chaîne classe→…→famille, départ classe', () => {
    const r = getFicheDrillLevel('phylum', empty())
    expect(r.chain).toEqual(['classe', 'group2', 'ordre', 'famille'])
    expect(r.floor).toBe('classe')
    expect(r.currentCol).toBeNull()
    expect(r.nextCol).toBe('classe')
  })

  it('classe (ex. Gastéropodes) : chaîne (group2)→ordre→famille, DÉPART ordre (group2 sauté, Q2)', () => {
    const r = getFicheDrillLevel('classe', empty())
    expect(r.chain).toEqual(['group2', 'ordre', 'famille']) // group2 RÉSERVÉ dans la chaîne
    expect(r.floor).toBe('ordre') // …mais le départ saute group2 (premier rang linnéen)
    expect(r.currentCol).toBeNull()
    expect(r.nextCol).toBe('ordre')
  })

  it('ordre : chaîne [famille], départ famille (drill inerte d’emblée → ADR-18D-05)', () => {
    const r = getFicheDrillLevel('ordre', empty())
    expect(r.chain).toEqual(['famille'])
    expect(r.floor).toBe('famille')
    expect(r.currentCol).toBeNull()
    expect(r.nextCol).toBe('famille')
  })

  it('famille : chaîne vide, pas de drill groupe (feuille immédiate)', () => {
    const r = getFicheDrillLevel('famille', empty())
    expect(r.chain).toEqual([])
    expect(r.floor).toBeNull()
    expect(r.currentCol).toBeNull()
    expect(r.nextCol).toBeNull()
  })

  it('espece : pas de descendance taxo (pile vide)', () => {
    const r = getFicheDrillLevel('espece', empty())
    expect(r.chain).toEqual([])
    expect(r.floor).toBeNull()
    expect(r.currentCol).toBeNull()
    expect(r.nextCol).toBeNull()
  })

  it('genre : non routable (archi D1) — pile vide', () => {
    const r = getFicheDrillLevel('genre', empty())
    expect(r.chain).toEqual([])
    expect(r.floor).toBeNull()
    expect(r.currentCol).toBeNull()
    expect(r.nextCol).toBeNull()
  })
})

describe('getFicheDrillLevel — borne dure AC1.4 (jamais au-dessus du rang de la fiche)', () => {
  it('classe : un filtre taxo:phylog AU-DESSUS de la borne est IGNORÉ (orphelin hors-chaîne)', () => {
    // Un `taxoCol:'phylum'` (au-dessus de classe) n'est pas dans la chaîne tronquée → ignoré.
    const r = getFicheDrillLevel('classe', withTaxo('phylum', 'Mollusca'))
    expect(r.currentCol).toBeNull() // jamais phylum/regne
    expect(r.chain).not.toContain('phylum')
    expect(r.chain).not.toContain('regne')
  })

  it('classe : floor/nextCol ne remontent jamais au-dessus de la borne', () => {
    const r = getFicheDrillLevel('classe', empty())
    expect(r.floor).toBe('ordre')
    for (const col of [r.floor, r.currentCol, r.nextCol]) {
      expect(col === null || (['ordre', 'famille', 'group2'] as TaxoCol[]).includes(col)).toBe(true)
    }
  })
})

describe('getFicheDrillLevel — drill PROFOND (currentCol progresse, nextCol décroît vers null)', () => {
  it('phylum : groupe → taxo:ordre → taxo:famille ⇒ currentCol group2→ordre→famille', () => {
    // 1) groupe seul ⇒ currentCol = group2 (AC2.6)
    const s1 = withGroupe('Passereaux')
    const r1 = getFicheDrillLevel('phylum', s1)
    expect(r1.currentCol).toBe('group2')
    expect(r1.nextCol).toBe('ordre')

    // 2) + taxo:ordre ⇒ maillon actif le plus profond = ordre
    const s2: FicheFilterState = { ...s1, taxo: ['Passeriformes'], taxoCol: 'ordre' }
    const r2 = getFicheDrillLevel('phylum', s2)
    expect(r2.currentCol).toBe('ordre')
    expect(r2.nextCol).toBe('famille')

    // 3) taxo:famille REMPLACE taxo:ordre (single, cross-colonne) ⇒ currentCol = famille (feuille)
    const s3: FicheFilterState = { ...s1, taxo: ['Corvidae'], taxoCol: 'famille' }
    const r3 = getFicheDrillLevel('phylum', s3)
    expect(r3.currentCol).toBe('famille')
    expect(r3.nextCol).toBeNull() // feuille atteinte (ADR-18D-05)
  })

  it('classe : taxo:famille ⇒ feuille (nextCol null), borné sous classe', () => {
    const r = getFicheDrillLevel('classe', withTaxo('famille', 'Helicidae'))
    expect(r.currentCol).toBe('famille')
    expect(r.nextCol).toBeNull()
  })
})

describe('getFicheDrillLevel — invariant §8.2 (projetabilité unique + déterminisme + double chemin)', () => {
  const RANGS: TaxonRang[] = ['regne', 'phylum', 'classe', 'ordre', 'famille', 'espece', 'genre']
  const FILTERS: FicheFilterState[] = [
    empty(),
    withGroupe('Passereaux'),
    withTaxo('ordre', 'Passeriformes'),
    withTaxo('famille', 'Corvidae'),
    withTaxo('regne', 'Animalia'), // orphelin pour tout rang ≤ regne
    { ...withGroupe('Passereaux'), taxo: ['Corvidae'], taxoCol: 'famille' },
  ]

  it('projetabilité : currentCol/floor/nextCol sont null ou un point UNIQUE de la chaîne tronquée', () => {
    for (const rang of RANGS) {
      for (const f of FILTERS) {
        const r = getFicheDrillLevel(rang, f)
        for (const col of [r.currentCol, r.nextCol]) {
          expect(col === null || r.chain.includes(col)).toBe(true)
        }
        // floor (si présent) ∈ chaîne ET n'est jamais group2 (départ = rang linnéen, Q2)
        expect(r.floor === null || (r.chain.includes(r.floor) && r.floor !== 'group2')).toBe(true)
      }
    }
  })

  it('déterminisme : même entrée → même sortie (objet égal)', () => {
    for (const rang of RANGS) {
      for (const f of FILTERS) {
        expect(getFicheDrillLevel(rang, f)).toEqual(getFicheDrillLevel(rang, { ...f }))
      }
    }
  })

  it('double chemin group2 (AC4/13) : heavy-chart (axe groupe) ET dérivation ⇒ même currentCol', () => {
    // Chemin heavy-chart : translators route `dim:'group2'` → {axis:'groupe'} → reduceFicheFilterEvent.
    const ev: FicheFilterEvent = { axis: 'groupe', value: 'Passereaux', source: 'heavy-chart' }
    const sHeavy = reduceFicheFilterEvent(empty(), ev)
    // Chemin « maillon de chaîne » : un état posant directement le même axe groupe.
    const sChain = withGroupe('Passereaux')
    expect(getFicheDrillLevel('phylum', sHeavy).currentCol).toBe('group2')
    expect(getFicheDrillLevel('phylum', sChain).currentCol).toBe('group2')
    expect(getFicheDrillLevel('phylum', sHeavy).currentCol).toBe(
      getFicheDrillLevel('phylum', sChain).currentCol,
    )
  })
})

describe('popTaxoChain — remonte d’UN cran, no-op au plancher, jamais au-dessus de la borne', () => {
  it('phylum : pop dépile famille → ordre → group2 → plancher (un cran par appel)', () => {
    // État profond : groupe + taxo:famille (currentCol = famille).
    let s: FicheFilterState = { ...withGroupe('Passereaux'), taxo: ['Corvidae'], taxoCol: 'famille' }
    expect(getFicheDrillLevel('phylum', s).currentCol).toBe('famille')

    // pop 1 : vide l'axe taxo (famille) ⇒ reste groupe ⇒ currentCol = group2
    s = popTaxoChain('phylum', s)
    expect(getFicheDrillLevel('phylum', s).currentCol).toBe('group2')
    expect(s.taxo).toBeNull()
    expect(s.taxoCol).toBeNull()

    // pop 2 : vide l'axe groupe ⇒ plancher
    s = popTaxoChain('phylum', s)
    expect(getFicheDrillLevel('phylum', s).currentCol).toBeNull()
    expect(s.groupe).toBeNull()
  })

  it('no-op au plancher : état strictement inchangé (même référence, AC3.9)', () => {
    const s = empty()
    expect(popTaxoChain('phylum', s)).toBe(s) // no-op sûr, pas d'exception
  })

  it('classe/Gastéropodes : pop depuis ordre ⇒ PLANCHER, jamais classe (borne)', () => {
    const s: FicheFilterState = withTaxo('ordre', 'Architaenioglossa')
    expect(getFicheDrillLevel('classe', s).currentCol).toBe('ordre')
    const popped = popTaxoChain('classe', s)
    // Retour au plancher (currentCol null) — surtout PAS la borne `classe`.
    expect(getFicheDrillLevel('classe', popped).currentCol).toBeNull()
    expect(popped.taxo).toBeNull()
    expect(popped.taxoCol).toBeNull()
  })

  it('pureté : ne mute pas l’état d’entrée', () => {
    const s: FicheFilterState = withTaxo('famille', 'Helicidae')
    const snapshot = JSON.stringify(s)
    popTaxoChain('classe', s)
    expect(JSON.stringify(s)).toBe(snapshot)
  })
})

describe('popTaxoChain — cartes DUALES : ne retire JAMAIS l’axe orthogonal (AC3.10, story 18-65)', () => {
  it('chord : pop le maillon groupe (group2) SANS toucher listeRouge', () => {
    // Carte chord (18-52) : deux axes possédés (`groupe` chaîne + `listeRouge` orthogonal).
    const s: FicheFilterState = { ...withGroupe('Oiseaux'), listeRouge: ['VU', 'NT'] }
    expect(getFicheDrillLevel('phylum', s).currentCol).toBe('group2')
    const popped = popTaxoChain('phylum', s)
    // La chaîne taxo retombe au plancher…
    expect(getFicheDrillLevel('phylum', popped).currentCol).toBeNull()
    expect(popped.groupe).toBeNull()
    // …mais l'axe LR (orthogonal, hors chaîne) est INTACT (il a son propre retrait : chip LR).
    expect(popped.listeRouge).toEqual(['VU', 'NT'])
  })

  it('evolution : pop le maillon groupe (group2) SANS toucher selectedAnnees (surlignage année)', () => {
    // Carte evolution (18-53) : `groupe` chaîne + `selectedAnnees` (anneeSelect) orthogonal.
    const s: FicheFilterState = { ...withGroupe('Mammifères'), selectedAnnees: [2010, 2020] }
    expect(getFicheDrillLevel('phylum', s).currentCol).toBe('group2')
    const popped = popTaxoChain('phylum', s)
    expect(getFicheDrillLevel('phylum', popped).currentCol).toBeNull()
    expect(popped.groupe).toBeNull()
    // Le SET d'années (surlignage possédé, Décision C) survit au pop de la chaîne taxo.
    expect(popped.selectedAnnees).toEqual([2010, 2020])
  })

  it('pop d’un maillon TAXO (famille) préserve aussi les axes orthogonaux (LR + années)', () => {
    const s: FicheFilterState = {
      ...withTaxo('famille', 'Corvidae'),
      listeRouge: ['EN'],
      selectedAnnees: [1999],
    }
    expect(getFicheDrillLevel('phylum', s).currentCol).toBe('famille')
    const popped = popTaxoChain('phylum', s)
    expect(popped.taxo).toBeNull()
    expect(popped.taxoCol).toBeNull()
    expect(popped.listeRouge).toEqual(['EN'])
    expect(popped.selectedAnnees).toEqual([1999])
  })
})

describe('isFicheDrillLeaf — feuille PAR CARTE (story 18-66, ADR-18D-05, Q4)', () => {
  it('group2 plate : plancher = NON feuille (group2 drillable) ; group2 posé = feuille', () => {
    // Fiche phylum : chaîne [classe, group2, ordre, famille]. Au plancher, une vue group2 plate
    // peut encore poser group2 ⇒ pas feuille. Une fois group2 posé ⇒ feuille (terminal atteint).
    expect(isFicheDrillLeaf('phylum', empty(), 'group2')).toBe(false)
    expect(isFicheDrillLeaf('phylum', withGroupe('Oiseaux'), 'group2')).toBe(true)
  })

  it('group2 plate : un maillon PLUS PROFOND (ordre/famille) posé ⇒ feuille (group2 dépassé)', () => {
    // Drill profond via un arbre (ordre) : la vue group2 plate ne peut plus rien ajouter ⇒ feuille.
    expect(isFicheDrillLeaf('phylum', withTaxo('ordre', 'Passeriformes'), 'group2')).toBe(true)
    expect(isFicheDrillLeaf('phylum', withTaxo('famille', 'Corvidae'), 'group2')).toBe(true)
  })

  it('group2 plate : fiche ordre/famille (group2 HORS chaîne) ⇒ feuille immédiate (AC7)', () => {
    expect(isFicheDrillLeaf('ordre', empty(), 'group2')).toBe(true)
    expect(isFicheDrillLeaf('famille', empty(), 'group2')).toBe(true)
  })

  it('sunburst (terminal famille) : feuille SEULEMENT quand la famille est atteinte (nextCol null)', () => {
    expect(isFicheDrillLeaf('classe', empty(), 'famille')).toBe(false) // plancher
    expect(isFicheDrillLeaf('classe', withGroupe('Oiseaux'), 'famille')).toBe(false) // group2
    expect(isFicheDrillLeaf('classe', withTaxo('ordre', 'Passeriformes'), 'famille')).toBe(false) // ordre
    expect(isFicheDrillLeaf('classe', withTaxo('famille', 'Helicidae'), 'famille')).toBe(true) // feuille
  })

  it('treemap (terminal espèce) : feuille SEULEMENT quand nom_valide posé (hors chaîne, 18-60)', () => {
    // À la famille (cran chaîne terminal), le treemap N’EST PAS feuille : il peut encore descendre à
    // l’espèce. C’est le cœur d’AC3 (« feuille à un niveau différent » de la vue group2 / du sunburst).
    expect(isFicheDrillLeaf('classe', withTaxo('famille', 'Helicidae'), 'nom_valide')).toBe(false)
    const espece: FicheFilterState = { ...empty(), taxo: ['Helix pomatia'], taxoCol: 'nom_valide' }
    expect(isFicheDrillLeaf('classe', espece, 'nom_valide')).toBe(true)
  })

  it('AC3 — sur un MÊME taxon (group2 posé), une carte est feuille pendant qu’une autre ne l’est pas', () => {
    const s = withGroupe('Oiseaux')
    expect(isFicheDrillLeaf('phylum', s, 'group2')).toBe(true) // vue group2 plate : feuille
    expect(isFicheDrillLeaf('phylum', s, 'famille')).toBe(false) // sunburst : peut descendre ordre→famille
    expect(isFicheDrillLeaf('phylum', s, 'nom_valide')).toBe(false) // treemap : peut descendre jusqu’à l’espèce
  })

  it('AC3 bis — à la famille, sunburst est feuille mais treemap (espèce) ne l’est pas', () => {
    const s = withTaxo('famille', 'Corvidae')
    expect(isFicheDrillLeaf('phylum', s, 'famille')).toBe(true) // sunburst : feuille (chaîne épuisée)
    expect(isFicheDrillLeaf('phylum', s, 'nom_valide')).toBe(false) // treemap : encore l’espèce sous la famille
  })

  it('règne (AC5) : sunburst feuille à la famille, jamais avant ; treemap feuille à l’espèce', () => {
    expect(isFicheDrillLeaf('regne', empty(), 'famille')).toBe(false)
    expect(isFicheDrillLeaf('regne', withTaxo('ordre', 'Passeriformes'), 'famille')).toBe(false)
    expect(isFicheDrillLeaf('regne', withTaxo('famille', 'Corvidae'), 'famille')).toBe(true)
  })

  it('ordre (AC7) : sunburst peut drill famille (pas feuille au plancher) puis feuille à famille', () => {
    expect(isFicheDrillLeaf('ordre', empty(), 'famille')).toBe(false)
    expect(isFicheDrillLeaf('ordre', withTaxo('famille', 'Corvidae'), 'famille')).toBe(true)
  })

  it('asymétrie chaîne vide (fiche famille) : group2 = feuille (AC7) ; arbres = NON feuille (gatés en prod)', () => {
    // group2 HORS chaîne (au-dessus de la borne) ⇒ feuille immédiate, état ATTEIGNABLE (heatmap non gatée par rang).
    expect(isFicheDrillLeaf('famille', empty(), 'group2')).toBe(true)
    // sunburst/treemap gatés par passesHierarchyGate sous famille ⇒ état NON atteignable ⇒ pas de feuille
    // artificielle (affordance par défaut conservée — zéro régression du test binding parité 18-10/18-11).
    expect(isFicheDrillLeaf('famille', empty(), 'famille')).toBe(false)
    const especeFiltre: FicheFilterState = { ...empty(), taxo: ['Helix pomatia'], taxoCol: 'nom_valide' }
    expect(isFicheDrillLeaf('famille', especeFiltre, 'nom_valide')).toBe(true) // sauf espèce réellement posée
  })

  it('pureté/déterminisme : ne mute pas l’entrée, même sortie pour la même entrée', () => {
    const s = withGroupe('Oiseaux')
    const snap = JSON.stringify(s)
    isFicheDrillLeaf('phylum', s, 'group2')
    expect(JSON.stringify(s)).toBe(snap)
    expect(isFicheDrillLeaf('phylum', { ...s }, 'group2')).toBe(isFicheDrillLeaf('phylum', s, 'group2'))
  })
})

describe('terminalRangFor — terminal par-carte (D2, story S1)', () => {
  it('défaut famille pour toutes les cartes non exceptionnelles (clé connue ou inconnue)', () => {
    for (const chart of [
      'groupes',
      'heatmapGroupe',
      'pieGroupes',
      'evolutionGroupes',
      'sunburstTaxo',
      'chordStatuts',
      'cleTotalementInconnue',
      '',
    ]) {
      expect(terminalRangFor(chart)).toBe('famille')
    }
  })

  it('exceptions par-carte : treemapTaxo / swarmplotEspeces → nom_valide (terminal espèce)', () => {
    expect(terminalRangFor('treemapTaxo')).toBe('nom_valide')
    expect(terminalRangFor('swarmplotEspeces')).toBe('nom_valide')
  })

  it('pureté : clé inconnue retombe sur famille sans throw', () => {
    expect(() => terminalRangFor('xyz')).not.toThrow()
    expect(terminalRangFor('xyz')).toBe('famille')
  })
})

describe('resolveDrill — modèle terminal + fratrie (D3, story S1)', () => {
  /**
   * Fixture de rows d'ascendance (grain dénormalisé `group2/ordre/famille/nom_valide`).
   * ≥2 familles sous `Stylommatophora` (dont `Helicidae`) ; 2 familles ORPHELINES à
   * `ordre = null` (group2 sans rang inférieur — garde S0) pour tester AC6.
   */
  const ascendance = (): DrillAscendanceRow[] => [
    { group2: 'Gastéropodes', ordre: 'Stylommatophora', famille: 'Helicidae', nom_valide: 'Helix pomatia' },
    { group2: 'Gastéropodes', ordre: 'Stylommatophora', famille: 'Helicidae', nom_valide: 'Cornu aspersum' },
    { group2: 'Gastéropodes', ordre: 'Stylommatophora', famille: 'Hygromiidae', nom_valide: 'Hygromia cinctella' },
    { group2: 'Gastéropodes', ordre: 'Stylommatophora', famille: 'Clausiliidae', nom_valide: 'Clausilia bidentata' },
    { group2: 'Gastéropodes', ordre: 'Architaenioglossa', famille: 'Viviparidae', nom_valide: 'Viviparus viviparus' },
    { group2: 'Bivalves', ordre: 'Unionida', famille: 'Unionidae', nom_valide: 'Unio crassus' },
    { group2: 'Gastéropodes', ordre: null, famille: 'OrphanFam', nom_valide: 'Orphanus exemplum' },
    { group2: 'Gastéropodes', ordre: null, famille: 'OrphanFam2', nom_valide: 'Orphanus secundus' },
  ]

  it('AC5 locking Helicidae : famille terminale, fratrie = familles sœurs sous Stylommatophora (>1)', () => {
    const m = resolveDrill('groupes', 'classe', withTaxo('famille', 'Helicidae'), ascendance())
    expect(m.level).toBe('famille')
    expect(m.selectedNode).toBe('Helicidae')
    expect(m.terminal).toBe(true)
    expect(m.siblings.length).toBeGreaterThan(1)
    expect(m.siblings).toContain('Helicidae')
    expect(m.siblings).toContain('Hygromiidae')
    expect(m.siblings).toContain('Clausiliidae')
    // PAS de singleton artificiel : la cohorte parent est conservée.
    expect(m.siblings).not.toEqual(['Helicidae'])
  })

  it('AC2/AC3 descente group2 → ordre → famille : terminal posé SSI famille atteinte (carte groupes)', () => {
    // group2 seul ⇒ level group2, PAS terminal (terminal = famille pour groupes)
    const g = resolveDrill('groupes', 'classe', withGroupe('Gastéropodes'), ascendance())
    expect(g.level).toBe('group2')
    expect(g.terminal).toBe(false)
    expect(g.selectedNode).toBe('Gastéropodes')
    expect(g.siblings).toContain('Gastéropodes')
    expect(g.siblings).toContain('Bivalves') // cohorte racine = tous les group2

    // ordre posé ⇒ level ordre, PAS terminal
    const o = resolveDrill('groupes', 'classe', withTaxo('ordre', 'Stylommatophora'), ascendance())
    expect(o.level).toBe('ordre')
    expect(o.terminal).toBe(false)
    expect(o.siblings).toContain('Stylommatophora')
    expect(o.siblings).toContain('Architaenioglossa') // ordres sœurs sous Gastéropodes

    // famille posée ⇒ terminal
    const f = resolveDrill('groupes', 'classe', withTaxo('famille', 'Hygromiidae'), ascendance())
    expect(f.level).toBe('famille')
    expect(f.terminal).toBe(true)
  })

  it('AC1/AC3 terminal espèce : treemapTaxo, nom_valide posé ⇒ fratrie = espèces sous la même famille', () => {
    const espece = { ...empty(), taxo: ['Helix pomatia'], taxoCol: 'nom_valide' as const }
    const m = resolveDrill('treemapTaxo', 'classe', espece, ascendance())
    expect(m.level).toBe('nom_valide')
    expect(m.selectedNode).toBe('Helix pomatia')
    expect(m.terminal).toBe(true) // nom_valide === terminalRangFor('treemapTaxo')
    expect(m.siblings).toContain('Helix pomatia')
    expect(m.siblings).toContain('Cornu aspersum') // même famille Helicidae
    expect(m.siblings).not.toContain('Hygromia cinctella') // autre famille exclue
  })

  it('AC1/AC3 famille NON terminale sur treemapTaxo (terminal espèce) : peut encore descendre', () => {
    const m = resolveDrill('treemapTaxo', 'classe', withTaxo('famille', 'Helicidae'), ascendance())
    expect(m.level).toBe('famille')
    expect(m.terminal).toBe(false) // terminal treemap = nom_valide, pas encore atteint
  })

  it('AC3 plancher : filtres vides ⇒ { level:null, selectedNode:null, terminal:false, siblings:[] }', () => {
    const m = resolveDrill('groupes', 'classe', empty(), ascendance())
    expect(m).toEqual({ level: null, selectedNode: null, terminal: false, siblings: [] })
  })

  it('AC6 parent null : famille orpheline (ordre null) ⇒ fratrie = cohorte partageant null, jamais de throw', () => {
    let m: ReturnType<typeof resolveDrill> | undefined
    expect(() => {
      m = resolveDrill('groupes', 'classe', withTaxo('famille', 'OrphanFam'), ascendance())
    }).not.toThrow()
    expect(m!.level).toBe('famille')
    expect(m!.selectedNode).toBe('OrphanFam')
    expect(m!.siblings.length).toBeGreaterThan(0)
    expect(m!.siblings).toContain('OrphanFam')
    expect(m!.siblings).toContain('OrphanFam2') // cohorte partageant ordre = null
    // ne fuit PAS dans les familles à parent non-null
    expect(m!.siblings).not.toContain('Helicidae')
  })

  it('niveau AU-DESSUS de group2 (classe drillée sur fiche regne) ⇒ plancher inerte, pas de level/singleton fantôme', () => {
    // Sur une fiche regne, le sunburst peut descendre les rangs linnéens jusqu'à `classe`.
    // `classe` n'est PAS un niveau de drill terminal (hors DRILL_DESCENT_CHAIN) et sa fratrie
    // n'est pas dérivable des rows (DrillAscendanceRow ne porte pas `classe`) ⇒ modèle inerte.
    const m = resolveDrill('sunburstTaxo', 'regne', withTaxo('classe', 'Aves'), ascendance())
    expect(m).toEqual({ level: null, selectedNode: null, terminal: false, siblings: [] })
  })

  it('AC4 selectedNode toujours présent dans siblings (même hors cohorte dérivée)', () => {
    const m = resolveDrill('groupes', 'classe', withGroupe('Bivalves'), ascendance())
    expect(m.siblings).toContain('Bivalves')
  })

  it('AC7 pureté : aucune mutation des rows/filters ; même entrée → même sortie', () => {
    const rows = ascendance()
    const filters = withTaxo('famille', 'Helicidae')
    const rowsSnap = JSON.stringify(rows)
    const filtersSnap = JSON.stringify(filters)
    const a = resolveDrill('groupes', 'classe', filters, rows)
    expect(JSON.stringify(rows)).toBe(rowsSnap)
    expect(JSON.stringify(filters)).toBe(filtersSnap)
    // déterminisme : mêmes args copiés → objet égal
    const b = resolveDrill('groupes', 'classe', { ...withTaxo('famille', 'Helicidae') }, ascendance())
    expect(a).toEqual(b)
  })
})

describe('contrats statiques — TAXO_CHAIN & MAILLON_STORE_AXIS', () => {
  it('TAXO_CHAIN est ordonnée et fermée (6 maillons, regne→famille)', () => {
    expect(TAXO_CHAIN).toEqual(['regne', 'phylum', 'classe', 'group2', 'ordre', 'famille'])
  })

  it('group2 est l’UNIQUE maillon porté par l’axe store groupe (ADR-18D-01)', () => {
    expect(MAILLON_STORE_AXIS.group2).toBe('groupe')
    for (const col of TAXO_CHAIN.filter((c) => c !== 'group2')) {
      expect(MAILLON_STORE_AXIS[col]).toBe('taxo')
    }
  })
})
