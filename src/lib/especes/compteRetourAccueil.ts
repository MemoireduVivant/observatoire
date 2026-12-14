// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-11-heritage-fiche` (AC5) : **le lien retour d'une fiche dit combien
 * d'espèces l'accueil filtré qu'il restaure affichait** (« Retour aux 23 espèces »).
 *
 * Seul `?from=` voyage de l'accueil à la fiche ; le compte passe par `sessionStorage` :
 * l'accueil le tient à jour sous l'adresse qu'il écrit dans ses liens, la
 * fiche le relit si sa provenance est EXACTEMENT cette adresse. Rien dans l'URL, donc rien de
 * falsifiable par un lien forgé ; un lien partagé ou un nouvel onglet retombe sur le libellé générique.
 *
 * ⚠️ Le stockage peut manquer ou lever (navigation privée, données bloquées, aperçu) : chaque accès est
 * gardé, et l'absence donne le libellé d'avant la story. C'est une commodité d'affichage, jamais un
 * état dont quelque chose dépend.
 */
import { formatNumberFull } from '@/utils/formatters'
import { CLES_TAXO_ACCUEIL, type EtatFiltresAccueil } from './filtresAccueilUrl'

export const CLE_COMPTE_ACCUEIL = 'obs-mdv:compte-accueil-especes'

/** L'accueil porte-t-il un filtre ? Le tri n'en est pas un : il ne retire aucune espèce. */
export function accueilFiltre(etat: EtatFiltresAccueil): boolean {
  return (
    CLES_TAXO_ACCUEIL.some((c) => (etat.taxo[c] ?? []).length > 0) ||
    etat.lr !== null ||
    etat.regl.length > 0 ||
    etat.anneeMin !== null ||
    etat.anneeMax !== null ||
    etat.mois.length > 0 ||
    etat.lieu !== null ||
    etat.raccourcis.length > 0
  )
}

/** Mémorise le compte affiché pour cette adresse d'accueil ; `null` retire l'entrée. */
export function ecrireCompteAccueil(stockage: Storage | null | undefined, href: string, n: number | null): void {
  if (!stockage) return
  try {
    if (n === null) stockage.removeItem(CLE_COMPTE_ACCUEIL)
    else stockage.setItem(CLE_COMPTE_ACCUEIL, JSON.stringify({ href, n }))
  } catch {
    // Stockage refusé : le retour gardera son libellé générique.
  }
}

/** Le compte mémorisé pour CETTE provenance, ou `null`. */
export function lireCompteAccueil(stockage: Storage | null | undefined, fromHref: string | null | undefined): number | null {
  if (!stockage || !fromHref) return null
  try {
    const brut = stockage.getItem(CLE_COMPTE_ACCUEIL)
    if (brut === null) return null
    const v: unknown = JSON.parse(brut)
    if (typeof v !== 'object' || v === null) return null
    const { href, n } = v as { href?: unknown; n?: unknown }
    return href === fromHref && typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : null
  } catch {
    return null
  }
}

/** Le libellé du retour avec le compte ; sans compte (ou zéro), le libellé reçu, inchangé. */
export function libelleRetourAvecCompte(label: string, n: number | null): string {
  if (n === null || n === 0) return label
  return n === 1 ? 'Retour à 1 espèce' : `Retour aux ${formatNumberFull(n)} espèces`
}
