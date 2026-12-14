// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-2.4 (AC5, D4) — un graphique VIDÉ ne défile pas.
 *
 * ── Le défaut réparé, et pourquoi il était invisible ─────────────────────────
 * Un graphique à palier 700 vidé par un filtre héritait quand même du `min-width` de son
 * palier : son message « Aucune donnée », centré sur 700 px dans une boîte de 310, sortait
 * de l'écran à droite. La carte paraissait blanche, et le gradient annonçait un contenu
 * qui n'existait pas. Rien ne cassait : le rendu était valide, aucun test ne rougissait.
 *
 * ── Ce que ce fichier prouve, et ce qu'il ne peut pas prouver ────────────────
 * Il monte un faux état vide qui consomme le MÊME contexte que `NoDataAnimation`
 * (`useSignalerEtatVide`), et vérifie les deux sens : le vide neutralise tout, son retrait
 * restaure tout SANS remontage.
 *
 * ⚠️ **Un faux état vide ne prouve que le CONTEXTE, pas le produit** : c'est pourquoi le
 * dernier `describe` monte le **vrai** `NoDataAnimation` (`lucide-react` mocké,
 * comme le fait déjà `NoDataAnimation.test.tsx`). Sans lui, la chaîne entière pourrait être
 * verte pendant que le composant réel a perdu son appel — la garde textuelle
 * `mobileScrollContainerAffordance.28-2.4.test.ts` reste le second rideau, pas le seul.
 */
import React, { useState } from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, cleanup, act } from '@testing-library/react'
import MobileScrollContainer from '../MobileScrollContainer'
import { useSignalerEtatVide } from '../../contexts/EtatVideChartContext'

const originalRO = globalThis.ResizeObserver

class ResizeObserverStub {
  constructor(_cb: ResizeObserverCallback) {}
  observe() {}
  unobserve() {}
  disconnect() {}
}

/** Boîte étroite dont le contenu ne déborde que si le `min-width` est effectivement posé. */
function servirBoiteRealiste(clientWidth: number) {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: () => clientWidth,
  })
  Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
    configurable: true,
    get(this: HTMLElement) {
      const piste = this.firstElementChild as HTMLElement | null
      const min = piste?.style?.minWidth ? parseInt(piste.style.minWidth, 10) : 0
      return Math.max(clientWidth, min)
    },
  })
}

/** Le rôle que tient `NoDataAnimation` en vrai : un composant qui EST un état vide. */
function FauxEtatVide() {
  useSignalerEtatVide()
  return <p data-testid="message-vide">Aucune donnée</p>
}

/** Un graphique qui bascule au vide sans que rien ne change de taille (un filtre). */
function GraphiqueBasculant({ vide }: { vide: boolean }) {
  return vide ? <FauxEtatVide /> : <div data-testid="graphique" />
}

beforeEach(() => {
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver
})

afterEach(() => {
  cleanup()
  globalThis.ResizeObserver = originalRO
  // @ts-expect-error - retrait des getters posés sur le prototype
  delete HTMLElement.prototype.clientWidth
  // @ts-expect-error - idem
  delete HTMLElement.prototype.scrollWidth
  vi.restoreAllMocks()
})

describe("MobileScrollContainer — l'état vide neutralise le défilement (28-2.4 / AC5)", () => {
  it("ne pose NI min-width, NI classe de défilement, NI affordance, NI attribut a11y", () => {
    servirBoiteRealiste(310)
    const { container } = render(
      <MobileScrollContainer minWidth={700}>
        <FauxEtatVide />
      </MobileScrollContainer>
    )

    // Témoin : l'enfant est bien monté — sans lui, « rien ne défile » pourrait n'être que
    // « le composant n'a rien rendu du tout ».
    expect(container.querySelector('[data-testid="message-vide"]')).not.toBeNull()

    expect(container.querySelector('.overflow-x-auto')).toBeNull()
    const piste = container.querySelector('[data-testid="message-vide"]')!.parentElement!
    expect(piste.style.minWidth).toBe('')
    expect(container.querySelector('.bg-linear-to-l')).toBeNull()
    expect(container.querySelector('.bg-linear-to-r')).toBeNull()
    expect(container.querySelector('.bg-black\\/20')).toBeNull()

    const boite = piste.parentElement!
    expect(boite.getAttribute('tabindex')).toBeNull()
    expect(boite.getAttribute('role')).toBeNull()
    expect(boite.getAttribute('aria-label')).toBeNull()
  })

  it("laisse la racine et la piste RENDUES et `h-full` (invariant de hauteur 16-11)", () => {
    // ⛔ Le vide ne doit ni escamoter la cascade, ni la passer en `flex-1`/`min-h-0` : les
    // `Responsive*` de Nivo se rendraient dans 0 px et les cartes seraient BLANCHES. Il ne
    // doit pas non plus changer la topologie, dont dépend la capture PNG (19-10).
    servirBoiteRealiste(310)
    const { container } = render(
      <MobileScrollContainer minWidth={700}>
        <FauxEtatVide />
      </MobileScrollContainer>
    )
    const piste = container.querySelector('[data-testid="message-vide"]')!.parentElement!
    const boite = piste.parentElement!
    const racine = boite.parentElement!
    for (const el of [racine, boite, piste]) {
      expect(el.className).toContain('h-full')
    }
    expect(racine.className).toContain('relative')
  })

  it("RESTAURE le défilement quand le vide disparaît, sans remontage", () => {
    // ⚠️ C'est le sens que la détection par `querySelector` dans la mesure ne pouvait PAS
    // servir : un graphique se vide (et se re-remplit) quand un FILTRE change, sans qu'aucune
    // boîte ne change de taille. Le `ResizeObserver` ne verrait jamais rien.
    servirBoiteRealiste(310)
    const { container, rerender } = render(
      <MobileScrollContainer minWidth={700}>
        <GraphiqueBasculant vide />
      </MobileScrollContainer>
    )
    expect(container.querySelector('.overflow-x-auto')).toBeNull()

    act(() => {
      rerender(
        <MobileScrollContainer minWidth={700}>
          <GraphiqueBasculant vide={false} />
        </MobileScrollContainer>
      )
    })

    const scroller = container.querySelector('.overflow-x-auto')
    expect(scroller, 'le défilement revient avec les données').not.toBeNull()
    expect((scroller!.firstElementChild as HTMLElement).style.minWidth).toBe('700px')
    // L'affordance revient avec lui : c'est la seconde passe de mesure qui la remplit, et
    // elle est branchée sur `actif` — pas sur `defile`, qui n'a pas bougé de tout le test.
    expect(container.querySelector('.bg-linear-to-l')).not.toBeNull()
    expect(container.querySelector('.bg-black\\/20')).not.toBeNull()
  })

  it("compte les états vides plutôt que d'en garder un booléen (deux enfants vides)", () => {
    // ⚠️ Rien n'interdit à une carte de monter DEUX états vides (un par sous-graphique).
    // Avec un booléen, le démontage du premier rendrait le défilement alors que le second
    // est encore là — et le message du survivant repartirait hors écran.
    servirBoiteRealiste(310)
    function Deux({ n }: { n: number }) {
      return (
        <>
          {Array.from({ length: n }, (_, i) => (
            <FauxEtatVide key={i} />
          ))}
        </>
      )
    }
    const { container, rerender } = render(
      <MobileScrollContainer minWidth={700}>
        <Deux n={2} />
      </MobileScrollContainer>
    )
    expect(container.querySelector('.overflow-x-auto')).toBeNull()

    act(() => {
      rerender(
        <MobileScrollContainer minWidth={700}>
          <Deux n={1} />
        </MobileScrollContainer>
      )
    })
    expect(
      container.querySelector('.overflow-x-auto'),
      'un état vide reste monté : le conteneur ne doit pas se réactiver'
    ).toBeNull()

    act(() => {
      rerender(
        <MobileScrollContainer minWidth={700}>
          <Deux n={0} />
        </MobileScrollContainer>
      )
    })
    expect(container.querySelector('.overflow-x-auto')).not.toBeNull()
  })

  it("est INERTE hors Provider : un état vide monté seul ne casse rien", () => {
    // 48 sites montent `NoDataAnimation` sans aucun conteneur au-dessus d'eux. Le cas
    // NOMINAL est donc « personne n'écoute ».
    const { container } = render(<FauxEtatVide />)
    expect(container.querySelector('[data-testid="message-vide"]')).not.toBeNull()
  })

  it("ne pose AUCUN Provider quand le graphique ne déclare pas de minimum (sortie anticipée)", () => {
    // Sans `minWidth`, le composant rend ses enfants nus : le contexte reste `null`, donc
    // le signalement est inerte — et le montage d'un état vide ne doit rien faire planter.
    const { container } = render(
      <MobileScrollContainer>
        <FauxEtatVide />
      </MobileScrollContainer>
    )
    expect(container.querySelector('div')).toBeNull()
    expect(container.querySelector('[data-testid="message-vide"]')).not.toBeNull()
  })
})

vi.mock('lucide-react', () => ({ Inbox: () => <svg />, RotateCcw: () => <span /> }))

describe("MobileScrollContainer × le VRAI NoDataAnimation (28-2.4 / AC5)", () => {
  it("un `NoDataAnimation` réel neutralise le défilement de la carte qui l'enveloppe", async () => {
    // ⚠️ C'est LE test qui rattache la story au produit : les cinq précédents montent un
    // faux état vide et resteraient verts si `NoDataAnimation` perdait son appel au hook —
    // c'est-à-dire dans le cas exact où le message repart hors écran.
    servirBoiteRealiste(310)
    const { default: NoDataAnimation } = await import('../NoDataAnimation')
    const { container } = render(
      <MobileScrollContainer minWidth={700}>
        <NoDataAnimation message="Aucune observation pour ce filtre" />
      </MobileScrollContainer>
    )

    // Témoin : le message est bien rendu — sans lui, « rien ne défile » pourrait n'être que
    // « le composant a planté ».
    expect(container.textContent).toContain('Aucune observation pour ce filtre')

    expect(
      container.querySelector('.overflow-x-auto'),
      'un message centré sur 700 px dans une boîte de 310 sort de l\'écran à droite'
    ).toBeNull()
    const piste = container.querySelector('[style*="min-width"]')
    expect(piste, 'aucun `min-width` ne doit être posé sur un état vide').toBeNull()
    expect(container.querySelector('.bg-linear-to-l'), 'aucun gradient : il annoncerait un contenu qui n\'existe pas').toBeNull()
    expect(container.querySelector('.bg-black\\/20')).toBeNull()
  })
})
