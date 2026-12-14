// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-1.6 (V4, D7) puis story backlog-chargement-fiche-ecran-unique — **écran d'attente
 * du SERVER COMPONENT de la comparaison de territoires.**
 *
 * ⚠️ **Ce fichier ne ferme QUE le premier des deux trous de l'attente.** Il couvre le temps où
 * le Server Component `async` de cette route interroge la base ; il est **déjà démonté** quand
 * commence le second : le chargement du chunk client (`ssr: false`) puis ses `fetch`. Ce
 * second trou est fermé par le `loading:` de `TerritoireComparisonClientLoader.tsx`, et **il faut les deux** : avec les
 * 15,7 s mesurées à froid sur téléphone, c'est le second qui EST l'expérience mobile.
 *
 * ⛔ **`FicheLoadingScreen`, jamais un squelette `ZoneSkeleton`** : un squelette n'a le droit
 * d'exister que s'il est remplacé directement par le contenu qu'il dessine. Ici il était suivi
 * de l'écran bloquant du client, pas du contenu : la hauteur promise n'était jamais tenue et
 * la page clignotait. Le même écran, sans sous-titre (le nom est inconnu ici), sert donc
 * l'attente entière, et sa ligne de sous-titre reste réservée pour que la carte ne bouge pas.
 * Aucun wrapper de marge autour : il décalerait la carte par rapport à l'écran du client.
 */
import { FicheLoadingScreen } from '@/components/fiche-taxon/FicheLoadingScreen'

export default function Loading() {
  return <FicheLoadingScreen />
}
