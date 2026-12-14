// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  CHEMIN_ROTATION,
  destinationApresConnexion,
  doitChangerMotDePasse,
} from '../rotationMotDePasseAdmin'

describe('doitChangerMotDePasse', () => {
  it('exige la rotation sur une instance où le mot de passe admin n’a jamais été écrit', () => {
    expect(doitChangerMotDePasse(null)).toBe(true)
  })

  it('exige la rotation quand le mot de passe a été remis à zéro', () => {
    expect(doitChangerMotDePasse({ mustChangePassword: true })).toBe(true)
  })

  it('laisse passer un mot de passe déjà choisi par l’admin', () => {
    expect(doitChangerMotDePasse({ mustChangePassword: false })).toBe(false)
  })
})

describe('destinationApresConnexion', () => {
  it('envoie une instance neuve droit sur la page de rotation, quelle que soit la page demandée', () => {
    expect(destinationApresConnexion(null, '/admin')).toBe(CHEMIN_ROTATION)
    expect(destinationApresConnexion(null, '/admin/territoires/')).toBe(CHEMIN_ROTATION)
  })

  it('envoie un mot de passe remis à zéro sur la page de rotation', () => {
    expect(destinationApresConnexion({ mustChangePassword: true }, '/admin')).toBe(CHEMIN_ROTATION)
  })

  it('rend la page demandée quand aucune rotation n’est due', () => {
    expect(destinationApresConnexion({ mustChangePassword: false }, '/admin/territoires/')).toBe(
      '/admin/territoires/',
    )
  })

  it('vise la page que le layout admin laisse afficher sans rediriger', () => {
    expect(CHEMIN_ROTATION).toBe('/admin/change-password')
  })
})
