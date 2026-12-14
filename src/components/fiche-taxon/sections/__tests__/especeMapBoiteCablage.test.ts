// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-smartphone-13-carte-fiche-espece-bord-a-bord` (D4, D6, AC8) — GARDE de la boîte
 * de la carte d'occurrence.
 *
 * ⚠️ Mode d'échec muet : la carte et ses deux placeholders (montage paresseux, chargeur) doivent
 * avoir le MÊME rectangle, sinon la page saute quand la carte se monte (le décalage que
 * `ESPECE_MAP_HEIGHT_CLASSES` existe pour tuer). Sous 640 px, la carte va au bord de l'écran :
 * un débord posé sur une seule des trois boîtes réintroduirait le saut, en largeur cette fois, et
 * rien ne rougirait. Les trois boîtes tirent donc hauteur ET débord d'un seul objet,
 * `propsBoiteCarte()` de `especeMapHeight.ts`.
 *
 * Ce que la garde ne prouve PAS : le rendu (bord gauche à 0, droit à `innerWidth`). C'est l'E2E
 * `e2e/mobile/carte-fiche-espece-bord-a-bord-smartphone-13.spec.ts`.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'
import { PETIT_MAX } from '@/lib/responsive/breakpoints'
import { propsBoiteCarte, ESPECE_MAP_HEIGHT_CLASSES, ATTR_BORD_ECRAN } from '../especeMapHeight'

const SECTIONS = path.join(process.cwd(), 'src', 'components', 'fiche-taxon', 'sections')

/** Les trois boîtes, et le nombre d'appels à `propsBoiteCarte(` attendu dans chacune. */
const BOITES: Record<string, number> = {
  'EspeceMap.tsx': 1,
  'EspeceMapClientLoader.tsx': 1,
  // Le placeholder du montage paresseux, sorti d'`EspeceCarteOccurrenceSection.tsx` par la story
  // backlog-sommaire-2 (il sert aussi la fiche taxon).
  'PlaceholderCarte.tsx': 1,
}

/** Une boîte qui recopie la hauteur ou pose une largeur à la main, hors de l'objet partagé. */
function fautes(src: string): string[] {
  const code = stripComments(src)
  const trouvees: string[] = []
  if (/\$\{ESPECE_MAP_HEIGHT_CLASSES\}/.test(code)) trouvees.push('hauteur interpolée hors de propsBoiteCarte')
  if (/h-\[480px\]/.test(code)) trouvees.push('hauteur recopiée en littéral')
  if (/data-bord-ecran/.test(code)) trouvees.push('débord posé à la main')
  if (/(?<![\w-])-mx-|mx-\[-|w-screen|ml-\[calc/.test(code)) trouvees.push('largeur posée sur une seule boîte')
  return trouvees
}

const CSS = fs
  .readFileSync(path.join(process.cwd(), 'src', 'styles', 'globals.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, (bloc) => bloc.replace(/[^\n]/g, ' '))

describe('Boîte de la carte d\'occurrence (backlog-smartphone-13)', () => {
  it('`propsBoiteCarte` porte la hauteur partagée et l\'attribut de débord', () => {
    const p = propsBoiteCarte()
    expect(p.className).toContain(ESPECE_MAP_HEIGHT_CLASSES)
    expect(p.className).toMatch(/^relative /)
    // Une largeur fixée annulerait le débord : la boîte ne ferait que glisser.
    expect(p.className).not.toMatch(/\bw-full\b/)
    expect(p[ATTR_BORD_ECRAN]).toBe('')
    expect(propsBoiteCarte('group/carte').className).toMatch(/ group\/carte$/)
  })

  it('les trois boîtes tirent hauteur et débord de `propsBoiteCarte`, aucune ne les recopie', () => {
    for (const [fichier, attendu] of Object.entries(BOITES)) {
      const src = fs.readFileSync(path.join(SECTIONS, fichier), 'utf8')
      const appels = (stripComments(src).match(/\{\.\.\.propsBoiteCarte\(/g) ?? []).length
      expect(appels, `${fichier} : appels à propsBoiteCarte`).toBe(attendu)
      expect(fautes(src), fichier).toEqual([])
    }
  })

  it('le débord reprend la règle de la story 12, sous 640 px seulement, sans second littéral', () => {
    const ouverture = new RegExp(`@media\\s*\\(max-width:\\s*${PETIT_MAX}px\\)\\s*\\{`, 'g')
    const occurrences = [...CSS.matchAll(/\[data-bord-ecran\]/g)].map((m) => m.index!)
    expect(occurrences.length, 'la règle doit exister').toBeGreaterThan(0)
    const plages: Array<[number, number]> = []
    for (let m = ouverture.exec(CSS); m; m = ouverture.exec(CSS)) {
      let prof = 1
      let i = m.index + m[0].length
      for (; i < CSS.length && prof > 0; i++) prof += CSS[i] === '{' ? 1 : CSS[i] === '}' ? -1 : 0
      plages.push([m.index, i])
    }
    for (const i of occurrences) {
      expect(plages.some(([a, b]) => i > a && i < b), `globals.css:${CSS.slice(0, i).split('\n').length}`).toBe(true)
    }
    // Un seul bloc de déclaration pour la zone qui défile ET la carte : la valeur ne vit qu'une fois.
    const regle = CSS.match(/\[data-cadre-stat\]\s*:is\(([^)]*)\)\s*\{([^}]*)\}/)
    expect(regle, 'sélecteur commun `[data-cadre-stat] :is(…)`').not.toBeNull()
    expect(regle![1]).toContain('[data-defile-bord]')
    expect(regle![1]).toContain('[data-bord-ecran]')
    expect(regle![2].replace(/\s+/g, ' ')).toContain('margin-inline: -0.5rem')
  })

  it('témoin : une boîte qui recopie sa hauteur ou pose son débord à la main rougit', () => {
    expect(fautes('<div className={`relative w-full ${ESPECE_MAP_HEIGHT_CLASSES}`} />')).toHaveLength(1)
    expect(fautes('<div className="h-[480px] sm:h-[600px]" />')).toHaveLength(1)
    expect(fautes('<div data-bord-ecran="" />')).toHaveLength(1)
    expect(fautes('<div className="-mx-2" />')).toHaveLength(1)
    expect(fautes('{/* ${ESPECE_MAP_HEIGHT_CLASSES} */}<div {...propsBoiteCarte()} />')).toEqual([])
  })
})
