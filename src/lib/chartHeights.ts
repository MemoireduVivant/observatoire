// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Socle de dimensionnement (HAUTEUR) UNIQUE — story prep-postepic16-2 (contrat de parité P9).
 *
 * Source de vérité px partagée territoire ⇄ fiche. Avant cette story, la hauteur des charts
 * était DUPLIQUÉE inline en classes Tailwind dans DEUX maps (`CHART_HEIGHT_MAP`) :
 *   - `src/components/ZoneDashboards.tsx`           (préfixe `min-h-[…]` + `flex-1`)
 *   - `…/comparaison/ComparisonStatsGrid.tsx`       (préfixe `h-[…]`)
 * et une TROISIÈME fois en px PLAT (sans responsive) dans `FichePromotedChartCard`
 * (`FICHE_PROMOTED_HEIGHT`). `CHART_HEIGHT_REF` réconcilie ces sources en un seul `{base, sm}`.
 *
 * ── 3 divergences réconciliées entre les 2 copies inline territoire (le spec demande de
 *    « signaler toute différence ») — les VALEURS {base,sm} sont identiques, seules ces 3
 *    facettes diffèrent et restent gérées AU CALL-SITE (pas dans ce REF non ambigu) :
 *   1. PRÉFIXE : ZoneDashboards utilise `min-height` (laisse le CSS Grid `stretch` égaliser
 *      2 cartes côte-à-côte) ; ComparisonStatsGrid utilise `height` (hauteur figée). Préservé
 *      par le MODE de projection passé au call-site (`'min-height'` vs `'height'`), pas ici.
 *   2. ANOMALIE `treeTaxo` : seul `min-h-` au milieu des `h-` de ComparisonStatsGrid
 *      (incohérence locale). Non promu en fiche → enjeu faible. Préservée au call-site
 *      Comparison via un mode `'min-height'` ciblé sur cette clé (rendu byte-identique).
 *   3. DÉFAUT (clé absente du map) : ZoneDashboards `min-h-64 sm:min-h-80` (256/320) ;
 *      ComparisonStatsGrid `h-80` (320). Ces défauts restent LITTÉRAUX au call-site (hors REF).
 *
 * ⚠️ GARDE-FOU Tailwind Oxide (story §Garde-fou n°1) : Oxide ne scanne QUE des sous-chaînes
 * LITTÉRALES. Une classe construite par template (`` `h-[${base}px]` ``) n'apparaît nulle part
 * comme littéral → l'utilitaire n'est JAMAIS généré → hauteur absente → carte effondrée (et
 * c'est INVISIBLE en test JSDOM). On passe donc les px par VARIABLES CSS inline (`style`, non
 * scanné par Tailwind) et la classe de hauteur reste une CONSTANTE littérale arbitraire
 * (`[height:var(--ch-base)] sm:[height:var(--ch-sm)]`) déclarée au call-site (scannée une fois).
 *
 * Pur, sans I/O, sans `'use client'` (données + helpers). N'importe NI `registry.ts` NI
 * `FichePromotedChartCard` (flux d'import à sens unique : les consommateurs lisent d'ici).
 */
import type { CSSProperties } from 'react'

/** Hauteur responsive d'un chart : `base` (mobile, < sm) et `sm` (≥ 640px). */
export interface ChartHeight {
  base: number
  sm: number
}

/**
 * Référence UNIQUE de hauteur territoire (px), seedée des 2 maps inline réconciliées.
 * Les {base,sm} sont IDENTIQUES entre ZoneDashboards et ComparisonStatsGrid (vérifié) ; ce
 * REF est donc non ambigu. Lock anti-régression du seed dans `__tests__/chartHeights.test.ts`.
 */
export const CHART_HEIGHT_REF: Record<string, ChartHeight> = {
  scatterRichesse: { base: 480, sm: 600 },
  swarmplotEspeces: { base: 480, sm: 600 },
  parallelCoordFamilles: { base: 480, sm: 600 },
  treemapTaxo: { base: 480, sm: 560 },
  chordStatuts: { base: 480, sm: 560 },
  calendarObs: { base: 680, sm: 720 },
  funnelFraicheur: { base: 360, sm: 400 },
  sankeyGroupesStatuts: { base: 480, sm: 560 },
  marimekkoGroupesStatuts: { base: 480, sm: 560 },
  // Cadran phéno : carré (SVG `meet`, hauteur-contraint en demi-carte). Abaissé de {400,480} à
  // {360,400} pour s'harmoniser avec les autres charts « half » (funnelFraicheur 360/400 voisin
  // de ligne côté territoire, phenologie filet 360 côté fiche) — l'anneau de labels de mois
  // gonflait l'empreinte. Servi tel quel en fiche (PROMOTED_IN_REF, sans override).
  radialBarPheno: { base: 360, sm: 400 },
  pieGroupes: { base: 400, sm: 480 },
  treeTaxo: { base: 480, sm: 560 }, // ⚠ anomalie #2 : projeté en min-height côté Comparison
  accumulationCurve: { base: 320, sm: 400 },
  effortRichesse: { base: 320, sm: 400 },
  topEspeces: { base: 400, sm: 480 },
  decouvertesAnnuelles: { base: 320, sm: 400 },
  bumpFamilles: { base: 480, sm: 600 },
  areaBumpFamilles: { base: 480, sm: 600 },
  bumpStatutsLR: { base: 480, sm: 600 },
  waffleStatuts: { base: 400, sm: 400 },
}

/**
 * Variables CSS inline portant les px de hauteur (Tailwind-safe : aucune classe construite).
 * `prefix` choisit le namespace de variable pour éviter toute collision conceptuelle entre
 * call-sites — `'ch'` côté territoire, `'fh'` côté fiche (les classes constantes au call-site
 * lisent `var(--ch-base)` / `var(--fh-base)` en regard).
 */
export function chartHeightStyle(h: ChartHeight, prefix: 'ch' | 'fh' = 'ch'): CSSProperties {
  return {
    [`--${prefix}-base`]: `${h.base}px`,
    [`--${prefix}-sm`]: `${h.sm}px`,
  } as CSSProperties
}

// ─── Dimensionnement HAUTEUR de la fiche (patron override ?? territoire ?? filet) ───

/**
 * Exceptions de hauteur FICHE — vide au départ (story §OUT : infrastructure d'override sans
 * alimentation spéculative). Une entrée n'est légitime QUE si la rep paraît filiforme au filet
 * (constat runtime 16-1) ; verrouillé par le test « zéro override orphelin » (clé promue réelle
 * ET valeur ≠ territoire). Voir story §Repères UX hauteur.
 */
export const FICHE_HEIGHT_OVERRIDE: Record<string, ChartHeight> = {
  // calendarObs (story prep-postepic16-3, P11) : la fenêtre BORNÉE à 4 ans empile
  // 4 × 160px + 3 × 8px de gap = 664px + la barre de nav préc/suiv (~32px) ≈ 696px.
  // La carte fiche a une hauteur FIXE (pas `min-height` comme le territoire qui peut grandir)
  // → la REF territoire {680,720} déborde sur `base` (680 < 696). +40px sur les deux breakpoints
  // pour loger la barre de nav AU-DESSUS du calendrier sans débordement non-scrollable (AC5).
  calendarObs: { base: 720, sm: 760 },
}

/**
 * Filet de hauteur fiche pour les clés promues SANS référence territoire comparable (charts
 * `half` ou sans hauteur explicite côté territoire → ils y prennent le défaut grille dans une
 * demi-carte). La fiche est mono-colonne et a besoin de plus de hauteur → {360,360} (VOULU, pas
 * une divergence). Concerne 7 clés : phenologie, observationsAnnuelles, richesseAnnuelle,
 * heatmapGroupe, sunburstTaxo, listesRouges, statutsReglementaires.
 */
export const FICHE_HEIGHT_FALLBACK: ChartHeight = { base: 360, sm: 360 }

/**
 * Hauteur responsive d'un chart promu en fiche : `override fiche ?? référence territoire ?? filet`.
 * Toujours `{base>0, sm>0}` (jamais 0/absente → jamais de carte effondrée muette).
 */
export function fichePromotedHeight(key: string): ChartHeight {
  return FICHE_HEIGHT_OVERRIDE[key] ?? CHART_HEIGHT_REF[key] ?? FICHE_HEIGHT_FALLBACK
}
