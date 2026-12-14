// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Génère une image de fond pour les PDF qui reproduit les taches
 * de couleur (radial gradients) du CSS globals.css.
 *
 * Lit les CSS variables --color-bg-gradient-start et --color-bg-gradient-end
 * depuis le DOM au moment de l'appel, puis dessine sur un <canvas> hors-écran
 * au ratio A4 (1:√2). Retourne un dataURL PNG.
 */

/** Ratio A4 (identique A3, A5…) */
const A4_RATIO = Math.SQRT2 // ≈ 1.4142

/** Résolution du canvas (largeur en px) — 1200px donne un bon rendu 150 dpi */
const CANVAS_WIDTH = 1200
const CANVAS_HEIGHT = Math.round(CANVAS_WIDTH * A4_RATIO)

/**
 * Parse une couleur hex (#rrggbb) en composantes r, g, b (0-255).
 */
function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const h = hex.replace('#', '')
  return {
    r: parseInt(h.substring(0, 2), 16),
    g: parseInt(h.substring(2, 4), 16),
    b: parseInt(h.substring(4, 6), 16),
  }
}

/**
 * Crée une couleur rgba à partir d'un hex et d'une opacité (0–1).
 */
function rgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/**
 * Dessine un gradient radial circulaire sur le canvas.
 */
function drawBlob(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  stops: Array<{ offset: number; alpha: number }>
) {
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius)
  for (const s of stops) {
    grad.addColorStop(s.offset, rgba(color, s.alpha))
  }
  grad.addColorStop(1, rgba(color, 0))
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
}

/**
 * Lit les CSS variables du thème actif depuis le DOM.
 */
function readThemeColors(): { bgStart: string; bgEnd: string } {
  const root = getComputedStyle(document.documentElement)
  const bgStart = root.getPropertyValue('--color-bg-gradient-start').trim() || '#a76528'
  const bgEnd = root.getPropertyValue('--color-bg-gradient-end').trim() || '#22c55e'
  return { bgStart, bgEnd }
}

/**
 * Génère un dataURL PNG du fond PDF reproduisant les taches du site.
 *
 * Les taches sont positionnées pour couvrir généreusement la page :
 * - Tache centrale haute — bgEnd, couvre le tiers supérieur
 * - Tache centrale — bgStart, couvre le centre
 * - Tache bas-gauche — bgStart, grande et intense
 * - Tache bas-droite — bgEnd, grande et intense
 */
export function generatePDFBackground(): string {
  const { bgStart, bgEnd } = readThemeColors()

  const canvas = document.createElement('canvas')
  canvas.width = CANVAS_WIDTH
  canvas.height = CANVAS_HEIGHT
  const ctx = canvas.getContext('2d')!

  // Fond de base — gris clair comme body { background: #f3f4f6 }
  ctx.fillStyle = '#f3f4f6'
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

  // Tache 1 — haute centre-droite (bgEnd)
  // Grande, couvre le tiers supérieur de la page
  drawBlob(ctx, CANVAS_WIDTH * 0.65, CANVAS_HEIGHT * 0.08, CANVAS_HEIGHT * 0.5, bgEnd, [
    { offset: 0, alpha: 0.22 },
    { offset: 0.4, alpha: 0.12 },
    { offset: 0.7, alpha: 0.05 },
  ])

  // Tache 2 — centre-gauche (bgStart)
  // Couvre le milieu de la page
  drawBlob(ctx, CANVAS_WIDTH * 0.3, CANVAS_HEIGHT * 0.45, CANVAS_HEIGHT * 0.45, bgStart, [
    { offset: 0, alpha: 0.20 },
    { offset: 0.4, alpha: 0.10 },
    { offset: 0.7, alpha: 0.04 },
  ])

  // Tache 3 — bas-gauche (bgStart, plus intense)
  drawBlob(ctx, -CANVAS_WIDTH * 0.1, CANVAS_HEIGHT * 0.85, CANVAS_HEIGHT * 0.55, bgStart, [
    { offset: 0, alpha: 0.35 },
    { offset: 0.35, alpha: 0.18 },
    { offset: 0.65, alpha: 0.08 },
  ])

  // Tache 4 — bas-droite (bgEnd, plus intense)
  drawBlob(ctx, CANVAS_WIDTH * 1.1, CANVAS_HEIGHT * 0.85, CANVAS_HEIGHT * 0.55, bgEnd, [
    { offset: 0, alpha: 0.35 },
    { offset: 0.35, alpha: 0.18 },
    { offset: 0.65, alpha: 0.08 },
  ])

  return canvas.toDataURL('image/png')
}

/**
 * Convertit une image (chemin public ou data URL) en dataURL base64
 * pour injection dans un PDF @react-pdf/renderer.
 */
export async function imageToDataUrl(src: string): Promise<string | null> {
  if (!src) return null
  // Déjà un data URL
  if (src.startsWith('data:')) return src
  try {
    const img = document.createElement('img')
    img.crossOrigin = 'anonymous'
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject()
      img.src = src
    })
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    return canvas.toDataURL('image/png')
  } catch {
    return null
  }
}
