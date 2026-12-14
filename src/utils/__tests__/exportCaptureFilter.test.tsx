// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `spec-export-png-sans-infobulle` — les 6 scénarios de la matrice I/O du prédicat
 * d'exclusion à la sérialisation PNG.
 *
 * ⚠️ Les assertions lisent les styles **INLINE** (`el.style.*`), jamais `getComputedStyle` :
 * jsdom ne résout pas les feuilles de style, et c'est aussi ce que voit `html-to-image` au
 * clonage. Un test écrit sur `getComputedStyle` passerait au vert sans rien prouver.
 */
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { TooltipWrapper, Crosshair } from '@nivo/tooltip'
import { ThemeProvider } from '@nivo/theming'
import * as nivoCore from '@nivo/core'

/**
 * `MotionConfigProvider` est exporté par le runtime de `@nivo/core` mais absent de ses `.d.ts`
 * (v0.99) — d'où le cast. `TooltipWrapper` appelle `useMotionConfig()`, qui lève sans ce provider.
 */
const MotionConfigProvider = (
  nivoCore as unknown as {
    MotionConfigProvider: React.ComponentType<{ children: React.ReactNode; animate?: boolean }>
  }
).MotionConfigProvider
import {
  EXPORT_EXCLUDE_ATTR,
  isExcludedFromExportCapture,
  exportCaptureFilter,
} from '../exportCaptureFilter'

/** Reproduit la signature de style inline du `TooltipWrapper` de `@nivo/tooltip`. */
function nivoTooltipWrapper(): HTMLElement {
  const el = document.createElement('div')
  el.style.pointerEvents = 'none'
  el.style.position = 'absolute'
  el.style.zIndex = '10'
  el.style.top = '0'
  el.style.left = '0'
  return el
}

describe('isExcludedFromExportCapture', () => {
  it('exclut un nœud portant le marqueur (infobulle partagée)', () => {
    const el = document.createElement('div')
    el.setAttribute(EXPORT_EXCLUDE_ATTR, '')
    expect(isExcludedFromExportCapture(el)).toBe(true)
  })

  it('exclut le TooltipWrapper Nivo par sa signature de style inline (infobulle fait-main)', () => {
    expect(isExcludedFromExportCapture(nivoTooltipWrapper())).toBe(true)
  })

  it('conserve le contenu normal du graphique', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    expect(isExcludedFromExportCapture(svg)).toBe(false)

    const bar = document.createElement('div')
    bar.className = 'bg-white/90 rounded-lg p-4'
    expect(isExcludedFromExportCapture(bar)).toBe(false)
  })

  it("conserve l'overlay d'une représentation (absolute + none mais z-index 30)", () => {
    // Les 5 représentations `/especes` positionnent leur overlay en z-index 30 : ce conteneur
    // reste dans le PNG (vide), l'exclusion vient du marqueur porté par l'infobulle ENFANT.
    const overlay = document.createElement('div')
    overlay.style.position = 'absolute'
    overlay.style.pointerEvents = 'none'
    overlay.style.zIndex = '30'
    expect(isExcludedFromExportCapture(overlay)).toBe(false)
  })

  it('conserve un nœud non-élément sans lever (texte, commentaire)', () => {
    expect(() => isExcludedFromExportCapture(document.createTextNode('Novembre'))).not.toThrow()
    expect(isExcludedFromExportCapture(document.createTextNode('Novembre'))).toBe(false)
    expect(isExcludedFromExportCapture(document.createComment('x'))).toBe(false)
    expect(isExcludedFromExportCapture(null)).toBe(false)
    expect(isExcludedFromExportCapture(undefined)).toBe(false)
  })

  it('ne se déclenche pas sur une signature de style PARTIELLE', () => {
    // Chacun des 3 styles pris isolément est banal dans un graphique — seul le triplet
    // complet est la signature du wrapper Nivo. Un prédicat en OU exclurait des pans du chart.
    const absoluteOnly = document.createElement('div')
    absoluteOnly.style.position = 'absolute'
    expect(isExcludedFromExportCapture(absoluteOnly)).toBe(false)

    const noPointerOnly = document.createElement('div')
    noPointerOnly.style.pointerEvents = 'none'
    expect(isExcludedFromExportCapture(noPointerOnly)).toBe(false)

    const staticZ10 = document.createElement('div')
    staticZ10.style.pointerEvents = 'none'
    staticZ10.style.zIndex = '10'
    expect(isExcludedFromExportCapture(staticZ10)).toBe(false)
  })
})

describe('signature Nivo — vérifiée contre la VRAIE bibliothèque', () => {
  it('exclut un TooltipWrapper réellement monté depuis @nivo/tooltip', () => {
    // ⚠️ Ce test est le SEUL qui empêche le filet de mourir en silence. Le helper
    // `nivoTooltipWrapper()` ci-dessus RECOPIE la signature de l'implémentation : il teste
    // l'hypothèse contre elle-même. Si une montée de version de `@nivo/tooltip` changeait le
    // `zIndex` (ou déplaçait le style en CSS), l'implémentation ET son helper resteraient d'accord,
    // la suite resterait verte, et les 2 infobulles fait-main (`PieGroupes`,
    // `EffortRichesseLine`) — que le marqueur ne couvre PAS — réapparaîtraient dans les PNG.
    // Ici on monte le composant de la lib : la montée de version fait rougir CE test.
    const { container } = render(
      <MotionConfigProvider animate={false}>
        <ThemeProvider theme={{}}>
          <TooltipWrapper position={[10, 20]} anchor="top">
            <div>Novembre — 8 observations</div>
          </TooltipWrapper>
        </ThemeProvider>
      </MotionConfigProvider>,
    )
    const wrapper = container.firstElementChild as HTMLElement
    expect(wrapper).not.toBeNull()
    expect(isExcludedFromExportCapture(wrapper)).toBe(true)
  })
})

describe('LIMITE STRUCTURELLE — html-to-image ne filtre RIEN sous un <svg>', () => {
  it("n'appelle pas le filtre sur les descendants d'un SVG (test de caractérisation)", async () => {
    // ⛔ LEÇON PAYÉE EN PRODUCTION (2026-08-03). Une première tentative a voulu écarter le crosshair
    // Nivo — un `<line>` DANS le SVG — par ce même `filter`. Le prédicat était juste, ses tests
    // unitaires verts… et les pointillés toujours là sur l'export d'« Abancourt ».
    //
    // La cause est dans la lib : `cloneSingleNode` fait `node.cloneNode(isSVGElement(node))`, donc
    // un clone PROFOND dès qu'il rencontre un `<svg>`, puis `cloneChildren` retourne immédiatement
    // sur un SVG. Les descendants ne sont jamais visités, donc jamais filtrés.
    //
    // Ce test échouera si une version future de `html-to-image` change ce comportement — auquel cas
    // le filtrage redeviendrait une option pour le contenu SVG. En attendant : tout ce qui vit dans
    // le SVG se gate AU RENDU (`src/lib/charts/hoverDecorations.ts`), jamais ici.
    const { toPng } = await import('html-to-image')

    const host = document.createElement('div')
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const insideSvg = document.createElementNS('http://www.w3.org/2000/svg', 'line')
    svg.appendChild(insideSvg)
    const outsideSvg = document.createElement('div')
    host.append(svg, outsideSvg)
    document.body.appendChild(host)

    const seen: string[] = []
    try {
      await toPng(host, {
        filter: (node) => {
          if (node?.tagName) seen.push(String(node.tagName).toLowerCase())
          return true
        },
      })
    } catch {
      // jsdom ne sait pas rastériser : peu importe, seuls les appels au filtre nous intéressent.
    }

    expect(seen).toContain('div') // le frère HTML du SVG est bien visité…
    expect(seen).toContain('svg') // …et le SVG lui-même aussi…
    expect(seen).not.toContain('line') // …mais JAMAIS ce qu'il contient.
  })
})

describe('exportCaptureFilter', () => {
  it('inverse le prédicat — html-to-image CONSERVE le nœud quand le filtre rend true', () => {
    const tooltip = document.createElement('div')
    tooltip.setAttribute(EXPORT_EXCLUDE_ATTR, '')
    const chart = document.createElement('div')

    expect(exportCaptureFilter(tooltip)).toBe(false)
    expect(exportCaptureFilter(chart)).toBe(true)
    expect(exportCaptureFilter(nivoTooltipWrapper())).toBe(false)
  })
})
