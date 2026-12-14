// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-10 : gardes statiques de la barre d'enregistrement.
 *
 *  - AC10 : Sécurité est la SEULE exception à la règle « brouillon + barre » (S3-D1). Elle écrit par
 *    Server Actions, et une barre y promettrait un enregistrement groupé qui n'existe pas.
 *  - AC9 : Fréquentation n'enregistre plus au clic de son interrupteur (fin de l'autosave).
 *  - AC-BAS-3 : le brouillon, son provider, la barre et le lien gardé n'importent rien du bac à
 *    sable et n'écrivent jamais eux-mêmes ; la capture reste dans `useAdminConfig.saveMany`.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '..', '..')
const lire = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8')

function fichiersTs(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name !== '__tests__') fichiersTs(p, out)
    } else if (/\.tsx?$/.test(e.name)) out.push(p)
  }
  return out
}

/** Le brouillon ou la barre, nommés dans du code (pas dans un commentaire). */
const BROUILLON = /\b(?:SaveBar|useAdminDraft|AdminDraftProvider)\b/

/** Une écriture de configuration par le hook : `save(` ou `saveMany(`, ou le hook lui-même. */
const ECRITURE_DIRECTE = /\bsave(?:Many)?\s*\(|\buseAdminConfig\b/

/** Les trois symboles du rideau D (`previewChargeCablage.test.ts`). */
const RIDEAU_D = /from\s+['"]@\/lib\/previewCharge['"]|\buseSandboxCharge\b|\bSandboxChargeProvider\b/

const NOUVEAUX = [
  'hooks/useAdminDraft.ts',
  'components/admin/AdminDraftProvider.tsx',
  'components/admin/SaveBar.tsx',
  'components/admin/LienAdmin.tsx',
  'lib/adminDraft.ts',
]

describe('backlog-admin-10 / AC10 : Sécurité reste hors de la barre', () => {
  it('aucune `SaveBar` ni `useAdminDraft` sous `app/admin/securite/`', () => {
    const fautifs = fichiersTs(path.join(SRC, 'app', 'admin', 'securite'))
      .filter((f) => BROUILLON.test(stripComments(fs.readFileSync(f, 'utf8'))))
      .map((f) => path.relative(SRC, f))
    expect(fautifs, 'Sécurité écrit par Server Actions : pas de brouillon ni de barre (S3-D1)').toEqual([])
  })

  it('la garde voit bien des fichiers (sinon elle passerait à vide)', () => {
    expect(fichiersTs(path.join(SRC, 'app', 'admin', 'securite')).length).toBeGreaterThanOrEqual(3)
  })
})

describe('backlog-admin-10 / AC9 : Fréquentation n’enregistre plus au clic', () => {
  it('`AnalyticsPageClient.tsx` n’appelle ni `save(` ni `useAdminConfig` : la barre enregistre', () => {
    const code = stripComments(lire('app/admin/analytics/AnalyticsPageClient.tsx'))
    expect(code).not.toMatch(ECRITURE_DIRECTE)
    expect(code).toMatch(/\bSaveBar\b/)
  })
})

describe('backlog-admin-10 / AC-BAS-3 : un seul point de capture', () => {
  it.each(NOUVEAUX)('%s n’importe aucun symbole du rideau D', (rel) => {
    expect(stripComments(lire(rel))).not.toMatch(RIDEAU_D)
  })

  it.each(NOUVEAUX)('%s n’écrit jamais lui-même (aucun `fetch`)', (rel) => {
    expect(stripComments(lire(rel))).not.toMatch(/\bfetch\s*\(/)
  })

  it('le brouillon enregistre par `saveMany` de `useAdminConfig`, et seulement par lui', () => {
    const code = stripComments(lire('hooks/useAdminDraft.ts'))
    expect(code).toMatch(/useAdminConfig\(\)/)
    expect(code).toMatch(/\bsaveMany\(/)
    expect(code).not.toMatch(/\bsave\(/)
  })
})

describe('contrôles anti-tautologie', () => {
  it('les motifs mordent sur la faute, et épargnent un commentaire', () => {
    expect(BROUILLON.test("import { SaveBar } from '@/components/admin/SaveBar'")).toBe(true)
    expect(BROUILLON.test(stripComments('// pas de SaveBar ici'))).toBe(false)
    expect(ECRITURE_DIRECTE.test("const ok = await save('analytics_config', { enabled })")).toBe(true)
    expect(ECRITURE_DIRECTE.test('const { save } = useAdminConfig()')).toBe(true)
    expect(ECRITURE_DIRECTE.test('draft.modifier(cle, f)')).toBe(false)
    expect(RIDEAU_D.test("import { construireChargePreview } from '@/lib/previewCharge'")).toBe(true)
    expect(RIDEAU_D.test('const { entrees } = useSandboxCharge()')).toBe(true)
  })
})
