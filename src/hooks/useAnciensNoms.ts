// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * `useAnciensNoms(query)` — synonymes TaxRef des espèces du site qui correspondent à la saisie
 * de `/especes` (story `backlog-recherche-anciens-noms`, D5).
 *
 *  - **Anti-rebond de 250 ms** : la route coûte ~100 ms sur un catalogue de 10 000 espèces
 *    (mesure PNR du 2026-09-24), sur un pool à `max: 5`. Une requête par frappe serait un
 *    gaspillage, une par pause suffit.
 *  - ⛔ **`AbortController` à chaque nouvelle saisie** : sans lui, la réponse de « lac » peut
 *    arriver après celle de « lacerta » et l'écraser. AC6.
 *  - **Les résultats sont liés à la saisie qui les a produits** : entre deux réponses, la
 *    liste d'une saisie PRÉCÉDENTE n'est jamais servie pour la saisie courante (elle pourrait
 *    nommer une espèce que le texte actuel ne désigne plus).
 *  - Rien sous `ANCIENS_NOMS_Q_MIN` caractères ; une erreur rend une liste vide (la recherche
 *    directe continue de marcher, l'ancien nom est un bonus).
 *
 * ⚠️ `Zone5Especes` est monté DEUX fois (bureau et étroit), chacun avec son champ : ce hook
 * vit dans chaque montage, jamais dans un état partagé (même raison que le tri, D6 de B3).
 */
import { useEffect, useState } from 'react'
import { loadAnciensNoms } from '@/utils/csvLoader'
import { ANCIENS_NOMS_Q_MIN } from '@/lib/especes/anciensNomsCore'
import type { AncienNom } from '@/types/espece-catalogue'

export const ANCIENS_NOMS_DEBOUNCE_MS = 250

const AUCUN: AncienNom[] = []

export function useAnciensNoms(query: string): AncienNom[] {
  const q = query.trim()
  const [etat, setEtat] = useState<{ q: string; resultats: AncienNom[] }>({ q: '', resultats: AUCUN })

  useEffect(() => {
    if (q.length < ANCIENS_NOMS_Q_MIN) return
    const controller = new AbortController()
    const minuteur = setTimeout(() => {
      loadAnciensNoms(q, controller.signal)
        .then((resultats) => {
          if (!controller.signal.aborted) setEtat({ q, resultats })
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted || (err as { name?: string } | null)?.name === 'AbortError') return
          console.error('Recherche par ancien nom indisponible :', err)
          setEtat({ q, resultats: AUCUN })
        })
    }, ANCIENS_NOMS_DEBOUNCE_MS)
    return () => {
      clearTimeout(minuteur)
      controller.abort()
    }
  }, [q])

  return q.length >= ANCIENS_NOMS_Q_MIN && etat.q === q ? etat.resultats : AUCUN
}
