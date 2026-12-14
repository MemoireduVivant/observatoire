// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Ce qu'une carte de visite affiche de ses boutons, story `backlog-visites-2-cartes` (D2-6).
 *
 * Pur, sans React : la garde de contenu des stories 5 et 6 relira `hrefCarteRendu` pour faire
 * échouer un bouton qui mènerait nulle part le jour du salon.
 */
import type { BoutonCarte, EtapeCarte } from './types'
import { LIBELLE_GARDER, LIBELLE_RECOMMENCER, LIBELLE_REVENIR, MOTIF_CHEMIN_INTERNE } from './constantes'

/** L'adresse réservée d'un bouton dont la cible n'est pas encore connue. */
export const HREF_A_DEFINIR = 'A_DEFINIR'

/**
 * Une adresse qu'on rend : `https://…`, `http://…` ou un chemin interne. Ni vide, ni `A_DEFINIR`,
 * ni `javascript:` (le contenu est du TSX du dépôt, mais un lien de carte ne doit rien exécuter).
 */
export function hrefCarteRendu(href: string): boolean {
  const h = href.trim()
  if (!h || h === HREF_A_DEFINIR) return false
  return /^https?:\/\/[^\s]+$/i.test(h) || MOTIF_CHEMIN_INTERNE.test(h)
}

/**
 * Les boutons d'une carte, gestes de fin compris (story `backlog-visites-4-etat-visiteur`, D4-2,
 * D4-5). La carte de récompense commence par « Explorer librement l’observatoire », le défaut (focalisé : c'est le
 * premier bouton qui n'est pas « Quitter ») ; puis « Revenir à ma vue de départ » s'il y en a une ;
 * puis les boutons du contenu ; puis « Recommencer pour le visiteur suivant » si l'instance le
 * permet. ⛔ Jamais de retour forcé : il effacerait la découverte du visiteur.
 */
export function boutonsDeCarte(
  carte: EtapeCarte,
  fin: { vueDeDepart: boolean; recommencer: boolean },
): readonly BoutonCarte[] {
  if (carte.variante !== 'recompense') return carte.boutons
  return [
    { libelle: LIBELLE_GARDER, action: 'garder' },
    ...(fin.vueDeDepart ? [{ libelle: LIBELLE_REVENIR, action: 'revenir' } as const] : []),
    ...carte.boutons,
    ...(fin.recommencer ? [{ libelle: LIBELLE_RECOMMENCER, action: 'recommencer' } as const] : []),
  ]
}

/** Une carte doit toujours se laisser quitter, même sans adresse encore fournie. */
const QUITTER: BoutonCarte = { libelle: 'Quitter', action: 'quitter' }

/**
 * Les boutons rendus, dans l'ordre du contenu, sans les liens sans adresse. Si aucun ne permet de
 * sortir de la carte (une action, ou un lien du même onglet), « Quitter » est ajouté : un visiteur
 * n'est jamais bloqué sur une carte dont les adresses manquent.
 */
export function boutonsRendus(boutons: readonly BoutonCarte[]): BoutonCarte[] {
  const rendus = boutons.filter((b) => !('href' in b) || hrefCarteRendu(b.href))
  const sortie = rendus.some((b) => 'action' in b || !b.nouvelOnglet)
  return sortie ? rendus : [...rendus, QUITTER]
}

/** L'index du bouton principal (focus initial) : le premier qui n'est pas « Quitter ». */
export function indexBoutonPrincipal(boutons: readonly BoutonCarte[]): number {
  const i = boutons.findIndex((b) => !('action' in b) || b.action !== 'quitter')
  return i === -1 ? 0 : i
}
