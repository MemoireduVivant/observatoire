// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-05-bas-choropleth-style-cle`, AC3 : la charge MAXIMALE d'un lien qui porte
 * `choropleth_style` tient sous `BUDGET_PARAM_URL`.
 *
 * ⚠️ « Maximale » au sens du schéma, pas d'un réglage plausible : les deux analyses en rampes
 * PERSONNALISÉES à la longueur maximale acceptée (9 couleurs), des couleurs tirées au hasard
 * (incompressibles, jamais une rampe du catalogue que `deflate` dédupliquerait), des contours
 * posés, et à côté les clés que la story nomme : `app_mode`, `default_world`, `features`, `theme`
 * et `layers_config` (curation de TOUTES les rampes, la forme la plus lourde de la clé).
 *
 * ✅ La story `backlog-admin-04b` (AC13) a ajouté `perimetre_regnes` à cette charge, en ÉTENDANT ce
 * test : sept règnes TaxRef cochés, soit tous sauf un sur une base qui les porterait tous (un
 * périmètre « tout coché » s'écrit `[]` et ne pèse rien). Mesuré le 2026-10-04 : 1 154 caractères
 * sur 6 000 pour les sept clés ; le périmètre seul en coûte 90 (486 → 576 sur `features` + `theme`).
 *
 * Le patron est celui de `previewChargeBudget.bas12.test.ts` : la mesure vient de la CHAÎNE DE
 * PRODUCTION (`construireChargePreview`, compression comprise), jamais d'un `JSON.stringify`.
 *
 * ✅ La story `backlog-admin-26` (AC11) y ajoute le champ racine `outline_width_factor`, au cran le
 * plus long à sérialiser (0,5 et 1,5 font trois caractères ; 1 est omis par la compaction).
 */
import { describe, it, expect } from 'vitest'
import { BUDGET_PARAM_URL, construireChargePreview } from '@/lib/previewCharge'
import { parsePreviewParam } from '@/lib/parsePreviewParam'
import { entreesAuxDefauts } from '@/test/entreesPrevisualisables'
import { RAMP_LIBRARY } from '@/lib/choropleth/rampLibrary'
import { LAYER_BLOCK_IDS } from '@/lib/layersConfig'
import { ADMIN_SCHEMAS } from '@/lib/adminSchemas'

const ORIGINE = 'https://bas-biodivhdf.memoireduvivant.com'

/** `n` couleurs hex pseudo-aléatoires, graine DISTINCTE par appel (cf. `donneesIncompressibles`). */
function couleursAuHasard(n: number, graineInitiale: number): string[] {
  let graine = graineInitiale >>> 0
  return Array.from({ length: n }, () => {
    graine = (graine * 1664525 + 1013904223) >>> 0
    return `#${(graine >>> 8).toString(16).padStart(6, '0').slice(-6)}`
  })
}

const STYLE_MAXIMAL = {
  obs: {
    ramp: couleursAuHasard(9, 0x1a2b3c),
    fill_opacity: 0.73,
    outline_color_light: '#3a5f0b',
    outline_color_dark: '#f0e6d2',
  },
  species: {
    ramp: couleursAuHasard(9, 0x9e8d7c),
    fill_opacity: 0.61,
    outline_color_light: '#123abc',
    outline_color_dark: '#fedcba',
  },
  outline_width_factor: 1.5,
}

/** Sept règnes de TaxRef : la plus longue liste qu'un admin cocherait sans vouloir dire « tout ». */
const PERIMETRE_MAXIMAL = {
  regnes: ['Animalia', 'Plantae', 'Fungi', 'Chromista', 'Protozoa', 'Bacteria', 'Archaea'],
}

const LAYERS_MAXIMAL = {
  enabled: true,
  blocks: [...LAYER_BLOCK_IDS],
  defaults: { buildings3d: true, terrain3d: true },
  ramps: { allowed: RAMP_LIBRARY.map((r) => r.id) },
}

function chargeMaximale(): Map<string, unknown> {
  const defauts = entreesAuxDefauts()
  return new Map<string, unknown>([
    ['app_mode', { mode: 'espece' }],
    ['default_world', { world: 'espece' }],
    ['features', defauts.get('features')],
    ['theme', defauts.get('theme')],
    ['layers_config', LAYERS_MAXIMAL],
    ['choropleth_style', STYLE_MAXIMAL],
    ['perimetre_regnes', PERIMETRE_MAXIMAL],
  ])
}

describe('AC3 : la charge maximale de `choropleth_style` tient dans un lien', () => {
  it('le fixture est bien MAXIMAL au sens du schéma (sinon le test mesurerait autre chose)', () => {
    expect(ADMIN_SCHEMAS.choropleth_style.safeParse(STYLE_MAXIMAL).success).toBe(true)
    // backlog-admin-26 : le champ racine est bien porté, au cran le plus long à sérialiser.
    expect(STYLE_MAXIMAL.outline_width_factor).toBe(1.5)
    // Une couleur de plus serait refusée : on est bien à la borne.
    const audela = { ...STYLE_MAXIMAL, obs: { ...STYLE_MAXIMAL.obs, ramp: couleursAuHasard(10, 1) } }
    expect(ADMIN_SCHEMAS.choropleth_style.safeParse(audela).success).toBe(false)
    expect(ADMIN_SCHEMAS.layers_config.safeParse(LAYERS_MAXIMAL).success).toBe(true)
    expect(ADMIN_SCHEMAS.perimetre_regnes.safeParse(PERIMETRE_MAXIMAL).success).toBe(true)
  })

  it('les sept clés sont retenues, AUCUNE n’est retirée, et le lien tient sous le budget', async () => {
    const charge = await construireChargePreview(chargeMaximale(), ORIGINE)
    expect(charge.retirees).toEqual([])
    expect(charge.retenues.sort()).toEqual(
      ['app_mode', 'choropleth_style', 'default_world', 'features', 'layers_config', 'perimetre_regnes', 'theme'].sort(),
    )
    expect(charge.tropLourde).toBeNull()
    expect(
      charge.longueur,
      `Charge maximale de \`choropleth_style\` : ${charge.longueur} / ${BUDGET_PARAM_URL} caractères.`,
    ).toBeLessThan(BUDGET_PARAM_URL)
  })

  it('le style voyage INTACT (aucune amputation silencieuse)', async () => {
    const charge = await construireChargePreview(chargeMaximale(), ORIGINE)
    const decode = parsePreviewParam(charge.param) as Record<string, unknown>
    expect(decode.choropleth_style).toEqual(STYLE_MAXIMAL)
    // backlog-admin-04b : le périmètre aussi, règne pour règne.
    expect(decode.perimetre_regnes).toEqual(PERIMETRE_MAXIMAL)
  })

  it('la forme COMPACTE (identifiants de rampe) pèse moins que la forme personnalisée', async () => {
    const compacte = chargeMaximale()
    compacte.set('choropleth_style', {
      obs: { ramp_id: 'viridis', fill_opacity: 0.73, outline_color_light: '#3a5f0b', outline_color_dark: '#f0e6d2' },
      species: { ramp_id: 'magma', fill_opacity: 0.61, outline_color_light: '#123abc', outline_color_dark: '#fedcba' },
      outline_width_factor: 1.5,
    })
    const [maxi, mini] = await Promise.all([
      construireChargePreview(chargeMaximale(), ORIGINE),
      construireChargePreview(compacte, ORIGINE),
    ])
    expect(mini.longueur).toBeLessThan(maxi.longueur)
  })
})
