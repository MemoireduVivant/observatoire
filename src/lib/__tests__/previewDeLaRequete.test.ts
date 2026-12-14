// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'en-tête d'aperçu n'est lu que sur une instance de démonstration. Le proxy l'efface ailleurs,
 * mais son filtre ne lui montre pas tout chemin : hors bac à sable, un lecteur qui lirait
 * l'en-tête lirait ce que le client a écrit.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const etat = vi.hoisted(() => ({ entetes: new Headers() }))
vi.mock('next/headers', () => ({ headers: async () => etat.entetes }))
vi.mock('../adminConfig', () => ({
  getAdminConfigCached: vi.fn(async () => ({ theme: { accent_color: '#c0ffee' } })),
  getAdminConfig: vi.fn(async () => ({ theme: { accent_color: '#abcdef' } })),
}))

const { getAdminConfig } = await import('../adminConfig')
const { PREVIEW_HEADER } = await import('../previewTransport')
const { previewDeLaRequete } = await import('../previewRequete')

const FORGE = Buffer.from(JSON.stringify({ theme: { accent_color: '#ff0000' } })).toString('base64')

beforeEach(() => {
  vi.resetModules()
  vi.mocked(getAdminConfig).mockClear()
  etat.entetes = new Headers({ [PREVIEW_HEADER]: FORGE })
  delete process.env.SANDBOX_ADMIN_ENABLED
})
afterEach(() => {
  delete process.env.SANDBOX_ADMIN_ENABLED
})

describe('previewDeLaRequete', () => {
  it('hors bac à sable : rien, quel que soit l’en-tête reçu', () => {
    expect(previewDeLaRequete(etat.entetes)).toBeNull()
  })

  it('bac à sable : la valeur posée par le proxy', () => {
    process.env.SANDBOX_ADMIN_ENABLED = 'true'
    expect(previewDeLaRequete(etat.entetes)).toBe(FORGE)
  })
})

describe('lecteurs de la requête, hors bac à sable : un en-tête forgé est sans effet', () => {
  it('la configuration servie est celle de l’instance, sans lecture en direct de la base', async () => {
    const { getAdminConfigForRequest, getAdminConfigForRequestFrais } = await import('../adminConfigEffective')
    expect((await getAdminConfigForRequest()).theme.accent_color).toBe('#c0ffee')
    expect(vi.mocked(getAdminConfig)).not.toHaveBeenCalled()
    expect((await getAdminConfigForRequestFrais()).theme.accent_color).not.toBe('#ff0000')
  })

  it('aucun aperçu annoncé, aucun rejet annoncé, aucun paramètre recopié dans les liens', async () => {
    const { requetePorteUnPreview, previewCourantRejete, getMondesPrevisualises, getPerimetrePrevisualise, getSeuilEmprisePrevisualise } =
      await import('../adminConfigEffective')
    const { previewParamCourant } = await import('../previewLienServeur')
    expect(await requetePorteUnPreview()).toBe(false)
    expect(await previewParamCourant()).toBeNull()
    etat.entetes = new Headers({ [PREVIEW_HEADER]: 'illisible!' })
    expect(await previewCourantRejete()).toBe(false)
    etat.entetes = new Headers({ [PREVIEW_HEADER]: Buffer.from(JSON.stringify({ app_mode: 'espece', perimetre_regnes: ['Fungi'] })).toString('base64') })
    expect(await getMondesPrevisualises()).toEqual({ appMode: null, defaultWorld: null })
    expect(await getPerimetrePrevisualise()).toBeNull()
    expect(await getSeuilEmprisePrevisualise()).toBeNull()
  })

  it('contrôle positif : la même requête sur le bac à sable suit l’aperçu', async () => {
    process.env.SANDBOX_ADMIN_ENABLED = 'true'
    const { getAdminConfigForRequest, requetePorteUnPreview } = await import('../adminConfigEffective')
    expect((await getAdminConfigForRequest()).theme.accent_color).toBe('#ff0000')
    expect(await requetePorteUnPreview()).toBe(true)
  })
})

describe('un seul lecteur de l’en-tête', () => {
  it('hors du proxy, seul previewRequete.ts lit l’en-tête d’aperçu sur une requête', () => {
    const SRC = path.resolve(__dirname, '../..')
    const fautifs: string[] = []
    const parcourir = (dir: string): void => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name)
        if (e.isDirectory()) {
          if (e.name !== '__tests__' && e.name !== 'node_modules' && e.name !== 'test') parcourir(p)
        } else if (/\.tsx?$/.test(e.name) && /\.get\(\s*PREVIEW_HEADER\s*\)|\.get\(\s*['"]x-preview-config['"]\s*\)/.test(fs.readFileSync(p, 'utf8'))) {
          fautifs.push(path.relative(SRC, p))
        }
      }
    }
    parcourir(SRC)
    expect(fautifs.sort()).toEqual(['lib/previewRequete.ts'])
  })
})
