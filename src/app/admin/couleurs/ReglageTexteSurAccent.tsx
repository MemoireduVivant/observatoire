// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import type { KeyboardEvent } from 'react'
import { BadgeLisibilite } from '@/components/admin/BadgeLisibilite'
import {
  TEXTE_SUR_ACCENT,
  formaterRatio,
  mesurerLisibilite,
  texteSurAccent,
  type ChoixTexteSurAccent,
} from '@/lib/themeResolve'

const OPTIONS: readonly { choix: ChoixTexteSurAccent; libelle: string }[] = [
  { choix: 'auto', libelle: 'Automatique' },
  { choix: 'white', libelle: 'Blanc' },
  { choix: 'dark', libelle: 'Foncé' },
]

const CHOIX = OPTIONS.map((o) => o.choix)

/** Sous le seuil, et seulement quand le blanc est le texte effectif (AC8). */
const CONSEIL_BLANC = 'Pour garder un texte blanc lisible, foncez un peu la couleur d’accentuation.'

const nomTexte = (texte: string) => (texte === TEXTE_SUR_ACCENT.white ? 'blanc' : 'foncé')

/**
 * Texte posé sur la couleur d'accentuation (story `backlog-admin-29-texte-sur-accent`) : trois
 * choix en radiogroup (motif WAI-ARIA du dépôt : roving tabindex, flèches qui déplacent le focus
 * ET la sélection, en boucle), chacun avec un échantillon rendu sur l'accent du brouillon.
 *
 * Toutes les couleurs viennent de `texteSurAccent`, tous les ratios de `mesurerLisibilite` : aucune
 * seconde décision, aucune seconde formule. Le badge avertit, il ne bloque jamais (D4).
 */
export function ReglageTexteSurAccent({
  accent,
  choix,
  onChoisir,
  idTitre,
  idBadge,
}: {
  /** L'accent RÉSOLU du brouillon : celui que le site peint. */
  accent: string
  /** Le choix RÉSOLU du brouillon (`'auto'` pour un champ absent). */
  choix: ChoixTexteSurAccent
  onChoisir: (choix: ChoixTexteSurAccent) => void
  /** L'id du titre du réglage, qui étiquette le groupe. */
  idTitre: string
  idBadge: string
}) {
  const effectif = texteSurAccent(accent, choix)

  const fleche = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(e.key)) return
    e.preventDefault()
    const delta = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1
    const j = (CHOIX.indexOf(choix) + delta + CHOIX.length) % CHOIX.length
    e.currentTarget.closest('[role="radiogroup"]')?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[j]?.focus()
    onChoisir(CHOIX[j])
  }

  return (
    <>
      <div role="radiogroup" aria-labelledby={idTitre} aria-describedby={idBadge} className="flex flex-wrap gap-2">
        {OPTIONS.map(({ choix: c, libelle }) => {
          const coche = c === choix
          const texte = texteSurAccent(accent, c)
          const idNom = `${idBadge}-${c}-nom`
          const idRatio = `${idBadge}-${c}-ratio`
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={coche}
              tabIndex={coche ? 0 : -1}
              aria-labelledby={idNom}
              aria-describedby={idRatio}
              onClick={() => onChoisir(c)}
              onKeyDown={fleche}
              className={`rounded-lg border-2 border-(--admin-text-muted)/25 px-3 py-2 text-left flex items-center gap-3 transition-colors${coche ? ' voile-accent' : ''}`}
              style={coche ? { borderColor: 'var(--color-accent-ink)' } : undefined}
            >
              <span
                aria-hidden="true"
                className="w-3.5 h-3.5 shrink-0 rounded-full border-2 flex items-center justify-center"
                style={{ borderColor: 'var(--color-accent-ink)' }}
              >
                {coche && <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--color-accent-ink)' }} />}
              </span>
              <span id={idNom} className="text-sm font-semibold text-(--admin-text)">
                {c === 'auto' ? `${libelle} (ici : ${nomTexte(texte)})` : libelle}
              </span>
              {/* Le vrai gabarit du bouton « Infos » des graphiques (`ChartExportButton`). */}
              <span
                aria-hidden="true"
                data-testid="echantillon-texte-accent"
                className="rounded-md px-2 py-1 text-xs"
                style={{ backgroundColor: accent, color: texte }}
              >
                Infos
              </span>
              <span id={idRatio} data-testid="ratio-texte-accent" className="text-xs text-(--admin-text-muted)">
                {formaterRatio(mesurerLisibilite(texte, accent).ratio)}
              </span>
            </button>
          )
        })}
      </div>
      <BadgeLisibilite
        id={idBadge}
        couleur={effectif}
        role="texte"
        fond={accent}
        libelleEchec="Peu lisible sur la couleur d’accentuation"
        conseil={effectif === TEXTE_SUR_ACCENT.white ? CONSEIL_BLANC : undefined}
      />
    </>
  )
}
