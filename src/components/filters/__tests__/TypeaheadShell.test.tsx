// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — primitives partagées du typeahead de filtre (story 18-39, AC6/AC7).
 *
 * `TypeaheadSearchInput` (champ loupe) + `TypeaheadHint` (invite 2 car.) + `TYPEAHEAD_MIN_CHARS` :
 * peau commune fiche↔territoire, SANS domaine (props pures + callbacks, décision D).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import TypeaheadSearchInput, {
  TypeaheadHint,
  TYPEAHEAD_HINT,
  TYPEAHEAD_MIN_CHARS,
} from '../TypeaheadShell'

describe('TypeaheadShell — primitives partagées (story 18-39)', () => {
  it('TYPEAHEAD_MIN_CHARS = 2 (seuil partagé fiche↔territoire)', () => {
    expect(TYPEAHEAD_MIN_CHARS).toBe(2)
  })

  it('TypeaheadHint rend le message d\'invite « 2 caractères »', () => {
    render(<TypeaheadHint />)
    expect(screen.getByText(TYPEAHEAD_HINT)).toBeInTheDocument()
    expect(screen.getByText(/Saisir au moins 2 caractères/i)).toBeInTheDocument()
  })

  // Montage avec des props PURES, AUCUN provider (store/route) — garde structurelle décision D.
  it('TypeaheadSearchInput forwarde les attributs a11y combobox + la saisie', () => {
    const onChange = vi.fn()
    render(
      <TypeaheadSearchInput
        role="combobox"
        aria-expanded={false}
        aria-controls="lb"
        aria-autocomplete="list"
        placeholder="Filtrer…"
        value=""
        onChange={onChange}
      />,
    )
    const input = screen.getByRole('combobox')
    expect(input).toHaveAttribute('aria-controls', 'lb')
    expect(input).toHaveAttribute('aria-autocomplete', 'list')
    expect(input).toHaveAttribute('placeholder', 'Filtrer…')
    fireEvent.change(input, { target: { value: 'ab' } })
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('TypeaheadSearchInput rend le bouton effacer SSI onClear fourni (nom accessible + clic)', () => {
    const onClear = vi.fn()
    const { rerender } = render(
      <TypeaheadSearchInput value="" onChange={() => {}} placeholder="x" />,
    )
    expect(screen.queryByRole('button')).not.toBeInTheDocument()

    rerender(
      <TypeaheadSearchInput
        value="ab"
        onChange={() => {}}
        placeholder="x"
        onClear={onClear}
        clearLabel="Effacer la recherche"
      />,
    )
    const clear = screen.getByRole('button', { name: 'Effacer la recherche' })
    fireEvent.click(clear)
    expect(onClear).toHaveBeenCalledTimes(1)
  })

  // story `backlog-typeahead-croix-relative` (AC1) — la croix est `absolute` et le reste : un
  // `relative` cumulé l'emporte (émis après par Tailwind) et la fait tomber sous le champ.
  it('le bouton effacer ne porte qu\'un seul utilitaire de position, et garde sa cible 44 px', () => {
    render(
      <TypeaheadSearchInput value="ab" onChange={() => {}} onClear={() => {}} clearLabel="Effacer" />,
    )
    const jetons = screen.getByRole('button', { name: 'Effacer' }).className.split(/\s+/)
    const positions = jetons.filter((c) => ['static', 'relative', 'absolute', 'fixed', 'sticky'].includes(c))
    expect(positions).toEqual(['absolute'])
    expect(jetons).toContain('after:h-11')
    expect(jetons).toContain('after:w-11')
  })

  // décision D (AC6) — garde DOMAINE par lecture des IMPORTS : aucun store, aucune route /api/*,
  // aucun taxonStatsQueries. Complète le montage props-pures (le composant n'a besoin d'aucun
  // contexte applicatif). Cible les lignes `import` pour ignorer les mentions en commentaire.
  it('garde domaine : aucune dépendance store / route / queries (imports)', () => {
    const src = readFileSync(join(process.cwd(), 'src/components/filters/TypeaheadShell.tsx'), 'utf8')
    const imports = src.split('\n').filter((l) => /^\s*import\b/.test(l)).join('\n')
    expect(imports).not.toMatch(/\/store\/|\/api\/|taxonStatsQueries|useAppStore|useFicheFilters/)
  })
})
