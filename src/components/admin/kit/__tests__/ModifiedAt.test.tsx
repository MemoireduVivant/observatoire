// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-09 (AC6) : `ModifiedAt`, la date de modification unique de l'admin (S3-D5).
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ModifiedAt } from '../ModifiedAt'

describe('ModifiedAt', () => {
  it('rend « Modifié le {valeur} » en text-xs', () => {
    render(<ModifiedAt valeur="02/10/2026 à 14:35" />)
    const p = screen.getByText('Modifié le 02/10/2026 à 14:35')
    expect(p.className).toContain('text-xs')
  })

  it('ne rend rien pour null', () => {
    const { container } = render(<ModifiedAt valeur={null} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('ne rend rien pour une chaîne vide (une ligne absente de la base)', () => {
    const { container } = render(<ModifiedAt valeur="" />)
    expect(container).toBeEmptyDOMElement()
  })
})
