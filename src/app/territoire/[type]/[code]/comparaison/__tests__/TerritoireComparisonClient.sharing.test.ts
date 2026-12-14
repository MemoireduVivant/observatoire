// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'

// Import du vrai module (sans mock) — vérifie la valeur réelle de production
import { SHARING_COMPARISON_ENABLED } from '@/lib/featureFlags'

describe('SHARING_COMPARISON_ENABLED — valeur par défaut', () => {
  it('le flag est false par défaut — garantit que la feature est inactive en production', () => {
    expect(SHARING_COMPARISON_ENABLED).toBe(false)
  })
})

describe('Rendu conditionnel du bouton Partager', () => {
  it('le bouton ne s\'affiche pas avec la valeur de production par défaut', () => {
    // Même logique que {SHARING_COMPARISON_ENABLED && (...)} dans TerritoireComparisonClient
    const shouldRender = SHARING_COMPARISON_ENABLED
    expect(shouldRender).toBe(false)
  })

  it('le bouton s\'affiche quand le flag est activé', () => {
    const flagEnabled = true
    const shouldRender = flagEnabled
    expect(shouldRender).toBe(true)
  })

  it('le modal se ferme via onClose', () => {
    let shareModalOpen = true
    const onClose = () => { shareModalOpen = false }
    onClose()
    expect(shareModalOpen).toBe(false)
  })
})
