// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde statique : dans `src/`, hors tests, seule la garde `src/lib/sessionAdmin.ts` importe
 * `auth` depuis `@/auth`. Une route ou une page de l'admin qui lirait la session directement
 * accepterait une session révoquée, sans erreur et sans test rouge ailleurs.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'fs'
import { join, relative } from 'path'

const RACINE = join(__dirname, '..', '..')
const GARDE = 'lib/sessionAdmin.ts'

function fichiers(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = join(dossier, nom)
    if (statSync(chemin).isDirectory()) return nom === '__tests__' || nom === 'test' ? [] : fichiers(chemin)
    return /\.(ts|tsx)$/.test(nom) && !/\.test\.tsx?$/.test(nom) ? [chemin] : []
  })
}

/** Noms importés depuis `@/auth` (ou un chemin relatif vers `auth.ts`), tous imports confondus. */
function nomsImportesDeAuth(source: string): string[] {
  const noms: string[] = []
  const motif = /import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+['"](?:@\/auth|\.{1,2}\/(?:\.\.\/)*auth)['"]/g
  for (const m of source.matchAll(motif)) {
    for (const brut of m[1].split(',')) {
      const nom = brut.trim().split(/\s+as\s+/)[0].trim()
      if (nom) noms.push(nom)
    }
  }
  return noms
}

const tous = fichiers(RACINE).map((chemin) => ({
  rel: relative(RACINE, chemin).split('\\').join('/'),
  source: readFileSync(chemin, 'utf8'),
}))

describe('lecture de la session admin', () => {
  it('le détecteur reconnaît un import de auth, seul ou parmi d’autres', () => {
    expect(nomsImportesDeAuth("import { auth } from '@/auth'")).toEqual(['auth'])
    expect(nomsImportesDeAuth("import { signIn, auth as lire } from '@/auth'")).toEqual(['signIn', 'auth'])
    expect(nomsImportesDeAuth("import { handlers } from '@/auth'")).toEqual(['handlers'])
    expect(nomsImportesDeAuth("import { auth } from '../../auth'")).toEqual(['auth'])
    expect(nomsImportesDeAuth("import { authConfig } from '@/auth.config'")).toEqual([])
  })

  it('parcourt bien l’arbre du produit', () => {
    expect(tous.length).toBeGreaterThan(500)
    expect(tous.some((f) => f.rel === GARDE)).toBe(true)
  })

  it('seule la garde importe auth depuis @/auth', () => {
    const fautifs = tous.filter((f) => f.rel !== GARDE && nomsImportesDeAuth(f.source).includes('auth')).map((f) => f.rel)
    expect(fautifs).toEqual([])
  })

  it('la garde importe bien auth, et les routes et écrans de l’admin passent par elle', () => {
    const garde = tous.find((f) => f.rel === GARDE)
    expect(nomsImportesDeAuth(garde?.source ?? '')).toContain('auth')
    const appelants = tous.filter((f) => /from\s+['"]@\/lib\/sessionAdmin['"]/.test(f.source)).map((f) => f.rel)
    const routesAdmin = tous.filter((f) => /^app\/api\/admin\/.*\/route\.ts$/.test(f.rel)).map((f) => f.rel)
    expect(routesAdmin.length).toBeGreaterThanOrEqual(9)
    expect(routesAdmin.filter((r) => !appelants.includes(r))).toEqual([])
    expect(appelants).toEqual(expect.arrayContaining(['app/admin/layout.tsx', 'app/admin/securite/actions.ts']))
  })

  it('seul sessionAdminEcriture écrit la ligne admin_auth : toute écriture augmente la version des sessions', () => {
    const ecrivains = tous.filter((f) => /saveAdminSection\(\s*['"]admin_auth['"]/.test(f.source)).map((f) => f.rel)
    expect(ecrivains).toEqual(['lib/sessionAdminEcriture.ts'])
  })
})
