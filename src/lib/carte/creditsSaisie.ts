// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Ce que l'écran Cartes exige d'une saisie de crédits (story backlog-carte-credits-2, AC6, AC7).
 *
 * ⚠️ Asymétrie voulue (session du 2026-10-05, §2) : le FORMULAIRE exige une mention pour un fond
 * neuf ou dont l'URL change ; le SERVEUR tolère l'absence, pour qu'un re-post d'une configuration
 * existante ne réponde jamais en erreur. Un fond existant sans crédit est signalé, jamais bloqué.
 */
import { type CreditFond, creditValide, creditsRelus } from './creditsCarte'

/** Une ligne de saisie : le lien est une chaîne, vide quand l'admin n'en pose pas. */
export interface LigneCredit {
  label: string
  href?: string
}

interface FondSaisi {
  key: string
  name: string
  url: string
  credits?: readonly LigneCredit[]
}

const versCredit = ({ label, href }: LigneCredit): CreditFond => {
  const lien = href?.trim()
  return lien ? { label: label.trim(), href: lien } : { label: label.trim() }
}

/**
 * Les crédits du formulaire « Ajouter un fond », prêts pour le brouillon : rognés, lignes
 * entièrement vides écartées. `null` tant qu'il n'y a aucune mention, ou qu'une ligne est
 * invalide (lien non https, lien sans mention) : le bouton d'ajout reste inactif.
 */
export function creditsAjoutables(lignes: readonly LigneCredit[]): CreditFond[] | null {
  const remplies = lignes.filter((l) => l.label.trim() !== '' || (l.href ?? '').trim() !== '').map(versCredit)
  if (remplies.length === 0 || !remplies.every(creditValide)) return null
  return remplies
}

/** Le fond ne crédite personne : aucun crédit lisible (avertissement non bloquant, AC7). */
export function fondSansCredit(fond: { credits?: unknown }): boolean {
  return creditsRelus(fond.credits).length === 0
}

/**
 * La raison qui empêche d'enregistrer les fonds custom du brouillon, ou `null`.
 *
 * - Une ligne de crédit invalide (mention vide ou trop longue, lien non https) : le serveur la
 *   refuserait, l'écran le dit avant.
 * - Un fond neuf, ou dont l'URL a changé depuis la dernière lecture, sans mention.
 */
export function blocageCreditsFonds(
  reference: readonly FondSaisi[] | undefined,
  brouillon: readonly FondSaisi[],
): string | null {
  for (const fond of brouillon) {
    const nom = fond.name.trim() || fond.url
    const credits = fond.credits ?? []
    if (!credits.map(versCredit).every(creditValide)) {
      return `« ${nom} » : une mention est vide ou trop longue, ou son lien ne commence pas par https://.`
    }
    const avant = reference?.find((r) => r.key === fond.key)
    const urlNeuve = !avant || avant.url !== fond.url
    if (urlNeuve && credits.length === 0) {
      return `« ${nom} » : indiquez au moins une mention pour créditer ce fond.`
    }
  }
  return null
}
