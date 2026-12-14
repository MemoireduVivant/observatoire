// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-15-reglages-affichage-admin` (AC10, T4) : le lien de prévisualisation vers
 * une PAGE du monde, et plus seulement la racine. Le chemin cible passe par les refus d'`avecPreview`
 * (ni `/admin`, ni absolu, ni fragment) ; refusé, le lien retombe sur la racine, comme avant.
 */
import { describe, it, expect } from 'vitest'
import { construireChargePreview } from '@/lib/previewCharge'
import { parsePreviewParam } from '@/lib/parsePreviewParam'

const ORIGINE = 'https://bas-biodivhdf.memoireduvivant.com'
const entrees = () =>
  new Map<string, unknown>([['layout_config', { version: 1, mondes: { territoire: { presentation: { titres: 'page' } } } }]])

describe('le chemin cible', () => {
  it('sans chemin : la racine, octet pour octet comme avant la story', async () => {
    const charge = await construireChargePreview(entrees(), ORIGINE)
    expect(charge.url).toBe(`${ORIGINE}/?preview=${encodeURIComponent(charge.param!)}`)
  })

  it('une page du monde : le lien la vise, et la charge décodée porte la présentation modifiée', async () => {
    const charge = await construireChargePreview(entrees(), ORIGINE, { chemin: '/territoire/com/80021' })
    expect(charge.url).toBe(`${ORIGINE}/territoire/com/80021?preview=${encodeURIComponent(charge.param!)}`)
    const preview = new URL(charge.url!).searchParams.get('preview')
    expect(parsePreviewParam(preview)?.layout_config).toEqual({ version: 1, mondes: { territoire: { presentation: { titres: 'page' } } } })
  })

  it.each(['/admin/territoires/graphiques', '//evil.tld/x', 'https://evil.tld/', '#ancre', '/espece/5?preview=x'])(
    'un chemin refusé (%s) retombe sur la racine, jamais un doublon de `preview`',
    async (chemin) => {
      const charge = await construireChargePreview(entrees(), ORIGINE, { chemin })
      expect(charge.url).toBe(`${ORIGINE}/?preview=${encodeURIComponent(charge.param!)}`)
      expect(new URL(charge.url!).searchParams.getAll('preview')).toHaveLength(1)
    },
  )

  it('un chemin relatif sans barre initiale retombe sur la racine', async () => {
    const charge = await construireChargePreview(entrees(), ORIGINE, { chemin: 'territoires' })
    expect(charge.url).toBe(`${ORIGINE}/?preview=${encodeURIComponent(charge.param!)}`)
  })
})
