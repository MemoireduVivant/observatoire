// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story BAS-1bis (D9) — **la redirection du lien court REPORTE le preview.**
 *
 * ⚠️ **Cette route ne peut PAS être exercée en navigateur aujourd'hui** : `TERRITOIRE_SLUGS` est
 * un registre **vide** (`src/lib/territoireSlugs.ts`), donc `/z/<n'importe quoi>` répond 404 —
 * mesuré le 2026-09-03 pendant la revue navigateur de cette story. La preuve est donc unitaire,
 * et c'est la seule possible : le jour où un slug est ajouté, le report du paramètre doit déjà
 * être là, sans quoi un lien court effacerait le décor du prospect en silence.
 */
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'

// L'en-tête d'aperçu n'est lu que sur une instance de démonstration : ces requêtes en sont.
vi.stubEnv('SANDBOX_ADMIN_ENABLED', 'true')
afterAll(() => vi.unstubAllEnvs())

/**
 * ⚠️ **Charge RÉALISTE, jamais le base64 jouet `eyJ0aGVtZSI6e319`** (corrigé en revue adverse).
 * `previewLien.test.ts` écrit la règle et ces deux tests-là la violaient : une charge qui ne
 * contient ni `+`, ni `/`, ni `=` reste VERTE sur un producteur qui concatène au lieu
 * d'encoder — c'est-à-dire sur la panne muette exacte que BAS-0 a mesurée en revue adverse
 * (dans une query string, `+` signifie ESPACE). Or ces deux chemins serveur ne sont couverts
 * par aucun autre test.
 */
const CHARGE = Buffer.from(
  JSON.stringify({ theme: { accent_color: '#a76528' }, editorial: { footer: 'Et demain? Vraiment..> oui' } })
).toString('base64')

const enTete = { preview: null as string | null }
vi.mock('next/headers', () => ({
  headers: vi.fn(async () => {
    const h = new Headers()
    if (enTete.preview) h.set('x-preview-config', enTete.preview)
    return h
  }),
}))

const cible = { valeur: '' }
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    cible.valeur = url
    throw new Error('NEXT_REDIRECT')
  },
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND')
  },
}))

vi.mock('@/lib/territoireSlugs', () => ({
  TERRITOIRE_SLUGS: { 'baie-de-somme': { type: 'com', code: '80001' } },
}))

const SlugPage = (await import('../page')).default

const appeler = async (slug: string) => {
  cible.valeur = ''
  await expect(SlugPage({ params: Promise.resolve({ slug }) })).rejects.toThrow()
  return cible.valeur
}

beforeEach(() => {
  enTete.preview = null
})

describe('BAS-1bis / D9 — `/z/[slug]`', () => {
  it('sans preview, la cible est INCHANGÉE (byte-identique)', async () => {
    expect(await appeler('baie-de-somme')).toBe('/territoire/com/80001')
  })

  it('⛔ avec un preview, la cible le PORTE (sinon le décor meurt sur un raccourci)', async () => {
    enTete.preview = CHARGE
    expect(await appeler('baie-de-somme')).toBe(
      `/territoire/com/80001?preview=${encodeURIComponent(CHARGE)}`
    )
  })

  it('⛔ la charge est PERCENT-ENCODÉE : un `+` non encodé serait relu comme un ESPACE', () => {
    // Le contrôle qui manquait : il rougit sur une concaténation nue, là où la charge jouet
    // d'origine restait verte.
    expect(CHARGE).toMatch(/[+/=]/)
    expect(encodeURIComponent(CHARGE)).not.toBe(CHARGE)
  })

  it('un slug inconnu reste un 404, sans rien demander aux en-têtes', async () => {
    enTete.preview = CHARGE
    const { headers } = await import('next/headers')
    vi.mocked(headers).mockClear()
    await expect(SlugPage({ params: Promise.resolve({ slug: 'inconnu' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND'
    )
    // ⛔ L'assertion que le titre promettait et qui manquait (relevé en revue adverse) : sans
    // elle, remonter la lecture du header au-dessus du `notFound()` laissait le test VERT.
    expect(headers).not.toHaveBeenCalled()
  })

  it.each(['constructor', 'toString', '__proto__'])('le nom hérité %o est un slug inconnu : 404', async (slug) => {
    await expect(SlugPage({ params: Promise.resolve({ slug }) })).rejects.toThrow('NEXT_NOT_FOUND')
  })
})
