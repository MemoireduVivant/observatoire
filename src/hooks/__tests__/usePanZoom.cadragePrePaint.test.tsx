// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `spec-flash-halo-premier-rendu` — **le cadrage fit-whole tombe AVANT le premier paint.**
 *
 * ⛔⛔ **Le défaut que ce fichier verrouille était VISIBLE À L'ŒIL et invisible à la suite.**
 * `usePanZoom` s'amorce à `{ scale: minScale }` (= `DEFAULT_MIN_SCALE`, 0,15) — une valeur de
 * DÉMARRAGE, jamais un cadrage. Tant que le cadrage fit-whole était un `useEffect` (passif, donc
 * exécuté APRÈS le paint) alors que la mesure du viewport était déjà un `useLayoutEffect`, le
 * navigateur peignait un frame entier à 0,15. Le halo y restait à 4 px d'écran OPAQUES (il était
 * alors en `non-scaling-stroke` ; depuis `backlog-halo-labels-zoom-trois-moteurs` il suit la police,
 * 2 px au plancher) pendant que la police s'effondre — par des chemins
 * DIFFÉRENTS sur les deux surfaces : plafond de PLACE sur l'Arbre
 * (`especeTreeLabelFontSize = min(15/scale, 24×0,82)` ⇒ `19,68 × 0,15 ≈ 2,95 px`), budget d'ARC
 * mesuré en écran sur la Couronne (`fit.fontScreen` rabattu au plancher `MIN_FONT_SCREEN = 7`).
 * Des lettres de 3 à 7 px noyées sous 4 px de blanc : rapporté depuis le navigateur par le porteur
 * le 2026-08-03. Détail du mécanisme dans le bloc de l'effet, `src/hooks/usePanZoom.ts`.
 *
 * ⭐ **Pourquoi une analyse de SOURCE et pas un rendu.** jsdom ne peint rien, et `act()` flushe les
 * effets de layout **et** les effets passifs avant de rendre la main : au DOM final, un cadrage
 * pré-paint et un cadrage post-paint sont **rigoureusement indiscernables**. Aucun test de rendu ne
 * peut donc mordre ici — le retour à `useEffect` laisserait la suite entièrement verte. Ce qui se
 * vérifie est une propriété du DÉPÔT (« ce cadrage est en phase de layout »), même famille que
 * `src/app/especes/__tests__/maxZoomCablage2615.test.ts` et `plafondZoomRelatif2614.test.ts`.
 *
 * ⚠️ Et l'E2E n'y peut rien non plus : un flash d'un frame n'est pas observable par Playwright.
 * La preuve d'usage reste la revue navigateur — ce fichier ne fait qu'empêcher la RÉGRESSION.
 */
import fs from 'node:fs'
import path from 'node:path'
import React, { useContext } from 'react'
import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { computeFitWhole, quantizeScale, DEFAULT_MIN_SCALE, DEFAULT_FIT_PADDING } from '@/lib/panZoomMath'

// ResizeObserver requis par `usePanZoom` (mesure du viewport) — absent de jsdom.
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', ResizeObserverMock)

import PanZoomViewport, { PanZoomScaleContext } from '@/components/dashboards/PanZoomViewport'

const SRC = fs.readFileSync(path.resolve(__dirname, '..', 'usePanZoom.ts'), 'utf8')

/**
 * ⚠️ **La sonde lit le CODE, jamais les commentaires** — même précaution que `estCommentaire` dans
 * `maxZoomCablage2615.test.ts`, et ici elle n'est pas théorique : le bloc de doc de l'effet parle
 * précisément de `useLayoutEffect` et de `useEffect`. Sans ce filtre, il suffirait d'une note
 * « // était useLayoutEffect(...) avant le refactor » au-dessus d'un `useEffect(` pour rendre la
 * garde verte sur du code régressé (constat de revue adversariale, 2026-08-03).
 */
const estCommentaire = (l: string) => /^\s*(\/?\*|\/\/)/.test(l)
const CODE = SRC.split('\n')
  .filter((l) => !estCommentaire(l))
  .join('\n')

/**
 * L'ancre de l'effet de CADRAGE, et d'elle seule : `reset()` appelle le même `computeFitWhole` mais
 * avec `v.w, v.h` (une ref), pas `viewport.w, viewport.h` (le state). Viser la mauvaise occurrence
 * rendrait la sonde verte pour une raison qui n'a rien à voir.
 */
const ANCRE_CADRAGE = 'computeFitWhole(c.w, c.h, viewport.w, viewport.h'

describe('le cadrage fit-whole est en phase de LAYOUT (avant le premier paint)', () => {
  it('⛔ l’effet qui applique le fit est déclaré par `useLayoutEffect`, jamais `useEffect`', () => {
    const occurrences = CODE.split(ANCRE_CADRAGE).length - 1
    // La sonde doit être BRUYANTE si elle meurt : une ancre disparue (refactor, renommage) est un
    // échec, jamais un vert silencieux sur un fichier qu'on ne lit plus. Et l'UNICITÉ compte autant
    // que la présence : `indexOf` prend la PREMIÈRE occurrence, donc un second call-site copié plus
    // haut dans le fichier déplacerait l'ancre sur lui et ferait mesurer la phase d'un autre effet.
    expect(
      occurrences,
      `L'ancre "${ANCRE_CADRAGE}" doit apparaître EXACTEMENT une fois dans le code de ` +
        'src/hooks/usePanZoom.ts (trouvé : ' +
        occurrences +
        '). Zéro = le cadrage a été renommé ou déplacé : RÉACCORDER cette sonde, ne pas la ' +
        'supprimer. Plus d’une = ambiguïté, la sonde ne sait plus quel effet elle mesure.'
    ).toBe(1)

    const avant = CODE.slice(0, CODE.indexOf(ANCRE_CADRAGE))
    const iLayout = avant.lastIndexOf('useLayoutEffect(')
    const iPassif = avant.lastIndexOf('useEffect(')
    // `-1 > -1` serait faux et rougirait avec un message trompeur : on exige d'abord qu'un
    // `useLayoutEffect(` existe bien en amont de l'ancre.
    expect(iLayout, 'Aucun `useLayoutEffect(` en amont du cadrage — la sonde a perdu son repère.').toBeGreaterThan(0)
    expect(
      iLayout,
      "L'effet de cadrage fit-whole doit être un `useLayoutEffect` : en `useEffect` (phase PASSIVE), " +
        'le navigateur peint un frame complet au scale d’amorçage `minScale = 0,15`, où la police ' +
        'contre-scalée tombe à 3 px : premier frame mal cadré sur l’Arbre et la Couronne au chargement ' +
        '(flash de halo blanc géant tant que le halo était une largeur d’écran constante).'
    ).toBeGreaterThan(iPassif)
  })

  it('la mesure du VIEWPORT reste elle aussi en phase de layout (2ᵉ maillon)', () => {
    // Sans elle, le cadrage aurait beau être un layout-effect : il n'aurait aucune mesure à cadrer
    // avant le paint, et le frame à 0,15 reviendrait par l'autre porte.
    const iMesure = CODE.indexOf('el.clientWidth')
    expect(iMesure, 'Ancre de la mesure introuvable (`el.clientWidth`) — RÉACCORDER la sonde.').toBeGreaterThan(0)
    const avant = CODE.slice(0, iMesure)
    const iLayout = avant.lastIndexOf('useLayoutEffect(')
    expect(iLayout, 'Aucun `useLayoutEffect(` en amont de la mesure.').toBeGreaterThan(0)
    expect(iLayout).toBeGreaterThan(avant.lastIndexOf('useEffect('))
  })
})

/**
 * ⛔⛔ **3ᵉ maillon, et c'est celui qui manquait.** Mesure navigateur du porteur, 2026-08-03 :
 * après le passage du cadrage en phase de layout, le flash était **INCHANGÉ** — la sonde console
 * relevait toujours `transform: scale(0.15)` avec `font-size: 19.68px` (le `plafondDePlace`, donc
 * un label calculé sans scale), soit `2,95 px` de texte sous 4 px de halo opaque.
 *
 * Raison : le cadrage sort en `return` anticipé tant que `contentWidth/Height` vaut 0, et ces
 * tailles sont mesurées par les REPRÉSENTATIONS, qui le faisaient en `useEffect` passif. Un
 * cadrage pré-paint qui n'a rien à cadrer ne sert à rien : **les trois maillons doivent être dans
 * la même phase de commit**, sinon le zéro survit au paint.
 *
 * ⚠️ Chacun de ces cinq fichiers rendrait la faute à lui seul, sur SA représentation — et aucun
 * test de rendu ne le verrait (jsdom ne peint pas, et `clientWidth` y vaut 0 partout, donc la
 * branche mesurée n'est jamais exercée). D'où une garde de dépôt, comme `maxZoomCablage2615`.
 */
describe('3ᵉ maillon — les représentations mesurent leur CONTENU en phase de layout', () => {
  const SURFACES = [
    'components/dashboards/TreeTaxonomique.tsx',
    'components/dashboards/representations/RadialTreeRepresentation.tsx',
    'components/dashboards/representations/IcicleRepresentation.tsx',
    'components/dashboards/representations/SunburstRepresentation.tsx',
    'components/dashboards/representations/TreemapRepresentation.tsx',
  ]

  it.each(SURFACES)('⛔ %s mesure sa taille dans un `useLayoutEffect`', (relatif) => {
    const brut = fs.readFileSync(path.resolve(__dirname, '..', '..', relatif), 'utf8')
    const code = brut
      .split('\n')
      .filter((l) => !estCommentaire(l))
      .join('\n')
    const i = code.indexOf('const measure = ()')
    expect(
      i,
      `Ancre \`const measure = ()\` introuvable dans ${relatif} — la mesure a été renommée ou ` +
        'déplacée. RÉACCORDER cette sonde, ne pas la supprimer : c\'est le maillon qui décide si le ' +
        'premier frame est peint au fit ou au scale d\'amorçage.'
    ).toBeGreaterThan(0)
    const avant = code.slice(0, i)
    const iLayout = avant.lastIndexOf('useLayoutEffect(')
    expect(iLayout, `Aucun \`useLayoutEffect(\` en amont de la mesure dans ${relatif}.`).toBeGreaterThan(0)
    expect(
      iLayout,
      `${relatif} mesure son contenu en \`useEffect\` PASSIF : le cadrage de \`usePanZoom\` sortira ` +
        'en `return` anticipé (contenu à 0) et le navigateur peindra un frame à `scale(0.15)` — ' +
        'texte à 2,95 px sous 4 px de halo opaque. C\'est le flash de plaques blanches rapporté ' +
        'le 2026-08-03 sur l\'Arbre et la Couronne.'
    ).toBeGreaterThan(avant.lastIndexOf('useEffect('))
  })
})

/**
 * Verrous de CÂBLAGE — et le titre dit exactement ce qu'ils font, ni plus (revue adversariale
 * 2026-08-03, qui reprochait à juste titre au précédent d'annoncer « la valeur »).
 *
 * ⚠️ Ce qu'ils vérifient : que la chaîne `usePanZoom` → `PanZoomViewport` → `PanZoomScaleContext`
 * publie bien un scale CADRÉ, et non le scale d'amorçage, une fois le viewport mesuré. Ce qu'ils NE
 * vérifient PAS : (1) le timing, indiscernable en jsdom — voir l'en-tête ; (2) la justesse du fit,
 * puisque l'attendu est recalculé avec `computeFitWhole`, la fonction même qu'on appellerait —
 * cette justesse-là appartient à `src/lib/__tests__/panZoomMath.test.ts`, qui la teste sur des
 * valeurs écrites à la main.
 */
describe('le scale CADRÉ atteint bien le contexte (câblage, pas timing)', () => {
  function SondeScale() {
    const scale = useContext(PanZoomScaleContext)
    return <div data-testid="scale">{scale}</div>
  }

  /**
   * jsdom ne fait aucun layout : `clientWidth/Height` valent 0 partout, donc l'effet de fit ne
   * s'exécute jamais spontanément. Ce stub le temps d'un rendu est le seul moyen d'exercer la
   * branche « viewport mesuré » — repris de `PanZoomViewport.test.tsx`, où il n'est pas exporté.
   */
  function withMesure(w: number, h: number, fn: () => void) {
    const protoW = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
    const protoH = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => w })
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => h })
    try {
      fn()
    } finally {
      if (protoW) Object.defineProperty(HTMLElement.prototype, 'clientWidth', protoW)
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth
      if (protoH) Object.defineProperty(HTMLElement.prototype, 'clientHeight', protoH)
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight
    }
  }

  it('⭐ viewport mesuré ⇒ le scale publié est le FIT, jamais le scale d’amorçage', () => {
    withMesure(1000, 600, () => {
      render(
        <PanZoomViewport contentWidth={800} contentHeight={2000}>
          <SondeScale />
        </PanZoomViewport>
      )
    })
    const publie = Number(screen.getByTestId('scale').textContent)
    const attendu = quantizeScale(
      computeFitWhole(800, 2000, 1000, 600, DEFAULT_MIN_SCALE, Number.POSITIVE_INFINITY, DEFAULT_FIT_PADDING)
        .scale
    )
    expect(publie).toBeCloseTo(attendu, 5)
    // Et ce fit est bien DISCERNABLE de l'amorçage — sans quoi l'assertion ci-dessus ne dirait rien.
    expect(publie).not.toBeCloseTo(quantizeScale(DEFAULT_MIN_SCALE), 5)
  })

  it('viewport NON mesuré ⇒ aucun cadrage tenté, le scale reste celui d’amorçage', () => {
    render(
      <PanZoomViewport contentWidth={800} contentHeight={2000}>
        <SondeScale />
      </PanZoomViewport>
    )
    // « Pas de mesure ⇒ pas de décision » : la sortie anticipée de l'effet doit survivre au
    // changement de phase, sinon un conteneur non encore layouté se ferait cadrer sur du vide.
    //
    // ⚠️ **Limite connue, et elle est structurelle** : `computeFitWhole(…, 0, 0, …)` rend
    // `{ scale: minScale }`, soit exactement l'état d'amorçage. Retirer la sortie anticipée ne
    // rougirait donc PAS ce test — il constate l'état publié, il ne prouve pas que l'effet s'est
    // abstenu. La preuve de l'abstention est dans `panZoomMath.test.ts` (le repli de
    // `computeFitWhole` sur une dimension nulle) ; ici on verrouille ce que le VISITEUR obtient.
    expect(Number(screen.getByTestId('scale').textContent)).toBeCloseTo(quantizeScale(DEFAULT_MIN_SCALE), 5)
  })
})
