// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Source de vérité UNIQUE des couleurs de catégories Liste Rouge / UICN.
 * Story prep-postepic9-2-a11y (AC3, dette D24) — Option B retenue :
 * **deux records intentionnels co-localisés** dans ce module pivot,
 * plutôt qu'une fusion qui perdrait l'un des deux domaines.
 *
 * ┌─ Frontière (ne PAS confondre les deux) ─────────────────────────────────────┐
 * │ • IUCN_OFFICIAL     → palette OFFICIELLE UICN (badges + fiches espèce/taxon). │
 * │                       VU jaune #F9E814, NT vert-jaune #CCE226… NORMÉE, ne     │
 * │                       JAMAIS « harmoniser » avec la rampe dashboard.          │
 * │ • LR_DASHBOARD_RAMP  → rampe maison rouge→vert pour la LISIBILITÉ des          │
 * │                       dashboards Nivo (Marimekko, Bump, Sankey, Chord,        │
 * │                       ListePatrimoniale…). VU orangé #f46d43, NT #fdae61.     │
 * └─────────────────────────────────────────────────────────────────────────────┘
 *
 * Règle (AC3) : aucune valeur hex de catégorie LR/UICN ne doit être redéfinie
 * ailleurs dans `src/**`. `src/utils/colors.ts` (`LR_COLORS`) et
 * `src/lib/especeStatuts.ts` (`IUCN_COLORS`) RÉ-EXPORTENT d'ici — leurs noms
 * historiques restent valides pour ne pas casser les imports existants.
 *
 * NB : `src/lib/choroplethColors.ts` (rampes choroplèthe vertes/bleues) est un
 * concept DISTINCT (densité d'observations par maille/zone), volontairement hors
 * de ce module — ne pas le fusionner ici.
 */

/**
 * Palette officielle UICN — badges Liste Rouge des fiches espèce/taxon
 * (`getIucnColor`, `EspeceIdentite`, `TaxonEspecesTable`). NORMÉE.
 *
 * ⚠️ **Les 4 codes « disparu / éteint » en tête ne sont PAS décoratifs**
 * (story `backlog-statuts-c1`). Ils sont dans la base — `RE` 306 taxons, `EX` 129,
 * `CR*` 67, `EW` 18 sur une base réelle — et leur absence d'ici les faisait retomber sur
 * `IUCN_OFFICIAL_FALLBACK`, la teinte NA/NE : une espèce disparue de la région
 * s'affichait dans le gris des non-évaluées. Toute nouvelle entrée doit exister
 * **simultanément** dans `LR_SEVERITY_RANK` et `IUCN_CATEGORY_LABELS`
 * (`especeStatuts.ts`) — la garde auto-découvrante d'`especeStatuts.test.ts` (AC6)
 * rougit sinon. Contraste AA des 4 codes vérifié par ce même test, sur les DEUX
 * motifs de pastille (fond plein et fond teinté `${color}18`).
 */
export const IUCN_OFFICIAL: Record<string, string> = {
  // Famille « disparu » : très sombres, jamais confondables avec le gris des
  // non-évaluées. EX et EW reprennent la charte UICN mondiale (noir, prune).
  EX: '#000000',
  EW: '#542344',
  RE: '#7A0C25',
  // `CR*` partage la teinte de `CR` DÉLIBÉRÉMENT : c'est une CR annotée (norme UICN
  // « CR(PE) », possiblement éteinte), pas une catégorie de couleur distincte. Son
  // rang de sévérité, lui, la place au-dessus de CR — c'est le TEXTE du badge qui
  // porte l'astérisque. Entrée EXPLICITE malgré l'égalité : sans elle, `CR*`
  // retomberait sur le repli neutre (le lookup est exact, pas préfixé).
  'CR*': '#A60808',
  CR: '#A60808',
  EN: '#FC7F3F',
  VU: '#F9E814',
  NT: '#CCE226',
  LC: '#60C659',
  DD: '#D1D1C6',
  NA: '#C1B5A5',
  NE: '#C1B5A5',
}

/** Couleur de repli pour un code hors palette officielle (= teinte NA/NE). */
export const IUCN_OFFICIAL_FALLBACK = '#C1B5A5'

/**
 * Rampe maison rouge→vert pour les dashboards Nivo (lisibilité des séries
 * empilées / liens). Distincte de la palette officielle (intention design).
 *
 * ⚠️ **Toute clé de `LR_SEVERITY_RANK` doit y figurer** (story
 * `backlog-lr-badge-disparues-infobulle`) : `NE` seule se peint sous `'Non évalué'`. Sans les
 * quatre codes « disparu », la Pie-grièche grise (`RE`) sortait en tête de la liste
 * patrimoniale avec une cellule vide, et les graphiques la rangeaient en « Non évalué ». Garde
 * auto-découvrante : `especeStatuts.test.ts` (AC6).
 */
export const LR_DASHBOARD_RAMP: Record<string, string> = {
  // Famille « disparu » : sombre, et lisiblement distincte de `CR` (`RE` ne reprend pas le
  // `#7A0C25` officiel, trop proche du rouge sombre ci-dessous). Une échelle de clarté sur une
  // teinte prune, de l'éteinte (presque noire) à la disparue régionale : les adjacences
  // EX → EW → RE → CR passent les seuils du validateur `dataviz` (vision normale et CVD).
  EX: '#141414',
  EW: '#512a5e',
  RE: '#8e52a3',
  // `CR*` partage la teinte de `CR` DÉLIBÉRÉMENT, même règle que `IUCN_OFFICIAL` : le texte du
  // badge porte la différence (« CR* peut-être disparue »).
  'CR*': '#8b0000',
  CR: '#8b0000',
  EN: '#d73027',
  VU: '#f46d43',
  NT: '#fdae61',
  LC: '#74c476',
  DD: '#aaaaaa',
  NA: '#cccccc',
  'Non évalué': '#999999',
}
