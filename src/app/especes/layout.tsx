// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-e2e-reprise-4-faux-404` : **la garde des mondes AVANT la frontière de streaming.**
 *
 * Même remède que `src/app/espece/[cd_ref]/layout.tsx`, qui porte l'explication complète : sans ce
 * layout, `loading.tsx` envoie l'écran d'attente avec un statut 200, et le `redirect()` de la garde,
 * levé ensuite par la page, n'est plus un 307. Ici, il part avant le premier octet.
 */
import type { ReactNode } from 'react'
import { getMondesPrevisualises } from '@/lib/adminConfigEffective'
import { assertMondeActif } from '@/lib/appMode'

export default async function EspecesLayout({ children }: { children: ReactNode }) {
  const { appMode: apercuMode } = await getMondesPrevisualises()
  await assertMondeActif('espece', apercuMode)
  return children
}
