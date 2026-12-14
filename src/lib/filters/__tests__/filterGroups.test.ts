// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-3.3 — AC1 / AC2 : le module de groupement des filtres.
 *
 * Test PUR (aucun DOM, aucun mock). Deux propriétés y sont prouvées plutôt qu'affirmées :
 * l'absence de groupe vide (avec son ASSERTION-TÉMOIN, rétro Epic 25 B2) et la
 * non-contradiction de `FILTER_GROUP_ORDER` avec `FILTER_DISPLAY_ORDER`.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { stripComments } from '@/test/stripComments'
import {
  FILTER_GROUP_ORDER,
  FILTER_GROUP_LABELS,
  grouperFiltres,
  groupeOuvertParDefaut,
  type FilterGroup,
} from '../filterGroups'
import { FILTER_REGISTRY, FICHE_FILTER_REGISTRY, type FilterCategory } from '@/lib/filterConfig'
import { FILTER_DISPLAY_ORDER } from '../filterDisplayOrder'

const TOUTES_CLES_TERRITOIRE = FILTER_REGISTRY.map((f) => f.key)
const TOUTES_CLES_FICHE = FICHE_FILTER_REGISTRY.map((f) => f.key)

describe('28-3.3 / AC1 — le module est PUR', () => {
  const brut = readFileSync(join(process.cwd(), 'src/lib/filters/filterGroups.ts'), 'utf8')
  // ⚠️ Le scan porte sur le CODE, jamais sur la prose (calibrage 22-7 : « le lexique ne scanne
  // plus les commentaires »). Les docstrings de ce module NOMMENT ce qu'il ne faut pas importer
  // (`sectionOf`, `useAppStore`, `pool`…) : un test qui grepperait le fichier brut rougirait sur
  // l'avertissement lui-même, et la seule façon de le calmer serait d'effacer l'avertissement.
  const source = stripComments(brut)

  it("n'importe ni React, ni store, ni pool", () => {
    expect(source).not.toMatch(/from\s+['"]react['"]/)
    expect(source).not.toMatch(/@\/store\//)
    expect(source).not.toMatch(/\buseAppStore\b|\buseFicheFilters\b/)
    expect(source).not.toMatch(/@\/lib\/db\b|\bpool\b/)
  })

  it("n'importe RIEN des sections de graphiques de 28-3.0 (deux concepts, deux sources)", () => {
    expect(source).not.toMatch(/\bsectionOf\b|\bSECTION_ORDER\b|\bSECTION_LABELS\b/)
  })

  it('ANTI-TAUTOLOGIE — le scan mord réellement sur un import de store planté', () => {
    const mute = stripComments("import { useAppStore } from '@/store/useAppStore'\nconst a = 1\n")
    expect(mute).toMatch(/@\/store\//)
    expect(mute).toMatch(/\buseAppStore\b/)
  })
})

describe('28-3.3 / AC1 — grouperFiltres', () => {
  it('ne rend AUCUN groupe vide, et sort les groupes dans FILTER_GROUP_ORDER', () => {
    const groupes = grouperFiltres(TOUTES_CLES_TERRITOIRE, FILTER_REGISTRY)
    expect(groupes.every((g) => g.keys.length > 0)).toBe(true)

    const rangs = groupes.map((g) => FILTER_GROUP_ORDER.indexOf(g.id))
    expect(rangs).toEqual([...rangs].sort((a, b) => a - b))
  })

  it("le groupe `geo` est ABSENT côté territoire — TÉMOIN : il est PRÉSENT côté fiche", () => {
    // Assertion d'absence (rétro Epic 25, B2) : sans son témoin, elle resterait verte le jour
    // où `grouperFiltres` ne rendrait plus AUCUN groupe.
    const territoire = grouperFiltres(TOUTES_CLES_TERRITOIRE, FILTER_REGISTRY)
    expect(territoire.map((g) => g.id)).not.toContain('geo')
    expect(territoire.map((g) => g.id)).toContain('taxo') // témoin : le groupement fonctionne

    const fiche = grouperFiltres(TOUTES_CLES_FICHE, FICHE_FILTER_REGISTRY)
    expect(fiche.map((g) => g.id)).toContain('geo')
    expect(fiche.find((g) => g.id === 'geo')!.keys).toEqual(['lieu'])
  })

  it("le groupe `taxo` est ABSENT quand la fiche ne rend ni `taxo` ni `groupe` — TÉMOIN : `statut` présent", () => {
    // Côté fiche, `taxo` et `groupe` sont rendus `null` par la barre (la fiche est ancrée sur un
    // taxon) : le panneau reçoit donc les clés RÉELLEMENT rendues, jamais le registre entier.
    const clesRendues = TOUTES_CLES_FICHE.filter((k) => k !== 'taxo' && k !== 'groupe')
    const groupes = grouperFiltres(clesRendues, FICHE_FILTER_REGISTRY)
    expect(groupes.map((g) => g.id)).not.toContain('taxo')
    expect(groupes.map((g) => g.id)).toContain('statut') // témoin
  })

  it("préserve l'ordre REÇU à l'intérieur de chaque groupe", () => {
    const inverse = ['famille', 'ordre', 'classe', 'phylum', 'regne']
    const groupes = grouperFiltres(inverse, FILTER_REGISTRY)
    expect(groupes).toHaveLength(1)
    expect(groupes[0].keys).toEqual(inverse)
  })

  it('ignore SILENCIEUSEMENT une clé absente du registre passé', () => {
    const groupes = grouperFiltres(['regne', 'cle-inexistante', 'mois'], FILTER_REGISTRY)
    expect(groupes.flatMap((g) => g.keys)).toEqual(['regne', 'mois'])
    expect(groupes.map((g) => g.id)).toEqual(['taxo', 'temporel'])
  })

  it("n'invente aucun groupe hors de FILTER_GROUP_ORDER", () => {
    const ids = grouperFiltres(TOUTES_CLES_FICHE, FICHE_FILTER_REGISTRY).map((g) => g.id)
    expect(ids.every((id) => FILTER_GROUP_ORDER.includes(id))).toBe(true)
  })

  it('rend un tableau VIDE quand aucune clé ne survit (aucun panneau, jamais une card à titre vide)', () => {
    expect(grouperFiltres([], FILTER_REGISTRY)).toEqual([])
    expect(grouperFiltres(['inconnue'], FILTER_REGISTRY)).toEqual([])
  })
})

describe('28-3.3 / AC1 — libellés', () => {
  it('les quatre catégories ont un libellé (forcing function `satisfies`)', () => {
    const categories: FilterCategory[] = ['taxo', 'statut', 'temporel', 'geo']
    for (const c of categories) expect(FILTER_GROUP_LABELS[c]).toBeTruthy()
    expect(Object.keys(FILTER_GROUP_LABELS).sort()).toEqual([...categories].sort())
  })

  it('les libellés arbitrés par le porteur (AC16) sont ceux-ci, verbatim', () => {
    expect(FILTER_GROUP_LABELS).toEqual({
      taxo: 'Quelles espèces',
      statut: 'Statuts',
      geo: 'Où',
      temporel: 'Quand',
    })
  })

  it('`grouperFiltres` porte le libellé de la table, jamais un libellé recalculé', () => {
    for (const g of grouperFiltres(TOUTES_CLES_TERRITOIRE, FILTER_REGISTRY)) {
      expect(g.label).toBe(FILTER_GROUP_LABELS[g.id])
    }
  })
})

describe('28-3.3 / AC1 — groupeOuvertParDefaut (D4, les quatre combinaisons)', () => {
  const g: FilterGroup = { id: 'taxo', label: 'Quelles espèces', keys: ['regne'] }

  it('valeur active + membre défaut ⇒ ouvert', () => {
    expect(groupeOuvertParDefaut(g, { porteUneValeur: true, contientUnDefaut: true })).toBe(true)
  })
  it('valeur active seule ⇒ ouvert', () => {
    expect(groupeOuvertParDefaut(g, { porteUneValeur: true, contientUnDefaut: false })).toBe(true)
  })
  it('membre défaut seul ⇒ ouvert (sinon un panneau entièrement replié, cf. D4)', () => {
    expect(groupeOuvertParDefaut(g, { porteUneValeur: false, contientUnDefaut: true })).toBe(true)
  })
  it('ni valeur ni membre défaut ⇒ replié', () => {
    expect(groupeOuvertParDefaut(g, { porteUneValeur: false, contientUnDefaut: false })).toBe(false)
  })
  it('un groupe VIDE n\'est jamais ouvert, même porteur d\'une valeur', () => {
    const vide: FilterGroup = { id: 'geo', label: 'Où', keys: [] }
    expect(groupeOuvertParDefaut(vide, { porteUneValeur: true, contientUnDefaut: true })).toBe(false)
  })
})

/**
 * AC2 — l'ordre des GROUPES ne contredit pas l'ordre des PASTILLES.
 *
 * Les deux vivent dans la même vue, à trente pixels l'un de l'autre : les pastilles actives en
 * tête (triées par `sortFilterDetails`, donc `FILTER_DISPLAY_ORDER`), les groupes juste en
 * dessous (`FILTER_GROUP_ORDER`). Le test compare les deux plutôt que de les recopier.
 */
describe('28-3.3 / AC2 — non-contradiction avec FILTER_DISPLAY_ORDER', () => {
  /** Rang minimal, dans `FILTER_DISPLAY_ORDER`, des `stateKey` d'une catégorie territoire. */
  function rangMinimal(categorie: FilterCategory): number | null {
    const rangs = FILTER_REGISTRY
      .filter((f) => f.category === categorie)
      // `annees` n'a pas de `stateKey` (il en écrit DEUX) : on le prend par `anneeDebut`,
      // qui est, lui, dans `FILTER_DISPLAY_ORDER`.
      .map((f): string | undefined => (f.key === 'annees' ? 'anneeDebut' : f.stateKey))
      .filter((k): k is string => typeof k === 'string')
      .map((k) => FILTER_DISPLAY_ORDER.indexOf(k as never))
      .filter((r) => r >= 0)
    return rangs.length > 0 ? Math.min(...rangs) : null
  }

  /** Les rangs minimaux des catégories PRÉSENTES, lus dans l'ordre de `FILTER_GROUP_ORDER`. */
  function rangsSelon(ordre: readonly FilterCategory[]): number[] {
    return ordre.map(rangMinimal).filter((r): r is number => r !== null)
  }

  it('les rangs minimaux par catégorie sont CROISSANTS selon FILTER_GROUP_ORDER', () => {
    const rangs = rangsSelon(FILTER_GROUP_ORDER)
    expect(rangs.length).toBeGreaterThanOrEqual(3) // taxo, statut, temporel (geo est vide côté territoire)
    expect(rangs).toEqual([...rangs].sort((a, b) => a - b))
  })

  it('ANTI-TAUTOLOGIE — permuter `statut` et `temporel` rougit', () => {
    // Le cas mordant de D2, exécuté : sans lui, l'assertion ci-dessus resterait verte sur
    // n'importe quel ordre dont les catégories présentes se trouveraient déjà triées.
    const permute: FilterCategory[] = ['taxo', 'temporel', 'geo', 'statut']
    const rangs = rangsSelon(permute)
    expect(rangs).not.toEqual([...rangs].sort((a, b) => a - b))
  })

  it("le cadrage plaçait le temps en 2ᵉ — c'est bien cet ordre-là qui est rejeté (F11)", () => {
    // « Taxonomie, Période, Statuts, Territoire » : la trace exécutable de la correction F11.
    const cadrage: FilterCategory[] = ['taxo', 'temporel', 'statut', 'geo']
    const rangs = rangsSelon(cadrage)
    expect(rangs).not.toEqual([...rangs].sort((a, b) => a - b))
  })
})
