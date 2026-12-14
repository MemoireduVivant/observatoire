// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-e2e-reprise-4-faux-404` : **décider du statut AVANT la frontière de streaming.**
 *
 * `loading.tsx` (même segment) enveloppe la PAGE dans un `<Suspense>` : dès que la page attend,
 * Next envoie l'écran d'attente, et le statut 200 part avec lui. Un `notFound()` ou un
 * `redirect()` levé ensuite par la page ne change plus le statut : faux 404 (« soft 404 ») sur
 * `/espece/abc`, 200 au lieu de 307 quand le monde Espèces est coupé. Ce layout se rend AU-DESSUS
 * de ce `<Suspense>` : ce qu'il lève part avant le premier octet, avec son vrai statut.
 *
 * Il ne tranche que ce qui se décide SANS lire la fiche : la garde des mondes (cache module de
 * `getAppMode`) et le FORMAT de l'identifiant. Un `cd_ref` bien formé mais inconnu reste à la page,
 * après le streaming : l'attendre ici retarderait l'écran d'attente de la lecture d'identité, ce
 * que `loading.tsx` existe pour empêcher (`e9ace847`).
 *
 * ⚠️ Un `notFound()` levé ici n'est PAS rattrapé par le `not-found.tsx` de ce segment, mais par
 * celui du parent : `src/app/espece/not-found.tsx`, qui rend la même page brandée.
 *
 * La page garde ses propres appels (garde et `parseCdRef`) : ils ordonnent l'annonce de la ronde 1
 * (`annonceRonde1Cablage.test.ts`) et ne coûtent rien de plus (`getAppMode` est dédupliqué).
 */
import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { notFound } from 'next/navigation'
import { getMondesPrevisualises } from '@/lib/adminConfigEffective'
import { assertMondeActif } from '@/lib/appMode'
import { parseCdRef } from '@/lib/validateCdRef'

interface LayoutProps {
  children: ReactNode
  params: Promise<{ cd_ref: string }>
}

/**
 * Le titre de l'onglet quand ce layout lève `notFound()` : la page n'est alors pas rendue, son
 * `generateMetadata` non plus. Identifiant bien formé : rien, la page décide.
 */
export async function generateMetadata({ params }: Omit<LayoutProps, 'children'>): Promise<Metadata> {
  const { cd_ref } = await params
  return parseCdRef(cd_ref) === null ? { title: 'Espèce introuvable — Observatoire' } : {}
}

export default async function EspeceLayout({ children, params }: LayoutProps) {
  const { appMode: apercuMode } = await getMondesPrevisualises()
  await assertMondeActif('espece', apercuMode)
  const { cd_ref } = await params
  if (parseCdRef(cd_ref) === null) notFound()
  return children
}
