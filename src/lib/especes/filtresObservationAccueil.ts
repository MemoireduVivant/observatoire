// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-9-annees-mois-lieux-ui` : **ce que font les contrôles années, mois
 * et lieux de l'accueil Espèce**, sans React ni store.
 *
 * Les contrôles écrivent la clé de store `selectedObservationEspeces` (story 7), que l'adresse
 * reflète (story 1) et que la surcouche lit. Chaque geste rend l'état SUIVANT de cette clé, déjà
 * normalisé, ou `null` quand plus aucun axe ne filtre : le composant n'a qu'à l'écrire.
 *
 * ⛔ Mêmes bornes que l'adresse (`filtresAccueilUrl.ts`) et que le corps de la surcouche
 * (`surcoucheObservations.ts`) : années plausibles, mois 1 à 12, codes lisibles, un seul type de
 * lieu, au plus {@link MAX_CODES_LIEU} lieux. Un état que l'interface pose est donc toujours un
 * état que l'adresse relit à l'identique.
 */
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { MOIS_LONGS } from '@/lib/moisLibelles'
import {
  ANNEE_MAX_PLAUSIBLE,
  ANNEE_MIN_PLAUSIBLE,
  CODE_LIEU,
  MAX_CODES_LIEU,
  TYPES_LIEU_ACCUEIL,
  type TypeLieuAccueil,
} from './filtresAccueilUrl'

/** Forme de la clé de store `selectedObservationEspeces` (non nulle). */
export interface ObservationAccueil {
  anneeMin: number | null
  anneeMax: number | null
  mois: number[]
  lieu: { type: string; codes: string[] } | null
}

// ─── Types de lieu proposés ──────────────────────────────────────────────────

/**
 * Types exclus du filtre Lieu. `territoire_stats_summary`, d'où viennent les libellés, porte les
 * mailles depuis la story `backlog-choropleth-mailles-sans-filtre` : l'annuaire existerait. Les
 * garder hors du champ reste une décision de produit à reprendre : les mailles n'ont
 * pas de nom propre, et une instance peut en compter des milliers (5 969 sur herpéto) dans un
 * champ à suggestions. La sidebar territoire ne les liste pas non plus.
 */
export const TYPES_LIEU_SANS_ANNUAIRE: readonly TypeLieuAccueil[] = ['mailles']

/**
 * Les types de lieu que l'accueil propose (AC3) : ceux que l'admin active pour l'instance
 * (`territories_config`), dans son ordre, moins ceux sans annuaire. Configuration vide : tous,
 * même règle que `nbTypesTerritoireProposes`.
 */
export function typesLieuProposes(
  config: readonly { key: string; enabled: boolean; order: number }[] | null | undefined
): TypeLieuAccueil[] {
  const cles =
    !config || config.length === 0
      ? [...TYPES_LIEU_ACCUEIL]
      : config.filter((t) => t.enabled).sort((a, b) => a.order - b.order).map((t) => t.key)
  const out: TypeLieuAccueil[] = []
  for (const cle of cles) {
    const type = TYPES_LIEU_ACCUEIL.find((t) => t === cle)
    if (type && !TYPES_LIEU_SANS_ANNUAIRE.includes(type) && !out.includes(type)) out.push(type)
  }
  return out
}

// ─── Années ──────────────────────────────────────────────────────────────────

/**
 * Première et dernière année du catalogue (AC1, colonnes de la story 3). `null` quand le flux ne
 * les porte pas : les champs restent bornés par le plausible.
 */
export function bornesAnneesCatalogue(catalogue: readonly EspeceCatalogue[]): { min: number; max: number } | null {
  let min = Infinity
  let max = -Infinity
  for (const e of catalogue) {
    if (typeof e.premiere_annee === 'number') min = Math.min(min, e.premiere_annee)
    if (typeof e.derniere_annee === 'number') max = Math.max(max, e.derniere_annee)
  }
  return Number.isFinite(min) && Number.isFinite(max) ? { min, max } : null
}

const plausible = (n: number | null): number | null =>
  n !== null && Number.isInteger(n) && n >= ANNEE_MIN_PLAUSIBLE && n <= ANNEE_MAX_PLAUSIBLE ? n : null

// ─── Gestes ──────────────────────────────────────────────────────────────────

const VIDE: ObservationAccueil = { anneeMin: null, anneeMax: null, mois: [], lieu: null }

/** L'état suivant, normalisé ; `null` quand plus aucun axe ne filtre. */
export function observationSuivante(
  obs: ObservationAccueil | null | undefined,
  patch: Partial<ObservationAccueil>
): ObservationAccueil | null {
  const s = { ...VIDE, ...obs, ...patch }
  const mois = [...new Set(s.mois.filter((m) => Number.isInteger(m) && m >= 1 && m <= 12))].sort((a, b) => a - b)
  const lieu = s.lieu && s.lieu.codes.length > 0 ? { type: s.lieu.type, codes: [...s.lieu.codes] } : null
  const suivant = { anneeMin: s.anneeMin, anneeMax: s.anneeMax, mois, lieu }
  return suivant.anneeMin === null && suivant.anneeMax === null && mois.length === 0 && lieu === null ? null : suivant
}

/**
 * Les deux bornes d'années (AC1). Une seule borne est valide ; des bornes croisées sont échangées
 * (la saisie « 2020 » puis « 2010 » veut dire la période, pas une liste vide), comme le réducteur
 * de la fiche. Avec les bornes du catalogue, une saisie hors période est ramenée à la borne.
 */
export function poserAnnees(
  obs: ObservationAccueil | null | undefined,
  min: number | null,
  max: number | null,
  bornes?: { min: number; max: number } | null
): ObservationAccueil | null {
  const borner = (n: number | null) => (n === null || !bornes ? n : Math.min(Math.max(n, bornes.min), bornes.max))
  let a = plausible(borner(min))
  let b = plausible(borner(max))
  if (a !== null && b !== null && a > b) [a, b] = [b, a]
  return observationSuivante(obs, { anneeMin: a, anneeMax: b })
}

/** Pose ou retire un mois (AC2, multi-sélection). */
export function basculerMois(obs: ObservationAccueil | null | undefined, mois: number): ObservationAccueil | null {
  const actuels = obs?.mois ?? []
  return observationSuivante(obs, { mois: actuels.includes(mois) ? actuels.filter((m) => m !== mois) : [...actuels, mois] })
}

/**
 * Pose ou retire un lieu (AC3). Un lieu d'un autre type REMPLACE la sélection (un seul type par
 * sélection, story 8) : c'est au contrôle de demander confirmation avant. Au plafond, l'ajout est
 * refusé et l'état rendu tel quel (AC5) ; retirer reste toujours possible.
 */
export function basculerLieu(
  obs: ObservationAccueil | null | undefined,
  type: TypeLieuAccueil,
  code: string
): { obs: ObservationAccueil | null; refus: 'plafond' | null } {
  const courant = obs ?? null
  if (!CODE_LIEU.test(code)) return { obs: courant, refus: null }
  const memeType = courant?.lieu?.type === type
  const codes = memeType ? courant!.lieu!.codes : []
  if (codes.includes(code)) {
    return { obs: observationSuivante(courant, { lieu: { type, codes: codes.filter((c) => c !== code) } }), refus: null }
  }
  if (codes.length >= MAX_CODES_LIEU) return { obs: courant, refus: 'plafond' }
  return { obs: observationSuivante(courant, { lieu: { type, codes: [...codes, code] } }), refus: null }
}

/** Retire tous les lieux (changement de type confirmé, pilule condensée). */
export function retirerLieux(obs: ObservationAccueil | null | undefined): ObservationAccueil | null {
  return observationSuivante(obs, { lieu: null })
}

/** Nombre d'axes d'observation posés : années, mois, lieux comptent chacun pour un. */
export function compterFiltresObservation(obs: ObservationAccueil | null | undefined): number {
  if (!obs) return 0
  return (
    (obs.anneeMin !== null || obs.anneeMax !== null ? 1 : 0) + (obs.mois.length > 0 ? 1 : 0) + (obs.lieu && obs.lieu.codes.length > 0 ? 1 : 0)
  )
}

// ─── Pilules ─────────────────────────────────────────────────────────────────

/** Au-delà de ce nombre de lieux, leurs pilules se condensent en une seule (AC4). */
export const SEUIL_CONDENSATION_LIEUX = 3

/** Une pilule de filtre d'observation : ce qu'elle dit, et l'état que laisse son retrait. */
export interface PiluleObservation {
  key: string
  label: string
  value: string
  ariaLabel: string
  /** L'état de la clé de store après le retrait de cette pilule. */
  suivant: ObservationAccueil | null
  /** Pilule qui déplie (condensée) ou replie (dernière des lieux dépliés) la liste des lieux. */
  deplier?: { ouvert: boolean; libelle: string }
}

/**
 * Les pilules des filtres d'observation, dans l'ordre Quand puis Où : années, mois, lieux (AC4).
 * Une par valeur posée ; au-delà de {@link SEUIL_CONDENSATION_LIEUX} lieux, une seule pilule
 * « Vimeu + 3 lieux » qui les retire tous, dépliable en une pilule par lieu.
 */
export function pilulesObservation(
  obs: ObservationAccueil | null | undefined,
  nomLieu: (code: string) => string,
  lieuxDeplies: boolean
): PiluleObservation[] {
  if (!obs) return []
  const out: PiluleObservation[] = []
  if (obs.anneeMin !== null) {
    out.push({
      key: 'obs:anneeMin',
      label: "Depuis l'année",
      value: String(obs.anneeMin),
      // Sans la locution du champ (« Depuis l'année ») : pas de collision de nom avec l'input.
      ariaLabel: `Retirer le filtre à partir de ${obs.anneeMin}`,
      suivant: observationSuivante(obs, { anneeMin: null }),
    })
  }
  if (obs.anneeMax !== null) {
    out.push({
      key: 'obs:anneeMax',
      label: "Jusque l'année",
      value: String(obs.anneeMax),
      ariaLabel: `Retirer le filtre jusqu'à ${obs.anneeMax}`,
      suivant: observationSuivante(obs, { anneeMax: null }),
    })
  }
  for (const m of obs.mois) {
    const nom = MOIS_LONGS[m - 1]
    if (!nom) continue
    out.push({
      key: `obs:mois:${m}`,
      label: 'Mois',
      value: nom,
      ariaLabel: `Retirer le filtre mois ${nom.toLowerCase()}`,
      suivant: basculerMois(obs, m),
    })
  }
  const lieu = obs.lieu
  if (lieu && lieu.codes.length > 0) {
    const n = lieu.codes.length
    const condense = n > SEUIL_CONDENSATION_LIEUX
    if (condense && !lieuxDeplies) {
      out.push({
        key: 'obs:lieux',
        label: 'Lieux',
        value: `${nomLieu(lieu.codes[0])} + ${n - 1} lieux`,
        ariaLabel: `Retirer les ${n} lieux`,
        suivant: retirerLieux(obs),
        deplier: { ouvert: false, libelle: `Afficher les ${n} lieux` },
      })
    } else {
      lieu.codes.forEach((code, i) => {
        const nom = nomLieu(code)
        out.push({
          key: `obs:lieu:${code}`,
          label: 'Lieu',
          value: nom,
          ariaLabel: `Retirer le lieu ${nom}`,
          suivant: observationSuivante(obs, { lieu: { type: lieu.type, codes: lieu.codes.filter((c) => c !== code) } }),
          ...(condense && i === n - 1 ? { deplier: { ouvert: true, libelle: `Replier les ${n} lieux` } } : {}),
        })
      })
    }
  }
  return out
}
