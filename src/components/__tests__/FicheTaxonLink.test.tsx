// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC11 — composant FicheTaxonLink (Story 8-2).
 * 11 cas : href, fromHref, cdRef string/number, aria-label,
 * aria-hidden icône, target absent, variants, stopPropagation, className.
 */
import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

vi.mock('lucide-react', () => ({
  FileText: ({ size, ...rest }: { size?: number } & Record<string, unknown>) => (
    <span data-testid="icon-file-text" data-size={size} {...rest} />
  ),
  ChevronRight: ({ size, ...rest }: { size?: number } & Record<string, unknown>) => (
    <span data-testid="icon-chevron-right" data-size={size} {...rest} />
  ),
}))

import { FicheTaxonLink } from '../FicheTaxonLink'
import { CIBLE_TACTILE_ISOLEE } from '@/lib/responsive/touchTargets'

describe('FicheTaxonLink', () => {
  // Test 1 — href de base sans fromHref
  it('rend un <a href="/espece/60630"> sans fromHref', () => {
    render(<FicheTaxonLink cdRef={60630} ariaLabel="Ouvrir la fiche de Lutra lutra" />)
    const link = screen.getByRole('link')
    expect(link.getAttribute('href')).toBe('/espece/60630')
  })

  // Test 2 — fromHref encodé avec encodeURIComponent
  it('encode fromHref en ?from=%2F... via encodeURIComponent', () => {
    render(
      <FicheTaxonLink
        cdRef={60630}
        ariaLabel="Ouvrir la fiche"
        fromHref="/territoire/com/80021"
      />
    )
    const link = screen.getByRole('link')
    expect(link.getAttribute('href')).toBe(
      '/espece/60630?from=%2Fterritoire%2Fcom%2F80021'
    )
  })

  // Test 3 — cdRef string accepté sans double-encoding
  it('accepte cdRef string sans NaN ni double-encoding', () => {
    render(<FicheTaxonLink cdRef="60585" ariaLabel="Fiche" />)
    const link = screen.getByRole('link')
    expect(link.getAttribute('href')).toBe('/espece/60585')
  })

  // Test 4 — aria-label posé sur le lien
  it('pose aria-label sur le <a>', () => {
    render(
      <FicheTaxonLink cdRef={60630} ariaLabel="Ouvrir la fiche de Lutra lutra" />
    )
    const link = screen.getByRole('link', { name: 'Ouvrir la fiche de Lutra lutra' })
    expect(link).toBeTruthy()
  })

  // Test 5 — icône FileText avec aria-hidden
  it('rend l\'icône FileText avec aria-hidden="true"', () => {
    render(<FicheTaxonLink cdRef={60630} ariaLabel="Fiche" />)
    const icon = screen.getByTestId('icon-file-text')
    expect(icon.getAttribute('aria-hidden')).toBe('true')
  })

  // Test 6 — pas de target="_blank" (lien interne)
  it('n\'a pas de target="_blank"', () => {
    render(<FicheTaxonLink cdRef={60630} ariaLabel="Fiche" />)
    const link = screen.getByRole('link')
    expect(link.getAttribute('target')).toBeNull()
  })

  /**
   * Test 7 — variant « icon » (défaut) : cible tactile.
   *
   * ⚠️ **AMENDÉ CONSCIEMMENT par 28-1.6 (V2, D8) : `w-9 h-9` (36 px) → `min-w-11 min-h-11`
   * (44 px).** Ce n'est pas un contournement de verrou, c'est un relèvement assumé, et la
   * distinction compte : le test d'origine se disait « cible tactile WCAG » **sans nommer de
   * niveau**, ce qui laissait croire à une conformité que 36 px n'atteint pas. 36 px ne
   * satisfait que WCAG 2.5.8 (AA, 24 px) ; la règle de l'Epic est **2.5.5 (AAA, 44 × 44) pour
   * tout contrôle ISOLÉ**, et ce lien en est un — il vit seul en bout de ligne de tableau.
   *
   * ⛔ À ne pas confondre avec les DEUX exceptions qui, elles, ne bougent pas :
   * `PiluleStatutCarte` (44 × 24) et `AxeSwitch` (36) sont des arbitrages écrits, membres de la
   * catégorie « rangée dense », et leurs tests restent tels quels.
   *
   * La classe vient de la constante partagée : un littéral recopié ici la ferait diverger au
   * premier ajustement du vocabulaire.
   */
  it('variant icon : applique la cible tactile ISOLÉE (44 px, WCAG 2.5.5)', () => {
    render(<FicheTaxonLink cdRef={60630} ariaLabel="Fiche" variant="icon" />)
    const link = screen.getByRole('link')
    for (const classe of CIBLE_TACTILE_ISOLEE.split(' ')) {
      expect(link.className).toContain(classe)
    }
    expect(link.className).toContain('inline-flex')
    // ⛔ L'ancienne valeur ne doit pas revenir par un `className` de call-site.
    expect(link.className).not.toContain('w-9')
  })

  // Test 8 — variant "inline" : ce qui le distingue est sa MARGE, plus sa taille.
  //
  // ⚠️ Le titre d'origine (« applique classes plus petites, pas w-9 ») est devenu FAUX en
  // 28-1.6 : les deux variants portent désormais la même cible tactile de 44 px, parce
  // qu'un contrôle isolé l'est quel que soit son variant. L'assertion `not.toContain('w-9')`
  // restait verte — `min-w-11` ne contient pas `w-9` — tout en ne distinguant plus rien :
  // une tautologie résiduelle, relevée en revue. On teste ce qui différencie réellement les
  // deux variants, et on verrouille ce qui ne doit PAS différer.
  it('variant inline : porte sa marge de flux `ml-2` et la MÊME cible tactile que `icon`', () => {
    render(<FicheTaxonLink cdRef={60630} ariaLabel="Fiche" variant="inline" />)
    const link = screen.getByRole('link')
    expect(link.className).toContain('ml-2')
    // La cible ne dépend pas du variant : elle dépend de l'isolement du contrôle.
    expect(link.className).toContain('min-w-11')
    expect(link.className).toContain('min-h-11')
    // ⛔ Et il ne se donne PAS la boîte fixe du variant `icon` : `w-9 h-9` imposerait une
    // taille là où le flux de texte doit pouvoir grandir.
    expect(link.className).not.toContain('w-9 h-9')
  })

  // Test 9 — stopPropagation=true (défaut) : e.stopPropagation() appelé au clic
  it('stopPropagation=true : e.stopPropagation() appelé au clic', () => {
    const parentClick = vi.fn()
    render(
      <div onClick={parentClick}>
        <FicheTaxonLink cdRef={60630} ariaLabel="Fiche" stopPropagation={true} />
      </div>
    )
    fireEvent.click(screen.getByRole('link'))
    expect(parentClick).not.toHaveBeenCalled()
  })

  // Test 10 — stopPropagation=false : le parent reçoit l'événement
  it('stopPropagation=false : le handler parent s\'exécute aussi', () => {
    const parentClick = vi.fn()
    render(
      <div onClick={parentClick}>
        <FicheTaxonLink cdRef={60630} ariaLabel="Fiche" stopPropagation={false} />
      </div>
    )
    fireEvent.click(screen.getByRole('link'))
    expect(parentClick).toHaveBeenCalledTimes(1)
  })

  // Test 11 — className additionnelle mergée en dernier
  it('className additionnelle est ajoutée aux classes existantes', () => {
    render(<FicheTaxonLink cdRef={60630} ariaLabel="Fiche" className="extra-class" />)
    const link = screen.getByRole('link')
    expect(link.className).toContain('extra-class')
    expect(link.className).toContain('inline-flex')
  })

  // Test 12 — variant "row-action" : data-variant posé, classes icon identiques, icône size=16.
  // ⚠️ AMENDÉ CONSCIEMMENT par 28-1.6, pour la MÊME raison que le test 7 et par nécessité : les
  // deux variants partagent le `return` final du composant, donc une seule boîte. Les laisser
  // diverger était impossible ; les laisser à 36 px aurait annulé le relèvement pour le variant
  // le plus DENSÉMENT rendu des deux (une icône par ligne de tableau d'espèces).
  it('variant row-action : data-variant posé, cible tactile ISOLÉE (44 px), icône size=16', () => {
    render(<FicheTaxonLink cdRef={60630} ariaLabel="Fiche" variant="row-action" />)
    const link = screen.getByRole('link')
    expect(link.getAttribute('data-variant')).toBe('row-action')
    for (const classe of CIBLE_TACTILE_ISOLEE.split(' ')) {
      expect(link.className).toContain(classe)
    }
    const icon = screen.getByTestId('icon-file-text')
    expect(icon.getAttribute('data-size')).toBe('16')
  })

  // Test 13 — variant "card-fiche" non sélectionné : boîte gradient (style territoire),
  // SVG document (pas FileText), gradient id unique par cd_ref, href préservé.
  it('variant card-fiche (non sélectionné) : boîte bg-gray-100, SVG gradient, href OK', () => {
    const { container } = render(
      <FicheTaxonLink cdRef={60630} ariaLabel="Fiche" variant="card-fiche" />
    )
    const link = screen.getByRole('link')
    expect(link.getAttribute('data-variant')).toBe('card-fiche')
    expect(link.getAttribute('href')).toBe('/espece/60630')
    expect(link.className).toContain('bg-gray-100')
    expect(link.className).toContain('rounded-lg')
    // Pas l'icône lucide FileText : c'est le SVG document inline (style territoire).
    expect(screen.queryByTestId('icon-file-text')).toBeNull()
    // Gradient unique par cd_ref (id stable pour le <defs>).
    expect(container.querySelector('#gradient-espece-fiche-60630')).toBeTruthy()
  })

  // Test 14 — variant "card-fiche" sélectionné : boîte bg-white/20, stroke blanc (pas de gradient).
  it('variant card-fiche (sélectionné) : boîte bg-white/20, stroke blanc, aucun gradient', () => {
    const { container } = render(
      <FicheTaxonLink cdRef={60630} ariaLabel="Fiche" variant="card-fiche" selected />
    )
    const link = screen.getByRole('link')
    expect(link.className).toContain('bg-white/20')
    expect(link.className).not.toContain('bg-gray-100')
    // Sélectionné → pas de <defs>/gradient : stroke blanc en dur.
    expect(container.querySelector('#gradient-espece-fiche-60630')).toBeNull()
  })

  // Test 15 — variant "card-fiche" : className additionnelle (ex. pointer-events-auto) mergée.
  it('variant card-fiche : className additionnelle mergée (pointer-events-auto)', () => {
    render(
      <FicheTaxonLink
        cdRef={60630}
        ariaLabel="Fiche"
        variant="card-fiche"
        className="pointer-events-auto"
      />
    )
    expect(screen.getByRole('link').className).toContain('pointer-events-auto')
  })

  // ─────── Story 18-24 — variante "legend" (texte cliquable de la légende carrousel) ───────

  // Test 16 — variant "legend" : rend children + chevron, href canonique préservé.
  it('variant legend : rend children + chevron aria-hidden, href /espece/[cd_ref]', () => {
    render(
      <FicheTaxonLink cdRef={1882} ariaLabel="Voir la fiche de Pisaure admirable" variant="legend">
        <span>Pisaure admirable</span>
      </FicheTaxonLink>
    )
    const link = screen.getByRole('link', { name: 'Voir la fiche de Pisaure admirable' })
    expect(link.getAttribute('href')).toBe('/espece/1882')
    expect(link.getAttribute('data-variant')).toBe('legend')
    expect(screen.getByText('Pisaure admirable')).toBeInTheDocument()
    const chevron = screen.getByTestId('icon-chevron-right')
    expect(chevron.getAttribute('aria-hidden')).toBe('true')
    // Pas l'icône FileText des variantes iconiques.
    expect(screen.queryByTestId('icon-file-text')).toBeNull()
  })

  // Test 17 — variant "legend" : style lien --color-primary (parité visuelle légende).
  it('variant legend : applique la couleur --color-primary', () => {
    render(
      <FicheTaxonLink cdRef={1882} ariaLabel="Fiche" variant="legend">
        <span>Texte</span>
      </FicheTaxonLink>
    )
    expect(screen.getByRole('link').className).toContain('--color-primary')
  })

  // Test 18 — variant "legend" : fromHref encodé (contrat ?from= verrouillé E2E préservé).
  it('variant legend : préserve ?from= encodé', () => {
    render(
      <FicheTaxonLink
        cdRef={1882}
        ariaLabel="Fiche"
        variant="legend"
        fromHref="/taxon/famille/184379"
      >
        <span>Texte</span>
      </FicheTaxonLink>
    )
    expect(screen.getByRole('link').getAttribute('href')).toBe(
      '/espece/1882?from=%2Ftaxon%2Ffamille%2F184379'
    )
  })
})
