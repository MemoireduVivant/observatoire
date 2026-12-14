// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useRef } from 'react'

/**
 * LA FERMETURE D'UNE FEUILLE PAR LE RETOUR D'ANDROID ET PAR ESCAPE (backlog-smartphone-15, D1, D2).
 *
 * Un `CloseWatcher` par niveau de feuille ouvert (menu, tiroir, écran de choix, Partager, Sommaire,
 * calque…). Le navigateur empile les watchers dans l'ordre de leur création et adresse chaque
 * demande de fermeture (Escape sur ordinateur, bouton ou geste retour sur Android) à celui du
 * DESSUS : un appui ferme un niveau, jamais deux, et l'historique n'est pas touché (F5 : cette
 * story n'écrit rien dans `window.history`).
 *
 * ## La règle, pour le prochain développeur
 *
 * Une feuille se ferme par `useFermetureFeuille`, jamais par un écouteur Escape qui écoute seul quand
 * `CloseWatcher` existe : l'écouteur `keydown` de la feuille commence par
 * `if (closeWatcherDisponible()) return`. Sans quoi une frappe ferme DEUX niveaux (F2, mesuré) :
 * l'écouteur dépile l'écran, puis le watcher reçoit la même frappe et ferme la feuille.
 * Un contrôle qui consomme Escape dans une feuille (listbox, Tiptap, code PIN) annule son `keydown`
 * (`preventDefault`) : le navigateur ne traite les watchers que si le `keydown` n'est pas annulé.
 * ⚠️ `stopPropagation` ne suffit pas : le watcher ne passe pas par la propagation.
 *
 * ## Le contrat
 *
 * - API absente (Safari iOS, jsdom, navigateur ancien) : le crochet ne fait rien, l'écouteur Escape
 *   de la feuille reste le repli, à l'identique (D3, AC4).
 * - Le watcher ne dépend QUE de `ouvert`. `fermer` passe par une ref écrite dans un effet (revue de
 *   28-3.5) : recréé à chaque rendu du parent, le watcher de la feuille repasserait AU-DESSUS de
 *   celui de son écran de choix, et le retour fermerait le mauvais niveau, sans un mot.
 * - Le X ne change pas (D4) : il ferme directement, le nettoyage détruit le watcher. ⛔ Jamais
 *   `requestClose()` ET la fermeture directe : `onclose` fermerait une seconde fois.
 * - Activation (F3) : un watcher créé sans geste de l'utilisateur est groupé avec le précédent, et
 *   une seule demande les ferme tous. Une feuille ouverte par un tap crée le sien dans l'effet qui
 *   suit le tap, avec sa propre activation. Une feuille ouverte sans geste (au chargement, par
 *   programme) hérite du regroupement : pas de contournement.
 */

/** `true` si le navigateur a `CloseWatcher` (Chrome et Firefox ; pas Safari iOS). */
export function closeWatcherDisponible(): boolean {
  return typeof window !== 'undefined' && typeof window.CloseWatcher === 'function'
}

/** Pose un `CloseWatcher` tant que `ouvert` ; le retour d'Android ou Escape appellent `fermer`. */
export function useFermetureFeuille(ouvert: boolean, fermer: () => void): void {
  const fermerRef = useRef(fermer)
  useEffect(() => {
    fermerRef.current = fermer
  })

  useEffect(() => {
    if (!ouvert || !closeWatcherDisponible()) return
    const watcher = new window.CloseWatcher!()
    watcher.onclose = () => fermerRef.current()
    return () => watcher.destroy()
  }, [ouvert])
}
