// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `<RepartitionJauge>` + helpers purs `jaugePosition` /
 * `formatPresencePays` (story backlog-repartition-B, AC-B1/B2/B3/B6 — révisés
 * 2026-07-26 : vocabulaire « pays », jauge REMPLIE, bornes et libellé supprimés).
 *
 * Verrouille : position LOG (1 pays → origine lisible, pas écrasée ; borne haute →
 * droite ; monotone), remplissage translucide jusqu'au curseur, libellé « pays »
 * invariable, montage robuste sur N = 0, AUCUN dénominateur chiffré, mot « observée »
 * toujours banni, bornes sémantiques et phrase « Présente sur … » ABSENTES du rendu.
 */
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import RepartitionJauge, {
  jaugePosition,
  formatPresencePays,
  REF_MAX_TERRITOIRES,
} from '../RepartitionJauge'

afterEach(cleanup)

describe('formatPresencePays — libellé accessible', () => {
  it('« pays » est invariable : même mot au singulier et au pluriel', () => {
    expect(formatPresencePays(1)).toBe('Présente sur 1 pays')
    expect(formatPresencePays(12)).toBe('Présente sur 12 pays')
    expect(formatPresencePays(0)).toBe('Présente sur 0 pays')
  })
  it('ne contient jamais le mot banni « observée »', () => {
    for (const n of [0, 1, 2, 42, 200]) {
      expect(formatPresencePays(n)).not.toMatch(/observ/i)
    }
  })
})

describe('jaugePosition — échelle log de position (DB2, AC-B1)', () => {
  it('N = 1 → origine LISIBLE (POS_MIN, strictement > 0, pas écrasé au bord)', () => {
    const p = jaugePosition(1)
    expect(p).toBeCloseTo(0.04, 5)
    expect(p).toBeGreaterThan(0)
  })
  it('N = 0 clampé à l’origine (jamais négatif ni NaN)', () => {
    const p = jaugePosition(0)
    expect(p).toBeCloseTo(0.04, 5)
    expect(Number.isFinite(p)).toBe(true)
  })
  it('borne haute → extrémité droite (POS_MAX)', () => {
    expect(jaugePosition(REF_MAX_TERRITOIRES)).toBeCloseTo(0.96, 5)
  })
  it('au-delà de la borne haute → reste plafonné à POS_MAX (pas de débordement)', () => {
    expect(jaugePosition(5000)).toBeCloseTo(0.96, 5)
  })
  it('strictement monotone croissante (l’ordre visuel = l’ordre des étendues)', () => {
    const p1 = jaugePosition(1)
    const p5 = jaugePosition(5)
    const p50 = jaugePosition(50)
    const p200 = jaugePosition(200)
    expect(p1).toBeLessThan(p5)
    expect(p5).toBeLessThan(p50)
    expect(p50).toBeLessThan(p200)
  })
  it('toujours dans [POS_MIN, POS_MAX] = [0.04, 0.96]', () => {
    for (const n of [0, 1, 3, 10, 100, 199, 200, 9999]) {
      const p = jaugePosition(n)
      expect(p).toBeGreaterThanOrEqual(0.04 - 1e-9)
      expect(p).toBeLessThanOrEqual(0.96 + 1e-9)
    }
  })
})

describe('<RepartitionJauge> — rendu', () => {
  it('se monte sans crash sur nbTerritoires=0', () => {
    expect(() => render(<RepartitionJauge nbTerritoires={0} />)).not.toThrow()
    expect(screen.getByTestId('repartition-jauge')).toBeTruthy()
  })

  it('affiche le chiffre et l’unité « pays »', () => {
    render(<RepartitionJauge nbTerritoires={138} />)
    expect(screen.getByText('138')).toBeTruthy()
    expect(screen.getByText('pays')).toBeTruthy()
  })

  it('N’affiche PLUS la phrase « Présente sur … » (supprimée du visuel)', () => {
    const { container } = render(<RepartitionJauge nbTerritoires={138} />)
    expect(container.textContent ?? '').not.toMatch(/Présente sur/)
  })

  it('N’affiche PLUS les bornes « 1 territoire » / « présence mondiale »', () => {
    const { container } = render(<RepartitionJauge nbTerritoires={138} />)
    expect(screen.queryByText('1 territoire')).toBeNull()
    expect(screen.queryByText('présence mondiale')).toBeNull()
    expect(container.textContent ?? '').not.toMatch(/territoire/i)
  })

  it('remplit le rail jusqu’au curseur, dans une teinte MOINS OPAQUE de l’accent', () => {
    render(<RepartitionJauge nbTerritoires={138} />)
    const fill = screen.getByTestId('repartition-jauge-fill')
    // Largeur = position du curseur (le rail est rempli jusqu'au repère).
    const expected = `${(jaugePosition(138) * 100).toFixed(2)}%`
    expect(fill.style.width).toBe(expected)
    // Même couleur d'accent que le curseur, mais atténuée (0 < opacité < 1).
    expect(fill.style.backgroundColor).toBe('var(--color-primary)')
    const opacity = Number(fill.style.opacity)
    expect(opacity).toBeGreaterThan(0)
    expect(opacity).toBeLessThan(1)
  })

  it('le remplissage suit la position (N plus grand → rail plus rempli)', () => {
    const { unmount } = render(<RepartitionJauge nbTerritoires={5} />)
    const small = Number.parseFloat(screen.getByTestId('repartition-jauge-fill').style.width)
    unmount()
    render(<RepartitionJauge nbTerritoires={138} />)
    const big = Number.parseFloat(screen.getByTestId('repartition-jauge-fill').style.width)
    expect(big).toBeGreaterThan(small)
  })

  it('aucun dénominateur chiffré (pas de « N/251 » ni « % ») dans le texte', () => {
    const { container } = render(<RepartitionJauge nbTerritoires={7} />)
    expect(container.textContent ?? '').not.toMatch(/\/\s*\d/)
    expect(container.textContent ?? '').not.toContain('%')
    expect(container.textContent ?? '').not.toContain('251')
  })
})
