// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-0.2 — volet `[UNIT]` d'AC4 et AC7 : le message d'échec du détecteur de
 * débordement, testé SANS navigateur.
 *
 * ⚠️ **Ce fichier est un test VITEST, pas une spec Playwright**, et il vit sous
 * `e2e/__meta__/` pour cette seule raison : `vitest.config.ts` exclut
 * `e2e/**​/*.spec.ts` — les `*.test.ts` d'ici sont, eux, collectés par `npm run test`
 * (convention posée par `backlog-realign-tree-e2e`, rappelée dans `docs/tests.md`).
 * `playwright.config.ts` ignore symétriquement `**​/__meta__/**`.
 *
 * ⛔ Aucun import de valeur depuis `@playwright/test` : `overflow.ts` n'en importe que le
 * TYPE `Page`, effacé à la compilation — c'est ce qui rend ce fichier exécutable sous jsdom.
 *
 * ── Pourquoi tester le FORMATAGE à part ──────────────────────────────────────
 * `collectOverflowers` rend des DONNÉES ; le message est une fonction pure (D11). Le mode
 * d'échec visé est modeste mais réel : un message qui rend `undefined` ou `[object Object]`
 * transforme un échec instructif (« la card sort de 22 px ») en une ligne muette, au moment
 * exact où quelqu'un cherche pourquoi sa page déborde.
 */
import { describe, it, expect } from 'vitest'
import { formaterCoupables, type Coupable } from '../mobile/_fixtures/overflow'

/** Le coupable RÉELLEMENT mesuré sur la page fixture A le 2026-09-04. */
const PATH_SOUS_LA_CARD: Coupable = {
  balise: 'path',
  classes: '',
  depassement: 2.67,
  cote: 'droite',
  rect: { left: 384.67, right: 392.67, width: 8 },
  chemin: [
    { balise: 'main', classes: '', depassement: 0 },
    { balise: 'div', classes: 'rangee', depassement: 0 },
    { balise: 'div', classes: 'card', depassement: 22 },
    { balise: 'button', classes: 'lib', depassement: 9 },
    { balise: 'svg', classes: '', depassement: 2.67 },
    { balise: 'path', classes: '', depassement: 2.67 },
  ],
}

const POPOVER_A_GAUCHE: Coupable = {
  balise: 'div',
  classes: 'popover-corps',
  depassement: 14,
  cote: 'gauche',
  rect: { left: -14, right: 106, width: 120 },
  chemin: [
    { balise: 'main', classes: '', depassement: 0 },
    { balise: 'div', classes: 'popover-corps', depassement: 14 },
  ],
}

describe('28-0.2 / AC7 — le message d’échec du détecteur', () => {
  it('sur une liste VIDE, dit explicitement qu’il n’y a aucun coupable', () => {
    const msg = formaterCoupables([], 'accueil territoire à 390')
    expect(msg).toContain('accueil territoire à 390')
    expect(msg).toMatch(/aucun coupable/i)
    // ⚠️ Les trois formes qui transforment un échec en énigme.
    expect(msg).not.toBe('')
    expect(msg).not.toContain('undefined')
    expect(msg).not.toContain('[object Object]')
  })

  it('nomme la balise, le dépassement, le côté et la géométrie', () => {
    const msg = formaterCoupables([PATH_SOUS_LA_CARD], 'page A')
    expect(msg).toContain('page A : 1 débordement')
    expect(msg).toContain('path')
    expect(msg).toContain('2.67 px')
    expect(msg).toContain('droite')
    expect(msg).toContain('left 384.67')
    expect(msg).toContain('right 392.67')
  })

  it('AC4 — le chemin est ANNOTÉ : la rangée responsable est lisible dans le message', () => {
    // ⚠️ Le cœur de D4. Sans les nombres, le message nomme l'icône (`path`, +2,67) et cache
    // la card (+22) : c'est le reproche que l'Epic fait mot pour mot au premier cadrage,
    // « aucun des quatre nœuds annoncés n'était le bon ».
    const msg = formaterCoupables([PATH_SOUS_LA_CARD], 'page A')
    expect(msg).toContain('div.card[+22.00]')
    expect(msg).toContain('button.lib[+9.00]')
    expect(msg).toContain('main[+0.00] > div.rangee[+0.00] > div.card[+22.00]')
    expect(msg).toContain('path[+2.67]')
  })

  it('distingue les deux côtés, et compte plusieurs coupables', () => {
    const msg = formaterCoupables([PATH_SOUS_LA_CARD, POPOVER_A_GAUCHE], 'page A')
    expect(msg).toContain('2 débordement(s)')
    expect(msg).toContain('par la droite')
    expect(msg).toContain('par la gauche')
    expect(msg.split('\n').length).toBeGreaterThan(4)
  })

  it('un nœud SANS classe ne produit ni point orphelin ni `undefined`', () => {
    // `classes` est lu par `classList` (D11) : sur un nœud SVG, `className` est un
    // `SVGAnimatedString` et un `.split(' ')` naïf jette — sur `path`, c'est-à-dire sur
    // le coupable le plus fréquent.
    const msg = formaterCoupables([PATH_SOUS_LA_CARD], 'x')
    expect(msg).toContain('• path déborde')
    expect(msg).not.toContain('path.[')
    expect(msg).toContain('main[+0.00]')
  })
})
