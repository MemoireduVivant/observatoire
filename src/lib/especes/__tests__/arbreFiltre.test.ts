// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { buildTaxoTree, computeAggregates, type TaxonDatum } from '../buildTaxoTree'
import { buildClasseIndex, buildSiblingIndex } from '../partitionLayout'
import {
  DEFAULT_FILTRAGE,
  FILTRAGE_CHOICES,
  HYSTERESIS_AUTO,
  SEUIL_AUTO,
  arbreDeSource,
  elaguer,
  etatNoeud,
  filtresHorsLignee,
  isFiltrageChoice,
  libelleArbreReduit,
  libelleComptesNoeud,
  modeAutomatique,
  partActive,
  racineImplicite,
  readStoredFiltrage,
  resolveFiltrage,
  resoudreModeArbre,
  selectionDepuisCatalogues,
} from '../arbreFiltre'
import type { HierarchySource, TaxoSpecies } from '@/components/dashboards/representations/types'
import type { EspeceCatalogue } from '@/types/espece-catalogue'

// Fixture : deux règnes, trois familles d'oiseaux et une de plantes.
//   Animalia > Chordata > Aves > Passeriformes > { Paridae (1,2), Corvidae (3) }
//   Animalia > Chordata > Aves > Accipitriformes > Accipitridae (4)
//   Plantae > Tracheophyta > Magnoliopsida > Rosales > Rosaceae (5, 6)
const sp = (classe: string, ordre: string, famille: string, regne = 'Animalia', phylum = 'Chordata'): TaxoSpecies => ({
  regne,
  phylum,
  classe,
  ordre,
  famille,
})
const speciesData = new Map<string, TaxoSpecies>([
  ['1', sp('Aves', 'Passeriformes', 'Paridae')],
  ['2', sp('Aves', 'Passeriformes', 'Paridae')],
  ['3', sp('Aves', 'Passeriformes', 'Corvidae')],
  ['4', sp('Aves', 'Accipitriformes', 'Accipitridae')],
  ['5', sp('Magnoliopsida', 'Rosales', 'Rosaceae', 'Plantae', 'Tracheophyta')],
  ['6', sp('Magnoliopsida', 'Rosales', 'Rosaceae', 'Plantae', 'Tracheophyta')],
])
const tous = new Set(speciesData.keys())
const source: HierarchySource = { speciesData, observedCdRefs: tous, cdRefByNode: new Map() }

function trouver(arbre: TaxonDatum | null, ...noms: string[]): TaxonDatum | undefined {
  let n: TaxonDatum | undefined = arbre ?? undefined
  for (const nom of noms) n = n?.children?.find((c) => c.name === nom)
  return n
}

function noms(arbre: TaxonDatum | null): string[] {
  const out: string[] = []
  const visit = (n: TaxonDatum) => {
    out.push(n.name)
    n.children?.forEach(visit)
  }
  if (arbre) visit(arbre)
  return out
}

describe('buildTaxoTree annoté (AC1, AC3)', () => {
  it('sans filtrage, aucun nœud ne porte retenues ni total (statu quo)', () => {
    const a = buildTaxoTree(speciesData, tous)
    expect(noms(a).length).toBeGreaterThan(0)
    const visit = (n: TaxonDatum) => {
      expect(n.retenues).toBeUndefined()
      expect(n.total).toBeUndefined()
      n.children?.forEach(visit)
    }
    visit(a!)
  })

  it('compte les retenues et le total par nœud, sous-arbre compris', () => {
    const a = buildTaxoTree(speciesData, tous, undefined, { selection: new Set(['1', '3']) })
    expect(a!.retenues).toBe(2)
    expect(a!.total).toBe(6)
    expect(trouver(a, 'Animalia', 'Chordata', 'Aves')).toMatchObject({ retenues: 2, total: 4 })
    expect(trouver(a, 'Animalia', 'Chordata', 'Aves', 'Passeriformes', 'Paridae')).toMatchObject({ retenues: 1, total: 2 })
    expect(trouver(a, 'Plantae')).toMatchObject({ retenues: 0, total: 2 })
  })

  it('compte en espèces distinctes : une sous-espèce et son espèce ne comptent qu’une fois (INV-004)', () => {
    const data = new Map<string, TaxoSpecies>([
      ['10', { ...sp('Aves', 'Passeriformes', 'Paridae'), cdRefSp: 10 }],
      ['11', { ...sp('Aves', 'Passeriformes', 'Paridae'), cdRefSp: 10 }],
    ])
    const a = buildTaxoTree(data, new Set(['10', '11']), undefined, { selection: new Set(['10', '11']) })
    expect(a!.retenues).toBe(1)
    expect(a!.total).toBe(1)
  })
})

describe('etatNoeud (AC1)', () => {
  it('sans filtre, tout nœud est actif', () => {
    expect(etatNoeud({})).toBe('actif')
  })
  it('retenues > 0 : actif ; 0 : éteint', () => {
    expect(etatNoeud({ retenues: 3 })).toBe('actif')
    expect(etatNoeud({ retenues: 0 })).toBe('eteint')
  })
})

describe('elaguer (AC1, AC3)', () => {
  const annote = () => buildTaxoTree(speciesData, tous, undefined, { selection: new Set(['3']) })

  it('sélection étroite : seuls les ancêtres des espèces retenues restent', () => {
    const e = elaguer(annote()!)
    expect(noms(e)).toEqual(['Vivant', 'Animalia', 'Chordata', 'Aves', 'Passeriformes', 'Corvidae'])
  })

  it('la valeur suit la sélection, le total reste celui du catalogue', () => {
    const e = elaguer(annote()!)!
    computeAggregates(e)
    expect(e.value).toBe(1)
    const aves = trouver(e, 'Animalia', 'Chordata', 'Aves')!
    expect(aves.value).toBe(1)
    expect(aves.retenues).toBe(1)
    expect(aves.total).toBe(4)
  })

  it('sélection totale : l’arbre garde tous ses nœuds', () => {
    const a = buildTaxoTree(speciesData, tous, undefined, { selection: tous })
    expect(noms(elaguer(a!))).toEqual(noms(buildTaxoTree(speciesData, tous)))
  })

  it('sélection vide : rien ne reste', () => {
    const a = buildTaxoTree(speciesData, tous, undefined, { selection: new Set() })
    expect(elaguer(a!)).toBeNull()
  })

  it('arbre non annoté : rendu tel quel (aucun filtre, rien à élaguer)', () => {
    const a = buildTaxoTree(speciesData, tous)!
    expect(elaguer(a)).toBe(a)
  })

  it('garde la part PROPRE retenue d’un nœud interne dont tous les enfants tombent (INV-008)', () => {
    // L'espèce 20 s'arrête sur l'ordre (famille non renseignée) ; 21 continue vers une famille.
    const data = new Map<string, TaxoSpecies>([
      ['20', { regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: null }],
      ['21', sp('Aves', 'Passeriformes', 'Paridae')],
    ])
    const a = buildTaxoTree(data, new Set(['20', '21']), undefined, { selection: new Set(['20']) })
    const e = elaguer(a!)!
    computeAggregates(e)
    const ordre = trouver(e, 'Animalia', 'Chordata', 'Aves', 'Passeriformes')!
    expect(ordre.children ?? []).toHaveLength(0)
    expect(ordre.value).toBe(1)
    expect(e.value).toBe(1)
  })
})

describe('arbreDeSource (AC1 : les représentations reçoivent un arbre déjà élagué)', () => {
  it('sans filtrage : exactement buildTaxoTree', () => {
    expect(arbreDeSource(source)).toEqual(buildTaxoTree(speciesData, tous, source.cdRefByNode))
  })
  it('mode griser : arbre entier, annoté', () => {
    const a = arbreDeSource({ ...source, filtrage: { selection: new Set(['5']), mode: 'griser' } })
    expect(noms(a)).toEqual(noms(buildTaxoTree(speciesData, tous)))
    expect(trouver(a, 'Animalia')!.retenues).toBe(0)
  })
  it('mode retirer : arbre élagué', () => {
    const a = arbreDeSource({ ...source, filtrage: { selection: new Set(['5']), mode: 'retirer' } })
    expect(noms(a)).toEqual(['Vivant', 'Plantae', 'Tracheophyta', 'Magnoliopsida', 'Rosales', 'Rosaceae'])
  })
})

describe('partActive', () => {
  it('part des nœuds actifs, racine exclue', () => {
    // 13 nœuds hors racine ; sélection {3} : Animalia, Chordata, Aves, Passeriformes, Corvidae actifs.
    const a = buildTaxoTree(speciesData, tous, undefined, { selection: new Set(['3']) })!
    expect(partActive(a)).toBeCloseTo(5 / 13)
  })
  it('sans annotation : tout est actif', () => {
    expect(partActive(buildTaxoTree(speciesData, tous)!)).toBe(1)
  })
})

describe('libellés (gate visuel du 2026-10-02)', () => {
  it('pastille en ESPÈCES, jamais en « groupes » (mot réservé au groupe INPN)', () => {
    expect(libelleArbreReduit({ retenues: 601, total: 11089 })).toBe(
      'Arbre réduit aux 601 espèces retenues (sur 11\u202f089)'
    )
    expect(libelleArbreReduit({ retenues: 1, total: 6 })).toBe('Arbre réduit à 1 espèce retenue (sur 6)')
    expect(libelleArbreReduit({})).toBeNull()
  })
  it('« 4 sur 61 » seulement quand il apprend quelque chose', () => {
    expect(libelleComptesNoeud({ retenues: 4, total: 61 })).toBe('4 sur 61 espèces')
    expect(libelleComptesNoeud({ retenues: 1200, total: 9549 })).toBe('1\u202f200 sur 9\u202f549 espèces')
    expect(libelleComptesNoeud({ retenues: 0, total: 3 })).toBe('0 sur 3 espèces')
  })
  it('« 10 sur 10 » est redit comme avant : null, la ligne historique reste', () => {
    expect(libelleComptesNoeud({ retenues: 10, total: 10 })).toBeNull()
    expect(libelleComptesNoeud({})).toBeNull()
  })
})

describe('couleurs stables en mode retirer (gate visuel du 2026-10-02)', () => {
  it('⭐ chaque nœud élagué garde les index de teinte de l’arbre COMPLET', () => {
    const complet = buildTaxoTree(speciesData, tous)!
    const classes = buildClasseIndex(complet)
    const fratries = buildSiblingIndex(complet)
    const attendu = (n: TaxonDatum) => ({ classe: classes.get(n), fratrie: fratries.get(n) })
    const plantesComplet = trouver(complet, 'Plantae', 'Tracheophyta', 'Magnoliopsida')!
    const e = arbreDeSource({ ...source, filtrage: { selection: new Set(['5']), mode: 'retirer' } })!
    const plantes = trouver(e, 'Plantae', 'Tracheophyta', 'Magnoliopsida')!
    // Dans l'arbre élagué, Plantae devient le premier règne : sans index stocké, il prendrait
    // l'index de fratrie 0 et la classe 0, donc la teinte des Oiseaux.
    expect(buildSiblingIndex(e).get(trouver(e, 'Plantae')!)).toBe(fratries.get(trouver(complet, 'Plantae')!))
    expect(buildClasseIndex(e).get(plantes)).toBe(attendu(plantesComplet).classe)
    expect(attendu(plantesComplet).classe).not.toBe(0)
  })
  it('sans filtrage, aucun index n’est stocké (statu quo)', () => {
    const a = arbreDeSource(source)!
    expect(trouver(a, 'Plantae')!.indexClasse).toBeUndefined()
    expect(trouver(a, 'Plantae')!.indexFratrie).toBeUndefined()
  })
})

describe('racineImplicite : l’arbre élagué s’ouvre comme après un double clic', () => {
  it('⭐ descend la chaîne à enfant unique jusqu’au premier nœud qui se ramifie', () => {
    const e = arbreDeSource({ ...source, filtrage: { selection: new Set(['1', '3', '4']), mode: 'retirer' } })!
    expect(racineImplicite(e)?.map((n) => n.name)).toEqual(['Animalia', 'Chordata', 'Aves'])
  })
  it('s’arrête avant une feuille : une racine sans enfant ferait un dessin vide', () => {
    const e = arbreDeSource({ ...source, filtrage: { selection: new Set(['3']), mode: 'retirer' } })!
    expect(racineImplicite(e)?.map((n) => n.name)).toEqual(['Animalia', 'Chordata', 'Aves', 'Passeriformes'])
  })
  it('plusieurs règnes retenus : pas de racine implicite (vue globale)', () => {
    const e = arbreDeSource({ ...source, filtrage: { selection: new Set(['1', '5']), mode: 'retirer' } })!
    expect(racineImplicite(e)).toBeNull()
  })
  it('arbre non élagué : null', () => {
    expect(racineImplicite(arbreDeSource(source))).toBeNull()
    expect(racineImplicite(null)).toBeNull()
  })
})

describe('modeAutomatique : seuil et hystérésis (AC2)', () => {
  const haut = SEUIL_AUTO + HYSTERESIS_AUTO
  const bas = SEUIL_AUTO - HYSTERESIS_AUTO

  it('sélection large : griser ; étroite : retirer', () => {
    expect(modeAutomatique(0.9, null)).toBe('griser')
    expect(modeAutomatique(0.05, null)).toBe('retirer')
  })
  it('sans mode précédent, le seuil seul décide dans la bande', () => {
    expect(modeAutomatique(SEUIL_AUTO + 0.01, null)).toBe('griser')
    expect(modeAutomatique(SEUIL_AUTO - 0.01, null)).toBe('retirer')
  })
  it('dans la bande, le mode précédent tient (pas de bascule à chaque clic)', () => {
    expect(modeAutomatique(SEUIL_AUTO - 0.01, 'griser')).toBe('griser')
    expect(modeAutomatique(SEUIL_AUTO + 0.01, 'retirer')).toBe('retirer')
  })
  it('franchir la bande bascule, dans un sens et dans l’autre', () => {
    expect(modeAutomatique(bas - 0.001, 'griser')).toBe('retirer')
    expect(modeAutomatique(haut + 0.001, 'retirer')).toBe('griser')
  })
})

describe('resoudreModeArbre', () => {
  const annote = (sel: string[]) => buildTaxoTree(speciesData, tous, undefined, { selection: new Set(sel) })

  it('aucune sélection : complet, quel que soit le réglage', () => {
    for (const choix of FILTRAGE_CHOICES) expect(resoudreModeArbre(choix, null, null)).toBe('complet')
  })
  it('forçage admin : le réglage décide', () => {
    expect(resoudreModeArbre('griser', annote(['3']), null)).toBe('griser')
    expect(resoudreModeArbre('retirer', annote(['1', '2', '3', '4', '5']), null)).toBe('retirer')
  })
  it('auto : la part des nœuds actifs décide', () => {
    expect(resoudreModeArbre('auto', annote(['1', '2', '3', '4', '5']), null)).toBe('griser')
    // {5} : Plantae, Tracheophyta, Magnoliopsida, Rosales, Rosaceae = 5/13 > 0,35 ⇒ griser.
    expect(resoudreModeArbre('auto', annote(['5']), null)).toBe('griser')
    // {4} : Animalia, Chordata, Aves, Accipitriformes, Accipitridae = 5/13 ⇒ griser aussi.
    // Une famille sur une fixture plus grande tombe sous le seuil : voir le test suivant.
  })
  it('auto : une sélection étroite sur un arbre large retire', () => {
    const data = new Map<string, TaxoSpecies>()
    for (let i = 0; i < 40; i++) data.set(String(i), sp(`C${i % 4}`, `O${i % 8}`, `F${i}`))
    const a = buildTaxoTree(data, new Set(data.keys()), undefined, { selection: new Set(['0']) })
    expect(resoudreModeArbre('auto', a, null)).toBe('retirer')
  })
  it('rien de retenu : griser, jamais un arbre vide', () => {
    expect(resoudreModeArbre('retirer', annote([]), null)).toBe('griser')
    expect(resoudreModeArbre('auto', annote([]), null)).toBe('griser')
  })
})

describe('réglage admin `filtrage` (AC4)', () => {
  it('liste fermée, défaut auto', () => {
    expect(FILTRAGE_CHOICES).toEqual(['auto', 'griser', 'retirer'])
    expect(DEFAULT_FILTRAGE).toBe('auto')
  })
  it('hors liste ⇒ défaut à la lecture, jamais d’arrondi', () => {
    expect(resolveFiltrage(undefined)).toBe('auto')
    expect(resolveFiltrage('masquer')).toBe('auto')
    expect(resolveFiltrage(1)).toBe('auto')
    expect(resolveFiltrage('retirer')).toBe('retirer')
    expect(isFiltrageChoice('griser')).toBe(true)
    expect(isFiltrageChoice('Griser')).toBe(false)
  })
  it('lecture à la racine de representations_config seulement', () => {
    expect(readStoredFiltrage({ filtrage: 'griser' })).toBe('griser')
    expect(readStoredFiltrage({ radial: { filtrage: 'griser' } })).toBeUndefined()
    expect(readStoredFiltrage(null)).toBeUndefined()
    expect(readStoredFiltrage('x')).toBeUndefined()
  })
})

describe('sélection de l’arbre', () => {
  const e = (cd_ref: number): EspeceCatalogue => ({ cd_ref }) as EspeceCatalogue

  it('null quand les filtres n’ont rien retiré (même référence)', () => {
    const cat = [e(1), e(2)]
    expect(selectionDepuisCatalogues(cat, cat)).toBeNull()
  })
  it('les cd_ref retenus, en clé de la source', () => {
    const cat = [e(1), e(2), e(3)]
    expect(selectionDepuisCatalogues(cat, [e(2)])).toEqual(new Set(['2']))
  })
  it('les clés de lignée sont retirées, les autres filtres restent', () => {
    const f = filtresHorsLignee({
      selectedRegne: 'Animalia',
      selectedPhylum: 'Chordata',
      selectedClasse: 'Aves',
      selectedOrdre: ['Passeriformes'],
      selectedFamille: 'Paridae',
      selectedGroup2: 'Oiseaux',
      selectedRedListCategory: ['VU'],
      selectedLrPortee: 'nationale',
      selectedLrRegion: null,
      selectedStatutReglementaire: ['Protection nationale'],
    })
    expect(f).toEqual({
      selectedRegne: null,
      selectedPhylum: null,
      selectedClasse: null,
      selectedOrdre: null,
      selectedFamille: null,
      selectedGroup2: 'Oiseaux',
      selectedRedListCategory: ['VU'],
      selectedLrPortee: 'nationale',
      selectedLrRegion: null,
      selectedStatutReglementaire: ['Protection nationale'],
    })
  })
})
