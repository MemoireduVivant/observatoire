// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GARDE STATIQUE DE DÉPÔT — tout compte d'observations d'une fiche passe par le SÉLECTEUR DE SOURCE
 * (story `backlog-comptage-obs-distinctes-3-fiches-filtrees`, D6 / AC21).
 *
 * ⛔ CE QU'ELLE PROTÈGE. Sans lieu posé, une somme de `nb_obs` sur la matière de ZONE d'une fiche
 * (`rows`, `obsFiltrables`) additionne des RATTACHEMENTS : une observation à cheval sur deux communes
 * y compte deux fois, et pas uniformément dans le temps (INV-009). Le sélecteur de source
 * (`ficheBaseUniverse`, `src/lib/fiches/selectors.ts`) rend alors la matière DISTINCTE. Un call-site
 * qui filtre ou réduit la matière brute SANS passer par lui ne casse RIEN de visible : la page se
 * rend, les tests de rendu (qui n'ont qu'une zone par observation) restent verts, et la fiche affiche
 * deux chiffres qui se contredisent. Le compilateur ne voit que les paramètres OBLIGATOIRES de
 * `ficheBaseUniverse` / `redriveSurface` ; il ne voit pas un call-site qui les CONTOURNE.
 *
 * Trois rideaux, sur `src/lib/fiches/**`, `src/components/fiche-taxon/**` et `src/hooks/useFiche*` :
 *   R1 — `filterRows(` / `filterRowsExcludingAxis(` / `filterRowsExcludingYearSelection(` hors des
 *        deux modules du moteur : le premier argument est `ficheBaseUniverse(…)`, ou une variable
 *        du même fichier initialisée par `ficheBaseUniverse(…)` ;
 *   R2 — un réducteur `…FromRows(` appelé DIRECTEMENT sur une matière brute du store (ou du hook
 *        grain-ligne) : il n'a vu ni le lieu, ni la source ;
 *   R3 — `.reduce(` sur une matière brute.
 * Valve : `comptage-source-exempt: <raison>` sur la ligne précédente (bornée à UNE ligne, raison
 * obligatoire) — pour un usage qui ne compte PAS d'observations (appartenance, ascendance…).
 *
 * ⚠️ Découpage des commentaires : le module partagé `src/test/stripComments.ts`, jamais une copie.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

const SRC = path.join(__dirname, '..', '..')
const RACINES = [
  path.join('lib', 'fiches'),
  path.join('components', 'fiche-taxon'),
  'hooks',
]
/** Les deux modules du MOTEUR : ils définissent le filtrage et la source, ils y ont droit. */
const MOTEUR = new Set([
  path.join('lib', 'fiches', 'selectors.ts'),
  path.join('lib', 'fiches', 'redriveEngine.ts'),
])

const VALVE = /comptage-source-exempt\s*:\s*\S/
const FILTRAGE = /\b(filterRows|filterRowsExcludingAxis|filterRowsExcludingYearSelection)\(/g
/** Matières brutes d'une fiche, telles qu'elles s'écrivent aux sites d'appel. */
const BRUTES_FIXES = ['obsFiltrables', 'obsDistinctes', 'rowsDistinctes', 'obsData.rows', 'obsData.distinct', 'territoires?.rows']

/**
 * Sélecteurs SOURCE-AWARE : exportés par `selectors.ts` et appliquant eux-mêmes la source
 * (`ficheBaseUniverse(` ou l'univers de zone privé `universZone(`) dans leur corps. Les appeler sur
 * la matière brute est le contrat — R2 ne les vise pas. AUTO-DÉCOUVERTS, jamais listés à la main :
 * un sélecteur neuf qui oublierait la source ne bénéficierait pas de l'exemption.
 */
function selecteursSourceAware(): Set<string> {
  const code = stripComments(fs.readFileSync(path.join(SRC, 'lib', 'fiches', 'selectors.ts'), 'utf8'))
  const out = new Set<string>()
  const decl = [...code.matchAll(/export function (\w+)\s*[<(]/g)]
  decl.forEach((m, i) => {
    const corps = code.slice(m.index ?? 0, decl[i + 1]?.index ?? code.length)
    if (/\b(ficheBaseUniverse|universZone)\(/.test(corps.slice(m[0].length))) out.add(m[1])
  })
  return out
}
const SOURCE_AWARE = selecteursSourceAware()

function fichiers(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__') continue
      fichiers(p, acc)
    } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
      const rel = path.relative(SRC, p)
      if (rel.startsWith('hooks') && !/^hooks[\\/]useFiche/.test(rel)) continue
      acc.push(p)
    }
  }
  return acc
}

/** Premier argument d'un appel dont la parenthèse ouvrante est à `ouvrante` (profondeur 0). */
function premierArgument(code: string, ouvrante: number): string {
  let prof = 0
  for (let i = ouvrante + 1; i < code.length; i++) {
    const c = code[i]
    if (c === '(' || c === '[' || c === '{') prof++
    else if (c === ')' || c === ']' || c === '}') {
      if (prof === 0) return code.slice(ouvrante + 1, i).trim()
      prof--
    } else if (c === ',' && prof === 0) return code.slice(ouvrante + 1, i).trim()
  }
  return ''
}

function echapper(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Violations d'un fichier (numéros de ligne 1-based). `moteur` = fichier exempté de R1. */
export function violations(contenu: string, moteur = false): { n: number; regle: string; extrait: string }[] {
  const brutes = contenu.split('\n')
  const valves = new Set<number>()
  brutes.forEach((l, i) => { if (VALVE.test(l)) valves.add(i + 2) })
  const code = stripComments(contenu)
  const ligneDe = (idx: number) => code.slice(0, idx).split('\n').length
  const out: { n: number; regle: string; extrait: string }[] = []
  const pousser = (idx: number, regle: string, extrait: string) => {
    const n = ligneDe(idx)
    if (!valves.has(n)) out.push({ n, regle, extrait })
  }

  // Matières brutes : les fixes + toute variable lue directement du store fiche.
  const brutesFichier = new Set(BRUTES_FIXES)
  for (const m of code.matchAll(/const\s+(\w+)\s*=\s*useFicheStore\(\(\w+\)\s*=>\s*\w+\.(rows|obsFiltrables|obsDistinctes)\)/g)) {
    brutesFichier.add(m[1])
  }
  // Variables initialisées par le sélecteur de source (autorisées en tête de filtrage).
  const issuesDeLaSource = new Set<string>()
  for (const m of code.matchAll(/const\s+(\w+)\s*=\s*ficheBaseUniverse\(/g)) issuesDeLaSource.add(m[1])

  if (!moteur) {
    for (const m of code.matchAll(FILTRAGE)) {
      const ouvrante = (m.index ?? 0) + m[0].length - 1
      const arg = premierArgument(code, ouvrante)
      if (arg.startsWith('ficheBaseUniverse(') || issuesDeLaSource.has(arg)) continue
      pousser(m.index ?? 0, 'R1', `${m[1]}(${arg}, …)`)
    }
  }
  const alternatives = [...brutesFichier].map(echapper).join('|')
  const reducteurBrut = new RegExp(`\\b(\\w+FromRows)\\(\\s*(${alternatives})\\s*[,)]`, 'g')
  for (const m of code.matchAll(reducteurBrut)) {
    if (SOURCE_AWARE.has(m[1])) continue
    pousser(m.index ?? 0, 'R2', `${m[1]}(${m[2]})`)
  }
  const reduceBrut = new RegExp(`(?<![\\w.])(${alternatives})\\.reduce\\(`, 'g')
  for (const m of code.matchAll(reduceBrut)) pousser(m.index ?? 0, 'R3', `${m[1]}.reduce(…)`)
  return out
}

describe('D6 — tout compte d’observations de fiche passe par le sélecteur de source', () => {
  it('aucun filtrage ni réduction de la matière brute hors de ficheBaseUniverse', () => {
    const fautifs: string[] = []
    for (const racine of RACINES) {
      for (const f of fichiers(path.join(SRC, racine))) {
        const rel = path.relative(SRC, f)
        for (const v of violations(fs.readFileSync(f, 'utf8'), MOTEUR.has(rel))) {
          fautifs.push(`src/${rel}:${v.n} [${v.regle}] ${v.extrait}`)
        }
      }
    }
    expect(
      fautifs,
      'Ces sites filtrent ou réduisent la matière d’une fiche sans passer par le sélecteur de source\n' +
        '(`ficheBaseUniverse` / `redriveSurface`, src/lib/fiches/selectors.ts) : sans lieu posé, ils\n' +
        'additionneraient des rattachements de communes (INV-009). Passer par le moteur, ou poser\n' +
        '« comptage-source-exempt: <raison> » sur la ligne précédente si aucune observation n’est comptée.\n\n' +
        fautifs.join('\n'),
    ).toEqual([])
  })

  it('le moteur existe et porte bien le sélecteur (sinon la garde se tairait)', () => {
    const sel = stripComments(fs.readFileSync(path.join(SRC, 'lib', 'fiches', 'selectors.ts'), 'utf8'))
    expect(sel).toMatch(/export function sourceComptageObs\(/)
    expect(sel).toMatch(/export function ficheBaseUniverse</)
    // L'auto-découverte voit les sélecteurs qui appliquent la source, et pas les réducteurs purs.
    for (const k of ['deriveKpiFromRows', 'deriveTaxonKpiFromRows', 'especesFromRows', 'deriveFiltreSansObservation']) {
      expect(SOURCE_AWARE.has(k), k).toBe(true)
    }
    expect(SOURCE_AWARE.has('taxonKpiFromRows')).toBe(false)
    expect(SOURCE_AWARE.has('compositionTaxoFromRows')).toBe(false)
  })
})

describe('D6 — anti-tautologie : la garde voit les trois fautes qu’elle interdit', () => {
  const tete = "const obsFiltrables = useFicheStore((s) => s.obsFiltrables)\nconst rows = useFicheStore((s) => s.rows)\n"

  it('R1 — filtrage de la matière brute', () => {
    expect(violations(`${tete}const k = filterRows(obsFiltrables, filters, opts)\n`)).toMatchObject([{ regle: 'R1' }])
    expect(violations(`${tete}const k = filterRowsExcludingYearSelection(rows, filters)\n`)).toMatchObject([{ regle: 'R1' }])
  })

  it('R2 — réducteur appelé sur la matière brute', () => {
    expect(violations(`${tete}const a = annuelFromRows(obsFiltrables)\n`)).toMatchObject([{ regle: 'R2' }])
    expect(violations(`${tete}const a = phenoFromRows(rows)\n`)).toMatchObject([{ regle: 'R2' }])
    expect(violations(`const e = topEspecesFromRows(obsData.rows)\n`)).toMatchObject([{ regle: 'R2' }])
  })

  it('R3 — somme manuelle sur la matière brute', () => {
    expect(violations(`${tete}const n = obsFiltrables.reduce((a, r) => a + r.nb_obs, 0)\n`)).toMatchObject([{ regle: 'R3' }])
  })

  it('les formes JUSTES passent : moteur, source en tête, variable issue de la source, lambda', () => {
    expect(violations(`${tete}const a = redriveSurface(obsFiltrables, filters, annuelFromRows, { distinct: obsDistinctes })\n`)).toEqual([])
    expect(violations(`${tete}const u = filterRows(ficheBaseUniverse(obsFiltrables, f, cy, obsDistinctes), f, o)\n`)).toEqual([])
    expect(violations(`${tete}const base = ficheBaseUniverse(obsFiltrables, f, cy, obsDistinctes)\nconst p = filterRowsExcludingAxis(base, f, 'mois', o)\n`)).toEqual([])
    expect(violations(`const b = redriveSurface(x, f, (rows) => groupesBubbleFromRows(rows, { g }), o)\n`)).toEqual([])
  })

  it('la valve couvre la ligne suivante seulement, et exige une raison', () => {
    const couvert = `${tete}// comptage-source-exempt: appartenance, aucun compte\nconst ok = filterRows(obsFiltrables, f).length > 0\n`
    expect(violations(couvert)).toEqual([])
    const sansRaison = `${tete}// comptage-source-exempt:\nconst ok = filterRows(obsFiltrables, f).length > 0\n`
    expect(violations(sansRaison)).toHaveLength(1)
  })

  it('un commentaire qui cite la faute ne rougit pas', () => {
    expect(violations(`${tete}// jamais annuelFromRows(obsFiltrables) ici\n`)).toEqual([])
  })
})
