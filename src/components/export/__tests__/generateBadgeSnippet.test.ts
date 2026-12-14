// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — generateBadgeSnippet (BadgeTerritoireCard.tsx)
 *
 * Couvre la propagation de siteLabel + filterSummary dans le snippet HTML
 * auto-contenu utilisé pour l'embed externe ("Intégrer sur mon site").
 */
import { describe, it, expect } from 'vitest'
import { generateBadgeSnippet } from '../BadgeTerritoireCard'

const baseArgs = {
  nomZone: 'Abbeville',
  typeLabel: 'Commune',
  nbEspeces: 23,
  totalObs: 233,
  bgStart: '#cd853f',
  bgEnd: '#4a7c59',
  accent: '#cd853f',
  icon: '#cd853f',
  href: 'https://observatoire.example/territoire/com/80021',
  siteLabel: 'Observatoire Exemple au territoire',
}

describe('generateBadgeSnippet', () => {
  it('inclut le siteLabel admin dans le footer', () => {
    const snippet = generateBadgeSnippet(baseArgs)
    expect(snippet).toContain('Observatoire Exemple au territoire')
    // Sécurité : aucun label écrit en dur, le texte visible est exactement celui des arguments
    const texte = snippet.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).join(' ')
    expect(texte).toBe('Commune Abbeville 23 espèces 233 obs. Observatoire Exemple au territoire')
  })

  it('échappe les caractères HTML dans le siteLabel pour éviter une injection', () => {
    const snippet = generateBadgeSnippet({
      ...baseArgs,
      siteLabel: '<script>alert(1)</script> Obs',
    })
    expect(snippet).not.toContain('<script>alert(1)</script>')
    expect(snippet).toContain('&lt;script&gt;')
  })

  it('échappe les caractères HTML dans le nomZone et le typeLabel', () => {
    const snippet = generateBadgeSnippet({
      ...baseArgs,
      nomZone: 'Zone "<test>"',
      typeLabel: 'A & B',
    })
    expect(snippet).not.toContain('<test>')
    expect(snippet).toContain('&lt;test&gt;')
    expect(snippet).toContain('A &amp; B')
  })

  it('n\'affiche pas la pastille "Filtré" ni le résumé quand filterSummary est absent', () => {
    const snippet = generateBadgeSnippet(baseArgs)
    expect(snippet).not.toContain('Filtré')
    expect(snippet).not.toContain('font-style:italic')
  })

  it('affiche la pastille "Filtré" quand filterSummary est fourni', () => {
    const snippet = generateBadgeSnippet({
      ...baseArgs,
      filterSummary: 'Groupe : Trachéophytes',
    })
    expect(snippet).toContain('>Filtré<')
    expect(snippet).toContain('Groupe : Trachéophytes')
  })

  it('tronque le résumé filtres au-delà de 50 caractères avec une ellipse', () => {
    const longSummary =
      'Groupe : Trachéophytes · Sous-groupe : Ptéridophytes · Espèce : Lycopodium clavatum L., 1753'
    const snippet = generateBadgeSnippet({ ...baseArgs, filterSummary: longSummary })
    expect(snippet).toContain('…')
    // La version complète ne doit pas apparaître
    expect(snippet).not.toContain(longSummary)
  })

  it('utilise le href fourni dans le tag <a> wrapper', () => {
    const snippet = generateBadgeSnippet(baseArgs)
    expect(snippet).toContain(`href="${baseArgs.href}"`)
    expect(snippet).toContain('target="_blank"')
    expect(snippet).toContain('rel="noopener"')
  })

  it('formate les nombres en français (séparateur d\'unités)', () => {
    const snippet = generateBadgeSnippet({ ...baseArgs, nbEspeces: 1234, totalObs: 56789 })
    // Locale fr-FR utilise un espace insécable (U+202F) entre les milliers
    expect(snippet).toMatch(/1 234 espèces/)
    expect(snippet).toMatch(/56 789 obs\./)
  })

  it('accorde "espèce(s)" selon nbEspeces', () => {
    const singular = generateBadgeSnippet({ ...baseArgs, nbEspeces: 1 })
    expect(singular).toContain('1 espèce<')
    const plural = generateBadgeSnippet({ ...baseArgs, nbEspeces: 2 })
    expect(plural).toContain('2 espèces<')
  })
})
