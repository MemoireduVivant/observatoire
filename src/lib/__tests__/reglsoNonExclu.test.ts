// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde AC12 de la story `backlog-statuts-s1` — **`REGLSO` reste et COMPTE**.
 *
 * ⚠️ **Cette garde n'existait pas.** La tâche T6 était cochée « test qui rougit sur son
 * exclusion », mais le seul test livré était `expect(TYPES_AU_NOM_TROMPEUR).toContain('REGLSO')`
 * — un littéral opposé au littéral d'à côté, qui ne peut rougir que si l'on édite la constante
 * elle-même. Le commentaire du module l'admettait à demi-mot : « Aucun code ne les filtre — la
 * constante existe pour que quiconque grep `REGLSO` tombe d'abord sur cet avertissement. »
 * C'est un panneau, pas une garde. Relevé en revue adverse le 2026-08-05.
 *
 * **Ce qui est en jeu.** `REGLSO` (« Réglementation sans objet ») a un nom qui trompe et un
 * contenu qui ne trompe pas : 4 731 lignes sur une base réelle, dont `CNPN1` (dérogation soumise à
 * l'avis du Conseil national de la protection de la nature, 1 383 taxons), `NM`, `PV1`, `PV97`.
 * « Sans objet » désigne l'absence de rattachement à un objet **géographique** unique, pas un
 * vide juridique. La filtrer afficherait une **absence** là où il y a une contrainte — un
 * mensonge dans le sens qui rassure, exactement la classe que C1 et C2 existent pour tuer, et
 * parfaitement silencieux : moins de lignes, aucune erreur.
 *
 * ⚠️ **Portée réelle de la garde, sans la surestimer.** Elle attrape l'exclusion écrite comme
 * une **inégalité littérale** ou un `NOT IN` — c'est-à-dire la forme qu'elle prend
 * naturellement quand quelqu'un « nettoie » une liste. Elle NE VOIT PAS une exclusion par
 * whitelist inverse (`IN ('PN','LRN',…)` qui omet `REGLSO`), ni un filtre construit depuis une
 * variable. Même honnêteté que la garde d'INV-007 : c'est un grep, il couvre une famille de
 * silhouettes, pas la classe entière. Le second rideau reste la revue adverse.
 */
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import { stripComments as stripJsComments } from '@/test/stripComments'

const REPO_ROOT = path.resolve(__dirname, '../../..')
const SRC_ROOT = path.join(REPO_ROOT, 'src')
const SCRIPTS_ROOT = path.join(REPO_ROOT, 'scripts')
const SCAN_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.sql']

/**
 * ⚠️ **Le découpage JS/TS vient du module PARTAGÉ** (`src/test/stripComments.ts`), jamais d'une
 * copie locale : sept gardiens du dépôt portaient la même copie maison, dont le trou commun
 * (un `/*` vu DANS une chaîne ouvrait un bloc fantôme) a rendu INV-003 aveugle sur 89 lignes.
 * Un faux négatif de gardien est muet par construction — il rend la CI verte à l'instant précis
 * où elle devrait mordre. Seul le `--` SQL reste local, comme dans le gardien d'INV-007 : il
 * coupe encore un `--` vu en littéral JS, angle mort borné à la ligne et consigné plutôt que masqué.
 */
function stripComments(source: string): string {
  return stripJsComments(source)
    .split('\n')
    .map((line) => {
      const i = line.indexOf('--')
      return i === -1 ? line : line.slice(0, i)
    })
    .join('\n')
}

function walk(dir: string): string[] {
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full))
    else if (SCAN_EXTENSIONS.includes(path.extname(entry.name))) out.push(full)
  }
  return out
}

/**
 * Ce fichier est exclu de son propre scan : il PARLE du motif interdit. Un gardien qui se
 * dénonce lui-même rougit à sa naissance, et la première réaction serait de le supprimer.
 */
const SELF = 'lib/__tests__/reglsoNonExclu.test.ts'

/** Assemblé, jamais littéral : le motif ne doit pas apparaître tel quel dans du code scanné. */
const TYPE = ['REGL', 'SO'].join('')

/**
 * Trois silhouettes d'exclusion, sur code décommenté et espaces normalisés :
 *   - inégalité JS/TS : `!== 'REGLSO'`
 *   - inégalité SQL   : `<> 'REGLSO'` / `!= 'REGLSO'`
 *   - ensemble nié    : `NOT IN ('REGLSO', …)` / `NOT LIKE 'REGLSO'`
 */
const MOTIFS = [
  new RegExp(`(?:!==?|<>)\\s*['"\`]${TYPE}['"\`]`, 'gi'),
  new RegExp(`\\bnot\\s+(?:in|like)\\s*\\(?\\s*['"\`][^'"\`]*${TYPE}`, 'gi'),
]

interface Violation {
  file: string
  extrait: string
}

function trouverExclusions(roots: string[] = [SRC_ROOT, SCRIPTS_ROOT]): Violation[] {
  const violations: Violation[] = []
  for (const root of roots) {
    for (const abs of walk(root)) {
      const rel = path.relative(REPO_ROOT, abs).split(path.sep).join('/')
      if (rel.endsWith(SELF)) continue
      const code = stripComments(fs.readFileSync(abs, 'utf8')).replace(/\s+/g, ' ')
      for (const motif of MOTIFS) {
        for (const m of code.matchAll(motif)) {
          violations.push({ file: rel, extrait: m[0].slice(0, 160) })
        }
      }
    }
  }
  return violations
}

describe('AC12 — `Réglementation sans objet` n’est exclue NULLE PART', () => {
  it(`aucun filtre n’écarte le type au nom trompeur dans \`src/**\` ni \`scripts/**\``, () => {
    const violations = trouverExclusions()
    const rapport = violations.map((v) => `  · ${v.file} → ${v.extrait}`).join('\n')
    expect(
      violations,
      violations.length
        ? `Le type au nom trompeur est filtré quelque part — cela afficherait une ABSENCE ` +
            `là où il y a une contrainte juridique réelle (4 731 lignes, dont CNPN1 sur ` +
            `1 383 taxons). La garde contre le compteur qui flatte est portée par le LIBELLÉ ` +
            `(« espèces PORTANT un statut de Réglementation »), jamais par une exclusion de ` +
            `données :\n${rapport}`
        : ''
    ).toEqual([])
  })

  it('le scan MORD réellement (contrôle anti-tautologie)', () => {
    // Si ce contrôle passait au vert en même temps que le test précédent, c'est que le motif
    // ne détecte rien. Formes reconstituées depuis des fragments, jamais littérales.
    const fautes = [
      `lignes.filter((l) => l.cd_type_statut !== '${TYPE}')`,
      `lignes.filter((l) => l.cd_type_statut !== "${TYPE}")`,
      `WHERE v.cd_type_statut <> '${TYPE}'`,
      `WHERE v.cd_type_statut != '${TYPE}'`,
      `WHERE v.cd_type_statut NOT IN ('${TYPE}', 'SENSNAT')`,
      `AND v.cd_type_statut NOT LIKE '${TYPE}'`,
    ]
    for (const faute of fautes) {
      expect(
        MOTIFS.some((m) => new RegExp(m.source, 'i').test(faute)),
        `motif aveugle sur : ${faute}`
      ).toBe(true)
    }
  })

  it('… et ne tire pas sur du code légitime', () => {
    const innocents = [
      `if (type === '${TYPE}') marquerCommeTrompeur()`,
      `TYPES_AU_NOM_TROMPEUR.includes('${TYPE}')`,
      `WHERE v.cd_type_statut = '${TYPE}'`,
      `if (famille !== 'SENSIBILITE') afficher()`,
    ]
    for (const innocent of innocents) {
      expect(
        MOTIFS.some((m) => new RegExp(m.source, 'i').test(innocent)),
        `faux positif sur : ${innocent}`
      ).toBe(false)
    }
  })
})
