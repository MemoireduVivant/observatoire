// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-11-capture-par-geste` (BAS-11) — **AC9 : QUAND le provider
 * publie le point de collecte.**
 *
 * ⛔ **Ce fichier ne teste pas « le provider publie », il teste QUAND il publie.** La nuance est
 * toute la décision D3 : une publication faite dans un `useEffect` du provider passerait un test
 * naïf (« après montage, la collecte fonctionne ») et **perdrait des marqueurs en production**,
 * parce que React exécute les effets **des enfants avant ceux du parent**.
 *
 * ⇒ Le harnais monte donc un enfant qui déclare un réglage non portable **dans son propre
 * `useEffect`**, et vérifie que le marqueur est **déjà** collecté. C'est l'ordre parent/enfant
 * qui est sous test.
 *
 * ⚠️ **Et perdre un marqueur n'est pas une panne visible : c'est un RETOUR AU SILENCE** — le
 * bandeau annonce « Ce lien emporte 2 réglages » sans nommer le troisième, jeté. C'est-à-dire
 * exactement le défaut que BAS-11 répare, revenu par la porte de l'ordonnancement, avec une
 * suite verte.
 *
 * Sonde de mutation associée (T8b) : déplacer `publierCollecteNonPortable(enregistrer)` du corps
 * de rendu vers un `useEffect` du provider ⇒ ce fichier doit rougir. Le retirer entièrement ⇒
 * idem. Patron repris de `PreviewProvider.publication.test.tsx` (BAS-2).
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { useEffect, useState } from 'react'
import { SandboxChargeProvider, useSandboxCharge } from '../SandboxChargeProvider'
import { declarerNonPortable, publierCollecteNonPortable } from '@/lib/sandboxNonPortable'

/** Une écriture admin refusée, réduite à sa silhouette : la déclaration part d'un effet. */
function EnfantQuiEcritDansUnEffet({ marqueur = 'choropleth_config' as const }) {
  useEffect(() => {
    declarerNonPortable(marqueur)
  }, [marqueur])
  return null
}

/** Le bandeau, réduit à ce qu'il lit : les clés de l'accumulateur. */
function Temoin() {
  const { entrees } = useSandboxCharge()
  return <span data-testid="cles">{[...entrees.keys()].join('|')}</span>
}

const cles = () => screen.getByTestId('cles').textContent

describe('BAS-11 / AC9 — la publication précède le PREMIER effet des enfants', () => {
  beforeEach(() => publierCollecteNonPortable(null))

  it('un enfant qui déclare dans SON useEffect voit déjà le point de collecte', () => {
    render(
      <SandboxChargeProvider>
        <EnfantQuiEcritDansUnEffet />
        <Temoin />
      </SandboxChargeProvider>
    )
    expect(
      cles(),
      '⛔ Le marqueur est PERDU : la publication a été déplacée dans un `useEffect` du provider ' +
        '(D3). React exécute les effets des ENFANTS avant ceux du PARENT, et le provider est le ' +
        'parent des dix écrans ouverts.'
    ).toBe('choropleth_config')
  })

  it('⚠️ un enfant IMBRIQUÉ (deux niveaux) le voit aussi — l’effet le plus profond part en premier', () => {
    render(
      <SandboxChargeProvider>
        <div>
          <div>
            <EnfantQuiEcritDansUnEffet marqueur="stat_info_overrides" />
          </div>
        </div>
        <Temoin />
      </SandboxChargeProvider>
    )
    expect(cles()).toBe('stat_info_overrides')
  })

  it('la publication est IDEMPOTENTE : N rendus laissent UNE entrée, pas une accumulation', () => {
    // ⚠️ **Ce que ce cas prouve, et ce qu'il NE prouve PAS** (énoncé corrigé en revue adverse,
    // 2026-09-12). Il prouve que republier à chaque rendu n'accumule rien : N rendus, une
    // entrée. Il ne prouve **pas** la STABILITÉ de la référence publiée, que sa première
    // rédaction lui faisait pourtant annoncer — retirez le tableau de dépendances vide du
    // `useCallback` de `enregistrer` et ce cas reste **vert**, puisque toutes les fonctions
    // publiées écrivent dans le state de la même instance de provider.
    // ⇒ La stabilité est gardée là où elle peut mordre : par une assertion statique du rideau
    // H3 (`captureParGesteCablage.bas11.test.ts`), qui exige le `useCallback(…, [])`. Un test de
    // rendu ne pouvait pas l'attraper ; le dire ici évite de le croire couvert deux fois.
    function Rerendeur() {
      const [n, setN] = useState(0)
      useEffect(() => {
        if (n < 2) setN(n + 1)
      }, [n])
      return <EnfantQuiEcritDansUnEffet />
    }
    const { rerender } = render(
      <SandboxChargeProvider>
        <Rerendeur />
        <Temoin />
      </SandboxChargeProvider>
    )
    rerender(
      <SandboxChargeProvider>
        <Rerendeur />
        <Temoin />
      </SandboxChargeProvider>
    )
    // ⚠️ UNE entrée après N rendus : c'est l'absence d'accumulation, le seul énoncé que ce
    // harnais peut tenir. (L'ancien `split('|')).toHaveLength(1)` était tautologique — il
    // suivait un `toBe('choropleth_config')`, donc portait sur une chaîne dont on venait de
    // vérifier qu'elle ne contient pas de séparateur.)
    expect(cles()).toBe('choropleth_config')
  })

  it('⚠️ une déclaration APRÈS le montage est collectée aussi (le cas réel : une continuation async)', () => {
    // En production la déclaration part d'un `await fetch(...)`, donc bien après les effets. Ce
    // cas garde le chemin ordinaire, pour que le fichier ne prouve pas SEULEMENT l'ordonnancement.
    render(
      <SandboxChargeProvider>
        <Temoin />
      </SandboxChargeProvider>
    )
    expect(cles()).toBe('')
    // ⚠️ `act` : la déclaration vient d'en dehors de React (une continuation `await fetch`),
    // donc c'est au harnais de vider la file de rendus — comme le fait le navigateur.
    act(() => {
      declarerNonPortable('choropleth_config')
      declarerNonPortable('stat_info_overrides')
    })
    // Le rendu suivant du témoin porte les deux clés, dans l'ordre de première écriture.
    expect(cles()).toBe('choropleth_config|stat_info_overrides')
  })

  it('⛔ deux déclarations du MÊME marqueur ne font qu’une entrée', () => {
    render(
      <SandboxChargeProvider>
        <Temoin />
      </SandboxChargeProvider>
    )
    act(() => {
      declarerNonPortable('choropleth_config')
      declarerNonPortable('choropleth_config')
    })
    expect(cles()).toBe('choropleth_config')
  })
})
