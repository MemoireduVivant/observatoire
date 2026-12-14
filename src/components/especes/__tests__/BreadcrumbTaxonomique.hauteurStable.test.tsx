// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-11sexies (revue navigateur) — **le fil d'Ariane a la MÊME hauteur vide et rempli.**
 *
 * ⭐ **Ce n'est pas du pixel-pushing, c'est ce qui écrasait le zoom de l'utilisateur.** Chaîne
 * mesurée au navigateur (Playwright, `/especes?repr=radial`, 2026-07-29) :
 *
 *   clic de cross-filter → le placeholder cède la place aux segments
 *   → ce `<nav>` passe de **20 à 24 px** (l'`<ol>` porte `py-0.5`, le `<p>` n'avait rien)
 *   → le header interne de la card passe de **37 à 41 px**
 *   → le conteneur `flex-1 min-h-0` de la représentation perd 4 px : viewport **741 → 737**
 *   → `usePanZoom` re-fit (son effet de cadrage dépend de `viewport.w/h`, `usePanZoom.ts:239`)
 *   → transform **`scale(8)` → `scale(1)`**.
 *
 * Autrement dit : **4 px de fil d'Ariane annulaient un zoom ×8**, à chaque clic, sur les SEPT
 * représentations. Le symptôme (« je dézoome quand je clique ») ne ressemblait en rien à sa cause,
 * et aucune couche intermédiaire ne pouvait le trahir.
 *
 * ⚠️ **Pourquoi corriger ICI et pas dans `usePanZoom`.** Le re-fit sur changement de viewport est le
 * comportement voulu du hook (il est ce qui cadre au montage, dès que le viewport passe de 0×0 à sa
 * taille réelle) et il est partagé par les 7 représentations : y introduire une exception pour
 * absorber 4 px déplacerait le risque sans supprimer la faute. La faute est qu'un changement de
 * SÉLECTION modifie la GÉOMÉTRIE de la page — c'est ce composant qui la commet.
 *
 * ⛔ **Ne pas « nettoyer » la réserve verticale du placeholder** au motif qu'un texte simple n'en a
 * pas besoin : elle n'est pas là pour lui, elle est là pour qu'il occupe exactement la place de ce
 * qui le remplace.
 */
import React from 'react'
import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import BreadcrumbTaxonomique from '../BreadcrumbTaxonomique'
import type { TaxonPathSegment } from '@/lib/taxonPath'

const SEGMENTS: TaxonPathSegment[] = [
  { rang: 'regne', nom: 'Animalia', cdRef: 183, isCurrent: false },
  { rang: 'phylum', nom: 'Arthropoda', cdRef: 333, isCurrent: false },
  { rang: 'classe', nom: 'Insecta', cdRef: 444, isCurrent: true },
]

/** La ligne dont la hauteur compte : l'unique enfant du `<nav>` (placeholder OU liste). */
function ligne(etat: 'vide' | 'rempli'): HTMLElement {
  const { container } = render(
    <BreadcrumbTaxonomique
      segments={etat === 'vide' ? [] : SEGMENTS}
      onSelect={() => {}}
    />
  )
  const nav = container.querySelector('nav')!
  return nav.firstElementChild as HTMLElement
}

/** Réserve verticale déclarée par une ligne — la seule chose qui différait entre les deux états. */
function reserveVerticale(el: HTMLElement): string[] {
  return [...el.classList].filter((c) => /^(py-|min-h-|h-|leading-)/.test(c)).sort()
}

afterEach(cleanup)

describe('Fil d’Ariane — hauteur stable entre vide et rempli (26-11sexies)', () => {
  it('les deux états déclarent la MÊME réserve verticale', () => {
    // C'est l'écart exact mesuré au navigateur : `py-0.5` d'un côté, rien de l'autre ⇒ 20 vs 24 px.
    expect(reserveVerticale(ligne('vide'))).toEqual(reserveVerticale(ligne('rempli')))
  })

  it('cette réserve est NON VIDE — sinon le test passerait sur deux lignes sans hauteur déclarée', () => {
    // Non-vacuité : `[] === []` serait vert et ne prouverait rien. On exige que la hauteur soit
    // déclarée, pas seulement qu'elle coïncide par absence.
    expect(reserveVerticale(ligne('rempli')).length).toBeGreaterThan(0)
  })

  it('le conteneur `<nav>` porte les mêmes classes dans les deux états', () => {
    const nav = (etat: 'vide' | 'rempli') => {
      const { container } = render(
        <BreadcrumbTaxonomique segments={etat === 'vide' ? [] : SEGMENTS} onSelect={() => {}} />
      )
      return [...container.querySelector('nav')!.classList].sort().join(' ')
    }
    expect(nav('vide')).toBe(nav('rempli'))
  })
})

// Story backlog-mobile-1 (D8) — la présentation ÉTROITE (ligne 3 de l'en-tête de `/especes`)
// ajoute un troisième état, le bouton replié « ‹ parent » : le `<nav>` porte la hauteur
// (`h-9`) dans les deux états, placeholder compris, et le bouton aussi.
describe('Fil d’Ariane étroit — hauteur portée par le `<nav>` dans tous les états', () => {
  it('`h-9` sur le `<nav>`, vide comme rempli, et sur le bouton replié', () => {
    const classesNav = (vide: boolean) => {
      const { container, unmount } = render(
        <BreadcrumbTaxonomique segments={vide ? [] : SEGMENTS} onSelect={() => {}} variant="etroit" />
      )
      const cls = [...container.querySelector('nav')!.classList].sort().join(' ')
      const bouton = container.querySelector('nav > div button')
      const boutonH9 = bouton ? bouton.classList.contains('h-9') : null
      unmount()
      return { cls, boutonH9 }
    }
    const vide = classesNav(true)
    const rempli = classesNav(false)
    expect(vide.cls).toBe(rempli.cls)
    expect(rempli.cls.split(' ')).toContain('h-9')
    expect(rempli.boutonH9).toBe(true)
  })
})
