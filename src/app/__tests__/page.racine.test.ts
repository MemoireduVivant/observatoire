// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — racine `/` (story backlog-monde-par-defaut-url-racine, volet AC4).
 *
 * ⚠️ `getAppMode` / `getDefaultWorld` sont mockés, mais `landingFor` est le VRAI :
 * ce qu'on teste ici, c'est le CÂBLAGE (quelles lectures, dans quel ordre, vers quelle
 * cible), pas la règle de résolution — elle a son propre volet (AC1, appMode.test.ts).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('@/lib/appMode', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getAppMode: vi.fn(),
  getDefaultWorld: vi.fn(),
}))
// Story backlog-admin-04a — la racine lit l'aperçu par la porte (un header) ; sans preview ici,
// le volet prévisualisé a son propre fichier (`page.racine.apercu.bas04a.test.ts`).
vi.mock('@/lib/adminConfigEffective', () => ({
  getMondesPrevisualises: vi.fn(async () => ({ appMode: null, defaultWorld: null })),
}))

import { redirect } from 'next/navigation'
import { getAppMode, getDefaultWorld } from '@/lib/appMode'
import RootPage, { dynamic } from '../page'

const mockRedirect = vi.mocked(redirect)
const mockGetAppMode = vi.mocked(getAppMode)
const mockGetDefaultWorld = vi.mocked(getDefaultWorld)

beforeEach(() => {
  mockRedirect.mockReset()
  mockGetAppMode.mockReset()
  mockGetDefaultWorld.mockReset()
})

async function render(params: Record<string, string | string[] | undefined> = {}) {
  await RootPage({ searchParams: Promise.resolve(params) })
}

describe('AC4.2 — cible de redirection dérivée de landingFor', () => {
  it('dual + préférence espece → /especes/', async () => {
    mockGetAppMode.mockResolvedValue('dual')
    mockGetDefaultWorld.mockResolvedValue('espece')
    await render()
    expect(mockRedirect).toHaveBeenCalledWith('/especes/')
  })

  it('dual + préférence territoire → /territoires/', async () => {
    mockGetAppMode.mockResolvedValue('dual')
    mockGetDefaultWorld.mockResolvedValue('territoire')
    await render()
    expect(mockRedirect).toHaveBeenCalledWith('/territoires/')
  })

  it('PÉRIMÈTRE > PRÉFÉRENCE : mono-monde territoire + préférence espece → /territoires/', async () => {
    mockGetAppMode.mockResolvedValue('territoire')
    mockGetDefaultWorld.mockResolvedValue('espece')
    await render()
    expect(mockRedirect).toHaveBeenCalledWith('/territoires/')
  })

  // AC négatif D8 — un implémenteur qui lit « redirection de racine » a le réflexe 301/308.
  // `redirect()` émet 307 sur GET ; passer un `RedirectType.permanent` en 2e argument le
  // rendrait PERMANENT, donc caché en cache navigateur pour un comportement piloté par
  // l'admin. L'arité de l'appel est ce qui le prouve.
  it('AC négatif D8 — redirect() appelé avec UN SEUL argument (307, jamais 308)', async () => {
    mockGetAppMode.mockResolvedValue('dual')
    mockGetDefaultWorld.mockResolvedValue('territoire')
    await render()
    expect(mockRedirect.mock.calls[0]).toHaveLength(1)
  })
})

describe('AC4.1 — les deux lectures dans le MÊME Promise.all', () => {
  it('getDefaultWorld() est appelée AVANT que getAppMode() ne résolve', async () => {
    // Si les lectures étaient séquentielles (`await getAppMode()` puis
    // `await getDefaultWorld()`), la seconde ne serait pas encore appelée ici — et le
    // chemin le plus chaud du site paierait un aller-retour DB de plus.
    let resolveMode: (v: 'dual') => void = () => {}
    mockGetAppMode.mockImplementation(
      () => new Promise((r) => { resolveMode = r as (v: 'dual') => void }),
    )
    mockGetDefaultWorld.mockResolvedValue('territoire')

    const pending = render()
    await Promise.resolve() // laisse tourner les microtasks du Promise.all

    expect(mockGetDefaultWorld).toHaveBeenCalledTimes(1)
    resolveMode('dual')
    await pending
  })
})

describe('backlog-admin-04a — les valeurs prévisualisées passent EN ARGUMENT', () => {
  it('getAppMode / getDefaultWorld reçoivent ce que rend la porte', async () => {
    const { getMondesPrevisualises } = await import('@/lib/adminConfigEffective')
    vi.mocked(getMondesPrevisualises).mockResolvedValueOnce({ appMode: 'espece', defaultWorld: 'espece' })
    mockGetAppMode.mockResolvedValue('espece')
    mockGetDefaultWorld.mockResolvedValue('espece')
    await render()
    expect(mockGetAppMode).toHaveBeenCalledWith('espece')
    expect(mockGetDefaultWorld).toHaveBeenCalledWith('espece')
  })
})

describe('AC4.3 — AC négatif : force-dynamic conservé', () => {
  it('la page racine reste rendue à chaque requête', () => {
    // Sans lui, la cible serait figée au build : le réglage admin n'aurait aucun effet.
    expect(dynamic).toBe('force-dynamic')
  })
})

describe('AC4.4 — query string préservée (non-régression)', () => {
  it('/?preview=xyz → /territoires/?preview=xyz', async () => {
    mockGetAppMode.mockResolvedValue('dual')
    mockGetDefaultWorld.mockResolvedValue('territoire')
    await render({ preview: 'xyz' })
    expect(mockRedirect).toHaveBeenCalledWith('/territoires/?preview=xyz')
  })

  it('paramètre répété (tableau) préservé, vers la cible espèces', async () => {
    mockGetAppMode.mockResolvedValue('dual')
    mockGetDefaultWorld.mockResolvedValue('espece')
    await render({ tag: ['a', 'b'] })
    expect(mockRedirect).toHaveBeenCalledWith('/especes/?tag=a&tag=b')
  })
})
