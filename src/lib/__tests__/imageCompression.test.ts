// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — module partagé de compression d'images (story `backlog-images-admin-config`, T2/AC3).
 *
 * Le geste canvas vivait en UN exemplaire dans `SoignerApercu.tsx` et en ZÉRO exemplaire
 * dans les deux écrans admin, qui lisaient le fichier brut. Ce module est le point unique.
 *
 * ⚠️ La partie CANVAS n'est pas testable telle quelle sous jsdom (`getContext('2d')` rend
 * `null`). Deux réponses, et il faut les deux :
 *   1. l'arithmétique et l'aiguillage sont des fonctions PURES, testées ici directement ;
 *   2. l'enveloppe canvas est testée avec un `getContext`/`toDataURL` instrumentés — c'est
 *      la seule façon de prouver AC5 (« un PNG reste un PNG ») sans navigateur.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  CIBLE_FAVICON,
  CIBLE_LOGO,
  CIBLE_OG_IMAGE,
  CIBLE_PARTAGE,
  CIBLE_POPUP,
  calculerDimensions,
  compresserImage,
  estSvg,
  formatEffectif,
  mimeCanvas,
  preparerImageAdmin,
  typeMimeEffectif,
} from '../imageCompression'

// ─── Arithmétique de redimensionnement ───────────────────────────────────────

describe('calculerDimensions', () => {
  it('réduit à la largeur maximale en conservant le ratio', () => {
    expect(calculerDimensions(1920, 1080, CIBLE_POPUP)).toEqual({ width: 960, height: 540 })
  })

  it('⛔ n\'AGRANDIT jamais une image plus petite que la cible', () => {
    // Agrandir gonflerait le poids sans ajouter un pixel d'information.
    expect(calculerDimensions(320, 180, CIBLE_POPUP)).toEqual({ width: 320, height: 180 })
  })

  it('honore AUSSI `maxHeight` quand elle est la contrainte mordante', () => {
    // Un logo haut et étroit : 300×1200 sous (maxWidth 800, maxHeight 400) est borné
    // par la HAUTEUR. Sans cette borne, il entrerait à 300×1200 — soit 3 fois la
    // hauteur que le rendu utilise, pour 3 fois le poids.
    expect(calculerDimensions(300, 1200, CIBLE_LOGO)).toEqual({ width: 100, height: 400 })
  })

  it('sans `maxHeight`, la hauteur n\'est pas bornée (comportement historique du partage)', () => {
    expect(CIBLE_PARTAGE.maxHeight).toBeUndefined()
    expect(calculerDimensions(960, 4000, CIBLE_PARTAGE)).toEqual({ width: 960, height: 4000 })
  })

  it('arrondit à l\'entier (un canvas n\'a pas de demi-pixel)', () => {
    const d = calculerDimensions(1000, 333, { maxWidth: 960, format: 'jpeg' })
    expect(Number.isInteger(d.width)).toBe(true)
    expect(Number.isInteger(d.height)).toBe(true)
  })

  it('ne rend jamais une dimension nulle (une image 1 px reste rendable)', () => {
    const d = calculerDimensions(2000, 1, CIBLE_FAVICON)
    expect(d.width).toBeGreaterThanOrEqual(1)
    expect(d.height).toBeGreaterThanOrEqual(1)
  })
})

// ─── Aiguillage par type MIME (AC5 / D4) ─────────────────────────────────────

describe('formatEffectif — aiguillage MIME (AC5/D4)', () => {
  it('`selon-mime` : un PNG reste un PNG (transparence préservée)', () => {
    expect(formatEffectif('image/png', 'selon-mime')).toBe('png')
  })

  it('`selon-mime` : un JPEG reste un JPEG', () => {
    expect(formatEffectif('image/jpeg', 'selon-mime')).toBe('jpeg')
  })

  // ⛔ Ce cas figeait auparavant le comportement INVERSE (« un WebP part en JPEG »), et
  //    c'était un défaut, pas une décision : le canvas n'étant pas pré-rempli, un pixel
  //    `alpha 0` encodé en JPEG devient NOIR. Un logo `.webp`/`.avif`/`.gif` à fond
  //    transparent ressortait donc avec un bloc noir sur le site public, sans un mot —
  //    exactement ce que `CIBLE_LOGO` déclare vouloir éviter, fermé pour le seul PNG.
  //    Relevé en revue adverse le 2026-09-13.
  it.each(['image/webp', 'image/avif', 'image/gif'])(
    '`selon-mime` : %s sort en PNG — il porte un canal alpha',
    (mime) => {
      expect(formatEffectif(mime, 'selon-mime')).toBe('png')
    },
  )

  it('`selon-mime` : un format SANS alpha part bien en JPEG', () => {
    // AC négatif : la correction ci-dessus ne doit pas envoyer TOUT en PNG, qui est sans
    // perte — un JPEG de photo y gagnerait un poids considérable.
    expect(formatEffectif('image/jpeg', 'selon-mime')).toBe('jpeg')
    expect(formatEffectif('image/bmp', 'selon-mime')).toBe('jpeg')
    expect(formatEffectif('', 'selon-mime')).toBe('jpeg')
  })

  it('un format IMPOSÉ gagne sur le type du fichier', () => {
    expect(formatEffectif('image/png', 'jpeg')).toBe('jpeg')
    expect(formatEffectif('image/jpeg', 'png')).toBe('png')
  })

  it('mimeCanvas mappe vers le type attendu par toDataURL', () => {
    expect(mimeCanvas('jpeg')).toBe('image/jpeg')
    expect(mimeCanvas('png')).toBe('image/png')
  })
})

describe('estSvg', () => {
  it('reconnaît un SVG par son type MIME', () => {
    expect(estSvg(new File([''], 'l.svg', { type: 'image/svg+xml' }))).toBe(true)
  })

  it('reconnaît un SVG dont le type MIME est absent, par son extension', () => {
    // Certains navigateurs/OS laissent `type` vide sur un glisser-déposer.
    expect(estSvg(new File([''], 'logo.SVG', { type: '' }))).toBe(true)
  })

  it('ne prend pas un PNG pour un SVG', () => {
    expect(estSvg(new File([''], 'l.png', { type: 'image/png' }))).toBe(false)
  })
})

describe('typeMimeEffectif — un seul point de normalisation', () => {
  it('retire les PARAMÈTRES du type MIME', () => {
    // `image/svg+xml; charset=utf-8` doit décider comme `image/svg+xml`, sinon deux
    // lectures du même fichier divergent.
    expect(typeMimeEffectif(new File([''], 'l.svg', { type: 'image/svg+xml; charset=utf-8' }))).toBe(
      'image/svg+xml',
    )
  })

  it('normalise la CASSE', () => {
    expect(typeMimeEffectif(new File([''], 'l.png', { type: 'IMAGE/PNG' }))).toBe('image/png')
  })

  it.each([
    ['logo.SVG', 'image/svg+xml'],
    ['fond.WebP', 'image/webp'],
    ['photo.JPG', 'image/jpeg'],
    ['anim.gif', 'image/gif'],
  ])('replie sur l’EXTENSION quand le type est vide — %s', (nom, attendu) => {
    // Le cas du glisser-déposer : c'est lui qui faisait diverger `estSvg` (qui le traitait)
    // et l'aiguillage de format (qui l'ignorait).
    expect(typeMimeEffectif(new File([''], nom, { type: '' }))).toBe(attendu)
  })

  it('rend la chaîne vide quand rien ne permet de trancher', () => {
    expect(typeMimeEffectif(new File([''], 'sansextension', { type: '' }))).toBe('')
  })
})

// ─── Cibles déclarées ────────────────────────────────────────────────────────

describe('cibles de compression (D3/D4)', () => {
  it('popup et partage partagent la MÊME cible 960 px / JPEG 0,82', () => {
    // Le partage était la source du geste : sa cible ne doit pas bouger en devenant partagée.
    expect(CIBLE_PARTAGE.maxWidth).toBe(960)
    expect(CIBLE_PARTAGE.format).toBe('jpeg')
    expect(CIBLE_POPUP.maxWidth).toBe(960)
    expect(CIBLE_POPUP.format).toBe('jpeg')
  })

  it('⛔ le LOGO est `selon-mime`, JAMAIS un JPEG imposé (D4)', () => {
    // Forcer le JPEG rastériserait un SVG et détruirait la transparence d'un PNG.
    expect(CIBLE_LOGO.format).toBe('selon-mime')
  })

  it('le favicon est un PNG (transparence requise) et petit', () => {
    expect(CIBLE_FAVICON.format).toBe('png')
    expect(CIBLE_FAVICON.maxWidth).toBe(180)
  })

  it('og_image est un JPEG à la dimension canonique Open Graph', () => {
    expect(CIBLE_OG_IMAGE.format).toBe('jpeg')
    expect(CIBLE_OG_IMAGE.maxWidth).toBe(1200)
  })
})

// ─── Enveloppe canvas (instrumentée) ─────────────────────────────────────────

type AppelToDataUrl = { mime: string; qualite: number | undefined; w: number; h: number }

function instrumenterCanvas(): AppelToDataUrl[] {
  const appels: AppelToDataUrl[] = []
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: () => {},
  } as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function (
    this: HTMLCanvasElement,
    mime?: string,
    qualite?: unknown,
  ) {
    appels.push({
      mime: mime ?? '',
      qualite: typeof qualite === 'number' ? qualite : undefined,
      w: this.width,
      h: this.height,
    })
    return `data:${mime};base64,ZFAKE`
  })
  return appels
}

/**
 * jsdom n'implémente pas le décodage d'image : `img.src = …` ne déclenche jamais
 * `onload`. On le simule en interceptant l'affectation de `src`.
 */
function instrumenterImage(naturalWidth: number, naturalHeight: number) {
  class FakeImage {
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    width = naturalWidth
    height = naturalHeight
    set src(_v: string) {
      setTimeout(() => this.onload?.(), 0)
    }
  }
  vi.stubGlobal('Image', FakeImage)
  // `compresserImage` passe par `window.Image` (comme le code d'origine du partage).
  Object.defineProperty(window, 'Image', { value: FakeImage, writable: true, configurable: true })
}

beforeEach(() => {
  instrumenterImage(1920, 1080)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function fichier(type: string, nom = 'x'): File {
  return new File(['xxxx'], nom, { type })
}

describe('compresserImage — enveloppe canvas', () => {
  it('applique la dimension calculée et le MIME du format demandé', async () => {
    const appels = instrumenterCanvas()
    await compresserImage(fichier('image/jpeg'), CIBLE_POPUP)
    expect(appels).toHaveLength(1)
    expect(appels[0]).toMatchObject({ mime: 'image/jpeg', qualite: 0.82, w: 960, h: 540 })
  })

  it('un PNG demandé en PNG ne reçoit AUCUN paramètre de qualité', async () => {
    // `toDataURL('image/png', 0.82)` est silencieusement ignoré par les navigateurs :
    // passer une qualité sur un PNG laisse croire à une compression qui n'a pas lieu.
    const appels = instrumenterCanvas()
    await compresserImage(fichier('image/png'), { maxWidth: 180, format: 'png' })
    expect(appels[0].mime).toBe('image/png')
    expect(appels[0].qualite).toBeUndefined()
  })

  it('rejette proprement quand le canvas est indisponible', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    await expect(compresserImage(fichier('image/jpeg'), CIBLE_POPUP)).rejects.toThrow(/canvas/i)
  })
})

describe('preparerImageAdmin — SVG jamais rastérisé (AC5/D4)', () => {
  it('⛔ un SVG NE PASSE PAS par le canvas, même avec une cible JPEG', async () => {
    const appels = instrumenterCanvas()
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="4" height="4"/></svg>'
    const out = await preparerImageAdmin(
      new File([svg], 'l.svg', { type: 'image/svg+xml' }),
      CIBLE_OG_IMAGE, // cible JPEG : l'aiguillage SVG doit gagner quand même
    )
    expect(appels).toHaveLength(0) // le canvas n'a pas été touché
    expect(out.startsWith('data:image/svg+xml')).toBe(true)
  })

  it('un PNG passé en cible `selon-mime` ressort en PNG', async () => {
    const appels = instrumenterCanvas()
    await preparerImageAdmin(fichier('image/png'), CIBLE_LOGO)
    expect(appels[0].mime).toBe('image/png')
  })

  it('un JPEG passé en cible `selon-mime` ressort en JPEG', async () => {
    const appels = instrumenterCanvas()
    await preparerImageAdmin(fichier('image/jpeg'), CIBLE_LOGO)
    expect(appels[0].mime).toBe('image/jpeg')
  })

  it('⛔ un SVG GLISSÉ-DÉPOSÉ (type MIME vide) ressort avec l’en-tête `data:image/svg+xml`', async () => {
    // ⛔ Le défaut : `FileReader` construit le préfixe depuis `File.type`, donc un type vide
    //    produisait `data:application/octet-stream;base64,…`. `estSvg` reconnaissait bien le
    //    fichier (par l'extension) et le passait en passe-plat, mais la valeur qui en
    //    sortait n'était plus vue comme un SVG par la garde de sûreté, plus vue comme une
    //    image par le plafond serveur, et finalement refusée par le schéma avec un message
    //    de format. La branche ne pouvait réussir dans AUCUN cas. Revue adverse, 2026-09-13.
    const appels = instrumenterCanvas()
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="4" height="4"/></svg>'
    const out = await preparerImageAdmin(new File([svg], 'logo.svg', { type: '' }), CIBLE_LOGO)
    expect(appels).toHaveLength(0) // toujours pas de rastérisation
    expect(out.startsWith('data:image/svg+xml;base64,')).toBe(true)
  })

  it('⚠️ une data URL DÉJÀ bien typée n’est pas réécrite', async () => {
    // AC négatif : on corrige un en-tête faux, on ne reconstruit pas ceux qui sont justes.
    instrumenterCanvas()
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>'
    const out = await preparerImageAdmin(
      new File([svg], 'l.svg', { type: 'image/svg+xml' }),
      CIBLE_LOGO,
    )
    expect(out.startsWith('data:image/svg+xml')).toBe(true)
  })
})
