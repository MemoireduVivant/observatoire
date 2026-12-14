// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-cliquables-2 (AC5) : garde des valves du lint des interactions.
 *
 * Quatre règles `jsx-a11y` refusent un élément qui se clique sans être un contrôle
 * (`eslint.config.mjs`, gardées actives par `lintInteractionsConfig.test.ts`). La valve est le
 * commentaire ESLint standard, `eslint-disable-next-line jsx-a11y/<règle> -- <raison>` ; elle
 * n'est admise que pour un fond de modale ou un widget composite dont le clavier vit ailleurs, et
 * sa raison nomme ce chemin clavier, ou dit que le geste n'en est pas un.
 *
 * Ce que ce test ajoute au lint :
 * - une valve SANS raison échoue (ESLint accepte `-- ` optionnel, pas nous) ;
 * - le compte est gelé, à la baisse seulement : une valve de plus se justifie dans le diff qui
 *   rehausse `PLAFOND` ; une valve convertie en vrai contrôle rabaisse `PLAFOND` dans le même diff.
 *
 * Les valves devenues inutiles sont purgées par ESLint lui-même
 * (`reportUnusedDisableDirectives: 'error'`). Les fichiers de test sont hors du bloc de règles,
 * donc hors de ce scan.
 *
 * On lit la source BRUTE : ici, la matière est le commentaire.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const RACINE = join(__dirname, '..', '..', '..')

/**
 * Compte mesuré le 2026-10-23 (story backlog-cliquables-2) : 41 violations ; 4 levées par la
 * conversion de deux faux interrupteurs en `<button role="switch">`, 3 par les options
 * `recommended` (chargement d'`img`/`iframe`) ; les 34 restantes valvées en 28 directives (une
 * directive nomme deux règles quand elles tombent sur la même ligne).
 */
const PLAFOND = 28

const REGLES = [
  'jsx-a11y/no-static-element-interactions',
  'jsx-a11y/no-noninteractive-element-interactions',
  'jsx-a11y/click-events-have-key-events',
  'jsx-a11y/interactive-supports-focus',
] as const

interface Fichier {
  chemin: string
  contenu: string
}

interface Valve {
  ou: string
  regles: string[]
  raison: string | null
}

/** Une directive `eslint-disable…` dans un commentaire `//` ou `/* … *\/`, sur une ligne. */
const DIRECTIVE = /(?:\/\/|\/\*)\s*eslint-disable(?:-next-line|-line)?\b(.*?)(?:\*\/|$)/

function valves(fichiers: Fichier[]): Valve[] {
  const out: Valve[] = []
  for (const { chemin, contenu } of fichiers) {
    contenu.split('\n').forEach((ligne, i) => {
      const m = DIRECTIVE.exec(ligne)
      if (!m) return
      const [liste, ...reste] = m[1].split(/\s--\s?/)
      const regles = liste.split(',').map((r) => r.trim()).filter(Boolean)
      if (!regles.some((r) => (REGLES as readonly string[]).includes(r))) return
      const raison = reste.join(' -- ').trim()
      out.push({ ou: `${chemin}:${i + 1}`, regles, raison: /\p{L}{2,}/u.test(raison) ? raison : null })
    })
  }
  return out
}

function sources(): Fichier[] {
  const out: Fichier[] = []
  const parcourir = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name === '__tests__') continue
        parcourir(p)
      } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
        out.push({ chemin: relative(RACINE, p).replace(/\\/g, '/'), contenu: readFileSync(p, 'utf8') })
      }
    }
  }
  parcourir(join(RACINE, 'src'))
  return out
}

const TROUVEES = valves(sources())

describe('valves du lint des interactions : anti-tautologie', () => {
  const temoin = (contenu: string) => valves([{ chemin: 'temoin.tsx', contenu }])

  it('le motif mord sur une valve sans raison, en `//` comme en `{/* */}`', () => {
    expect(temoin('// eslint-disable-next-line jsx-a11y/no-static-element-interactions')).toEqual([
      { ou: 'temoin.tsx:1', regles: ['jsx-a11y/no-static-element-interactions'], raison: null },
    ])
    expect(temoin('{/* eslint-disable-next-line jsx-a11y/interactive-supports-focus */}')[0].raison).toBeNull()
    expect(temoin('// eslint-disable-next-line jsx-a11y/interactive-supports-focus -- ')[0].raison).toBeNull()
    expect(temoin('// eslint-disable-next-line jsx-a11y/interactive-supports-focus -- ?')[0].raison).toBeNull()
  })

  it('une valve avec raison est épargnée, et ses deux règles sont lues', () => {
    const [v] = temoin(
      '{/* eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events -- fond de modale : Échap ferme */}',
    )
    expect(v.regles).toEqual(['jsx-a11y/no-static-element-interactions', 'jsx-a11y/click-events-have-key-events'])
    expect(v.raison).toBe('fond de modale : Échap ferme')
  })

  it('une directive d’une autre règle, ou une mention hors commentaire, ne compte pas', () => {
    expect(temoin('{/* eslint-disable-next-line @next/next/no-img-element */}')).toEqual([])
    expect(temoin("const doc = 'eslint-disable-next-line jsx-a11y/no-static-element-interactions'")).toEqual([])
  })
})

describe('valves du lint des interactions : le dépôt', () => {
  it('anti-vide : le scan voit les sources et trouve des valves tant que le plafond est non nul', () => {
    expect(TROUVEES.length > 0 || PLAFOND === 0).toBe(true)
    expect(TROUVEES.some((v) => v.ou.startsWith('src/components/ui/InfoModal.tsx:'))).toBe(true)
    expect(TROUVEES.some((v) => v.ou.includes('__tests__'))).toBe(false)
  })

  it('chaque valve porte une raison (`-- <raison>`)', () => {
    const sansRaison = TROUVEES.filter((v) => v.raison === null).map((v) => `  ${v.ou}`)
    expect(
      sansRaison,
      'Une valve du lint des interactions dit pourquoi : `-- <chemin clavier ou nature du geste>`.\n' +
        sansRaison.join('\n'),
    ).toEqual([])
  })

  it(`compte gelé à ${PLAFOND}, à la baisse seulement`, () => {
    const liste = TROUVEES.map((v) => `  ${v.ou}`).join('\n')
    expect(
      TROUVEES.length,
      TROUVEES.length > PLAFOND
        ? `Compte ${TROUVEES.length} > plafond ${PLAFOND}. Un élément qui se clique est un \`<button>\` ou ` +
            `un \`<a href>\` (docs/accessibility.md §5.1 bis) ; une valve n'est admise que pour un fond de ` +
            `modale ou un widget composite, et rehausse PLAFOND dans le même diff.\n${liste}`
        : `Le compte est descendu à ${TROUVEES.length} (plafond ${PLAFOND}) : rabaisser PLAFOND à ` +
            `${TROUVEES.length} dans ce diff (un cliquet se gèle au plus bas atteint).`,
    ).toBe(PLAFOND)
  })
})
