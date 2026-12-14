// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { FilterState, SyntheseInsee, PhenoMoisInsee } from '../types'
import type { SpeciesData } from './dataJoiner'
import { isValueInFilter } from './filterHelpers'
import { categorieListeRouge } from '@/utils/lrMapping'
import { retirerSignalees } from '@/lib/sensibilite/dilution'

const MONTH_NAMES = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
]

/**
 * Convertit un filtre mois (noms français ou numéros) en tableau de numéros de mois (1-12).
 * Retourne [] si selectedMois est null/undefined.
 */
export function convertMonthNamesToNumbers(
  selectedMois: FilterState['selectedMois'] | string | (string | number)[]
): number[] {
  if (!selectedMois) return []

  const toNumber = (monthName: string | number): number => {
    if (typeof monthName === 'string') {
      const index = MONTH_NAMES.indexOf(monthName)
      return index !== -1 ? index + 1 : parseInt(monthName) || 0
    }
    return monthName || 0
  }

  if (Array.isArray(selectedMois)) {
    return selectedMois.map(toNumber)
  }
  return [toNumber(selectedMois as string | number)]
}

/**
 * Vérifie si une espèce passe tous les filtres taxonomiques et statutaires actifs.
 * N'inclut PAS les filtres anneeDebut/anneeFin (s'appliquent uniquement aux observations, pas aux données phénologiques).
 */
export function matchesSpeciesFilters(species: SpeciesData, filters: FilterState): boolean {
  if (!species) return false

  if (filters.selectedRegne && !isValueInFilter(filters.selectedRegne, species.regne)) return false
  if (filters.selectedPhylum && !isValueInFilter(filters.selectedPhylum, species.phylum)) return false
  if (filters.selectedClasse && !isValueInFilter(filters.selectedClasse, species.classe)) return false
  if (filters.selectedGroupe && !isValueInFilter(filters.selectedGroupe, species.groupe)) return false
  if (filters.selectedGroup2 && !isValueInFilter(filters.selectedGroup2, species.group2)) return false
  if (filters.selectedOrdre && !isValueInFilter(filters.selectedOrdre, species.ordre)) return false
  if (filters.selectedFamille && !isValueInFilter(filters.selectedFamille, species.famille)) return false
  if (filters.selectedEspece && !isValueInFilter(filters.selectedEspece, species.cdRef)) return false

  if (filters.selectedRedListCategory) {
    // Accepte Code Statut (ex: 'VU') ET Label Statut (ex: 'Vulnérable') pour compatibilité
    // avec tous les composants : Waffle fire Label Statut, Sankey fire Code Statut.
    const codeStatut = species.listeRouge?.['Code Statut'] || ''
    // + la catégorie affichée (`categorieListeRouge`) : RedListBar et Waffle émettent le libellé
    // de la catégorie, qui couvre toutes les variantes de genre du libellé brut.
    const labelStatut = species.listeRouge?.['Label Statut'] || 'Non évalué'
    if (!isValueInFilter(filters.selectedRedListCategory, codeStatut) &&
        !isValueInFilter(filters.selectedRedListCategory, labelStatut) &&
        !isValueInFilter(filters.selectedRedListCategory, categorieListeRouge(species.listeRouge))) return false
  }

  if (filters.selectedStatutReglementaire) {
    const speciesStatuts = (species.statuts ?? []).map((s) => s['LABEL STATUT (statuts)']).filter(Boolean)
    const hasReglementaryStatus = speciesStatuts.length > 0

    if (Array.isArray(filters.selectedStatutReglementaire)) {
      const matchesAny = filters.selectedStatutReglementaire.some((status: string) =>
        status === 'Non réglementé' ? !hasReglementaryStatus : speciesStatuts.includes(status)
      )
      if (!matchesAny) return false
    } else {
      if (filters.selectedStatutReglementaire === 'Non réglementé') {
        if (hasReglementaryStatus) return false
      } else {
        if (!speciesStatuts.includes(filters.selectedStatutReglementaire)) return false
      }
    }
  }

  return true
}

/**
 * Filtre les observations (SyntheseInsee[]) par tous les filtres actifs :
 * - temporels : anneeDebut/anneeFin, selectedAnnee, excludeIncompleteYear, selectedDate
 * - mois : selectedMois (les observations ont la dimension mois_obs)
 * - taxonomiques/statutaires : via matchesSpeciesFilters
 *
 * - diffusion : selectedDiffusion (« Afficher : observées ici seulement », story
 *   backlog-sensibilite-7, D-R21) : chaque ligne perd ses observations signalées (unité de
 *   diffusion qui déborde de la zone), une ligne à 0 disparaît (`retirerSignalees`). Les lignes
 *   concernées sont alors de NOUVEAUX objets, jamais celles du store.
 *
 * Point d'entrée centralisé — tous les graphiques et KPI doivent l'utiliser
 * au lieu de basculer sur les données phéno (qui perdent la dimension année).
 */
export function filterObservations(
  observations: SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState
): SyntheseInsee[] {
  const currentYear = new Date().getFullYear()
  // Pré-calculer les mois sélectionnés (hors de la boucle)
  const selectedMonthNumbers = filters.selectedMois
    ? convertMonthNamesToNumbers(filters.selectedMois)
    : null

  const filtrees = observations.filter(obs => {
    // Exclure l'année en cours (incomplète) pour éviter les chutes trompeuses sur les graphiques temporels
    if (filters.excludeIncompleteYear && obs['An Obs'] >= currentYear) return false
    // anneeDebut/anneeFin clippent la plage (masquage admin — les années hors plage sont absentes)
    if (filters.anneeDebut && obs['An Obs'] < filters.anneeDebut) return false
    if (filters.anneeFin && obs['An Obs'] > filters.anneeFin) return false
    // selectedAnnee : filtre highlight-filter (sélection à l'intérieur de la plage)
    // Les deux filtres sont orthogonaux : anneeDebut clip, selectedAnnee sélectionne
    if (filters.selectedAnnee &&
        !isValueInFilter(filters.selectedAnnee, obs['An Obs'])) return false

    // selectedMois : filtre par mois sur les observations (dimension mois_obs)
    if (selectedMonthNumbers && selectedMonthNumbers.length > 0) {
      if (obs['Mois Obs'] === undefined || !isValueInFilter(selectedMonthNumbers, obs['Mois Obs'])) return false
    }

    // selectedDate : dérive an_obs + mois_obs depuis la date ISO "YYYY-MM-DD"
    if (filters.selectedDate) {
      const dates = Array.isArray(filters.selectedDate) ? filters.selectedDate : [filters.selectedDate]
      const matchesAny = dates.some(d => {
        const year = parseInt(d.substring(0, 4))
        const month = parseInt(d.substring(5, 7))
        return obs['An Obs'] === year && (obs['Mois Obs'] === undefined || obs['Mois Obs'] === month)
      })
      if (!matchesAny) return false
    }

    const species = speciesData.get(obs['Cd Ref'])
    if (!species) return false

    return matchesSpeciesFilters(species, filters)
  })
  return filters.selectedDiffusion === 'ici' ? retirerSignalees(filtrees) : filtrees
}

/**
 * SOMME des observations d'un jeu DÉJÀ filtré — la seule implémentation du dépôt (story 28-3.3,
 * AC10).
 *
 * ⚠️ **Pourquoi cette primitive existe en plus de `selectNbObsFiltres` ci-dessous.** L'expression
 * `filtered.reduce((sum, o) => sum + o['Nb Obs'], 0)` vivait à L'OCTET PRÈS en trois endroits
 * (`KpiCards.tsx`, `TerritoirePageClient.tsx`, `TerritoireComparisonClient.tsx`), et le pied du
 * panneau de filtres en fait un quatrième. Mais ces trois sites tiennent DÉJÀ leur tableau
 * `filtered` sous la main — ils en tirent aussi un décompte d'espèces : leur faire appeler
 * l'enveloppe complète referait `filterObservations` une seconde fois sur le même jeu, à chaque
 * changement de filtre. Ils consomment donc la primitive, le pied consomme l'enveloppe, et
 * `filterUtils.test.ts` prouve que les deux portes rendent le même nombre.
 *
 * ⛔ **Ne touche PAS au comptage d'ESPÈCES**, qui diverge entre les deux bandeaux territoire
 * (`KpiCards.tsx:53` replie sur `cd_ref_sp` via `compteEspecesFeed` — ADR-20-04 / INV-004 —
 * tandis que `TerritoirePageClient.tsx:377` fait un `Set` de `'Cd Ref'`). Défaut PRÉEXISTANT,
 * hors périmètre de 28-3.3, nommé ici pour qu'il ne soit pas pris pour une régression. C'est
 * aussi la raison pour laquelle le pied compte des OBSERVATIONS et non des espèces : la somme de
 * `'Nb Obs'` ne pose pas la question `cd_ref_sp`.
 */
export function sommeNbObs(observations: readonly SyntheseInsee[]): number {
  return observations.reduce((sum, o) => sum + o['Nb Obs'], 0)
}

/**
 * Nombre d'observations que les filtres courants laissent — LE chiffre du bandeau de chiffres
 * clés, et celui du pied du panneau de filtres plein écran (story 28-3.3, AC10).
 *
 * Enveloppe `filterObservations`, pour l'appelant qui ne tient PAS déjà son tableau filtré.
 *
 * ⚠️ **Aucun appelant de production à ce jour, et il faut le dire plutôt que le laisser
 * croire.** Les trois sites de duplication consomment `sommeNbObs` (ils tiennent `filtered`
 * sous la main, cf. ci-dessus) ; le pied du panneau de filtres territoire reçoit en prop la
 * variable du bandeau (`filteredStats.totalObs`), et le pied fiche vient du hook du bandeau.
 * L'enveloppe reste exportée comme la porte NOMMÉE de « combien d'observations ce jeu de
 * filtres laisse-t-il ? », pour le prochain appelant qui partirait des observations brutes —
 * mais elle n'est aujourd'hui exercée que par son test de parité, et un lecteur qui la croirait
 * sur le chemin chaud chercherait le chiffre au mauvais endroit.
 */
export function selectNbObsFiltres(
  observations: SyntheseInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState
): number {
  return sommeNbObs(filterObservations(observations, speciesData, filters))
}

/**
 * Filtre les données phénologiques (PhenoMoisInsee[]) par filtre mois (selectedMois)
 * et filtres taxonomiques/statutaires (via matchesSpeciesFilters).
 * Utilisé par les dashboards quand selectedMois est actif.
 */
export function filterPhenologie(
  phenologie: PhenoMoisInsee[],
  speciesData: Map<string, SpeciesData>,
  filters: FilterState
): PhenoMoisInsee[] {
  const selectedMonthNumbers = convertMonthNamesToNumbers(filters.selectedMois)

  return phenologie.filter(pheno => {
    if (selectedMonthNumbers.length > 0 && !isValueInFilter(selectedMonthNumbers, pheno['Mois Obs'])) return false

    // selectedDate : dérive mois depuis la date ISO "YYYY-MM-DD" pour filtrer la phénologie
    if (filters.selectedDate) {
      const dates = Array.isArray(filters.selectedDate) ? filters.selectedDate : [filters.selectedDate]
      const matchesAny = dates.some(d => {
        const month = parseInt(d.substring(5, 7))
        return pheno['Mois Obs'] === month
      })
      if (!matchesAny) return false
    }

    const species = speciesData.get(pheno['CD REF (pheno!mois!insee)'])
    if (!species) return false

    return matchesSpeciesFilters(species, filters)
  })
}
