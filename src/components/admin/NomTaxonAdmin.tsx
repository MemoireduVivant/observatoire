// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { NomAffichable } from '@/lib/nomsFr/nomAffichableTaxon'

/**
 * Un taxon nommé dans l'admin (série `backlog-noms-fr`, D-N13, D4-4) : « Français (Latin) », ou le
 * latin seul quand aucun nom français n'existe. Le latin d'une espèce est en italique, celui d'un
 * rang supra en romain (D-N10). Le texte brut du même nom, pour une phrase ou une liste : `nomEtLatin`.
 */
export default function NomTaxonAdmin({ nom }: { nom: NomAffichable }) {
  const latin = (texte: string) => (nom.italique ? <em>{texte}</em> : texte)
  // Un latin vide (donnée absente) ne fait pas un second nom : pas de « Citron () » (revue R2).
  if (nom.secondaire === '') return <>{nom.principal}</>
  if (nom.secondaire === null) return <>{latin(nom.principal)}</>
  return (
    <>
      {nom.principal} ({latin(nom.secondaire)})
    </>
  )
}
