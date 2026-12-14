// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Alias `/taxon/espece/[cd_ref]` → redirect 308 permanent vers `/espece/[cd_ref]`.
 *
 * Story 9-5 (AC6, archi §5 décision W5). L'URL `/espece/[cd_ref]` reste
 * canonique (QR codes / partages prod intacts). Cet alias permet à l'arbre du
 * vivant de `/especes` (ex-Epic 11, dissous 2026-06-05) de pointer tous les rangs
 * via `/taxon/{rang}/{id}` de façon uniforme, sans casser les URL espèce déjà en prod.
 *
 * `?from=` est préservé au hop pour que le bouton retour reste fonctionnel.
 * Redirect 308 (permanent) et non 307 : l'alias est stable.
 *
 * `<FicheTaxonLink>` reste inchangé (émet `/espece/{cdRef}` directement).
 */
import { notFound, permanentRedirect } from 'next/navigation'
import { parseCdRef } from '@/lib/validateCdRef'
import { especeFicheHref } from '@/lib/ficheRoutes'
// Story BAS-1bis (D9) — relevé en revue adverse : cette redirection est la **cinquième** du
// dépôt et la seule que le tableau D9 avait manquée. Elle perdait le preview sur un hop que le
// visiteur ne voit pas, et le **308 est PERMANENT** : le navigateur rejoue l'effacement depuis
// son cache aux visites suivantes, même une fois le correctif déployé. C'est le seul des cinq
// sites dont la panne survit au déploiement du correctif.
import { avecPreview } from '@/lib/previewLien'
import { previewParamCourant } from '@/lib/previewLienServeur'

interface PageProps {
  params: Promise<{ cd_ref: string }>
  // Next peut livrer `from` en tableau si le paramètre est répété (?from=a&from=b).
  searchParams: Promise<{ from?: string | string[] }>
}

export default async function TaxonEspeceAlias({ params, searchParams }: PageProps) {
  const { cd_ref } = await params
  // ⚠️ On réémet la valeur PARSÉE, jamais la chaîne brute. `parseCdRef` s'appuie sur
  // `Number()`, qui accepte `'0x10'`, `'0189'`, `' 189 '`, `'+189'`, `'1e3'` : les
  // utiliser comme prédicat puis réinjecter l'entrée d'origine produirait un 308 vers
  // une URL NON canonique (`/espece/0x10`), servie ensuite comme la fiche 16 — deux
  // adresses pour une fiche, dans un alias dont la raison d'être est la canonicité.
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) return notFound()
  const { from } = await searchParams
  // Normalise un éventuel tableau (paramètre répété) en première valeur.
  const fromStr = Array.isArray(from) ? from[0] : from
  // Helper de route (story 10-6) : il porte le `?from=` encodé et la garde falsy.
  // Lu SEULEMENT sur la branche de redirection : rien à demander aux en-têtes sur un 404.
  // ⚠️ Le preview se pose SUR le href produit, jamais dans `ficheRoutes.ts` (D6) : la fabrique
  // sert aussi les liens de partage et les QR codes.
  const preview = await previewParamCourant()
  permanentRedirect(avecPreview(especeFicheHref(cdRef, fromStr), preview))
}
