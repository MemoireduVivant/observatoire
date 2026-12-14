// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-sensibilite-7 (AC9) : un test NOMMÉ par critère négatif du §12 du cadrage qui
 * relève de l'affichage. Les preuves de rendu vivent à côté (`diffusionTerritoire.s7.test.tsx`,
 * `textesDiffusionExports.test.tsx`, `dilution.test.ts`) ; ce fichier tient l'index, et prouve
 * ici ce qui n'est prouvé nulle part ailleurs.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildKpiData } from '@/components/dashboards/KpiCards'
import { filterObservations, sommeNbObs } from '@/utils/filterUtils'
import { etiquetteDiffusionLigne, grainDiffusionExport, moisNonLocalises } from '../dilution'
import { INFOBULLE_DILUTION, MENTION_DIFFUSION, MOTS_INTERDITS_DIFFUSION, infobulleEtiquetteDiffusion, libelleEtiquetteDiffusion } from '../textesDiffusion'
import { stripComments } from '@/test/stripComments'
import type { FilterState, SyntheseInsee } from '@/types'
import type { SpeciesData } from '@/utils/dataJoiner'

const SRC = path.resolve(__dirname, '..', '..', '..')
const lire = (rel: string) => stripComments(readFileSync(path.join(SRC, rel), 'utf8'))

const ligne = (cd: string, mois: number, nb: number, dil: number, sig: number, grain: string | null): SyntheseInsee => ({
  'Insee (Synthese!Insee)': 'Z', 'An Obs': 2024, 'Mois Obs': mois, 'Cd Ref': cd, 'Cd Ref Sp': cd,
  'Nb Obs': nb, 'Nb Obs Diluees': dil, 'Nb Obs Signalees': sig, 'Grain Dilue': grain,
})
const FEED = [ligne('1', 1, 4, 4, 4, 'maille10'), ligne('2', 2, 3, 2, 2, 'maille5'), ligne('3', 3, 2, 2, 0, 'commune'), ligne('4', 4, 4, 0, 0, null)]
const ESPECES = new Map<string, SpeciesData>(
  ['1', '2', '3', '4'].map((c) => [c, { cdRef: c, nomValide: c, nomComplet: c, nomVern: '', groupe: 'G', group2: 'G', regne: 'Animalia', phylum: '', classe: '', ordre: '', famille: '', lrParListe: {}, statuts: [], patrimoniale: false, observations: [] } as unknown as SpeciesData]),
)
const FILTRES = {
  selectedGroupe: null, selectedGroup2: null, selectedMois: null, selectedRegne: null, selectedPhylum: null,
  selectedClasse: null, selectedOrdre: null, selectedFamille: null, selectedAnnee: null,
  selectedRedListCategory: null, selectedStatutReglementaire: null, selectedLrPortee: null, selectedLrRegion: null,
  selectedTriEspeces: null, selectedObservationEspeces: null, selectedRaccourcisEspeces: null, selectedEspece: null,
  selectedDate: null, selectedDiffusion: null, anneeDebut: null, anneeFin: null, excludeIncompleteYear: false, activeFilters: [],
} as FilterState

describe('critères négatifs du §12 qui relèvent de l’affichage', () => {
  it('critère 2 : une ligne non précise porte toujours son signal, et la colonne n’est jamais vide', () => {
    const e = etiquetteDiffusionLigne([FEED[0]])!
    expect(e.grains).toEqual(['maille10'])
    expect(libelleEtiquetteDiffusion(e.nbSignalees, e.grains)).toBe('4\u00a0obs. signalées dans une maille 10 km')
    for (const l of FEED) expect(['precis', 'commune', 'maille5', 'maille10', 'mixte']).toContain(grainDiffusionExport([l]))
  })

  it('critère 3 : aucun mot interdit dans les textes (le DOM rendu : diffusionTerritoire.s7.test.tsx)', () => {
    expect(MENTION_DIFFUSION).not.toMatch(MOTS_INTERDITS_DIFFUSION)
    for (const t of Object.values(INFOBULLE_DILUTION)) expect(t).not.toMatch(MOTS_INTERDITS_DIFFUSION)
  })

  // Reformulé (Q2, 2026-10-11) : le KPI espèces et la liste ne comptent pas la même chose
  // (écart antérieur, consigné en différé). Ce qui est figé : ils lisent les MÊMES lignes du feed,
  // celles de `filterObservations`, sous chaque filtre, « observées ici seulement » compris.
  it.each([null, 'ici'] as const)('critère 4 reformulé : KPI et liste partagent les lignes de filterObservations (Afficher = %s)', (diffusion) => {
    const f = { ...FILTRES, selectedDiffusion: diffusion }
    const lignes = filterObservations(FEED, ESPECES, f)
    expect(buildKpiData(FEED, ESPECES, f).totalObs).toBe(sommeNbObs(lignes))
    // Valeurs écrites à la main : toutes 13 ; ici 13 − (4 + 2) = 7.
    expect(sommeNbObs(lignes)).toBe(diffusion === 'ici' ? 7 : 13)
    // Garde statique : la liste et le KPI appellent tous deux `filterObservations` (un chemin de
    // calcul parallèle dans l'un ferait diverger le filtre « Afficher » sans rien casser).
    expect(lire('hooks/useFilteredSpecies.ts')).toMatch(/filterObservations\(currentCommune\.observations, speciesData, filtersWithoutEspece\)/)
    expect(lire('components/dashboards/KpiCards.tsx')).toMatch(/const filtered = filterObservations\(observations, speciesData, filters\)/)
  })

  it('critère 8 : la mention n’apparaît que sur une fiche qui porte une observation non précise (rendu : diffusionTerritoire.s7.test.tsx)', () => {
    expect(lire('hooks/useDiffusionTerritoire.ts')).toMatch(/sommeDiluees\(observations\) > 0/)
    expect(lire('components/fiche-taxon/sections/EspeceMap.tsx')).toMatch(/<MentionDiffusion visible=\{!isMapFetching && mode === 'points' && \(nbDiffusionCarte \?\? 0\) > 0\}/)
  })

  it('critère 9 : aucun mois entièrement non précis en plein', () => {
    expect([...moisNonLocalises(FEED)]).toEqual([1, 3])
  })

  // Lettre du critère inchangée : « taxon mixte : jamais de rétrogradation ni de promotion de
  // présence ». Lu par la story 7 « jamais d'étiquette », relu par la story
  // backlog-diffusion-etiquette-compte (D8) : l'étiquette chiffre une PART des observations, jamais la
  // présence du taxon. Un taxon mixte n'a jamais `toutesSignalees` (ni l'infobulle « Observée dans… »
  // ni le rang du tri D-R21), et son nombre n'est jamais son total.
  it('critère 10 relu (D8) : un taxon mixte est chiffré, jamais rétrogradé', () => {
    const mixte = etiquetteDiffusionLigne([FEED[1]])!
    expect(mixte).toMatchObject({ nbSignalees: 2, nbObs: 3, toutesSignalees: false })
    expect(infobulleEtiquetteDiffusion(mixte.grains, mixte)).not.toMatch(/^Observée dans/)
    const melange = etiquetteDiffusionLigne([FEED[0], FEED[3]])!
    expect(melange).toMatchObject({ nbSignalees: 4, nbObs: 8, toutesSignalees: false })
    // Contenues seules : observées ici, aucune étiquette.
    expect(etiquetteDiffusionLigne([FEED[2]])).toBeNull()
    // Toutes signalées : seul cas de l'infobulle « aucune observation faite ici ».
    expect(etiquetteDiffusionLigne([FEED[0]])).toMatchObject({ nbSignalees: 4, nbObs: 4, toutesSignalees: true })
  })
})
