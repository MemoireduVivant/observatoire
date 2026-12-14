// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { DEFAULT_RAMP } from '../useChartRamp'
import { DEFAULT_ADMIN_CONFIG } from '@/lib/adminConfig'
import { generateCategoricalColors, hexToHsl } from '@/utils/colors'

/**
 * Story backlog-especes-repr-polish (Commit 1) — garde-fous de la rampe graphique par défaut.
 *
 * Deux invariants + un garde anti « re-boue » (le défaut « monochrome olive » qu'on corrige) :
 *
 *  1. PARITÉ SSR↔admin : `DEFAULT_RAMP` (fallback du hook, servi pendant le SSR avant hydratation)
 *     DOIT être byte-identique à `DEFAULT_ADMIN_CONFIG.theme.chart_ramp` (source des variables CSS
 *     `--color-chart-N` injectées par `layout.tsx:132`). Une divergence ferait clignoter les
 *     couleurs entre le rendu serveur et le rendu client sur une instance SANS override tenant.
 *
 *  2. HEX valides : 7 stops, chacun `#rrggbb` 6 digits (contrat `adminSchemas.hexColor`).
 *
 *  3. ANTI-BOUE — garde le remède du défaut 1. ⚠️ On NE teste PAS « distance min entre stops
 *     ADJACENTS » (ce que suggérait naïvement la story) : cette rampe est consommée en DÉGRADÉ
 *     CONTINU par `generateCategoricalColors` (échantillonnage golden-ratio + interpolation, cf.
 *     `colors.ts`), pas en palette catégorielle. Des stops adjacents DOIVENT donc être PROCHES pour
 *     que l'interpolation reste saturée (sinon les mid-points golden-ratio tombent dans la boue).
 *     Le vrai garde-fou dans ce modèle de consommation est :
 *       (a) aucun stop désaturé (chaque stop S ≥ 0.30 HSL) ;
 *       (b) large couverture de teinte (≥ 180° — pas un cluster vert/olive) ;
 *       (c) aucun échantillon RÉELLEMENT RENDU désaturé (S ≥ 0.25 sur les 12 premières classes).
 *     L'ANCIENNE rampe boueuse échouait aux trois (min stop S 0.25, couverture 113°, sample 0.19) ;
 *     la nouvelle passe (0.33 / 268° / 0.28). Un futur retour à des tons ternes rougit ce test.
 */

/**
 * ⚠️ La copie privée `toHsl` qui vivait ici a été SUPPRIMÉE (story 26-1) au profit de
 * `hexToHsl` de `@/utils/colors` — même convention (h en degrés, s/l en [0,1]), mêmes
 * nombres, et surtout la MÊME implémentation que celle dont `colorForNode` dérive
 * maintenant ses teintes. Deux copies auraient divergé en silence : ce garde ANTI-BOUE
 * mesurerait alors une saturation que le rendu n'utilise pas. Les seuils (0.30 / 180° /
 * 0.25) sont inchangés — c'est ce qui prouve que la substitution est neutre.
 */

/** Couverture de teinte = 360° − plus grand trou circulaire entre teintes triées. */
function hueCoverage(ramp: string[]): number {
  const hues = ramp.map((c) => hexToHsl(c).h).sort((a, b) => a - b)
  let largestGap = 0
  for (let i = 0; i < hues.length; i++) {
    const a = hues[i]
    const b = i + 1 < hues.length ? hues[i + 1] : hues[0] + 360
    largestGap = Math.max(largestGap, b - a)
  }
  return 360 - largestGap
}

describe('DEFAULT_RAMP — rampe graphique par défaut', () => {
  it('est byte-identique à DEFAULT_ADMIN_CONFIG.theme.chart_ramp (parité SSR↔admin)', () => {
    expect(DEFAULT_RAMP).toEqual(DEFAULT_ADMIN_CONFIG.theme.chart_ramp)
  })

  it('compte 7 stops, chacun un hex #rrggbb valide', () => {
    expect(DEFAULT_RAMP).toHaveLength(7)
    for (const stop of DEFAULT_RAMP) {
      expect(stop).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  it('ANTI-BOUE (a) — aucun stop désaturé (S ≥ 0.30)', () => {
    for (const stop of DEFAULT_RAMP) {
      expect(hexToHsl(stop).s).toBeGreaterThanOrEqual(0.3)
    }
  })

  it('ANTI-BOUE (b) — couvre une large plage de teintes (≥ 180°, pas un cluster olive)', () => {
    expect(hueCoverage(DEFAULT_RAMP)).toBeGreaterThanOrEqual(180)
  })

  it('ANTI-BOUE (c) — aucun échantillon rendu désaturé (S ≥ 0.25 sur 12 classes)', () => {
    const samples = generateCategoricalColors(12, DEFAULT_RAMP)
    for (const c of samples) {
      expect(hexToHsl(c).s).toBeGreaterThanOrEqual(0.25)
    }
  })
})
