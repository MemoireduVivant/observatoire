// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-04b-bas-perimetre-regnes-previsualisable` — **les règnes affichés se
 * prévisualisent.**
 *
 * Priorité : **preview > base > défaut** (S3-B3). Pas d'étage d'environnement pour cette clé.
 *
 * ⛔ La valeur prévisualisée arrive **en argument** de `getPerimetreRegnes`, jamais par une
 * lecture du header dans `perimetreRegnes.ts` : ce module porte un cache de MODULE à TTL de 30 s,
 * partagé par tous les visiteurs du process. Lire le preview à l'intérieur ferait servir le
 * périmètre d'un prospect à tous les autres. Les tests « jamais dans le cache » ci-dessous en sont
 * la preuve par comportement ; la garde AC5ter de `previewCablage.test.ts`, par lecture du source.
 */
import { vi, describe, it, expect, beforeEach, afterAll } from 'vitest'

// L'en-tête d'aperçu n'est lu que sur une instance de démonstration : ces requêtes en sont.
vi.stubEnv('SANDBOX_ADMIN_ENABLED', 'true')
afterAll(() => vi.unstubAllEnvs())

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => Promise<unknown>) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))

const enTetePreview = { valeur: null as string | null }
vi.mock('next/headers', () => ({
  headers: vi.fn(async () => {
    const h = new Headers()
    if (enTetePreview.valeur) h.set('x-preview-config', enTetePreview.valeur)
    return h
  }),
}))

import pool from '@/lib/db'
import {
  getPerimetreRegnes,
  invalidatePerimetreRegnesCache,
  type PerimetreRegnes,
} from '../perimetreRegnes'
import { getPerimetrePrevisualise } from '../adminConfigEffective'
import { previewAdminConfigSchema } from '../adminSchemas'

const mockQuery = vi.mocked(pool.query)

/** Charge au format historique (`encodeURIComponent` puis base64), celui que `parsePreviewParam` lit. */
function charge(objet: unknown): string {
  return Buffer.from(encodeURIComponent(JSON.stringify(objet))).toString('base64')
}

/** La base répond `regnes` pour `perimetre_regnes` ; `null` = aucune ligne. */
function base(regnes: string[] | null) {
  mockQuery.mockImplementation((async () =>
    regnes === null ? { rows: [] } : { rows: [{ value: { regnes } }] }) as never)
}

beforeEach(() => {
  enTetePreview.valeur = null
  mockQuery.mockReset()
  invalidatePerimetreRegnesCache()
})

// ─── AC1 — schéma ─────────────────────────────────────────────────────────────

describe('AC1 — `perimetre_regnes` entre dans le schéma preview', () => {
  it('une charge qui ne porte que le périmètre est acceptée (avant la story : `unrecognized_keys`)', () => {
    const r = previewAdminConfigSchema.safeParse({ perimetre_regnes: { regnes: ['Plantae'] } })
    expect(r.success).toBe(true)
  })

  it('`[]` (aucun filtre) est accepté : c’est ainsi qu’un prospect montre la base entière', () => {
    expect(previewAdminConfigSchema.safeParse({ perimetre_regnes: { regnes: [] } }).success).toBe(true)
  })

  it('le schéma d’écriture s’applique tel quel : forme fausse ⇒ rejet en bloc', () => {
    expect(previewAdminConfigSchema.safeParse({ perimetre_regnes: { regnes: 'Plantae' } }).success).toBe(false)
    expect(
      previewAdminConfigSchema.safeParse({ perimetre_regnes: { regnes: ['Plantae'], extra: 1 } }).success
    ).toBe(false)
  })
})

// ─── AC3 — table de priorité ──────────────────────────────────────────────────

describe('AC3 — getPerimetreRegnes(apercu) : preview > base > défaut', () => {
  it.each<[string, PerimetreRegnes | null, string[] | null, string[]]>([
    // [cas, preview, base, attendu]
    ['rien', null, null, []],
    ['base seule', null, ['Animalia'], ['Animalia']],
    ['preview seul', { regnes: ['Plantae'] }, null, ['Plantae']],
    ['preview et base : le preview gagne', { regnes: ['Plantae'] }, ['Animalia'], ['Plantae']],
    ['preview `[]` sur base restreinte : aucun filtre', { regnes: [] }, ['Animalia'], []],
    ['preview restreint sur base `[]`', { regnes: ['Fungi', 'Plantae'] }, [], ['Fungi', 'Plantae']],
    ['base `[]` sans preview : aucun filtre', null, [], []],
  ])('%s', async (_cas, apercu, enBase, attendu) => {
    base(enBase)
    expect((await getPerimetreRegnes(apercu)).regnes).toEqual(attendu)
  })

  it('sans argument : comportement d’avant la story (base, puis défaut)', async () => {
    base(['Animalia'])
    expect((await getPerimetreRegnes()).regnes).toEqual(['Animalia'])
  })

  it('le preview est normalisé par le même noyau que la base (doublons, blancs)', async () => {
    base(null)
    expect((await getPerimetreRegnes({ regnes: [' Plantae ', 'Plantae', ''] })).regnes).toEqual(['Plantae'])
  })

  it('un preview ne coûte aucune lecture de base', async () => {
    base(['Animalia'])
    await getPerimetreRegnes({ regnes: ['Plantae'] })
    expect(mockQuery).not.toHaveBeenCalled()
  })
})

// ─── AC2 — la valeur prévisualisée n'entre jamais dans le cache de module ─────

describe('AC2 — jamais dans le cache de module', () => {
  it('un appel prévisualisé ne remplit pas le cache : le visiteur suivant lit la base', async () => {
    base(['Animalia'])
    await getPerimetreRegnes({ regnes: ['Plantae'] })
    expect((await getPerimetreRegnes()).regnes).toEqual(['Animalia'])
  })

  it('un cache rempli ne masque pas le preview', async () => {
    base(['Animalia'])
    await getPerimetreRegnes() // remplit le cache
    expect((await getPerimetreRegnes({ regnes: ['Plantae'] })).regnes).toEqual(['Plantae'])
  })
})

// ─── La porte : « que prévisualise ce lien ? » ───────────────────────────────

describe('getPerimetrePrevisualise — la porte, header seul', () => {
  it('sans preview : `null`, aucune lecture de base', async () => {
    expect(await getPerimetrePrevisualise()).toBeNull()
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('une charge qui porte le périmètre : la valeur validée', async () => {
    enTetePreview.valeur = charge({ perimetre_regnes: { regnes: ['Plantae'] } })
    expect(await getPerimetrePrevisualise()).toEqual({ regnes: ['Plantae'] })
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('une charge qui porte `[]` : `[]`, pas `null` (le prospect a demandé la base entière)', async () => {
    enTetePreview.valeur = charge({ perimetre_regnes: { regnes: [] } })
    expect(await getPerimetrePrevisualise()).toEqual({ regnes: [] })
  })

  it('une charge qui ne porte pas le périmètre : `null` (la base décide)', async () => {
    enTetePreview.valeur = charge({ kpi_placement: { fiche: 'flux', territoire: 'flux' } })
    expect(await getPerimetrePrevisualise()).toBeNull()
  })

  it('une charge rejetée en bloc : `null`', async () => {
    enTetePreview.valeur = charge({ perimetre_regnes: { regnes: ['Plantae'] }, cle_inconnue: true })
    expect(await getPerimetrePrevisualise()).toBeNull()
  })

  it('bout en bout : porte puis résolveur, la base restreinte cède au lien', async () => {
    base(['Animalia'])
    enTetePreview.valeur = charge({ perimetre_regnes: { regnes: ['Plantae'] } })
    expect((await getPerimetreRegnes(await getPerimetrePrevisualise())).regnes).toEqual(['Plantae'])
  })
})
