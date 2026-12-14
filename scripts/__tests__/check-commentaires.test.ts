// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/** Tests du cliquet des commentaires : le comptage sur des fixtures en mémoire, puis l'arbre réel. */
import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterAll, describe, it, expect } from 'vitest'
import {
  avecMotsPrives,
  BLOC_MAX_LIGNES,
  FICHIER_MOTS_PRIVES,
  lireMotsPrives,
  comparerAuGel,
  COMPTEURS,
  compterArbre,
  compterTexte,
  extraireCommentaires,
  formaterRapport,
  GEL,
  zoneDe,
  ZONES,
} from '../check-commentaires'

const RACINE = path.resolve(__dirname, '../..')

const lignes = (...l: string[]): string => l.join('\n')

/** Un dossier temporaire par fichier de test, retiré à la fin : rien ne traîne après la suite. */
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mots-tests-'))
afterAll(() => fs.rmSync(TMP, { recursive: true, force: true }))

describe('extraireCommentaires', () => {
  it('rend le texte des commentaires de ligne et de bloc, ligne par ligne', () => {
    const source = lignes('const a = 1 // en fin de ligne', '/* bloc */', 'const b = 2')
    expect(extraireCommentaires(source, 'ts').map((c) => c.texte.trim())).toEqual([
      '// en fin de ligne',
      '/* bloc */',
      '',
    ])
  })

  it('ne prend pas un marqueur écrit dans une chaîne pour un commentaire', () => {
    const source = lignes("const motif = '// story'", 'const glob = "/* AC1 */"')
    expect(extraireCommentaires(source, 'ts').every((c) => c.texte.trim() === '')).toBe(true)
  })

  it('distingue la ligne de commentaire seule de la ligne de code commentée en fin', () => {
    const [fin, seule] = extraireCommentaires(lignes('f() // note', '  // note'), 'ts')
    expect(fin.seule).toBe(false)
    expect(seule.seule).toBe(true)
  })

  it('lit les commentaires SQL et shell par leur marqueur de début de ligne', () => {
    expect(extraireCommentaires(lignes('-- une note', 'SELECT 1'), 'sql')[0].seule).toBe(true)
    const shell = extraireCommentaires(lignes('#!/bin/bash', '# une note', 'ls'), 'shell')
    expect(shell.map((c) => c.seule)).toEqual([false, true, false])
  })
})

describe('compterTexte', () => {
  it('compte une ligne une seule fois par compteur, même si le motif y revient', () => {
    const c = compterTexte('// story backlog-x-1 puis story backlog-y-2', 'ts')
    expect(c.TICKETS).toBe(1)
  })

  it('range chaque motif dans son compteur', () => {
    const source = lignes(
      '// Story backlog-admin-31 (AC4) : moins les clés.',
      '// Décision D-P3 du 2026-10-17.',
      '// Voir la revue de code.',
      '// ⚠️ attention',
      '// Un commentaire sobre.',
    )
    const c = compterTexte(source, 'ts')
    expect(c).toMatchObject({ TICKETS: 1, CRITERES: 2, DATES: 1, RECIT: 1, PICTOGRAMMES: 1 })
  })

  it('ne compte pas le code : une chaîne qui cite une story reste hors du compte', () => {
    const c = compterTexte("const cle = 'backlog-zones-vides' // la clé", 'ts')
    expect(c.TICKETS).toBe(0)
  })

  it(`compte un bloc long au-delà de ${BLOC_MAX_LIGNES} lignes de texte, délimiteurs et lignes vides exclus`, () => {
    const corps = (n: number) => Array.from({ length: n }, (_, i) => ` * ligne ${i + 1}`)
    const juste = lignes('/**', ...corps(BLOC_MAX_LIGNES), ' *', ' */', 'const a = 1')
    const trop = lignes('/**', ...corps(BLOC_MAX_LIGNES + 1), ' */', 'const a = 1')
    expect(compterTexte(juste, 'ts').BLOCS_LONGS).toBe(0)
    expect(compterTexte(trop, 'ts').BLOCS_LONGS).toBe(1)
  })

  it("coupe un bloc à la première ligne de code, et n'y compte pas l'en-tête de licence", () => {
    const moitie = Array.from({ length: 4 }, () => '// texte')
    const coupe = lignes(...moitie, 'const a = 1', ...moitie)
    const licence = lignes('// SPDX-License-Identifier: AGPL-3.0-only', ...moitie, '// texte', '// texte')
    expect(compterTexte(coupe, 'ts').BLOCS_LONGS).toBe(0)
    expect(compterTexte(licence, 'ts').BLOCS_LONGS).toBe(0)
  })
})

describe('zoneDe', () => {
  it('range un chemin dans sa zone, et rend null hors périmètre', () => {
    expect(zoneDe('src/lib/dbSchema.ts')).toBe('produit')
    expect(zoneDe('src/lib/__tests__/dbSchema.test.ts')).toBe('tests')
    expect(zoneDe('src/test/setup.ts')).toBe('tests')
    expect(zoneDe('e2e/accueil.spec.ts')).toBe('tests')
    expect(zoneDe('scripts/create_web_mv.sql')).toBe('scripts')
    expect(zoneDe('scripts/__tests__/check-anchors.test.ts')).toBe('tests')
    expect(zoneDe('docs/tests.md')).toBeNull()
    expect(zoneDe('src/lib/noms.json')).toBeNull()
  })
})

describe('comparerAuGel', () => {
  it("n'échoue que si un compte dépasse son gel, jamais s'il stagne ou descend", () => {
    const auGel = comparerAuGel(GEL, GEL)
    expect(auGel.depassements).toEqual([])

    const zone = ZONES[0]
    const compteur = COMPTEURS[0]
    const monte = { ...GEL, [zone]: { ...GEL[zone], [compteur]: GEL[zone][compteur] + 1 } }
    expect(comparerAuGel(monte, GEL).depassements).toEqual([
      { zone, compteur, compte: GEL[zone][compteur] + 1, gel: GEL[zone][compteur] },
    ])
  })

  it('signale sans échouer un compte descendu sous son gel, à regeler', () => {
    const zone = ZONES[0]
    const compteur = COMPTEURS.find((c) => GEL[zone][c] > 0)
    if (!compteur) return
    const descend = { ...GEL, [zone]: { ...GEL[zone], [compteur]: GEL[zone][compteur] - 1 } }
    const bilan = comparerAuGel(descend, GEL)
    expect(bilan.depassements).toEqual([])
    expect(bilan.aRegeler).toHaveLength(1)
  })
})

describe("le cliquet sur l'arbre", () => {
  const comptes = compterArbre(RACINE)
  const bilan = comparerAuGel(comptes, GEL)

  it('aucun compte ne dépasse son gel', () => {
    const lisibles = bilan.depassements.map((e) => `${e.zone}.${e.compteur} : ${e.compte} > ${e.gel}`)
    expect(lisibles, formaterRapport(comptes, GEL)).toEqual([])
  })

  it('parcourt réellement les trois zones', () => {
    for (const zone of ZONES) expect(comptes[zone].FICHIERS).toBeGreaterThan(50)
  })
})

describe('mots propres au dépôt de travail (fichier facultatif)', () => {
  it('élargissent un motif, et le laissent tel quel sans mots', () => {
    const base = /\brevues?\b/i
    expect(avecMotsPrives(base, undefined)).toBe(base)
    const elargi = avecMotsPrives(base, 'conciliabule')
    expect(elargi.test('vu en conciliabule')).toBe(true)
    expect(elargi.test('vu en revue')).toBe(true)
    expect(elargi.flags).toBe('i')
  })

  it('absent : aucun mot ; illisible : le cliquet s’arrête', () => {
    const racine = fs.mkdtempSync(path.join(TMP, 'mots-'))
    expect(lireMotsPrives(racine)).toEqual({})
    fs.mkdirSync(path.join(racine, path.dirname(FICHIER_MOTS_PRIVES)), { recursive: true })
    fs.writeFileSync(path.join(racine, FICHIER_MOTS_PRIVES), '{ "INCONNU": "x" }')
    expect(() => lireMotsPrives(racine)).toThrow(/INCONNU/)
    fs.writeFileSync(path.join(racine, FICHIER_MOTS_PRIVES), '{ "BLOCS_LONGS": "x" }')
    expect(() => lireMotsPrives(racine)).toThrow(/BLOCS_LONGS/)
    fs.writeFileSync(path.join(racine, FICHIER_MOTS_PRIVES), '{ "RECIT": "(" }')
    expect(() => lireMotsPrives(racine)).toThrow(/check-commentaires\.prive\.json : expression illisible/)
    fs.writeFileSync(path.join(racine, FICHIER_MOTS_PRIVES), '{ "RECIT": "conciliabule" }')
    expect(lireMotsPrives(racine)).toEqual({ RECIT: 'conciliabule' })
  })
})
