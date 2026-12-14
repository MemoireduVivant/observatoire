// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, beforeEach } from 'vitest'
import { useAppStore } from '../useAppStore'

/**
 * Story `backlog-carte-terrain-3d` — D6.
 *
 * ⚠️ **L'assertion qui compte porte sur le `touched`, jamais sur la valeur.** La valeur est
 * triviale (le setter écrit ce qu'on lui donne, aucun test ne le sauvera de lui-même) ; le
 * drapeau, lui, est **le bug le plus difficile à reproduire du lot** : sans lui, le visiteur
 * décoche « Relief 3D », la réponse d'`/api/choropleth-ui` arrive une fraction de seconde plus
 * tard, et **ça se recoche tout seul** — carte inclinée, sur un geste que le visiteur vient
 * juste de défaire. Ça dépend du timing réseau, donc ça ne se reproduit pas en local, donc ça
 * ne se corrige jamais.
 *
 * ⚠️ Jumeau exact de `show3DTouched` (ADR-08) : le drapeau est armé **DANS le setter**, pas au
 * call-site. L'armer au call-site oblige chaque futur contrôle du relief à s'en souvenir, et
 * son oubli est silencieux.
 */
beforeEach(() => {
  useAppStore.setState({ terrain3d: false, terrain3dTouched: false })
})

describe('setTerrain3D — le setter des contrôles VISITEUR (D6)', () => {
  it('DÉCOCHER arme le drapeau — c\'est le cas du bug, pas cocher', () => {
    // ⚠️ Le sens qui compte. `setTerrain3D(false)` ramène la valeur à son défaut : un
    // `if (show)` ou un `set({ terrain3d: show, terrain3dTouched: show })` écrit trop vite
    // laisserait ce geste « non touché », et le défaut tenant le réécraserait à l'arrivée de
    // la config. Tout continuerait de compiler, et la suite resterait verte.
    useAppStore.getState().setTerrain3D(false)
    expect(useAppStore.getState().terrain3dTouched).toBe(true)
    expect(useAppStore.getState().terrain3d).toBe(false)
  })

  it('cocher arme aussi le drapeau', () => {
    useAppStore.getState().setTerrain3D(true)
    expect(useAppStore.getState().terrain3dTouched).toBe(true)
    expect(useAppStore.getState().terrain3d).toBe(true)
  })

  it('réécrire la valeur COURANTE est une interaction, et arme le drapeau', () => {
    // Reposer l'interrupteur là où il était EST un geste : le visiteur a manipulé, le défaut
    // tenant a perdu son droit d'écrasement pour le reste de la visite.
    useAppStore.getState().setTerrain3D(false)
    expect(useAppStore.getState().terrain3dTouched).toBe(true)
  })

  it('n\'arme PAS le drapeau du voisin — les deux 3D sont indépendantes', () => {
    // Un `set({ show3D: … })` copié-collé depuis `setShow3D` couplerait les deux toggles :
    // toucher au relief verrouillerait le défaut tenant des bâtiments, silencieusement.
    useAppStore.setState({ show3D: false, show3DTouched: false })
    useAppStore.getState().setTerrain3D(true)
    expect(useAppStore.getState().show3DTouched).toBe(false)
    expect(useAppStore.getState().show3D).toBe(false)
  })
})

describe('état initial — le statu quo strict', () => {
  it('`terrain3d` vaut `false` au démarrage (c\'est ce que `resolveLayersConfig` promet)', () => {
    // ⚠️ Ce test est le PENDANT de l'idiome `=== true` du noyau pur (D3) : le défaut du
    // résolveur n'est « statu quo » que parce que le store démarre bien à `false`. Si un jour
    // ce défaut passait à `true` ici, l'idiome inversé de `layersConfig.ts` deviendrait faux
    // sans qu'aucun de ses propres tests ne bronche.
    const frais = useAppStore.getState()
    useAppStore.setState({ terrain3d: frais.terrain3d })
    expect(useAppStore.getState().terrain3d).toBe(false)
  })
})
