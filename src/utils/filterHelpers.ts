// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// Utilitaires pour gérer les filtres multiples
import type { FilterState } from '../types'
import { libellesValeursFiltre } from '../lib/filterConfig'
import { RANG_LIBELLE } from '../lib/taxonRang'
import { codeCategorieLR } from './lrMapping'

/**
 * Contrat type des valeurs de filtre taxonomique :
 * - `selectedRegne`/`selectedPhylum`/`selectedClasse`/`selectedOrdre`/`selectedFamille`/`selectedGroup2`/`selectedGroupe`
 *   sont **toujours** `string | string[] | null` (jamais `number`).
 * - `selectedEspece` (`cd_ref` espèce sélectionnée) est **toujours** `string | string[] | null`.
 *   Bien que `cd_ref` soit numérique côté DB (`taxonomie.taxref.cd_nom`), la valeur est conservée
 *   sous forme de string côté store/URL pour cohérence avec :
 *   - `?cd_ref=4587` (URL = string)
 *   - `row.cdRef` (CSV/JSON serializer = string)
 *   - `isValueInFilter` qui utilise `===` strict (un futur producer numérique casserait silencieusement).
 *
 * Si un nouveau call-site veut produire une valeur numérique pour ces clés, il **doit** la
 * coercer via `String(value)` avant d'appeler `setFilter`.
 */

/**
 * Bucket "taxonomie manquante" — valeur de fallback affichée dans certains graphiques
 * (TreeTaxonomique, dropdown règnes pré-Lot 1) quand `cd_ref.regne|phylum|classe|...` est null.
 * **Cette valeur n'est jamais une vraie valeur de filtre** : elle ne matche aucune espèce
 * (`row.regne === 'Inconnu'` est toujours faux). Si elle apparaît dans un filtre actif (URL
 * ou clic graphique), le filtre doit être ignoré ou la valeur retirée d'un array.
 */
export const UNKNOWN_TAXON_LABEL = 'Inconnu'

/**
 * Retourne `true` si la valeur est le bucket `'Inconnu'` (case-insensitive trim).
 * Utilisé par `applyFiltersFromURL` pour sanitize les params URL taxonomiques.
 */
export function isUnknownTaxon(value: unknown): boolean {
  return typeof value === 'string' && value.trim().toLowerCase() === UNKNOWN_TAXON_LABEL.toLowerCase()
}

/**
 * Clés de FilterState à exclure des affichages utilisateur (PDF, lien, badges).
 * Ce ne sont pas des filtres "métier" — ce sont des champs techniques internes
 * qui ne doivent pas apparaître dans la liste des filtres actifs montrée à l'utilisateur.
 *
 * Typé via `satisfies readonly (keyof FilterState)[]` : tout renommage d'une clé
 * de FilterState casse la compilation, et le helper est un type guard qui narrow
 * `string` vers `ExcludableFilterKey` côté consommateur.
 */
const EXCLUDABLE_FILTER_KEYS = ['activeFilters', 'excludeIncompleteYear'] as const satisfies readonly (keyof FilterState)[]
export type ExcludableFilterKey = (typeof EXCLUDABLE_FILTER_KEYS)[number]

export function isExcludableFilterKey(key: string): key is ExcludableFilterKey {
  return (EXCLUDABLE_FILTER_KEYS as readonly string[]).includes(key)
}

export function isValueInFilter<T extends number | string>(
  filterValue: T | T[] | null,
  testValue: T
): boolean {
  if (filterValue === null || filterValue === undefined) return false
  
  if (Array.isArray(filterValue)) {
    return filterValue.includes(testValue)
  }
  
  return filterValue === testValue
}

/**
 * Formate une date ISO "YYYY-MM-DD" en format lisible français ("2 janvier 2021").
 */
function formatDateISO(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  const MOIS = [
    'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
    'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
  ]
  return `${d} ${MOIS[m - 1] || m} ${y}`
}

export function getFilterDisplayValue(
  filterValue: number | string | number[] | string[] | null,
  monthNames?: string[],
  filterKey?: string
): string {
  if (!filterValue) return ''

  // Story backlog-sensibilite-7 : la valeur du filtre « Afficher » se lit, elle ne se montre jamais brute.
  if (filterKey === 'selectedDiffusion') return filterValue === 'ici' ? 'observées ici seulement' : ''

  // Dates ISO → format lisible
  if (filterKey === 'selectedDate') {
    if (Array.isArray(filterValue)) {
      if (filterValue.length === 0) return ''
      const formatted = (filterValue as string[]).map(formatDateISO)
      if (formatted.length <= 2) return formatted.join(', ')
      return `${formatted.slice(0, 2).join(', ')} et ${formatted.length - 2} autres`
    }
    return formatDateISO(filterValue as string)
  }

  // Axe taxonomique à valeurs latines (registre, `valeursLatines`) ⇒ libellés français.
  // Ne s'applique que si l'appelant nomme la clé : c'est le libellé AFFICHÉ, jamais la valeur.
  if (filterKey) filterValue = libellesValeursFiltre(filterKey, filterValue)

  if (Array.isArray(filterValue)) {
    if (filterValue.length === 0) return ''
    if (filterValue.length === 1) {
      const value = filterValue[0]
      if (monthNames && typeof value === 'number') {
        return monthNames[value - 1] || value.toString()
      }
      return value.toString()
    }

    const displayValues = filterValue.map(value => {
      if (monthNames && typeof value === 'number') {
        return monthNames[value - 1] || value.toString()
      }
      return value.toString()
    })

    if (displayValues.length <= 3) {
      return displayValues.join(', ')
    } else {
      return `${displayValues.slice(0, 2).join(', ')} et ${displayValues.length - 2} autres`
    }
  }

  if (monthNames && typeof filterValue === 'number') {
    return monthNames[filterValue - 1] || filterValue.toString()
  }

  return filterValue.toString()
}

// Story `backlog-export-png-1` (D5) : les rangs Règne à Famille DÉRIVENT de `RANG_LIBELLE`, jamais
// une seconde table (« Phylum » imprimé sous une puce qui dit « Embranchement »). L'ordre des clés
// fait l'ordre de la ligne : on ne le change pas.
const FILTER_LABELS_FR: Partial<Record<keyof FilterState, string>> = {
  selectedGroupe:              'Groupe',
  selectedGroup2:              "Groupe d'espèces",
  selectedRegne:               RANG_LIBELLE.regne,
  selectedPhylum:              RANG_LIBELLE.phylum,
  selectedClasse:              RANG_LIBELLE.classe,
  selectedOrdre:               RANG_LIBELLE.ordre,
  selectedFamille:             RANG_LIBELLE.famille,
  selectedMois:                'Mois',
  selectedAnnee:               'Année',
  selectedRedListCategory:     'Liste rouge',
  selectedStatutReglementaire: 'Statut réglementaire',
  selectedEspece:              'Espèce',
  selectedDate:                'Date',
  selectedDiffusion:           'Afficher',
  anneeDebut:                  'Depuis',
  anneeFin:                    "Jusqu'à",
}

const MONTH_NAMES_FR = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
]

/**
 * Un morceau de la ligne « Filtres actifs » d'un territoire, avec son jeton de nom de fichier
 * (story `backlog-export-png-3-nom-de-fichier`, D4) : une seule lecture des filtres pour la ligne
 * du PNG, celle du CSV et le nom du fichier.
 *
 * `jeton` (D2), avant normalisation : la valeur affichée par défaut ; le code de catégorie pour
 * la Liste rouge ; le set d'années en `2012-et-2015` ; les bornes fusionnées (`2000-2020`,
 * `depuis-2000`, `jusqu-2020`). `null` : part fondue dans le jeton d'une autre (`anneeFin` quand
 * `anneeDebut` est posée), elle ne compte pas pour le plafond du nom.
 */
export interface PartFiltreTerritoire {
  cle: keyof FilterState
  libelle: string
  valeur: string
  jeton: string | null
}

function jetonPart(key: keyof FilterState, filters: FilterState, display: string): string | null {
  if (key === 'anneeDebut') {
    return filters.anneeFin != null ? `${filters.anneeDebut}-${filters.anneeFin}` : `depuis-${filters.anneeDebut}`
  }
  if (key === 'anneeFin') return filters.anneeDebut != null ? null : `jusqu-${filters.anneeFin}`
  if (key === 'selectedAnnee') {
    const annees = ([] as number[]).concat(filters.selectedAnnee ?? []).slice().sort((a, b) => a - b)
    return annees.join('-et-')
  }
  if (key === 'selectedRedListCategory') {
    const valeurs = ([] as string[]).concat(filters.selectedRedListCategory ?? [])
    return valeurs.map((v) => codeCategorieLR(v) ?? v).join(' ')
  }
  return display
}

/**
 * Les parts de la ligne « Filtres actifs », dans l'ordre de `FILTER_LABELS_FR`. Aucun filtre ⇒ `[]`.
 */
export function partsFiltresTerritoire(filters: FilterState): PartFiltreTerritoire[] {
  const parts: PartFiltreTerritoire[] = []

  for (const [key, label] of Object.entries(FILTER_LABELS_FR) as [keyof FilterState, string][]) {
    const val = filters[key]
    if (val === null || val === undefined) continue
    if (Array.isArray(val) && val.length === 0) continue
    const monthNames = key === 'selectedMois' ? MONTH_NAMES_FR : undefined
    const display = getFilterDisplayValue(val as string | number | string[] | number[] | null, monthNames, key as string)
    if (display) parts.push({ cle: key, libelle: label, valeur: display, jeton: jetonPart(key, filters, display) })
  }

  return parts
}

/** D2/D4 : les jetons du nom de fichier d'un PNG territoire, parts fondues écartées. */
export function jetonsFiltresTerritoire(filters: FilterState): string[] {
  return partsFiltresTerritoire(filters).flatMap((p) => (p.jeton === null ? [] : [p.jeton]))
}

/**
 * Construit une description lisible des filtres actifs pour les métadonnées CSV.
 * Retourne null si aucun filtre n'est actif.
 *
 * Story `backlog-export-png-1` (D2) : `Libellé : valeur`, avec l'espace avant les deux-points que
 * les pastilles de l'écran écrivent ; la même ligne sert le bandeau PNG (`formatFiltersForExport`).
 */
export function buildFiltersDescription(filters: FilterState): string | null {
  const parts = partsFiltresTerritoire(filters)
  return parts.length > 0 ? parts.map((p) => `${p.libelle} : ${p.valeur}`).join(' | ') : null
}

/**
 * Formate les filtres actifs pour le bandeau d'un PNG exporté via ChartExportCard.
 * Wrapper autour de buildFiltersDescription qui retourne toujours une chaîne.
 */
export function formatFiltersForExport(filters: FilterState): string {
  return buildFiltersDescription(filters) ?? ''
}
