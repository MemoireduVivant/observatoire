// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le message d'une carte qui ne peut pas s'afficher : les textes retenus mot pour mot, sans jargon
 * technique ni tiret cadratif, lus par un lecteur d'écran, sans bouton.
 */
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import CarteIndisponible from '../CarteIndisponible'
import { TEXTES_CARTE_INDISPONIBLE, texteCarteIndisponible } from '../carteIndisponibleTextes'

describe('textes d’une carte indisponible', () => {
  it('les textes retenus, mot pour mot', () => {
    expect(TEXTES_CARTE_INDISPONIBLE).toEqual({
      navigateur: "Cette carte ne peut pas s'afficher dans votre navigateur. Le relancer, ou en ouvrir un autre, règle souvent le problème.",
      chargement: "La carte n'a pas pu se charger. Rechargez la page.",
      apercuAdmin: "L'aperçu ne peut pas s'afficher dans ce navigateur. Vous pouvez quand même ajouter ce fond.",
      apercuAdminChargement: "L'aperçu n'a pas pu se charger. Vous pouvez quand même ajouter ce fond.",
    })
  })

  it.each(Object.entries(TEXTES_CARTE_INDISPONIBLE))('%s : ni jargon technique, ni tiret cadratif', (_cle, texte) => {
    expect(texte).not.toMatch(/webgl|gpu|worker|maplibre/i)
    expect(texte).not.toContain('—')
  })

  it('l’admin a ses textes, qui ne demandent jamais de recharger la page', () => {
    expect(texteCarteIndisponible('navigateur', true)).toBe(TEXTES_CARTE_INDISPONIBLE.apercuAdmin)
    expect(texteCarteIndisponible('chargement', true)).toBe(TEXTES_CARTE_INDISPONIBLE.apercuAdminChargement)
    expect(texteCarteIndisponible('chargement', true)).not.toMatch(/recharg/i)
    expect(texteCarteIndisponible('navigateur')).toBe(TEXTES_CARTE_INDISPONIBLE.navigateur)
    expect(texteCarteIndisponible('chargement')).toBe(TEXTES_CARTE_INDISPONIBLE.chargement)
  })
})

describe('CarteIndisponible', () => {
  it('une alerte lue par un lecteur d’écran, posée sur tout le cadre, sans bouton', () => {
    render(<CarteIndisponible cause="navigateur" className="rounded-xl" />)
    const alerte = screen.getByRole('alert')
    expect(alerte).toHaveTextContent(TEXTES_CARTE_INDISPONIBLE.navigateur)
    expect(alerte).toHaveAttribute('data-carte-indisponible', 'navigateur')
    expect(alerte.className).toMatch(/\babsolute\b/)
    expect(alerte.className).toMatch(/\binset-0\b/)
    expect(alerte.className).toMatch(/\brounded-xl\b/)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('la cause du chargement dit de recharger la page', () => {
    render(<CarteIndisponible cause="chargement" />)
    expect(screen.getByRole('alert')).toHaveTextContent(TEXTES_CARTE_INDISPONIBLE.chargement)
  })
})
