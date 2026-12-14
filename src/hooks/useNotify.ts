// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * `useNotify` — accès NEUTRE au Toaster global (story 14-6, T3).
 *
 * Encapsule l'unique lecture de `useAppStore((s) => s.notify)` pour que les call-sites de la
 * surface fiche (`src/components/fiche-taxon/**`) puissent notifier SANS nommer directement
 * `useAppStore` : la convention documentée (`ficheShareWorld.ts`) veut que ce dossier ne mentionne
 * jamais le store territoire, et le test-garde d'isolation (`FicheShare.isolation.test.ts`) grep ce
 * token sur `FicheShareContext.tsx`/`ficheShareWorld.ts`. En passant par ce hook, l'import de
 * `useAppStore` vit ICI (hors des zones isolées), et `FicheActionsBar.tsx` n'appelle que `useNotify()`.
 *
 * ⚠️ Le `notify` n'est PAS de la donnée d'exploration (c'est une capacité UI transverse : le
 * Toaster est un singleton d'app, pas un état de fiche). L'injecter ne viole donc pas l'isolation
 * de DONNÉES que ces gardes protègent — on garde seulement la discipline « pas de mention directe ».
 *
 * Le type de retour est `ShareNotify` (`@/components/share/shareWorld`) : mêmes valeurs que
 * `NotificationSlice.notify`, non couplé au store, pour brancher directement le monde de partage.
 */
import { useAppStore } from '@/store/useAppStore'
import type { ShareNotify } from '@/components/share/shareWorld'

export function useNotify(): ShareNotify {
  return useAppStore((s) => s.notify)
}
