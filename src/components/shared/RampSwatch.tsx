// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Swatch d'une rampe de couleurs — rendu PUR (aucun état, aucun handler, aucun store).
 * Story backlog-couches-panneau-cosmetique (T1 / ADR-02).
 *
 * ⚠️ `discrete` est le défaut pour une raison de JUSTESSE, pas de goût. La carte peint
 * des CLASSES (`quantileBreaks` + `resampleRamp`), jamais un continuum. Le swatch
 * historique de la sidebar peignait `linear-gradient(color_start, color_end)` — DEUX
 * stops, interpolés en RGB par le navigateur, sans jamais passer par `ramp[1..n-2]`.
 * Sur les défauts mono-teinte (Greens/Blues ColorBrewer) l'écart ne se voyait pas ; sur
 * une rampe multi-teintes — l'admin en choisit 28 depuis `/admin/carte` — la légende
 * affichait des couleurs peintes sur AUCUNE commune (Viridis : `#440154 → #fde725`
 * traverse un brun sale). Rendre `n` blocs ne CORRIGE pas ce calcul : il le supprime,
 * donc l'écart devient inexprimable.
 *
 * ⚠️ `continuous` reste offert (aperçu de dégradé, usage admin) mais liste **tous** les
 * stops. C'est ce mode qui porte l'assertion de test qui aurait attrapé le bug d'origine
 * — pas le mode discret, qui serait resté vert sur le code fautif.
 *
 * ⚠️ Le repli `< 2 stops` est commun aux DEUX modes : `linear-gradient(to right, #abc)`
 * est invalide, le navigateur le jette et le swatch devient transparent — un dégradé à
 * un stop est donc un swatch mort, jamais un dégradé.
 */

/** Gris neutre servi quand la rampe est vide — jamais `undefined` dans un `background`. */
const NEUTRAL = '#cccccc'

interface RampSwatchProps {
  /** Stops de la rampe, dans l'ordre de lecture (clair → foncé, en général). */
  stops: readonly string[]
  /** `discrete` (défaut) = un bloc par stop ; `continuous` = dégradé sur TOUS les stops. */
  mode?: 'discrete' | 'continuous'
  /** Classes additionnelles — fusionnées avec la base, jamais substituées. */
  className?: string
}

export default function RampSwatch({ stops, mode = 'discrete', className = '' }: RampSwatchProps) {
  // `overflow-hidden` + `rounded-full` sur le conteneur : les coins ne s'arrondissent
  // qu'aux EXTRÉMITÉS de la rampe, jamais bloc par bloc.
  const base = `flex h-3 rounded-full overflow-hidden ${className}`.trim()

  // Une rampe de moins de 2 stops n'est plus une rampe : un bloc plein, dans les deux modes.
  const blocs = stops.length >= 2 ? stops : [stops[0] ?? NEUTRAL]

  if (mode === 'continuous' && stops.length >= 2) {
    return (
      <div data-testid="ramp-swatch" aria-hidden="true" className={base}>
        <div
          data-swatch-gradient
          className="flex-1"
          style={{ background: `linear-gradient(to right, ${stops.join(', ')})` }}
        />
      </div>
    )
  }

  return (
    <div data-testid="ramp-swatch" aria-hidden="true" className={base}>
      {blocs.map((color, i) => (
        <div key={`${color}-${i}`} data-swatch-stop className="flex-1" style={{ background: color }} />
      ))}
    </div>
  )
}
