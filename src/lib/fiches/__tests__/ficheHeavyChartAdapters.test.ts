// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 16-6 AC10/AC13 — adaptateurs FICHE (cube 16-1/16-2/16-3 → props) testés en
 * isolation + traduction `onSelect → FicheFilterEvent` (bon axe).
 */
import { describe, it, expect } from 'vitest'
import type { TaxonStatutCubeEspece, TaxonStructureEspece, TaxonSaisonGroupePoint } from '@/types/fiche-taxon'
import type { SunburstNode } from '@/components/dashboards/presentation/SunburstTaxonomiquePresentation'
import type { TaxoNode } from '@/components/dashboards/presentation/TreemapTaxonomiquePresentation'
import { buildTaxoHierarchy, capTaxoHierarchy } from '../heavyChartTransforms'
import { taxoNodeSelectionToFicheFilterEvent } from '@/components/dashboards/presentation/translators'
import { insectaStructureFixture, petiteFamilleFixture } from './taxoHierarchyFixtures'
import {
  ficheStatutsCubeToSankeyProps,
  ficheStatutsCubeToBumpProps,
  ficheSaisonToHeatmapProps,
  ficheStructureToSunburstProps,
  ficheStructureToTreemapProps,
  ficheJournalierToCalendarProps,
  heavyChartSelectionToFicheFilterEvent,
} from '../ficheHeavyChartAdapters'

const statut = (over: Partial<TaxonStatutCubeEspece>): TaxonStatutCubeEspece => ({
  cd_ref: '1', group2_inpn: 'Oiseaux', lrCode: 'VU', protege: false, znieff: false,
  annees: [{ an_obs: 2010, nb_obs: 1 }], ...over,
})
const structure = (over: Partial<TaxonStructureEspece>): TaxonStructureEspece => ({
  cd_ref: '1', nom_valide: 'Esp', nom_vern: null, group2_inpn: 'Oiseaux',
  famille: 'Turdidae', ordre: 'Passeriformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia',
  annees: [{ an_obs: 2010, nb_obs: 2 }], ...over,
})

describe('adaptateurs statuts (16-2, taxon-only)', () => {
  it('→ props Sankey', () => {
    const { nodes, links } = ficheStatutsCubeToSankeyProps([statut({ lrCode: 'VU' })])
    expect(links).toEqual([{ source: 'Oiseaux', target: 'VU', value: 1 }])
    expect(nodes.map(n => n.id).sort()).toEqual(['Oiseaux', 'VU'])
  })

  // story 18-61 — la BORNE année est PROPAGÉE au sankey (parité bump).
  it('→ props Sankey : borne année filtre le comptage (clip d\'appartenance)', () => {
    const especes = [
      statut({ cd_ref: '1', group2_inpn: 'Oiseaux', lrCode: 'VU', annees: [{ an_obs: 1995, nb_obs: 1 }] }),
      statut({ cd_ref: '2', group2_inpn: 'Oiseaux', lrCode: 'VU', annees: [{ an_obs: 2005, nb_obs: 1 }] }),
    ]
    expect(ficheStatutsCubeToSankeyProps(especes, { min: 2000, max: null }).links).toEqual([
      { source: 'Oiseaux', target: 'VU', value: 1 },
    ])
    // borne nulle ⇒ comptage toutes-années (non-régression)
    expect(ficheStatutsCubeToSankeyProps(especes, null).links[0].value).toBe(2)
  })

  it('→ props Bump (non-additif)', () => {
    const { series } = ficheStatutsCubeToBumpProps([
      statut({ cd_ref: '1', lrCode: 'VU', annees: [{ an_obs: 2010, nb_obs: 5 }, { an_obs: 2011, nb_obs: 4 }] }),
    ])
    expect(series.find(s => s.id === 'VU')!.data).toEqual([{ x: 2010, y: 1 }, { x: 2011, y: 1 }])
  })
})

describe('adaptateurs structure (16-3, taxon-only)', () => {
  it('saison → props Heatmap', () => {
    const saison: TaxonSaisonGroupePoint[] = [{ mois_obs: 3, group2_inpn: 'Oiseaux', nb_obs: 4 }]
    const { rows } = ficheSaisonToHeatmapProps(saison)
    expect(rows[0].id).toBe('Oiseaux')
    expect(rows[0].data[2].rawY).toBe(4)
  })

  it('especes → props Sunburst (arbre racine + ids composés)', () => {
    const { data } = ficheStructureToSunburstProps([structure({})])
    expect(data?.id).toBe('root')
    expect(data?.children?.[0].id).toBe('Animalia')
  })

  it('especes → props Treemap (TaxoNode _level)', () => {
    const { data } = ficheStructureToTreemapProps([structure({})])
    expect(data?._level).toBe('root')
    expect(data?.children?.[0]._level).toBe('regne')
  })

  it('cube structure vide → data null (digne)', () => {
    expect(ficheStructureToSunburstProps([]).data).toBeNull()
    expect(ficheStructureToTreemapProps([]).data).toBeNull()
  })

  // Story 18-60 — la FEUILLE espèce du treemap porte `_level:'nom_valide'` (fin du repli sur
  // 'famille'). C'est ce qui rend le clic espèce filtrable sur la colonne RÉELLE `nom_valide`.
  it('treemap → feuille espèce _level:nom_valide (18-60, fin du repli espece→famille)', () => {
    const { data } = ficheStructureToTreemapProps([structure({ nom_valide: 'Cepaea nemoralis' })])
    const levels: string[] = []
    const walk = (n: { _level: string; id: string; children?: any[] }) => {
      levels.push(n._level)
      n.children?.forEach(walk)
    }
    walk(data!)
    // La feuille (nœud terminal sous famille) est étiquetée 'nom_valide', plus jamais 'famille' en double.
    expect(levels).toContain('nom_valide')
    const leaf = (function find(n: any): any { return n.children ? find(n.children[0]) : n })(data!)
    expect(leaf._level).toBe('nom_valide')
    expect(leaf.id.split('|')[0]).toBe('Cepaea nemoralis')
  })

  // Story 18-41 — invariant : `hierarchyToTreemap` produit des `id` path-based UNIQUES.
  // Le split du nom de tête est volontairement CÔTÉ PRÉSENTATION (TreemapTaxonomiquePresentation,
  // `split('|')[0]`), JAMAIS à l'adaptateur : « corriger » l'adaptateur vers des `id` simples
  // fusionnerait les nœuds homonymes (donnée fausse mais jolie). Ce test verrouille l'invariant.
  it('treemap → id path-based uniques même sur homonymes (split = présentation by design)', () => {
    // Deux feuilles de MÊME nom_valide sous deux familles différentes (homonymie).
    const { data } = ficheStructureToTreemapProps([
      structure({ cd_ref: '1', nom_valide: 'Homonyme sp.', famille: 'Turdidae' }),
      structure({ cd_ref: '2', nom_valide: 'Homonyme sp.', famille: 'Muscicapidae' }),
    ])
    const ids: string[] = []
    const walk = (n: { id: string; children?: any[] }) => {
      ids.push(n.id)
      n.children?.forEach(walk)
    }
    walk(data!)
    // Unicité globale : aucune collision d'id malgré le nom de feuille partagé.
    expect(new Set(ids).size).toBe(ids.length)
    // Les deux feuilles homonymes existent en tant qu'ids path-based DISTINCTS.
    const leaves = ids.filter((id) => id.startsWith('Homonyme sp.|'))
    expect(leaves).toHaveLength(2)
    expect(leaves[0]).not.toBe(leaves[1])
    // Le nom de tête (ce que la présentation affichera) est identique pour les deux.
    expect(leaves.every((id) => id.split('|')[0] === 'Homonyme sp.')).toBe(true)
  })

  // Régression — deux `cd_ref` DISTINCTS de MÊME `nom_valide` SOUS LA MÊME famille (cas réel :
  // observations identifiées au genre, ex. `Vertigo`/Vertiginidae sur la fiche Mollusca). L'ascendance
  // ne suffit PAS à désambiguïser (chemin identique) → le `cd_ref` doit entrer dans l'id de feuille,
  // sinon collision d'id → « two children with the same key » React (treemap ET sunburst).
  it('treemap → id de feuille uniques sur homonymes de MÊME famille (désambiguïsation cd_ref)', () => {
    const { data } = ficheStructureToTreemapProps([
      structure({ cd_ref: '186320', nom_valide: 'Vertigo', famille: 'Vertiginidae' }),
      structure({ cd_ref: '163459', nom_valide: 'Vertigo', famille: 'Vertiginidae' }),
    ])
    const ids: string[] = []
    const walk = (n: { id: string; children?: any[] }) => { ids.push(n.id); n.children?.forEach(walk) }
    walk(data!)
    expect(new Set(ids).size).toBe(ids.length) // aucune collision globale
    const leaves = ids.filter((id) => id.split('|')[0] === 'Vertigo')
    expect(leaves).toHaveLength(2)
    expect(leaves[0]).not.toBe(leaves[1])
    expect(leaves.every((id) => id.split('|')[0] === 'Vertigo')).toBe(true) // nom de tête préservé
  })

  it('sunburst → id de feuille uniques sur homonymes de MÊME famille (désambiguïsation cd_ref)', () => {
    const { data } = ficheStructureToSunburstProps([
      structure({ cd_ref: '186320', nom_valide: 'Vertigo', famille: 'Vertiginidae' }),
      structure({ cd_ref: '163459', nom_valide: 'Vertigo', famille: 'Vertiginidae' }),
    ])
    const ids: string[] = []
    const walk = (n: { id: string; children?: any[] }) => { ids.push(n.id); n.children?.forEach(walk) }
    walk(data!)
    expect(new Set(ids).size).toBe(ids.length)
    const leaves = ids.filter((id) => id.split('|')[0] === 'Vertigo')
    expect(leaves).toHaveLength(2)
    expect(leaves[0]).not.toBe(leaves[1])
  })
})

describe('adaptateur calendrier (16-1, espèce + taxon)', () => {
  it('journalier → props jours', () => {
    expect(ficheJournalierToCalendarProps([{ date_iso: '2021-05-01', nb_obs: 7 }]).data)
      .toEqual([{ day: '2021-05-01', value: 7 }])
  })
})

describe('heavyChartSelectionToFicheFilterEvent — bon axe', () => {
  it('date (calendar) → null : LECTURE SEULE depuis 17-4 (branche temporal retirée)', () => {
    // Le calendrier ne transmet plus d'onSelect (case calendarObs) ; même si un
    // geste dim:'date' était émis, il ne produit AUCUN événement de filtre.
    expect(heavyChartSelectionToFicheFilterEvent({ dim: 'date', value: '2021-05-01' }, 'Cal'))
      .toBeNull()
  })

  it('mois → axe temporal ; annee → axe anneeSelect (toggle du set, prep-postepic16-10)', () => {
    expect(heavyChartSelectionToFicheFilterEvent({ dim: 'mois', value: 3 }, 'X'))
      .toEqual({ axis: 'temporal', value: 3, source: 'X' })
    expect(heavyChartSelectionToFicheFilterEvent({ dim: 'annee', value: 2010 }, 'X'))
      .toEqual({ axis: 'anneeSelect', value: 2010, source: 'X' })
  })

  it('statuts câblés en 18-11 : redListCategory → listeRouge (code) ; statutReglementaire → tag', () => {
    // Le délégué partage le traducteur fiche : la conversion libellé→code/tag s'applique aussi
    // aux charts lourds (waffle/sankey/bump). 'VU' déjà-code (Sankey/Bump) → relayé tel quel.
    expect(heavyChartSelectionToFicheFilterEvent({ dim: 'redListCategory', value: 'VU' }, 'X'))
      .toEqual({ axis: 'listeRouge', value: 'VU', source: 'X' })
    expect(heavyChartSelectionToFicheFilterEvent({ dim: 'redListCategory', value: 'Vulnérable' }, 'X'))
      .toEqual({ axis: 'listeRouge', value: 'VU', source: 'X' })
    expect(heavyChartSelectionToFicheFilterEvent({ dim: 'statutReglementaire', value: 'Protégé' }, 'X'))
      .toEqual({ axis: 'statutReglementaire', value: 'protege', source: 'X' })
    // 'PN' (territoire) n'est pas un tag réglementaire fiche → inerte.
    expect(heavyChartSelectionToFicheFilterEvent({ dim: 'statutReglementaire', value: 'PN' }, 'X')).toBeNull()
  })

  // Story 18-9 : le délégué mappe désormais la hiérarchie taxo (mapping PUR, inerte sans câblage).
  it('hiérarchie taxo → axe groupe / taxo drill-down (story 18-9)', () => {
    expect(heavyChartSelectionToFicheFilterEvent({ dim: 'group2', value: 'Passereaux' }, 'X'))
      .toEqual({ axis: 'groupe', value: 'Passereaux', source: 'X' })
    expect(heavyChartSelectionToFicheFilterEvent({ dim: 'ordre', value: 'Passeriformes' }, 'X'))
      .toEqual({ axis: 'taxo', value: 'Passeriformes', col: 'ordre', source: 'X' })
    expect(heavyChartSelectionToFicheFilterEvent({ dim: 'famille', value: 'Turdidae' }, 'X'))
      .toEqual({ axis: 'taxo', value: 'Turdidae', col: 'famille', source: 'X' })
    // story S7 (ADR-18Cx-01 D2) — `groupe` (émis CODÉ EN DUR par `SankeyPresentation`) route désormais
    // sur l'axe `groupe` fiche (mono-niveau group2_inpn), comme `group2` (parité chord). Remplace l'ancien
    // comportement inerte (AD4, group1_inpn ≠ axe group2 — voidé pour la fiche par le sankey gestuel S7).
    expect(heavyChartSelectionToFicheFilterEvent({ dim: 'groupe', value: 'Oiseaux' }, 'X'))
      .toEqual({ axis: 'groupe', value: 'Oiseaux', source: 'X' })
  })
})

/* ------------------------------------------------------------------ */
/* Plafond de marks des formes hiérarchiques (S1 lot gel-navigateur)   */
/* ------------------------------------------------------------------ */

/**
 * Compte les **marks** effectivement posées par Nivo, pas les lignes en entrée : un off-by-one
 * dans le repli passerait inaperçu sur un compte d'entrée (AC2).
 *
 * ⚠️ Les deux formes ne comptent pas pareil : `ResponsiveTreeMap` a `leavesOnly=false` par
 * défaut ⇒ **tous** les nœuds, racine incluse ; le sunburst rend tous les nœuds **sauf** la
 * racine (l'arc central est le fond, pas une mark).
 */
function countNodes(node: { children?: unknown[] } | null): number {
  if (!node) return 0
  const children = (node.children ?? []) as { children?: unknown[] }[]
  return 1 + children.reduce((s, c) => s + countNodes(c), 0)
}
const countTreemapMarks = (n: TaxoNode | null): number => countNodes(n)
const countSunburstMarks = (n: SunburstNode | null): number => Math.max(0, countNodes(n) - 1)

describe('plafond de marks hiérarchiques (S1 — AC2)', () => {
  it('Insecta (7 450 espèces) : treemap ≤ 400 marks ET sunburst ≤ 400 marks', () => {
    const insecta = insectaStructureFixture()
    const treemap = countTreemapMarks(ficheStructureToTreemapProps(insecta).data)
    const sunburst = countSunburstMarks(ficheStructureToSunburstProps(insecta).data)
    expect(treemap).toBeLessThanOrEqual(400)
    expect(sunburst).toBeLessThanOrEqual(400)
    // Chiffres EXACTS — la fixture est déterministe, donc une dérive du repli se voit ici
    // même si elle reste sous la borne. Repli à l'ORDRE : 30 feuilles + le tronc
    // `root > Animalia > Arthropoda > Insecta` (4 nœuds) = 34 marks treemap ; le sunburst
    // ne rend pas la racine ⇒ 33. Avant le repli : 8 384 / 8 383 (T0 rouge consigné).
    expect({ treemap, sunburst }).toEqual({ treemap: 34, sunburst: 33 })
  })

  // AC3 — la borne ne doit pas appauvrir les petites fiches : elles gardent le grain ESPÈCE.
  it('petite famille (12 espèces) : le grain espèce est CONSERVÉ, aucun repli', () => {
    const petite = petiteFamilleFixture()
    const treemapData = ficheStructureToTreemapProps(petite).data
    // 12 espèces + tronc `root > Animalia > Chordata > Aves > Passeriformes > Turdidae` (6) = 18.
    expect(countTreemapMarks(treemapData)).toBe(18)
    // Les feuilles restent des ESPÈCES (`_level:'nom_valide'`), pas des familles repliées.
    const leafLevels = new Set<string>()
    const walk = (n: TaxoNode): void =>
      n.children?.length ? n.children.forEach(walk) : void leafLevels.add(n._level)
    walk(treemapData!)
    expect([...leafLevels]).toEqual(['nom_valide'])
  })

  // AC3 — preuve STRUCTURELLE, pas un compte : l'arbre complet (ids path-based, `_level`,
  // `value`, ORDRE des enfants) est comparé à un attendu écrit à la main. Un repli qui
  // recopierait, réordonnerait ou renuméroterait l'arbre d'une petite fiche casse ici.
  it('petite famille : arbre treemap COMPLET identique à l’attendu (ids, _level, value, ordre)', () => {
    const ANC = 'Turdidae|Passeriformes|Aves|Chordata|Animalia'
    // `nbEspeces` (story `backlog-vue-tableau-6`, D6-3) s'AJOUTE à chaque nœud pour la Vue tableau :
    // ids, niveaux, valeurs et ordre sont inchangés.
    expect(ficheStructureToTreemapProps(petiteFamilleFixture()).data).toEqual({
      id: 'Toutes les observations', _level: 'root', nbEspeces: 12,
      children: [{
        id: 'Animalia', _level: 'regne', nbEspeces: 12,
        children: [{
          id: 'Chordata|Animalia', _level: 'phylum', nbEspeces: 12,
          children: [{
            id: 'Aves|Chordata|Animalia', _level: 'classe', nbEspeces: 12,
            children: [{
              id: 'Passeriformes|Aves|Chordata|Animalia', _level: 'ordre', nbEspeces: 12,
              children: [{
                id: `${ANC}`, _level: 'famille', nbEspeces: 12,
                children: Array.from({ length: 12 }, (_, i) => ({
                  id: `Turdus espece ${i}|${ANC}|#${200_000 + i}`,
                  _level: 'nom_valide',
                  value: i + 1,
                  nbEspeces: 1,
                })),
              }],
            }],
          }],
        }],
      }],
    })
  })

  // Le chemin « rien à faire » ne doit ni recopier ni réordonner : sur une petite fiche,
  // l'adaptateur projette EXACTEMENT l'arbre du rollup (identité référentielle du repli).
  it('petite famille : le repli rend l’arbre du rollup à l’IDENTIQUE (référence, pas copie)', () => {
    const root = buildTaxoHierarchy(petiteFamilleFixture())
    expect(capTaxoHierarchy(root)).toBe(root)
  })

  /* AC4 / T8 — l'interaction existante survit au repli, SANS une ligne de câblage neuve.
     Un nœud d'ordre devenu FEUILLE doit continuer de porter son niveau sémantique : c'est lui
     (et pas la profondeur, ni le fait d'avoir des enfants) que lisent les deux handlers de
     clic. Si le repli produisait des feuilles « anonymes », le cross-filtre mourrait en
     silence — le chart resterait cliquable et plus rien ne se filtrerait. */
  it('Insecta : les feuilles repliées portent leur NIVEAU (ordre) → le cross-filtre survit', () => {
    const insecta = insectaStructureFixture()

    // Treemap : geste STRUCTUREL `{level, id}` → `taxoNodeSelectionToFicheFilterEvent`.
    const treemapLeaves: TaxoNode[] = []
    const walkT = (n: TaxoNode): void => {
      if (n.children?.length) n.children.forEach(walkT)
      else treemapLeaves.push(n)
    }
    walkT(ficheStructureToTreemapProps(insecta).data!)
    expect(treemapLeaves).toHaveLength(30)
    expect(new Set(treemapLeaves.map((l) => l._level))).toEqual(new Set(['ordre']))
    expect(taxoNodeSelectionToFicheFilterEvent(
      { level: treemapLeaves[0]._level, id: treemapLeaves[0].id }, 'treemapTaxo',
    )).toEqual({ axis: 'taxo', value: 'Ordre 0', col: 'ordre', source: 'treemapTaxo' })

    // Sunburst : le handler teste `node.data.level === 'ordre'` puis émet `{dim:'ordre'}`.
    const sunburstLeaves: SunburstNode[] = []
    const walkS = (n: SunburstNode): void => {
      if (n.children?.length) n.children.forEach(walkS)
      else sunburstLeaves.push(n)
    }
    walkS(ficheStructureToSunburstProps(insecta).data!)
    expect(sunburstLeaves).toHaveLength(30)
    expect(new Set(sunburstLeaves.map((l) => l.level))).toEqual(new Set(['ordre']))
    // Le label filtré est le nom de tête de l'id path-based — pas de suffixe `|#cd_ref`
    // sur une feuille non-espèce, donc `split('|')[0]` reste le nom du taxon.
    expect(sunburstLeaves[0].id.split('|')[0]).toBe('Ordre 0')
    expect(heavyChartSelectionToFicheFilterEvent(
      { dim: 'ordre', value: sunburstLeaves[0].id.split('|')[0] }, 'sunburstTaxo',
    )).toMatchObject({ axis: 'taxo', value: 'Ordre 0', col: 'ordre' })
  })
})
