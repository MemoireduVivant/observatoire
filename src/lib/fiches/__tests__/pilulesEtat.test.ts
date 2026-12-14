// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests de `pilulesEtat` (story backlog-pilule-etat-unique, D4/D5).
 *
 * La règle tient en une phrase : **la pilule s'affiche si et seulement si un filtre utilisateur
 * est actif ET que cette carte ne le reflète pas.** Les deux moitiés sont ici, ensemble : la
 * garde « filtre utilisateur actif » n'est plus une nuance par carte (5 variantes divergentes
 * avant cette story), elle est la MOITIÉ de la règle.
 */
import { describe, it, expect } from 'vitest'
import { pilulesEtat } from '../pilulesEtat'

describe('pilulesEtat — décision de pilule d\'état (règle unique)', () => {
  it('carte qui ne reflète pas + filtre utilisateur actif ⇒ « Non filtré » (le seul cas qui allume)', () => {
    expect(pilulesEtat({ nonReflete: true, filtreUserActif: true })).toBe('nonFiltre')
  })

  it('RÉGIME CONSULTATION (gros taxon sans opt-in) : aucun filtre posable ⇒ AUCUNE pilule (AC1)', () => {
    // La barre de filtres n'est PAS rendue en lecture seule stricte
    // ([FicheTaxonSupraExplorable.tsx] `filtresPresents`), et aucun filtre ne vient de l'URL sur
    // les fiches ⇒ prévenir d'un problème qui ne peut pas se produire est du bruit.
    expect(pilulesEtat({ nonReflete: true, filtreUserActif: false })).toBeNull()
  })

  it('carte qui REFLÈTE le filtre ⇒ aucune pilule, même filtre posé', () => {
    expect(pilulesEtat({ nonReflete: false, filtreUserActif: true })).toBeNull()
  })

  it('ni l\'un ni l\'autre ⇒ aucune pilule', () => {
    expect(pilulesEtat({ nonReflete: false, filtreUserActif: false })).toBeNull()
  })

  it('AC3 — lever le filtre RETIRE la pilule (la décision suit l\'état, elle ne colle pas)', () => {
    const pose = pilulesEtat({ nonReflete: true, filtreUserActif: true })
    const leve = pilulesEtat({ nonReflete: true, filtreUserActif: false })
    expect(pose).toBe('nonFiltre')
    expect(leve).toBeNull()
  })

  it('retourne une DÉCISION DE PILULE, jamais un booléen réutilisable (AC9)', () => {
    // Garde de FORME : le type de retour interdit qu'un call-site de `mapCdRefs` /
    // `calendarUniverseSize` / `showBadge` s'en serve comme prédicat métier (D3 — `grainSkipped`
    // reste un prédicat, sa LOGIQUE n'est pas débranchée, seul son AFFICHAGE l'est).
    const decision = pilulesEtat({ nonReflete: true, filtreUserActif: true })
    expect(typeof decision).toBe('string')
    expect(decision).not.toBe(true)
    expect(pilulesEtat({ nonReflete: false, filtreUserActif: true })).not.toBe(false)
  })

  it('est PURE : mêmes entrées ⇒ même sortie, aucune mutation de l\'entrée (AC9)', () => {
    const input = { nonReflete: true, filtreUserActif: true }
    const a = pilulesEtat(input)
    const b = pilulesEtat(input)
    expect(a).toBe(b)
    expect(input).toEqual({ nonReflete: true, filtreUserActif: true })
  })

  it('la double pilule est INEXPRIMABLE : le retour est au plus UNE décision (AC2/D4)', () => {
    // Une seule prop d'état côté carte + un seul site de rendu : deux pilules ne sont plus
    // seulement interdites, elles ne sont plus représentables.
    const cas = [
      { nonReflete: true, filtreUserActif: true },
      { nonReflete: true, filtreUserActif: false },
      { nonReflete: false, filtreUserActif: true },
      { nonReflete: false, filtreUserActif: false },
    ]
    for (const c of cas) {
      const r = pilulesEtat(c)
      expect(r === null || r === 'nonFiltre').toBe(true)
    }
  })
})
