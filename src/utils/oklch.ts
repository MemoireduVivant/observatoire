// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * **OkLab / OkLCH** — espace perceptuellement uniforme (Björn Ottosson, 2020). Module PUR :
 * aucun import, aucun React, aucun `pool`, aucune constante de produit.
 *
 * ⚠️ **FRONTIÈRE DE DÉPENDANCE, à ne jamais inverser** (story 26-1 / ADR-26-20) : `oklch.ts` ne
 * dépend de RIEN ; `colors.ts` (346 lignes, quatre sujets déjà — HSL, `darkenHex` sRGB, tooltips,
 * quantiles) **peut** l'importer, jamais l'inverse. Verser OkLab dans `colors.ts` en ferait un
 * fourre-tout de plus de 450 lignes ; l'isoler garde le noyau colorimétrique testable seul.
 *
 * ⚠️ **Pourquoi réimplémenter au lieu d'importer `culori` / `colorjs.io` / `d3-color`.** Même
 * discipline qu'ADR-26-02, avec une nuance à comprendre : ADR-26-02 refusait `d3-color` pour trois
 * lignes triviales ; ici le calcul est plus lourd (deux matrices 3×3 + racine cubique + recherche
 * binaire). La position cohérente n'est donc PAS « pas de dépendance » mais **« pas de dépendance
 * non prouvée »** : on réimplémente ET on prouve par DEUX fixtures (`__tests__/oklch.test.ts`) —
 * l'aller-retour byte-exact **plus** les valeurs de référence d'Ottosson. L'aller-retour SEUL ne
 * prouverait que la bijection (une conversion fausse dans les deux sens le passerait).
 *
 * ⛔ **Ce module ne remplace PAS `darkenHex`** (`colors.ts`), qui reste en sRGB multiplicatif :
 * ce n'est pas du code de couleur mais du **code de compatibilité** avec `d3.rgb().darker(k)` de
 * Nivo (ADR-26-20). Le migrer ici produirait des contours *perceptivement meilleurs* et
 * *différents de Nivo* — donc casserait ADR-26-05 **en améliorant quelque chose**.
 *
 * Conventions : `l ∈ [0,1]` (clarté perçue), `c ≥ 0` (chroma, ~0,32 max en sRGB), `h` en DEGRÉS
 * `[0,360)`. Comme en HSL, `h` n'a **aucun sens** quand `c ≈ 0` — ne jamais lire `h` sans regarder `c`.
 */

/** Couleur en coordonnées cylindriques OkLCH. `h` en degrés `[0,360)`. */
export interface Oklch {
  l: number
  c: number
  h: number
}

/** Couleur en coordonnées cartésiennes OkLab (`a` vert↔rouge, `b` bleu↔jaune). */
export interface Oklab {
  l: number
  a: number
  b: number
}

/** Composante sRGB encodée `[0,1]` → linéaire `[0,1]` (courbe sRGB, PAS une gamma 2.2). */
function srgbToLinear(v: number): number {
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
}

/** Composante linéaire `[0,1]` → sRGB encodée `[0,1]`. Réciproque exacte de `srgbToLinear`. */
function linearToSrgb(v: number): number {
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055
}

/** RGB linéaire `[0,1]³` → OkLab. Matrice LMS d'Ottosson + racine cubique. */
function linearRgbToOklab(r: number, g: number, b: number): Oklab {
  const lms1 = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b
  const lms2 = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b
  const lms3 = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b
  // `Math.cbrt` et non `Math.pow(x, 1/3)` : la seconde rend `NaN` sur un négatif, ce qui arrive
  // légitimement en marge de gamut pendant la recherche binaire de `maxChromaInGamut`.
  const l_ = Math.cbrt(lms1)
  const m_ = Math.cbrt(lms2)
  const s_ = Math.cbrt(lms3)
  return {
    l: 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
    a: 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
    b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
  }
}

/** OkLab → RGB **linéaire**, NON clampé : les composantes hors `[0,1]` signalent le hors-gamut. */
function oklabToLinearRgb(lab: Oklab): { r: number; g: number; b: number } {
  const l_ = lab.l + 0.3963377774 * lab.a + 0.2158037573 * lab.b
  const m_ = lab.l - 0.1055613458 * lab.a - 0.0638541728 * lab.b
  const s_ = lab.l - 0.0894841775 * lab.a - 1.2914855480 * lab.b
  const l = l_ * l_ * l_
  const m = m_ * m_ * m_
  const s = s_ * s_ * s_
  return {
    r: 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    g: -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    b: -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  }
}

/**
 * Seuil d'achromatisme. ⚠️ **Pas `c === 0` : un gris pur ne sort JAMAIS à zéro exact.** Les
 * matrices d'Ottosson laissent ~1e-17 de résidu sur `a`/`b` pour `#808080` ou `#ffffff` — assez
 * pour qu'`atan2` rende une teinte parfaitement arbitraire (89,88° mesuré) sur une couleur qui
 * n'en a aucune. Un appelant qui cherche « le premier stop chromatique » de la rampe tenant, comme
 * `partitionLayout.ts`, se ferait alors ancrer sur ce fantôme : bug silencieux PAR TENANT.
 */
const CHROMA_NEUTRE = 1e-6

/** OkLab → OkLCH (`c = hypot(a,b)`, `h = atan2(b,a)` ramené dans `[0,360)`). */
export function oklabToOklch(lab: Oklab): Oklch {
  const brut = Math.sqrt(lab.a * lab.a + lab.b * lab.b)
  // Teinte indéfinie pour un neutre : `0` par CONVENTION (comme `hexToHsl`), jamais un vrai rouge.
  if (brut < CHROMA_NEUTRE) return { l: lab.l, c: 0, h: 0 }
  return { l: lab.l, c: brut, h: ((Math.atan2(lab.b, lab.a) * 180) / Math.PI + 360) % 360 }
}

/** OkLCH → OkLab. `h` est normalisée modulo 360 (les négatifs sont acceptés). */
export function oklchToOklab(l: number, c: number, h: number): Oklab {
  const rad = ((((h % 360) + 360) % 360) * Math.PI) / 180
  return { l, a: c * Math.cos(rad), b: c * Math.sin(rad) }
}

/** RGB `[0,255]³` (sRGB encodé) → OkLCH. */
export function rgbToOklch(r: number, g: number, b: number): Oklch {
  return oklabToOklch(
    linearRgbToOklab(srgbToLinear(r / 255), srgbToLinear(g / 255), srgbToLinear(b / 255)),
  )
}

/**
 * Parse STRICT de `#rrggbb` / `#rgb`. ⚠️ **Volontairement plus strict que `hexToRgb`**
 * (`colors.ts`), qui accepte aussi `rgb(...)` : ce module ne peut pas l'importer (frontière de
 * dépendance ci-dessus). Un appelant qui manipule une rampe TENANT — potentiellement livrée en
 * `rgb(...)` par variable CSS — doit donc passer par `hexToRgb` **puis** `rgbToOklch`, jamais par
 * `hexToOklch` : c'est ce que fait `partitionLayout.ts`, avec le commentaire qui l'explique.
 * Entrée non reconnue → noir (même comportement hérité que `hexToRgb`).
 */
function parseHexStrict(hex: string): { r: number; g: number; b: number } {
  const court = /^#?([a-f\d])([a-f\d])([a-f\d])$/i.exec(hex)
  if (court) {
    return {
      r: parseInt(court[1] + court[1], 16),
      g: parseInt(court[2] + court[2], 16),
      b: parseInt(court[3] + court[3], 16),
    }
  }
  const long = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
  if (long) {
    return { r: parseInt(long[1], 16), g: parseInt(long[2], 16), b: parseInt(long[3], 16) }
  }
  return { r: 0, g: 0, b: 0 }
}

/** `#rrggbb` (ou `#rgb`) → OkLCH. Voir la note de `parseHexStrict` sur les entrées `rgb(...)`. */
export function hexToOklch(hex: string): Oklch {
  const { r, g, b } = parseHexStrict(hex)
  return rgbToOklch(r, g, b)
}

/**
 * OkLCH → `#rrggbb`. **Toujours** un hex 6 digits valide : les composantes sont clampées `[0,255]`
 * après arrondi.
 *
 * ⚠️ **Ce clamp final est un filet, PAS le gamut mapping.** Clamper canal par canal une couleur
 * franchement hors-gamut déplace la TEINTE de 10 à 20° **en silence** — le défaut que l'AC
 * `GAMUT` traque. Un appelant qui construit une couleur en OkLCH doit d'abord passer par
 * `clampChromaToGamut` (qui, lui, préserve `l` et `h` exactement).
 */
export function oklchToHex(l: number, c: number, h: number): string {
  const lin = oklabToLinearRgb(oklchToOklab(l, c, h))
  const canal = (v: number) => {
    const encode = linearToSrgb(v)
    const octet = Math.round(Math.max(0, Math.min(1, encode)) * 255)
    return octet.toString(16).padStart(2, '0')
  }
  return `#${canal(lin.r)}${canal(lin.g)}${canal(lin.b)}`
}

/** Tolérance d'appartenance au gamut sRGB, en RGB LINÉAIRE (avant encodage). */
const GAMUT_EPSILON = 1e-6

/** Les trois canaux linéaires sont-ils dans `[0,1]` (à `GAMUT_EPSILON` près) ? */
function dansLeGamut(l: number, c: number, h: number): boolean {
  const { r, g, b } = oklabToLinearRgb(oklchToOklab(l, c, h))
  return (
    r >= -GAMUT_EPSILON && r <= 1 + GAMUT_EPSILON &&
    g >= -GAMUT_EPSILON && g <= 1 + GAMUT_EPSILON &&
    b >= -GAMUT_EPSILON && b <= 1 + GAMUT_EPSILON
  )
}

/** Borne haute de la recherche binaire : aucune couleur sRGB ne dépasse `c ≈ 0,33` en OkLCH. */
const CHROMA_BORNE_HAUTE = 0.4
/** 24 itérations sur `[0 ; 0,4]` ⇒ précision ~2,4·10⁻⁸, très en dessous du JND (~0,002). */
const GAMUT_ITERATIONS = 24

/**
 * **Chroma maximale atteignable en sRGB** pour une clarté et une teinte données — par recherche
 * binaire, `l` et `h` tenus FIXES.
 *
 * C'est la fonction qui rend la palette de 26-1 *gamut-aware* : à `l` constant, le gamut sRGB est
 * très asymétrique (un jaune y tient trois fois plus de chroma qu'un bleu). Ignorer cette
 * asymétrie, c'est soit plafonner toute la palette au plus pauvre, soit laisser les teintes riches
 * sortir du gamut et se faire clipper — les deux défauts que la révision 2026-07-27 corrige.
 *
 * ⛔ **Aucune mémoïsation, volontairement** (ADR-26-20). La palette de `/especes` fait ~25 classes
 * × 3 rangs et se recalcule seulement quand l'arbre ou la rampe change (`fills` est déjà mémoïsé
 * côté `PartitionChart`/`SunburstChart`, `cmap` côté Mosaïque/Galaxie). Un cache serait une source
 * de bug de plus — invalidation, clé, fuite entre tenants — pour un gain non mesurable.
 */
export function maxChromaInGamut(l: number, h: number): number {
  if (!dansLeGamut(l, 0, h)) return 0 // `l` hors [0,1] : aucune chroma n'est atteignable.
  let bas = 0
  let haut = CHROMA_BORNE_HAUTE
  for (let i = 0; i < GAMUT_ITERATIONS; i++) {
    const milieu = (bas + haut) / 2
    if (dansLeGamut(l, milieu, h)) bas = milieu
    else haut = milieu
  }
  return bas
}

/**
 * **Gamut mapping par CLAMP DE CHROMA** — `l` et `h` sont préservés EXACTEMENT, seule `c` recule
 * jusqu'à la frontière sRGB.
 *
 * ⛔ **Jamais par clip de canal.** Écrêter `r`/`g`/`b` indépendamment change les rapports entre
 * canaux, donc déplace la teinte de 10 à 20° — et ce déplacement est **silencieux** : la couleur
 * reste plausible, aucun test naïf ne rougit, seule une capture le révèle. C'est exactement le
 * mode d'échec qui a coûté le premier passage de 26-1.
 */
export function clampChromaToGamut(l: number, c: number, h: number): number {
  if (c <= 0) return 0
  if (dansLeGamut(l, c, h)) return c
  return maxChromaInGamut(l, h)
}

/**
 * **ΔE OkLab** = distance euclidienne dans OkLab, l'espace où cette distance est (à peu près)
 * proportionnelle à la différence PERÇUE. C'est ce qui remplace le `ΔHue ≥ 40°` d'ADR-26-01 :
 * mesurer une séparation en degrés HSL donne une distance NOMINALE, pas perçue — deux teintes à
 * 45° peuvent être jumelles à l'œil (bleus) ou criardes (jaune/vert).
 *
 * Repères : JND ≈ 0,002 en conditions de laboratoire ; sur des aplats larges côte à côte, un écart
 * confortablement lisible se situe vers 0,035 (seuil retenu par AC1-R).
 */
export function deltaEOk(x: Oklch, y: Oklch): number {
  const a = oklchToOklab(x.l, x.c, x.h)
  const b = oklchToOklab(y.l, y.c, y.h)
  return Math.hypot(a.l - b.l, a.a - b.a, a.b - b.b)
}
