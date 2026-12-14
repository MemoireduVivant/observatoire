// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useState, useCallback, useEffect, useRef } from 'react'
import { Code2, Copy } from 'lucide-react'
import Disclosure from '@/components/share/ui/Disclosure'
import { useSnippetThemeColors } from '@/components/share/ui/useSnippetThemeColors'
import BadgeTerritoireCard, { generateBadgeSnippet } from '../BadgeTerritoireCard'
import type { ShareOptionId } from '@/lib/shareConfig'
import { track } from '@/lib/analytics/track'
import type { ShareClickTarget } from '@/lib/analytics/shareTargets'

/**
 * Étage 3 — « Autres façons de partager » (story 14-3, commit 3 ; 14-12).
 *
 * ⚠️ Story 14-12 — la carte « Fiche officielle » est RETIRÉE DU RENDU (capacité mise de côté).
 * Le type `fiche_officielle` reste un id de composition légal (D1 — `ShareOptionId` / défauts /
 * shim legacy `share_menu` INCHANGÉS), simplement plus rien ne le rend ici et le panneau admin
 * ne l'expose plus. La prop `syntheseUrl` a donc disparu : ce composant ne produit plus aucun
 * lien fiche. Ne PAS ré-introduire d'import de générateur d'URL ici (ex-PIÈGE N°3, garde
 * `ShareExportModal.worldAgnostic.test.ts`).
 *
 * OCCURRENCE UNIQUE du badge/embed (AC9/AC10) : le `<pre>` est CACHÉ derrière l'aperçu visuel et
 * un « Voir le code » — on montre à l'utilisateur ce qu'il comprend (le badge), pas ce qu'il doit
 * coller (le HTML). 14-12 (D2) : la COPIE devient le réflexe — un bouton PRIMAIRE « Copier le code
 * HTML » posé sous l'aperçu, AU-DESSUS du dépliable ; voir le HTML reste un geste d'audit optionnel.
 * Le bouton de copie interne au `Disclosure` est retiré (redondant : deux boutons copiant la même
 * string en partageant le même `snippetCopied` afficheraient « copié » aux deux endroits).
 */

export interface AutresFaconsProps {
  nomZone: string
  typeLabel: string
  nbEspeces: number
  totalObs: number
  /** URL portée par le badge — parité avec les 2 implémentations d'origine (`activeUrl`). */
  badgeUrl: string
  siteLabel: string
  filterSummary?: string
  // Story 14-5 — RÉSOLU depuis la présence (`gateOptions` énumère l'univers des ids, donc
  // chaque clé existe). ⚠️ Le typer sur les 5 clés legacy « marcherait » — TS tolère les
  // propriétés excédentaires hors littéral — mais serait FAUX en silence : `composition`
  // y serait invisible.
  partageOptions: Record<ShareOptionId, boolean>
  /** Résout à `true` si le presse-papiers a bien reçu le texte — c'est ce qui autorise le « copié ». */
  onCopyText: (text: string) => Promise<boolean>
}

export default function AutresFacons({
  nomZone,
  typeLabel,
  nbEspeces,
  totalObs,
  badgeUrl,
  siteLabel,
  filterSummary,
  partageOptions,
  onCopyText,
}: AutresFaconsProps) {
  const themeColors = useSnippetThemeColors()
  const [snippetCopied, setSnippetCopied] = useState(false)

  const snippet = generateBadgeSnippet({
    nomZone,
    typeLabel,
    nbEspeces,
    totalObs,
    bgStart: themeColors.bgStart,
    bgEnd: themeColors.bgEnd,
    accent: themeColors.accent,
    icon: themeColors.icon,
    href: badgeUrl,
    siteLabel,
    filterSummary,
  })

  // Les timers sont suivis et purgés au démontage : cet étage vit sous un `Disclosure`, qui
  // démonte au repli. `PartageRapideTab` (supprimé) tenait déjà ce registre — le défork ne doit
  // pas jeter une hygiène au passage.
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([])
  useEffect(() => () => { timersRef.current.forEach(clearTimeout) }, [])

  // ⚠️ On n'annonce « copié » qu'APRÈS confirmation du presse-papiers. Poser le drapeau
  // synchroniquement affichait « copié ! » alors que la copie venait d'échouer — et sur une
  // fiche, où `world.notify` est un no-op (14-2b D5), c'était le SEUL retour : l'utilisateur repart
  // convaincu d'avoir le contenu dans son presse-papiers, avec l'ancien à la place.
  // `onCopied` (story analytics-2, AC3) — exécuté DANS le même `then`, après la même
  // confirmation que le drapeau. Un second `onCopyText()` pour émettre l'event écrirait deux
  // fois dans le presse-papiers : l'effet passe donc par ce paramètre, pas par un appel de plus.
  const copyThen = useCallback((text: string, flag: (v: boolean) => void, onCopied?: () => void) => {
    onCopyText(text).then((ok) => {
      if (!ok) return
      flag(true)
      timersRef.current.push(setTimeout(() => flag(false), 2000))
      onCopied?.()
    })
  }, [onCopyText])

  const copySnippet = useCallback(
    // 🔴 `target` est le mot 'integrer', jamais le `snippet` (HTML complet, URL incluse).
    () =>
      copyThen(snippet, setSnippetCopied, () =>
        track('share_click', { target: 'integrer' satisfies ShareClickTarget })
      ),
    [copyThen, snippet]
  )

  // D6 — la garde ne dépend que de ce qui rend ENCORE quelque chose. Y laisser `fiche_officielle`
  // (retiré du rendu) ferait rendre un `<div>` vide pour un tenant `fiche_officielle:true,
  // integrer:false`.
  if (!partageOptions.integrer) return null

  return (
    <div className="flex flex-col gap-2">
      {/* Intégrer — occurrence UNIQUE, code masqué derrière l'aperçu (§4ter / AC9) */}
      <span className="flex items-center gap-2 text-xs font-medium text-gray-600">
        <Code2 className="w-3.5 h-3.5 text-(--color-primary-ink-site)" />
        Intégrer sur un site web
        <span className="font-normal text-gray-400">— pour la personne qui gère votre site (code HTML)</span>
      </span>
      <div className="overflow-hidden" style={{ transform: 'scale(0.9)', transformOrigin: 'top left' }}>
        <BadgeTerritoireCard
          nomZone={nomZone}
          typeLabel={typeLabel}
          nbEspeces={nbEspeces}
          totalObs={totalObs}
          siteLabel={siteLabel}
          filterSummary={filterSummary}
        />
      </div>
      {/* 14-12 (D2) — la copie est le réflexe : bouton PRIMAIRE, visible sans déplier. */}
      <button
        type="button"
        onClick={copySnippet}
        className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-(--color-primary) hover:bg-(--color-primary-800) transition-colors text-(--color-on-primary) text-xs font-medium w-fit"
      >
        <Copy className="w-3.5 h-3.5" />
        {snippetCopied ? 'Code copié !' : 'Copier le code HTML'}
      </button>
      {/* 14-12 (D2) — voir le HTML reste un geste d'audit optionnel, en secondaire. */}
      <Disclosure label="Voir le code" hint="Transmettez ce bloc à la personne qui administre le site.">
        <pre className="w-full rounded-lg border border-gray-200 bg-gray-50/80 px-3 py-2 text-xs text-gray-700 font-mono whitespace-pre-wrap break-all overflow-x-auto">
          {snippet}
        </pre>
      </Disclosure>
    </div>
  )
}
