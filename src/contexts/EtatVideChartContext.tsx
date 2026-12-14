// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { createContext, useContext, useEffect } from 'react'

/**
 * Canal par lequel un composant qui **EST** un état vide le fait savoir au
 * `MobileScrollContainer` qui l'enveloppe (story 28-2.4, décision D4).
 *
 * ── Le défaut réparé ────────────────────────────────────────────────────────
 * Un graphique vidé par un filtre héritait quand même du `min-width` de son palier :
 * son message « Aucune donnée », centré sur 700 px dans une boîte de 310, sortait de
 * l'écran à droite. La carte paraissait blanche, et le gradient annonçait un contenu
 * qui n'existait pas.
 *
 * ── Pourquoi un SIGNAL, et pas une détection ────────────────────────────────
 * Trois façons de « deviner » le vide ont été écartées, chacune pour une raison
 * mesurable — les réécrire coûterait le même temps qu'elles ont déjà coûté :
 *  - `el.querySelector('[data-etat-vide]')` dans la mesure : la mesure ne tourne qu'au
 *    montage et sur `ResizeObserver`. Or un graphique se vide **quand un filtre change**,
 *    sans que la boîte ne change de taille : la re-mesure n'arriverait JAMAIS. Muet, donc
 *    pire que rien.
 *  - un effet à dépendance `[children]` : `children` est une référence neuve à chaque
 *    rendu du parent ⇒ une lecture de `scrollWidth` (donc un reflow forcé) à chaque rendu,
 *    sur 29 cartes. Le mur de perf de ce produit est le rendu client.
 *  - un `MutationObserver` sur la piste : un graphique Nivo mute son DOM en permanence
 *    pendant ses animations. L'observateur tournerait en boucle.
 *
 * ⛔ **La valeur du Provider est la FONCTION stable, JAMAIS un objet littéral.**
 * `value={{ signaler }}` recréerait un objet à chaque rendu et ferait re-rendre les 48
 * consommateurs de `NoDataAnimation` à chaque frame de défilement — exactement le défaut
 * que 28-2.3 vient de fermer sur `ChartRenderProvider`.
 *
 * `null` = personne n'écoute. C'est le cas NOMINAL : `NoDataAnimation` est monté sur des
 * dizaines de sites qui n'ont aucun conteneur de défilement au-dessus d'eux.
 */
const EtatVideContext = createContext<((vide: boolean) => void) | null>(null)

export const EtatVideProvider = EtatVideContext.Provider

/**
 * Appelé par un composant qui **est** un état vide. Inerte hors Provider.
 *
 * ⚠️ Le signalement passe par un `useEffect`, donc il arrive **un rendu après** le montage
 * de l'état vide : un frame peut afficher le `min-width` avant qu'il ne soit retiré.
 * Limite assumée (28-2.4/D4) — la corriger demanderait de remonter la connaissance du vide
 * au-dessus du conteneur, c'est-à-dire dans les 38 composants de graphique.
 */
export function useSignalerEtatVide(): void {
  const signaler = useContext(EtatVideContext)
  useEffect(() => {
    if (!signaler) return
    signaler(true)
    return () => signaler(false)
  }, [signaler])
}
