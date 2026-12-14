// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * **La traduction des filtres du territoire en query de carte de mailles.**
 * Story `backlog-perf-carte-mailles-territoire` (B12b), décision D6.
 *
 * ## Pourquoi cette traduction existe, et ce qu'elle doit garantir
 *
 * La carte de points du territoire filtre **en mémoire** : `ObsMap` reçoit les points bruts et
 * les tamise avec `filters` et `speciesData`. La carte de mailles, elle, reçoit un **agrégat** —
 * le grain `(maille)` imposé par le verdict V1 de B12a, parce que le grain `(maille × cd_ref)`
 * coûterait **+ 56,3 %** de plus que la route `points`, **à chaque chargement, y compris ceux où
 * le visiteur ne filtre jamais**. Il n'y a donc plus rien à tamiser côté client : le filtre doit
 * repartir au serveur (patron 17-7).
 *
 * ⛔ **Et la seule chose inadmissible serait de laisser le filtre sans effet EN SILENCE.** La
 * carte de points filtre aujourd'hui ; une vue par défaut qui ignorerait le filtre posé
 * montrerait autre chose que ce que la page annonce. L'ordre de priorité du cadrage est sans
 * ambiguïté : *« Rien n'achète une erreur visible. »*
 *
 * ## ⛔ Le piège que ce module existe pour fermer : `selectedDate` porte des PAIRES
 *
 * Cinq des six axes temporels se traduisent sans perte. Le sixième ne se traduit pas du tout avec
 * le vocabulaire de la fiche, et **le manquer aurait été muet**.
 *
 * `selectedDate` est posé par un clic sur le calendrier (`CalendarObservations`) et vaut une
 * liste de `YYYY-MM-DD` ; `ObsMap` le teste **par paire** : `p.a === year && p.m === month`.
 * Sérialisé en `?annees=2020,2021&mois=5,6`, il devient **« (2020 ou 2021) ET (mai ou juin) »** —
 * soit **quatre** combinaisons là où le visiteur en a choisi **deux**. La carte de mailles aurait
 * donc peint **plus** que ce que le filtre retient, sans qu'aucun compteur de la page ne bouge et
 * sans qu'un test ne rougisse.
 *
 * ⇒ Un axe **`dates`** propre au territoire porte les paires telles quelles (`YYYY-MM`). ⚠️ Il
 * n'est **pas** ajouté à `parseGeoFilterParams` : ce parseur est partagé par sept routes de fiche
 * qui n'ont pas ce filtre, et y ajouter un axe qu'aucune n'honore élargirait leur clé de cache
 * pour rien.
 *
 * ## Ce qui n'est PAS traduit, et pourquoi c'est sans perte
 *
 * ⚠️ **`selectedGroupe` est délibérément ignoré** — comme dans `ObsMap`, et pour la même raison :
 * c'est un filtre de **mise en évidence** (les autres groupes passent en opacité réduite), jamais
 * un masquage. Le traduire en `cd_refs` **retirerait de la carte** ce que le produit se contente
 * d'estomper.
 *
 * ⚠️ Module **PUR** : ni `pool`, ni MapLibre, ni store. Il est lu par un Client Component et par
 * ses tests.
 */
import type { FilterState } from '@/types'
import type { SpeciesData } from '@/utils/dataJoiner'
import { matchesSpeciesFilters, convertMonthNamesToNumbers } from '@/utils/filterUtils'
import { isValueInFilter } from '@/utils/filterHelpers'

/**
 * Les axes taxonomiques et statutaires qui **masquent** réellement des espèces.
 *
 * ⛔ `selectedGroupe` n'y figure pas (voir l'en-tête). ⚠️ Cette liste doit rester **le miroir
 * exact** de ce que `matchesSpeciesFilters` teste, moins `selectedGroupe` : un axe ajouté là et
 * oublié ici ferait diverger la carte de mailles de la carte de points — la première montrerait
 * tout, la seconde filtrerait, et rien ne le dirait.
 */
const AXES_MASQUANTS: (keyof FilterState)[] = [
  'selectedRegne',
  'selectedPhylum',
  'selectedClasse',
  'selectedGroup2',
  'selectedOrdre',
  'selectedFamille',
  'selectedEspece',
  'selectedRedListCategory',
  'selectedStatutReglementaire',
]

/** Un filtre d'espèce est-il posé ? (sinon : aucun `cd_refs`, donc aucune clause) */
export function aUnFiltreEspece(filters: FilterState): boolean {
  return AXES_MASQUANTS.some((axe) => {
    const v = filters[axe]
    return v !== null && v !== undefined && (!Array.isArray(v) || v.length > 0)
  })
}

/**
 * Les `cd_ref` que le filtre retient, ou `undefined` si aucun filtre d'espèce n'est posé.
 *
 * ⛔ **`undefined` et non « toutes les espèces », et la nuance est le cœur du contrat.** Envoyer
 * la liste complète poserait une clause `ANY(2 736 valeurs)` sur **chaque** chargement non
 * filtré : mesuré le 2026-09-16, cela coûte **3 015 528 buffers contre 1 387 182** — c'est-à-dire
 * qu'on paierait + 117 % pour n'exclure personne. L'absence de filtre doit rester l'absence de
 * clause.
 */
export function cdRefsVisibles(
  filters: FilterState,
  speciesData: Map<string, SpeciesData> | null | undefined,
): number[] | undefined {
  if (!speciesData || !aUnFiltreEspece(filters)) return undefined
  // ⚠️ `selectedGroupe: null` — exactement comme `ObsMap` : mise en évidence, pas masquage.
  const pourEspeces = { ...filters, selectedGroupe: null }
  const retenus: number[] = []
  speciesData.forEach((species, cdRef) => {
    if (!matchesSpeciesFilters(species, pourEspeces)) return
    const n = Number(cdRef)
    if (Number.isInteger(n) && n > 0) retenus.push(n)
  })
  return retenus
}

/**
 * Sérialise l'état de filtre du territoire pour `/api/territoires/mailles`.
 *
 * ⚠️ Rend une **chaîne** (sans le `?`) et non un objet : c'est ce que le cœur de chargement
 * attend, et une chaîne est une dépendance de `useEffect` stable par construction.
 */
export function serializeTerritoireMaillesFiltres(
  type: string,
  code: string,
  filters: FilterState,
  speciesData: Map<string, SpeciesData> | null | undefined,
): string {
  const params = new URLSearchParams()
  params.set('type', type)
  params.set('code', code)

  // ── Mois ────────────────────────────────────────────────────────────────────────────────
  const mois = convertMonthNamesToNumbers(filters.selectedMois).filter((m) => m >= 1 && m <= 12)
  if (mois.length > 0) params.set('mois', mois.join(','))

  // ── Bornes d'années ─────────────────────────────────────────────────────────────────────
  let anneeMin = filters.anneeDebut ?? null
  let anneeMax = filters.anneeFin ?? null

  // ⚠️ `excludeIncompleteYear` se traduit par une BORNE HAUTE, parce que c'est exactement ce que
  // `ObsMap` fait (`p.a >= currentYear` ⇒ exclu). ⛔ Ne pas l'oublier : c'est un filtre que le
  // visiteur ne voit pas comme un filtre — il est posé par une case à cocher globale —, donc son
  // absence sur la carte de mailles ne se remarquerait que par un écart de comptes.
  if (filters.excludeIncompleteYear) {
    const plafond = new Date().getFullYear() - 1
    anneeMax = anneeMax === null ? plafond : Math.min(anneeMax, plafond)
  }
  if (anneeMin !== null) params.set('annee_min', String(anneeMin))
  if (anneeMax !== null) params.set('annee_max', String(anneeMax))

  // ── Set d'années cliquées ───────────────────────────────────────────────────────────────
  const annees = toListe(filters.selectedAnnee)
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n >= 1800 && n <= 2200)
  if (annees.length > 0) params.set('annees', annees.join(','))

  // ── Dates (PAIRES année-mois), l'axe propre au territoire ───────────────────────────────
  const dates = toListe(filters.selectedDate)
    .map((d) => String(d).slice(0, 7))
    .filter((d) => /^\d{4}-\d{2}$/.test(d))
  // ⚠️ Dédupliqué : un clic sur deux jours du même mois vaut une seule paire, et deux entrées
  // identiques dans un `ANY()` ne coûtent rien mais rendent l'URL — donc la clé de cache CDN —
  // inutilement variable.
  const datesUniques = [...new Set(dates)]
  if (datesUniques.length > 0) params.set('dates', datesUniques.join(','))

  // ── Espèces ─────────────────────────────────────────────────────────────────────────────
  const cdRefs = cdRefsVisibles(filters, speciesData)
  // ⛔ `cdRefs` PRÉSENT mais vide ⇒ `cd_refs=` vide ⇒ carte vide et HONNÊTE : le visiteur a posé
  // un filtre qui ne retient aucune espèce, la carte doit le dire. Replier vers la carte pleine
  // serait le « faux réactif » que 18-37 interdit.
  if (cdRefs !== undefined) params.set('cd_refs', cdRefs.join(','))

  return params.toString()
}

/** Normalise un axe de filtre (scalaire | tableau | null) en tableau. */
function toListe(v: unknown): unknown[] {
  if (v === null || v === undefined) return []
  return Array.isArray(v) ? v : [v]
}

/**
 * Le prédicat « ce mois est-il retenu ? », réexporté pour les tests de parité.
 *
 * ⚠️ Il n'est PAS utilisé par la sérialisation — il documente que le module connaît le même
 * vocabulaire de filtre que `ObsMap`, et sert aux tests qui comparent les deux chemins.
 */
export const estValeurDansFiltre = isValueInFilter
