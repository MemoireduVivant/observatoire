// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import type { TaxonRang } from './FicheTaxon'

interface Props {
  rang: TaxonRang
}

export function FicheTaxonNotImplemented({ rang }: Props) {
  return (
    <section className="modern-card p-8">
      <h1>Fiche {rang} — bientôt disponible</h1>
    </section>
  )
}
