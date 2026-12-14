// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `ChoroplethStyleEditor` (story backlog-rampes-librairie-et-selecteur, T7).
 *
 * ⚠️ **Écrit AVANT le refactor T3** (`RampPicker` délègue son mode « Bibliothèque » à
 * `RampGallery`). C'est un FILET DE NON-RÉGRESSION, pas une couverture de complaisance :
 * l'éditeur porte 216 lignes de came éprouvée (aperçu polygones fidèle, bascule fond
 * clair/sombre, avertissement d'opacité, contours nullable) qui n'ont jamais eu de test.
 * Refactorer sous ces lignes sans filet, c'est parier que personne ne verra la casse —
 * or l'écran vit derrière une auth, donc personne ne la verrait.
 *
 * Ce que ce fichier verrouille est ce que le refactor NE DOIT PAS bouger :
 *  - les 4 contrôles (rampe, opacité, 2 contours nullable) sont rendus ;
 *  - l'aperçu est fidèle : `resampleRamp` (le MÊME que la carte), une forme par classe ;
 *  - la bascule clair/sombre change le contour peint — c'est elle qui montre le piège
 *    satellite, et elle ne peut se vérifier QUE par le `stroke` réellement appliqué ;
 *  - l'avertissement d'opacité basse est non bloquant (`role="alert"`, pas de gate) — son
 *    seuil a été remonté de 20 % à 60 % par la revue de `backlog-choropleth-g2`, en même
 *    temps que le curseur admin recevait son plancher à 50 %.
 *
 * ⚠️ Aucun snapshot : le DOM de cet écran va bouger (T3), et un snapshot rougirait sur le
 * refactor VOULU tout en restant muet sur une régression de comportement.
 */
import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import ChoroplethStyleEditor, { type ChoroplethStyleDraft } from '../ChoroplethStyleEditor'
import { OPACITY_DOMAIN_ADMIN } from '@/lib/choroplethOpacity'

const RAMP = ['#edf8e9', '#bae4b3', '#74c476', '#31a354', '#006d2c']

function draft(over: Partial<ChoroplethStyleDraft> = {}): ChoroplethStyleDraft {
  return {
    ramp: [...RAMP],
    fill_opacity: 1,
    outline_color_light: null,
    outline_color_dark: null,
    ...over,
  }
}

/**
 * Les `<path>` de l'APERÇU — un par forme de commune échantillon.
 *
 * ⚠️ Scopé sur `svg[role="img"]` et non sur `svg path` : les icônes lucide (Sun/Moon de la
 * bascule clair/sombre) sont AUSSI des `<svg><path>`, et elles arrivent AVANT dans le DOM.
 * Un sélecteur large lisait donc l'icône du soleil en croyant lire un polygone.
 */
const paths = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('svg[role="img"] path'))

describe('ChoroplethStyleEditor — les 4 contrôles', () => {
  it('rend le libellé de l\'analyse, la rampe, l\'opacité et les 2 contours', () => {
    render(<ChoroplethStyleEditor label="Observations" value={draft()} onChange={() => {}} />)

    expect(screen.getByText('Observations')).toBeInTheDocument()
    expect(screen.getByText('Rampe de couleurs')).toBeInTheDocument()
    expect(screen.getByLabelText(/Opacité du remplissage/)).toBeInTheDocument()
    // Story backlog-admin-26 (AC8) : un titre, puis deux lignes empilées.
    expect(screen.getByText('Couleur du contour')).toBeInTheDocument()
    expect(screen.getByText('Sur fond clair')).toBeInTheDocument()
    expect(screen.getByText('Sur fond sombre ou satellite')).toBeInTheDocument()
  })

  it('l\'opacité remonte une FRACTION au parent, pas un pourcentage', () => {
    const onChange = vi.fn()
    render(<ChoroplethStyleEditor label="Observations" value={draft()} onChange={onChange} />)

    fireEvent.change(screen.getByLabelText(/Opacité du remplissage/), { target: { value: '70' } })
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ fill_opacity: 0.7 }))
  })

  it('⭐⭐⭐ le curseur ADMIN a un plancher à 50 % — il n\'offre aucune valeur que le public réécrira', () => {
    // Correctif de revue `backlog-choropleth-g2`. Depuis que le seed visiteur clampe au
    // domaine admin (`clampOpacity(..., OPACITY_DOMAIN_ADMIN)`), tout réglage sous 50 % est
    // SILENCIEUSEMENT remonté à 50 % côté public : l'admin voyait sa preview à 20 %, l'écran
    // ré-affichait 20 % à chaque ouverture, et la carte peignait à 50 %. Trois organes, trois
    // vérités. ⛔ Ne pas redescendre à 0 « par symétrie » avec le curseur visiteur : la
    // dissymétrie EST le design (AC-NEG-3).
    render(<ChoroplethStyleEditor label="Observations" value={draft()} onChange={() => {}} />)
    const curseur = screen.getByLabelText(/Opacité du remplissage/) as HTMLInputElement
    expect(Number(curseur.min)).toBe(OPACITY_DOMAIN_ADMIN.min * 100)
    expect(Number(curseur.max)).toBe(OPACITY_DOMAIN_ADMIN.max * 100)
  })

  it('« Suivre le thème » coché ⇒ contour null ; décoché ⇒ couleur de repli concrète', () => {
    const onChange = vi.fn()
    render(
      <ChoroplethStyleEditor
        label="Observations"
        value={draft({ outline_color_light: '#ff0000' })}
        onChange={onChange}
      />,
    )

    // Contour clair custom ⇒ la case « Suivre le thème » de CE picker est décochée.
    const suivre = screen.getAllByLabelText('Suivre le thème')
    expect((suivre[0] as HTMLInputElement).checked).toBe(false)
    expect((suivre[1] as HTMLInputElement).checked).toBe(true)

    fireEvent.click(suivre[0])
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ outline_color_light: null }))

    // …et le sens inverse pose une couleur, jamais `undefined` (repli thème concret).
    onChange.mockClear()
    fireEvent.click(suivre[1])
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ outline_color_dark: expect.stringMatching(/^#[0-9a-f]{6}$/i) }),
    )
  })
})

describe('ChoroplethStyleEditor — avertissement d\'opacité (non bloquant)', () => {
  it('sous le seuil d\'alerte, un `role="alert"` apparaît — et il n\'empêche RIEN', () => {
    // ⚠️ Le seuil a été REMONTÉ à 60 % (revue `-g2`) : il valait 20 %, c'est-à-dire une zone
    // devenue inatteignable depuis que le plancher admin est à 50 %. Un avertissement qui
    // décrit une valeur que le curseur ne permet plus est un avertissement mort.
    const { rerender } = render(
      <ChoroplethStyleEditor label="Observations" value={draft({ fill_opacity: 0.8 })} onChange={() => {}} />,
    )
    expect(screen.queryByRole('alert')).toBeNull()

    rerender(
      <ChoroplethStyleEditor label="Observations" value={draft({ fill_opacity: 0.5 })} onChange={() => {}} />,
    )
    expect(screen.getByRole('alert')).toBeInTheDocument()
    // Non bloquant : le curseur reste manipulable (aucun `disabled`).
    expect(screen.getByLabelText(/Opacité du remplissage/)).not.toBeDisabled()
  })
})

describe('ChoroplethStyleEditor — aperçu polygones fidèle', () => {
  it('peint une forme par classe, avec l\'opacité réelle', () => {
    const { container } = render(
      <ChoroplethStyleEditor label="Observations" value={draft({ fill_opacity: 0.3 })} onChange={() => {}} />,
    )
    const formes = paths(container)
    expect(formes.length).toBeGreaterThan(1)
    formes.forEach((p) => expect(p.getAttribute('fill-opacity')).toBe('0.3'))
  })

  it('le premier polygone est le stop CLAIR et le dernier le stop FONCÉ (sens de la rampe)', () => {
    const { container } = render(
      <ChoroplethStyleEditor label="Observations" value={draft()} onChange={() => {}} />,
    )
    const formes = paths(container)
    expect(formes[0].getAttribute('fill')?.toLowerCase()).toBe(RAMP[0])
    expect(formes[formes.length - 1].getAttribute('fill')?.toLowerCase()).toBe(RAMP[RAMP.length - 1])
  })

  it('rampe dégénérée (< 2 stops) ⇒ repli gris, jamais un `fill` vide', () => {
    const { container } = render(
      <ChoroplethStyleEditor label="Observations" value={draft({ ramp: ['#123456'] })} onChange={() => {}} />,
    )
    paths(container).forEach((p) =>
      expect(p.getAttribute('fill')).toMatch(/^#[0-9a-f]{6}$/i),
    )
  })

  it('la bascule clair/sombre change le contour RÉELLEMENT peint (piège satellite)', () => {
    const { container } = render(
      <ChoroplethStyleEditor
        label="Observations"
        value={draft({ outline_color_light: '#ff0000', outline_color_dark: '#00ff00' })}
        onChange={() => {}}
      />,
    )
    expect(paths(container)[0].getAttribute('stroke')).toBe('#ff0000')

    fireEvent.click(screen.getByRole('button', { name: /Sombre/ }))
    expect(paths(container)[0].getAttribute('stroke')).toBe('#00ff00')
    expect(screen.getByRole('group', { name: /fond sombre/i })).toBeInTheDocument()
  })

  it('contour « suit le thème » ⇒ l\'aperçu peint le repli de thème, pas du vide', () => {
    const { container } = render(
      <ChoroplethStyleEditor label="Observations" value={draft()} onChange={() => {}} />,
    )
    expect(paths(container)[0].getAttribute('stroke')).toMatch(/^#[0-9a-f]{6}$/i)
  })

  // Story backlog-admin-28 (AC5) : « suivre le thème », c'est suivre celui DU TENANT. L'aperçu
  // peignait le vert du produit (`THEME_OUTLINE_*` en dur) quel que soit le thème réglé.
  it('contour « suit le thème » ⇒ le stroke suit Clair/Sombre avec les couleurs du thème du tenant', () => {
    const { container } = render(
      <ChoroplethStyleEditor
        label="Observations"
        value={draft()}
        couleursTheme={{ claire: '#8b0000', sombre: '#00ffff' }}
        onChange={() => {}}
      />,
    )
    expect(paths(container)[0].getAttribute('stroke')).toBe('#8b0000')
    fireEvent.click(screen.getByRole('button', { name: /Sombre/ }))
    expect(paths(container)[0].getAttribute('stroke')).toBe('#00ffff')
  })

  it('contour « suit le thème », sans thème transmis ⇒ les défauts du thème', () => {
    const { container } = render(
      <ChoroplethStyleEditor label="Observations" value={draft()} onChange={() => {}} />,
    )
    expect(paths(container)[0].getAttribute('stroke')).toBe('#2d5016')
    fireEvent.click(screen.getByRole('button', { name: /Sombre/ }))
    expect(paths(container)[0].getAttribute('stroke')).toBe('#ffffff')
  })
})

describe('backlog-admin-26, AC9 : l’aperçu dit la vérité sur l’épaisseur', () => {
  const vignette = (container: HTMLElement, nom: string) =>
    Array.from(container.querySelectorAll(`svg[aria-label="${nom}"] path`))

  it('deux vignettes : « De loin » sur un pavage dense, « De près » sur les six formes', () => {
    const { container } = render(<ChoroplethStyleEditor label="Observations" value={draft()} onChange={() => {}} />)
    expect(vignette(container, 'De loin').length).toBeGreaterThanOrEqual(20)
    expect(vignette(container, 'De près')).toHaveLength(6)
    expect(screen.getByText('De loin')).toBeInTheDocument()
    expect(screen.getByText('De près')).toBeInTheDocument()
  })

  it('traits à l’épaisseur réelle en pixels d’écran et à l’opacité réelle de la carte', () => {
    const { container } = render(<ChoroplethStyleEditor label="Observations" value={draft()} onChange={() => {}} />)
    paths(container).forEach((p) => {
      expect(p.getAttribute('vector-effect')).toBe('non-scaling-stroke')
      expect(p.getAttribute('stroke-opacity')).toBe('0.8')
    })
    // Sans facteur passé : le cran « Normal », 1 px de loin, 2 px de près.
    expect(vignette(container, 'De loin')[0].getAttribute('stroke-width')).toBe('1')
    expect(vignette(container, 'De près')[0].getAttribute('stroke-width')).toBe('2')
  })

  it('au cran 0,5 : 0,5 px de loin, 1 px de près ; changer le cran met les vignettes à jour', () => {
    const { container, rerender } = render(
      <ChoroplethStyleEditor label="Observations" value={draft()} outlineWidthFactor={0.5} onChange={() => {}} />,
    )
    expect(vignette(container, 'De loin')[0].getAttribute('stroke-width')).toBe('0.5')
    expect(vignette(container, 'De près')[0].getAttribute('stroke-width')).toBe('1')

    rerender(<ChoroplethStyleEditor label="Observations" value={draft()} outlineWidthFactor={1.5} onChange={() => {}} />)
    expect(vignette(container, 'De loin').every((p) => p.getAttribute('stroke-width') === '1.5')).toBe(true)
    expect(vignette(container, 'De près').every((p) => p.getAttribute('stroke-width') === '3')).toBe(true)
  })
})
