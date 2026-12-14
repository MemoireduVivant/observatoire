// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, vi, beforeEach } from 'vitest'

// Story `backlog-e2e-reprise-4-faux-404` : les trois layouts qui décident du statut AVANT la
// frontière de streaming de `loading.tsx`. Le statut lui-même (404, 307) ne se voit que sur un
// vrai serveur : c'est l'E2E qui le prouve (`garde-mode.spec.ts`, `fiche-cd-ref-invalide.spec.ts`,
// `fiche-taxon-not-found.spec.ts`). Ici, la logique : garde d'abord, format ensuite, aucune
// lecture de la fiche, et un identifiant bien formé laissé à la page.

const ordre: string[] = []

class NotFound extends Error {}
class Redirect extends Error {}

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    ordre.push('notFound')
    throw new NotFound()
  }),
}))

const apercu = { appMode: null as string | null }
vi.mock('@/lib/adminConfigEffective', () => ({
  getMondesPrevisualises: vi.fn(async () => {
    ordre.push('getMondesPrevisualises')
    return { appMode: apercu.appMode, defaultWorld: null }
  }),
}))

const mondeCoupe = { valeur: false }
const assertMondeActif = vi.fn(async (_monde: string, _apercu: unknown) => {
  ordre.push('assertMondeActif')
  if (mondeCoupe.valeur) throw new Redirect()
})
vi.mock('@/lib/appMode', () => ({
  assertMondeActif: (monde: string, a: unknown) => assertMondeActif(monde, a),
}))

import EspeceLayout, { generateMetadata as metaEspece } from '../espece/[cd_ref]/layout'
import TaxonLayout, { generateMetadata as metaTaxon } from '../taxon/[rang]/[id]/layout'
import EspecesLayout from '../especes/layout'

const ENFANT = 'contenu de la page'

beforeEach(() => {
  ordre.length = 0
  apercu.appMode = null
  mondeCoupe.valeur = false
  assertMondeActif.mockClear()
})

describe('espece/[cd_ref]/layout', () => {
  it('cd_ref bien formé : rend la page, sans rien trancher de plus', async () => {
    await expect(EspeceLayout({ children: ENFANT, params: Promise.resolve({ cd_ref: '60630' }) })).resolves.toBe(ENFANT)
    expect(assertMondeActif).toHaveBeenCalledWith('espece', null)
  })

  it.each(['abc', '0', '-3', '1.5', '10000000'])('cd_ref mal formé (%s) : notFound()', async (cd_ref) => {
    await expect(EspeceLayout({ children: ENFANT, params: Promise.resolve({ cd_ref }) })).rejects.toBeInstanceOf(NotFound)
  })

  it('la garde des mondes passe AVANT le format : un monde coupé redirige même sur /espece/abc', async () => {
    mondeCoupe.valeur = true
    await expect(EspeceLayout({ children: ENFANT, params: Promise.resolve({ cd_ref: 'abc' }) })).rejects.toBeInstanceOf(Redirect)
    expect(ordre).toEqual(['getMondesPrevisualises', 'assertMondeActif'])
  })

  it('le mode prévisualisé est passé à la garde (bac à sable)', async () => {
    apercu.appMode = 'territoire'
    await EspeceLayout({ children: ENFANT, params: Promise.resolve({ cd_ref: '60630' }) })
    expect(assertMondeActif).toHaveBeenCalledWith('espece', 'territoire')
  })

  it('titre « Espèce introuvable » sur un format invalide, rien sinon (la page décide)', async () => {
    expect(await metaEspece({ params: Promise.resolve({ cd_ref: 'abc' }) })).toEqual({ title: 'Espèce introuvable — Observatoire' })
    expect(await metaEspece({ params: Promise.resolve({ cd_ref: '60630' }) })).toEqual({})
  })
})

describe('taxon/[rang]/[id]/layout', () => {
  it('rang supra et cd_ref bien formé : rend la page', async () => {
    await expect(TaxonLayout({ children: ENFANT, params: Promise.resolve({ rang: 'famille', id: '186214' }) })).resolves.toBe(ENFANT)
    expect(assertMondeActif).toHaveBeenCalledWith('espece', null)
  })

  it.each([
    ['genre', '1'],
    ['espece', '60630'],
    ['famille', 'abc'],
  ])('rang %s / id %s : notFound()', async (rang, id) => {
    await expect(TaxonLayout({ children: ENFANT, params: Promise.resolve({ rang, id }) })).rejects.toBeInstanceOf(NotFound)
  })

  it('la garde des mondes passe AVANT le format', async () => {
    mondeCoupe.valeur = true
    await expect(TaxonLayout({ children: ENFANT, params: Promise.resolve({ rang: 'genre', id: '1' }) })).rejects.toBeInstanceOf(Redirect)
    expect(ordre).not.toContain('notFound')
  })

  it('titre « Taxon introuvable » sur un format invalide, rien sinon', async () => {
    expect(await metaTaxon({ params: Promise.resolve({ rang: 'genre', id: '1' }) })).toEqual({ title: 'Taxon introuvable — Observatoire' })
    expect(await metaTaxon({ params: Promise.resolve({ rang: 'famille', id: '186214' }) })).toEqual({})
  })
})

describe('especes/layout', () => {
  it('monde actif : rend la page', async () => {
    await expect(EspecesLayout({ children: ENFANT })).resolves.toBe(ENFANT)
    expect(assertMondeActif).toHaveBeenCalledWith('espece', null)
  })

  it('monde coupé : la redirection part du layout', async () => {
    mondeCoupe.valeur = true
    await expect(EspecesLayout({ children: ENFANT })).rejects.toBeInstanceOf(Redirect)
  })
})
