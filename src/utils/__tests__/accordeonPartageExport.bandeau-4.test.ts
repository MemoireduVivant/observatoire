// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-4-accordeon-sections` : le fragment dans les liens de partage (AC13) et
 * l'export qui monte toutes les sections avant la capture (AC15).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StatsKeys } from '@/lib/statsRegistry'

const captures: boolean[] = []
vi.mock('html-to-image', () => ({
  toPng: vi.fn(async () => {
    // L'état de l'accordéon AU MOMENT de la capture.
    const { useAccordeonStore } = await import('@/store/accordeonStore')
    captures.push(useAccordeonStore.getState().toutMonter)
    return 'data:image/png;base64,x'
  }),
}))

import { useAccordeonStore } from '@/store/accordeonStore'
import { generateTerritoireShareLink } from '../urlUtils'
import { generateFicheShareLink } from '@/components/fiche-taxon/FicheActionsBar'
import { exportChartsAsPNG } from '../exportUtils'

const FILTRES = {} as Parameters<typeof generateTerritoireShareLink>[2]

beforeEach(() => {
  useAccordeonStore.setState({ actif: false, ouverte: null, montees: new Set(), uneALaFois: true, toutMonter: false, exports: 0 })
  captures.length = 0
  document.body.innerHTML = ''
})
afterEach(() => {
  vi.useRealTimers()
  window.history.replaceState(null, '', '/')
})

describe('partage (AC13)', () => {
  it('accordéon actif : le lien porte la section ouverte en fragment, après la requête', () => {
    useAccordeonStore.setState({ actif: true, ouverte: 'sec-temps001' })
    window.history.replaceState(null, '', '/territoire/com/80021')
    const lien = generateTerritoireShareLink('com', '80021', FILTRES, ['groupes'])
    expect(lien.endsWith('?stats=groupes#sec-temps001')).toBe(true)
    window.history.replaceState(null, '', '/espece/60585/')
    expect(generateFicheShareLink('/espece/60585')).toBe(`${window.location.origin}/espece/60585#sec-temps001`)
  })

  it('un lien vers une autre page n’emporte pas la section de celle-ci', () => {
    useAccordeonStore.setState({ actif: true, ouverte: 'sec-temps001' })
    window.history.replaceState(null, '', '/territoire/com/80021')
    expect(generateTerritoireShareLink('com', '80022', FILTRES, ['groupes'])).not.toContain('#')
    expect(generateFicheShareLink('/espece/60585')).not.toContain('#')
  })

  it('accordéon inactif (classique, « Toutes ») : aucun fragment', () => {
    useAccordeonStore.setState({ actif: false, ouverte: 'sec-temps001' })
    expect(generateTerritoireShareLink('com', '80021', FILTRES, ['groupes'])).not.toContain('#')
    expect(generateFicheShareLink('/espece/60585')).not.toContain('#')
  })

  it('ouvrir une autre section ne change rien d’autre que le fragment (replier n’est pas masquer)', () => {
    useAccordeonStore.setState({ actif: true, ouverte: 'sec-aaaaaa' })
    window.history.replaceState(null, '', '/territoire/com/80021')
    const a = generateTerritoireShareLink('com', '80021', FILTRES, ['groupes', 'annuel'])
    useAccordeonStore.getState().ouvrir('sec-bbbbbb')
    const b = generateTerritoireShareLink('com', '80021', FILTRES, ['groupes', 'annuel'])
    expect(a.split('#')[0]).toBe(b.split('#')[0])
  })
})

describe('export (AC15)', () => {
  const carte = (cle: string) => {
    const div = document.createElement('div')
    div.setAttribute('data-chart-key', cle)
    document.body.appendChild(div)
  }

  it('accordéon actif : tout est monté pendant la capture, relâché après', async () => {
    useAccordeonStore.setState({ actif: true, ouverte: 'sec-aaaaaa' })
    carte('groupes')
    carte('annuel')
    const images = await exportChartsAsPNG(['groupes', 'annuel'] as StatsKeys[])
    expect(Object.keys(images)).toEqual(['groupes', 'annuel'])
    expect(captures).toEqual([true, true])
    expect(useAccordeonStore.getState().toutMonter).toBe(false)
  })

  it('relâché même si une capture échoue', async () => {
    const { toPng } = await import('html-to-image')
    vi.mocked(toPng).mockRejectedValueOnce(new Error('boum'))
    useAccordeonStore.setState({ actif: true, ouverte: 'sec-aaaaaa' })
    carte('groupes')
    await exportChartsAsPNG(['groupes'] as StatsKeys[])
    expect(useAccordeonStore.getState().toutMonter).toBe(false)
  })

  it('accordéon inactif : rien n’est monté de plus', async () => {
    carte('groupes')
    await exportChartsAsPNG(['groupes'] as StatsKeys[])
    expect(captures).toEqual([false])
  })
})
