// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Mesure EN PIXELS de capture (jamais en attributs) du halo des labels et des contours des
 * représentations zoomables (story `backlog-halo-labels-zoom-trois-moteurs`).
 *
 * ⭐ **Pourquoi des pixels.** La tentative précédente (`spec-flash-halo-premier-rendu`) a été close
 * par des tests jsdom verts, qui ne peignent pas. Un attribut `stroke-width="4"` ne dit rien de ce
 * que le moteur peint : sous le `scale()` CSS du viewport, `vector-effect: non-scaling-stroke` est
 * ignoré par Firefox, figé par WebKit, figé après transition par Chromium (spike P1). Seule la
 * capture voit ce que voit le visiteur.
 *
 * ⭐ **La page mesurée est la VRAIE page `/especes`**, recolorée par une feuille de style injectée :
 * halo en ROUGE, texte en NOIR, traits et nœuds masqués. On ne change que des COULEURS, jamais une
 * géométrie ni une largeur : ce qui est mesuré est bien ce que la page peint.
 *
 * ⚠️ Le décodage PNG se fait dans une page du MÊME moteur (canvas `getImageData`), comme la sonde du
 * spike : aucune dépendance de décodage ajoutée au dépôt.
 */
import type { Page } from '@playwright/test'

/** Viewport pan/zoom visible (attribut de contrat émis par `PanZoomViewport`, émetteur unique). */
export function viewportLocator(page: Page) {
  return page.locator('[data-panzoom-viewport]:visible').first()
}

/** `transform` inline complet du contenu scalé (translation ET échelle) : l'état de la vue. */
export async function lireTransform(page: Page): Promise<string> {
  return viewportLocator(page).evaluate((el) => (el.firstElementChild as HTMLElement | null)?.style.transform ?? '')
}

/** Scale ABSOLU courant, lu dans le `transform` inline du contenu (la cible, pas l'interpolé). */
export async function lireScale(page: Page): Promise<number> {
  return viewportLocator(page).evaluate((el) => {
    const t = (el.firstElementChild as HTMLElement | null)?.style.transform ?? ''
    const m = /scale\(([-\d.e]+)\)/.exec(t)
    return m ? Number(m[1]) : NaN
  })
}

/** `usePanZoom.ZOOM_SENSITIVITY` : `facteur = exp(-deltaY × 0,0015)`. */
const ZOOM_SENSITIVITY = 0.0015

/**
 * Amène le viewport à l'échelle `cible` par la MOLETTE : le geste réel, donc la transition CSS
 * réelle de 120 ms (sauf `prefers-reduced-motion`). Un seul événement quand c'est possible : la
 * mesure « +200 ms » part de lui. Rend l'échelle effectivement atteinte (bornée par le plancher et
 * le plafond du viewport).
 */
export async function zoomerA(page: Page, cible: number, ancre?: RegExp | { x: number; y: number }): Promise<number> {
  const p = ancre && !(ancre instanceof RegExp) ? ancre : await pointDeZoom(page, ancre)
  await page.mouse.move(p.x, p.y)
  let s = await lireScale(page)
  for (let i = 0; i < 4 && Math.abs(s / cible - 1) > 0.005; i++) {
    const deltaY = -Math.log(cible / s) / ZOOM_SENSITIVITY
    await page.mouse.wheel(0, deltaY)
    await page.waitForTimeout(250)
    const suivant = await lireScale(page)
    if (Math.abs(suivant - s) < 1e-6) break // borné : on ne bougera plus
    s = suivant
  }
  return s
}

/**
 * Point écran autour duquel zoomer : le centre du premier label dont le texte correspond à `ancre`,
 * sinon le centre du viewport. ⚠️ Zoomer au centre du CADRE tombe, à ×8, dans le vide entre deux
 * colonnes de l'Arbre ou dans le moyeu de la Couronne : la capture ne contient alors aucun label et
 * la mesure ne prouve rien (constaté au premier passage du harnais).
 */
export async function pointDeZoom(page: Page, ancre?: RegExp): Promise<{ x: number; y: number }> {
  const vp = viewportLocator(page)
  const box = await vp.boundingBox()
  if (!box) throw new Error('viewport pan/zoom introuvable')
  if (ancre) {
    const label = vp.locator('svg text', { hasText: ancre }).first()
    if ((await label.count()) > 0) {
      const b = await label.boundingBox()
      if (b && b.width > 0) {
        const x = Math.min(Math.max(b.x + b.width / 2, box.x + 5), box.x + box.width - 5)
        const y = Math.min(Math.max(b.y + b.height / 2, box.y + 5), box.y + box.height - 5)
        return { x, y }
      }
    }
  }
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

const ID_STYLE = 'halo-harnais-style'
const ID_MASQUE = 'halo-harnais-masque'

/**
 * Recoloration pour la mesure des LABELS : halo rouge, glyphe noir, tout le reste masqué.
 *
 * ⚠️ `text:not([fill="none"])` : une passe de halos (`fill="none"`, D4) ne doit PAS être remplie de
 * noir. Sinon chaque glyphe est peint deux fois, son anti-crénelage s'assombrit dans la capture
 * « glyphes seuls » et des pixels de BORD y passent pour du cœur de lettre, un faux chevauchement
 * mesuré au premier passage sur le code corrigé.
 */
/**
 * Masque tout ce qui n'est pas le dessin : l'interface posée SUR le cadre sans en faire partie (la
 * bulle orange « Une autre vue du vivant », un `span` en position absolue, comptée comme du halo au
 * premier passage ; le bouton « recadrer ») et l'infobulle, sœur du contenu scalé dans le viewport.
 * On masque TOUT puis on ré-affiche le seul viewport : une liste d'éléments à masquer oublierait le
 * prochain. `visibility` et non `display` : aucune géométrie ne bouge.
 */
const CSS_CHROME = `
body * { visibility: hidden !important; }
[data-panzoom-viewport], [data-panzoom-viewport] * { visibility: visible !important; }
[data-panzoom-viewport] > :not(:first-child), [data-panzoom-viewport] > :not(:first-child) * { visibility: hidden !important; }
`

export const CSS_LABELS = `${CSS_CHROME}
[data-panzoom-viewport] { background: #ffffff !important; }
[data-panzoom-viewport] svg path, [data-panzoom-viewport] svg circle,
[data-panzoom-viewport] svg rect, [data-panzoom-viewport] svg line { visibility: hidden !important; }
[data-panzoom-viewport] svg text:not([fill="none"]) { fill: #000000 !important; fill-opacity: 1 !important; }
[data-panzoom-viewport] svg [stroke="#ffffff"] { stroke: #ff0000 !important; stroke-opacity: 1 !important; }
`

/** Retire le halo, pour obtenir le masque des glyphes seuls (capture « A »). */
const CSS_SANS_HALO = `[data-panzoom-viewport] svg [stroke="#ffffff"] { stroke: none !important; }`

/** Recoloration pour la mesure des CONTOURS : traits rouges, aplats blancs, labels masqués. */
export function cssContours(repr: 'radial' | 'pavage'): string {
  const aplat =
    repr === 'radial'
      ? // Les liens de la Couronne sont des `path` SANS aplat : leur en donner un peindrait la
        // région entre la courbe et sa corde, et masquerait les liens voisins.
        `[data-panzoom-viewport] svg circle { fill: #ffffff !important; fill-opacity: 1 !important; }`
      : `[data-panzoom-viewport] svg rect, [data-panzoom-viewport] svg path { fill: #ffffff !important; fill-opacity: 1 !important; }`
  return `${CSS_CHROME}
[data-panzoom-viewport] { background: #ffffff !important; }
[data-panzoom-viewport] svg text { visibility: hidden !important; }
${aplat}
[data-panzoom-viewport] svg path, [data-panzoom-viewport] svg rect, [data-panzoom-viewport] svg circle {
  stroke: #ff0000 !important; stroke-opacity: 1 !important;
}
`
}

export async function poserStyle(page: Page, css: string): Promise<void> {
  await page.evaluate(
    ({ id, css }) => {
      document.getElementById(id)?.remove()
      const s = document.createElement('style')
      s.id = id
      s.textContent = css
      document.head.appendChild(s)
    },
    { id: ID_STYLE, css }
  )
}

async function basculerMasque(page: Page, actif: boolean): Promise<void> {
  await page.evaluate(
    ({ id, css, actif }) => {
      document.getElementById(id)?.remove()
      if (!actif) return
      const s = document.createElement('style')
      s.id = id
      s.textContent = css
      document.head.appendChild(s)
    },
    { id: ID_MASQUE, css: CSS_SANS_HALO, actif }
  )
}

/**
 * Capture du viewport, en base64.
 *
 * ⚠️ **Deux `requestAnimationFrame` AVANT la capture, sinon WebKit ment.** Sans écran, WebKit
 * headless ne produit pas de frame tant que rien ne lui en demande : la première capture qui suit un
 * geste renvoie l'image PÉRIMÉE (police de l'échelle précédente, ancrages décalés), la seconde l'image
 * juste. Mesuré le 2026-09-29 : 42 697 pixels d'écart entre deux captures consécutives sans aucune
 * intervention, zéro après deux rAF ; Chromium et Firefox, zéro dans les deux cas. Un navigateur
 * réel peint en continu : attendre la frame, c'est mesurer ce que voit le visiteur.
 * ⚠️ Ce n'est PAS le défaut WebKit de `non-scaling-stroke` (figé au changement d'échelle) : le spike
 * P1, rejoué avec la même attente, le montre intact (16 px à ×8, 2 px seulement après repaint forcé).
 */
export async function capturer(page: Page): Promise<string> {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  const png = await viewportLocator(page).screenshot({ animations: 'allow' })
  return png.toString('base64')
}

/**
 * Capture « A » : glyphes SEULS, halo retiré. ⚠️ À prendre APRÈS les captures du halo : retirer le
 * stroke force un repaint du `<text>`, qui « répare » précisément le défaut figé que l'on mesure
 * (Chromium, WebKit). Le masque est retiré à la sortie.
 */
export async function capturerGlyphes(page: Page): Promise<string> {
  await basculerMasque(page, true)
  await page.waitForTimeout(100)
  const a = await capturer(page)
  await basculerMasque(page, false)
  return a
}

export interface MesureLabels {
  /** Débord maximal du halo au-delà de l'encre du glyphe, en px écran (attendu : moitié du halo). */
  debord: number
  /** Idem, 99ᵉ centile (écarte un pixel isolé d'anti-crénelage). */
  debordP99: number
  /** Pixels de glyphe (cœur) repeints en rouge par un halo : un halo sur une lettre VOISINE. */
  chevauchement: number
  pixelsHalo: number
  pixelsGlyphe: number
}

/**
 * Compare la capture avec halo (`b64Halo`) et la capture glyphes seuls (`b64Glyphes`).
 *
 *  - encre (A)  : pixel nettement non blanc, le glyphe anti-crénelage compris ;
 *  - cœur (A)   : pixel sombre, l'intérieur des lettres ;
 *  - halo (B)   : pixel rouge.
 *
 * Débord = distance (euclidienne, px) du pixel rouge le plus éloigné à l'encre la plus proche.
 * Chevauchement = pixels de CŒUR en A devenus ROUGES en B. Son propre halo ne peut pas recouvrir
 * son propre glyphe (code d'origine : `paint-order: stroke` dans le même `<text>` ; code corrigé :
 * la passe des textes est peinte au-dessus de TOUS les halos) : un tel pixel est donc le halo d'un
 * AUTRE label.
 */
export async function analyserLabels(dec: Page, b64Halo: string, b64Glyphes: string): Promise<MesureLabels> {
  return dec.evaluate(
    async ({ b64Halo, b64Glyphes }) => {
      const lire = async (b64: string) => {
        const img = new Image()
        img.src = 'data:image/png;base64,' + b64
        await img.decode()
        const c = document.createElement('canvas')
        c.width = img.width
        c.height = img.height
        const g = c.getContext('2d')!
        g.drawImage(img, 0, 0)
        return { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data }
      }
      const B = await lire(b64Halo)
      const A = await lire(b64Glyphes)
      const w = Math.min(A.w, B.w)
      const h = Math.min(A.h, B.h)
      const N = w * h
      const encre = new Uint8Array(N)
      const coeur = new Uint8Array(N)
      const rouge = new Uint8Array(N)
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const k = y * w + x
          const ia = (y * A.w + x) * 4
          const ib = (y * B.w + x) * 4
          const maxA = Math.max(A.d[ia], A.d[ia + 1], A.d[ia + 2])
          encre[k] = maxA < 200 ? 1 : 0
          coeur[k] = maxA < 110 ? 1 : 0
          const r = B.d[ib], gg = B.d[ib + 1], bb = B.d[ib + 2]
          // Rouge à couverture ≥ ~50 % : un pixel de BORD de halo à 30 % de rouge sur blanc
          // (255, 178, 178) n'est pas du halo peint, c'est son anti-crénelage. Les éperons de `miter`
          // du défaut D-B, eux, sont pleinement rouges et restent comptés.
          rouge[k] = r > 200 && gg < 140 && bb < 140 ? 1 : 0
        }
      }
      // Transformée en distance (chanfrein 3-4, deux passes), en px approchés.
      const INF = 1e9
      const dist = new Float64Array(N)
      for (let k = 0; k < N; k++) dist[k] = encre[k] ? 0 : INF
      const at = (x: number, y: number) => dist[y * w + x]
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          let v = dist[y * w + x]
          if (x > 0) v = Math.min(v, at(x - 1, y) + 3)
          if (y > 0) {
            v = Math.min(v, at(x, y - 1) + 3)
            if (x > 0) v = Math.min(v, at(x - 1, y - 1) + 4)
            if (x < w - 1) v = Math.min(v, at(x + 1, y - 1) + 4)
          }
          dist[y * w + x] = v
        }
      }
      for (let y = h - 1; y >= 0; y--) {
        for (let x = w - 1; x >= 0; x--) {
          let v = dist[y * w + x]
          if (x < w - 1) v = Math.min(v, at(x + 1, y) + 3)
          if (y < h - 1) {
            v = Math.min(v, at(x, y + 1) + 3)
            if (x < w - 1) v = Math.min(v, at(x + 1, y + 1) + 4)
            if (x > 0) v = Math.min(v, at(x - 1, y + 1) + 4)
          }
          dist[y * w + x] = v
        }
      }
      const distances: number[] = []
      let chevauchement = 0
      let pixelsHalo = 0
      let pixelsGlyphe = 0
      // Bande de bord exclue : un label COUPÉ par le cadre du viewport a sa lettre hors champ et son
      // halo dedans, et passerait pour un halo démesuré (5 pixels à 5 px de débord, constaté).
      const BORD = 5
      for (let k = 0; k < N; k++) {
        if (coeur[k]) pixelsGlyphe++
        if (!rouge[k]) continue
        const x = k % w
        const y = (k - x) / w
        if (x < BORD || y < BORD || x >= w - BORD || y >= h - BORD) continue
        pixelsHalo++
        if (coeur[k]) chevauchement++
        distances.push(dist[k] / 3)
      }
      distances.sort((a, b) => a - b)
      const debord = distances.length ? distances[distances.length - 1] : 0
      const debordP99 = distances.length ? distances[Math.floor(distances.length * 0.99)] : 0
      return { debord, debordP99, chevauchement, pixelsHalo, pixelsGlyphe }
    },
    { b64Halo, b64Glyphes }
  )
}

export interface MesureContours {
  /** Épaisseur médiane des traits rouges, en px écran (min des courses horizontale et verticale). */
  epaisseur: number
  pixelsTrait: number
  /** Pixel de trait le plus proche du centre de la capture (repère de la capture), ancre de zoom. */
  pointTrait: { x: number; y: number } | null
}

export async function analyserContours(dec: Page, b64: string): Promise<MesureContours> {
  return dec.evaluate(async (b64) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + b64
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width
    c.height = img.height
    const g = c.getContext('2d')!
    g.drawImage(img, 0, 0)
    const { width: w, height: h } = c
    const d = g.getImageData(0, 0, w, h).data
    const rouge = new Uint8Array(w * h)
    for (let k = 0; k < w * h; k++) {
      const r = d[k * 4], gg = d[k * 4 + 1], bb = d[k * 4 + 2]
      rouge[k] = r > 150 && r - gg > 60 && r - bb > 60 ? 1 : 0
    }
    const hr = new Uint16Array(w * h)
    const vr = new Uint16Array(w * h)
    for (let y = 0; y < h; y++) {
      let x = 0
      while (x < w) {
        if (!rouge[y * w + x]) { x++; continue }
        let e = x
        while (e < w && rouge[y * w + e]) e++
        for (let i = x; i < e; i++) hr[y * w + i] = e - x
        x = e
      }
    }
    for (let x = 0; x < w; x++) {
      let y = 0
      while (y < h) {
        if (!rouge[y * w + x]) { y++; continue }
        let e = y
        while (e < h && rouge[e * w + x]) e++
        for (let i = y; i < e; i++) vr[i * w + x] = e - y
        y = e
      }
    }
    const t: number[] = []
    let pointTrait: { x: number; y: number } | null = null
    let meilleur = Infinity
    for (let k = 0; k < w * h; k++) {
      if (!rouge[k]) continue
      t.push(Math.min(hr[k], vr[k]))
      const x = k % w
      const y = (k - x) / w
      const d = (x - w / 2) ** 2 + (y - h / 2) ** 2
      if (d < meilleur) {
        meilleur = d
        pointTrait = { x, y }
      }
    }
    t.sort((a, b) => a - b)
    return { epaisseur: t.length ? t[Math.floor(t.length / 2)] : 0, pixelsTrait: t.length, pointTrait }
  }, b64)
}
