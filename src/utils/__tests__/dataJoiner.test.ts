// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { joinSpeciesData, joinCommuneData, buildSpeciesRepresentatives, repartitionListeRougeParCategorie } from '../dataJoiner'
import { DEFINITION_PATRIMONIALE_DEFAUT, type DefinitionPatrimoniale } from '@/lib/patrimoniale'
import type { SpeciesData } from '../dataJoiner'
import type { SyntheseInsee, PhenoMoisInsee, Taxonomie, ListeRouge, Statut } from '../../types'

// --- Fixtures ---

const makeSynthese = (insee: string, cdRef: string, nbObs = 1): SyntheseInsee => ({
  'Insee (Synthese!Insee)': insee,
  'An Obs': 2023,
  'Cd Ref': cdRef,
  'Nb Obs': nbObs,
})

const makePheno = (insee: string, cdRef: string, mois = 1, nb = 5): PhenoMoisInsee => ({
  'Insee (Pheno!Mois!Insee)': insee,
  'Mois Obs': mois,
  'CD REF (pheno!mois!insee)': cdRef,
  'Nb Donnees': nb,
})

const makeTaxonomie = (cdRef: string, cdNomOverride?: string): Taxonomie => ({
  'Cd Nom': cdNomOverride ?? cdRef,
  'CD REF (taxonomie)': cdRef,
  'Nom Valide': `Espece ${cdRef}`,
  'Nom Complet': `Espece complète ${cdRef}`,
  'Nom Vern': `Nom vern ${cdRef}`,
  'Group1 Inpn': 'Oiseaux',
  'Group2 Inpn': 'Passereaux',
  'Group3 Inpn': '',
  'Ordre': 'Passeriformes',
  'Famille': 'Turdidae',
  'Classe': 'Aves',
  'Phylum': 'Chordata',
  'Regne': 'Animalia',
  'Rang': 'ES',
  'Sous Famille': '',
  'Tribu': '',
  'URL': '',
  'Gbif Id': '',
  'Afficher Niveau': '',
  'Afficher Niveau good': '',
  'Habitat': '',
})

// ⚠️ `Lb Adm Tr` porte le `cd_sig` (la route y projette `v.cd_sig`), jamais un libellé : la
// fixture d'origine y mettait « France métropolitaine », et `porteeLr` compare ce champ à la
// région de référence du tenant. Une fixture qui ne ressemble pas à la route teste autre chose.
const makeListeRouge = (
  cdRef: string,
  codeStatut = 'LC',
  cdTypeStatut = 'LRN',
  cdSig = 'TERFXFR',
  cdDoc: string | null = null
): ListeRouge => ({
  'CD NOM (lists!rouges)': cdRef,
  'Code Statut': codeStatut,
  'Label Statut': `Libellé ${codeStatut}`,
  'Lb Adm Tr': cdSig,
  'Lb Type Statut': `Liste rouge ${cdTypeStatut}`,
  'CD TYPE STATUT (lists!rouges)': cdTypeStatut,
  'REGROUPEMENT TYPE (lists!rouges)': 'Liste rouge',
  'CD DOC (lists!rouges)': cdDoc,
})

const makeStatut = (cdRef: string): Statut => ({
  'CD NOM (statuts)': cdRef,
  'CD TYPE STATUT (statuts)': 'PD',
  'CODE STATUT (statuts)': 'PN',
  'LABEL STATUT (statuts)': 'Protection nationale',
  'LB TYPE STATUT (statuts)': 'Protection',
})

// --- Tests joinSpeciesData ---

describe('joinSpeciesData', () => {
  it('retourne une Map vide si syntheseData est vide', () => {
    const result = joinSpeciesData([], [makeTaxonomie('123')], [], [], [], null, DEFINITION_PATRIMONIALE_DEFAUT)
    expect(result.size).toBe(0)
  })

  it('retourne une Map vide si taxonomieData est vide', () => {
    const result = joinSpeciesData([makeSynthese('80001', '123')], [], [], [], [], null, DEFINITION_PATRIMONIALE_DEFAUT)
    expect(result.size).toBe(0)
  })

  it('ignore silencieusement une observation avec cd_ref absent de la taxonomie (pas d\'erreur)', () => {
    const synthese = [
      makeSynthese('80001', 'ABSENT'),
      makeSynthese('80001', '456'),
    ]
    const taxonomie = [makeTaxonomie('456')]
    // Pas d'erreur attendue, seul cd_ref='456' doit apparaître
    expect(() => joinSpeciesData(synthese, taxonomie, [], [], [], null, DEFINITION_PATRIMONIALE_DEFAUT)).not.toThrow()
    const result = joinSpeciesData(synthese, taxonomie, [], [], [], null, DEFINITION_PATRIMONIALE_DEFAUT)
    expect(result.has('ABSENT')).toBe(false)
    expect(result.has('456')).toBe(true)
  })

  it('enrichit correctement une espèce avec sa taxonomie', () => {
    const result = joinSpeciesData(
      [makeSynthese('80001', '123')],
      [makeTaxonomie('123')],
      [],
      [],
      [],
      null,
      DEFINITION_PATRIMONIALE_DEFAUT
    )
    const species = result.get('123')
    expect(species).toBeDefined()
    expect(species!.nomValide).toBe('Espece 123')
    expect(species!.groupe).toBe('Oiseaux')
  })

  it('associe la liste rouge si présente', () => {
    const result = joinSpeciesData(
      [makeSynthese('80001', '123')],
      [makeTaxonomie('123')],
      [makeListeRouge('123')],
      [],
      [],
      null,
      DEFINITION_PATRIMONIALE_DEFAUT
    )
    expect(result.get('123')!.listeRouge).toBeDefined()
    expect(result.get('123')!.listeRouge!['Code Statut']).toBe('LC')
  })

  it('laisse listeRouge undefined si absente', () => {
    const result = joinSpeciesData(
      [makeSynthese('80001', '123')],
      [makeTaxonomie('123')],
      [],
      [],
      [],
      null,
      DEFINITION_PATRIMONIALE_DEFAUT
    )
    expect(result.get('123')!.listeRouge).toBeUndefined()
  })

  it('associe les statuts correspondants', () => {
    const result = joinSpeciesData(
      [makeSynthese('80001', '123')],
      [makeTaxonomie('123')],
      [],
      [makeStatut('123'), makeStatut('456')],
      [],
      null,
      DEFINITION_PATRIMONIALE_DEFAUT
    )
    expect(result.get('123')!.statuts).toHaveLength(1)
    expect(result.get('123')!.statuts[0]['CD NOM (statuts)']).toBe('123')
  })

  it('associe la liste rouge correctement quand cdRef ≠ cdNom (synonyme)', () => {
    // Obs utilise cdRef='100' (taxon valide)
    // Taxonomie : cdNom='200' (synonyme), cdRef='100' (référence)
    // LR stockée sous cdNom='200' dans le CSV source
    const result = joinSpeciesData(
      [makeSynthese('80001', '100')],
      [makeTaxonomie('100', '200')],  // cdRef=100, cdNom=200
      [makeListeRouge('200')],        // LR keyed par cdNom=200
      [],
      [],
      null,
      DEFINITION_PATRIMONIALE_DEFAUT
    )
    expect(result.get('100')!.listeRouge).toBeDefined()
    expect(result.get('100')!.listeRouge!['Code Statut']).toBe('LC')
  })

  it('accumule les observations pour une même espèce sur plusieurs communes', () => {
    const result = joinSpeciesData(
      [makeSynthese('80001', '123'), makeSynthese('80002', '123')],
      [makeTaxonomie('123')],
      [],
      [],
      [],
      null,
      DEFINITION_PATRIMONIALE_DEFAUT
    )
    expect(result.get('123')!.observations).toHaveLength(2)
  })

  it('ne contient pas le champ urlInpn dans les SpeciesData produits', () => {
    const result = joinSpeciesData(
      [makeSynthese('80001', '123'), makeSynthese('80002', '456')],
      [makeTaxonomie('123'), makeTaxonomie('456')],
      [],
      [],
      [],
      null,
      DEFINITION_PATRIMONIALE_DEFAUT
    )
    result.forEach((species) => {
      expect(species).not.toHaveProperty('urlInpn')
    })
  })
})

// --- Story backlog-lr-territoire-verdict-partage (AC4) : la Liste rouge retenue ne dépend
// plus de l'ordre des lignes ---
//
// ⚠️ Avant la story, `joinSpeciesData` faisait `Map.set` sur chaque ligne LR : la DERNIÈRE lue
// gagnait, et la route n'a pas (et ne doit pas avoir, INV-007) d'`ORDER BY`. Le badge suivait
// donc le plan PostgreSQL : mesuré sur Cap Biodiversité le 2026-10-07, 309 taxons sur 2 607
// affichaient un autre code que leur fiche, dont `LC → CR` 18 fois. Ces tests servent les
// lignes du Butor étoilé et de la Pie-grièche grise dans TOUTES les permutations.

/** Toutes les permutations d'un tableau (5 lignes → 120 ordres). */
function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [items.slice()]
  const out: T[][] = []
  items.forEach((item, i) => {
    const reste = [...items.slice(0, i), ...items.slice(i + 1)]
    for (const p of permutations(reste)) out.push([item, ...p])
  })
  return out
}

describe('joinSpeciesData — Liste rouge retenue par la règle partagée (INV-007)', () => {
  const REGION_CAP_BIODIV = ['INSEER31', 'INSEER32']

  // Lignes mesurées sur la réponse publique de Cap Biodiversité (mesure du 2026-10-07).
  const BUTOR = [
    makeListeRouge('2473', 'CR', 'LRR', 'INSEER31'),
    makeListeRouge('2473', 'VU', 'LRN', 'TERFXFR'),
    makeListeRouge('2473', 'NA', 'LRN', 'TERFXFR'),
    makeListeRouge('2473', 'LC', 'LRE', 'EUROPE'),
    makeListeRouge('2473', 'LC', 'LRM', 'WORLD'),
  ]
  const PIE_GRIECHE = [
    makeListeRouge('3814', 'RE', 'LRR', 'INSEER31'),
    makeListeRouge('3814', 'EN', 'LRN', 'TERFXFR'),
    makeListeRouge('3814', 'NA', 'LRN', 'TERFXFR'),
    makeListeRouge('3814', 'LC', 'LRE', 'EUROPE'),
    makeListeRouge('3814', 'LC', 'LRM', 'WORLD'),
  ]

  const codeRetenu = (
    cdRef: string,
    lignes: ListeRouge[],
    regionRef: string[],
    listePreferee: string | null
  ): string | undefined =>
    joinSpeciesData(
      [makeSynthese('80001', cdRef)],
      [makeTaxonomie(cdRef)],
      lignes,
      [],
      regionRef,
      listePreferee,
      DEFINITION_PATRIMONIALE_DEFAUT
    ).get(cdRef)?.listeRouge?.['Code Statut']

  it('Butor étoilé : CR dans les 120 ordres, la régionale du tenant étant privilégiée', () => {
    const codes = new Set(
      permutations(BUTOR).map((p) => codeRetenu('2473', p, REGION_CAP_BIODIV, 'LRR|INSEER31'))
    )
    expect([...codes]).toEqual(['CR'])
  })

  it('Butor étoilé : VU dans les 120 ordres, la nationale étant privilégiée', () => {
    const codes = new Set(
      permutations(BUTOR).map((p) => codeRetenu('2473', p, REGION_CAP_BIODIV, 'LRN|TERFXFR'))
    )
    expect([...codes]).toEqual(['VU'])
  })

  it('Pie-grièche grise : RE dans les 120 ordres', () => {
    const codes = new Set(
      permutations(PIE_GRIECHE).map((p) => codeRetenu('3814', p, REGION_CAP_BIODIV, 'LRR|INSEER31'))
    )
    expect([...codes]).toEqual(['RE'])
  })

  it('pose la LIGNE D’ORIGINE retenue, pas une ligne recomposée', () => {
    const lignes = [...BUTOR].reverse()
    const sp = joinSpeciesData(
      [makeSynthese('80001', '2473')],
      [makeTaxonomie('2473')],
      lignes,
      [],
      REGION_CAP_BIODIV,
      'LRR|INSEER31',
      DEFINITION_PATRIMONIALE_DEFAUT
    ).get('2473')
    // Identité d'objet : les lecteurs aval (exports, Sankey…) lisent tous les champs de la
    // ligne, libellé et `Lb Adm Tr` compris ; ils doivent dire la même liste que le code.
    expect(sp?.listeRouge).toBe(lignes.find((l) => l['Lb Adm Tr'] === 'INSEER31'))
  })

  it('deux lignes LR par espèce : la plus grave de même portée, quel que soit l’ordre', () => {
    // Le cas absent de la suite d'origine, qui ne servait jamais qu'une ligne par espèce.
    const deux = [makeListeRouge('123', 'VU'), makeListeRouge('123', 'EN')]
    expect(codeRetenu('123', deux, [], null)).toBe('EN')
    expect(codeRetenu('123', [...deux].reverse(), [], null)).toBe('EN')
  })

  it('deux lignes identiques au cd_doc près : le départage final tranche, pas l’ordre', () => {
    const a = makeListeRouge('123', 'VU', 'LRN', 'TERFXFR', '200')
    const b = makeListeRouge('123', 'VU', 'LRN', 'TERFXFR', '100')
    const retenue = (lignes: ListeRouge[]) =>
      joinSpeciesData([makeSynthese('80001', '123')], [makeTaxonomie('123')], lignes, [], [], null, DEFINITION_PATRIMONIALE_DEFAUT)
        .get('123')?.listeRouge
    expect(retenue([a, b])).toBe(b)
    expect(retenue([b, a])).toBe(b)
  })

  it('les lignes d’un synonyme rejoignent celles du taxon valide avant la sélection', () => {
    // cd_nom 200 est un synonyme de 100 : ses lignes et celles de 100 forment UN seul groupe.
    const lignes = [makeListeRouge('100', 'LC'), makeListeRouge('200', 'EN')]
    const res = (l: ListeRouge[]) =>
      joinSpeciesData(
        [makeSynthese('80001', '100')],
        [makeTaxonomie('100', '200')],
        l,
        [],
        [],
        null,
        DEFINITION_PATRIMONIALE_DEFAUT
      ).get('100')?.listeRouge?.['Code Statut']
    expect(res(lignes)).toBe('EN')
    expect(res([...lignes].reverse())).toBe('EN')
  })

  it('aucune ligne exploitable (code vide) : listeRouge reste undefined', () => {
    expect(codeRetenu('123', [makeListeRouge('123', '')], [], null)).toBeUndefined()
  })

  it('une réponse antérieure à la projection (sans colonnes de type) se replie sur le libellé du type', () => {
    // Cache CDN ou source legacy : sans repli, `isLR` rejetterait toute ligne et plus aucun badge
    // ne s'afficherait, sans erreur.
    const nue: ListeRouge = {
      'CD NOM (lists!rouges)': '123',
      'Code Statut': 'VU',
      'Label Statut': 'Vulnérable',
      'Lb Adm Tr': 'TERFXFR',
      'Lb Type Statut': 'Liste rouge nationale',
    }
    expect(codeRetenu('123', [nue], [], null)).toBe('VU')
  })

  // --- Story backlog-liste-patrimoniale-colonnes-lr (AC1) : une ligne retenue PAR LISTE ---
  const parListe = (
    cdRef: string,
    lignes: ListeRouge[],
    listePreferee: string | null = 'LRR|INSEER31'
  ): Record<string, string> => {
    const table = joinSpeciesData(
      [makeSynthese('80001', cdRef)],
      [makeTaxonomie(cdRef)],
      lignes,
      [],
      REGION_CAP_BIODIV,
      listePreferee,
      DEFINITION_PATRIMONIALE_DEFAUT
    ).get(cdRef)?.lrParListe ?? {}
    // Clés triées : l'ordre d'insertion suit celui des lignes, seul le CONTENU doit être stable.
    return Object.fromEntries(
      Object.keys(table).sort().map((k) => [k, table[k]['Code Statut']])
    )
  }

  it('lrParListe : le Butor donne CR sous la régionale et VU sous la nationale, dans les 120 ordres', () => {
    const vus = new Set(permutations(BUTOR).map((p) => JSON.stringify(parListe('2473', p))))
    expect([...vus]).toHaveLength(1)
    expect(parListe('2473', BUTOR)).toEqual({
      'LRR|INSEER31': 'CR',
      'LRN|TERFXFR': 'VU',
      'LRE|EUROPE': 'LC',
      'LRM|WORLD': 'LC',
    })
  })

  it('lrParListe : la préférence du tenant ne change pas la ligne d’une liste', () => {
    for (const pref of ['LRR|INSEER31', 'LRN|TERFXFR', null]) {
      expect(parListe('2473', [...BUTOR].reverse(), pref)['LRN|TERFXFR']).toBe('VU')
    }
  })

  it('lrParListe : la Pie-grièche grise donne RE sous la régionale et EN sous la nationale', () => {
    const vus = new Set(permutations(PIE_GRIECHE).map((p) => JSON.stringify(parListe('3814', p))))
    expect([...vus]).toHaveLength(1)
    const t = parListe('3814', PIE_GRIECHE)
    expect(t['LRR|INSEER31']).toBe('RE')
    expect(t['LRN|TERFXFR']).toBe('EN')
  })

  it('lrParListe : chaque entrée est la LIGNE D’ORIGINE, pas une copie', () => {
    const sp = joinSpeciesData(
      [makeSynthese('80001', '2473')],
      [makeTaxonomie('2473')],
      BUTOR,
      [],
      REGION_CAP_BIODIV,
      'LRR|INSEER31',
      DEFINITION_PATRIMONIALE_DEFAUT
    ).get('2473')
    expect(sp?.lrParListe['LRN|TERFXFR']).toBe(BUTOR[1])
    // Le verdict reste la ligne de la liste privilégiée.
    expect(sp?.listeRouge).toBe(BUTOR[0])
  })

  it('lrParListe : un synonyme alimente la table de son cd_ref', () => {
    const lignes = [makeListeRouge('100', 'LC', 'LRE', 'EUROPE'), makeListeRouge('200', 'EN', 'LRN', 'TERFXFR')]
    const sp = joinSpeciesData(
      [makeSynthese('80001', '100')],
      [makeTaxonomie('100', '200')],
      lignes,
      [],
      [],
      null,
      DEFINITION_PATRIMONIALE_DEFAUT
    ).get('100')
    expect(sp?.lrParListe['LRN|TERFXFR']?.['Code Statut']).toBe('EN')
    expect(sp?.lrParListe['LRE|EUROPE']?.['Code Statut']).toBe('LC')
  })

  it('lrParListe : une ligne sans cd_type_statut (réponse legacy) n’entre pas dans la table', () => {
    const nue: ListeRouge = {
      'CD NOM (lists!rouges)': '123',
      'Code Statut': 'VU',
      'Label Statut': 'Vulnérable',
      'Lb Adm Tr': 'TERFXFR',
      'Lb Type Statut': 'Liste rouge nationale',
    }
    const sp = joinSpeciesData([makeSynthese('80001', '123')], [makeTaxonomie('123')], [nue], [], [], null, DEFINITION_PATRIMONIALE_DEFAUT).get('123')
    expect(sp?.listeRouge?.['Code Statut']).toBe('VU')
    expect(sp?.lrParListe).toEqual({})
  })

  it('lrParListe : une liste dont toutes les lignes ont un code vide n’a pas d’entrée', () => {
    expect(parListe('123', [makeListeRouge('123', '', 'LRN', 'TERFXFR')])).toEqual({})
  })

  it('une ligne nue dont le type n’est pas une Liste rouge reste écartée', () => {
    const nue: ListeRouge = {
      'CD NOM (lists!rouges)': '123',
      'Code Statut': 'VU',
      'Label Statut': 'Vulnérable',
      'Lb Adm Tr': 'TERFXFR',
      'Lb Type Statut': 'Protection nationale',
    }
    expect(codeRetenu('123', [nue], [], null)).toBeUndefined()
  })
})

// --- Story backlog-lr-territoire-verdict-partage (AC6) : la signalétique PDF compte UN verdict
// par espèce ---

describe('repartitionListeRougeParCategorie', () => {
  it('compte chaque espèce UNE fois, sous sa Liste rouge retenue', () => {
    // Avant la story, la signalétique parcourait les lignes BRUTES : le Butor y était compté
    // sous CR, VU, NA et LC à la fois (cinq lignes, quatre codes).
    const speciesData = joinSpeciesData(
      [makeSynthese('80001', '2473'), makeSynthese('80001', '3814'), makeSynthese('80001', '123')],
      [makeTaxonomie('2473'), makeTaxonomie('3814'), makeTaxonomie('123')],
      [
        makeListeRouge('2473', 'CR', 'LRR', 'INSEER31'),
        makeListeRouge('2473', 'VU', 'LRN', 'TERFXFR'),
        makeListeRouge('2473', 'LC', 'LRE', 'EUROPE'),
        makeListeRouge('3814', 'CR', 'LRR', 'INSEER31'),
        makeListeRouge('3814', 'EN', 'LRN', 'TERFXFR'),
      ],
      [],
      ['INSEER31'],
      'LRR|INSEER31',
      DEFINITION_PATRIMONIALE_DEFAUT
    )
    expect(repartitionListeRougeParCategorie(speciesData)).toEqual([{ categorie: 'CR', nbEspeces: 2 }])
  })

  it('restreint aux espèces d’une zone quand on lui en donne la liste (page de comparaison)', () => {
    const speciesData = joinSpeciesData(
      [makeSynthese('A', '1'), makeSynthese('B', '2')],
      [makeTaxonomie('1'), makeTaxonomie('2')],
      [makeListeRouge('1', 'EN'), makeListeRouge('2', 'VU')],
      [],
      [],
      null,
      DEFINITION_PATRIMONIALE_DEFAUT
    )
    expect(repartitionListeRougeParCategorie(speciesData, ['2'])).toEqual([{ categorie: 'VU', nbEspeces: 1 }])
  })

  it('trie par effectif décroissant et ignore les espèces sans Liste rouge', () => {
    const speciesData = joinSpeciesData(
      ['1', '2', '3', '4'].map((c) => makeSynthese('80001', c)),
      ['1', '2', '3', '4'].map((c) => makeTaxonomie(c)),
      [makeListeRouge('1', 'LC'), makeListeRouge('2', 'EN'), makeListeRouge('3', 'EN')],
      [],
      [],
      null,
      DEFINITION_PATRIMONIALE_DEFAUT
    )
    expect(repartitionListeRougeParCategorie(speciesData)).toEqual([
      { categorie: 'EN', nbEspeces: 2 },
      { categorie: 'LC', nbEspeces: 1 },
    ])
  })
})

// --- Tests buildSpeciesRepresentatives (20-3) ---

describe('buildSpeciesRepresentatives', () => {
  // Grain espèce client minimal (seule la présence de la clé compte pour le helper).
  const mkSpecies = (cdRef: string): SpeciesData => ({
    cdRef, nomValide: `Espece ${cdRef}`, nomComplet: '', nomVern: '',
    groupe: 'Insectes', group2: 'Orthoptères', regne: 'Animalia',
    phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Orthoptera',
    famille: 'Acrididae', statuts: [], observations: [],
  })
  const mkObs = (cdRef: string, cdRefSp?: string): SyntheseInsee => ({
    'Insee (Synthese!Insee)': '80001', 'An Obs': 2023, 'Cd Ref': cdRef, 'Nb Obs': 1,
    ...(cdRefSp !== undefined ? { 'Cd Ref Sp': cdRefSp } : {}),
  })

  it('SSES (971792→971791) + ES (971791→971791) → 1 entrée, représentant = ES (préférée)', () => {
    const speciesData = new Map<string, SpeciesData>([
      ['971791', mkSpecies('971791')],
      ['971792', mkSpecies('971792')],
    ])
    // Ordre volontaire : la SSES arrive AVANT l'ES → l'ES doit tout de même l'emporter.
    const reps = buildSpeciesRepresentatives(
      [mkObs('971792', '971791'), mkObs('971791', '971791')],
      speciesData
    )
    expect(reps.size).toBe(1)
    expect(reps.get('971791')).toBe('971791')
  })

  it('SSES seule (ES jamais observée) → 1 entrée clé cd_ref_sp, représentant = la SSES', () => {
    const speciesData = new Map<string, SpeciesData>([['971792', mkSpecies('971792')]])
    const reps = buildSpeciesRepresentatives([mkObs('971792', '971791')], speciesData)
    expect(reps.size).toBe(1)
    expect(reps.get('971791')).toBe('971792')
  })

  it('fallback sans Cd Ref Sp (CSV statique) → identité (une entrée par cd_ref observé)', () => {
    const speciesData = new Map<string, SpeciesData>([
      ['100', mkSpecies('100')],
      ['200', mkSpecies('200')],
    ])
    const reps = buildSpeciesRepresentatives([mkObs('100'), mkObs('200')], speciesData)
    expect(reps.size).toBe(2)
    expect(reps.get('100')).toBe('100')
    expect(reps.get('200')).toBe('200')
  })

  it('ignore une observation dont le cd_ref est absent de speciesData (garde taxonomie)', () => {
    const speciesData = new Map<string, SpeciesData>([['971791', mkSpecies('971791')]])
    // 971792 (SSES) absente de speciesData → ignorée ; seule l'ES observée compte.
    const reps = buildSpeciesRepresentatives(
      [mkObs('971792', '971791'), mkObs('971791', '971791')],
      speciesData
    )
    expect(reps.size).toBe(1)
    expect(reps.get('971791')).toBe('971791')
  })
})

// --- Tests joinCommuneData ---

describe('joinCommuneData', () => {
  it('retourne une Map vide si syntheseData est vide', () => {
    const result = joinCommuneData([], [makePheno('80001', '123')])
    expect(result.size).toBe(0)
  })

  it('retourne une Map vide si les deux tableaux sont vides', () => {
    const result = joinCommuneData([], [])
    expect(result.size).toBe(0)
  })

  it('ignore la phénologie d\'une commune absente de syntheseData (pas d\'erreur)', () => {
    const result = joinCommuneData(
      [makeSynthese('80001', '123')],
      [makePheno('99999', '123')]  // commune inconnue
    )
    expect(() => joinCommuneData([makeSynthese('80001', '123')], [makePheno('99999', '123')])).not.toThrow()
    expect(result.get('80001')!.phenologie).toHaveLength(0)
    expect(result.has('99999')).toBe(false)
  })

  it('calcule correctement totalObs', () => {
    const result = joinCommuneData(
      [makeSynthese('80001', '123', 10), makeSynthese('80001', '456', 5)],
      []
    )
    expect(result.get('80001')!.totalObs).toBe(15)
  })

  it('calcule correctement totalEsp (espèces uniques par commune)', () => {
    const result = joinCommuneData(
      [makeSynthese('80001', '123'), makeSynthese('80001', '456'), makeSynthese('80001', '123')],
      []
    )
    expect(result.get('80001')!.totalEsp).toBe(2)
  })

  it('[20-2] replie sous-espèce + espèce sur cd_ref_sp pour totalEsp (SSES + ES → 1)', () => {
    // 2 cd_ref distincts (espèce 123 + sous-espèce 124) repliés sur la même espèce (123).
    const es: SyntheseInsee   = { ...makeSynthese('80001', '123'), 'Cd Ref Sp': '123' }
    const sses: SyntheseInsee = { ...makeSynthese('80001', '124'), 'Cd Ref Sp': '123' }
    const result = joinCommuneData([es, sses], [])
    expect(result.get('80001')!.totalEsp).toBe(1)
  })

  it('[20-2] fallback sans Cd Ref Sp (CSV statique) : totalEsp compté par cd_ref', () => {
    // Sans la colonne, comportement pré-20-2 : 2 cd_ref distincts → 2.
    const result = joinCommuneData(
      [makeSynthese('80001', '123'), makeSynthese('80001', '124')],
      []
    )
    expect(result.get('80001')!.totalEsp).toBe(2)
  })

  it('associe la phénologie à la bonne commune', () => {
    const result = joinCommuneData(
      [makeSynthese('80001', '123')],
      [makePheno('80001', '123', 6, 12)]
    )
    expect(result.get('80001')!.phenologie).toHaveLength(1)
    expect(result.get('80001')!.phenologie[0]['Nb Donnees']).toBe(12)
  })

  it('fonctionne avec des codes INSEE numériques (coercition vers string)', () => {
    const syntheseNumeric = [{
      'Insee (Synthese!Insee)': 80001 as any, // simuler une valeur numérique
      'An Obs': 2023,
      'Cd Ref': '123',
      'Nb Obs': 1,
    }]
    expect(() => joinCommuneData(syntheseNumeric, [])).not.toThrow()
    const result = joinCommuneData(syntheseNumeric, [])
    expect(result.has('80001')).toBe(true)
  })
})

/**
 * Story `backlog-patrimoniale-definition-instance` (AC4) — le verdict « patrimoniale » est tranché
 * une fois, à la jointure, avec la définition de l'instance. La liste à l'écran et son export le
 * lisent : ils ne peuvent pas diverger.
 */
describe('joinSpeciesData — verdict patrimonial (définition de l’instance)', () => {
  const protection = (cdRef: string): Statut => ({ ...makeStatut(cdRef), 'REGROUPEMENT TYPE (statuts)': 'Protection' })
  const joindre = (lr: ListeRouge[], statuts: Statut[], def: DefinitionPatrimoniale) =>
    joinSpeciesData([makeSynthese('80001', '123')], [makeTaxonomie('123')], lr, statuts, [], null, def).get('123')!

  it('défaut : une RE non protégée est patrimoniale, une DD non protégée ne l’est pas', () => {
    expect(joindre([makeListeRouge('123', 'RE')], [], DEFINITION_PATRIMONIALE_DEFAUT).patrimoniale).toBe(true)
    expect(joindre([makeListeRouge('123', 'DD')], [], DEFINITION_PATRIMONIALE_DEFAUT).patrimoniale).toBe(false)
  })

  it('protégée : patrimoniale si l’instance compte la protection, sinon non', () => {
    expect(joindre([makeListeRouge('123', 'LC')], [protection('123')], DEFINITION_PATRIMONIALE_DEFAUT).patrimoniale).toBe(true)
    const sansProtection = { categoriesLr: DEFINITION_PATRIMONIALE_DEFAUT.categoriesLr, protection: false }
    expect(joindre([makeListeRouge('123', 'LC')], [protection('123')], sansProtection).patrimoniale).toBe(false)
  })

  it('lit la Liste rouge RETENUE (INV-007), pas une ligne quelconque', () => {
    // Nationale VU et mondiale LC : la nationale est retenue, et VU est patrimoniale.
    const lr = [makeListeRouge('123', 'LC', 'LRM', 'WORLD'), makeListeRouge('123', 'VU', 'LRN', 'TERFXFR')]
    const sp = joindre(lr, [], { categoriesLr: new Set(['VU']), protection: false })
    expect(sp.listeRouge?.['Code Statut']).toBe('VU')
    expect(sp.patrimoniale).toBe(true)
  })

  it('suit le réglage : `categoriesLr = {CR}` écarte une EN non protégée', () => {
    expect(joindre([makeListeRouge('123', 'EN')], [], { categoriesLr: new Set(['CR']), protection: true }).patrimoniale).toBe(false)
  })
})
