// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `pastillesFiltresFiche` : liste ordonnée des filtres qui s'appliquent aux graphiques d'une fiche
 * (story `backlog-export-png-1-filtres-et-periode`, D1).
 *
 * UNE source pour deux surfaces : les pastilles de `FicheFiltres` (qui y ajoute retrait,
 * `aria-label` et couleur, par clé) et la ligne « Filtres actifs » du PNG (`resumeFiltresFiche`).
 * Avant cette story, les pastilles se construisaient en ligne dans le composant, et le PNG de la
 * fiche n'avait aucune ligne de filtres : il se lisait comme un total.
 *
 * ⚠️ La liste porte TOUS les filtres posés, `taxo` compris. C'est `FicheFiltres` qui écarte la
 * pastille `taxo` quand son contrôle vit ailleurs (`taxoControlMounted`) et qui garde ses gardes
 * d'axe rendu ; le PNG, lui, garde tout : **un filtre qui s'applique au graphique figure sur le
 * PNG, même quand sa pastille vit dans un autre composant.**
 *
 * Ordre FIGÉ de l'écran : Périmètre, Mois, Territoire, Année min, Année max, Set d'années, Liste
 * rouge, Réglementaire, Taxon, Groupe. Pure : aucun store lu ; le contexte propre à la fiche (nom
 * des lieux, nombre de sous-espèces) entre en argument, les libellés de statut viennent de leurs
 * modules purs (`especeStatuts.ts`), les mêmes que la barre.
 */
import type { FicheFilterState } from './types'
import { groupeSousEspecesActif, libellePerimetreEspece } from './perimetreEspece'
import { REGL_TAG_LABEL, libelleStatutFiltrable } from '@/lib/especeStatuts'
import { formatMonthLong } from '@/utils/formatters'
import { parseStatutFiltrable } from '@/lib/statutsNomenclature'
import { nomAffichableValeur } from '@/lib/nomsFr/nomAffichableTaxon'

export type AxePastilleFiche =
  | 'perimetreEspece'
  | 'mois'
  | 'territoire'
  | 'anneeMin'
  | 'anneeMax'
  | 'anneeSet'
  | 'listeRouge'
  | 'reglementaire'
  | 'taxo'
  | 'groupe'

export interface PastilleFiltreFiche {
  /** Clé stable de la pastille (`territoire:80001`, `lr:LC`…), celle du `FilterChip`. */
  cle: string
  axe: AxePastilleFiche
  /** Terme de la pastille (`''` pour le périmètre, qui se lit seul). */
  libelle: string
  valeur: string
  /** Valeur posée dans le store, que le retrait ré-émet (jamais le libellé affiché). */
  brut: string | number
  /**
   * Morceau du nom de fichier du PNG (story `backlog-export-png-3-nom-de-fichier`, D2/D4), avant
   * normalisation : la valeur par défaut ; le code de catégorie pour la Liste rouge ; les bornes
   * d'année fusionnées (`2000-2020`, `depuis-2000`, `jusqu-2020`) ; le set d'années en un jeton
   * (`2012-et-2015`). `null` : pastille fondue dans le jeton d'une autre (borne max quand la min
   * est posée, années du set après la première), elle ne compte pas pour le plafond (D3).
   */
  jeton: string | null
}

export interface ContextePastillesFiche {
  /** Nom affiché d'un lieu ; repli sur le code quand il n'est pas (ou plus) dans la matière. */
  nomTerritoire: (code: string) => string
  /** Nombre de sous-espèces observées : seul le libellé du périmètre en dépend. */
  nbSousEspeces: number
}

const enListe = <T,>(v: T | T[] | null | undefined): T[] => (v == null ? [] : Array.isArray(v) ? v : [v])

export function pastillesFiltresFiche(
  filters: FicheFilterState,
  contexte: ContextePastillesFiche,
): PastilleFiltreFiche[] {
  const pastilles: PastilleFiltreFiche[] = []

  if (groupeSousEspecesActif(filters)) {
    pastilles.push({ cle: 'perimetreEspece', axe: 'perimetreEspece', libelle: '', valeur: libellePerimetreEspece(contexte.nbSousEspeces), brut: 'avec_sous_especes', jeton: libellePerimetreEspece(contexte.nbSousEspeces) })
  }
  const mois = enListe(filters.temporal).slice().sort((a, b) => a - b)
  if (mois.length > 0) {
    const valeur = mois.map((m) => formatMonthLong(m)).join(', ')
    pastilles.push({ cle: 'mois', axe: 'mois', libelle: 'Mois', valeur, brut: mois.join(','), jeton: valeur })
  }
  for (const code of enListe(filters.geographic)) {
    const valeur = contexte.nomTerritoire(code)
    pastilles.push({ cle: `territoire:${code}`, axe: 'territoire', libelle: 'Territoire', valeur, brut: code, jeton: valeur })
  }
  const anneeMin = filters.annee?.min ?? null
  const anneeMax = filters.annee?.max ?? null
  if (anneeMin !== null) {
    pastilles.push({ cle: 'anneeMin', axe: 'anneeMin', libelle: "Depuis l'année", valeur: String(anneeMin), brut: anneeMin, jeton: anneeMax !== null ? `${anneeMin}-${anneeMax}` : `depuis-${anneeMin}` })
  }
  if (anneeMax !== null) {
    pastilles.push({ cle: 'anneeMax', axe: 'anneeMax', libelle: "Jusque l'année", valeur: String(anneeMax), brut: anneeMax, jeton: anneeMin !== null ? null : `jusqu-${anneeMax}` })
  }
  const annees = (filters.selectedAnnees ?? []).slice().sort((a, b) => a - b)
  annees.forEach((annee, i) => {
    pastilles.push({ cle: `anneeSet:${annee}`, axe: 'anneeSet', libelle: 'Année', valeur: String(annee), brut: annee, jeton: i === 0 ? annees.join('-et-') : null })
  })
  // Story `backlog-statuts-s2` (AC5) : la pastille LR dit sa PORTÉE, jamais la seule catégorie.
  for (const cle of enListe(filters.listeRouge)) {
    const valeur = libelleStatutFiltrable(cle)
    pastilles.push({ cle: `lr:${cle}`, axe: 'listeRouge', libelle: 'Liste rouge', valeur, brut: cle, jeton: parseStatutFiltrable(cle)?.categorie ?? valeur })
  }
  for (const tag of enListe(filters.statutReglementaire)) {
    const valeur = REGL_TAG_LABEL[tag] ?? tag
    pastilles.push({ cle: `regl:${tag}`, axe: 'reglementaire', libelle: 'Réglementaire', valeur, brut: tag, jeton: valeur })
  }
  // Série `backlog-noms-fr` (D-N1, D-N2) : la pastille AFFICHE le nom français du sous-groupe
  // (« Accipitridés »), latin seul sans nom ; `brut` (retrait) et `jeton` (nom de fichier du PNG)
  // gardent la valeur latine posée : aucun nom de fichier ne change.
  for (const v of filters.taxo ?? []) {
    pastilles.push({ cle: `taxo:${v}`, axe: 'taxo', libelle: 'Taxon', valeur: nomAffichableValeur(v).principal, brut: v, jeton: v })
  }
  for (const v of enListe(filters.groupe)) {
    pastilles.push({ cle: `groupe:${v}`, axe: 'groupe', libelle: 'Groupe', valeur: String(v), brut: v, jeton: String(v) })
  }
  return pastilles
}

/**
 * D2 : la ligne « Filtres actifs » du PNG. `Libellé : valeur` (espace avant les deux-points, comme
 * les pastilles), morceaux séparés par ` | `. Aucun filtre ⇒ `undefined` : pas de ligne.
 */
export function resumeFiltresFiche(pastilles: readonly PastilleFiltreFiche[]): string | undefined {
  if (pastilles.length === 0) return undefined
  return pastilles.map((p) => (p.libelle ? `${p.libelle} : ${p.valeur}` : p.valeur)).join(' | ')
}

/**
 * Story `backlog-export-png-3-nom-de-fichier` (D2/D4) : les jetons du nom de fichier, dans l'ordre
 * des pastilles. Les pastilles fondues (`jeton: null`) n'en donnent aucun.
 */
export function jetonsFiltresFiche(pastilles: readonly PastilleFiltreFiche[]): string[] {
  return pastilles.flatMap((p) => (p.jeton === null ? [] : [p.jeton]))
}
