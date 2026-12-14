// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-12` (AC3, AC7, Q2) : « Patrimoniales » a UNE définition, lue par
 * le territoire (liste et export), la fiche taxon et le raccourci de l'accueil Espèce.
 *
 * Story `backlog-patrimoniale-definition-instance` (AC1, AC2, décision D-LR3) : la définition est
 * celle de l'INSTANCE, passée à chaque appel. Défaut : CR, EN, VU, NT et les disparues (RE, EX,
 * EW, CR*), plus la protection ; DD n'en est plus.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'
import { DEFINITION_PATRIMONIALE_DEFAUT, estPatrimoniale, lrPatrimoniale, type DefinitionPatrimoniale } from '../patrimoniale'

const DEFAUT = DEFINITION_PATRIMONIALE_DEFAUT

describe('estPatrimoniale, définition par défaut (D-LR3)', () => {
  it.each([
    ['CR', false, true],
    ['EN', false, true],
    ['VU', false, true],
    ['NT', false, true],
    // D4 : une espèce disparue non protégée est patrimoniale (13 RE sur Cap Biodiversité).
    ['RE', false, true],
    ['EX', false, true],
    ['EW', false, true],
    ['CR*', false, true],
    // D-LR3 : DD sort de la définition par défaut (44 espèces sur Cap Biodiversité).
    ['DD', false, false],
    ['LC', false, false],
    ['NA', false, false],
    ['NE', false, false],
    [null, false, false],
    [undefined, false, false],
    // Protégée : patrimoniale quelle que soit la Liste rouge.
    ['LC', true, true],
    ['DD', true, true],
    [null, true, true],
  ] as const)('LR %s, protégée %s ⇒ %s', (lrCode, protegee, attendu) => {
    expect(estPatrimoniale({ lrCode, protegee }, DEFAUT)).toBe(attendu)
  })

  it('le code est comparé rogné et en majuscules (volet « normalisation » d’INV-007)', () => {
    expect(estPatrimoniale({ lrCode: 'vu', protegee: false }, DEFAUT)).toBe(true)
    expect(estPatrimoniale({ lrCode: ' re ', protegee: false }, DEFAUT)).toBe(true)
    expect(estPatrimoniale({ lrCode: 'cr*', protegee: false }, DEFAUT)).toBe(true)
    expect(lrPatrimoniale('  ', DEFAUT)).toBe(false)
  })

  it('le défaut retient exactement CR, EN, VU, NT, RE, EX, EW, CR* et la protection', () => {
    expect([...DEFAUT.categoriesLr].sort()).toEqual(['CR', 'CR*', 'EN', 'EW', 'EX', 'NT', 'RE', 'VU'])
    expect(DEFAUT.protection).toBe(true)
  })
})

describe('estPatrimoniale, définition réglée par l’instance', () => {
  it('protection: false — une LC protégée n’est plus patrimoniale', () => {
    const def: DefinitionPatrimoniale = { categoriesLr: DEFAUT.categoriesLr, protection: false }
    expect(estPatrimoniale({ lrCode: 'LC', protegee: true }, def)).toBe(false)
    expect(estPatrimoniale({ lrCode: null, protegee: true }, def)).toBe(false)
    // La Liste rouge, elle, compte toujours.
    expect(estPatrimoniale({ lrCode: 'VU', protegee: true }, def)).toBe(true)
  })

  it('categoriesLr = {CR} — une EN non protégée n’est plus patrimoniale', () => {
    const def: DefinitionPatrimoniale = { categoriesLr: new Set(['CR']), protection: true }
    expect(estPatrimoniale({ lrCode: 'EN', protegee: false }, def)).toBe(false)
    expect(estPatrimoniale({ lrCode: 'CR', protegee: false }, def)).toBe(true)
    expect(estPatrimoniale({ lrCode: 'EN', protegee: true }, def)).toBe(true)
  })

  it('liste vide : seule la protection compte', () => {
    const def: DefinitionPatrimoniale = { categoriesLr: new Set(), protection: true }
    expect(estPatrimoniale({ lrCode: 'CR', protegee: false }, def)).toBe(false)
    expect(estPatrimoniale({ lrCode: 'CR', protegee: true }, def)).toBe(true)
  })

  it('une instance peut rendre DD patrimoniale', () => {
    const def: DefinitionPatrimoniale = { categoriesLr: new Set(['DD']), protection: false }
    expect(estPatrimoniale({ lrCode: 'dd', protegee: false }, def)).toBe(true)
  })
})

/**
 * Garde de la factorisation : l'ensemble patrimonial par défaut n'est écrit qu'ici. Une copie
 * ailleurs (le défaut d'aujourd'hui, ou l'ancien `['CR', 'EN', 'VU', 'NT', 'DD']`, quel que soit
 * l'ordre) rouvrirait la divergence : une surface dirait « patrimoniale » sans lire le réglage de
 * l'instance.
 */
describe('une seule définition dans le dépôt', () => {
  const RACINE = path.join(__dirname, '..', '..')
  const fichiers = (dir: string, acc: string[] = []): string[] => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name !== '__tests__' && e.name !== 'node_modules') fichiers(p, acc)
      } else if (/\.tsx?$/.test(e.name)) acc.push(p)
    }
    return acc
  }
  // Un tableau littéral fait uniquement de codes UICN.
  const CODE = String.raw`['"](?:CR\*|CR|EN|VU|NT|DD|RE|EX|EW|LC|NA|NE)['"]`
  const LITTERAL = new RegExp(String.raw`\[\s*${CODE}(?:\s*,\s*${CODE})*\s*,?\s*\]`, 'g')
  const ENSEMBLES_INTERDITS = [
    ['CR', 'CR*', 'EN', 'EW', 'EX', 'NT', 'RE', 'VU'],
    ['CR', 'DD', 'EN', 'NT', 'VU'],
  ].map((e) => e.join('|'))

  const copiesDans = (src: string): string[] => {
    const copies: string[] = []
    for (const m of src.matchAll(LITTERAL)) {
      const codes = [...new Set(m[0].match(/CR\*|CR|EN|VU|NT|DD|RE|EX|EW|LC|NA|NE/g))].sort().join('|')
      if (ENSEMBLES_INTERDITS.includes(codes)) copies.push(m[0])
    }
    return copies
  }

  it('la sonde mord : elle voit le défaut et l’ancien ensemble, dans n’importe quel ordre', () => {
    expect(copiesDans(`const x = new Set(['NT', 'CR*', 'EN', 'RE', 'EX', 'EW', 'VU', 'CR'])`)).toHaveLength(1)
    expect(copiesDans(`const x = ['DD', 'CR', 'EN', 'VU', 'NT']`)).toHaveLength(1)
    // Les constantes nommées voisines (menace, disparues) ne sont pas la définition.
    expect(copiesDans(`const x = ['CR', 'EN', 'VU', 'NT']`)).toHaveLength(0)
    expect(copiesDans(`const x = ['EX', 'EW', 'RE', 'CR*']`)).toHaveLength(0)
  })

  it('aucun autre module ne recopie l’ensemble patrimonial', () => {
    const copies: string[] = []
    for (const f of fichiers(RACINE)) {
      if (f.endsWith(`${path.sep}lib${path.sep}patrimoniale.ts`)) continue
      for (const c of copiesDans(stripComments(fs.readFileSync(f, 'utf8')))) copies.push(`${path.relative(RACINE, f)} : ${c}`)
    }
    expect(copies).toEqual([])
  })
})
