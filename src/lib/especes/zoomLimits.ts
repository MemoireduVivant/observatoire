// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-14 — **plafond de zoom RELATIF AU FIT, par représentation**. Module **PUR** : aucun
 * React, aucun DOM, aucun `pool` (même discipline que `betaFlags.ts` vs `betaFeatures.ts`,
 * `appModeCore.ts` vs `appMode.ts`, `shareConfig.ts`). La story **26-15** lui ajoutera une
 * **source** (`admin_config`, lu par un Client Component) — elle ne le réécrira pas.
 *
 * ## L'unité, et pourquoi elle change
 *
 * Le plafond historique était **absolu** (`DEFAULT_MAX_SCALE = 4`, `panZoomMath.ts`) alors que le
 * nombre que l'utilisateur LIT sur son badge est **relatif** (`z = scale / fitScale`,
 * `RepresentationZoomCluster`). Avec `fitScale ≈ 0,94`, le plafond `4` s'affichait « ×4,25 » :
 * personne ne pouvait plus vérifier quoi que ce soit. Pire, `fitScale` dépend de la **taille du
 * viewport** — un plafond absolu donnait donc une marge de zoom **variable d'un écran à l'autre**,
 * et sur un très grand écran il pouvait tomber SOUS le fit. Le premier bug rapporté là-dessus
 * aurait été irreproductible.
 *
 * ⇒ Ici, un plafond s'exprime en **multiples du fit** : `maxScale = fitScale × maxZoom`. Le nombre
 * posé est le nombre affiché, et « ×6 » veut dire « six fois la vue d'ensemble » aussi bien sur
 * une grande base (9 549 espèces) que sur une petite base — là où `scale = 8` veut dire deux choses très
 * différentes.
 *
 * ## ⛔ Un plafond relatif est DYNAMIQUE
 *
 * `fitScale` change au **resize du cadre**, donc `maxScale` aussi. Il ne doit JAMAIS être calculé
 * une fois puis mémorisé : il serait correct au chargement et faux dès le premier redimensionnement,
 * **en silence** (l'utilisateur bute « au mauvais endroit », rien ne casse). C'est pourquoi la
 * conversion vit dans `maxScaleFor` — une fonction, appelée à chaque cycle par `usePanZoom`, qui est
 * le seul endroit à connaître la mesure du viewport.
 */
import { isZoomableRepr, type RepresentationId } from '@/lib/representationsCatalog'
import { DEFAULT_MAX_SCALE, DEFAULT_MIN_SCALE } from '@/lib/panZoomMath'

/**
 * Bornes DURES du réglage : plancher et plafond de ce qu'une valeur peut valoir, **quelle que soit
 * sa source** (défaut de code aujourd'hui, `admin_config` en 26-15).
 *
 * - `MAX_ZOOM_FLOOR = 2` — sous 2, « zoomer » ne veut plus rien dire : la molette bute avant d'avoir
 *   révélé quoi que ce soit, et le badge de zoom (qui n'apparaît qu'au-delà du fit) clignoterait
 *   entre « invisible » et « ×1,x ».
 * - `MAX_ZOOM_CEILING = 40` — au-delà, on paie du rendu SVG sur 913+ nœuds pour naviguer « à la
 *   paille » : on lit un nom à la fois, sans jamais en voir deux ensemble.
 */
export const MAX_ZOOM_FLOOR = 2
export const MAX_ZOOM_CEILING = 40

/**
 * Plafond de repli, en multiples du fit. Sert **deux** cas distincts, tous deux hors du chemin
 * nominal : les représentations **sans viewport** pan/zoom (`table`, `galaxie` — leur entrée est
 * inerte, cf. `DEFAULT_MAX_ZOOM_BY_REPR`) et une `repr` **inconnue au runtime** (appel non typé).
 *
 * ⚠️ **Pas `MAX_ZOOM_FLOOR`.** Un repli sur le plancher paraît prudent et ne l'est pas : le jour où
 * `galaxie` devient zoomable, ou qu'un id neuf arrive avant son entrée de table, la surface
 * s'ouvrirait avec le plafond le PLUS BAS possible — un zoom quasi mort, sans erreur, sans test
 * rouge. Le repli est donc aligné sur les surfaces à cadre fixe, qui sont le cas général.
 */
export const MAX_ZOOM_FALLBACK = 8

/**
 * Plafond par représentation, en **multiples du fit** (`z = scale / fitScale`).
 *
 * ⚠️ **`Record<RepresentationId, …>` COMPLET, exprès** : le compilateur force la couverture, donc une
 * 8ᵉ représentation ne peut pas arriver sans qu'on tranche son plafond. `table` et `galaxie` n'ont
 * pas de `PanZoomViewport` (aucun pan/zoom) : leur entrée est **inerte**, elle n'est lue par personne
 * aujourd'hui — elle existe pour la couverture, et pour qu'un futur câblage ne parte pas d'un
 * chiffre arbitraire.
 *
 * ⚠️ **Le défaut reste PAR REPRÉSENTATION même si des valeurs coïncident** : c'est la forme que
 * 26-15 rendra réglable, et c'est ce que le porteur a demandé (« par représentation »). Ne pas le
 * replier en une constante unique au prétexte que quatre valeurs sont égales.
 *
 * ### D'où viennent les chiffres
 *
 * - **`radial: 8` — STATU QUO EXACT, pas un choix neuf.** La Couronne portait déjà un plafond
 *   absolu propre (`RADIAL_MAX_SCALE = 8`, revue navigateur 26-11bis) et son `fitPadding` vaut `0`,
 *   donc son fit vaut **exactement 1** : `×8` relatif ≡ `8` absolu. Sa valeur est en outre la seule
 *   adossée à une mesure physique — `fitRadialLabel` exige `angleGap × radius × scale ≥ 8,54`, soit
 *   `scale ≥ 3,09` pour nommer une famille : la baisser rétrécirait la fenêtre où un nom de famille
 *   est affichable (mesurée à 30 % sous un plafond de 4, ~65 % à 8). Depuis
 *   `backlog-couronne-labels-2` la Couronne impose 11 px à ses familles : le plancher d'épaisseur
 *   devient `11 / 0,82 ≈ 13,41`, ce qui rend le plafond plus nécessaire encore.
 * - **`icicle` / `sunburst` / `treemap` : cadre fixe, fit ≈ 0,94** ⇒ l'ancien plafond absolu `4`
 *   valait « ×4,25 ». Ce sont les trois surfaces que la story ouvre réellement. Mesuré sur une base réelle
 *   (9 381 espèces, cadre 1149×582) : la Mosaïque passe de 219 labels au fit à **691 au plafond ×8**
 *   (1 236 → 1 708 marks), l'Empilement de 37 à 144, le Rayonnement de 66 à 308 — et **0 débordement
 *   `getBBox()` réel**, sur 691 labels mesurés. `×16` n'apportait que +16 % de labels sur la Mosaïque
 *   pour 4 carreaux à l'écran (plus aucune vue d'ensemble) : arbitrage porteur du 2026-07-30 devant
 *   les captures, `×8`.
 * - **`tree: 8` — arbitrage porteur, contre l'intuition de départ, et il faut savoir pourquoi.**
 *   L'Arbre est le seul dont le `contentWidth` dérive des DONNÉES (fit mesuré `0,72` au repos,
 *   jusqu'au plancher `0,15` en régime dense/déplié) et dont la police n'est PAS contre-scalée : sa
 *   lisibilité dépend du scale **ABSOLU**. Le premier jet posait `32` pour que l'ancien plafond
 *   absolu `4` reste atteignable même au fit plancher (`32 × 0,15 = 4,8`). **La mesure l'a tué** : au
 *   fit nominal `0,72`, `×32` donne un scale de **23**, et l'Arbre porte **50 traits sans
 *   `vector-effect: non-scaling-stroke`** (les liens Nivo) — la capture ne montre plus qu'**un seul
 *   lien épaissi ×23 en plein écran**, zéro label lisible. C'est le risque n°1 de D5, matérialisé.
 *   ⚠️ **Conséquence ASSUMÉE et tranchée** : en régime dense (fit `0,15`), le scale absolu atteignable
 *   tombe de `4` à `1,2`. C'est le prix de l'unité relative (D1) — la contrepartie étant qu'au fit
 *   nominal on atteint `5,8`, soit PLUS qu'avant. Ce qui ne se négocie pas, en revanche, c'est que le
 *   **cadrage focus à échelle fixe `1,1`** (`usePanZoom.focusScale`, décision porteur du 2026-06-05)
 *   reste atteignable : `0,15 × 8 = 1,2 ≥ 1,1`, marge de 9 % seulement, **verrouillée par une relation
 *   dans `zoomLimits.test.ts`** (pas par la valeur). Sous `×7,34`, le clic sur un taxon cesserait de
 *   zoomer — et rien ne le dirait.
 */
export const DEFAULT_MAX_ZOOM_BY_REPR: Readonly<Record<RepresentationId, number>> = Object.freeze({
  // Surfaces à cadre fixe (fit ≈ 0,94) — mesuré puis tranché devant l'écran (2026-07-30).
  icicle: 8,
  sunburst: 8,
  treemap: 8,
  // Statu quo exact (ex-`RADIAL_MAX_SCALE`, fit = 1 car `fitPadding = 0`).
  radial: 8,
  // ⚠️ Fit dérivé des données + police non contre-scalée + 50 traits scalants : cf. bloc ci-dessus.
  tree: 8,
  // Aucun `PanZoomViewport` : entrées INERTES (couverture de type).
  table: MAX_ZOOM_FALLBACK,
  galaxie: MAX_ZOOM_FALLBACK,
})

/**
 * Story 26-15 — les **cinq** représentations dont le plafond est RÉGLABLE, parce qu'elles sont les
 * seules à monter un `PanZoomViewport`.
 *
 * ⚠️ **Le Tableau et la Galaxie en sont absents EXPRÈS** (D6.1) : sans viewport zoomable, leur
 * réglage serait inerte — et *« afficher un réglage inapplicable est la première source de
 * confusion »*. Leur entrée dans `DEFAULT_MAX_ZOOM_BY_REPR` existe pour la couverture de type, pas
 * pour être offerte à un admin.
 *
 * ⚠️ **Dérivée, jamais recopiée** : l'ordre vient de `DEFAULT_MAX_ZOOM_BY_REPR` (c'est l'ordre des
 * lignes de l'écran admin), le PRÉDICAT vient du catalogue. Une 8ᵉ représentation zoomable héritera
 * donc du réglage sans qu'on ait à penser à l'ajouter ici — le compilateur force son entrée de
 * plafond ET son profil de zoom, et cette liste suit.
 *
 * ⭐ **Le prédicat a changé de source (story `backlog-pilule-zoom-encre-et-parite-zoomables`, D8).**
 * Il était écrit ici en dur — `filter(id => id !== 'table' && id !== 'galaxie')` — c'est-à-dire une
 * SECONDE définition de « cette repr zoome », sans lien avec le catalogue. Les deux coïncidaient, et
 * auraient divergé **en silence** à la 8ᵉ représentation : l'écran admin aurait proposé un plafond
 * de zoom pour une surface sans viewport (ou l'inverse — l'aurait refusé à une surface qui zoome),
 * sans qu'aucun test ne rougisse. `REPRESENTATION_ZOOM` (`representationsCatalog.ts`, noyau PUR
 * comme celui-ci) est désormais le seul endroit qui répond à la question.
 */
export const ZOOMABLE_REPRESENTATION_IDS: readonly RepresentationId[] = Object.freeze(
  (Object.keys(DEFAULT_MAX_ZOOM_BY_REPR) as RepresentationId[]).filter(isZoomableRepr)
)

/** `true` si `repr` porte un viewport pan/zoom, donc un plafond réglable (D6.1). Ne throw jamais. */
export function isZoomableRepresentation(repr: RepresentationId): boolean {
  return ZOOMABLE_REPRESENTATION_IDS.includes(repr)
}

/** Les trois paliers d'intention proposés à l'admin, du plus large au plus profond (D6.3). */
export const MAX_ZOOM_PRESET_IDS = ['apercu', 'standard', 'exploration'] as const
export type MaxZoomPresetId = (typeof MAX_ZOOM_PRESET_IDS)[number]

/**
 * Libellés d'interface **par intention, jamais par chiffre** (D6.3) — l'admin choisit un usage
 * (« une borne d'accueil », « un observatoire de travail »), il ne calibre pas une transformation
 * affine. Le chiffre est affiché **à côté**, entre parenthèses : il informe, il ne nomme pas.
 */
export const MAX_ZOOM_PRESET_LABEL: Readonly<Record<MaxZoomPresetId, string>> = Object.freeze({
  apercu: 'Vue d’ensemble',
  standard: 'Standard',
  exploration: 'Exploration',
})

/**
 * Valeur de chaque palier, **par représentation** — et les trois nombres sortent tous de
 * l'arbitrage de 26-14 devant les captures (2026-07-30), aucun n'est neuf :
 *
 * - **`standard` = le défaut de la repr**, c'est-à-dire la valeur tranchée par le porteur. Un test
 *   verrouille cette égalité : si elle cassait, l'écran écrirait « Standard » en face d'autre chose
 *   que le comportement d'une instance vierge — un mensonge que personne ne verrait (D6.2).
 * - **`apercu` = 4** — l'ancien plafond ABSOLU d'avant 26-14. C'est la seule autre valeur du projet
 *   à avoir été vue à l'écran pendant des mois : « on ne se perd pas » y est une observation, pas
 *   une promesse.
 * - **`exploration` = 16** — mesuré en 26-14 et écarté comme **défaut** (« +16 % de labels sur la
 *   Mosaïque pour 4 carreaux à l'écran »), ce qui n'en fait pas un mauvais **choix** : un catalogue
 *   dense exploré par des naturalistes n'a pas le même besoin qu'une borne d'accueil. C'est
 *   exactement la décision que cette story rend au tenant.
 *
 * ⚠️ **Table PAR REPRÉSENTATION même si les cinq lignes coïncident aujourd'hui** — même raison que
 * `DEFAULT_MAX_ZOOM_BY_REPR` : le porteur a demandé « par représentation », et 26-14 a montré que
 * ces surfaces ne dégradent pas au même rythme. Ne pas replier en trois constantes.
 *
 * ⚠️ **Deux conséquences ASSUMÉES, écrites parce qu'elles sont invisibles à l'usage :**
 *  1. **`tree.exploration = 16`** — 26-14 a *tué* `×32` sur l'Arbre (police non contre-scalée,
 *     50 liens sans `vector-effect`, un seul trait épaissi ×23 en plein écran). La dégradation est
 *     CONTINUE, pas un mur : `×16` au fit nominal `0,72` donne un scale de 11,5, lisible mais gras.
 *     C'est un opt-in explicite et réversible en un clic (« Réinitialiser »), pas un défaut.
 *  2. **`tree.apercu = 4`** — en régime dense (fit plancher `0,15`), `4 × 0,15 = 0,6` passe SOUS le
 *     cadrage focus à échelle fixe `1,1` : le clic sur un taxon cesserait alors de zoomer. Le seuil
 *     est `1,1 / 0,15 ≈ 7,34`, donc **tout** palier « Vue d'ensemble » utile le franchit. 26-14 a
 *     déjà tranché ce point : la relation `fit_plancher × maxZoom ≥ focusScale` est verrouillée
 *     pour les **défauts** uniquement, et son test dit explicitement que la bande dure
 *     `[MAX_ZOOM_FLOOR, MAX_ZOOM_CEILING]` ne l'entraîne pas pour les valeurs réglées.
 */
export const MAX_ZOOM_PRESETS_BY_REPR: Readonly<
  Record<RepresentationId, Readonly<Record<MaxZoomPresetId, number>>>
> = Object.freeze({
  icicle: { apercu: 4, standard: DEFAULT_MAX_ZOOM_BY_REPR.icicle, exploration: 16 },
  sunburst: { apercu: 4, standard: DEFAULT_MAX_ZOOM_BY_REPR.sunburst, exploration: 16 },
  treemap: { apercu: 4, standard: DEFAULT_MAX_ZOOM_BY_REPR.treemap, exploration: 16 },
  radial: { apercu: 4, standard: DEFAULT_MAX_ZOOM_BY_REPR.radial, exploration: 16 },
  tree: { apercu: 4, standard: DEFAULT_MAX_ZOOM_BY_REPR.tree, exploration: 16 },
  // Entrées INERTES (aucun viewport) — présentes pour la couverture de type, jamais offertes.
  table: { apercu: 4, standard: DEFAULT_MAX_ZOOM_BY_REPR.table, exploration: 16 },
  galaxie: { apercu: 4, standard: DEFAULT_MAX_ZOOM_BY_REPR.galaxie, exploration: 16 },
})

/** Valeurs STOCKÉES (brutes, non validées) par représentation — l'absence d'une clé est signifiante. */
export type StoredMaxZooms = Partial<Record<RepresentationId, number>>

/**
 * ⭐ **LE call-site qui lit `representations_config.{repr}.max_zoom` (AC-2).** Fonction PURE, sans
 * `pool` : un Client Component la consomme (même discipline que `betaFlags.ts` vs `betaFeatures.ts`,
 * `appModeCore.ts` vs `appMode.ts`, `getRepresentationsConfig` vs `adminConfig`).
 *
 * ⚠️ **Rend la valeur STOCKÉE, pas la valeur RÉSOLUE** — et l'absence d'une clé est SIGNIFIANTE.
 * Matérialiser les défauts ici ferait perdre la seule distinction dont l'écran admin a besoin
 * (D6.2) : « l'admin n'a jamais rien touché » vs « l'admin a choisi la valeur du défaut ». Même
 * figure que `getDefaultWorldStored` vs `getDefaultWorld`. La résolution, elle, appartient à
 * `resolveMaxZoom` — un seul endroit, appelé au plus près du rendu.
 *
 * ⚠️ **Les représentations sans viewport sont IGNORÉES** : une valeur écrite à la main sous
 * `table`/`galaxie` (psql, seed) ne remonte pas. Elle n'aurait aucun effet de toute façon ; la
 * laisser passer donnerait à l'écran admin un état qu'il ne sait pas peindre.
 *
 * ⚠️ **Le bloc `{repr}` est PARTAGÉ avec 26-11** (`radial.default_depth`) : on lit une propriété,
 * on ne remplace pas l'objet. Les deux résolveurs ne se croisent jamais — deux questions
 * orthogonales sous une seule clé de stockage, comme `beta_features` vs `share_config`.
 *
 * `fail-open` = **ne throw jamais** ; tout ce qui n'est pas un nombre est simplement absent du
 * résultat, donc replié sur le défaut de la repr en aval (D4, sens `default_world` : le STATU QUO).
 */
export function readStoredMaxZooms(raw: unknown): StoredMaxZooms {
  const out: StoredMaxZooms = {}
  if (!raw || typeof raw !== 'object') return out
  for (const repr of ZOOMABLE_REPRESENTATION_IDS) {
    const bloc = (raw as Record<string, unknown>)[repr]
    if (!bloc || typeof bloc !== 'object') continue
    const v = (bloc as { max_zoom?: unknown }).max_zoom
    // Seule la FORME est filtrée ici (« est-ce un nombre ? ») ; la légalité (finitude, bornes) reste
    // le travail de `resolveMaxZoom`, pour qu'il n'existe qu'un seul juge de ce qu'une valeur vaut.
    if (typeof v === 'number') out[repr] = v
  }
  return out
}

/**
 * Raccourci de bout en bout : valeur brute d'`admin_config` + représentation ⇒ **plafond effectif**.
 * Composition stricte de `readStoredMaxZooms` (la source) et `resolveMaxZoom` (le juge) — aucune
 * règle neuve, aucune troisième voie.
 */
export function getMaxZoom(raw: unknown, repr: RepresentationId): number {
  return resolveMaxZoom(repr, readStoredMaxZooms(raw)[repr])
}

/**
 * Résout un plafond relatif pour `repr`. `raw` est la valeur d'une **source externe** (depuis 26-15
 * `admin_config`, via `readStoredMaxZooms`) — d'où le `unknown`.
 *
 * Ordre STRICT :
 *  1. `undefined` / `null` ⇒ défaut de la repr (« rien de posé » ≠ « valeur illégale ») ;
 *  2. non-nombre ou **non fini** ⇒ défaut. ⚠️ Testé **explicitement**, avant toute comparaison :
 *     `NaN <= 0` vaut `false` et `NaN >= 2` vaut `false` — un `NaN` traverse n'importe quelle garde
 *     écrite en inégalités. C'est le défaut « le `NaN` qui passe » déjà trouvé quatre fois sur
 *     `labelFit.ts` ;
 *  3. hors `[MAX_ZOOM_FLOOR, MAX_ZOOM_CEILING]` ⇒ **défaut de la repr, PAS un clamp**. Un clamp
 *     silencieux ferait croire à l'écran admin de 26-15 qu'une valeur illégale a été acceptée : il
 *     afficherait `40` là où l'admin a tapé `400`, sans jamais dire non ;
 *  4. sinon `raw`.
 */
export function resolveMaxZoom(repr: RepresentationId, raw?: unknown): number {
  const defaut = DEFAULT_MAX_ZOOM_BY_REPR[repr] ?? MAX_ZOOM_FALLBACK
  if (raw === undefined || raw === null) return defaut
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return defaut
  if (raw < MAX_ZOOM_FLOOR || raw > MAX_ZOOM_CEILING) return defaut
  return raw
}

/**
 * Convertit un plafond RELATIF en plafond **ABSOLU** consommable par `usePanZoom` / `clampScale`.
 *
 * ⚠️ **Repli `DEFAULT_MAX_SCALE`, JAMAIS `NaN`.** `fitScale` vaut `null` tant que le viewport n'est
 * pas mesuré (jsdom, premier frame) et peut valoir `0` sur un cadre dégénéré. Un `NaN` renvoyé ici
 * traverserait `clampScale` (`Math.min(NaN, …)` → `NaN`), se retrouverait dans le `transform` CSS et
 * rendrait le pan **inerte** : panne totale, muette, sur la seule surface d'exploration du site. Le
 * repli est l'ancien plafond absolu — donc « comportement d'avant la story » le temps d'un frame.
 *
 * ⚠️ `maxZoom` est vérifié lui aussi : cette fonction est publique et 26-15 lui passera le produit
 * d'une résolution. Elle ne fait pas confiance à son appelant pour n'avoir jamais oublié
 * `resolveMaxZoom`. `maxZoom` **omis** (`undefined`) est le cas nominal du hook réutilisé hors
 * `/especes` : « aucun plafond relatif posé » n'est pas une faute, c'est le repli ci-dessous.
 *
 * ## ⛔ POST-CODE-REVIEW 2026-07-30 — LE PLAFOND NE PEUT JAMAIS TOMBER SOUS LE FIT
 *
 * C'est **l'unique raison d'être de la story** (fait n°1 : « sur un très grand écran le plafond
 * pouvait tomber SOUS le fit »), et la première version le réintroduisait par **deux** portes, toutes
 * deux mesurées en revue adverse (convergence de 2 couches sur 3) :
 *
 *  1. **`maxZoom < 1` n'était pas gardé** — seul `<= 0` l'était. Or `clampScale` donne la priorité au
 *     `max` (`Math.min(max, Math.max(min, s))`) : à `maxZoom = 0,1` et fit `0,5`, le plafond vaut
 *     `0,05` et le scale peint **descend sous le plancher `DEFAULT_MIN_SCALE`** — qu'AC-7 déclare
 *     inchangé. Le bon seuil est `1` : sous `×1`, « plafonner » veut dire « interdire la vue
 *     d'ensemble ».
 *  2. **Le repli était une valeur ABSOLUE dans un monde devenu relatif.** `DEFAULT_MAX_SCALE = 4` ne
 *     majore `fitScale` que par chance — et depuis cette même story `fitScale` n'est plus borné par le
 *     haut. Mesuré : contenu `100×100` dans un cadre `1000×600` ⇒ fit `5,64`, repli `4` ⇒ le cadrage
 *     d'ouverture est rogné à `4` et le badge publie **« ×0,7 » au repos**, « Recadrer » ne recadre
 *     plus, la molette est déjà au plafond. Exactement le bug d'origine, déplacé dans la branche de
 *     repli — et atteint par le chemin le plus banal qui soit, `maxZoom` absent. Le repli est donc
 *     `max(DEFAULT_MAX_SCALE, fitScale)` : statu quo strict quand le fit est petit (le cas courant),
 *     jamais un plafond sous le fit quand il est grand.
 *
 * ⇒ **Post-condition, vraie sur les trois branches** : la valeur rendue est finie, `> 0`, et
 * `>= fitScale` dès que `fitScale` est mesurable. C'est elle qui est verrouillée par le test, pas les
 * valeurs de repli — ces dernières peuvent bouger, la post-condition non.
 */
export function maxScaleFor(fitScale: number | null | undefined, maxZoom?: number): number {
  if (typeof fitScale !== 'number' || !Number.isFinite(fitScale) || fitScale <= 0) return DEFAULT_MAX_SCALE
  // ⚠️ `Math.max(…, fitScale)` et non `DEFAULT_MAX_SCALE` seul : cf. porte n°2 ci-dessus.
  if (typeof maxZoom !== 'number' || !Number.isFinite(maxZoom) || maxZoom < 1) {
    return Math.max(DEFAULT_MAX_SCALE, fitScale)
  }
  return fitScale * maxZoom
}

/**
 * Story `backlog-arbre-vivant-plancher-dezoom` — **plancher de recul, en multiples du fit** : la vue
 * s'ouvre à ×1 et le visiteur peut reculer jusqu'à `×DEFAULT_MIN_ZOOM`, pas plus. Avant, le plancher
 * était l'absolu `DEFAULT_MIN_SCALE = 0,15`, lu « ×0,15 » sur la Couronne (fit = 1) : une pastille
 * perdue au centre d'un cadre vide, qui n'occupait plus que 2 % de sa surface.
 *
 * ⚠️ **UNE constante pour les cinq représentations, et c'est voulu** (D6). Le plafond varie par
 * représentation parce que la DENSITÉ varie (jusqu'où zoomer pour lire une feuille). Le plancher
 * répond à une autre question, qui ne dépend que du cadre : « combien de vide autour du tout ? ». Ne
 * pas « corriger » l'asymétrie en recopiant `DEFAULT_MAX_ZOOM_BY_REPR`.
 */
export const DEFAULT_MIN_ZOOM = 0.75

/**
 * Story `backlog-arbre-vivant-plancher-dezoom-admin` (B2). **Les seules valeurs de recul qu'un
 * tenant peut choisir**, en multiples du fit, du plus serré au plus large. Une seule liste pour
 * l'écriture (`representationsConfigSchema`, qui la dérive), la lecture (`resolveMinZoom`) et les
 * options de l'écran admin.
 *
 * ⚠️ **Pourquoi une liste et pas une plage `[0,5 ; 1]`** : le composeur ne seede que ce que la
 * lecture honore. Une valeur que l'écriture accepterait sans que l'écran sache la peindre, ou que la
 * lecture honorerait alors que l'écriture la refuse, ferait diverger l'écran et le public sans bruit.
 * Une liste unique des deux côtés ferme le piège par construction. Les trois valeurs s'écrivent
 * exactement en binaire : aucune comparaison de flottants approximative.
 *
 * ⚠️ **Ajouter un choix est additif ; en retirer un casserait les tenants qui l'ont stocké** (leur
 * réglage retomberait sur le défaut sans rien dire). On n'en retire pas.
 *
 * Tout choix est `≤ 1` et tout plafond légal est `≥ MAX_ZOOM_FLOOR` : plancher et plafond ne peuvent
 * pas se croiser, aucune validation croisée n'est nécessaire.
 */
export const MIN_ZOOM_CHOICES = [1, 0.75, 0.5] as const
export type MinZoomChoice = (typeof MIN_ZOOM_CHOICES)[number]

/**
 * **Le juge** du recul : `raw` s'il appartient à `MIN_ZOOM_CHOICES`, sinon `DEFAULT_MIN_ZOOM`.
 * `fail-open` sur le statu quo, ne throw jamais. Hors liste ⇒ défaut, **jamais l'arrondi vers le
 * choix le plus proche** (règle de la clé : une valeur illégale n'est pas « presque » légale).
 */
export function resolveMinZoom(raw?: unknown): number {
  return isMinZoomChoice(raw) ? raw : DEFAULT_MIN_ZOOM
}

/**
 * Noms des choix de recul à l'écran admin (B3) : **par intention**, le chiffre suit entre
 * parenthèses (même règle que `MAX_ZOOM_PRESET_LABEL`). Vocabulaire « recul », jamais « dézoom
 * max » : un « maximum de dézoom » est un minimum de zoom, et l'admin serait tenté de monter la
 * valeur pour « avoir plus ». `Record` complet : un choix ajouté sans nom ne compile pas.
 */
export const MIN_ZOOM_CHOICE_NOM: Readonly<Record<MinZoomChoice, string>> = Object.freeze({
  1: 'Aucun recul',
  0.75: 'Léger recul',
  0.5: 'Recul large',
})

/** Libellé complet d'un choix : « Léger recul (×0,75), recommandé ». Décimales à la virgule. */
export function libelleMinZoom(v: MinZoomChoice): string {
  const chiffre = `×${v.toLocaleString('fr-FR')}`
  return `${MIN_ZOOM_CHOICE_NOM[v]} (${chiffre})${v === DEFAULT_MIN_ZOOM ? ', recommandé' : ''}`
}

/** `true` si `raw` est un des `MIN_ZOOM_CHOICES` (égalité exacte). Ne throw jamais. */
export function isMinZoomChoice(raw: unknown): raw is MinZoomChoice {
  return typeof raw === 'number' && (MIN_ZOOM_CHOICES as readonly number[]).includes(raw)
}

/**
 * **La source** : le recul STOCKÉ à la racine de `representations_config` (`min_zoom`), ou
 * `undefined`. Rend la valeur stockée et non résolue, comme `readStoredMaxZooms` : l'absence est
 * signifiante pour l'écran admin (« rien de posé » ≠ « le défaut choisi »), et la légalité reste le
 * travail de `resolveMinZoom`.
 *
 * ⚠️ **Lu à la racine seulement** : un `min_zoom` posé sous un bloc de représentation n'est pas lu.
 * Le recul est global (B1) ; s'il devenait un jour réglable par représentation, la lecture
 * deviendrait `{repr}.min_zoom ?? min_zoom ?? défaut`, sans migration.
 */
export function readStoredMinZoom(raw: unknown): number | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const v = (raw as { min_zoom?: unknown }).min_zoom
  return typeof v === 'number' ? v : undefined
}

/**
 * Convertit un plancher RELATIF en plancher **ABSOLU** pour les deux gestes du visiteur (molette,
 * pincement) de `usePanZoom`. Miroir de `maxScaleFor`, et dynamique pour les mêmes raisons : ne
 * jamais mémoriser son résultat hors du cycle de mesure.
 *
 * ⚠️ **Gardes de finitude AVANT tout calcul.** `Math.max(0,15, NaN)` vaut `NaN` et `NaN <= 0` vaut
 * `false` : c'est le défaut « le `NaN` qui passe », déjà trouvé quatre fois dans ce dépôt.
 *
 * ⚠️ **Le `Math.max` avec `DEFAULT_MIN_SCALE` est voulu** : le plancher ne descend jamais sous celui
 * d'avant. Conséquence assumée : sur l'Arbre en régime dense (fit bridé à 0,15), plancher = fit, donc
 * plus aucun recul.
 *
 * ⇒ **Post-condition** (verrouillée par le test, pas les valeurs de repli) : pour tout fit mesurable
 * `f >= DEFAULT_MIN_SCALE` et tout `minZoom` légal, `DEFAULT_MIN_SCALE <= minScaleFor(f, z) <= f
 * <= maxScaleFor(f, m)`. La vue d'ensemble reste toujours atteignable.
 */
export function minScaleFor(fitScale: number | null | undefined, minZoom?: number): number {
  if (typeof fitScale !== 'number' || !Number.isFinite(fitScale) || fitScale <= 0) return DEFAULT_MIN_SCALE
  if (typeof minZoom !== 'number' || !Number.isFinite(minZoom) || minZoom <= 0 || minZoom > 1) {
    return DEFAULT_MIN_SCALE
  }
  return Math.max(DEFAULT_MIN_SCALE, fitScale * minZoom)
}

/**
 * Le fit le plus DENSE qu'une représentation puisse afficher — `computeFitWhole` borne le fit par le
 * bas à `DEFAULT_MIN_SCALE`, donc aucun fit n'est jamais inférieur.
 *
 * ⚠️ **Existe pour les tests de relation, et c'est son seul emploi légitime** : c'est le pire cas
 * d'un plafond relatif (plus le fit est petit, plus `fitScale × maxZoom` est petit en absolu). Ne pas
 * l'utiliser pour CALCULER un plafond : le fit réel doit toujours venir de la mesure du viewport,
 * jamais d'une borne théorique (cf. « un plafond relatif est DYNAMIQUE », en tête de fichier).
 */
export const DENSEST_FIT_SCALE = DEFAULT_MIN_SCALE

/**
 * Les représentations dont le clic sur un nœud déclenche un **cadrage focus à échelle FIXE**
 * (`usePanZoom.focusFraming` + `focusScale`, décision porteur du 2026-06-05). Aujourd'hui l'Arbre
 * est le seul — c'est aussi le seul dont le fit descend jusqu'au plancher, donc le seul où un
 * plafond réglé bas peut rabattre ce cadrage.
 *
 * ⚠️ Liste tenue à la main faute de signal dérivable : `focusFraming` est une prop de call-site, pas
 * une propriété de la table des plafonds. Elle sert **uniquement** à décider d'un avertissement
 * d'écran — jamais à autoriser ou refuser une valeur.
 */
export const FOCUS_FRAMED_REPRESENTATION_IDS: readonly RepresentationId[] = Object.freeze(['tree'])

/**
 * Story 26-15 (code review 2026-08-01) — `true` si ce plafond, en **régime le plus dense**, passe
 * SOUS le cadrage focus : le clic sur un taxon cesserait alors de zoomer, sans erreur et sans que
 * rien ne le dise.
 *
 * ⚠️ **C'est un AVERTISSEMENT, pas une garde.** 26-14 a tranché que la bande dure
 * `[MAX_ZOOM_FLOOR, MAX_ZOOM_CEILING]` n'entraîne PAS cette relation pour les valeurs réglées (elle
 * n'est verrouillée que pour les défauts), et un plancher par représentation dérivé de `focusScale`
 * est explicitement hors périmètre de 26-15. Ce que la story pouvait faire sans toucher au noyau,
 * c'est **le dire à l'admin** : le palier « Vue d'ensemble » de l'Arbre est dans cette zone, et il
 * est offert dans un menu déroulant sous un libellé rassurant.
 *
 * `focusScale` est passé par l'appelant (`usePanZoom.DEFAULT_FOCUS_SCALE`) : ce module reste PUR,
 * sans React — il ne remonte pas jusqu'au hook pour lire un défaut.
 */
export function coupeLeCadrageFocus(
  repr: RepresentationId,
  maxZoom: number,
  focusScale: number
): boolean {
  if (!FOCUS_FRAMED_REPRESENTATION_IDS.includes(repr)) return false
  return maxScaleFor(DENSEST_FIT_SCALE, maxZoom) < focusScale
}
