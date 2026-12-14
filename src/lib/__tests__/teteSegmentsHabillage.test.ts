// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde anti-dérive de la peinture des segments de tête en large (story
 * `backlog-mobile-9-tete-fiche-cadres-separes-ordinateur`, D8/D10c).
 *
 * À 1024 et plus, les trois segments de la tête de fiche (retour, titre, actions) ne portent pas
 * `.modern-card` : la classe est sur le groupe qui les contient, peint sous 1024 et passé en
 * `display: contents` au-dessus. Ils sont peints par une règle DÉDIÉE de `globals.css`, qui
 * RECOPIE l'habillage de `.modern-card`. Le jour où quelqu'un ampute cette copie (un
 * `backdrop-filter` retiré, des pseudo-éléments oubliés), la tête de fiche perd son verre sur
 * ordinateur et RIEN ne rougit : aucun test ne lit un fond.
 *
 * Cette garde ne vérifie pas les VALEURS (le gate visuel s'en charge, et `.modern-card` peut
 * évoluer) : elle vérifie que la règle déclare chaque propriété d'habillage, sous la borne 1024,
 * et que ses `::before` / `::after` existent.
 *
 * ⚠️ Le témoin en mémoire passe par LA MÊME fonction pure que le disque : une garde qui ne sait
 * pas rougir ne garde rien.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { LARGE_MIN } from '@/lib/responsive/breakpoints'

const CHEMIN_GLOBALS = path.join(process.cwd(), 'src', 'styles', 'globals.css')
const SELECTEUR = '[data-tete-fiche] [data-cadre-tete]'
const MEDIA_LARGE = `@media (min-width: ${LARGE_MIN}px)`

/** Les propriétés d'habillage de `.modern-card` que la copie doit déclarer. */
const PROPRIETES_REQUISES = ['background', 'backdrop-filter', 'border-radius', 'box-shadow', 'padding'] as const

interface Bloc {
  selecteurs: string[]
  parents: string[]
  corps: string
}

/** Les blocs feuilles d'une feuille CSS, avec la pile de leurs en-têtes englobants. */
function blocsFeuilles(css: string): Bloc[] {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const pile: Array<{ entete: string; corps: string; aEnfant: boolean }> = []
  const out: Bloc[] = []
  let tampon = ''
  for (const ch of src) {
    if (ch === '{') {
      if (pile.length) pile[pile.length - 1].aEnfant = true
      pile.push({ entete: tampon.trim(), corps: '', aEnfant: false })
      tampon = ''
    } else if (ch === '}') {
      const bloc = pile.pop()
      if (bloc) {
        bloc.corps += tampon
        if (!bloc.aEnfant) {
          out.push({
            selecteurs: bloc.entete.split(',').map((s) => s.trim().replace(/\s+/g, ' ')),
            parents: pile.map((p) => p.entete.replace(/\s+/g, ' ')),
            corps: bloc.corps,
          })
        }
      }
      tampon = ''
    } else if (ch === ';' && pile.length) {
      pile[pile.length - 1].corps += tampon + ';'
      tampon = ''
    } else {
      tampon += ch
    }
  }
  return out
}

/** Ce que la feuille dit des segments de tête, sous la borne large. */
function habillageSegments(css: string): { proprietes: Set<string>; before: boolean; after: boolean } {
  const sousLarge = blocsFeuilles(css).filter((b) => b.parents.some((p) => p === MEDIA_LARGE))
  const proprietes = new Set<string>()
  let before = false
  let after = false
  for (const b of sousLarge) {
    if (b.selecteurs.includes(SELECTEUR)) {
      for (const decl of b.corps.split(';')) {
        const nom = decl.split(':')[0]?.trim()
        if (nom) proprietes.add(nom)
      }
    }
    if (b.selecteurs.includes(`${SELECTEUR}::before`)) before = true
    if (b.selecteurs.includes(`${SELECTEUR}::after`)) after = true
  }
  return { proprietes, before, after }
}

function manques(css: string): string[] {
  const h = habillageSegments(css)
  return [
    ...PROPRIETES_REQUISES.filter((p) => !h.proprietes.has(p)),
    ...(h.before ? [] : ['::before']),
    ...(h.after ? [] : ['::after']),
  ]
}

describe('Segments de tête en large : la copie de `.modern-card` est complète (mobile-9, D8)', () => {
  it('`globals.css` peint les segments sous la borne 1024, propriétés et pseudo-éléments compris', () => {
    const css = fs.readFileSync(CHEMIN_GLOBALS, 'utf8')
    expect(
      manques(css),
      `La règle « ${SELECTEUR} » sous « ${MEDIA_LARGE} » doit recopier l'habillage de .modern-card`,
    ).toEqual([])
  })

  it('témoin : une règle amputée rougit, une règle complète passe', () => {
    const complete = `
      @layer utilities {
        ${MEDIA_LARGE} {
          ${SELECTEUR} { background: red; backdrop-filter: blur(1px); border-radius: 1px; box-shadow: none; padding: 1px; }
          ${SELECTEUR}::before, ${SELECTEUR}::after { content: ""; }
        }
      }`
    expect(manques(complete)).toEqual([])

    const amputee = complete.replace('backdrop-filter: blur(1px);', '').replace(`, ${SELECTEUR}::after`, '')
    expect(manques(amputee)).toEqual(['backdrop-filter', '::after'])

    // Hors de la borne large, la règle ne compte pas : elle peindrait aussi le cadre unique.
    const horsBorne = complete.replace(MEDIA_LARGE, '@media (min-width: 640px)')
    expect(manques(horsBorne)).toEqual([...PROPRIETES_REQUISES, '::before', '::after'])
  })
})
