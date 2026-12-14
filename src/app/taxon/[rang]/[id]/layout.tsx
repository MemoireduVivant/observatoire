// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-e2e-reprise-4-faux-404` : **décider du statut AVANT la frontière de streaming.**
 *
 * Même remède que `src/app/espece/[cd_ref]/layout.tsx`, qui porte l'explication complète :
 * `loading.tsx` envoie l'écran d'attente avec un statut 200 dès que la page attend, et un
 * `notFound()` ou un `redirect()` levé ensuite ne le change plus. Ce layout se rend au-dessus du
 * `<Suspense>` de `loading.tsx` : garde des mondes, rang hors whitelist supra et `cd_ref` mal formé
 * partent avec leur vrai statut (307, 404).
 *
 * Un taxon bien formé mais inconnu, ou incohérent avec son rang, reste à la page (lecture base).
 *
 * ⚠️ Un `notFound()` levé ici est rattrapé par `src/app/taxon/[rang]/not-found.tsx` (segment
 * parent), pas par le `not-found.tsx` voisin.
 */
import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { notFound } from 'next/navigation'
import { getMondesPrevisualises } from '@/lib/adminConfigEffective'
import { assertMondeActif } from '@/lib/appMode'
import { isTaxonRangSupra } from '@/lib/taxonRang'
import { parseCdRef } from '@/lib/validateCdRef'

function formatInvalide(rang: string, id: string): boolean {
  return !isTaxonRangSupra(rang) || parseCdRef(id) === null
}

interface LayoutProps {
  children: ReactNode
  params: Promise<{ rang: string; id: string }>
}

/** Le titre de l'onglet quand ce layout lève `notFound()` (la page n'est alors pas rendue). */
export async function generateMetadata({ params }: Omit<LayoutProps, 'children'>): Promise<Metadata> {
  const { rang, id } = await params
  return formatInvalide(rang, id) ? { title: 'Taxon introuvable — Observatoire' } : {}
}

export default async function TaxonLayout({ children, params }: LayoutProps) {
  const { appMode: apercuMode } = await getMondesPrevisualises()
  await assertMondeActif('espece', apercuMode)
  const { rang, id } = await params
  if (formatInvalide(rang, id)) notFound()
  return children
}
