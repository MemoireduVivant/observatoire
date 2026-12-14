// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { redirect, notFound } from 'next/navigation'
import { TERRITOIRE_SLUGS } from '@/lib/territoireSlugs'
// Story BAS-1bis (D9) — cette redirection perdait la query string. `src/app/page.tsx` la
// préserve déjà (idiome 10-3) ; ici le lien court aurait effacé le décor du prospect sans
// qu'il ait cliqué sur autre chose qu'un raccourci.
import { avecPreview } from '@/lib/previewLien'
import { previewParamCourant } from '@/lib/previewLienServeur'

interface PageProps {
  params: Promise<{ slug: string }>
}

export async function generateMetadata() {
  return { robots: { index: false } }
}

export default async function SlugPage({ params }: PageProps) {
  const { slug } = await params
  // `Object.hasOwn` : un nom hérité d'Object (`constructor`) n'est pas un raccourci.
  const entry = Object.hasOwn(TERRITOIRE_SLUGS, slug) ? TERRITOIRE_SLUGS[slug] : undefined
  if (!entry) return notFound()
  // redirect (307) plutôt que permanentRedirect (308) : le mapping peut évoluer
  // (renommages de zones en DB) → évite des 308 mis en cache chez les navigateurs/Google
  // Lu SEULEMENT sur la branche de redirection : rien à demander aux en-têtes sur un 404.
  const preview = await previewParamCourant()
  redirect(avecPreview(`/territoire/${entry.type}/${entry.code}`, preview))
}
