// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-smartphone-13` (D2, D8, D9, AC4, AC5, AC8) — la légende des mailles, partagée par
 * la carte de la fiche et celle du territoire.
 *
 * ⛔ **Le gardien de l'aveu.** Une maille sans observation n'est pas dessinée : la carte montre des
 * trous, et « absence de donnée n'est pas absence d'espèce » doit rester ÉCRIT. Avant cette story,
 * aucun test ne gardait cette phrase (`grep -rn "sans observation" src e2e` : aucune assertion).
 * Le mode d'échec est muet : la passer en `sr-only`, la ranger derrière le ⓘ avec la méthode, ou la
 * supprimer pour gagner une ligne ne fait rien rougir d'autre.
 */
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import MaillesLegende from '../MaillesLegende'
import { EXPORT_EXCLUDE_ATTR } from '@/utils/exportCaptureFilter'
import type { EchelleChoropleth } from '@/lib/carteMaillesEchelle'

const AVEU = 'Mailles sans observation non affichées'

const ECHELLE = {
  min: 1,
  max: 2495,
  breaks: [73, 333, 812, 1528],
  colors: ['#edf8e9', '#bae4b3', '#74c476', '#31a354', '#006d2c'],
} as unknown as EchelleChoropleth

/**
 * Les raisons pour lesquelles l'aveu n'est pas lisible à l'écran dans `racine`. Vide ⇒ il l'est.
 * jsdom ne calcule pas de mise en page : « visible » se lit aux marques qui cachent (`sr-only`,
 * `hidden`, `aria-hidden`, région du ⓘ).
 */
function aveuIllisible(racine: HTMLElement): string[] {
  const p = Array.from(racine.querySelectorAll('p')).find((x) => (x.textContent ?? '').includes(AVEU))
  if (!p) return ['aveu absent du rendu']
  const raisons: string[] = []
  const info = racine.querySelector('button[aria-controls]')
  const region = info ? racine.ownerDocument.getElementById(info.getAttribute('aria-controls') ?? '') : null
  if (region?.contains(p)) raisons.push('aveu dans la région du ⓘ')
  for (let n: HTMLElement | null = p; n && n !== racine.parentElement; n = n.parentElement) {
    if (n.classList.contains('sr-only')) raisons.push('aveu en sr-only')
    if (n.hidden) raisons.push('aveu caché (hidden)')
    if (n.getAttribute('aria-hidden') === 'true') raisons.push('aveu en aria-hidden')
  }
  return raisons
}

/** Le texte que voit un voyant : sans `sr-only`, sans ce qui est `hidden`. */
function texteVisible(racine: HTMLElement): string {
  const clone = racine.cloneNode(true) as HTMLElement
  clone.querySelectorAll('.sr-only, [hidden]').forEach((n) => n.remove())
  return (clone.textContent ?? '').replace(/\s+/g, ' ')
}

describe('MaillesLegende — l’aveu des mailles vides et le ⓘ (backlog-smartphone-13)', () => {
  it('rend l’aveu, visible, hors sr-only, hors de la région du ⓘ', () => {
    const { container } = render(<MaillesLegende scale={ECHELLE} />)
    expect(aveuIllisible(container)).toEqual([])
  })

  it('l’aveu reste lisible le ⓘ ouvert', () => {
    const { container } = render(<MaillesLegende scale={ECHELLE} />)
    fireEvent.click(screen.getByRole('button', { name: /méthode/i }))
    expect(aveuIllisible(container)).toEqual([])
  })

  it('« N classes (quantiles) » est absent du rendu visible tant que le ⓘ est fermé', () => {
    const { container } = render(<MaillesLegende scale={ECHELLE} />)
    expect(texteVisible(container)).not.toMatch(/quantiles/)
    expect(texteVisible(container)).toContain(AVEU)
  })

  it('le ⓘ déplie puis replie la méthode, et commande sa région', () => {
    const { container } = render(<MaillesLegende scale={ECHELLE} />)
    const bouton = screen.getByRole('button', { name: /méthode/i })
    const region = document.getElementById(bouton.getAttribute('aria-controls') ?? '')!
    expect(region).not.toBeNull()
    expect(bouton.getAttribute('aria-expanded')).toBe('false')
    expect(region.hidden).toBe(true)

    fireEvent.click(bouton)
    expect(bouton.getAttribute('aria-expanded')).toBe('true')
    expect(region.hidden).toBe(false)
    expect(texteVisible(container)).toContain('5 classes (quantiles)')

    fireEvent.click(bouton)
    expect(bouton.getAttribute('aria-expanded')).toBe('false')
    expect(region.hidden).toBe(true)
  })

  it('une seule classe : la méthode s\u2019accorde au singulier', () => {
    const une = { min: 1, max: 1, breaks: [], colors: ['#006d2c'] } as unknown as EchelleChoropleth
    const { container } = render(<MaillesLegende scale={une} />)
    fireEvent.click(screen.getByRole('button', { name: /méthode/i }))
    expect(texteVisible(container)).toContain('1 classe (quantiles)')
    expect(texteVisible(container)).not.toContain('1 classes')
  })

  it('le ⓘ est exclu des captures PNG et porte la cible tactile étendue', () => {
    render(<MaillesLegende scale={ECHELLE} />)
    const bouton = screen.getByRole('button', { name: /méthode/i })
    expect(bouton.hasAttribute(EXPORT_EXCLUDE_ATTR)).toBe(true)
    expect(bouton.className).toMatch(/after:h-11/)
    expect(bouton.className).toMatch(/after:w-11/)
  })

  it('le ⓘ est sur la ligne du titre de la légende, jamais sur celle de l’aveu', () => {
    const { container } = render(<MaillesLegende scale={ECHELLE} />)
    const bouton = screen.getByRole('button', { name: /méthode/i })
    const ligneDuBouton = bouton.parentElement!
    expect(ligneDuBouton.textContent).toMatch(/par maille de/)
    expect(ligneDuBouton.textContent).not.toContain(AVEU)
    const aveu = Array.from(container.querySelectorAll('p')).find((x) => (x.textContent ?? '').includes(AVEU))!
    expect(aveu.contains(bouton)).toBe(false)
  })

  it('l’énumération pour lecteur d’écran est inchangée', () => {
    const { container } = render(<MaillesLegende scale={ECHELLE} />)
    const sr = container.querySelector('.sr-only')!
    expect(sr.textContent?.replace(/\s+/g, ' ')).toMatch(/^5 classes : /)
  })

  it('carte vide : rien n’est rendu', () => {
    const { container } = render(<MaillesLegende scale={null} />)
    expect(container.innerHTML).toBe('')
  })

  it('témoin : l’aveu en sr-only, caché, ou rangé dans la région du ⓘ rougit', () => {
    const fabriquer = (html: string) => {
      const d = document.createElement('div')
      d.innerHTML = html
      document.body.appendChild(d)
      return d
    }
    expect(aveuIllisible(fabriquer(`<p class="sr-only">${AVEU}</p>`))).toContain('aveu en sr-only')
    expect(aveuIllisible(fabriquer(`<div hidden><p>${AVEU}</p></div>`))).toContain('aveu caché (hidden)')
    expect(
      aveuIllisible(fabriquer(`<button aria-controls="r-temoin"></button><div id="r-temoin"><p>${AVEU}</p></div>`)),
    ).toContain('aveu dans la région du ⓘ')
    expect(aveuIllisible(fabriquer('<p>Les mailles vides ne sont pas affichées.</p>'))).toEqual(['aveu absent du rendu'])
    expect(aveuIllisible(fabriquer(`<p>${AVEU}</p>`))).toEqual([])
  })
})
