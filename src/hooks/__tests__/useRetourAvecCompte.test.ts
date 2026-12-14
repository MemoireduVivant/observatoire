// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-11-heritage-fiche` (AC5) : le retour d'une fiche ouverte depuis
 * l'accueil filtré dit le compte mémorisé pour cette provenance ; la destination ne change jamais.
 */
import { describe, it, expect, afterEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useRetourAvecCompte } from '../useRetourAvecCompte'
import { resolveBack } from '@/lib/backNavigation'
import { ecrireCompteAccueil } from '@/lib/especes/compteRetourAccueil'

const FROM = '/especes?mois=5&type_lieu=com&lieu=80001'

afterEach(() => window.sessionStorage.clear())

describe('useRetourAvecCompte', () => {
  it('compte mémorisé pour cette provenance : « Retour aux 23 espèces », destination inchangée', () => {
    ecrireCompteAccueil(window.sessionStorage, FROM, 23)
    const base = resolveBack(FROM, 'espece')
    const { result } = renderHook(() => useRetourAvecCompte(base, FROM))
    expect(result.current.label).toBe('Retour aux 23 espèces')
    expect(result.current.href).toBe(base.href)
  })

  it('autre provenance, ou rien de mémorisé : le retour reçu, tel quel (fiche ouverte à froid ou lien partagé)', () => {
    ecrireCompteAccueil(window.sessionStorage, '/especes?mois=6', 23)
    const base = resolveBack(FROM, 'espece')
    expect(renderHook(() => useRetourAvecCompte(base, FROM)).result.current).toBe(base)
    window.sessionStorage.clear()
    expect(renderHook(() => useRetourAvecCompte(base, FROM)).result.current).toBe(base)
    const froid = resolveBack(null, 'espece')
    expect(renderHook(() => useRetourAvecCompte(froid, null)).result.current).toBe(froid)
  })
})
