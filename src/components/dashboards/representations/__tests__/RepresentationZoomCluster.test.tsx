// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import RepresentationZoomCluster, { ZOOM_INK_GRADIENT_CLASS } from '../RepresentationZoomCluster'

/**
 * Story 26-7 (volet B, AC-7e) — cluster « ×1,4 · recadrer ». **Zéro chrome à l'état de repos** :
 * la règle la plus facile à casser silencieusement (un cluster toujours visible ne fait rougir
 * aucun test, il fait juste du bruit à l'écran).
 */
describe('RepresentationZoomCluster — invisible au repos', () => {
  it('au cadre (zoom = 1) → AUCUN rendu', () => {
    const { container } = render(<RepresentationZoomCluster zoom={1} onReset={() => {}} />)
    expect(container.querySelector('[data-testid="repr-zoom-cluster"]')).toBeNull()
  })

  it('viewport non mesuré (zoom = null) → AUCUN rendu (aucune décision sur une absence de mesure)', () => {
    const { container } = render(<RepresentationZoomCluster zoom={null} onReset={() => {}} />)
    expect(container.querySelector('[data-testid="repr-zoom-cluster"]')).toBeNull()
  })

  it('dézoom sous le cadre (zoom < 1) → rendu AUSSI (« plus au cadre » va dans les deux sens)', () => {
    const { queryByTestId } = render(<RepresentationZoomCluster zoom={0.8} onReset={() => {}} />)
    expect(queryByTestId('repr-zoom-cluster')).not.toBeNull()
  })
})

describe('RepresentationZoomCluster — hors cadre', () => {
  it('affiche le niveau courant, en notation FR (virgule décimale)', () => {
    const { getByTestId } = render(<RepresentationZoomCluster zoom={1.4} onReset={() => {}} />)
    expect(getByTestId('repr-zoom-level').textContent).toBe('×1,4')
  })

  it('décimale nulle omise (« ×2 », pas « ×2,0 »)', () => {
    const { getByTestId } = render(<RepresentationZoomCluster zoom={2} onReset={() => {}} />)
    expect(getByTestId('repr-zoom-level').textContent).toBe('×2')
  })

  it('« recadrer » appelle onReset — et le libellé ne dit JAMAIS « Retour » (il ne remonte pas d’un niveau)', () => {
    const onReset = vi.fn()
    const { getByRole } = render(<RepresentationZoomCluster zoom={1.4} onReset={onReset} />)
    const bouton = getByRole('button', { hidden: true })
    // ⚠️ **Assertion EXACTE, `toBe`, et surtout pas `toMatch(/recadrer/i)`** (AC1/D6). Cette égalité
    // porte DEUX contrats d'un coup : le libellé ne dit jamais « Retour » (le retour de NIVEAU est le
    // fil d'Ariane, et lui seul — la pilule recadre la VUE), et sa minuscule initiale est
    // INTENTIONNELLE : la pilule se lit comme une phrase (« ×3,3 — recadrer »), pas comme deux
    // objets ; la capitale coupait la ligne en deux. Une regex insensible à la casse détruirait
    // précisément ce que la story a ajouté.
    expect(bouton.textContent).toBe('recadrer')
    fireEvent.click(bouton)
    expect(onReset).toHaveBeenCalledTimes(1)
  })

  it('le bouton porte tabIndex=-1 (il vit sous aria-hidden — WCAG 4.1.2, même trou que le fil d’Ariane)', () => {
    const { getByRole } = render(<RepresentationZoomCluster zoom={1.4} onReset={() => {}} />)
    expect(getByRole('button', { hidden: true }).getAttribute('tabindex')).toBe('-1')
  })
})

/**
 * ⚠️ **Les trois défauts trouvés par la code-review 26-7**, tous silencieux : le chrome s'affichait,
 * simplement il mentait ou il avalait les gestes du visiteur.
 */
describe('RepresentationZoomCluster — pièges du réel', () => {
  it('valeur quantifiée bruitée (0,9500000000000001) → « ×1 » IMPOSSIBLE à afficher', () => {
    // `quantizeScale` fait `Math.round(x / 0.05) * 0.05` : ses sorties portent du bruit flottant.
    // `toFixed(1)` rendait alors « ×1 » sur un chrome dont le contrat est « je n'apparais QUE hors
    // du cadre » — l'indicateur contredisait le bouton « recadrer » affiché juste à côté.
    const { getByTestId } = render(<RepresentationZoomCluster zoom={0.9500000000000001} onReset={() => {}} />)
    expect(getByTestId('repr-zoom-level').textContent).not.toBe('×1')
    expect(getByTestId('repr-zoom-level').textContent).toBe('×0,95')
  })

  it('le pas de quantification est représentable (1,15 ne se perd pas en « ×1,2 »)', () => {
    const { getByTestId } = render(<RepresentationZoomCluster zoom={1.1500000000000001} onReset={() => {}} />)
    expect(getByTestId('repr-zoom-level').textContent).toBe('×1,15')
  })

  it('zoom NaN (viewport de hauteur nulle) → AUCUN rendu, jamais « ×NaN »', () => {
    // `Math.abs(NaN - 1) < ε` vaut `false` : le gate laissait passer et le texte partait à l'écran.
    const { container } = render(<RepresentationZoomCluster zoom={Number.NaN} onReset={() => {}} />)
    expect(container.querySelector('[data-testid="repr-zoom-cluster"]')).toBeNull()
  })

  it('la casse n’est PAS obtenue par `textTransform` (elle doit être VISIBLE au contrat)', () => {
    // ⛔ `textTransform: 'lowercase'` rendrait la minuscule sans casser un test — ce qui est
    // exactement le problème : la casse deviendrait invisible au contrat, et le prochain développeur
    // « corrigerait » la chaîne en `Recadrer` sans rien faire rougir. On change la CHAÎNE.
    const { getByRole } = render(<RepresentationZoomCluster zoom={1.4} onReset={() => {}} />)
    expect((getByRole('button', { hidden: true }) as HTMLElement).style.textTransform).toBe('')
  })

  it('transparent au pointeur SAUF le bouton (sinon il avale la molette et le survol des nœuds)', () => {
    // Le cluster est un SIBLING du `PanZoomViewport` : le listener `wheel` vit sur le viewport seul,
    // donc une molette au-dessus du cluster scrollait la PAGE au lieu de zoomer — à l'endroit précis
    // où l'on pose le curseur quand on zoome. Idem pour le survol/clic des nœuds situés dessous.
    const { getByTestId, getByRole } = render(<RepresentationZoomCluster zoom={1.4} onReset={() => {}} />)
    expect(getByTestId('repr-zoom-cluster').style.pointerEvents).toBe('none')
    expect((getByRole('button', { hidden: true }) as HTMLElement).style.pointerEvents).toBe('auto')
  })
})

/**
 * Story `backlog-pilule-zoom-encre-et-parite-zoomables` (AC2/D7) — **l'encre.** Arbitrage du
 * porteur : `×N` en DÉGRADÉ (`--color-accent` → `--color-primary`), `recadrer` en `--color-accent`
 * PLEIN. Traitements différents exprès — le dégradé sur la mesure, l'aplat sur l'action.
 *
 * ⚠️⚠️ **jsdom ne peint pas.** Aucune de ces assertions ne prouve que la pilule est LISIBLE : elles
 * prouvent que les bons tokens sont posés aux bons endroits, et que les quatre modes d'échec de D7
 * ne peuvent pas revenir par le code. Le contraste, lui, est tenant-dépendant (`--color-accent` est
 * injecté par instance) sur un élément `aria-hidden` qu'aucun audit automatisé ne regarde : sa seule
 * vérification possible est humaine (AC-NAV). **Une suite verte ne prouve rien sur ce point.**
 */
describe('AC2 — l’encre de la pilule parle la langue du reste de l’UI', () => {
  it('le `×N` porte la classe dégradée dédiée, JAMAIS `.text-gradient`', () => {
    // ⛔ `.text-gradient` est une classe de TITRES : elle impose `font-family: Sora` ET
    // `font-weight: 700`, non voulus sur un micro-chrome à 11,5 px. La demande du porteur est une
    // demande de COULEUR, pas de graisse ni de fonte.
    const { getByTestId } = render(<RepresentationZoomCluster zoom={1.4} onReset={() => {}} />)
    const niveau = getByTestId('repr-zoom-level')
    expect(niveau.className).toContain(ZOOM_INK_GRADIENT_CLASS)
    expect(niveau.className).not.toContain('text-gradient')
  })

  it('le `×N` garde ses chiffres TABULAIRES (sinon la pilule change de largeur à chaque cran)', () => {
    // `×1,4` → `×2` ne doit pas faire sauter la largeur de la pilule sous le curseur. C'est aussi
    // pourquoi la classe d'encre ne doit imposer AUCUNE `font-family` : changer de police peut
    // faire perdre les chiffres tabulaires **en silence**.
    const { getByTestId } = render(<RepresentationZoomCluster zoom={1.4} onReset={() => {}} />)
    expect(getByTestId('repr-zoom-level').style.fontVariantNumeric).toBe('tabular-nums')
  })

  it('`recadrer` est en APLAT `--color-accent-ink-site` (story 24), avec son soulignement ACCORDÉ', () => {
    // ⚠️ `text-decoration-color` vaut `currentColor` par défaut, **pas** `-webkit-text-fill-color` :
    // sur un texte en dégradé le trait resterait peint dans une autre couleur. Le bouton étant en
    // aplat, on pose la couleur du trait explicitement — le mot et son trait ne peuvent plus diverger.
    const { getByRole } = render(<RepresentationZoomCluster zoom={1.4} onReset={() => {}} />)
    const bouton = getByRole('button', { hidden: true }) as HTMLElement
    expect(bouton.style.color).toBe('var(--color-accent-ink-site)')
    // La COMPOSANTE `text-decoration-line`, pas le raccourci : en CSSOM (et dans jsdom depuis 31),
    // un raccourci dont une composante porte un `var()` posé à part (`textDecorationColor`
    // ci-dessous) se relit vide, comme dans Chrome (mesuré le 2026-11-26).
    expect(bouton.style.textDecorationLine).toContain('underline')
    expect(bouton.style.textDecorationColor).toBe('var(--color-accent-ink-site)')
    // ⚠️ **Le soulignement RESTE** : la couleur seule ne doit jamais porter seule l'affordance — et
    // `--color-accent` étant injecté par tenant, son contraste n'est garanti nulle part.
    expect(bouton.className).not.toContain(ZOOM_INK_GRADIENT_CLASS)
    // Le piège n°1 de D7 : `background:'none'` inline gagne sur la classe. Il est INOFFENSIF tant
    // que le bouton est en aplat ; il deviendrait un bouton INVISIBLE si quelqu'un lui posait un
    // jour la classe dégradée sans le retirer. On verrouille donc le couple, pas la ligne.
    expect(bouton.style.background === 'none' && bouton.className.includes(ZOOM_INK_GRADIENT_CLASS)).toBe(false)
  })

  it('⭐ la classe dégradée existe en CSS, n’impose ni fonte ni graisse, et SURVIT à l’impression', () => {
    // Les trois défauts que jsdom ne verra jamais, verrouillés là où ils sont écrits : la feuille.
    const css = readFileSync(join(process.cwd(), 'src/styles/globals.css'), 'utf8')
    const bloc = css.slice(css.indexOf(`.${ZOOM_INK_GRADIENT_CLASS}`))
    const regle = bloc.slice(0, bloc.indexOf('}') + 1)
    expect(regle, 'la classe doit exister dans globals.css').toContain('background-clip: text')
    // Story backlog-admin-24 : les extrémités lisent les encres du site.
    expect(regle).toContain('var(--color-accent-ink-site)')
    expect(regle).toContain('var(--color-primary-ink-site)')
    // ⛔ Ni `font-family` ni `font-weight` : c'est ce qui distingue cette classe de `.text-gradient`.
    expect(regle).not.toMatch(/font-family/)
    expect(regle).not.toMatch(/font-weight/)
    // ⚠️ **`@media print` OBLIGATOIRE** : sans lui, `-webkit-text-fill-color: transparent` reste et
    // la pilule DISPARAÎT à l'impression et dans les exports qui passent par un chemin print. La
    // surcharge print de `.text-gradient` existe déjà pour cette raison exacte — le problème est
    // attesté, pas théorique.
    // ⛔ **On assert le CORPS de la règle print, pas la présence de son nom** (correctif de revue
    // adverse, 2026-08-01). `slice(indexOf('@media print'))` prend tout jusqu'à la FIN du fichier :
    // le nom de la classe apparaissant n'importe où après ce point suffisait à passer — y compris
    // dans un commentaire. VIDER le corps de la règle (retirer `-webkit-text-fill-color:
    // currentColor`) laissait donc le test vert et le `×N` blanchi à l'impression, c'est-à-dire
    // exactement le piège n°3 de D7 que ce test existe pour verrouiller. Seule la suppression du
    // bloc entier était attrapée.
    const depuisPrint = css.slice(css.indexOf('@media print'))
    const declPrint = depuisPrint.slice(depuisPrint.indexOf(`.${ZOOM_INK_GRADIENT_CLASS}`))
    const reglePrint = declPrint.slice(0, declPrint.indexOf('}') + 1)
    expect(reglePrint, 'la surcharge print doit exister').toContain(ZOOM_INK_GRADIENT_CLASS)
    // La neutralisation, propriété par propriété : c'est elle qui rend l'encre à l'impression.
    expect(reglePrint, 'le remplissage transparent DOIT être annulé').toMatch(
      /-webkit-text-fill-color:\s*currentColor\s*!important/,
    )
    expect(reglePrint, 'le dégradé DOIT être retiré (rien à révéler sous un texte transparent)').toMatch(
      /background:\s*none\s*!important/,
    )
  })
})

/**
 * AC6 / D3 — **la pilule à deux vitesses.** Sur l'Arbre, le dénominateur du zoom relatif bouge avec
 * le zoom (LOD) : on rend `recadrer` SEUL, sans chiffre. C'est ce qui transforme D2 en **contrat**
 * plutôt qu'en souvenir — et empêche qu'on « répare » l'Arbre en rallumant l'indicateur.
 */
describe('AC6 — `showLevel={false}` : la sortie sans le chiffre', () => {
  it('aucun `×N` dans le DOM, mais `recadrer` bien présent', () => {
    const { queryByTestId, getByRole, getByTestId } = render(
      <RepresentationZoomCluster zoom={1.4} onReset={() => {}} showLevel={false} />
    )
    expect(getByTestId('repr-zoom-cluster')).not.toBeNull()
    expect(queryByTestId('repr-zoom-level'), 'aucun niveau ne doit être rendu').toBeNull()
    expect((getByRole('button', { hidden: true }) as HTMLElement).textContent).toBe('recadrer')
  })

  it('le texte du cluster ne contient AUCUN « × » (pas même hors du span testé)', () => {
    // Assertion de TEXTE, pas de testid : un futur rendu qui écrirait le niveau ailleurs (dans un
    // `title`, un préfixe, un second span) échapperait à `queryByTestId` et ferait mentir l'AC.
    const { getByTestId } = render(
      <RepresentationZoomCluster zoom={3.3} onReset={() => {}} showLevel={false} />
    )
    expect(getByTestId('repr-zoom-cluster').textContent).toBe('recadrer')
  })

  it('le gate d’apparition reste celui du zoom (au cadre → rien, même sans indicateur)', () => {
    // Sans chiffre, le seul signal restant est la PRÉSENCE de la pilule : elle doit continuer de
    // n'apparaître qu'une fois la vue sortie du cadre (AC8).
    const { container } = render(
      <RepresentationZoomCluster zoom={1} onReset={() => {}} showLevel={false} />
    )
    expect(container.querySelector('[data-testid="repr-zoom-cluster"]')).toBeNull()
  })

  it('`showLevel` par DÉFAUT = affiché (les 4 reprs fidèles n’ont rien à déclarer)', () => {
    const { getByTestId } = render(<RepresentationZoomCluster zoom={1.4} onReset={() => {}} />)
    expect(getByTestId('repr-zoom-level').textContent).toBe('×1,4')
  })
})
