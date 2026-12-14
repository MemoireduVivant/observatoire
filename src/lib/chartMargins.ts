// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Marges Nivo et mode de rendu des graphiques.
 *
 * Pattern obligatoire : chaque dashboard déclare une constante
 * `{NOM}_MARGINS: Record<ChartRenderMode, NivoMargin>` puis appelle
 * `resolveMargin(_MARGINS, mode)` avec le mode lu via `useChartRenderMode()`.
 * Voir [docs/nivo-patterns.md §5](../../docs/nivo-patterns.md).
 */

/**
 * Mode de rendu d'un graphique.
 * - `'dashboard'` : affichage normal sur la page territoire (défaut)
 * - `'export-fullscreen'` : modal `ChartFullscreenDialog` ouvert
 * - `'export-capture'` : capture en cours pour PDF / image (déclenché par `setChartRenderMode`)
 */
export type ChartRenderMode = 'dashboard' | 'export-capture' | 'export-fullscreen'

/** Marges Nivo (top/right/bottom/left) en pixels. */
export type NivoMargin = { top: number; right: number; bottom: number; left: number }

/**
 * Résout les marges Nivo pour un composant donné selon le mode courant.
 *
 * @param componentMargins - Dictionnaire `{ dashboard, export-fullscreen, export-capture }` du composant
 * @param mode - Mode courant lu via `useChartRenderMode()`
 * @param dynamicOverrides - Overrides ponctuels pour `right`/`bottom`/`left` (ex: marge gauche
 *   adaptée à la longueur des labels Y). `top` non-overrideable pour préserver l'alignement
 *   du titre du `ChartCard`.
 */
export function resolveMargin(
  componentMargins: Record<ChartRenderMode, NivoMargin>,
  mode: ChartRenderMode,
  dynamicOverrides?: Omit<Partial<NivoMargin>, 'top'>
): NivoMargin {
  return { ...componentMargins[mode], ...dynamicOverrides }
}

/**
 * Marges Nivo pour le chart phénologie mensuelle de la **fiche espèce**
 * (Story 8-6). Calées sur `PHENO_LINE_MARGINS` côté territoire — left réduit
 * car la fiche taxon n'a pas besoin de la même légende, et bottom resserré
 * (labels 1-caractère J F M A M J J A S O N D).
 */
export const FICHE_ESPECE_PHENO_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 20, bottom: 40, left: 50 },
  'export-capture':    { top: 30, right: 20, bottom: 40, left: 50 },
  'export-fullscreen': { top: 20, right: 20, bottom: 40, left: 50 },
}

/**
 * Marges Nivo pour le chart top territoires de la **fiche espèce** (Story 8-6).
 * Calées sur `TOP_ESPECES_MARGINS` côté territoire — left plus généreux pour
 * accueillir les noms longs de territoires (`nom_zone`).
 */
export const FICHE_ESPECE_TOP_TERRITOIRES_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 30, bottom: 50, left: 160 },
  'export-capture':    { top: 50, right: 30, bottom: 50, left: 160 },
  'export-fullscreen': { top: 30, right: 30, bottom: 50, left: 160 },
}

/*
 * ⚠️ **`ESPECES_TREEMAP_MARGINS` a été RETIRÉ par la story 26-9** — ce n'est pas un oubli.
 * La Mosaïque de `/especes` a quitté `@nivo/treemap` pour un SVG maison (`TreemapChart.tsx` +
 * `treemapLayout.ts`) : la règle des marges de `docs/nivo-patterns.md` ne la concerne plus, elle rejoint la
 * **dérogation** documentée de l'Empilement / du Rayonnement / de la Couronne (pad scalaire, ni axe
 * ni légende). Laisser la constante orpheline aurait été un dead-export (audit §F). La Mosaïque
 * TERRITOIRE (`TreemapTaxonomique.tsx`, `StatusTreemap.tsx`) reste, elle, un chart Nivo et garde ses
 * propres `TREEMAP_MARGINS` — ne pas confondre les deux.
 */

/**
 * Marges Nivo de la GALAXIE de l'arbre du vivant `/especes` (story 23-8, `GalaxieRepresentation`).
 * La galaxie est un **chart Nivo `dashboards/*`** (`@nivo/network`) ⇒ la règle « Marges Nivo »
 * s'applique (contraste avec la dérogation des SVG maison de `/especes`). Le réseau force-dirigé
 * est peu sensible aux marges (aucun axe ni légende — l'astre EST l'information) ⇒ marges minimales
 * et symétriques, calées sur `NETWORK_MARGINS` du réseau territoire. Défini ICI plutôt qu'importé de
 * `NetworkGalaxie.tsx` pour garder le wrapper `/especes` DÉCOUPLÉ du conteneur territoire
 * store-couplé (INV-A, git diff le plus propre).
 */
export const ESPECES_GALAXIE_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 10, bottom: 10, left: 10 },
  'export-capture':    { top: 30, right: 10, bottom: 10, left: 10 },
  'export-fullscreen': { top: 20, right: 10, bottom: 10, left: 10 },
}

/**
 * Marges de la COURONNE de l'arbre du vivant `/especes` (story 26-11, `RadialTreeRepresentation`).
 *
 * ⚠️ **Contrairement à l'Empilement et au Rayonnement, la Couronne N'A PAS de dérogation** (ceux-là
 * se contentent d'un padding scalaire : un secteur annulaire est borné par son propre rayon, il ne
 * déborde jamais). Ici les **labels sortent des nœuds** — `radialLabelPlacement` les pose à
 * `LABEL_GAP` px au-delà du rayon, et à l'horizontale ils courent vers l'extérieur. Sans marge
 * réelle, les noms de la frange sont rognés par le bord du viewport, à gauche comme à droite.
 *
 * ⚠️⚠️ **Marges QUASI ISOTROPES — l'asymétrie d'origine reposait sur un raisonnement faux**
 * (code-review 26-11). Elle disait : *« plus de marge latérale que verticale, parce qu'en haut et en
 * bas le texte est vertical, donc étroit »*. C'est la dimension **transverse** qui est étroite à 12 h
 * et 6 h ; ce qui déborde, c'est la **longueur** du mot, et elle court le long du RAYON — donc
 * verticalement à ces angles-là. Avec 24 px en haut, un label de la frange partant de `y = margin.top`
 * et courant vers l'extérieur sortait du `viewBox` : `Aves` (4 caractères à la police plafond ≈ 35 px
 * + le gap) était **coupé au tiers**, sans qu'aucun test ne puisse le voir.
 *
 * Le rayon est `min(innerW, innerH) / 2` : élargir les marges verticales ne « perd » donc de la place
 * que sur les conteneurs plus hauts que larges — exactement ceux où le label du haut débordait.
 */
/**
 * ⚠️ **Ces marges ne sont pas du chrome : elles PILOTENT LE RAYON de la Couronne.**
 * `RadialTreeRepresentation` calcule `radius = min(innerW, innerH) / 2` avec `inner = boîte −
 * marges`. Sur un cadre panoramique la HAUTEUR est toujours le facteur limitant ⇒ `top` + `bottom`
 * sont, à eux seuls, la taille du dessin. Les augmenter rétrécit la Couronne à l'écran.
 *
 * ⭐ **90 → 36 (revue navigateur 26-11bis).** Les 90 d'origine étaient `LABEL_RUN = 84` + 6 de
 * gouttière : une réserve dimensionnée sur le PIRE CAS théorique de course radiale d'un label. Ce
 * pire cas ne se produit pas au cadrage initial — les labels y sont posés **au rayon de leur nœud**,
 * vers l'intérieur du disque, et `fitRadialLabel` tronque tout ce qui ne tient pas. La réserve
 * payait donc, sur les 4 côtés et en permanence, un débordement qui n'arrive qu'à fort zoom sur les
 * nœuds de frange — où le pan est de toute façon disponible.
 *
 * ⚠️ **Le fit ne peut PAS compenser une marge trop grande.** `computeFitWhole` prend un `Math.min`
 * sur les deux axes et la Couronne déclare la boîte du viewport comme contenu ⇒ `fitScale = 0,94`
 * **quelle que soit** la valeur ici. Déclarer un contenu carré ne changerait rien non plus (le carré
 * vaut exactement la hauteur du viewport). Ces marges sont le SEUL levier sur la taille perçue —
 * mesuré, pas supposé.
 *
 * ⭐⭐ **36 → 10 (2ᵉ passe de revue) : la consigne est « collé aux bords haut et bas ».** Ces 10 px ne
 * sont plus une réserve de label, seulement la gouttière qui empêche l'anneau extérieur d'être
 * rasibus du cadre. Le second levier — indispensable — est `fitPadding={0}` côté
 * `RadialTreeRepresentation` : les marges seules ne peuvent PAS coller aux bords, `computeFitWhole`
 * plafonnant le fit à `1 − DEFAULT_FIT_PADDING` = 0,94. Il faut les deux, et ils sont indépendants.
 *
 * ⚠️ **Conséquence assumée : les labels de FRANGE peuvent être rognés au bord du CADRE.** Au cadrage
 * initial le risque est nul — seuls les rangs Règne→Classe sont étiquetés, et ils sont posés à des
 * rayons INTERMÉDIAIRES, vers l'intérieur du disque. Le rognage ne concerne que les noms de
 * familles, qui n'apparaissent qu'après zoom ou dépliage — là où le pan est disponible pour aller
 * les chercher. C'est l'échange qui achète le cadrage plein, et il est **reconduit** en 26-11ter.
 *
 * ⛔ **Ne PAS relire ceci comme « le SVG racine clippe » — il ne clippe plus** (26-11ter). Cette
 * phrase figurait ici et elle décrivait un SECOND rognage, distinct de celui du cadre : la boîte du
 * `<svg>` coupait aussi, et l'overscroll du pan (`DEFAULT_OVERSCROLL_RATIO = 0,25`) faisait **entrer
 * son bord dans le champ visible** — les noms de familles étaient alors tranchés net au MILIEU de
 * l'écran, sur une horizontale qui n'était le bord d'aucun cadre. `RadialTreeChart` est désormais en
 * `overflow: visible` ; le seul clip restant est celui du viewport de pan/zoom. Augmenter ces marges
 * ne réparait pas ce défaut-là et ne le réparerait toujours pas : voir l'en-tête du `<svg>` et
 * `RadialTreeChart.clip.test.tsx`.
 */
export const ESPECES_RADIAL_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 10, bottom: 10, left: 10 },
  'export-capture':    { top: 10, right: 10, bottom: 10, left: 10 },
  'export-fullscreen': { top: 10, right: 10, bottom: 10, left: 10 },
}
