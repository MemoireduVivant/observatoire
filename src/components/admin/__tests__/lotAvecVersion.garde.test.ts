// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-13c (AC3) : **chaque entrée de lot porte la version lue**. Le nombre d'appels
 * sans version, tolérés pour la compatibilité de la story 06, tombe à zéro et y reste.
 *
 * Depuis la migration de toutes les pages à la barre, une écriture de l'admin n'a plus qu'un
 * chemin : `useAdminDraft().charger(clé, valeur, version)` puis « Enregistrer », qui confie le lot à
 * `saveMany` en donnant à chaque entrée la version de sa clé. La version ne peut donc manquer que de
 * deux façons, et la garde interdit les deux dans `src/app/admin/**` et `src/components/admin/**` :
 *
 *  1. un écran qui écrit LUI-MÊME (`save`, `saveMany` tirés de `useAdminConfig`), hors du brouillon ;
 *  2. une clé chargée au brouillon SANS sa version (`charger('clé', valeur)`, ou `undefined` écrit en
 *     dur), qui partirait au lot sans contrôle 409.
 *
 * ⚠️ Une clé HORS LOT (story backlog-admin-13b : les explications de graphique, table distincte
 * d'`admin_config`) se charge sous un nom CALCULÉ (`cleExplication(…)`) et sans version : elle
 * n'entre jamais dans `saveMany`. La règle 2 ne vise que les clés écrites en littéral.
 * ⚠️ Sécurité écrit par Server Actions (exception S3-D1) : elle n'emploie ni l'un ni l'autre.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { stripComments } from '@/test/stripComments'

const RACINE = join(__dirname, '..', '..', '..', '..')

interface Source {
  chemin: string
  code: string
}

function sourcesAdmin(): Source[] {
  const out: Source[] = []
  const parcourir = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name !== '__tests__') parcourir(p)
      } else if (/\.tsx?$/.test(e.name)) {
        out.push({ chemin: relative(RACINE, p).replace(/\\/g, '/'), code: stripComments(readFileSync(p, 'utf8')) })
      }
    }
  }
  parcourir(join(RACINE, 'src/app/admin'))
  parcourir(join(RACINE, 'src/components/admin'))
  return out
}

/** Règle 1 : `save` ou `saveMany` tirés du hook par un écran. */
const ECRITURE_DIRECTE = /\{[^}]*\b(save|saveMany)\b[^}]*\}\s*=\s*useAdminConfig\(\)|useAdminConfig\(\)\s*\.\s*(save|saveMany)\b/

/** Les arguments de premier niveau d'un appel, à partir de la parenthèse ouvrante. */
function argumentsDe(code: string, ouvrante: number): string[] | null {
  const args: string[] = []
  let profondeur = 0
  let debut = ouvrante + 1
  for (let i = ouvrante; i < code.length; i += 1) {
    const c = code[i]
    if (c === '(' || c === '{' || c === '[') profondeur += 1
    else if (c === ')' || c === '}' || c === ']') {
      profondeur -= 1
      if (profondeur === 0) {
        const dernier = code.slice(debut, i).trim()
        if (dernier !== '') args.push(dernier)
        return args
      }
    } else if (c === ',' && profondeur === 1) {
      args.push(code.slice(debut, i).trim())
      debut = i + 1
    }
  }
  return null
}

interface AppelCharger {
  ou: string
  cle: string
  version: string | undefined
}

/** Règle 2 : les `charger('clé', …)` d'une clé écrite en littéral, avec leur troisième argument. */
function appelsCharger(sources: Source[]): AppelCharger[] {
  const out: AppelCharger[] = []
  for (const { chemin, code } of sources) {
    for (const m of code.matchAll(/\bcharger\(\s*(['"])([a-z_]+)\1/g)) {
      const ouvrante = (m.index ?? 0) + m[0].indexOf('(')
      const args = argumentsDe(code, ouvrante)
      const ligne = code.slice(0, m.index).split('\n').length
      out.push({ ou: `${chemin}:${ligne}`, cle: m[2], version: args?.[2] })
    }
  }
  return out
}

const sansVersion = (appels: AppelCharger[]) =>
  appels.filter((a) => a.version === undefined || a.version === 'undefined').map((a) => `${a.ou}  charger('${a.cle}', …)`)

const SOURCES = sourcesAdmin()

describe('AC3 : chaque entrée de lot porte sa version', () => {
  it('aucun écran de l’admin n’écrit hors du brouillon (`save`, `saveMany` tirés du hook)', () => {
    const fautifs = SOURCES.filter((s) => ECRITURE_DIRECTE.test(s.code)).map((s) => s.chemin)
    expect(
      fautifs,
      'Ces écrans écrivent eux-mêmes : passer par `useAdminDraft` et la `SaveBar` (story ' +
        'backlog-admin-13c), dont le lot porte la version de chaque clé :\n  ' +
        fautifs.join('\n  '),
    ).toEqual([])
  })

  it('toute clé chargée au brouillon y entre avec sa version', () => {
    const fautifs = sansVersion(appelsCharger(SOURCES))
    expect(
      fautifs,
      'Clé chargée sans version : son entrée partirait au lot sans contrôle 409. Passer ' +
        '`versionLue(charge, cléDeTable)` en troisième argument :\n  ' +
        fautifs.join('\n  '),
    ).toEqual([])
  })

  it('anti-vide : la garde voit les pages migrées', () => {
    const appels = appelsCharger(SOURCES)
    expect(appels.length).toBeGreaterThanOrEqual(30)
    const fichiers = new Set(appels.map((a) => a.ou.split(':')[0]))
    for (const page of [
      'src/app/admin/especes/PageEspecesPanel.tsx',
      'src/app/admin/carte/CartesPageClient.tsx',
      'src/app/admin/textes/EditorialPageClient.tsx',
      'src/app/admin/territoires/TypesTerritoirePanel.tsx',
    ]) {
      expect(fichiers, page).toContain(page)
    }
  })

  it('anti-tautologie : les deux règles mordent sur un source fictif, et la clé hors lot passe', () => {
    expect(ECRITURE_DIRECTE.test('const { save, toast } = useAdminConfig()')).toBe(true)
    expect(ECRITURE_DIRECTE.test('const { saveMany } = useAdminConfig()')).toBe(true)
    expect(ECRITURE_DIRECTE.test('const { sandbox } = useAdminConfig()')).toBe(false)

    const fictif: Source[] = [
      {
        chemin: 'fictif.tsx',
        code: [
          "charger('theme', valeur)",
          "charger('seo', valeur, undefined)",
          "charger(\n  'logo',\n  { a: 1, b: [2, 3] },\n  versionLue(data, 'logo'),\n)",
          'charger(cleExplication(item.key), {}, undefined)',
        ].join('\n'),
      },
    ]
    const appels = appelsCharger(fictif)
    expect(appels.map((a) => a.cle)).toEqual(['theme', 'seo', 'logo'])
    expect(sansVersion(appels)).toEqual(["fictif.tsx:1  charger('theme', …)", "fictif.tsx:2  charger('seo', …)"])
  })
})
