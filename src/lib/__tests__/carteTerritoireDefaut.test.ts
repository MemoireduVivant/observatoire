// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perf-carte-mailles-territoire` (B12b) — **le défaut de carte du territoire**
 * (AC01, AC02, AC03, AC04).
 *
 * ⚠️ **La branche configurée n'est PAS couvrable en E2E** (le serveur Playwright tourne sans base
 * et rend toujours la même page), et un test de rendu ne couvre qu'un type à la fois. La preuve
 * du PÉRIMÈTRE est donc unitaire : elle passe en revue **les sept types de territoire**, ce
 * qu'aucune autre forme de test ne fait.
 */
import { describe, it, expect } from 'vitest'
import {
  carteTerritoireDefaut,
  parseUrlMapTerritoire,
  CARTE_TERRITOIRE_LIBELLES,
  TYPES_CARTE_MAILLES,
} from '@/lib/carteTerritoireDefaut'
import { TERRITOIRE_ORDER } from '@/lib/territoireConfig'

describe('AC01 — les trois types où la grille M10 ne ment pas s’ouvrent en répartition', () => {
  it.each(['epci', 'pnr', 'rnn'])('%s ⇒ mailles', (type) => {
    expect(carteTerritoireDefaut(type)).toBe('mailles')
  })
})

describe('AC02 — les autres types sont STRICTEMENT inchangés', () => {
  it.each(['com', 'znieff', 'ens'])('%s ⇒ points, comme avant la story', (type) => {
    // ⛔ Ce sont **6 900 territoires sur 7 006 (98,5 %)**. Leur servir la répartition « pour
    // l'uniformité » ne casserait rien de visible et leur donnerait deux à quatre carrés de
    // 100 km² pour un territoire de quelques kilomètres carrés — sans rien économiser, puisque
    // leur carte de points est bon marché. Mesures B13' : médiane de 2 mailles sur les ENS, dont
    // **19,0 % tiennent sur un carré unique**.
    expect(carteTerritoireDefaut(type)).toBe('points')
  })

  it('⛔ le type `mailles` LUI-MÊME s’ouvre en points (l’homonymie est piégeuse)', () => {
    // `type === 'mailles'` désigne la PAGE D'UNE MAILLE ; `mode === 'mailles'` une
    // REPRÉSENTATION. Une carte de mailles sur la page d'une maille serait un carré unique.
    expect(carteTerritoireDefaut('mailles')).toBe('points')
  })
})

describe('AC04 — le défaut est décidé ICI, et pour TOUS les types', () => {
  it('chacun des sept types du produit reçoit un mode, sans exception', () => {
    // ⚠️ Une garde de complétude : un huitième type ajouté demain reçoit `points`, c'est-à-dire
    // le statu quo strict — la valeur sûre. Ce test le constate au lieu de l'espérer.
    for (const type of TERRITOIRE_ORDER) {
      expect(['points', 'mailles']).toContain(carteTerritoireDefaut(type))
    }
  })

  it('la casse de l’URL n’ouvre pas une seconde vérité', () => {
    expect(carteTerritoireDefaut('EPCI')).toBe('mailles')
    expect(carteTerritoireDefaut('Pnr')).toBe('mailles')
  })

  it('un type INCONNU retombe sur le statu quo, jamais sur la vue neuve', () => {
    expect(carteTerritoireDefaut('type-qui-nexiste-pas')).toBe('points')
  })

  it('la liste des types servis en répartition est celle que B13’ a mesurée', () => {
    expect([...TYPES_CARTE_MAILLES].sort()).toEqual(['epci', 'pnr', 'rnn'])
  })
})

describe('AC03 — `?map=` honore le visiteur, sur tous les types', () => {
  it('lit les deux modes', () => {
    expect(parseUrlMapTerritoire('points')).toBe('points')
    expect(parseUrlMapTerritoire('mailles')).toBe('mailles')
  })

  it('⛔ une valeur inconnue ne CHOISIT PAS par accident', () => {
    // Un lien forgé ne doit pas pouvoir rapprocher sa valeur d'un mode : on retombe sur le défaut
    // du produit, pas sur « le mode le plus proche ».
    expect(parseUrlMapTerritoire('POINTS')).toBeUndefined()
    expect(parseUrlMapTerritoire('maille')).toBeUndefined()
    expect(parseUrlMapTerritoire('')).toBeUndefined()
    expect(parseUrlMapTerritoire(null)).toBeUndefined()
    expect(parseUrlMapTerritoire(undefined)).toBeUndefined()
  })
})

describe('Les libellés — le MÉTIER, jamais la technique de dessin', () => {
  it('nomment ce que le visiteur obtient', () => {
    expect(CARTE_TERRITOIRE_LIBELLES.points).toBe('Observations détaillées')
    expect(CARTE_TERRITOIRE_LIBELLES.mailles).toBe('Intensité des observations')
  })

  it('⛔ la TAILLE de la grille n’est PAS dans le bouton', () => {
    // Elle vit dans la légende (AC16/AC11 de B10) : avec une maille adaptative, l'étiquette
    // varierait d'une page à l'autre et le contrôle lui-même paraîtrait instable.
    for (const libelle of Object.values(CARTE_TERRITOIRE_LIBELLES)) {
      expect(libelle).not.toMatch(/\d+\s*km/)
      expect(libelle.toLowerCase()).not.toContain('maille')
    }
  })
})
