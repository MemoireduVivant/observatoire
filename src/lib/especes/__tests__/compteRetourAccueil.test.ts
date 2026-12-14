// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-11-heritage-fiche` (AC5) : le lien retour d'une fiche ouverte depuis
 * l'accueil filtré dit le compte qu'il restaure (« Retour aux 23 espèces »).
 */
import { describe, it, expect } from 'vitest'
import {
  CLE_COMPTE_ACCUEIL,
  accueilFiltre,
  ecrireCompteAccueil,
  lireCompteAccueil,
  libelleRetourAvecCompte,
} from '../compteRetourAccueil'
import { ETAT_FILTRES_ACCUEIL_VIDE } from '../filtresAccueilUrl'

/** Stockage en mémoire, même contrat que `Storage`. */
function memoire(): Storage {
  const m = new Map<string, string>()
  return {
    get length() { return m.size },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  }
}

const FROM = '/especes?mois=5'

describe('compte de l’accueil pour le retour', () => {
  it('écrit puis relit le compte de la même adresse', () => {
    const s = memoire()
    ecrireCompteAccueil(s, FROM, 23)
    expect(lireCompteAccueil(s, FROM)).toBe(23)
  })

  it('une autre adresse (filtres changés depuis) ne relit rien', () => {
    const s = memoire()
    ecrireCompteAccueil(s, FROM, 23)
    expect(lireCompteAccueil(s, '/especes?mois=6')).toBeNull()
    expect(lireCompteAccueil(s, null)).toBeNull()
  })

  it('compte absent (accueil non filtré, comptes non prêts) : l’entrée est retirée', () => {
    const s = memoire()
    ecrireCompteAccueil(s, FROM, 23)
    ecrireCompteAccueil(s, FROM, null)
    expect(s.getItem(CLE_COMPTE_ACCUEIL)).toBeNull()
  })

  it('valeur illisible ou forgée : rien, jamais d’exception', () => {
    const s = memoire()
    s.setItem(CLE_COMPTE_ACCUEIL, '{pas du json')
    expect(lireCompteAccueil(s, FROM)).toBeNull()
    s.setItem(CLE_COMPTE_ACCUEIL, JSON.stringify({ href: FROM, n: -3 }))
    expect(lireCompteAccueil(s, FROM)).toBeNull()
    s.setItem(CLE_COMPTE_ACCUEIL, JSON.stringify({ href: FROM, n: '23' }))
    expect(lireCompteAccueil(s, FROM)).toBeNull()
  })

  it('stockage indisponible (navigation privée, accès refusé) : rien, jamais d’exception', () => {
    const casse = { getItem: () => { throw new Error('refusé') }, setItem: () => { throw new Error('refusé') }, removeItem: () => { throw new Error('refusé') } } as unknown as Storage
    expect(() => ecrireCompteAccueil(casse, FROM, 23)).not.toThrow()
    expect(lireCompteAccueil(casse, FROM)).toBeNull()
    expect(lireCompteAccueil(null, FROM)).toBeNull()
  })
})

describe('libelleRetourAvecCompte', () => {
  it('pluriel, singulier, milliers', () => {
    expect(libelleRetourAvecCompte('Retour aux espèces', 23)).toBe('Retour aux 23 espèces')
    expect(libelleRetourAvecCompte('Retour aux espèces', 1)).toBe('Retour à 1 espèce')
    expect(libelleRetourAvecCompte('Retour aux espèces', 1204)).toMatch(/^Retour aux 1\s204 espèces$/)
  })
  it('sans compte, ou zéro : libellé reçu inchangé', () => {
    expect(libelleRetourAvecCompte('Retour aux espèces', null)).toBe('Retour aux espèces')
    expect(libelleRetourAvecCompte('Retour aux espèces', 0)).toBe('Retour aux espèces')
  })
})

describe('accueilFiltre', () => {
  it('le tri seul n’est pas un filtre', () => {
    expect(accueilFiltre(ETAT_FILTRES_ACCUEIL_VIDE)).toBe(false)
    expect(accueilFiltre({ ...ETAT_FILTRES_ACCUEIL_VIDE, tri: 'alphabetique' })).toBe(false)
  })
  it('tout autre axe posé l’est', () => {
    expect(accueilFiltre({ ...ETAT_FILTRES_ACCUEIL_VIDE, mois: [5] })).toBe(true)
    expect(accueilFiltre({ ...ETAT_FILTRES_ACCUEIL_VIDE, taxo: { ...ETAT_FILTRES_ACCUEIL_VIDE.taxo, classe: ['Aves'] } })).toBe(true)
    expect(accueilFiltre({ ...ETAT_FILTRES_ACCUEIL_VIDE, raccourcis: ['eee'] })).toBe(true)
  })
})
