// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { treeNavStep, findParentIndex, type NavRow } from '../useTreeKeyboardNav'

/**
 * Story 23-2 (AC4/AC8) — cœur PUR de la navigation clavier Tree. Couvre ↑↓→← Enter/Espace,
 * Home/End, le roving (transitions d'index) et les no-op de bord. Le roving tabindex DOM
 * (un seul `tabindex=0`) est vérifié dans `TaxoTreeTable.test.tsx` (jsdom).
 */

// Liste visible modèle : Animalia(déplié) > Chordata(fermé, a enfants) ; Plantae(fermé) ;
// Fungi(feuille, sans enfants). depth rendue = 1/2/1/1.
const rows: NavRow[] = [
  { depth: 1, hasChildren: true, isExpanded: true }, // 0 Animalia
  { depth: 2, hasChildren: true, isExpanded: false }, // 1 Chordata
  { depth: 1, hasChildren: true, isExpanded: false }, // 2 Plantae
  { depth: 1, hasChildren: false, isExpanded: false }, // 3 Fungi (feuille)
]

describe('treeNavStep — ↑/↓ (ligne visible préc./suiv.) + roving', () => {
  it('↓ avance d’une ligne, borné au bas', () => {
    expect(treeNavStep(rows, 0, 'ArrowDown')?.activeIndex).toBe(1)
    expect(treeNavStep(rows, 3, 'ArrowDown')?.activeIndex).toBe(3) // dernier → reste
  })
  it('↑ recule d’une ligne, borné au haut', () => {
    expect(treeNavStep(rows, 2, 'ArrowUp')?.activeIndex).toBe(1)
    expect(treeNavStep(rows, 0, 'ArrowUp')?.activeIndex).toBe(0) // premier → reste
  })
})

describe('treeNavStep — → (déplie ou descend au 1ᵉʳ enfant)', () => {
  it('→ sur nœud fermé à enfants → déplie (index inchangé)', () => {
    const step = treeNavStep(rows, 1, 'ArrowRight')
    expect(step?.expand).toBe(1)
    expect(step?.activeIndex).toBe(1)
  })
  it('→ sur nœud OUVERT → descend au 1ᵉʳ enfant', () => {
    const step = treeNavStep(rows, 0, 'ArrowRight')
    expect(step?.expand).toBeUndefined()
    expect(step?.activeIndex).toBe(1)
  })
  it('→ sur une feuille → no-op (index inchangé, pas d’expand)', () => {
    const step = treeNavStep(rows, 3, 'ArrowRight')
    expect(step?.activeIndex).toBe(3)
    expect(step?.expand).toBeUndefined()
  })
})

describe('treeNavStep — ← (replie ou remonte au parent)', () => {
  it('← sur nœud OUVERT → replie (index inchangé)', () => {
    const step = treeNavStep(rows, 0, 'ArrowLeft')
    expect(step?.collapse).toBe(0)
    expect(step?.activeIndex).toBe(0)
  })
  it('← sur nœud fermé/feuille → remonte au parent (depth inférieure)', () => {
    // index1 (depth 2) → parent = index0 (depth 1).
    expect(treeNavStep(rows, 1, 'ArrowLeft')?.activeIndex).toBe(0)
    expect(treeNavStep(rows, 1, 'ArrowLeft')?.collapse).toBeUndefined()
  })
  it('← sur une racine (aucun parent) → reste', () => {
    expect(treeNavStep(rows, 2, 'ArrowLeft')?.activeIndex).toBe(2)
    expect(treeNavStep(rows, 3, 'ArrowLeft')?.activeIndex).toBe(3)
  })
})

describe('treeNavStep — Home/End', () => {
  it('Home → première ligne, End → dernière', () => {
    expect(treeNavStep(rows, 2, 'Home')?.activeIndex).toBe(0)
    expect(treeNavStep(rows, 0, 'End')?.activeIndex).toBe(3)
  })
})

describe('treeNavStep — Enter/Espace = activation (cross-filter)', () => {
  it('Enter active la ligne courante', () => {
    expect(treeNavStep(rows, 2, 'Enter')?.activate).toBe(2)
  })
  it('Espace (" " et "Spacebar") active la ligne courante', () => {
    expect(treeNavStep(rows, 1, ' ')?.activate).toBe(1)
    expect(treeNavStep(rows, 1, 'Spacebar')?.activate).toBe(1)
  })
  it('activation → preventDefault (empêche le scroll natif de l’espace)', () => {
    expect(treeNavStep(rows, 0, ' ')?.preventDefault).toBe(true)
  })
})

describe('treeNavStep — bords', () => {
  it('touche non gérée → null (pas de preventDefault)', () => {
    expect(treeNavStep(rows, 0, 'Tab')).toBeNull()
    expect(treeNavStep(rows, 0, 'a')).toBeNull()
  })
  it('liste vide → null', () => {
    expect(treeNavStep([], 0, 'ArrowDown')).toBeNull()
  })
  it('index hors bornes est clampé', () => {
    expect(treeNavStep(rows, 99, 'ArrowUp')?.activeIndex).toBe(2) // clamp à 3 puis -1
  })
})

describe('findParentIndex', () => {
  it('remonte au premier ancêtre de depth inférieure', () => {
    expect(findParentIndex(rows, 1)).toBe(0)
  })
  it('racine (aucune depth inférieure avant) → -1', () => {
    expect(findParentIndex(rows, 0)).toBe(-1)
    expect(findParentIndex(rows, 2)).toBe(-1)
  })
})

// Story `backlog-especes-vue-derivee-du-filtre-1` (M8, AC15) : équivalent clavier du double clic.
describe('treeNavStep : Maj+Entrée = sélectionner ET explorer', () => {
  it('Maj+Entrée émet un ZOOM sur la ligne courante, jamais une activation', () => {
    const step = treeNavStep(rows, 1, 'Enter', { shiftKey: true })
    expect(step).toMatchObject({ activeIndex: 1, zoom: 1, preventDefault: true })
    expect(step?.activate).toBeUndefined()
  })

  it('Entrée seule reste l’activation (toggle), sans zoom', () => {
    const step = treeNavStep(rows, 1, 'Enter', { shiftKey: false })
    expect(step?.activate).toBe(1)
    expect(step?.zoom).toBeUndefined()
    // Sans 4ᵉ argument : comportement historique inchangé.
    expect(treeNavStep(rows, 1, 'Enter')?.zoom).toBeUndefined()
  })

  it('Maj+Espace reste l’activation : seul Maj+Entrée est le geste d’exploration', () => {
    expect(treeNavStep(rows, 1, ' ', { shiftKey: true })?.activate).toBe(1)
  })
})
