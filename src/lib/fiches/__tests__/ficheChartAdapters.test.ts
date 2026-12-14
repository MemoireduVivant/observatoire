// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 16-5 AC6/AC7 — adaptateurs FICHE purs `payload (16-1/16-2) → props` +
 * mapping `onSelect → FicheFilterEvent` du bon axe.
 */
import { describe, it, expect } from 'vitest'
import {
  ficheAnnuelToObservationsProps,
  ficheAnnuelToAccumulationProps,
  ficheAnnuelToRichesseProps,
  ficheAnnuelToEffortRichesseProps,
  ficheAnnuelToDecouvertesProps,
  fichePhenoToLineProps,
  fichePhenoToRadialProps,
  ficheStatutsCubeToWaffleProps,
  ficheStatutsCubeToRedListProps,
  ficheStatutsCubeToTreemapProps,
  ficheListeRougeHighlightValue,
  ficheStatutReglHighlightValue,
  activeFamilleFromFilters,
  activeGroupeFromFilters,
  activeNodeAtCurrentCol,
  buildFunnelCohortsFromAnnuel,
  ficheRadarSeriesToProps,
  FICHE_RADAR_TOP_N,
  chartSelectionToFicheFilterEvent,
  FICHE_OBSERVATIONS_KEY,
  FICHE_RICHESSE_KEY,
} from '../ficheChartAdapters'
import type { RadarFamilleSerie } from '../crossFilterDerive'
import { EMPTY_FICHE_FILTERS } from '../filterEngine'
import type { FicheFilterState } from '../types'
import type { TaxonStatutCubeEspece } from '@/types/fiche-taxon'

const cubeEspece = (o: Partial<TaxonStatutCubeEspece>): TaxonStatutCubeEspece => ({
  cd_ref: '1', group2_inpn: 'Oiseaux', lrCode: null, protege: false, znieff: false, annees: [], ...o,
})

describe('adaptateur temporel (socle 16-1)', () => {
  it('annuel → props observations (série unique triée par année)', () => {
    const { data, keys } = ficheAnnuelToObservationsProps([
      { an_obs: 2020, nb_obs: 30 },
      { an_obs: 2019, nb_obs: 10 },
    ])
    expect(keys).toEqual([FICHE_OBSERVATIONS_KEY])
    expect(data.map((d) => d.year)).toEqual(['2019', '2020'])
    expect(data[1][FICHE_OBSERVATIONS_KEY]).toBe(30)
  })

  it('annuel → props accumulation (cumul de nb_obs, trié, previousY)', () => {
    const { data } = ficheAnnuelToAccumulationProps([
      { an_obs: 2020, nb_obs: 8 },
      { an_obs: 2010, nb_obs: 5 },
      { an_obs: 2015, nb_obs: 7 },
    ])
    // tri croissant + cumul : 2010→5, 2015→12, 2020→20
    expect(data.map((d) => d.x)).toEqual([2010, 2015, 2020])
    expect(data.map((d) => d.y)).toEqual([5, 12, 20])
    // previousY = cumul de l'année précédente (undefined au 1ᵉʳ point)
    expect(data[0].previousY).toBeUndefined()
    expect(data[1].previousY).toBe(5)
    expect(data[2].previousY).toBe(12)
  })

  it('accumulation : cumul d\'OBSERVATIONS, jamais d\'espèces (delta = nb_obs de l\'année)', () => {
    const { data } = ficheAnnuelToAccumulationProps([
      { an_obs: 2019, nb_obs: 10 },
      { an_obs: 2020, nb_obs: 30 },
    ])
    // le delta de 2020 = y - previousY = 40 - 10 = 30 = nb_obs de l'année (pas une richesse)
    expect(data[1].y - (data[1].previousY ?? 0)).toBe(30)
  })

  it('accumulation : tableau vide → {data:[]}', () => {
    expect(ficheAnnuelToAccumulationProps([])).toEqual({ data: [] })
  })

  it('accumulation : une seule année → 1 point sans previousY', () => {
    const { data } = ficheAnnuelToAccumulationProps([{ an_obs: 2021, nb_obs: 4 }])
    expect(data).toEqual([{ x: 2021, y: 4, previousY: undefined }])
  })

  it('annuel (taxon) → props richesse keyée nb_especes', () => {
    const { data, keys } = ficheAnnuelToRichesseProps([{ an_obs: 2020, nb_especes: 7 }])
    expect(keys).toEqual([FICHE_RICHESSE_KEY])
    expect(data[0][FICHE_RICHESSE_KEY]).toBe(7)
  })

  it('decouvertes (taxon) → points keyés "Nouvelles espèces", triés par année croissante', () => {
    const { points } = ficheAnnuelToDecouvertesProps([
      { an_obs: 2020, nb_especes: 3 },
      { an_obs: 2018, nb_especes: 5 },
    ])
    expect(points).toEqual([
      { année: '2018', 'Nouvelles espèces': 5 },
      { année: '2020', 'Nouvelles espèces': 3 },
    ])
  })

  it('effortRichesse (taxon) → 2 séries valeurs brutes [richesse (Espèces), effort (Observations)]', () => {
    const { series } = ficheAnnuelToEffortRichesseProps(
      [{ an_obs: 2020, nb_obs: 30 }, { an_obs: 2010, nb_obs: 5 }],   // effort (nb_obs)
      [{ an_obs: 2020, nb_especes: 4 }, { an_obs: 2010, nb_especes: 2 }], // richesse (nb_especes)
    )
    // Ordre figé : [Espèces (richesse), Observations (effort)] — couleurs/tooltip l'indexent.
    expect(series.map((s) => s.id)).toEqual(['Espèces', 'Observations'])
    // Chaque série triée par année croissante, VALEURS BRUTES (normalisation = présentation).
    const esp = series.find((s) => s.id === 'Espèces')!
    const obs = series.find((s) => s.id === 'Observations')!
    expect(esp.data).toEqual([{ an_obs: 2010, value: 2 }, { an_obs: 2020, value: 4 }])
    expect(obs.data).toEqual([{ an_obs: 2010, value: 5 }, { an_obs: 2020, value: 30 }])
  })

  it('effortRichesse : tableaux vides → 2 séries vides', () => {
    const { series } = ficheAnnuelToEffortRichesseProps([], [])
    expect(series.map((s) => s.id)).toEqual(['Espèces', 'Observations'])
    expect(series.every((s) => s.data.length === 0)).toBe(true)
  })

  it('pheno → props line densifiées sur 12 mois (0 pour mois absents)', () => {
    const { data } = fichePhenoToLineProps([{ mois_obs: 3, nb_obs: 12 }])
    expect(data[0].data.length).toBe(12)
    expect(data[0].data[2]).toEqual({ x: 'Mars', y: 12 })
    expect(data[0].data[0].y).toBe(0)
  })

  it('pheno → props radial (labels courts, 12 mois)', () => {
    const { data } = fichePhenoToRadialProps([{ mois_obs: 1, nb_obs: 5 }])
    expect(data[0].data.length).toBe(12)
    expect(data[0].data[0]).toEqual({ x: 'Jan', y: 5 })
  })

  it('pheno vide → 12 mois à 0 (rendu digne, pas de crash)', () => {
    const { data } = fichePhenoToLineProps([])
    expect(data[0].data.every((d) => d.y === 0)).toBe(true)
  })
})

describe('buildFunnelCohortsFromAnnuel (fraîcheur taxon, métrique observations — story 16-8)', () => {
  const CY = 2026

  it('somme nb_obs par fenêtre relative emboîtée', () => {
    const annuel = [
      { an_obs: 2000, nb_obs: 100 }, // historique seul
      { an_obs: 2018, nb_obs: 40 },  // ≥ 10 ans
      { an_obs: 2023, nb_obs: 20 },  // ≥ 5 ans (et ≥ 10 ans)
      { an_obs: 2026, nb_obs: 5 },   // cette année (et toutes les fenêtres)
    ]
    expect(buildFunnelCohortsFromAnnuel(annuel, CY)).toEqual({
      total_historique: 165,
      depuis_10_ans: 65, // 40 + 20 + 5
      depuis_5_ans: 25,  // 20 + 5
      cette_annee: 5,
    })
  })

  it('cohortes monotones décroissantes (total ≥ 10a ≥ 5a ≥ ya)', () => {
    const c = buildFunnelCohortsFromAnnuel(
      [{ an_obs: 2010, nb_obs: 3 }, { an_obs: 2022, nb_obs: 7 }, { an_obs: 2026, nb_obs: 2 }],
      CY,
    )
    expect(c.total_historique).toBeGreaterThanOrEqual(c.depuis_10_ans)
    expect(c.depuis_10_ans).toBeGreaterThanOrEqual(c.depuis_5_ans)
    expect(c.depuis_5_ans).toBeGreaterThanOrEqual(c.cette_annee)
  })

  it('annuel: [] → cohortes à 0 (rendu digne, pas de crash)', () => {
    expect(buildFunnelCohortsFromAnnuel([], CY)).toEqual({
      total_historique: 0,
      depuis_10_ans: 0,
      depuis_5_ans: 0,
      cette_annee: 0,
    })
  })

  it('bornes de fenêtre inclusives (an_obs == currentYear − 10 compte dans 10a)', () => {
    const c = buildFunnelCohortsFromAnnuel([{ an_obs: CY - 10, nb_obs: 9 }], CY)
    expect(c.depuis_10_ans).toBe(9)
    expect(c.depuis_5_ans).toBe(0)
  })
})

describe('adaptateur statuts (socle 16-2, taxon-only)', () => {
  const especes = [
    cubeEspece({ cd_ref: '1', lrCode: 'VU', protege: true }),
    cubeEspece({ cd_ref: '2', lrCode: 'VU', znieff: true }),
    cubeEspece({ cd_ref: '3', lrCode: 'LC' }),
    cubeEspece({ cd_ref: '4', lrCode: null, protege: true, znieff: true }),
  ]

  it('cube → waffle (catégorie LR × nb espèces distinctes, total)', () => {
    const { data, total } = ficheStatutsCubeToWaffleProps(especes)
    expect(total).toBe(4)
    const vu = data.find((d) => d.id === 'Vulnérable')
    expect(vu?.value).toBe(2)
    expect(data.find((d) => d.id === 'Non évalué')?.value).toBe(1)
    // tri décroissant
    expect(data[0].value).toBeGreaterThanOrEqual(data[data.length - 1].value)
  })

  it('cube → barres listes rouges', () => {
    const { data } = ficheStatutsCubeToRedListProps(especes)
    expect(data.find((d) => d.category === 'Vulnérable')?.value).toBe(2)
    // ordre UICN de NE à EX, pas l'effectif (VU porte 2 espèces et vient pourtant en dernier)
    expect(data.map((d) => d.category)).toEqual(['Non évalué', 'Préoccupation mineure', 'Vulnérable'])
  })

  it('cube → treemap réglementaire coarse (protégé/ZNIEFF/non, comptage par-statut)', () => {
    const { data } = ficheStatutsCubeToTreemapProps(especes)
    const byId = Object.fromEntries(data!.children!.map((c) => [c.id, c.value]))
    expect(byId['Protégé']).toBe(2)        // cd_ref 1 + 4
    expect(byId['Déterminant ZNIEFF']).toBe(2) // cd_ref 2 + 4
    expect(byId['Non réglementé']).toBe(1)  // cd_ref 3
  })

  it('cube vide → treemap null (rendu digne)', () => {
    expect(ficheStatutsCubeToTreemapProps([]).data).toBeNull()
  })
})

describe('mapping onSelect → FicheFilterEvent (bon axe)', () => {
  it('geste mois → axe temporal', () => {
    expect(chartSelectionToFicheFilterEvent({ dim: 'mois', value: 4 }, 'fiche.pheno'))
      .toEqual({ axis: 'temporal', value: 4, source: 'fiche.pheno' })
  })

  it('geste annee → axe anneeSelect (toggle du set, prep-postepic16-10)', () => {
    expect(chartSelectionToFicheFilterEvent({ dim: 'annee', value: 2020 }, 'fiche.obs'))
      .toEqual({ axis: 'anneeSelect', value: 2020, source: 'fiche.obs' })
  })

  it('geste statut → axes listeRouge/statutReglementaire câblés (story 18-11, conversion libellé→code/tag)', () => {
    expect(chartSelectionToFicheFilterEvent({ dim: 'redListCategory', value: 'VU' }, 's'))
      .toEqual({ axis: 'listeRouge', value: 'VU', source: 's' })
    expect(chartSelectionToFicheFilterEvent({ dim: 'statutReglementaire', value: 'Protégé' }, 's'))
      .toEqual({ axis: 'statutReglementaire', value: 'protege', source: 's' })
  })
})

// Story 18-31 — conversion axe fiche (code/tag) → LIBELLÉ de surlignage (`activeSelection.value`).
// Sens INVERSE du geste→filtre ci-dessus : le filtre stocke le code/tag, mais le grisage compare
// au libellé affiché des barres/cellules ⇒ reconversion obligatoire (sinon la catégorie ACTIVE
// serait grisée). Verrouille le bon sens de conversion en plus du test de propagation (binding).
describe('surlignage statuts → activeSelection.value (story 18-31)', () => {
  it('listeRouge code → libellé (scalaire, tableau, null)', () => {
    expect(ficheListeRougeHighlightValue('VU')).toBe('Vulnérable')
    expect(ficheListeRougeHighlightValue(['VU', 'EN'])).toEqual(['Vulnérable', 'En danger'])
    expect(ficheListeRougeHighlightValue(null)).toBeNull()
    expect(ficheListeRougeHighlightValue(undefined)).toBeNull()
  })

  it('listeRouge : idempotent sur un libellé déjà résolu (relais d\'un code inconnu)', () => {
    expect(ficheListeRougeHighlightValue('Vulnérable')).toBe('Vulnérable')
    expect(ficheListeRougeHighlightValue('XX')).toBe('XX')
  })

  it('statutReglementaire tag → libellé de nœud treemap (scalaire, tableau, null)', () => {
    expect(ficheStatutReglHighlightValue('protege')).toBe('Protégé')
    expect(ficheStatutReglHighlightValue('znieff')).toBe('Déterminant ZNIEFF')
    expect(ficheStatutReglHighlightValue(['protege', 'znieff'])).toEqual(['Protégé', 'Déterminant ZNIEFF'])
    expect(ficheStatutReglHighlightValue(null)).toBeNull()
    expect(ficheStatutReglHighlightValue(undefined)).toBeNull()
  })

  it('statutReglementaire : tag inconnu relayé tel quel (jamais un crash)', () => {
    expect(ficheStatutReglHighlightValue('autre')).toBe('autre')
  })
})

describe('activeFamilleFromFilters (story 18-45, AC6, P6) — surlignage du bump familles', () => {
  const f = (p: Partial<FicheFilterState>): FicheFilterState => ({ ...EMPTY_FICHE_FILTERS, ...p })

  it.each([
    ['taxoCol=famille + valeur → libellé famille', f({ taxo: ['Anatidae'], taxoCol: 'famille' }), 'Anatidae'],
    ['taxoCol=famille + set → 1ʳᵉ valeur', f({ taxo: ['Anatidae', 'Paridae'], taxoCol: 'famille' }), 'Anatidae'],
    ['taxoCol=ordre (autre niveau) → undefined', f({ taxo: ['Anseriformes'], taxoCol: 'ordre' }), undefined],
    ['taxoCol=famille mais taxo vide → undefined', f({ taxo: null, taxoCol: 'famille' }), undefined],
    ['aucun axe taxo → undefined', f({}), undefined],
  ])('%s', (_label, filters, expected) => {
    expect(activeFamilleFromFilters(filters)).toBe(expected)
  })

  // Story 18-60 — clic ESPÈCE (treemap, taxoCol='nom_valide') → famille ASCENDANTE résolue depuis
  // le dataset `especes` (compositionFinal.especes), aucune requête.
  describe('résolution famille ascendante au clic espèce (18-60)', () => {
    const especes = [
      { nom_valide: 'Cepaea nemoralis', famille: 'Helicidae' },
      { nom_valide: 'Arion rufus', famille: 'Arionidae' },
    ]

    it('taxoCol=nom_valide → famille de l’espèce filtrée', () => {
      const filters = f({ taxo: ['Cepaea nemoralis'], taxoCol: 'nom_valide' })
      expect(activeFamilleFromFilters(filters, especes)).toBe('Helicidae')
    })

    it('taxoCol=famille → identité (comportement 18-45 inchangé, especes ignoré)', () => {
      const filters = f({ taxo: ['Helicidae'], taxoCol: 'famille' })
      expect(activeFamilleFromFilters(filters, especes)).toBe('Helicidae')
    })

    it('taxoCol=nom_valide mais espèce absente du dataset → undefined', () => {
      const filters = f({ taxo: ['Espèce inconnue'], taxoCol: 'nom_valide' })
      expect(activeFamilleFromFilters(filters, especes)).toBeUndefined()
    })

    it('taxoCol=nom_valide sans dataset especes fourni → undefined', () => {
      const filters = f({ taxo: ['Cepaea nemoralis'], taxoCol: 'nom_valide' })
      expect(activeFamilleFromFilters(filters)).toBeUndefined()
    })

    it('taxoCol autre (ordre) → undefined même avec especes', () => {
      const filters = f({ taxo: ['Stylommatophora'], taxoCol: 'ordre' })
      expect(activeFamilleFromFilters(filters, especes)).toBeUndefined()
    })
  })
})

describe('activeGroupeFromFilters (story 18-47, AC6, P6) — surlignage des bulles de groupes', () => {
  const f = (p: Partial<FicheFilterState>): FicheFilterState => ({ ...EMPTY_FICHE_FILTERS, ...p })

  it.each([
    ['axe groupe scalaire → libellé', f({ groupe: 'Oiseaux' }), 'Oiseaux'],
    ['axe groupe multi → tableau tel quel', f({ groupe: ['Oiseaux', 'Insectes'] }), ['Oiseaux', 'Insectes']],
    ['axe groupe vide ([]) → undefined', f({ groupe: [] }), undefined],
    ['axe groupe null → undefined', f({ groupe: null }), undefined],
    ['aucun axe groupe → undefined', f({}), undefined],
  ])('%s', (_label, filters, expected) => {
    expect(activeGroupeFromFilters(filters)).toEqual(expected)
  })
})

describe('activeNodeAtCurrentCol (story S3, ADR-18Cx-01 D3/D4) — nœud actif au niveau de drill courant', () => {
  const f = (p: Partial<FicheFilterState>): FicheFilterState => ({ ...EMPTY_FICHE_FILTERS, ...p })

  it('plancher (aucun axe) → undefined (aucune sélection latérale ⇒ aucun grisage, AC3)', () => {
    expect(activeNodeAtCurrentCol('classe', f({}))).toBeUndefined()
  })

  it('currentCol group2 (axe groupe) → libellé group2', () => {
    expect(activeNodeAtCurrentCol('classe', f({ groupe: 'Gastéropodes' }))).toBe('Gastéropodes')
    expect(activeNodeAtCurrentCol('classe', f({ groupe: ['Gastéropodes', 'Bivalves'] }))).toBe('Gastéropodes')
  })

  it('currentCol ordre (axe taxo) → libellé ordre', () => {
    expect(activeNodeAtCurrentCol('classe', f({ groupe: 'Gastéropodes', taxo: ['Stylommatophora'], taxoCol: 'ordre' }))).toBe('Stylommatophora')
  })

  it('terminal famille (axe taxo) → libellé famille (= resolveDrill.selectedNode, lecture filters)', () => {
    expect(activeNodeAtCurrentCol('classe', f({ taxo: ['Helicidae'], taxoCol: 'famille' }))).toBe('Helicidae')
  })

  it('terminal espèce (nom_valide) AVEC carte à terminal espèce → libellé espèce', () => {
    expect(activeNodeAtCurrentCol('classe', f({ taxo: ['Helix pomatia'], taxoCol: 'nom_valide' }), 'nom_valide')).toBe('Helix pomatia')
  })

  // RÉGRESSION-GUARD : une espèce posée sur une carte à terminal FAMILLE (groupes/pie/evolution/heatmap)
  // laisse le dataset au group2 (clamp memo) ⇒ le nœud actif doit être l'ANCÊTRE group2, JAMAIS l'espèce
  // (sinon le libellé espèce ne matche aucune bulle group2 ⇒ grisage TOTAL). Bug détecté en revue S3.
  it('nom_valide posé MAIS carte terminal famille (défaut) → ancêtre group2, PAS l’espèce', () => {
    // avec ancêtre group2 présent dans le filtre → on grise au group2
    expect(activeNodeAtCurrentCol('classe', f({ groupe: 'Gastéropodes', taxo: ['Helix pomatia'], taxoCol: 'nom_valide' }))).toBe('Gastéropodes')
    // sans ancêtre group2 → undefined (aucun grisage, jamais l’espèce sur une bulle group2)
    expect(activeNodeAtCurrentCol('classe', f({ taxo: ['Helix pomatia'], taxoCol: 'nom_valide' }))).toBeUndefined()
  })

  // RÉGRESSION-GUARD : un maillon AU-DESSUS de group2 (classe/phylum, sunburst fiche haute) est clampé au
  // group2 par les memos « par groupe » ⇒ le nœud actif suit le group2, pas le libellé classe/phylum.
  it('currentCol classe (au-dessus de group2) → ancêtre group2 / undefined, PAS le libellé classe', () => {
    expect(activeNodeAtCurrentCol('phylum', f({ taxo: ['Mammalia'], taxoCol: 'classe' }))).toBeUndefined()
    expect(activeNodeAtCurrentCol('phylum', f({ groupe: 'Oiseaux', taxo: ['Mammalia'], taxoCol: 'classe' }))).toBe('Oiseaux')
  })
})

describe('ficheRadarSeriesToProps (story 18-51, AC5) — normalisation per-axe-max + top-N', () => {
  const serie = (famille: string, raw: Partial<RadarFamilleSerie['raw']>): RadarFamilleSerie => ({
    famille,
    raw: { nb_esp: 0, nb_obs: 0, taux_menacees: 0, saisonnalite: 0, anciennete: 0, ...raw },
  })

  it('per-axe-max : la famille la plus forte d’un axe = 100, les autres au prorata', () => {
    const props = ficheRadarSeriesToProps([
      serie('A', { nb_esp: 10, nb_obs: 100, taux_menacees: 20, saisonnalite: 12, anciennete: 5 }),
      serie('B', { nb_esp: 5, nb_obs: 50, taux_menacees: 40, saisonnalite: 6, anciennete: 10 }),
    ])
    // 1 ligne par axe, colonnes A/B normalisées [0-100].
    const byAxe = Object.fromEntries(props.data.map((d) => [d.axe, d]))
    expect(byAxe.nb_esp).toEqual({ axe: 'nb_esp', A: 100, B: 50 }) // max 10
    expect(byAxe.nb_obs).toEqual({ axe: 'nb_obs', A: 100, B: 50 }) // max 100
    expect(byAxe.taux_menacees).toEqual({ axe: 'taux_menacees', A: 50, B: 100 }) // max 40 (B)
    expect(byAxe.anciennete).toEqual({ axe: 'anciennete', A: 50, B: 100 }) // max 10 (B)
    expect(props.keys).toEqual(['A', 'B'])
  })

  it('rawValuesByKey conserve les valeurs BRUTES (tooltip)', () => {
    const props = ficheRadarSeriesToProps([serie('A', { nb_esp: 7, nb_obs: 33, saisonnalite: 4 })])
    expect(props.rawValuesByKey.A).toEqual({ nb_esp: 7, nb_obs: 33, taux_menacees: 0, saisonnalite: 4, anciennete: 0 })
  })

  it('axe à max 0 ⇒ pas de division par zéro (toutes les valeurs à 0)', () => {
    const props = ficheRadarSeriesToProps([serie('A', { nb_obs: 10, taux_menacees: 0 })])
    const taux = props.data.find((d) => d.axe === 'taux_menacees')!
    expect(taux.A).toBe(0)
  })

  it('top-N par nb_obs : au-delà de FICHE_RADAR_TOP_N familles, on garde les plus observées', () => {
    const many = Array.from({ length: FICHE_RADAR_TOP_N + 3 }, (_, i) =>
      serie(`F${i}`, { nb_esp: 1, nb_obs: (i + 1) * 10 }),
    )
    const props = ficheRadarSeriesToProps(many)
    expect(props.keys).toHaveLength(FICHE_RADAR_TOP_N)
    // Les plus observées (nb_obs DESC) sont retenues : F{n-1} … (les 3 plus faibles écartées).
    expect(props.keys).toContain(`F${FICHE_RADAR_TOP_N + 2}`)
    expect(props.keys).not.toContain('F0')
  })

  it('aucune série → props vides (présentation rendra NoDataAnimation)', () => {
    expect(ficheRadarSeriesToProps([])).toEqual({ data: [], keys: [], rawValuesByKey: {} })
  })
})
