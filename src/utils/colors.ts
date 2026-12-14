// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { LR_DASHBOARD_RAMP } from '@/lib/iucnColors'

// Palette de couleurs cohérente basée sur la gamme de verts
export const GREEN_PALETTE = {
  // Verts principaux de la palette
  primary: '#2d5016',      // Vert foncé principal
  secondary: '#4a7c59',    // Vert mousse
  tertiary: '#6b8e23',     // Vert olive
  quaternary: '#8fbc8f',   // Vert gris clair
  light: '#9acd32',        // Vert jaune
  accent: '#228b22',       // Vert forêt
  
  // Nuances pour les dégradés
  shades: [
    '#1a3d0f',  // Vert très foncé
    '#2d5016',  // Vert foncé principal
    '#3f6b1f',  // Vert foncé moyen
    '#4a7c59',  // Vert mousse
    '#5a8a3a',  // Vert moyen
    '#6b8e23',  // Vert olive
    '#7ba428',  // Vert olive clair
    '#8fbc8f',  // Vert gris clair
    '#9acd32',  // Vert jaune
    '#a8d468',  // Vert clair
    '#b8e6b8',  // Vert très clair
    '#c8f0c8'   // Vert pastel
  ]
}

// Fonction pour générer une rampe de couleurs cohérente
export const generateGreenColorRamp = (count: number): string[] => {
  if (count === 0) return []
  if (count === 1) return [GREEN_PALETTE.primary]
  
  const colors: string[] = []
  const totalShades = GREEN_PALETTE.shades.length
  
  // Si on a moins de couleurs que de nuances disponibles, on prend des couleurs espacées
  if (count <= totalShades) {
    const step = Math.floor(totalShades / count)
    for (let i = 0; i < count; i++) {
      const index = Math.min(i * step, totalShades - 1)
      colors.push(GREEN_PALETTE.shades[index])
    }
  } else {
    // Si on a plus de couleurs que de nuances, on interpole
    for (let i = 0; i < count; i++) {
      const ratio = i / (count - 1)
      const shadeIndex = ratio * (totalShades - 1)
      const lowerIndex = Math.floor(shadeIndex)
      const upperIndex = Math.ceil(shadeIndex)
      
      if (lowerIndex === upperIndex) {
        colors.push(GREEN_PALETTE.shades[lowerIndex])
      } else {
        // Interpolation entre deux couleurs
        const lowerColor = hexToRgb(GREEN_PALETTE.shades[lowerIndex])
        const upperColor = hexToRgb(GREEN_PALETTE.shades[upperIndex])
        const t = shadeIndex - lowerIndex
        
        const r = Math.round(lowerColor.r + (upperColor.r - lowerColor.r) * t)
        const g = Math.round(lowerColor.g + (upperColor.g - lowerColor.g) * t)
        const b = Math.round(lowerColor.b + (upperColor.b - lowerColor.b) * t)
        
        colors.push(`rgb(${r}, ${g}, ${b})`)
      }
    }
  }
  
  return colors
}

/**
 * Génère N couleurs en interpolant dans une rampe fournie.
 * Si count <= ramp.length : prélève des couleurs espacées régulièrement.
 * Si count > ramp.length : interpole entre les stops de la rampe.
 * Remplace generateGreenColorRamp() pour les composants qui utilisent useChartRamp().
 */
export function generateColorRamp(count: number, ramp: string[]): string[] {
  if (count === 0 || ramp.length === 0) return []
  if (count === 1) return [ramp[0]]
  return Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1)
    const scaled = t * (ramp.length - 1)
    const lower = Math.floor(scaled)
    const upper = Math.min(Math.ceil(scaled), ramp.length - 1)
    if (lower === upper) return ramp[lower]
    const frac = scaled - lower
    const c1 = hexToRgb(ramp[lower])
    const c2 = hexToRgb(ramp[upper])
    const r = Math.round(c1.r + (c2.r - c1.r) * frac)
    const g = Math.round(c1.g + (c2.g - c1.g) * frac)
    const b = Math.round(c1.b + (c2.b - c1.b) * frac)
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
  })
}

/**
 * Échantillonne une couleur à la position t∈[0,1] dans une rampe par interpolation.
 */
export function sampleRamp(t: number, ramp: string[]): string {
  if (ramp.length === 0) return '#000000'
  const scaled = Math.max(0, Math.min(1, t)) * (ramp.length - 1)
  const lower = Math.floor(scaled)
  const upper = Math.min(Math.ceil(scaled), ramp.length - 1)
  if (lower === upper) return ramp[lower]
  const frac = scaled - lower
  const c1 = hexToRgb(ramp[lower])
  const c2 = hexToRgb(ramp[upper])
  const r = Math.round(c1.r + (c2.r - c1.r) * frac)
  const g = Math.round(c1.g + (c2.g - c1.g) * frac)
  const b = Math.round(c1.b + (c2.b - c1.b) * frac)
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
}

/**
 * Génère N couleurs catégorielles depuis une rampe en maximisant la distance visuelle
 * entre couleurs adjacentes (index 0, 1, 2 reçoivent des couleurs éloignées).
 * Utilise la méthode golden-ratio pour distribuer les stops dans la rampe.
 * À préférer sur generateColorRamp() pour les données catégorielles triées par taille.
 */
export function generateCategoricalColors(count: number, ramp: string[]): string[] {
  if (count === 0 || ramp.length === 0) return []
  if (count === 1) return [ramp[0]]
  const PHI = 0.618033988749895
  return Array.from({ length: count }, (_, i) => {
    const t = (i * PHI) % 1
    const scaled = t * (ramp.length - 1)
    const lower = Math.floor(scaled)
    const upper = Math.min(Math.ceil(scaled), ramp.length - 1)
    if (lower === upper) return ramp[lower]
    const frac = scaled - lower
    const c1 = hexToRgb(ramp[lower])
    const c2 = hexToRgb(ramp[upper])
    const r = Math.round(c1.r + (c2.r - c1.r) * frac)
    const g = Math.round(c1.g + (c2.g - c1.g) * frac)
    const b = Math.round(c1.b + (c2.b - c1.b) * frac)
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
  })
}

/**
 * Retourne '#ffffff' ou '#1a1a1a' selon lequel offre le meilleur ratio de
 * contraste WCAG 2.1 sur le fond donné. Compare les deux ratios réels plutôt
 * que d'utiliser un seuil fixe, ce qui évite les erreurs sur les couleurs
 * de luminance intermédiaire (bruns, kaki, olive…).
 */
/**
 * Luminance relative WCAG 2.1 d'une couleur (`0` = noir, `1` = blanc). Extraite de
 * `getContrastTextColor` par la story 26-11 : AC-R8 demande un **ratio de contraste calculé**
 * (`'link'` vs fond ≥ 3:1, WCAG 1.4.11 « non-text contrast »), pas une inspection à l'œil. Elle
 * était déjà écrite ici, inline — l'exposer évite qu'une seconde implémentation apparaisse dans un
 * test et dérive. Résultat de `getContrastTextColor` **byte-inchangé**.
 */
export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex)
  const toLinear = (c: number) => {
    const s = c / 255
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b)
}

/** Ratio de contraste WCAG 2.1 entre deux couleurs, dans `[1, 21]`. Symétrique, pur. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

export function getContrastTextColor(hex: string): string {
  const L = relativeLuminance(hex)
  const contrastWhite = (1 + 0.05) / (L + 0.05)
  const contrastDark  = (L + 0.05) / (0.01 + 0.05) // #1a1a1a ≈ L 0.01
  return contrastWhite >= contrastDark ? '#ffffff' : '#1a1a1a'
}

/**
 * **Compositing alpha `source-over`** : couleur RÉELLEMENT à l'écran quand `dessus` est peint à
 * `opacity` par-dessus `dessous`. Fonction PURE, arithmétique de canal, sortie toujours `#rrggbb`.
 *
 * ⚠️ Le mélange se fait en **sRGB non linéaire**, pas en linéaire — parce que c'est ce que fait le
 * navigateur pour `fill-opacity` (`color-interpolation` vaut `sRGB` par défaut en SVG). Un mélange
 * « correct » en espace linéaire donnerait une couleur plus claire que celle affichée, donc un
 * contraste sur-estimé : l'exact contraire du but.
 *
 * `opacity` hors `[0,1]` est clampé ; `1` rend `dessus` inchangé (aux arrondis près : aucun).
 */
export function compositeOver(dessus: string, dessous: string, opacity: number): string {
  const a = Math.max(0, Math.min(1, Number.isFinite(opacity) ? opacity : 1))
  const f = hexToRgb(dessus)
  const b = hexToRgb(dessous)
  const canal = (x: number, y: number) =>
    Math.round(x * a + y * (1 - a)).toString(16).padStart(2, '0')
  return `#${canal(f.r, b.r)}${canal(f.g, b.g)}${canal(f.b, b.b)}`
}

/**
 * Couleur de texte lisible sur `fill` **peint à `opacity` par-dessus `fond`** — story 26-5,
 * AC-A11Y-2. Le compositing alpha est fait **AVANT** le choix du texte ; sans lui, un segment
 * estompé reçoit la couleur calculée pour sa teinte PLEINE.
 *
 * ⭐ **Le défaut corrigé était mesuré, pas théorique.** Sous cross-filter, un segment non actif est
 * peint à `fill-opacity 0.5` : sur la rampe par défaut, **684 des 1 302 combinaisons** de la
 * cardinalité d'une base réelle tombaient sous 3:1 (pire cas **2,03:1**), et le cas nommé en revue de 26-9 —
 * `classe:Aves`, `#37581c` rendu `#95a689` à l'écran — recevait du **blanc** à **2,59:1** là où le
 * calcul sur la couleur composée choisit `#1a1a1a` à **6,71:1**. Avec ce helper : **0 / 1 302** sous
 * 3:1, pire cas 4,54:1. *(Le registre `deferred-work.md` annonçait « ~1,6:1 » — chiffre faux,
 * corrigé à 2,59:1 par la même story.)*
 *
 * ⛔ **Elle ne dit rien de la surface réellement sous le texte.** Supposer `fond` = la page, sous
 * prétexte que « le parent est toujours plus sombre, donc l'approximation est conservatrice », était
 * FAUX pour la Mosaïque : elle empile ses tuiles, un parent sombre assombrit l'enfant, et c'est le
 * blanc qu'il fallait (mesuré sur herpéto le 2026-10-26 : Lacertidés supposé 5,70:1, réel 1,49:1).
 * Les représentations de l'arbre du vivant peignent désormais une couleur opaque
 * (`couleurPeinte`, `@/lib/especes/segmentPaint`) et leur libellé lit cette couleur-là
 * (`couleurLibelle`). ⚠️ Depuis, cette fonction n'a plus d'appel dans le produit (vérifié au
 * grep : `themeResolve` compose par `compositeOver`) ; elle reste parce que
 * `contrasteLabels.test.ts` grave avec elle le défaut d'avant. Ne pas la rebrancher sur un segment :
 * passer par `couleurPeinte` puis `couleurLibelle`.
 *
 * ⚠️ **`opacity === 1` rend un résultat BYTE-IDENTIQUE à `getContrastTextColor(fill)`** — c'est la
 * garde de non-régression du chemin nominal (aucune sélection), prouvée sur les 1 302 combinaisons
 * dans `src/lib/especes/__tests__/contrasteLabels.test.ts`. Ne pas « optimiser » ce cas par un
 * court-circuit : il doit rester une CONSÉQUENCE de l'arithmétique, sinon la garde ne mord plus.
 */
export function contrastTextColorOver(fill: string, fond: string, opacity: number): string {
  return getContrastTextColor(compositeOver(fill, fond, opacity))
}

// Fonction utilitaire pour convertir hex (`#rrggbb` ou `#rgb`) ou rgb(...) en RGB
export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  // ⚠️ **Le hex COURT (`#abc`) est reconnu depuis 26-2, et ce n'est pas du confort.** La rampe de
  // graphiques est une valeur TENANT (`admin_config['theme'].chart_ramp`) : `themeSchema` n'impose
  // `#[0-9a-fA-F]{6}` qu'à l'ÉCRITURE par la route admin, et `getAdminConfig` ne revalide pas à la
  // lecture — une instance seedée en `psql` (chemin d'ops documenté) peut donc servir `#abc`. Le
  // navigateur, lui, l'accepte : le `fill` s'affichait juste, tandis que TOUT calcul dérivé
  // (contraste de label, contour `darkenHex`) retombait ici sur `{0,0,0}`. Résultat : un liseré
  // NOIR sur les bandes Règne/Phylum d'un seul tenant, sans erreur, sans test rouge.
  const shortResult = /^#?([a-f\d])([a-f\d])([a-f\d])$/i.exec(hex)
  if (shortResult) {
    // `#abc` ⇒ `#aabbcc` : duplication du digit, la règle CSS.
    return {
      r: parseInt(shortResult[1] + shortResult[1], 16),
      g: parseInt(shortResult[2] + shortResult[2], 16),
      b: parseInt(shortResult[3] + shortResult[3], 16),
    }
  }
  const hexResult = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
  if (hexResult) {
    return {
      r: parseInt(hexResult[1], 16),
      g: parseInt(hexResult[2], 16),
      b: parseInt(hexResult[3], 16),
    }
  }
  const rgbResult = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(hex)
  if (rgbResult) {
    return {
      r: parseInt(rgbResult[1], 10),
      g: parseInt(rgbResult[2], 10),
      b: parseInt(rgbResult[3], 10),
    }
  }
  return { r: 0, g: 0, b: 0 }
}

/**
 * Hex (ou `rgb(...)`, via `hexToRgb`) → **HSL**. Fonction PURE, aucun import React.
 *
 * ⚠️ **Convention verrouillée : `h` en DEGRÉS `[0,360)`, `s`/`l` en `[0,1]`.** C'est celle de la
 * copie privée `toHsl` qui vivait dans `src/hooks/__tests__/useChartRamp.test.ts` — cette paire
 * la REMPLACE (story 26-1). Laisser deux implémentations, c'est garantir qu'elles divergeront en
 * silence : le garde ANTI-BOUE de la rampe mesurerait alors une saturation que le rendu n'utilise
 * pas. Une seule source, importée des deux côtés.
 *
 * Gris pur (`r === g === b`) → `{ h: 0, s: 0 }` : aucune teinte n'est définie, `0` est la
 * convention usuelle (et non un vrai rouge — ne jamais lire `h` sans regarder `s`).
 */
export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const rgb = hexToRgb(hex)
  const r = rgb.r / 255
  const g = rgb.g / 255
  const b = rgb.b / 255
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  const l = (mx + mn) / 2
  const d = mx - mn
  if (d === 0) return { h: 0, s: 0, l }
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn)
  let h: number
  // `+6` quand `g < b` : sans ce report, la teinte des magentas serait NÉGATIVE (hors [0,360)).
  if (mx === r) h = (g - b) / d + (g < b ? 6 : 0)
  else if (mx === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  return { h: h * 60, s, l }
}

/**
 * **HSL → `#rrggbb`**, réciproque de `hexToHsl` (même convention : `h` en degrés, `s`/`l` en
 * `[0,1]`). Fonction PURE. `h` est normalisée modulo 360 (négatifs acceptés), `s`/`l` sont
 * clampés dans `[0,1]` : la sortie est TOUJOURS un hex 6 digits valide, jamais un `NaN` textuel
 * ni une composante hors borne — c'est ce qui permet aux appelants de dériver une couleur sans
 * garde défensive à leur niveau.
 */
export function hslToHex(h: number, s: number, l: number): string {
  const hh = ((h % 360) + 360) % 360
  const ss = Math.max(0, Math.min(1, s))
  const ll = Math.max(0, Math.min(1, l))
  const c = (1 - Math.abs(2 * ll - 1)) * ss
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1))
  const m = ll - c / 2
  let r = 0
  let g = 0
  let b = 0
  if (hh < 60) { r = c; g = x } else
  if (hh < 120) { r = x; g = c } else
  if (hh < 180) { g = c; b = x } else
  if (hh < 240) { g = x; b = c } else
  if (hh < 300) { r = x; b = c } else
  { r = c; b = x }
  const to255 = (v: number) =>
    Math.round((v + m) * 255).toString(16).padStart(2, '0')
  return `#${to255(r)}${to255(g)}${to255(b)}`
}

/**
 * **Assombrit une couleur du MÊME assombrissement que Nivo** (story 26-2, ADR-26-02) : le contour de
 * repos d'un segment est le ton plus foncé de son propre remplissage, jamais du blanc ni un accent fixe.
 *
 * ⚠️ **Ce n'est pas « un » assombrissement, c'est CELUI de Nivo — et c'est tout l'intérêt.** La
 * Mosaïque (`ResponsiveTreeMap`) et la Galaxie (`ResponsiveNetwork`) peignent leur bordure avec
 * `{ from: 'color', modifiers: [['darker', 0.6]] }` ; `@nivo/colors` délègue ce modifier à
 * `d3.rgb(couleur).darker(k)`, défini comme `chaque canal × 0.7^k`, arrondi puis clampé `[0,255]`.
 * Les deux représentations SVG maison (`PartitionChart`, `SunburstChart`) n'ont pas de moteur Nivo :
 * sans cette fonction, elles peindraient un contour *proche mais différent* — exactement le défaut
 * de parité qu'ADR-26-05 désigne comme le vrai risque de l'epic. La fixture de 8 couples dans
 * `colors.test.ts` (calculée avec `d3-color`) est ce qui verrouille l'égalité.
 *
 * ⛔ **`d3-color` n'est PAS importé, volontairement** : il est absent de `package.json` (dépendance
 * transitive de `@nivo/colors`). L'importer ferait dépendre du code applicatif d'un paquet qu'aucun
 * manifeste ne garantit. On réimplémente l'arithmétique — 3 lignes — et on la prouve par fixture.
 *
 * ⛔ **Rester en RGB multiplicatif.** La tentation, une fois `hexToHsl`/`hslToHex` (26-1) posés
 * au-dessus, est d'« harmoniser » en HSL. Non : le modèle n'a pas à être cohérent avec celui de la
 * rampe, il a à être IDENTIQUE à celui de Nivo. Un passage par HSL casserait la parité en silence.
 *
 * Accepte `#rrggbb` **ou** `rgb(...)` (via `hexToRgb` — cas d'une rampe tenant livrée par variable
 * CSS) ; sort toujours en `#rrggbb`. Entrée invalide → `#000000`, comportement hérité de `hexToRgb`.
 */
export function darkenHex(hex: string, k = 0.6): string {
  const { r, g, b } = hexToRgb(hex)
  const facteur = Math.pow(0.7, k)
  const canal = (c: number) =>
    Math.max(0, Math.min(255, Math.round(c * facteur))).toString(16).padStart(2, '0')
  return `#${canal(r)}${canal(g)}${canal(b)}`
}

/**
 * Dérive une palette de couleurs pour les tooltips à partir de la couleur de l'élément.
 * Garantit la lisibilité sur fond blanc en assombrissant les couleurs claires.
 */
export function tooltipPalette(elementColor: string) {
  const { r, g, b } = hexToRgb(elementColor)
  // Assombrit vers le noir pour garantir le contraste sur fond blanc
  const dark = (ratio: number) =>
    `rgb(${Math.round(r * (1 - ratio))},${Math.round(g * (1 - ratio))},${Math.round(b * (1 - ratio))})`
  return {
    title:       dark(0.45),
    value:       dark(0.28),
    hint:        `rgba(${Math.round(r * 0.6)},${Math.round(g * 0.6)},${Math.round(b * 0.6)},0.85)`,
    border:      `rgba(${r},${g},${b},0.35)`,
    divider:     `rgba(${r},${g},${b},0.2)`,
    filteredBg:  `rgba(${r},${g},${b},0.15)`,
    filteredText: dark(0.35),
  }
}


/**
 * Génère une rampe de 3 teintes très claires depuis la dernière couleur de primaryRamp.
 * Utilisé pour le fond de page en mode "dérivation automatique".
 * Blend avec blanc à 85 %, 90 %, 95 %.
 */
export function deriveBackgroundRamp(primaryRamp: string[]): string[] {
  const base = primaryRamp[primaryRamp.length - 1] || '#8fbc8f'
  const { r, g, b } = hexToRgb(base)
  return [0.85, 0.90, 0.95].map((ratio) => {
    const rr = Math.round(r + (255 - r) * ratio)
    const gg = Math.round(g + (255 - g) * ratio)
    const bb = Math.round(b + (255 - b) * ratio)
    return `#${rr.toString(16).padStart(2, '0')}${gg.toString(16).padStart(2, '0')}${bb.toString(16).padStart(2, '0')}`
  })
}

// Retourne k-1 seuils quantiles divisant `data` en k classes égales
export function quantileBreaks(data: number[], k: number): number[] {
  const sorted = [...data].sort((a, b) => a - b)
  if (sorted.length === 0) return []
  const breaks: number[] = []
  const seen = new Set<number>()
  for (let i = 1; i < k; i++) {
    const val = sorted[Math.round(i / k * (sorted.length - 1))]
    if (!seen.has(val)) { seen.add(val); breaks.push(val) }
  }
  return breaks
}

// Rampe Liste Rouge des dashboards Nivo — ré-exportée depuis le module pivot
// (source de vérité unique, story prep-postepic9-2-a11y AC3/D24). Distincte de
// la palette officielle `IUCN_COLORS` (badges/fiches) — frontière documentée
// dans src/lib/iucnColors.ts. Les valeurs hex ne vivent QUE dans le pivot.
export const LR_COLORS = LR_DASHBOARD_RAMP

// Couleurs spécifiques pour différents types de données
export const CHART_COLORS = {
  // Pour les graphiques en barres (listes rouges, etc.)
  bar: GREEN_PALETTE.primary,
  
  // Pour les graphiques en ligne (phénologie)
  line: GREEN_PALETTE.secondary,
  
  // Pour les bulles
  bubble: GREEN_PALETTE.tertiary,
  
  // Pour les éléments d'interface
  ui: {
    background: GREEN_PALETTE.light,
    text: GREEN_PALETTE.primary,
    border: GREEN_PALETTE.secondary,
    hover: GREEN_PALETTE.accent
  }
} 
