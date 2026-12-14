// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * L'orbe de chargement (story `backlog-chargement-orbes`) : le SEUL module qui importe
 * `thinking-orbs` (garde `couleursThemeCablage.test.ts`). `<Spinner>` le charge à la demande, par
 * un `import()` : un tenant resté sur la roue ne télécharge jamais la librairie.
 *
 * - Décorative (D7) : le conteneur porte `aria-hidden`, qui neutralise le `role="img"` et les
 *   libellés anglais de la librairie. Le sens passe par le texte voisin ou le `role="status"` de
 *   l'appelant, comme pour la roue.
 * - `theme="light"` forcé : l'observatoire n'a pas de mode sombre ; en `auto`, un visiteur en
 *   système sombre aurait une encre claire sur fond clair.
 * - `gravity` jamais passé (réaction au curseur, hors propos).
 * - `prefers-reduced-motion` : la librairie dessine déjà une image fixe, sans boucle.
 *
 * ⚠️ `dessin` est la taille de dessin de la librairie (20, 32 ou 64, sinon elle plante) ;
 * `affichage` est la taille à l'écran, posée par `style`, que la librairie applique après le sien.
 */
import { ThinkingOrb } from 'thinking-orbs'
import type { EtatOrbe } from '@/lib/chargement/etatsOrbe'
import type { DessinOrbe } from '@/lib/chargement/formeDuChargement'

export interface OrbeChargementProps {
  etat: EtatOrbe
  dessin: DessinOrbe
  /** Diamètre affiché, en pixels CSS. */
  affichage: number
  /** `#rrggbb` : la librairie rend gris, sans erreur, tout autre format (`oklch`, `var()`). */
  couleur: string
  className?: string
  testId?: string
}

export function OrbeChargement({ etat, dessin, affichage, couleur, className, testId }: OrbeChargementProps) {
  // maxWidth/aspectRatio : sur un petit écran, l'orbe se réduit à la place disponible au lieu de déborder.
  const taille = { width: affichage, height: affichage, maxWidth: '100%', aspectRatio: '1 / 1' }
  return (
    <div aria-hidden="true" data-testid={testId} data-orbe={etat} className={className} style={taille}>
      <ThinkingOrb state={etat} size={dessin} theme="light" color={couleur} style={taille} />
    </div>
  )
}
