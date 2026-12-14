// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-5-contenant-bandeau` : le contenant du bandeau latéral (AC5, AC6, AC8) et
 * la tête en colonne (D5-2). jsdom n'applique pas les classes : la visibilité par gabarit et la
 * colonne unique sont prouvées par `e2e/preview/bandeau-lateral-bandeau-5.spec.ts`.
 */
import React, { useState } from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import MiseEnPageLaterale from '../MiseEnPageLaterale'
import { EcranSuivant, useEcranSuivant } from '@/components/filters/FeuilleEcranSuivant'
import { FicheTete } from '@/components/fiche-taxon/FicheShell'
import { installerFauxCloseWatcher, type FauxCloseWatcher } from '@/test/fauxCloseWatcher'

afterEach(() => cleanup())

const Tete = () => <header data-testid="tete"><h1>Amiens</h1><button type="button">Partager</button></header>

function Outils() {
  const [ouvert, setOuvert] = useState(false)
  return (
    <div>
      <button type="button" onClick={() => setOuvert(true)}>Modifier les filtres</button>
      {ouvert && (
        <EcranSuivant titre="Filtres" onRetour={() => setOuvert(false)} testId="ecran-filtres">
          <CompteLu />
          <button type="button">Famille : Toutes</button>
        </EcranSuivant>
      )}
    </div>
  )
}

function CompteLu() {
  return <p data-testid="compte-lu">{useEcranSuivant()?.compte ?? 'aucun'}</p>
}

describe('MiseEnPageLaterale inactive (AC5)', () => {
  it('rend la tête puis le contenu, rien d’autre : le DOM d’avant la story', () => {
    const avec = renderToStaticMarkup(
      <main>
        <MiseEnPageLaterale actif={false} tete={<Tete />} sousLaTete={<p>Diffusion</p>} outils={<Outils />}>
          <section>Graphiques</section>
        </MiseEnPageLaterale>
      </main>,
    )
    const sans = renderToStaticMarkup(
      <main>
        <Tete />
        <section>Graphiques</section>
      </main>,
    )
    expect(avec).toBe(sans)
  })
})

describe('MiseEnPageLaterale active (AC6)', () => {
  it('la rangée, le bandeau latéral (tête, sous la tête, outils), la colonne des graphiques', () => {
    const { container } = render(
      <MiseEnPageLaterale actif tete={<Tete />} sousLaTete={<p>Diffusion</p>} outils={<p>Sommaire</p>}>
        <section>Graphiques</section>
      </MiseEnPageLaterale>,
    )
    const rangee = container.querySelector('[data-mise-en-page-laterale]')!
    const bandeau = rangee.querySelector('[data-bandeau-lateral]')!
    const colonne = rangee.querySelector('[data-une-colonne]')!
    expect(rangee.children[0]).toBe(bandeau)
    expect(rangee.children[1]).toBe(colonne)
    expect(bandeau.textContent).toBe('AmiensPartagerDiffusionSommaire')
    expect(colonne.textContent).toBe('Graphiques')
    // Le bloc des outils n'existe qu'à partir de 1024 px, et ne s'imprime pas.
    const outils = bandeau.querySelector('[data-bandeau-lateral-outils]')!
    expect(outils.className).toContain('max-lg:hidden')
    expect(outils.hasAttribute('data-print-hide')).toBe(true)
  })

  it('sous 1024 px, la rangée, le bandeau latéral, son défileur, le premier niveau et la colonne sont en display: contents', () => {
    const { container } = render(
      <MiseEnPageLaterale actif tete={<Tete />}>
        <section>Graphiques</section>
      </MiseEnPageLaterale>,
    )
    for (const sel of ['[data-mise-en-page-laterale]', '[data-bandeau-lateral]', '[data-bandeau-lateral-defilement]', '[data-testid="feuille-premier-niveau"]', '[data-une-colonne]']) {
      expect(container.querySelector(sel)!.className.split(' ')).toContain('max-lg:contents')
    }
    // L'emplacement vide ne doit pas devenir un cadre de la pile (un écart de plus).
    expect(container.querySelector('[data-testid="feuille-ecran-suivant-emplacement"]')!.className).toBe('max-lg:hidden')
  })

  // Story `backlog-bandeau-9` (AC1, D9-1) : la colonne des graphiques est le conteneur NOMMÉ
  // `colonne`, à partir de 1024 px seulement (sous 1024 px elle n'a pas de boîte). La règle
  // `@container colonne` de `globals.css` la lit ; jsdom ne l'applique pas (E2E de la story).
  it('la colonne des graphiques est le conteneur nommé `colonne`, préfixé `lg:`', () => {
    const { container } = render(
      <MiseEnPageLaterale actif tete={<Tete />}>
        <section>Graphiques</section>
      </MiseEnPageLaterale>,
    )
    const classes = container.querySelector('[data-une-colonne]')!.className.split(' ')
    expect(classes).toContain('lg:@container/colonne')
    expect(classes.filter((c) => c.includes('@container'))).toEqual(['lg:@container/colonne'])
  })

  it('à partir de 1024 px : colonne collante de 320 px, un seul défileur, jamais fixed', () => {
    const { container } = render(
      <MiseEnPageLaterale actif tete={<Tete />}>
        <section />
      </MiseEnPageLaterale>,
    )
    const bandeau = container.querySelector('[data-bandeau-lateral]')!.className
    expect(bandeau).toContain('lg:sticky')
    expect(bandeau).toContain('lg:w-80')
    expect(bandeau).toContain('env(safe-area-inset-top)')
    expect(bandeau).not.toMatch(/\bfixed\b/)
    expect(container.querySelector('[data-bandeau-lateral-defilement]')!.className).toContain('lg:overflow-y-auto')
  })
})

describe('l’écran « Filtres » dans le bandeau latéral (AC8, D5-5)', () => {
  let faux: FauxCloseWatcher | null = null
  afterEach(() => {
    faux?.desinstaller()
    faux = null
  })

  function monter(compte: string | null = '47 003 observations') {
    return render(
      <MiseEnPageLaterale actif tete={<Tete />} outils={<Outils />} compte={compte}>
        <section>Graphiques</section>
      </MiseEnPageLaterale>,
    )
  }

  it('s’ouvre dans le bandeau latéral, rend la tête inerte, reprend le nombre, et Retour rend le focus', () => {
    const { container } = monter()
    const modifier = screen.getByRole('button', { name: 'Modifier les filtres' })
    modifier.focus()
    fireEvent.click(modifier)
    const ecran = screen.getByTestId('ecran-filtres')
    expect(container.querySelector('[data-bandeau-lateral]')!.contains(ecran)).toBe(true)
    expect(container.querySelector('[data-une-colonne]')!.contains(ecran)).toBe(false)
    expect(document.activeElement).toBe(ecran)
    expect(container.querySelector('[data-testid="feuille-premier-niveau"]')!.hasAttribute('inert')).toBe(true)
    expect(screen.getByTestId('tete').closest('[inert]')).not.toBeNull()
    expect(screen.getByTestId('compte-lu').textContent).toBe('47 003 observations')
    // Non modal : ni dialogue, ni FocusLock, la colonne des graphiques reste active.
    expect(container.querySelector('[role="dialog"]')).toBeNull()
    expect(container.querySelector('[data-une-colonne]')!.closest('[inert]')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /retour/i }))
    expect(screen.queryByTestId('ecran-filtres')).toBeNull()
    expect(container.querySelector('[data-testid="feuille-premier-niveau"]')!.hasAttribute('inert')).toBe(false)
    expect(document.activeElement).toBe(modifier)
  })

  it('sans nombre (fiche) : « Retour » nu, jamais un 0', () => {
    monter(null)
    fireEvent.click(screen.getByRole('button', { name: 'Modifier les filtres' }))
    expect(screen.getByTestId('compte-lu').textContent).toBe('aucun')
  })

  it('Escape de repli (Safari, sans CloseWatcher) sur le bandeau latéral : ferme l’écran, un niveau', () => {
    monter()
    fireEvent.click(screen.getByRole('button', { name: 'Modifier les filtres' }))
    fireEvent.keyDown(screen.getByTestId('ecran-filtres'), { key: 'Escape' })
    expect(screen.queryByTestId('ecran-filtres')).toBeNull()
    // Plus rien à dépiler : une seconde frappe ne fait rien (et ne lève rien).
    fireEvent.keyDown(screen.getByRole('button', { name: 'Modifier les filtres' }), { key: 'Escape' })
    expect(screen.getByRole('button', { name: 'Modifier les filtres' })).toBeTruthy()
  })

  it('avec CloseWatcher : le retour d’Android ferme l’écran, l’écouteur de repli se tait', () => {
    faux = installerFauxCloseWatcher()
    monter()
    fireEvent.click(screen.getByRole('button', { name: 'Modifier les filtres' }))
    expect(faux.vivants.length).toBe(1)
    act(() => faux!.demanderFermeture())
    expect(screen.queryByTestId('ecran-filtres')).toBeNull()
  })

  it('Escape hors du bandeau latéral ne ferme pas l’écran (jamais un écouteur sur document)', () => {
    monter()
    fireEvent.click(screen.getByRole('button', { name: 'Modifier les filtres' }))
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.getByTestId('ecran-filtres')).toBeTruthy()
  })
})

describe('FicheTete en colonne (D5-2)', () => {
  const props = { retour: <button type="button">Retour</button>, titre: <h1>Amiens</h1>, actions: <button type="button">Partager</button>, chiffres: <div data-testid="chiffres" /> }

  it('sans colonne : inchangée (les classes de rangée et les segments de mobile-9)', () => {
    const { container } = render(<FicheTete {...props} />)
    const racine = container.querySelector('[data-tete-fiche]')!
    expect(racine.className).toContain('lg:flex-row')
    expect(container.querySelectorAll('[data-cadre-tete]').length).toBe(3)
    expect(container.querySelector('[data-groupe-tete]')!.className).toContain('lg:contents')
  })

  it('en colonne : la forme de petit gabarit à toutes les largeurs, un seul data-tete-fiche, aucun segment', () => {
    const { container } = render(<FicheTete {...props} colonne />)
    const racine = container.querySelector('[data-tete-fiche]')!
    expect(container.querySelectorAll('[data-tete-fiche]').length).toBe(1)
    expect(racine.hasAttribute('data-tete-colonne')).toBe(true)
    expect(racine.className).not.toMatch(/\b(lg|sm):/)
    expect(racine.innerHTML).not.toMatch(/\b(lg|sm):/)
    expect(container.querySelectorAll('[data-cadre-tete]').length).toBe(0)
    // Sans `data-groupe-tete` : la règle qui retire ses pseudo-éléments à 1024 px ne le vise pas.
    expect(container.querySelector('[data-groupe-tete]')).toBeNull()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Amiens')
    expect(screen.getByTestId('chiffres')).toBeTruthy()
  })
})

describe('MiseEnPageLaterale.tsx, contenant sans store (AC5)', () => {
  const fichier = 'src/components/navigation/MiseEnPageLaterale.tsx'
  const src = readFileSync(join(process.cwd(), fichier), 'utf8')
  it.each([
    ['useAppStore', /\buseAppStore\b/],
    ['useFicheFilters', /\buseFicheFilters\b/],
    ['un import de store', /@\/store\/|from\s+['"][^'"]*\/store(?:\/|['"])/],
    ['une clé admin', /admin_config|getAdminConfig|useAdmin\w*/],
    ['un gabarit', /useGabarit|useMediaQuery|useIsMobile|matchMedia/],
  ])('ne référence pas %s', (_label, re) => {
    expect(re.test(src)).toBe(false)
  })
})
