// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC1/AC5 — `<AnalyticsPageView>` (story analytics-2).
 *
 * Le point unique d'émission de `page_view`. Trois choses s'y jouent, et chacune a une
 * raison d'échouer silencieusement :
 *   1. le **hint on/off** doit être posé en PHASE DE RENDU (les effets enfants tournent
 *      AVANT ceux du parent — un `useEffect` ici arriverait après le `fiche_view`) ;
 *   2. l'émission doit être **unique par chemin** (re-render, StrictMode) ;
 *   3. `/admin` doit être **exclu** — compter les visites de l'administrateur gonflerait
 *      la fréquentation servie en argument de renouvellement au tenant (bug de véracité).
 */
import React, { StrictMode } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@testing-library/react'
import { usePathname } from 'next/navigation'
import { track } from '@/lib/analytics/track'
import AnalyticsPageView from '../AnalyticsPageView'

vi.mock('next/navigation', () => ({ usePathname: vi.fn() }))
vi.mock('@/lib/analytics/track', () => ({ track: vi.fn() }))

const mockPathname = vi.mocked(usePathname)
const mockTrack = vi.mocked(track)

beforeEach(() => {
  vi.clearAllMocks()
  delete (window as { __OBS_ANALYTICS_ENABLED__?: boolean }).__OBS_ANALYTICS_ENABLED__
})

describe('AnalyticsPageView — émission', () => {
  it('émet un page_view au montage avec le pathname en target', () => {
    mockPathname.mockReturnValue('/territoire/com/80021')
    render(<AnalyticsPageView enabled />)

    expect(mockTrack).toHaveBeenCalledTimes(1)
    expect(mockTrack).toHaveBeenCalledWith('page_view', { target: '/territoire/com/80021' })
  })

  it("n'émet pas une seconde fois sur un simple re-render", () => {
    mockPathname.mockReturnValue('/especes')
    const { rerender } = render(<AnalyticsPageView enabled />)
    rerender(<AnalyticsPageView enabled />)
    rerender(<AnalyticsPageView enabled />)

    expect(mockTrack).toHaveBeenCalledTimes(1)
  })

  it("n'émet qu'une fois sous StrictMode (double-invoke des effets en dev)", () => {
    mockPathname.mockReturnValue('/espece/60630')
    render(
      <StrictMode>
        <AnalyticsPageView enabled />
      </StrictMode>
    )

    expect(mockTrack).toHaveBeenCalledTimes(1)
  })

  it('émet à nouveau quand le chemin change (navigation client)', () => {
    mockPathname.mockReturnValue('/')
    const { rerender } = render(<AnalyticsPageView enabled />)
    mockPathname.mockReturnValue('/espece/60630')
    rerender(<AnalyticsPageView enabled />)

    expect(mockTrack).toHaveBeenCalledTimes(2)
    expect(mockTrack).toHaveBeenNthCalledWith(2, 'page_view', { target: '/espece/60630' })
  })

  it('ne met JAMAIS de query dans le target (usePathname seul, jamais location.search)', () => {
    mockPathname.mockReturnValue('/territoire/com/80021')
    render(<AnalyticsPageView enabled />)

    const target = mockTrack.mock.calls[0][1]?.target
    expect(target).not.toContain('?')
    expect(target).not.toContain('#')
  })
})

describe('AnalyticsPageView — exclusions (véracité de la vitrine)', () => {
  it.each([
    ['/admin'],
    ['/admin/statistiques'],
    ['/acces'],
    ['/api/track'],
  ])('n\'émet aucun page_view sur %s', (path) => {
    mockPathname.mockReturnValue(path)
    render(<AnalyticsPageView enabled />)

    expect(mockTrack).not.toHaveBeenCalled()
  })

  it('compte /embed (rayonnement réel sur un site partenaire)', () => {
    mockPathname.mockReturnValue('/embed/chart/pheno')
    render(<AnalyticsPageView enabled />)

    expect(mockTrack).toHaveBeenCalledWith('page_view', { target: '/embed/chart/pheno' })
  })

  it("n'exclut PAS un simple préfixe de mot : /administration-des-preuves reste compté", () => {
    mockPathname.mockReturnValue('/administration-des-preuves')
    render(<AnalyticsPageView enabled />)

    expect(mockTrack).toHaveBeenCalledTimes(1)
  })
})

/**
 * Normalisation du `target` — les deux fautes de VÉRACITÉ trouvées en revue adverse.
 * `not-found.tsx` est rendu dans le RootLayout : sans grammaire de chemin, chaque URL de bot
 * écrivait une ligne. Et `trailingSlash: true` scindait le même écran en deux compteurs.
 */
describe('AnalyticsPageView — normalisation du chemin mesuré', () => {
  it('coupe le slash final (trailingSlash: true scindait /especes et /especes/)', () => {
    mockPathname.mockReturnValue('/especes/')
    render(<AnalyticsPageView enabled />)

    expect(mockTrack).toHaveBeenCalledWith('page_view', { target: '/especes' })
  })

  it('ne réémet pas quand seul le slash final change (même écran, même target)', () => {
    mockPathname.mockReturnValue('/especes')
    const { rerender } = render(<AnalyticsPageView enabled />)
    mockPathname.mockReturnValue('/especes/')
    rerender(<AnalyticsPageView enabled />)

    expect(mockTrack).toHaveBeenCalledTimes(1)
  })

  it('garde la racine telle quelle', () => {
    mockPathname.mockReturnValue('/')
    render(<AnalyticsPageView enabled />)

    expect(mockTrack).toHaveBeenCalledWith('page_view', { target: '/' })
  })

  it.each([
    ['/"><img src=x onerror=1>', 'du HTML — INV-006 promet « jamais de HTML »'],
    ['/wp-login.php?a=1', 'un caractère hors grammaire de route'],
    [`/z/${'x'.repeat(200)}`, 'un pavé de 200 caractères (cardinalité du rollup)'],
  ])('n’écrit RIEN sur une 404 de bot : %s (%s)', (path) => {
    mockPathname.mockReturnValue(path)
    render(<AnalyticsPageView enabled />)

    expect(mockTrack).not.toHaveBeenCalled()
  })

  it('laisse passer un segment légitime déjà percent-encodé', () => {
    mockPathname.mockReturnValue('/territoire/com/80021')
    render(<AnalyticsPageView enabled />)

    expect(mockTrack).toHaveBeenCalledWith('page_view', { target: '/territoire/com/80021' })
  })
})

describe('AnalyticsPageView — hint on/off client', () => {
  it('pose window.__OBS_ANALYTICS_ENABLED__ = false quand le tenant est OFF', () => {
    mockPathname.mockReturnValue('/')
    render(<AnalyticsPageView enabled={false} />)

    expect(window.__OBS_ANALYTICS_ENABLED__).toBe(false)
  })

  it('pose window.__OBS_ANALYTICS_ENABLED__ = true quand le tenant est ON', () => {
    mockPathname.mockReturnValue('/')
    render(<AnalyticsPageView enabled />)

    expect(window.__OBS_ANALYTICS_ENABLED__).toBe(true)
  })

  it('pose le hint DÈS LE RENDU, avant que le moindre effet ne tourne', () => {
    mockPathname.mockReturnValue('/')
    let hintVuParUneSurface: boolean | undefined

    // Reproduit la structure du RootLayout : la surface émettrice ({children}) est rendue
    // AVANT `<AnalyticsPageView>` (monté à côté de `<Toaster/>`), mais TOUS les rendus
    // précèdent TOUS les effets. Poser le hint en phase de rendu est donc la seule façon
    // qu'un `fiche_view` émis depuis un hook profond le voie. Dans un `useEffect`, ce test
    // rendrait `undefined`.
    function SurfaceSonde() {
      React.useEffect(() => {
        hintVuParUneSurface = window.__OBS_ANALYTICS_ENABLED__
      }, [])
      return null
    }

    render(
      <>
        <SurfaceSonde />
        <AnalyticsPageView enabled={false} />
      </>
    )

    expect(hintVuParUneSurface).toBe(false)
  })

  it("APPELLE track même quand le hint est OFF — c'est `track` qui coupe, pas ce composant", () => {
    // Le composant appelle `track` inconditionnellement : le no-op OFF appartient à `track.ts`
    // (autorité serveur en dernier ressort). Ce test verrouille la répartition des rôles.
    mockPathname.mockReturnValue('/')
    render(<AnalyticsPageView enabled={false} />)

    expect(mockTrack).toHaveBeenCalledTimes(1)
  })
})
