// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-26-epaisseur-contours-accueil`, AC12 : **GARDE STATIQUE contre l'épaisseur
 * de contour écrite en dur.** Patron de `previewFetchCablage.test.ts`.
 *
 * ## Le mode d'échec
 *
 * Une couche MapLibre ajoutée demain avec `'line-width': 1` ne casse rien : la carte s'affiche,
 * les tests passent. Simplement, le réglage « Épaisseur des contours » de l'admin ne s'y applique
 * pas, et l'aperçu de l'écran admin ne dit plus vrai pour cette carte-là. Toute propriété
 * `'line-width'` doit donc passer par le module unique `polygonOutline.ts` (`largeurContour`,
 * `largeurSelection`), ou porter une décision écrite.
 *
 * Valve : `line-width-exempt: <raison>`, sur les lignes de la propriété ou dans le commentaire qui
 * la précède immédiatement, jamais en tête de fichier.
 *
 * Pas d'`INV-xxx` : une épaisseur figée ne casse aucun tenant en silence (barre d'admission de
 * `docs/invariants/README.md`).
 *
 * Angles morts hérités des gardes statiques du dépôt : une valeur rangée dans une constante puis
 * passée à `'line-width'` est vue comme fautive (c'est voulu, elle doit venir du module) ; une
 * propriété construite par une clé calculée (`[cle]: 2`) n'est pas vue.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '..', '..')
const VALVE = /line-width-exempt:[ \t]*\S/

/** Le nom de la propriété, entre guillemets simples ou doubles. */
const PROPRIETE = /['"]line-width['"]/g
/**
 * La valeur doit être un appel au module des contours, ou l'une de ses deux largeurs fixes
 * (story `backlog-admin-27`). Les deux noms sont énumérés : une constante locale `LARGEUR_X`
 * reste fautive.
 */
const PORTE = /^(?:(?:largeurContour|largeurSelection)\s*\(|(?:LARGEUR_CONTOUR_TERRITOIRE_PAGE|LARGEUR_SELECTION_EXPORT)\b)/

interface Occurrence {
  fichier: string
  ligne: number
  valeur: string
  valve: boolean
}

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

const ligneDe = (src: string, index: number) => src.slice(0, index).split('\n').length

/** Les lignes de commentaire **contiguës** immédiatement au-dessus de `index` (0-basé). */
function commentaireAttenant(lignes: string[], index: number): string[] {
  const out: string[] = []
  for (let i = index - 1; i >= 0 && /^\s*(\/\/|\*|\/\*|\{\/\*)/.test(lignes[i]); i--) out.unshift(lignes[i])
  return out
}

/**
 * La valeur affectée à la propriété qui finit à `fin` : ce qui suit le `:` d'un littéral d'objet
 * ou la `,` d'un `setPaintProperty(id, 'line-width', valeur)`, en sautant les blancs et les sauts
 * de ligne. Rend aussi l'index où elle commence, pour borner la valve.
 */
function valeurApres(src: string, fin: number): { valeur: string; debut: number } {
  const m = /^\s*[:,]\s*/.exec(src.slice(fin))
  const debut = fin + (m ? m[0].length : 0)
  return { valeur: src.slice(debut, debut + 80).replace(/\s+/g, ' '), debut }
}

/** Toutes les propriétés `'line-width'` (ou `propriete`) d'une source, avec leur valeur et leur valve. */
function occurrencesDans(brut: string, fichier: string, propriete: RegExp = PROPRIETE): Occurrence[] {
  const lignesBrutes = brut.split('\n')
  const propre = stripComments(brut)
  const out: Occurrence[] = []
  const re = new RegExp(propriete.source, 'g')
  let m: RegExpExecArray | null
  while ((m = re.exec(propre)) !== null) {
    const { valeur, debut } = valeurApres(propre, m.index + m[0].length)
    const debutLigne = ligneDe(propre, m.index)
    const finLigne = ligneDe(propre, debut)
    const brutes = [
      ...commentaireAttenant(lignesBrutes, debutLigne - 1),
      ...lignesBrutes.slice(debutLigne - 1, finLigne),
    ].join('\n')
    out.push({ fichier, ligne: debutLigne, valeur, valve: VALVE.test(brutes) })
  }
  return out
}

function occurrences(propriete: RegExp = PROPRIETE): Occurrence[] {
  return fichiersTs(SRC).flatMap((f) => occurrencesDans(fs.readFileSync(f, 'utf8'), path.relative(SRC, f), propriete))
}

const fautives = (o: Occurrence[]) => o.filter((x) => !x.valve && !PORTE.test(x.valeur))
const rapport = (o: Occurrence[], propriete = 'line-width') => o.map((x) => `${x.fichier}:${x.ligne}  '${propriete}' ${x.valeur}`)

describe('AC12 : aucune épaisseur de contour en dur', () => {
  it('toute propriété `line-width` passe par `polygonOutline`, sauf valve', () => {
    const f = rapport(fautives(occurrences()))
    expect(
      f,
      'Ces contours ont une épaisseur écrite en dur :\n  ' +
        f.join('\n  ') +
        '\n→ passer par `largeurContour(paliers, facteur)` ou `largeurSelection()` (@/lib/polygonOutline), ' +
        'ou poser la valve `line-width-exempt: <raison>`.\n' +
        '⚠️ Échec MUET : la carte s’affiche, mais le réglage « Épaisseur des contours » de l’admin ne s’y applique pas.',
    ).toEqual([])
  })

  it('anti-vide : la garde voit bien les contours du dépôt', () => {
    // Occurrences SCANNÉES (valves comprises), jamais les violations.
    expect(occurrences().length).toBeGreaterThanOrEqual(8)
  })

  it('backlog-admin-27 / AC7 : seule subsiste la valve définitive de la carte du monde', () => {
    const avecValve = occurrences().filter((o) => o.valve)
    expect(avecValve.map((o) => o.fichier)).toEqual(['components/especes/RepartitionMondeMap.tsx'.split('/').join(path.sep)])
  })

  it('backlog-admin-27 / AC7 : plus aucune valve provisoire `backlog-admin-27` dans `src`', () => {
    const provisoires = fichiersTs(SRC).filter((f) => /line-width-exempt:[ \t]*backlog-admin-27/.test(fs.readFileSync(f, 'utf8')))
    expect(provisoires.map((f) => path.relative(SRC, f))).toEqual([])
  })
})

describe('AC12 : la garde elle-même', () => {
  it('⚠️ anti-tautologie : un mauvais exemple MULTI-LIGNE est pris, un bon épargné', () => {
    const faute = "paint: {\n  'line-width': [\n    'interpolate', ['linear'], ['zoom'], 5, 1, 15, 2,\n  ],\n}"
    const fauteNombre = "paint: { 'line-color': c, \"line-width\": 2 }"
    const fautePeinture = "map.setPaintProperty('communes-line',\n  'line-width',\n  2,\n)"
    const correct = "paint: {\n  'line-width':\n    largeurContour(PALIERS_CONTOUR_ZONES, f),\n}"
    const correctPeinture = "map.setPaintProperty(\n  'communes-line',\n  'line-width',\n  largeurContour(P, f) as never,\n)"
    expect(fautives(occurrencesDans(faute, 'x.ts'))).toHaveLength(1)
    expect(fautives(occurrencesDans(fauteNombre, 'x.ts'))).toHaveLength(1)
    expect(fautives(occurrencesDans(fautePeinture, 'x.ts'))).toHaveLength(1)
    expect(fautives(occurrencesDans(correct, 'x.ts'))).toHaveLength(0)
    expect(fautives(occurrencesDans(correctPeinture, 'x.ts'))).toHaveLength(0)
    expect(occurrencesDans("'line-width': largeurSelection()", 'x.ts')[0].valeur).toMatch(PORTE)
  })

  it('backlog-admin-27 : les deux largeurs fixes du module passent, une constante locale non', () => {
    expect(fautives(occurrencesDans("paint: { 'line-width': LARGEUR_SELECTION_EXPORT }", 'x.ts'))).toHaveLength(0)
    expect(fautives(occurrencesDans("paint: { 'line-width': LARGEUR_CONTOUR_TERRITOIRE_PAGE, 'line-opacity': 1 }", 'x.ts'))).toHaveLength(0)
    expect(fautives(occurrencesDans("paint: { 'line-width': LARGEUR_LOCALE }", 'x.ts'))).toHaveLength(1)
    expect(fautives(occurrencesDans("paint: { 'line-width': LARGEUR_SELECTION_EXPORT_BIS }", 'x.ts'))).toHaveLength(1)
  })

  it('⚠️ une MENTION en commentaire ne compte pas', () => {
    expect(occurrencesDans("// une propriété `'line-width'` qui ne passe pas par le module\nconst a = 1", 'x.ts')).toEqual([])
    expect(occurrencesDans("/* 'line-width': 2 */ const a = 1", 'x.ts')).toEqual([])
  })

  it('⚠️ la valve est bornée : une ligne de code entre le commentaire et la propriété la coupe', () => {
    const avec = "// line-width-exempt: frontières de pays\npaint: { 'line-width': 0.5 }"
    const coupee = "// line-width-exempt: frontières de pays\nconst x = 1\npaint: { 'line-width': 0.5 }"
    const sansRaison = "// line-width-exempt:\npaint: { 'line-width': 0.5 }"
    expect(fautives(occurrencesDans(avec, 'x.ts'))).toHaveLength(0)
    expect(fautives(occurrencesDans(coupee, 'x.ts'))).toHaveLength(1)
    expect(fautives(occurrencesDans(sansRaison, 'x.ts'))).toHaveLength(1)
  })
})

/**
 * Story `backlog-admin-28-contours-mailles-suivent-le-theme`, AC6 : **aucune couleur de contour
 * littérale.** Un `'line-color': '#2d5016'` ne casse rien : la carte s'affiche, en vert produit, et
 * l'admin qui a choisi la couleur de ses contours dans le thème voit ses cartes mélanger la sienne
 * et celle du produit. La couleur passe par `couleurContourTheme` (@/lib/polygonOutline).
 *
 * Seules exceptions, nommées : les SÉLECTIONS `#cd853f`, figées pour le contraste non textuel
 * (WCAG 1.4.11), comme leur épaisseur. Une exception qui n'existe plus fait rougir la garde.
 */
const PROPRIETE_COULEUR = /['"]line-color['"]/g
const LITTERALE = /^['"`]#/

const EXCEPTIONS_COULEUR: ReadonlyArray<{ fichier: string; valeur: string; raison: string }> = [
  {
    fichier: 'components/Map.tsx',
    valeur: '#cd853f',
    raison: 'commune sélectionnée de la carte d’accueil : contraste WCAG 1.4.11, hors thème',
  },
  {
    fichier: 'utils/mapCapture.ts',
    valeur: '#cd853f',
    raison: 'territoire exporté, la sélection de l’image : contraste WCAG 1.4.11, hors thème',
  },
]

const exceptionDe = (o: Occurrence) =>
  EXCEPTIONS_COULEUR.find((e) => e.fichier.split('/').join(path.sep) === o.fichier && o.valeur.startsWith(`'${e.valeur}'`))

describe('backlog-admin-28 / AC6 : aucune couleur de contour en dur', () => {
  it('toute propriété `line-color` littérale est une sélection nommée', () => {
    const f = rapport(occurrences(PROPRIETE_COULEUR).filter((o) => LITTERALE.test(o.valeur) && !exceptionDe(o)), 'line-color')
    expect(
      f,
      'Ces contours ont une couleur écrite en dur :\n  ' +
        f.join('\n  ') +
        '\n→ passer par `couleurContourTheme(theme, sombre)` (@/lib/polygonOutline).\n' +
        '⚠️ Échec MUET : la carte s’affiche, mais dans le vert du produit, pas la couleur du thème du tenant.',
    ).toEqual([])
  })

  it('chaque exception nommée existe encore (pas d’exception fantôme)', () => {
    const vues = occurrences(PROPRIETE_COULEUR)
    for (const e of EXCEPTIONS_COULEUR) {
      expect(vues.some((o) => exceptionDe(o) === e), `${e.fichier} ${e.valeur}`).toBe(true)
    }
  })

  it('anti-vide : la garde voit bien les couleurs de contour du dépôt', () => {
    expect(occurrences(PROPRIETE_COULEUR).length).toBeGreaterThanOrEqual(8)
  })

  it('la garde elle-même : le vert produit est pris, une variable épargnée', () => {
    const faute = (src: string) =>
      occurrencesDans(src, 'x.ts', PROPRIETE_COULEUR).filter((o) => LITTERALE.test(o.valeur) && !exceptionDe(o))
    expect(faute("paint: {\n  'line-color':\n    '#2d5016',\n}")).toHaveLength(1)
    expect(faute("m.setPaintProperty('x', 'line-color', \"#2d5016\")")).toHaveLength(1)
    expect(faute("paint: { 'line-color': couleurContour, 'line-width': 1 }")).toHaveLength(0)
    // `#cd853f` hors des deux fichiers nommés n'est pas une exception.
    expect(faute("paint: { 'line-color': '#cd853f' }")).toHaveLength(1)
  })
})
