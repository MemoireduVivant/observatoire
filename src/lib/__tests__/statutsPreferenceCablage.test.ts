// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-statuts-s6` (T4) — **garde statique de câblage** de la préférence de Liste
 * rouge.
 *
 * ⚠️ **Pourquoi une garde STATIQUE et pas un test de comportement.** Le 3ᵉ argument de
 * `classifyStatuts` a une valeur par défaut (`null`) — il le faut, sinon toute la base de
 * tests et les fixtures ne compilent plus. Conséquence : un call-site qui **oublie** de le
 * passer ne casse rien, ne lève rien, et garde exactement le comportement d'avant la story.
 * Sa surface diverge alors seule — la pastille de la card suit la préférence, le cube du taxon
 * non — c'est-à-dire la divergence qu'INV-007 existe pour empêcher, reconstituée par une
 * omission plutôt que par une duplication. Ni le compilateur ni un test de rendu ne peuvent la
 * voir ; ce scan, si. Même figure que `maxZoomCablage2615.test.ts`.
 *
 * ⚠️ Le découpage des commentaires est **partagé** (`src/test/stripComments`) : une copie
 * locale rouvrirait l'angle mort mesuré sur INV-003 (89 lignes de code invisibles au scan).
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const REPO_ROOT = path.resolve(__dirname, '../../..')
const SRC = path.join(REPO_ROOT, 'src')

/**
 * Les portes de la sélection Liste rouge, et le nombre d'arguments qu'un appel DOIT porter
 * pour que la préférence du tenant y arrive.
 *
 * ⚠️ **Les trois `compose*` en font partie, et les oublier laissait quatre portes ouvertes.**
 * Leur paramètre `listePreferee` est optionnel (défaut `null`) exactement comme celui de
 * `classifyStatuts` : un call-site neuf qui l'omet compile, ne lève rien, et sert le verdict
 * d'avant la story pendant que les cards suivent le réglage. Relevé en revue adverse de S6 :
 * la garde disait « les trois portes de la sélection », il y en a six.
 */
const APPELS_SURVEILLES: Readonly<Record<string, number>> = {
  classifyStatuts: 3,
  piluleLrFromBdcRows: 3,
  lrCategorieFromBdcRows: 3,
  // Story `backlog-filtres-especes-3` : la Liste rouge par portée passe par `classifyStatuts`.
  lrParPorteeFromBdcRows: 3,
  // Les composeurs serveur : la préférence est leur DERNIER argument, après `regionRef`.
  composeStatutsParEspece: 3,
  composeTaxonEspecesPayload: 4,
  composeTaxonStatutsCube: 4,
  // Story `backlog-lr-territoire-verdict-partage` (AC3) : la ligne d'origine retenue (même boucle
  // que `classifyStatuts`), et le JOIN client des pages territoire qui l'appelle. La région et la
  // préférence y sont les DEUX derniers arguments : un appel qui les omet garderait l'ordre
  // d'arrivée des lignes, c'est-à-dire le défaut que la story corrige.
  ligneLrRetenue: 3,
  // Story `backlog-patrimoniale-definition-instance` : la définition patrimoniale, 7ᵉ argument.
  joinSpeciesData: 7,
}

function fichiersSource(dir: string): string[] {
  const out: string[] = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name)
    if (e.isDirectory()) {
      // Les tests appellent légitimement avec 1 ou 2 arguments (ils vérifient le défaut).
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      out.push(...fichiersSource(abs))
    } else if (/\.(ts|tsx)$/.test(e.name) && !e.name.endsWith('.d.ts')) {
      out.push(abs)
    }
  }
  return out
}

/**
 * Nombre d'arguments de niveau 1 d'un appel commençant à `start` (index de la parenthèse
 * ouvrante). `null` si l'appel n'est pas refermé dans le fichier (ne devrait pas arriver).
 *
 * ⚠️ **Une VIRGULE FINALE ne compte pas — et sans cette ligne la garde ne mordait plus du
 * tout.** Le compteur d'origine rendait `virgules + 1` : l'appel multi-ligne formaté par
 * Prettier (style majoritaire du dépôt) porte une virgule après son dernier argument, donc
 * `classifyStatuts(\n statuts,\n regionRef,\n)` était compté à **3** et passait la garde avec
 * 2 arguments. C'est précisément l'omission que ce fichier existe pour attraper, et il la
 * laissait passer dès qu'elle était écrite sur trois lignes. Relevé en revue adverse de S6.
 * On compte donc les arguments NON VIDES, pas les séparateurs.
 */
function nbArguments(src: string, start: number): number | null {
  let profondeur = 0
  let args = 0
  /** Le segment courant a-t-il vu autre chose que du blanc ? */
  let segmentRempli = false
  for (let i = start; i < src.length; i++) {
    const c = src[i]
    if (c === '(' || c === '[' || c === '{') {
      profondeur++
      if (profondeur > 1) segmentRempli = true
    } else if (c === ')' || c === ']' || c === '}') {
      profondeur--
      if (profondeur === 0) return args + (segmentRempli ? 1 : 0)
      segmentRempli = true
    } else if (c === ',' && profondeur === 1) {
      if (segmentRempli) args++
      segmentRempli = false
    } else if (profondeur >= 1 && !/\s/.test(c)) segmentRempli = true
  }
  return null
}

/**
 * Neutralise le TEXTE des littéraux de chaîne — `template`, `'…'` et `"…"` — en conservant
 * les interpolations `${…}` des templates.
 *
 * ⚠️ **Sans ça, la garde accusait un innocent** : le SQL du catalogue porte le commentaire
 * `-- ARGUMENT de classifyStatuts (AC6)` **dans** un littéral template, et
 * `stripComments` conserve délibérément le contenu des chaînes (c'est la matière que les
 * autres gardes doivent lire). La prose se lisait donc comme un appel à 1 argument. Un faux
 * positif est moins grave qu'un faux négatif, mais il use la garde : celle qu'on apprend à
 * ignorer ne mord plus.
 * ⚠️ Les interpolations sont CONSERVÉES : `${classifyStatuts(a, b)}` est un vrai appel.
 * ⚠️ **Les guillemets simples et doubles sont masqués eux aussi, et c'est un FAUX NÉGATIF
 * qu'on ferme, pas un faux positif** (relevé en revue adverse de S6) : une virgule vue dans
 * `classifyStatuts(s, ',')` était comptée comme un séparateur, l'appel passait pour en avoir
 * trois, et la garde le laissait filer.
 */
function masquerTexteDesTemplates(src: string): string {
  let out = ''
  /** Délimiteur de la chaîne courante (`` ` ``, `'` ou `"`), ou `null` hors chaîne. */
  let quote: string | null = null
  let profondeurInterp = 0
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quote === null) {
      if (c === '`' || c === "'" || c === '"') quote = c
      out += c
      continue
    }
    if (profondeurInterp > 0) {
      if (c === '{') profondeurInterp++
      else if (c === '}') profondeurInterp--
      out += c
      continue
    }
    // Échappement : le caractère suivant ne peut pas fermer la chaîne.
    if (c === '\\') {
      out += src[i + 1] === '\n' ? ' \n' : '  '
      i++
      continue
    }
    if (quote === '`' && c === '$' && src[i + 1] === '{') {
      profondeurInterp = 1
      out += '${'
      i++
      continue
    }
    if (c === quote) {
      quote = null
      out += c
      continue
    }
    // Les sauts de ligne sont préservés à l'identique (numéros de ligne fiables).
    out += c === '\n' ? '\n' : ' '
  }
  return out
}

interface Appel {
  fichier: string
  ligne: number
  fonction: string
  nbArgs: number
  attendu: number
}

function appelsSousArgumentes(): Appel[] {
  const trouves: Appel[] = []
  for (const abs of fichiersSource(SRC)) {
    const brut = fs.readFileSync(abs, 'utf8')
    const src = masquerTexteDesTemplates(stripComments(brut))
    for (const [fn, attendu] of Object.entries(APPELS_SURVEILLES)) {
      const re = new RegExp(`\\b${fn}\\s*\\(`, 'g')
      let m: RegExpExecArray | null
      while ((m = re.exec(src)) !== null) {
        const avant = src.slice(Math.max(0, m.index - 40), m.index)
        // Déclaration de la fonction elle-même, ou import nommé : pas un appel.
        if (/\b(function|import)\s*$/.test(avant.trimEnd() + ' ')) continue
        if (/\bexport\s+function\s+$/.test(avant)) continue
        const n = nbArguments(src, m.index + m[0].length - 1)
        if (n === null || n >= attendu) continue
        trouves.push({
          fichier: path.relative(REPO_ROOT, abs).split(path.sep).join('/'),
          ligne: src.slice(0, m.index).split('\n').length,
          fonction: fn,
          nbArgs: n,
          attendu,
        })
      }
    }
  }
  return trouves
}

describe('T4 — la préférence de Liste rouge atteint TOUS les call-sites', () => {
  it('aucun appel de la sélection Liste rouge ne perd la préférence en route', () => {
    const manquants = appelsSousArgumentes()
    expect(
      manquants,
      `Ces appels n'ont pas reçu la liste préférée du tenant (3ᵉ argument). Leur surface ` +
        `garderait le verdict d'avant la story, en silence, pendant que les autres suivent ` +
        `le réglage — la divergence card ↔ fiche d'INV-007, par omission :\n` +
        manquants
          .map(
            (a) =>
              `  ${a.fichier}:${a.ligne} — ${a.fonction}() : ${a.nbArgs} argument(s), ${a.attendu} attendus`
          )
          .join('\n')
    ).toEqual([])
  })

  it('le scan MORD réellement (contrôle anti-tautologie)', () => {
    // Un scan qui ne saurait pas compter les arguments passerait tout : on lui donne ici la
    // faute exacte qu'il doit attraper, et une forme correcte qu'il doit laisser passer.
    const faute = 'const c = classifyStatuts(statuts, regionRef)\n'
    const correct = 'const c = classifyStatuts(statuts, regionRef, preferee)\n'
    expect(nbArguments(faute, faute.indexOf('('))).toBe(2)
    expect(nbArguments(correct, correct.indexOf('('))).toBe(3)
    // Un argument objet ou un appel imbriqué ne doit pas fausser le comptage.
    const imbrique = 'classifyStatuts(f(a, b), { x: 1, y: 2 }, p)\n'
    expect(nbArguments(imbrique, imbrique.indexOf('('))).toBe(3)
    // La prose d'un littéral template n'est PAS un appel ; une interpolation, si.
    const prose = 'const sql = `-- ARGUMENT de classifyStatuts (AC6)`\n'
    expect(masquerTexteDesTemplates(prose)).not.toContain('classifyStatuts')
    const interp = 'const x = `${classifyStatuts(a, b)}`\n'
    expect(masquerTexteDesTemplates(interp)).toContain('classifyStatuts(a, b)')
  })

  it('la VIRGULE FINALE ne fabrique pas un argument fantôme', () => {
    // ⚠️ Le trou exact relevé en revue adverse : le style multi-ligne de Prettier — celui
    // que le dépôt écrit partout — pose une virgule après le DERNIER argument. Un compteur
    // de séparateurs lisait 3 là où il n'y en a que 2, et la garde laissait passer
    // l'omission qu'elle existe pour attraper.
    const prettier = 'classifyStatuts(\n  statuts,\n  regionRef,\n)\n'
    expect(nbArguments(prettier, prettier.indexOf('('))).toBe(2)
    const prettierComplet = 'classifyStatuts(\n  statuts,\n  regionRef,\n  preferee,\n)\n'
    expect(nbArguments(prettierComplet, prettierComplet.indexOf('('))).toBe(3)
    // Appel sans argument : zéro, jamais un.
    expect(nbArguments('f()\n', 1)).toBe(0)
  })

  it("une virgule vue DANS une chaîne ne compte pas pour un argument", () => {
    // Second faux négatif du compteur : `classifyStatuts(s, ',')` passait pour 3 arguments.
    const litteral = "classifyStatuts(statuts, ',')\n"
    const masque = masquerTexteDesTemplates(litteral)
    expect(nbArguments(masque, masque.indexOf('('))).toBe(2)
  })

  it('les composeurs serveur sont surveillés eux aussi', () => {
    // La garde n'a de valeur que si elle couvre TOUTES les portes à argument défaillable.
    // Les trois `compose*` ont le même défaut `null` que `classifyStatuts` : les omettre
    // laissait quatre call-sites diverger en silence.
    expect(Object.keys(APPELS_SURVEILLES)).toEqual(
      expect.arrayContaining([
        'composeStatutsParEspece',
        'composeTaxonEspecesPayload',
        'composeTaxonStatutsCube',
      ])
    )
    const cube = 'composeTaxonStatutsCube(obsRows, statutRows, regionRef)\n'
    expect(nbArguments(cube, cube.indexOf('('))).toBeLessThan(
      APPELS_SURVEILLES['composeTaxonStatutsCube']
    )
  })

  it('le JOIN des pages territoire est surveillé (backlog-lr-territoire-verdict-partage)', () => {
    // L'appel d'avant la story, à quatre arguments : il compilerait si la signature retrouvait
    // un défaut, et la page reprendrait sa Liste rouge par ordre d'arrivée.
    const avant = 'joinSpeciesData(synthese, taxonomie, listesRouges, statuts)\n'
    expect(nbArguments(avant, avant.indexOf('('))).toBeLessThan(APPELS_SURVEILLES['joinSpeciesData'])
    const apres = 'joinSpeciesData(synthese, taxonomie, listesRouges, statuts, regionRef, preferee, definition)\n'
    expect(nbArguments(apres, apres.indexOf('('))).toBe(APPELS_SURVEILLES['joinSpeciesData'])
    expect(APPELS_SURVEILLES['ligneLrRetenue']).toBe(3)
  })
})
