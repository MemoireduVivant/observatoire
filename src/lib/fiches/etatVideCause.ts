// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-11-heritage-fiche` (AC7) : **l'état vide d'une fiche nomme sa
 * cause** (« Aucune observation de Leucorrhinia rubicunda rencontrée dans Vimeu en mai, de 2015 à 2025 »)
 * et offre une sortie PAR filtre posé, plutôt qu'une phrase générique et un seul bouton.
 *
 * C'est le filet de l'héritage : un filtre hérité de l'accueil puis modifié, ou un lien partagé
 * devenu obsolète, peut vider la fiche. Le visiteur doit voir lequel, et pouvoir retirer celui-là.
 *
 * PUR : l'état de filtre et un résolveur de nom de lieu (la matière de zone de la fiche) suffisent.
 */
import type { FicheFilterState } from './types'
import { formatMonthLong } from '@/utils/formatters'
import { categorieDeCleStatut, estCleSansStatutLr } from '@/lib/statutsNomenclature'

/** Les axes retirables un par un, dans l'ordre où la phrase les cite. */
export type AxeSortieEtatVide =
  | 'lieu'
  | 'mois'
  | 'annees'
  | 'periode'
  | 'taxo'
  | 'groupe'
  | 'listeRouge'
  | 'statutReglementaire'

export interface CauseEtatVide {
  /** Ce qui suit « Aucune observation de X rencontrée » ; `''` sans filtre. */
  phrase: string
  sorties: { axe: AxeSortieEtatVide; libelle: string }[]
}

/** Au-delà, les lieux sont comptés plutôt qu'énumérés. */
const MAX_LIEUX_NOMMES = 3

const LIBELLE_REGL: Record<string, string> = { protege: 'protégé', znieff: 'ZNIEFF déterminante' }

const liste = <T,>(v: T | T[] | null | undefined): T[] => (v == null ? [] : Array.isArray(v) ? v : [v])

/** « a », « a et b », « a, b et c ». */
function enumerer(valeurs: readonly string[], conj = 'et'): string {
  if (valeurs.length <= 1) return valeurs.join('')
  return `${valeurs.slice(0, -1).join(', ')} ${conj} ${valeurs[valeurs.length - 1]}`
}

export function causeEtatVide(
  filters: FicheFilterState,
  nomLieu: (code: string) => string,
  defautAnneeDebut: number | null = null
): CauseEtatVide {
  const tete: string[] = []
  const suite: string[] = []
  const sorties: CauseEtatVide['sorties'] = []

  const lieux = liste(filters.geographic).map(String)
  if (lieux.length > 0) {
    tete.push(lieux.length > MAX_LIEUX_NOMMES ? `dans ${lieux.length} lieux` : `dans ${enumerer(lieux.map(nomLieu))}`)
    sorties.push({ axe: 'lieu', libelle: lieux.length > 1 ? 'Retirer les lieux' : 'Retirer le lieu' })
  }

  const mois = liste(filters.temporal)
  if (mois.length > 0) {
    tete.push(`en ${enumerer(mois.map((m) => formatMonthLong(m).toLowerCase()))}`)
    sorties.push({ axe: 'mois', libelle: mois.length > 1 ? 'Retirer les mois' : 'Retirer le mois' })
  }

  const annees = filters.selectedAnnees ?? []
  if (annees.length > 0) {
    suite.push(`en ${enumerer(annees.map(String))}`)
    sorties.push({ axe: 'annees', libelle: 'Retirer les années choisies' })
  }

  // Le défaut admin d'année (borne de début seule) n'est pas un choix du visiteur : jamais une cause.
  const defautSeul = defautAnneeDebut !== null && filters.annee?.min === defautAnneeDebut && (filters.annee?.max ?? null) === null
  const min = defautSeul ? null : (filters.annee?.min ?? null)
  const max = defautSeul ? null : (filters.annee?.max ?? null)
  if (min !== null || max !== null) {
    suite.push(min !== null && max !== null ? `de ${min} à ${max}` : min !== null ? `depuis ${min}` : `jusqu’en ${max}`)
    sorties.push({ axe: 'periode', libelle: 'Retirer la période' })
  }

  const taxo = liste(filters.taxo)
  if (taxo.length > 0) {
    suite.push(`parmi les ${taxo.join(', ')}`)
    sorties.push({ axe: 'taxo', libelle: 'Retirer le taxon' })
  }

  const groupes = liste(filters.groupe)
  if (groupes.length > 0) {
    suite.push(`dans le groupe ${enumerer(groupes, 'ou')}`)
    sorties.push({ axe: 'groupe', libelle: groupes.length > 1 ? 'Retirer les groupes' : 'Retirer le groupe' })
  }

  const lr = liste(filters.listeRouge)
  if (lr.length > 0) {
    const codes = lr.map((k) => (estCleSansStatutLr(k) ? 'non évaluée' : (categorieDeCleStatut(k) ?? k)))
    suite.push(`pour la Liste rouge ${enumerer([...new Set(codes)], 'ou')}`)
    sorties.push({ axe: 'listeRouge', libelle: 'Retirer la Liste rouge' })
  }

  const regl = liste(filters.statutReglementaire)
  if (regl.length > 0) {
    suite.push(`pour le statut ${enumerer(regl.map((t) => LIBELLE_REGL[t] ?? t), 'ou')}`)
    sorties.push({ axe: 'statutReglementaire', libelle: 'Retirer le statut réglementaire' })
  }

  const phrase = [tete.join(' '), suite.join(', ')].filter((s) => s !== '').join(', ')
  return { phrase, sorties }
}
