// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story BAS-1bis — rendu de la porte unique des liens (AC5, AC9).
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import LienInterne from '@/components/LienInterne'
import { PreviewProvider, usePreviewHref } from '@/components/PreviewProvider'

const CHARGE = Buffer.from(
  JSON.stringify({ theme: { accent_color: '#a76528' }, editorial: { footer: 'Et demain? Vraiment..> oui' } })
).toString('base64')

describe('BAS-1bis / AC5 — hors provider, le hook est l’identité (jamais un throw)', () => {
  function Sonde() {
    const decore = usePreviewHref()
    return <span data-testid="sonde">{decore('/especes?a=1#z')}</span>
  }

  it('⛔ `global-error.tsx` REMPLACE le RootLayout : un hook exigeant un provider tuerait le dernier filet du site', () => {
    render(<Sonde />)
    expect(screen.getByTestId('sonde').textContent).toBe('/especes?a=1#z')
  })

  it('un `<LienInterne>` rendu hors provider sort byte-identique', () => {
    render(<LienInterne href="/territoire/com/80001?stats=a,b">x</LienInterne>)
    expect(screen.getByRole('link').getAttribute('href')).toBe('/territoire/com/80001?stats=a,b')
  })
})

describe('BAS-1bis / AC9 — sous provider SANS preview, rien ne bouge', () => {
  it('href byte-identique quand la valeur est null', () => {
    render(
      <PreviewProvider valeur={null}>
        <LienInterne href="/espece/60585#statuts-espece">x</LienInterne>
      </PreviewProvider>
    )
    expect(screen.getByRole('link').getAttribute('href')).toBe('/espece/60585#statuts-espece')
  })
})

describe('BAS-1bis — sous provider AVEC preview, le href est décoré', () => {
  it('le paramètre s’insère avant le fragment et est percent-encodé', () => {
    render(
      <PreviewProvider valeur={CHARGE}>
        <LienInterne href="/espece/60585#statuts-espece">x</LienInterne>
      </PreviewProvider>
    )
    expect(screen.getByRole('link').getAttribute('href')).toBe(
      `/espece/60585?preview=${encodeURIComponent(CHARGE)}#statuts-espece`
    )
  })

  it('les props de `next/link` passent inchangées (prefetch, aria-label, data-*, className)', () => {
    render(
      <PreviewProvider valeur={CHARGE}>
        <LienInterne href="/especes" prefetch aria-label="Aller aux espèces" data-axe="espece" className="pastille">
          x
        </LienInterne>
      </PreviewProvider>
    )
    const a = screen.getByRole('link')
    expect(a.getAttribute('aria-label')).toBe('Aller aux espèces')
    expect(a.getAttribute('data-axe')).toBe('espece')
    expect(a.className).toBe('pastille')
  })

  it('⛔ un href admin reste nu, même sous preview (l’écran admin lit le RÉEL)', () => {
    render(
      <PreviewProvider valeur={CHARGE}>
        <LienInterne href="/admin/couleurs">x</LienInterne>
      </PreviewProvider>
    )
    expect(screen.getByRole('link').getAttribute('href')).toBe('/admin/couleurs')
  })
})
