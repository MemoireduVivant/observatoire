// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde de la table de couverture des critères négatifs de la diffusion (story
 * `backlog-sensibilite-9`, AC1, D9-3).
 *
 * ── Pourquoi ? ───────────────────────────────────────────────────────────────
 * `docs/invariants/couverture-criteres-diffusion.md` dit, pour chacun des 11 critères du §12 du
 * cadrage, quel test ou quelle étape de harnais le prouve. Une table seule périme en silence : un
 * test renommé, un fichier déplacé, et elle cite une preuve qui n'existe plus, sans un rouge. Une
 * case « partiel » ou « écart » sans renvoi au bilan est un trou que personne ne rouvrira.
 *
 * ── Ce qu'il surveille ───────────────────────────────────────────────────────
 *   C1 · la table a exactement 11 lignes, numérotées de 1 à 11, au verdict `couvert`, `partiel`
 *        ou `écart` ;
 *   C2 · chaque preuve `` `fichier` « texte » `` cite un fichier qui existe, et le texte y figure
 *        hors commentaire (titre de test ou libellé d'étape de harnais) ;
 *   C3 · une ligne `couvert` ou `partiel` a au moins une preuve ;
 *   C4 · une ligne `partiel` ou `écart` renvoie à une ligne numérotée du bilan de
 *        `docs/diffusion/couche.md` (« Ce que la couche ne fait pas encore »), et cette ligne
 *        porte une condition de réouverture écrite.
 *
 * Elle ne vérifie pas qu'une preuve prouve le critère : c'est le rôle de la relecture.
 */
import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stripComments } from '@/test/stripComments'

const HERE = dirname(fileURLToPath(import.meta.url)) // e2e/__meta__
const REPO_ROOT = join(HERE, '..', '..')
const TABLE = join(REPO_ROOT, 'docs', 'invariants', 'couverture-criteres-diffusion.md')
const COUCHE = join(REPO_ROOT, 'docs', 'diffusion', 'couche.md')
const ANCRE_BILAN = '../diffusion/couche.md#ce-que-la-couche-ne-fait-pas-encore'
const TITRE_BILAN = '## Ce que la couche ne fait pas encore'
const VERDICTS = new Set(['couvert', 'partiel', 'écart'])

/** Cellules d'un tableau Markdown dont l'en-tête commence par `entete`. */
export function lignesDuTableau(markdown: string, entete: string): string[][] {
  const lignes = markdown.split('\n')
  const debut = lignes.findIndex((l) => l.startsWith(entete))
  if (debut === -1) return []
  const out: string[][] = []
  for (const l of lignes.slice(debut + 2)) {
    if (!l.startsWith('|')) break
    out.push(l.slice(1, l.endsWith('|') ? -1 : undefined).split('|').map((c) => c.trim()))
  }
  return out
}

export interface Preuve {
  readonly fichier: string
  readonly texte: string
}

/** Les preuves `` `fichier` « texte » `` d'une cellule. */
export function preuves(cellule: string): Preuve[] {
  return [...cellule.matchAll(/`([^`]+)`\s*«\s*([^»]+?)\s*»/g)].map((m) => ({ fichier: m[1], texte: m[2] }))
}

/** Le texte figure-t-il dans la source, hors commentaire ? */
export function figureDans(source: string, texte: string): boolean {
  return stripComments(source).includes(texte)
}

/** Numéros de bilan cités par une cellule (« bilan n° N » dans un lien vers le bilan). */
export function renvoisBilan(cellule: string): number[] {
  if (!cellule.includes(ANCRE_BILAN)) return []
  return [...cellule.matchAll(/bilan n° (\d+)/gi)].map((m) => Number(m[1]))
}

const table = lignesDuTableau(readFileSync(TABLE, 'utf8'), '| # | Critère |')
const couche = readFileSync(COUCHE, 'utf8')
const sectionBilan = couche.slice(Math.max(0, couche.indexOf(TITRE_BILAN)))
const bilan = new Map(
  lignesDuTableau(sectionBilan, '| # | Ce qui manque |').map((c) => [Number(c[0]), c] as const),
)

describe('C1 — la table a une ligne par critère du §12', () => {
  it('11 lignes, numérotées de 1 à 11, au verdict connu', () => {
    expect(table.map((c) => c[0])).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'])
    const inconnus = table.filter((c) => !VERDICTS.has(c[4])).map((c) => `${c[0]} : « ${c[4]} »`)
    expect(inconnus, `verdicts hors de couvert / partiel / écart : ${inconnus.join(', ')}`).toEqual([])
  })
})

describe('C2 — chaque preuve citée existe', () => {
  it('le fichier existe et le texte y figure hors commentaire', () => {
    const toutes = table.flatMap((c) => preuves(c[2]).map((p) => ({ critere: c[0], ...p })))
    expect(toutes.length, 'aucune preuve lue : la garde serait creuse').toBeGreaterThanOrEqual(30)
    const fautes = toutes.flatMap(({ critere, fichier, texte }) => {
      const chemin = join(REPO_ROOT, fichier)
      if (!existsSync(chemin)) return [`critère ${critere} : ${fichier} introuvable`]
      return figureDans(readFileSync(chemin, 'utf8'), texte) ? [] : [`critère ${critere} : « ${texte} » absent de ${fichier}`]
    })
    expect(
      fautes,
      `Preuves périmées :\n  ${fautes.join('\n  ')}\n` +
        '→ Un test renommé ou déplacé : mettre à jour docs/invariants/couverture-criteres-diffusion.md.',
    ).toEqual([])
  })
})

describe('C3 — un critère couvert ou partiel a une preuve', () => {
  it('au moins une preuve par ligne couvert ou partiel', () => {
    const vides = table.filter((c) => c[4] !== 'écart' && preuves(c[2]).length === 0).map((c) => c[0])
    expect(vides, `critère(s) sans preuve : ${vides.join(', ')}`).toEqual([])
  })
})

describe('C4 — un partiel ou un écart renvoie au bilan, qui porte sa condition', () => {
  it('le bilan existe dans docs/diffusion/couche.md et n’est pas vide', () => {
    expect(couche.includes(TITRE_BILAN), `titre « ${TITRE_BILAN} » absent de couche.md`).toBe(true)
    expect(bilan.size).toBeGreaterThanOrEqual(20)
  })

  it('chaque ligne partiel ou écart cite une ligne du bilan, qui a une condition de réouverture', () => {
    const fautes = table
      .filter((c) => c[4] !== 'couvert')
      .flatMap((c) => {
        const renvois = renvoisBilan(c[5])
        if (renvois.length === 0) return [`critère ${c[0]} (${c[4]}) : aucun renvoi au bilan`]
        return renvois.flatMap((n) => {
          const ligne = bilan.get(n)
          if (!ligne) return [`critère ${c[0]} : bilan n° ${n} introuvable`]
          const condition = ligne[2] ?? ''
          return condition === '' || /non écrite/i.test(condition)
            ? [`critère ${c[0]} : bilan n° ${n} sans condition de réouverture`]
            : []
        })
      })
    expect(fautes, fautes.join('\n')).toEqual([])
  })

  it('aucune ligne du bilan sans condition de réouverture', () => {
    const sans = [...bilan.values()].filter((c) => !c[2] || /non écrite/i.test(c[2])).map((c) => c[0])
    expect(sans, `lignes du bilan sans condition : ${sans.join(', ')}`).toEqual([])
  })
})

describe('anti-tautologie', () => {
  it('le lecteur de preuves et le détecteur voient une preuve, ignorent un commentaire', () => {
    expect(preuves('`a.ts` « titre un »<br>`b.ts` « deux »')).toEqual([
      { fichier: 'a.ts', texte: 'titre un' },
      { fichier: 'b.ts', texte: 'deux' },
    ])
    expect(figureDans("it('titre un', () => {})", 'titre un')).toBe(true)
    expect(figureDans("// it('titre un')\nit('autre', () => {})", 'titre un')).toBe(false)
  })
})
