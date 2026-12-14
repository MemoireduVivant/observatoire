// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-cliquables-3` (AC5, D3-3) : toute couche cliquable d'une carte montre la main.
 *
 * La fiche espèce ouvrait le panneau d'une maille au clic sans jamais poser la main : rien ne
 * rougissait, le visiteur balayait la carte au hasard. La règle : une couche passée à
 * `.on('click', <couche>, …)` est passée à `brancherCurseurCouches(` dans le même fichier, sinon
 * la ligne du clic porte la valve `curseur-couche-exempt: <raison>`.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '../../../test/stripComments'
import { ligneValvee, type Fichier } from '../../../test/valveAdminUi'

const SRC = path.join(__dirname, '..', '..', '..')
/** Le motif est sur la ligne de la valve : `\s*` sauterait le retour à la ligne et lirait le code. */
const VALVE_CURSEUR = /curseur-couche-exempt:[^\S\n]*[\p{L}\d]/u
/** `.on('click', <identifiant ou littéral>,` : un clic DE COUCHE, pas le clic global de la carte. */
const MOTIF_CLIC_COUCHE = /\.on\(\s*['"]click['"]\s*,\s*([A-Za-z_$][\w$]*|'[^']*'|"[^"]*")\s*,/g
const MOTIF_BRANCHEMENT = /brancherCurseurCouches\(\s*[\w$.]+\s*,\s*\[([^\]]*)\]/g

function fichiers(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      fichiers(p, acc)
    } else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

/** Un identifiant ou un littéral, ramené à une forme comparable (`'a'` et `"a"` se valent). */
const normaliser = (jeton: string) => jeton.trim().replace(/^['"](.*)['"]$/, '"$1"')

interface Constat {
  /** Couches cliquables vues (valvées comprises), en `chemin:ligne couche`. */
  cliquables: string[]
  /** Couches cliquables sans branchement ni valve. */
  fautes: string[]
}

function constater(liste: Fichier[]): Constat {
  const cliquables: string[] = []
  const fautes: string[] = []
  for (const f of liste) {
    const propre = stripComments(f.contenu)
    const branchees = new Set<string>()
    for (const m of propre.matchAll(MOTIF_BRANCHEMENT)) {
      m[1].split(',').map(normaliser).filter(Boolean).forEach((c) => branchees.add(c))
    }
    const brutes = f.contenu.split('\n')
    const propres = propre.split('\n')
    propres.forEach((ligne, i) => {
      for (const m of ligne.matchAll(MOTIF_CLIC_COUCHE)) {
        const couche = normaliser(m[1])
        const ou = `${f.chemin}:${i + 1} ${couche}`
        cliquables.push(ou)
        if (branchees.has(couche) || ligneValvee(brutes, propres, i, VALVE_CURSEUR)) continue
        fautes.push(ou)
      }
    })
  }
  return { cliquables, fautes }
}

const reels = (): Fichier[] =>
  fichiers(SRC).map((f) => ({ chemin: path.relative(SRC, f), contenu: fs.readFileSync(f, 'utf8') }))

describe('cartes · la main sur chaque couche cliquable (backlog-cliquables-3)', () => {
  it('toute couche passée à `.on(\'click\', couche, …)` est branchée à `brancherCurseurCouches`', () => {
    const { fautes } = constater(reels())
    expect(
      fautes,
      'Une couche qui ouvre quelque chose au clic montre la main : passer la couche à ' +
        'brancherCurseurCouches(map, [...]) au même endroit que son clic, ou poser ' +
        '`curseur-couche-exempt: <raison>` sur la ligne du clic :\n' + fautes.join('\n'),
    ).toEqual([])
  })

  it('anti-vide : la garde voit au moins les six couches cliquables des trois cartes', () => {
    const { cliquables } = constater(reels())
    expect(cliquables.length, cliquables.join('\n')).toBeGreaterThanOrEqual(6)
  })

  it('anti-tautologie : un clic de couche sans branchement rougit, avec valve il passe', () => {
    const sans = `map.on('click', COUCHE, (e) => ouvrir(e))\nmap.on('click', (e) => fermer(e))\n`
    expect(constater([{ chemin: 'sans.tsx', contenu: sans }]).fautes).toEqual(['sans.tsx:1 COUCHE'])

    const valve = `// curseur-couche-exempt: la couche ne fait que fermer un panneau\nmap.on('click', COUCHE, f)\n`
    expect(constater([{ chemin: 'valve.tsx', contenu: valve }]).fautes).toEqual([])

    const valveVide = `// curseur-couche-exempt:\nmap.on('click', COUCHE, f)\n`
    expect(constater([{ chemin: 'vide.tsx', contenu: valveVide }]).fautes).toHaveLength(1)

    const branche = `m.on('click', 'communes-fill', f)\nbrancherCurseurCouches(m, ["communes-fill"])\n`
    expect(constater([{ chemin: 'ok.tsx', contenu: branche }]).fautes).toEqual([])

    const autreCouche = `map.on('click', A, f)\nbrancherCurseurCouches(map, [B])\n`
    expect(constater([{ chemin: 'autre.tsx', contenu: autreCouche }]).fautes).toEqual(['autre.tsx:1 A'])

    const enCommentaire = `map.on('click', A, f)\n// brancherCurseurCouches(map, [A])\n`
    expect(constater([{ chemin: 'com.tsx', contenu: enCommentaire }]).fautes).toEqual(['com.tsx:1 A'])
  })
})
