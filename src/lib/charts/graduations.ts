// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Graduations d'axe calculées depuis la place réellement rendue (story
 * `backlog-mobile-6-axes-lisibles`).
 *
 * ## La règle
 * **Une graduation se calcule depuis la place réellement rendue, jamais depuis l'écran ni depuis
 * une liste codée en dur.** La longueur passée ici est l'intérieur du tracé (taille mesurée par
 * `ResponsiveWrapper` de Nivo, moins la marge résolue) : la même mesure que celle qui dessine.
 * Aucun `window.innerWidth`, aucun gabarit.
 *
 * ## Pourquoi pas d3
 * Laissées à Nivo, les graduations sont celles de `scale.ticks()` (10 par défaut) : 0 à 2 400 donne
 * 13 graduations sur 190 px, qui se chevauchent. Et sur un petit domaine (0 à 3), d3 propose des pas
 * de 0,5 : un `format` qui arrondit écrit alors « 0, 0, 1, 1, 2… » (item « Ticks d'axe Y
 * dupliqués » de l'Epic 28). Ici le pas est entier sur un comptage, par construction.
 *
 * ## Pourquoi pas de `nice`
 * L'échelle qui consomme ces graduations garde son domaine exact `[0, max]` : le max partagé de la
 * comparaison (`comparisonScaleFallback.ts`) est la décision, on ne l'arrondit pas au pas.
 *
 * ⚠️ Tout axe non nul de `src/components/dashboards/**` passe par `ticksPour`, sauf les sites
 * listés à migrer : garde `__tests__/graduationsCablage.test.ts`.
 */

/** Écart minimal entre deux graduations de valeurs voisines, en pixels. */
export const ECART_MIN_VALEURS_PX = 40

/**
 * Écart minimal entre deux étiquettes d'années voisines, en pixels : « 2025 » à la taille implicite
 * de 11 px des axes Nivo, plus un blanc. Si un thème Nivo centralisé change cette taille
 * (item `28-1.6-B`), cette constante est à relire.
 */
export const ECART_MIN_ANNEES_PX = 36

/** Plafond de graduations sur un axe de valeurs. */
export const MAX_GRADUATIONS_VALEURS = 6

/** Plancher : en dessous de 80 px, on garde 2 repères plutôt que de serrer à moins de 40 px. */
export const MIN_GRADUATIONS_VALEURS = 2

export type DomaineAxe =
  /** Axe de valeurs partant de 0. `entiers` : un comptage, jamais de pas décimal. */
  | { type: 'lineaire'; max: number; entiers: boolean }
  /**
   * Années posées à intervalles réguliers (une bande par valeur, ou une échelle linéaire dont on
   * passe toutes les années de l'étendue). L'ordre des valeurs est l'ordre des positions.
   */
  | { type: 'annees'; valeurs: readonly number[] }

export interface OptionsGraduations {
  /** Remplace l'écart minimal par défaut du domaine. */
  ecartMinPx?: number
}

/**
 * Suite 1, 2, 5 × 10ᵏ, en ordre croissant, à partir de la puissance de 10 qui précède `plancher`.
 */
function* pas125(plancher: number): Generator<number> {
  let puissance = Math.pow(10, Math.floor(Math.log10(plancher)))
  for (;;) {
    for (const m of [1, 2, 5]) yield m * puissance
    puissance *= 10
  }
}

function ticksLineaires(longueurPx: number, max: number, entiers: boolean, ecartMinPx: number): number[] {
  if (!Number.isFinite(max) || max <= 0) return [0]
  const cible = Math.min(
    MAX_GRADUATIONS_VALEURS,
    Math.max(MIN_GRADUATIONS_VALEURS, Math.floor(longueurPx / ecartMinPx)),
  )
  // Le plus petit pas tel que `floor(max / pas) + 1 ≤ cible`. Le premier candidat utile est
  // au-dessus de `max / cible`, on démarre la suite une décade en dessous.
  const plancher = entiers ? Math.max(1, max / cible / 10) : max / cible / 10
  let retenu = max
  for (const pas of pas125(plancher)) {
    if (entiers && pas < 1) continue
    if (Math.floor(max / pas + 1e-9) + 1 <= cible) { retenu = pas; break }
  }
  const ticks: number[] = []
  for (let i = 0; i * retenu <= max + 1e-9; i++) {
    // Arrondi à la précision du pas : 3 × 0,1 ne doit pas s'écrire 0,30000000000000004.
    ticks.push(Number((i * retenu).toPrecision(12)))
  }
  return ticks
}

function ticksAnnees(longueurPx: number, valeurs: readonly number[], ecartMinPx: number): number[] {
  if (valeurs.length === 0) return []
  const n = valeurs.length
  const brut = Math.max(1, Math.ceil((n * ecartMinPx) / longueurPx))
  let k = 1
  for (const pas of pas125(1)) { if (pas >= brut) { k = pas; break } }
  // Les multiples de `k` sont espacés de `k` positions quand les années se suivent. Une année
  // absente rapproche deux multiples : on saute celui qui tomberait à moins de `k` positions.
  const retenues: number[] = []
  let dernierIndex = -Infinity
  valeurs.forEach((annee, i) => {
    if (annee % k !== 0 || i - dernierIndex < k) return
    retenues.push(annee)
    dernierIndex = i
  })
  return retenues.length > 0 ? retenues : [valeurs[0]]
}

/**
 * Graduations d'un axe, pour une longueur intérieure de tracé en pixels.
 *
 * - `lineaire` : `0, pas, 2·pas…` jusqu'à `max` inclus au plus, au plus 6 valeurs, écart ≥ 40 px
 *   (sauf quand il n'en reste que 2). `max` nul, négatif ou non fini : `[0]`.
 * - `annees` : les années multiples de `k`, `k` pris dans 1, 2, 5, 10, 20, 50… pour que deux
 *   étiquettes voisines soient à `ECART_MIN_ANNEES_PX` au moins ; `k = 1` quand la place le permet.
 *
 * Longueur nulle, négative ou non finie : `[]`, il n'y a pas de tracé à graduer.
 */
export function ticksPour(longueurPx: number, domaine: DomaineAxe, options: OptionsGraduations = {}): number[] {
  if (!Number.isFinite(longueurPx) || longueurPx <= 0) return []
  if (domaine.type === 'lineaire') {
    return ticksLineaires(longueurPx, domaine.max, domaine.entiers, options.ecartMinPx ?? ECART_MIN_VALEURS_PX)
  }
  return ticksAnnees(longueurPx, domaine.valeurs, options.ecartMinPx ?? ECART_MIN_ANNEES_PX)
}

/**
 * Toutes les années entières de `min` à `max` : le domaine `annees` d'une échelle linéaire, dont
 * les positions suivent la valeur et non la présence d'une donnée.
 */
export function anneesDeLEtendue(min: number, max: number): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) return []
  const out: number[] = []
  for (let a = Math.ceil(min); a <= max; a++) out.push(a)
  return out
}

/**
 * Années à étiqueter sur une échelle à bandes, dans leur type d'origine (la bande est indexée par
 * la chaîne `'2019'`, pas par le nombre) et dans l'ordre des bandes.
 */
export function anneesEtiquetees<T extends string | number>(largeurPx: number, annees: readonly T[]): T[] {
  const valeurs = annees.map(Number)
  // Une clé qui n'est pas une année (« 2019-2020 ») ne se gradue pas : on garde toutes les étiquettes.
  if (valeurs.some((v) => !Number.isFinite(v))) return [...annees]
  const retenues = new Set(ticksPour(largeurPx, { type: 'annees', valeurs }))
  return annees.filter((a) => retenues.has(Number(a)))
}

/** Intérieur du tracé : la taille mesurée par Nivo moins la marge résolue. */
export function interieurDuTrace(
  taille: { width: number; height: number },
  marge: { top: number; right: number; bottom: number; left: number },
): { largeur: number; hauteur: number } {
  return {
    largeur: Math.max(0, taille.width - marge.left - marge.right),
    hauteur: Math.max(0, taille.height - marge.top - marge.bottom),
  }
}
