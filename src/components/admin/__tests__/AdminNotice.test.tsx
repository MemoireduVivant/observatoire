// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-11 (AC2) : `AdminNotice`, la note, l'avertissement, l'erreur et le succès
 * de l'admin, toujours lisibles et jamais distingués par la seule couleur.
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { AdminNotice, TONS_NOTICE, type TonNotice } from '../AdminNotice'
import { compositeOver, contrastRatio } from '@/utils/colors'

const RACINE = join(__dirname, '..', '..', '..', '..')
const CSS = readFileSync(join(RACINE, 'src/styles/globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const FOND = '#f7f7f6'
const TONS = Object.keys(TONS_NOTICE) as TonNotice[]

function valeurJeton(jeton: string): string {
  const m = new RegExp(`:root\\s*\\{[^}]*?${jeton}\\s*:\\s*(#[0-9a-fA-F]{6})`).exec(CSS)
  if (!m) throw new Error(`${jeton} introuvable sur :root dans globals.css`)
  return m[1]
}

describe('AdminNotice (AC2)', () => {
  it('connaît exactement les quatre tons', () => {
    expect(TONS.sort()).toEqual(['avertissement', 'erreur', 'info', 'succes'])
  })

  it.each(TONS)('ton %s : texte ≥ 4,5:1 sur son fond teinté composé sur #f7f7f6', (ton) => {
    const { jeton, opaciteFond } = TONS_NOTICE[ton]
    const couleur = valeurJeton(jeton)
    const fond = compositeOver(couleur, FOND, opaciteFond)
    const r = contrastRatio(couleur, fond)
    expect(r, `${ton} (${jeton} ${couleur} sur ${fond}) : ${r.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5)
  })

  it.each(TONS)('ton %s : peint avec son jeton (texte, fond teinté, liseré gauche)', (ton) => {
    const { container } = render(<AdminNotice ton={ton}>Message</AdminNotice>)
    const racine = container.firstElementChild as HTMLElement
    const { jeton } = TONS_NOTICE[ton]
    const classes = racine.className.split(/\s+/)
    expect(classes).toContain(`text-(${jeton})`)
    expect(classes).toContain(`border-(${jeton})`)
    expect(classes).toContain('border-l-4')
    expect(classes).toContain(`bg-(${jeton})/${Math.round(TONS_NOTICE[ton].opaciteFond * 100)}`)
  })

  it('chaque ton a SA propre icône, décorative', () => {
    const icones = TONS.map((ton) => {
      const { container, unmount } = render(<AdminNotice ton={ton}>Message</AdminNotice>)
      const svg = container.querySelector('svg')
      expect(svg, `${ton} : aucune icône`).not.toBeNull()
      expect(svg!.getAttribute('aria-hidden')).toBe('true')
      const nom = [...svg!.classList].find((c) => c.startsWith('lucide-'))
      unmount()
      return nom
    })
    expect(new Set(icones).size).toBe(4)
  })

  it.each(TONS)('ton %s : un libellé de ton est lu par les lecteurs d’écran', (ton) => {
    render(<AdminNotice ton={ton}>Message</AdminNotice>)
    const libelle = screen.getByText(TONS_NOTICE[ton].libelle)
    expect(libelle.className).toContain('sr-only')
  })

  it('ne s’annonce pas par défaut', () => {
    const { container } = render(<AdminNotice ton="erreur">Message</AdminNotice>)
    const racine = container.firstElementChild as HTMLElement
    expect(racine.getAttribute('aria-live')).toBeNull()
    expect(racine.getAttribute('role')).not.toBe('alert')
    expect(racine.getAttribute('role')).not.toBe('status')
  })

  it('s’annonce sur demande', () => {
    const { container } = render(
      <AdminNotice ton="succes" annonce>
        Message
      </AdminNotice>,
    )
    const racine = container.firstElementChild as HTMLElement
    expect(racine.getAttribute('aria-live')).toBe('polite')
    expect(racine.getAttribute('role')).toBe('status')
  })

  it('se rend en <span> dans un contenu de phrase (un bouton, par exemple)', () => {
    const { container } = render(
      <button type="button">
        <AdminNotice ton="avertissement" element="span" data-testid="dans-bouton">
          Trop dense
        </AdminNotice>
      </button>,
    )
    const racine = screen.getByTestId('dans-bouton')
    expect(racine.tagName).toBe('SPAN')
    expect(container.querySelector('button div')).toBeNull()
  })
})
