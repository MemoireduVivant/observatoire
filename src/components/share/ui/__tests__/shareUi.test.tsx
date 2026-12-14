// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import ShareCopyButton from '../ShareCopyButton'
import ScopeSegmented from '../ScopeSegmented'
import Disclosure from '../Disclosure'
import TruncatedUrl from '../TruncatedUrl'

/**
 * Briques de style de l'onglet Partager (story 14-3, commit 2) — testées AVANT tout usage.
 *
 * Ce que ces tests protègent, au-delà du rendu : les règles de style du §4bis sont des DÉCISIONS
 * (vert uni et non gradient, une seule couleur active, assombrir et non opacifier). Sans filet,
 * elles se re-délavent au premier « petit ajustement ».
 */

const UI_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')

describe('ShareCopyButton (AC4, AC5, AC8)', () => {
  // AC8 (story 14-3) REVIRÉ 2026-07-19 par 14-10 : accent assumé sur segmented actif + Copier.
  // Ne pas re-basculer vers --color-primary — décision produit, pas un oubli.
  it('état normal : accent UNI + font-semibold, JAMAIS de gradient (14-10 AC1)', () => {
    render(<ShareCopyButton state="normal" onCopy={() => {}} />)
    const btn = screen.getByRole('button', { name: /copier le lien/i })
    expect(btn.className).toContain('bg-(--color-accent)')
    expect(btn.className).toContain('font-semibold')
    expect(btn.className).not.toContain('bg-gradient-primary')
  })

  // AC8 (story 14-3) REVIRÉ 2026-07-19 par 14-10 : le hover assombrit l'ACCENT via color-mix
  // (token accent PLAT, aucune nuance -950). Ne pas re-basculer vers --color-primary.
  it('état normal : hover ASSOMBRIT l’accent (color-mix), pas opacity-90 (14-10 AC1)', () => {
    render(<ShareCopyButton state="normal" onCopy={() => {}} />)
    const btn = screen.getByRole('button', { name: /copier le lien/i })
    expect(btn.className).toContain('hover:bg-[color-mix(in_srgb,var(--color-accent)_82%,black)]')
    expect(btn.className).not.toContain('hover:opacity-90')
  })

  it('état normal : focus-visible ring + active:scale (§4bis)', () => {
    render(<ShareCopyButton state="normal" onCopy={() => {}} />)
    const btn = screen.getByRole('button', { name: /copier le lien/i })
    expect(btn.className).toContain('focus-visible:ring-2')
    expect(btn.className).toContain('ring-(--color-primary-light)')
    expect(btn.className).toContain('active:scale-[0.98]')
  })

  it('état copied : « Copié » + bg secondary + texte primary-950', () => {
    render(<ShareCopyButton state="copied" onCopy={() => {}} />)
    const btn = screen.getByRole('button', { name: /copié/i })
    expect(btn.className).toContain('bg-(--color-secondary)')
    expect(btn.className).toContain('text-(--color-primary-950)')
  })

  it('état restale : « Lien modifié — recopier » en OUTLINE, et reste cliquable (AC4)', () => {
    const onCopy = vi.fn()
    render(<ShareCopyButton state="restale" onCopy={onCopy} />)
    const btn = screen.getByRole('button', { name: /lien modifié — recopier/i })
    expect(btn.className).toContain('bg-transparent')
    expect(btn.className).toContain('border-(--color-primary-200)')
    // Non bloquant : c'est une invitation, pas une garde.
    expect(btn).not.toBeDisabled()
    fireEvent.click(btn)
    expect(onCopy).toHaveBeenCalledTimes(1)
  })

  it('disabled (AC5) : ne déclenche pas la copie', () => {
    const onCopy = vi.fn()
    render(<ShareCopyButton state="normal" onCopy={onCopy} disabled busy />)
    const btn = screen.getByRole('button', { name: /copier le lien/i })
    expect(btn).toBeDisabled()
    fireEvent.click(btn)
    expect(onCopy).not.toHaveBeenCalled()
  })
})

describe('ScopeSegmented (AC7, AC8)', () => {
  const labels = { filtered: 'Vue filtrée', full: 'Fiche complète' }

  it('a11y : radiogroup + radio + aria-checked (docs/accessibility.md)', () => {
    render(<ScopeSegmented labels={labels} value="filtered" onChange={() => {}} />)
    expect(screen.getByRole('radiogroup')).toBeTruthy()
    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(2)
    expect(radios[0].getAttribute('aria-checked')).toBe('true')
    expect(radios[1].getAttribute('aria-checked')).toBe('false')
  })

  it('rend les libellés INJECTÉS — aucun libellé en dur (le foyer de la dette D7)', () => {
    render(<ScopeSegmented labels={labels} value="full" onChange={() => {}} />)
    expect(screen.getByRole('radio', { name: /vue filtrée/i })).toBeTruthy()
    expect(screen.getByRole('radio', { name: /fiche complète/i })).toBeTruthy()
    expect(screen.queryByText(/territoire/i)).toBeNull()
  })

  // AC8 (story 14-3) REVIRÉ 2026-07-19 par 14-10 : la pastille ACTIVE est en --color-accent
  // (une seule remplie à tout instant). Ne pas re-basculer vers --color-primary — décision
  // produit (AC3), pas un oubli. La neutralisation bi-teinte passe par la forme+le poids, pas
  // par la teinte.
  it('la pastille ACTIVE est en accent, pour les DEUX positions (14-10 AC3)', () => {
    const { rerender } = render(<ScopeSegmented labels={labels} value="filtered" onChange={() => {}} />)
    const activeFiltered = screen.getAllByRole('radio')[0].className
    rerender(<ScopeSegmented labels={labels} value="full" onChange={() => {}} />)
    const activeFull = screen.getAllByRole('radio')[1].className
    expect(activeFiltered).toContain('bg-(--color-accent)')
    expect(activeFull).toContain('bg-(--color-accent)')
    // Le revirement : la teinte active EST désormais l'accent (ex-interdit par AC8).
    expect(activeFiltered).not.toContain('bg-(--color-primary)')
    expect(activeFull).not.toContain('bg-(--color-primary)')
  })

  it('filteredDisabled : « vue filtrée » inerte (§4ter — pas de faux choix)', () => {
    const onChange = vi.fn()
    render(<ScopeSegmented labels={labels} value="full" onChange={onChange} filteredDisabled />)
    const filtered = screen.getAllByRole('radio')[0]
    expect(filtered).toBeDisabled()
    fireEvent.click(filtered)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('onChange remonte le mode cliqué', () => {
    const onChange = vi.fn()
    render(<ScopeSegmented labels={labels} value="filtered" onChange={onChange} />)
    fireEvent.click(screen.getAllByRole('radio')[1])
    expect(onChange).toHaveBeenCalledWith('full')
  })
})

describe('Disclosure (AC2, AC9)', () => {
  it('replié par défaut : le contenu est ABSENT DU DOM, pas masqué', () => {
    render(
      <Disclosure label="Options avancées">
        <p>contenu secret</p>
      </Disclosure>
    )
    expect(screen.queryByText('contenu secret')).toBeNull()
  })

  it('a11y : aria-expanded + aria-controls pointant la région révélée', () => {
    render(
      <Disclosure label="Options avancées">
        <p>contenu secret</p>
      </Disclosure>
    )
    const trigger = screen.getByRole('button', { name: /options avancées/i })
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    const region = document.getElementById(trigger.getAttribute('aria-controls')!)
    expect(region).toBeTruthy()
    expect(region!.textContent).toContain('contenu secret')
  })

  it('ouvre puis referme (démonte à nouveau)', () => {
    render(
      <Disclosure label="Plus d’options">
        <p>contenu secret</p>
      </Disclosure>
    )
    const trigger = screen.getByRole('button', { name: /plus d’options/i })
    fireEvent.click(trigger)
    expect(screen.getByText('contenu secret')).toBeTruthy()
    fireEvent.click(trigger)
    expect(screen.queryByText('contenu secret')).toBeNull()
  })

  it('rend la phrase-pont (hint) quand elle est fournie (§4ter)', () => {
    render(
      <Disclosure label="Intégrer sur un site web" hint="pour la personne qui gère votre site">
        <p>x</p>
      </Disclosure>
    )
    expect(screen.getByText(/pour la personne qui gère votre site/i)).toBeTruthy()
  })
})

describe('TruncatedUrl (AC9)', () => {
  it('1 ligne + ellipsis, jamais de break-all sur 6 lignes', () => {
    render(<TruncatedUrl value="https://obs.fr/territoire/com/80021?a=1" />)
    const el = screen.getByLabelText('Lien de partage')
    expect(el.className).toContain('truncate')
    expect(el.className).toContain('whitespace-nowrap')
    expect(el.className).not.toContain('break-all')
  })

  it('l’URL complète reste accessible via title', () => {
    const url = 'https://obs.fr/territoire/com/80021?meta=' + 'x'.repeat(300)
    render(<TruncatedUrl value={url} />)
    expect(screen.getByLabelText('Lien de partage').getAttribute('title')).toBe(url)
  })
})

/**
 * AC12 en miniature, appliqué à la couche briques : `share/ui/**` doit rester une couche de
 * PRÉSENTATION. Le jour où une brique lit le store, elle cesse d'être réutilisable par la fiche —
 * et le tronc redevient world-dépendant par la bande.
 */
describe('share/ui — zéro couplage store/URL (garde de couche)', () => {
  const files = readdirSync(UI_DIR).filter((f) => f.endsWith('.tsx'))

  it('il y a bien des briques à garder (la garde ne passe pas à vide)', () => {
    expect(files.length).toBeGreaterThan(0)
  })

  it.each(['useAppStore', 'urlUtils', 'territoireConfig'])(
    'aucune brique ne référence « %s »',
    (token) => {
      const hits = files.filter((f) => readFileSync(join(UI_DIR, f), 'utf-8').includes(token))
      expect(hits, `Briques couplées : ${hits.join(', ')}`).toEqual([])
    }
  )
})
