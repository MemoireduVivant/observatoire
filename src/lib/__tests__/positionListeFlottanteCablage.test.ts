// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-smartphone-6-liste-flottante-visualviewport` : **GARDE STATIQUE du placement
 * des listes flottantes** (AC3).
 *
 * ## Le mode d'échec
 *
 * **Une liste portalisée placée sur `window.innerHeight` ne casse rien de visible au bureau.** À
 * la souris, sans clavier virtuel, la fenêtre ET la partie visible de l'écran ont la même hauteur :
 * tous les tests passent, la démo passe. Sur une tablette, le clavier virtuel réduit la partie
 * visible et la liste se peint dessous (capture « Per » du PDF smartphone). Quatre composants
 * recopiaient ce calcul l'un de l'autre : la cinquième copie viendrait de la même façon.
 *
 * La règle : toute liste portalisée en `position: fixed` passe par `usePositionListeFlottante`,
 * et aucun de ces fichiers ne lit `window.innerHeight` ni `window.innerWidth`.
 *
 * Découverte : les fichiers de `src/**` qui rendent `createPortal(` ET posent un `position: 'fixed'`
 * (ou son style partagé `styleDePosition(`). Un portail en classe Tailwind `fixed` (modale, feuille)
 * n'est pas une liste ancrée à un champ : hors périmètre.
 *
 * Valve : `position-liste-exempt: <raison>` sur la ligne même, jamais en tête de fichier (une
 * valve de fichier exempterait aussi ce qu'on y ajoutera demain).
 */
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '..', '..')
const VALVE = /position-liste-exempt:/
const PORTAIL = /\bcreatePortal\s*\(/
const FIXE = /position:\s*['"]fixed['"]|\bstyleDePosition\s*\(/
const FENETRE = /\bwindow\s*\.\s*inner(?:Height|Width)\b/
const HOOK = /\busePositionListeFlottante\s*\(/

/** Les quatre listes de la story : la découverte doit au moins les retrouver (anti-vide). */
const CONNUS = [
  'components/CustomSelect.tsx',
  'components/SpeciesAutocomplete.tsx',
  'components/RechercheTaxonUnifiee.tsx',
  'components/ChoroplethTaxoSearch.tsx',
]

function fichiersTs(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      fichiersTs(p, acc)
    } else if (/\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

/** Une liste flottante : un portail ET un placement `fixed`, lus hors commentaires. */
const estListeFlottante = (brut: string) => {
  const propre = stripComments(brut)
  return PORTAIL.test(propre) && FIXE.test(propre)
}

/**
 * Les lectures de la fenêtre hors commentaires, sauf valve sur la ligne BRUTE. `stripComments`
 * préserve les sauts de ligne : les deux vues ont le même numérotage.
 */
function lecturesFenetre(brut: string): number[] {
  const brutes = brut.split('\n')
  return stripComments(brut)
    .split('\n')
    .flatMap((l, i) => (FENETRE.test(l) && !VALVE.test(brutes[i]) ? [i + 1] : []))
}

const decouverts = () =>
  fichiersTs(SRC)
    .map((f) => ({ rel: path.relative(SRC, f).split(path.sep).join('/'), brut: fs.readFileSync(f, 'utf8') }))
    .filter((f) => estListeFlottante(f.brut))

describe('AC3 : les listes flottantes se placent par usePositionListeFlottante', () => {
  it('la découverte retrouve au moins les quatre listes de la story (sinon elle passerait à vide)', () => {
    const rels = decouverts().map((f) => f.rel)
    for (const c of CONNUS) expect(rels, `${c} n'est plus découvert : le motif a dérivé`).toContain(c)
  })

  it('chaque liste découverte appelle usePositionListeFlottante', () => {
    const sansHook = decouverts().filter((f) => !HOOK.test(stripComments(f.brut))).map((f) => f.rel)
    expect(
      sansHook,
      'Ces listes portalisées calculent leur position elles-mêmes :\n  ' + sansHook.join('\n  ') +
        '\n→ passer par `usePositionListeFlottante` (@/hooks/usePositionListeFlottante). ⚠️ Échec MUET : ' +
        'au bureau rien ne change, sur tablette la liste se peint sous le clavier virtuel.',
    ).toEqual([])
  })

  it('aucune ne lit window.innerHeight ni window.innerWidth, sauf valve sur la ligne', () => {
    const fautes = decouverts().flatMap((f) => lecturesFenetre(f.brut).map((l) => `${f.rel}:${l}`))
    expect(
      fautes,
      'La fenêtre ignore le clavier virtuel ; la partie visible (`visualViewport`) le voit :\n  ' + fautes.join('\n  ') +
        '\n→ lire la position rendue par `usePositionListeFlottante`, ou poser `position-liste-exempt: <raison>` sur la ligne.',
    ).toEqual([])
  })
})

describe('AC3 : contrôle anti-tautologie', () => {
  const faute = [
    "import { createPortal } from 'react-dom'",
    'const style = {',
    "  position: 'fixed',",
    '  bottom: window.innerHeight - top,',
    '}',
  ].join('\n')

  it('la faute est découverte, sans hook, et sa lecture de la fenêtre rougit', () => {
    const avecPortail = `${faute}\nreturn createPortal(liste, document.body)`
    expect(estListeFlottante(avecPortail)).toBe(true)
    expect(HOOK.test(avecPortail)).toBe(false)
    expect(lecturesFenetre(avecPortail)).toEqual([4])
  })

  it('le style partagé est découvert aussi (une liste convertie reste sous la garde)', () => {
    expect(estListeFlottante('createPortal(<div style={styleDePosition(p)} />, document.body)')).toBe(true)
  })

  it('un portail sans placement fixed (modale en classe Tailwind) n\'est pas une liste', () => {
    expect(estListeFlottante('createPortal(<div className="fixed inset-0" />, document.body)')).toBe(false)
  })

  it('la valve sur la ligne épargne ; en tête de fichier, non ; en commentaire, rien à épargner', () => {
    expect(lecturesFenetre('const h = window.innerHeight // position-liste-exempt: mesure de diagnostic')).toEqual([])
    expect(lecturesFenetre('// position-liste-exempt: tout le fichier\nconst h = window.innerHeight')).toEqual([2])
    expect(lecturesFenetre('// mesurait sur window.innerHeight, ignorait le clavier')).toEqual([])
  })
})
