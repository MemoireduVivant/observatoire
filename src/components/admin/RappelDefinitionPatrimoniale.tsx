// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// preview-lien-exempt: lien de NAVIGATION ADMIN vers « Page Espèces », l'écran admin lit la
// configuration RÉELLE, jamais un preview (BAS-0, décision 5 ; `avecPreview` refuse `/admin*`).
import Link from 'next/link'
import type { DefinitionPatrimoniale } from '@/lib/patrimoniale'
import { phraseMethodePatrimoniale } from '@/lib/patrimonialeTexte'

/**
 * Rappel EN LECTURE de la définition patrimoniale de l'instance, dans le panneau « Personnaliser »
 * de la stat « Espèces patrimoniales » (story `backlog-patrimoniale-definition-instance`, AC6).
 *
 * ⛔ Il ne modifie rien : la définition se règle sur la carte « Espèces patrimoniales » de la page
 * Espèces, vers laquelle il renvoie. Le texte saisi ici s'affiche APRÈS la phrase générée, il ne
 * la remplace pas.
 */
export function RappelDefinitionPatrimoniale({ definition }: { definition: DefinitionPatrimoniale }) {
  return (
    <div className="rounded border border-white/10 bg-white/5 p-2 text-xs" data-testid="rappel-definition-patrimoniale">
      <p className="text-(--admin-text-muted)">Définition en vigueur, affichée avant votre texte :</p>
      <p className="text-(--admin-text)">{phraseMethodePatrimoniale(definition)}</p>
      <p className="text-(--admin-text-muted) mt-1">
        Elle se règle sur la page{' '}
        <Link href="/admin/especes#especes-patrimoniales" className="font-medium underline">
          Espèces, carte « Espèces patrimoniales »
        </Link>
        .
      </p>
    </div>
  )
}
