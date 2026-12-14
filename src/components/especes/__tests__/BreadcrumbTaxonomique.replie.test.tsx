// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-mobile-1-accueils-deux-cadres (D8, AC9) — le fil d'Ariane REPLIÉ de l'accueil
 * espèce en petit gabarit : un bouton « ‹ parent » qui remonte d'un rang.
 *
 * ⚠️ jsdom n'applique aucun CSS : les deux présentations sont montées ensemble ici, comme dans
 * le navigateur, et seule la classe décide laquelle est visible. Ce fichier prouve le CÂBLAGE
 * (même `onSelect`, nom accessible, un `aria-current` par présentation, classes de bascule) ;
 * la remontée au doigt jusqu'à la racine est prouvée en E2E
 * (`e2e/mobile/accueils-deux-cadres-backlog-mobile-1.spec.ts`, AC9).
 */
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import BreadcrumbTaxonomique from '../BreadcrumbTaxonomique'
import { RACINE_LABEL, type TaxonPathSegment } from '@/lib/taxonPath'

afterEach(cleanup)

const MOLLUSQUE: TaxonPathSegment[] = [
  { rang: 'racine', nom: RACINE_LABEL, cdRef: null, isCurrent: false },
  { rang: 'regne', nom: 'Animalia', cdRef: 183716, isCurrent: false },
  { rang: 'phylum', nom: 'Mollusca', cdRef: 185694, isCurrent: false },
  { rang: 'classe', nom: 'Gastropoda', cdRef: 186206, isCurrent: true },
]

const REGNE: TaxonPathSegment[] = [
  { rang: 'racine', nom: RACINE_LABEL, cdRef: null, isCurrent: false },
  { rang: 'regne', nom: 'Animalia', cdRef: 183716, isCurrent: true },
]

/** La présentation repliée = le conteneur `sm:hidden` du `<nav>`. */
const replie = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('nav > div')).find((d) =>
    d.classList.contains('sm:hidden'),
  ) as HTMLElement

describe('Fil replié « ‹ parent » (D8)', () => {
  it('un seul `<nav>` « Fil d’Ariane taxonomique », deux présentations basculées en CSS', () => {
    const { container } = render(<BreadcrumbTaxonomique segments={MOLLUSQUE} onSelect={() => {}} variant="etroit" />)
    expect(screen.getAllByRole('navigation', { name: "Fil d'Ariane taxonomique" })).toHaveLength(1)
    const ol = container.querySelector('nav > ol')!
    expect(ol.classList.contains('max-sm:hidden'), 'le fil complet est masqué en petit').toBe(true)
    expect(replie(container), 'la présentation repliée est masquée au-dessus de 640').toBeTruthy()
  })

  it('le bouton remonte d’UN rang, par le MÊME `onSelect` que le fil complet', () => {
    const onSelect = vi.fn()
    const { container } = render(<BreadcrumbTaxonomique segments={MOLLUSQUE} onSelect={onSelect} variant="etroit" />)
    const bouton = replie(container).querySelector('button')!
    fireEvent.click(bouton)
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith(MOLLUSQUE[2])
  })

  it('nom accessible explicite, qui CONTIENT le texte visible (WCAG 2.5.3)', () => {
    const { container } = render(<BreadcrumbTaxonomique segments={MOLLUSQUE} onSelect={() => {}} variant="etroit" />)
    const bouton = replie(container).querySelector('button')!
    const nom = bouton.getAttribute('aria-label')!
    expect(nom).toBe('Remonter à Embranchement Mollusques')
    // Texte visible : la petite ligne (rang) puis le nom, deux `<span>` ; chacun est dans le nom.
    const lignes = Array.from(bouton.querySelectorAll(':scope > span')).map((s) => (s.textContent ?? '').trim())
    expect(lignes).toEqual(['Embranchement', 'Mollusques'])
    for (const l of lignes) expect(nom).toContain(l)
  })

  it('le parent d’un règne est « Vivant » : même segment racine que le fil complet', () => {
    const onSelect = vi.fn()
    const { container } = render(<BreadcrumbTaxonomique segments={REGNE} onSelect={onSelect} variant="etroit" />)
    const bouton = replie(container).querySelector('button')!
    expect(bouton.getAttribute('aria-label')).toBe(`Remonter à ${RACINE_LABEL}`)
    fireEvent.click(bouton)
    expect(onSelect).toHaveBeenCalledWith(REGNE[0])
  })

  it('le nœud courant est ANNONCÉ dans la présentation repliée (un `aria-current` chacune)', () => {
    const { container } = render(<BreadcrumbTaxonomique segments={MOLLUSQUE} onSelect={() => {}} variant="etroit" />)
    const courantReplie = replie(container).querySelectorAll('[aria-current="page"]')
    expect(courantReplie).toHaveLength(1)
    expect(courantReplie[0].classList.contains('sr-only')).toBe(true)
    expect(container.querySelector('nav > ol')!.querySelectorAll('[aria-current="page"]')).toHaveLength(1)
  })

  it('⛔ hauteur portée par le `<nav>` et le bouton (`h-9`), jamais par leur contenu', () => {
    const { container } = render(<BreadcrumbTaxonomique segments={MOLLUSQUE} onSelect={() => {}} variant="etroit" />)
    expect(container.querySelector('nav')!.classList.contains('h-9')).toBe(true)
    expect(replie(container).querySelector('button')!.classList.contains('h-9')).toBe(true)
  })

  it('TÉMOIN NÉGATIF — `variant="large"` (défaut) : le rendu du gabarit large est celui d’avant', () => {
    // Le fil est AUSSI monté dans le header de la card de l'arbre du gabarit large : ni
    // présentation repliée, ni `h-9`, ni `max-sm:` n'y entrent (non-objectif de la story).
    for (const segments of [MOLLUSQUE, []]) {
      const { container, unmount } = render(<BreadcrumbTaxonomique segments={segments} onSelect={() => {}} />)
      expect(container.querySelector('nav')!.className).toBe('min-w-0 flex-1')
      expect(container.querySelectorAll('nav > div')).toHaveLength(0)
      expect(container.querySelectorAll('[aria-current="page"]')).toHaveLength(segments.length ? 1 : 0)
      const ol = container.querySelector('nav > ol')
      if (ol) expect(ol.className).toBe('flex items-center gap-1 overflow-x-auto whitespace-nowrap py-0.5 pr-1')
      unmount()
    }
  })

  it('la valve D6-bis nomme sa ligne de la liste fermée, sur la ligne du `max-sm:`', async () => {
    const { readFileSync } = await import('node:fs')
    const { resolve } = await import('node:path')
    const src = readFileSync(
      resolve(process.cwd(), 'src/components/especes/BreadcrumbTaxonomique.tsx'),
      'utf-8',
    )
    // Commentaires blanchis ligne à ligne (numérotation conservée), valve lue sur la ligne BRUTE.
    const { stripComments } = await import('@/test/stripComments')
    const brutes = src.split('\n')
    const lignes = stripComments(src)
      .split('\n')
      .map((code, i) => ({ code, brute: brutes[i] }))
      .filter((l) => /max-sm:/.test(l.code))
    expect(lignes.length).toBeGreaterThan(0)
    for (const l of lignes) expect(l.brute).toMatch(/d6-bis: fil-ariane-accueil-espece/)
  })
})
