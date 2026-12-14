// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `PilulesSection` (story `backlog-sommaire-12`, AC7) : la rangée de pilules d'une section, partagée
 * avec la story 13a. Composant sans décision : il rend ce qu'on lui donne et appelle la bascule.
 */
import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { stripComments } from '@/test/stripComments'
import PilulesSection from '../PilulesSection'
import { RangsDegradeProvider } from '@/contexts/RangsDegradeContext'
import { fondDuRang, rangsDuDegrade } from '@/lib/charts/degradeDesStatistiques'

afterEach(cleanup)

/** Le texte de la pilule hors des enfants `aria-hidden` : ce qu'un lecteur d'écran en lit. */
const nomVisible = (b: Element) => [...b.children].filter((e) => e.getAttribute('aria-hidden') !== 'true').map((e) => e.textContent).join('')

const PILULES = [
  { cle: 'groupes', libelle: 'Groupes observés', active: true },
  { cle: 'phenologie', libelle: 'Saisonnalité', active: false },
]

describe('PilulesSection', () => {
  it('un groupe nommé par la section, une pilule par entrée, dans l’ordre reçu', () => {
    render(<PilulesSection titre="Ce qui vit ici" pilules={PILULES} onBasculer={vi.fn()} />)
    const groupe = screen.getByRole('group', { name: 'Statistiques de la section Ce qui vit ici' })
    // Story `backlog-sommaire-17` : le nom, pas le texte (la pilule masquée porte un « + » `aria-hidden`).
    expect([...groupe.querySelectorAll('button')].map((b) => nomVisible(b))).toEqual(['Groupes observés', 'Saisonnalité'])
  })

  it('`aria-pressed` porte l’état ; le nom est le libellé seul', () => {
    render(<PilulesSection titre="S" pilules={PILULES} onBasculer={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Groupes observés' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Saisonnalité' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('un libellé vide (surcharge admin à « ») garde un nom accessible', () => {
    render(<PilulesSection titre="S" pilules={[{ cle: 'groupes', libelle: '  ', active: false }]} onBasculer={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Statistique sans titre' })).toBeTruthy()
  })

  it('un clic, un appel de la bascule avec la clé', () => {
    const onBasculer = vi.fn()
    render(<PilulesSection titre="S" pilules={PILULES} onBasculer={onBasculer} />)
    fireEvent.click(screen.getByRole('button', { name: 'Saisonnalité' }))
    expect(onBasculer).toHaveBeenCalledTimes(1)
    expect(onBasculer).toHaveBeenCalledWith('phenologie')
  })

  it('aucune pilule : rien n’est rendu, pas même un groupe vide', () => {
    const { container } = render(<PilulesSection titre="S" pilules={[]} onBasculer={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('n’importe aucun store et n’émet aucune mesure d’audience (un seul `stat_toggle`, celui du store)', () => {
    const src = stripComments(readFileSync(join(__dirname, '..', 'PilulesSection.tsx'), 'utf8'))
    expect(src).not.toMatch(/@\/store\/|useAppStore|useFicheStore/)
    expect(src).not.toMatch(/\btrack\(/)
  })
})

/**
 * Story `backlog-sommaire-17` (D-S32, D-S33, D17-3 à D17-5) : l'ancien dessin des cases, le « + » de
 * la pilule masquée, le fond du dégradé à son rang (lu dans le contexte de l'hôte), les hauteurs et
 * l'anneau. jsdom n'applique ni les classes ni l'anneau : classes et style en ligne ici, mesures en
 * E2E (`e2e/preview/pilules-et-pied-sommaire-17.spec.ts`).
 */
describe('backlog-sommaire-17 : la pilule à l’ancien dessin', () => {
  const classes = (b: Element) => (b.getAttribute('class') ?? '').split(/\s+/)
  const RANGS = rangsDuDegrade(['autre', 'groupes', 'encore'])
  const avecRangs = (ui: React.ReactElement) => <RangsDegradeProvider value={RANGS}>{ui}</RangsDegradeProvider>

  it('AC3 : la pilule affichée, au dégradé de son rang, opaque, texte `--color-on-degrade`, sans icône ni « + » ni numéro', () => {
    render(avecRangs(<PilulesSection titre="S" pilules={PILULES} onBasculer={vi.fn()} />))
    const b = screen.getByRole('button', { name: 'Groupes observés' })
    expect(b.getAttribute('aria-pressed')).toBe('true')
    for (const c of ['rounded-lg', 'border-white/30', 'px-2', 'py-1', 'text-xs', 'font-medium', 'text-(--color-on-degrade)']) expect(classes(b)).toContain(c)
    for (const c of ['text-white', 'rounded-full', 'sommaire-pilule']) expect(classes(b)).not.toContain(c)
    expect(b.style.background).toBe(fondDuRang(RANGS.get('groupes')))
    expect(b.style.background).toBe(fondDuRang({ index: 1, total: 3 }))
    expect(b.style.opacity).toBe('')
    expect(b.querySelector('svg')).toBeNull()
    expect(b.querySelector('button')).toBeNull()
    expect(b.textContent).toBe('Groupes observés')
    expect(b.textContent).not.toMatch(/\d/)
  })

  it('AC4 : la pilule masquée, grise, texte blanc, « + » `aria-hidden` avant le libellé', () => {
    render(avecRangs(<PilulesSection titre="S" pilules={PILULES} onBasculer={vi.fn()} />))
    const b = screen.getByRole('button', { name: 'Saisonnalité' })
    expect(b.getAttribute('aria-pressed')).toBe('false')
    expect(b.style.background).toBe('var(--color-stat-inactive)')
    expect(classes(b)).toContain('text-white')
    const [premier, second] = [...b.children]
    expect(premier.getAttribute('aria-hidden')).toBe('true')
    expect(premier.textContent).toBe('+')
    expect(second.textContent).toBe('Saisonnalité')
    expect(b.querySelector('svg')).toBeNull()
    // Le survol de la case, sans `transition-all` (le même nœud bascule : fond et anneau animés).
    expect(classes(b)).toEqual(expect.arrayContaining(['hover:shadow-md', 'hover:scale-105', 'transition-[box-shadow,scale]']))
    expect(classes(b)).not.toContain('transition-all')
  })

  it('AC2 : sans contexte, une pilule enfoncée prend le milieu du dégradé ; avec, son rang', () => {
    const { unmount } = render(<PilulesSection titre="S" pilules={PILULES} onBasculer={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Groupes observés' }).style.background).toBe(fondDuRang(undefined))
    unmount()
    // En tête de trois : 100 % de primaire, loin du milieu (un rang au milieu rendrait la même chaîne).
    const enTete = rangsDuDegrade(['groupes', 'autre', 'encore'])
    render(<RangsDegradeProvider value={enTete}><PilulesSection titre="S" pilules={PILULES} onBasculer={vi.fn()} /></RangsDegradeProvider>)
    const b = screen.getByRole('button', { name: 'Groupes observés' })
    expect(b.style.background).toBe(fondDuRang({ index: 0, total: 3 }))
    expect(b.style.background).not.toBe(fondDuRang(undefined))
  })

  it('AC5 : après un clic, le même nœud, `aria-pressed` basculé, le focus resté, le nom inchangé (« + » exclu)', () => {
    function Hote() {
      const [actives, setActives] = React.useState<ReadonlySet<string>>(new Set(['groupes']))
      const basculer = (cle: string) =>
        setActives((a) => {
          const n = new Set(a)
          if (n.has(cle)) n.delete(cle)
          else n.add(cle)
          return n
        })
      return avecRangs(<PilulesSection titre="S" pilules={PILULES.map((p) => ({ ...p, active: actives.has(p.cle) }))} onBasculer={basculer} />)
    }
    render(<Hote />)
    const avant = screen.getByRole('button', { name: 'Groupes observés' })
    avant.focus()
    fireEvent.click(avant)
    const apres = screen.getByRole('button', { name: 'Groupes observés' })
    expect(apres).toBe(avant)
    expect(apres.getAttribute('aria-pressed')).toBe('false')
    expect(document.activeElement).toBe(apres)
    expect(apres.textContent).toBe('+Groupes observés')
    expect(apres.style.background).toBe('var(--color-stat-inactive)')
    fireEvent.click(apres)
    expect(screen.getByRole('button', { name: 'Groupes observés' })).toBe(avant)
    expect(avant.getAttribute('aria-pressed')).toBe('true')
    expect(avant.textContent).toBe('Groupes observés')
  })

  it('AC6 : 36 px sous 1024 px, 28 px au-dessus (`min-h-9 lg:min-h-7`), plus de 44 px', () => {
    render(<PilulesSection titre="S" pilules={PILULES} onBasculer={vi.fn()} />)
    for (const b of screen.getAllByTestId('sommaire-pilule')) {
      expect(classes(b)).toEqual(expect.arrayContaining(['min-h-9', 'lg:min-h-7']))
      expect(classes(b)).not.toContain('min-h-11')
    }
  })

  it('AC7 : l’anneau de 2 px lit `--pilule-accent`, puis le jeton du sommaire', () => {
    render(<PilulesSection titre="S" pilules={PILULES} onBasculer={vi.fn()} />)
    for (const b of screen.getAllByTestId('sommaire-pilule')) {
      expect(classes(b)).toEqual(
        expect.arrayContaining(['focus-visible:outline-2', 'focus-visible:outline-offset-2', 'focus-visible:outline-[color:var(--pilule-accent,var(--color-toc-accent))]']),
      )
    }
  })

  it('aucune icône de `lucide-react` : le « + » est un caractère, pas une icône', () => {
    const src = stripComments(readFileSync(join(__dirname, '..', 'PilulesSection.tsx'), 'utf8'))
    expect(src).not.toMatch(/lucide-react/)
  })
})
