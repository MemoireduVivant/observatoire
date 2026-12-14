// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-chargement-orbes` (AC1, AC2, AC5) : la bascule roue ou orbe, et la couleur par
 * surface, dans la seule façade `<Spinner>`.
 *
 * ⚠️ jsdom n'a pas de canvas (`getContext` rend `null`) : la librairie est remplacée par un témoin
 * qui expose ses props. On vérifie ce qu'on lui passe, jamais le dessin.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

const appelsOrbe = vi.hoisted(() => [] as Record<string, unknown>[])
vi.mock('thinking-orbs', () => ({
  ThinkingOrb: (props: Record<string, unknown>) => {
    appelsOrbe.push(props)
    return <canvas data-testid="orbe-canvas" role="img" aria-label="Working…" />
  },
}))

const { Spinner } = await import('../Spinner')
const { ChargementProvider } = await import('@/components/ChargementProvider')
const { resolveChargement } = await import('@/lib/chargement/reglage')
const { resolveTheme } = await import('@/lib/themeResolve')
const { SURFACES_CHARGEMENT, TEINTE_PAR_SURFACE } = await import('@/lib/chargement/teinteSurface')

const RAMPE = ['#000001', '#000002', '#000003', '#000004', '#000005', '#000006', '#000007']
const reglage = (theme: Record<string, unknown>) =>
  resolveChargement(resolveTheme({ primary_ramp: ['#111111'], spinner_color: '#123456', chart_ramp: RAMPE, ...theme }))

describe('AC1 : sans réglage, la roue d’avant la story', () => {
  it('hors provider : la roue, sans `style`, sans téléchargement de l’orbe', () => {
    appelsOrbe.length = 0
    const { container } = render(<Spinner taille={80} surface="fiche" testId="roue" />)
    const el = container.firstElementChild as HTMLElement
    expect(el.className).toBe('animate-spin rounded-full h-20 w-20 border-b-3 border-spinner')
    expect(el.hasAttribute('style')).toBe(false)
    expect(el.getAttribute('aria-hidden')).toBe('true')
    expect(appelsOrbe).toHaveLength(0)
  })

  it('provider au défaut (aucun des trois champs en base) : même DOM', () => {
    const { container } = render(
      <ChargementProvider valeur={resolveChargement(resolveTheme({ primary_ramp: ['#111111'] }))}>
        <Spinner taille={32} surface="sidebar" className="mx-auto mb-3" />
      </ChargementProvider>,
    )
    expect(container.innerHTML).toBe(
      '<div aria-hidden="true" class="animate-spin rounded-full h-8 w-8 border-b-2 border-spinner mx-auto mb-3"></div>',
    )
  })
})

describe('AC2 : en style orbe, l’orbe réglée, décorative, en thème clair, sans gravité', () => {
  it('la roue d’abord (serveur et premier rendu), puis l’orbe une fois son module chargé', async () => {
    appelsOrbe.length = 0
    const { container } = render(
      <ChargementProvider valeur={reglage({ spinner_style: 'orbe', spinner_orbe_etat: 'weaving' })}>
        <Spinner taille={80} surface="fiche" className="mx-auto mb-6" testId="chargement-fiche" />
      </ChargementProvider>,
    )
    // La roue d'attente est dans une boîte de la taille de l'orbe : la mise en page ne saute pas.
    const attente = container.firstElementChild as HTMLElement
    expect(attente.style.width).toBe('160px')
    expect(attente.style.height).toBe('160px')
    expect(attente.firstElementChild!.className).toContain('animate-spin')

    await screen.findByTestId('orbe-canvas')
    const conteneur = screen.getByTestId('chargement-fiche')
    expect(conteneur.getAttribute('aria-hidden')).toBe('true')
    expect(conteneur.className).toBe('mx-auto mb-6')
    // Écran des fiches : l'orbe au double de la roue (demande du 2026-10-20).
    expect(conteneur.style.width).toBe('160px')
    expect(conteneur.style.height).toBe('160px')

    const props = appelsOrbe.at(-1)!
    expect(props).toMatchObject({ state: 'weaving', size: 64, theme: 'light', color: '#123456' })
    expect(props.style).toEqual({ width: 160, height: 160, maxWidth: '100%', aspectRatio: '1 / 1' })
    expect(props).not.toHaveProperty('gravity')
  })

  it('écran des fiches : l’orbe à la taille réglée par l’admin', async () => {
    appelsOrbe.length = 0
    render(
      <ChargementProvider valeur={reglage({ spinner_style: 'orbe', spinner_orbe_taille_fiche: 212 })}>
        <Spinner taille={80} surface="fiche" testId="orbe-fiche" />
      </ChargementProvider>,
    )
    await screen.findByTestId('orbe-canvas')
    expect(screen.getByTestId('orbe-fiche').style.width).toBe('212px')
    expect(appelsOrbe.at(-1)).toMatchObject({ size: 64, style: { width: 212, height: 212 } })
  })

  it.each([
    [32, 32],
    [40, 64],
    [48, 64],
    [64, 64],
    [80, 64],
  ] as const)('taille %i : dessin %i de la librairie, affiché à la taille demandée', async (taille, dessin) => {
    appelsOrbe.length = 0
    render(
      <ChargementProvider valeur={reglage({ spinner_style: 'orbe' })}>
        <Spinner taille={taille} surface="arbre" testId="orbe" />
      </ChargementProvider>,
    )
    await screen.findByTestId('orbe-canvas')
    expect(appelsOrbe.at(-1)).toMatchObject({ size: dessin, style: { width: taille, height: taille } })
  })
})

describe('AC5 : la couleur par surface, roue comme orbe', () => {
  it.each(SURFACES_CHARGEMENT)('orbe, teinte rampe : %s', async (surface) => {
    appelsOrbe.length = 0
    render(
      <ChargementProvider valeur={reglage({ spinner_style: 'orbe', spinner_teinte: 'rampe' })}>
        <Spinner taille={64} surface={surface} />
      </ChargementProvider>,
    )
    await screen.findByTestId('orbe-canvas')
    const t = TEINTE_PAR_SURFACE[surface]
    expect(appelsOrbe.at(-1)!.color).toBe(t === 'spinner' ? '#123456' : RAMPE[t])
  })

  it.each(SURFACES_CHARGEMENT)('orbe, teinte unie : %s prend la couleur de chargement', async (surface) => {
    appelsOrbe.length = 0
    render(
      <ChargementProvider valeur={reglage({ spinner_style: 'orbe', spinner_teinte: 'unie' })}>
        <Spinner taille={64} surface={surface} />
      </ChargementProvider>,
    )
    await screen.findByTestId('orbe-canvas')
    expect(appelsOrbe.at(-1)!.color).toBe('#123456')
  })

  it.each(SURFACES_CHARGEMENT)('roue, teinte rampe : %s', (surface) => {
    const { container } = render(
      <ChargementProvider valeur={reglage({ spinner_teinte: 'rampe' })}>
        <Spinner taille={64} surface={surface} />
      </ChargementProvider>,
    )
    const el = container.firstElementChild as HTMLElement
    const t = TEINTE_PAR_SURFACE[surface]
    // La classe reste : la couleur de chargement est le jeton ; la rampe passe par le style en ligne.
    expect(el.className).toContain('border-spinner')
    if (t === 'spinner') expect(el.hasAttribute('style')).toBe(false)
    else expect(el.style.borderColor).toBe(hexVersRgb(RAMPE[t]))
  })

  it('roue, teinte unie : aucune surface ne porte de style', () => {
    for (const surface of SURFACES_CHARGEMENT) {
      const { container, unmount } = render(
        <ChargementProvider valeur={reglage({ spinner_teinte: 'unie' })}>
          <Spinner taille={48} surface={surface} />
        </ChargementProvider>,
      )
      expect((container.firstElementChild as HTMLElement).hasAttribute('style'), surface).toBe(false)
      unmount()
    }
  })
})

/** jsdom normalise une couleur posée en style en `rgb(r, g, b)`. */
function hexVersRgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`
}
