// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ReglageDiffusionAffichage } from '../ReglageDiffusionAffichage'
import { DEFAULT_DIFFUSION_AFFICHAGE } from '@/lib/diffusionAffichageCore'

const TOUT = DEFAULT_DIFFUSION_AFFICHAGE
const RIEN = { encart: false, hachures: false, pilules: false, compteursCarte: false }

describe('ReglageDiffusionAffichage (stories backlog-sensibilite-7 puis -11, AC15)', () => {
  it('quatre cases dans un groupe nommé, chacune cochée selon son signal', () => {
    render(<ReglageDiffusionAffichage valeur={{ ...TOUT, hachures: false }} onChange={() => {}} />)
    expect(screen.getByRole('group', { name: /observations diffusées à une échelle plus large/ })).toBeTruthy()
    const cases = screen.getAllByRole('checkbox') as HTMLInputElement[]
    expect(cases).toHaveLength(4)
    expect((screen.getByRole('checkbox', { name: /encart « Diffusion des observations »/ }) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole('checkbox', { name: /Hachurer/ }) as HTMLInputElement).checked).toBe(false)
    expect((screen.getByRole('checkbox', { name: /étiquette « signalée dans … »/ }) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole('checkbox', { name: /compteur de la carte/ }) as HTMLInputElement).checked).toBe(true)
  })

  it('une case remonte son signal et son nouvel état', () => {
    const onChange = vi.fn()
    render(<ReglageDiffusionAffichage valeur={TOUT} onChange={onChange} />)
    fireEvent.click(screen.getByRole('checkbox', { name: /compteur de la carte/ }))
    expect(onChange).toHaveBeenCalledWith('compteursCarte', false)
  })

  it('sous chaque case, ce que la page perd, décrit par la case même', () => {
    render(<ReglageDiffusionAffichage valeur={TOUT} onChange={() => {}} />)
    for (const c of screen.getAllByRole('checkbox')) {
      const aide = document.getElementById(c.getAttribute('aria-describedby')!)
      expect(aide?.textContent).toMatch(/^Décochée, /)
    }
  })

  it('les quatre décochées : aucune alerte, aucune fenêtre (D11-1)', () => {
    const { container } = render(<ReglageDiffusionAffichage valeur={RIEN} onChange={() => {}} />)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(container.querySelectorAll('input:checked')).toHaveLength(0)
  })

  it('aucun mot interdit près d’une espèce (critère négatif 3) dans les libellés', () => {
    const { container } = render(<ReglageDiffusionAffichage valeur={TOUT} onChange={() => {}} />)
    expect(container.textContent).not.toMatch(/sensible|masqu|localisation cachée/i)
    expect(container.textContent).not.toMatch(/[—–]/)
  })
})
