// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Epic 23 (story 23-3) — NOYAU PUR du catalogue de représentations composables de
 * l'arbre du vivant (`/especes`). **Sans `'use client'`, sans React, sans `pool`** :
 * consommé aussi bien par un Client Component (menu `RepresentationSwitch`, container)
 * que par une fonction serveur (`page.tsx` résout `?repr=` côté serveur, anti-FOUC).
 *
 * Modèle EXACT — `src/lib/betaFlags.ts` (noyau pur : types + liste + défaut) croisé avec
 * `src/lib/shareConfig.ts` (résolveur pur filtre-au-read, `deepFreeze`, « jamais réparer le
 * store »). L'axe MÉTADONNÉES (ici) vs COMPOSANTS (`representationsRegistry.tsx`) est
 * l'invariant INV-B : ce module ne connaît AUCUN composant React — l'admin filtre/ordonne/
 * nomme, il n'AUTHORE pas de viz.
 *
 * ⚠️⚠️ **L'union a REPRIS sa croissance en 26-11 — l'annonce « ne grandit plus » ci-dessous est
 * périmée, et elle est conservée telle quelle pour que la reprise soit visible.** La story 26-11
 * (Epic 26, ADR-26-15/26-19) ajoute une **7ᵉ** représentation, `radial` (« Couronne », verbe
 * *Ramifier*) : un tidy tree `d3.tree()` projeté en polaire, rendu en JSX SVG maison. Elle
 * **s'ajoute** — rien n'est supprimé : `galaxie` garde son id, son verbe et son moteur
 * `@nivo/network` (ADR-26-19), `tree` reste le `default`. **Aucun lien partagé ne casse.**
 * ⚠️ L'id `'radial'` est **STABLE DÈS LE 1ᵉʳ DÉPLOIEMENT** : c'est un identifiant d'URL, il ne se
 * renomme pas sans casser les liens déjà partagés.
 *
 * ⚠️ **Union GRANDISSANTE — COMPLÈTE après 23-8** : `RepresentationId`
 * porte les 6 reprs **constructibles** de la palette v1 (`tree`, `table`, `icicle` — 23-5, 1ʳᵉ
 * `d3.partition` ; `sunburst` — 23-6, 2ᵉ `d3.partition`, projection POLAIRE ; `treemap` — 23-7,
 * pavage d'aires, d'abord sur `@nivo/treemap` puis **porté sur `d3.treemap` maison par la story
 * 26-9** (layout calculé une fois sur une boîte FIXE ⇒ zoomable sous `PanZoomViewport`) ;
 * `galaxie` — 23-8, DERNIÈRE
 * repr v1 : `@nivo/network`, réseau force-dirigé « contempler », déco honnêtement étiquetée).
 * L'union NE GRANDIT PLUS après `galaxie` (l'explorateur zoomable OneZoom `/arbre` = epic dédié HORS
 * v1, sur demande client écrite). Le `Record<RepresentationId, …>` du registre force la couverture
 * à la COMPILE. `REPRESENTATION_PRESETS` (bas de fichier) a été ajouté par la story 23-4 (ex-23-5,
 * composeur admin) — il était volontairement différé tant que son consommateur n'existait pas
 * (rejet dead-export, audit 23-0 §F).
 */

/**
 * Un id de représentation = une manière de dessiner l'arbre du vivant. **Source de vérité
 * unique** : ajouter un id ici (+ son entrée de registre) suffit. Union COMPLÈTE (palette v1).
 */
export type RepresentationId = 'tree' | 'table' | 'icicle' | 'sunburst' | 'treemap' | 'galaxie' | 'radial'

/**
 * L'univers des ids connus — nécessaire pour « id inconnu ⇒ drop » (`getRepresentationsConfig`
 * ne peut pas décider « connu » sans énumérer l'univers, exactement comme `SHARE_OPTION_IDS`).
 */
export const REPRESENTATION_IDS: readonly RepresentationId[] = ['tree', 'table', 'icicle', 'sunburst', 'treemap', 'galaxie', 'radial']

/**
 * **SOURCE UNIQUE du prédicat « mode Tableau »** (story 26-12, D3). Pure, une ligne.
 *
 * ⚠️ Elle existe parce que DEUX endroits doivent s'accorder sur ce que « mode Tableau » veut
 * dire : `RepresentationHost` (qui rend le split cadre 1 / cadre 2) et `EspecesPageClient` (qui
 * retire alors l'instance sidebar du panneau « À propos », D7). Un second `repr === 'table'`
 * écrit à la main divergerait **en silence** — cadre 2 monté avec le doublon « À propos »
 * toujours là, ou l'inverse. Même doctrine que l'avertissement « pas de defense-in-depth
 * (3 planchers synchrones = divergence muette) » du host.
 */
export function isTableRepr(r: RepresentationId): boolean {
  return r === 'table'
}

/**
 * Story `backlog-pilule-zoom-encre-et-parite-zoomables` (D1/D3) — **la zoomabilité d'une
 * représentation est une DONNÉE DÉCLARÉE**, plus une propriété qu'on déduit en cherchant un
 * `PanZoomViewport` dans un fichier.
 *
 * Deux booléens, jamais un enum (`zoomable: 'partial'`) : un booléen se teste, un enum se discute —
 * et chaque valeur ajoutée devient une branche de rendu à couvrir.
 */
export interface RepresentationZoomProfile {
  /** `true` si cette repr monte un `PanZoomViewport` (molette = zoom, glisser = pan). */
  zoomable: boolean
  /**
   * `true` si le zoom relatif au cadre (`z = scale / fitScale`) est **FIDÈLE AU GESTE** sur cette
   * repr. `false` ⇒ la pilule rend `recadrer` seul, sans `×N`.
   *
   * ⚠️ **N'a de sens que si `zoomable === true`** — et c'est `hasZoomIndicator` qui le fait
   * respecter, pas ce commentaire.
   */
  zoomIndicator: boolean
}

/**
 * ⭐ **SOURCE UNIQUE de « cette repr zoome-t-elle, et son `×N` est-il honnête ? »** — et le point de
 * convergence que D8 réclamait.
 *
 * ⚠️ **Ici, dans le noyau PUR, et surtout pas dans `representationsRegistry.tsx`** (dont D1 parle
 * pourtant). Le registre importe React et les sept composants ; son en-tête l'interdit aux
 * résolveurs serveur (INV-B). Or les consommateurs de cette vérité sont, eux, serveur ou
 * pure-logique : `zoomLimits.ts` (lu par `page.tsx` en SSR, par `adminSchemas.ts` et par
 * `usePanZoom`). Le registre EXPOSE ces deux champs sur `RepresentationEntry` — il ne les re-saisit
 * pas.
 *
 * ⚠️ **`Record<RepresentationId, …>` COMPLET, exprès** : la 8ᵉ représentation ne compilera pas tant
 * que son auteur n'aura pas répondu à la question. Un champ optionnel n'obligerait à rien et
 * vaudrait `undefined` — falsy par accident au lieu de `false` par contrat.
 *
 * ### D'où viennent les valeurs
 * - `table` / `galaxie` — **aucun `PanZoomViewport`** (la Galaxie est force-dirigée, cf. son
 *   commentaire ; le Tableau ne dessine pas). Ne pas « préparer le terrain » en les passant à `true`.
 * - `tree` — zoome, mais **`zoomIndicator: false`** : c'est la seule repr dont `contentWidth/Height`
 *   n'est pas une taille de **boîte** mais une taille **dérivée du contenu affiché** —
 *   `especeTreeNaturalSize` la calcule depuis `renderedDepth` / `leafCount` / `frameSize`
 *   (`TreeTaxonomique.tsx`). Or `fitScale` — le DÉNOMINATEUR de `z = scale / fitScale` — est réactif
 *   à ces props, délibérément (le figer donnerait un zoom relatif faux dès le premier resize,
 *   `usePanZoom.ts`). Le chiffre saute donc **sans geste de zoom** : à chaque clic de focus (la
 *   révélation change `renderedDepth`) et à chaque resize. On n'affiche pas un chiffre qu'on ne sait
 *   pas garantir.
 *
 *   ⚠️ **Motif corrigé le 2026-08-01 (revue adverse) — et le critère de sortie AVEC LUI.** La story
 *   invoquait un LOD piloté par le zoom (`onScaleChange` → `lodScale`) et concluait *« le jour où le
 *   LOD sera découplé du zoom, on flippe ce booléen »*. Ce découplage **a déjà eu lieu** (story 10-3,
 *   *« profondeur FIXE, plus de LOD piloté par le zoom en continu »*) : `lodScale` n'existe plus,
 *   `TreeTaxonomique` ne passe pas `onScaleChange`. Le critère de sortie écrit était donc **déjà
 *   satisfait** : un futur lecteur l'aurait vérifié de bonne foi, flippé le booléen, et retrouvé un
 *   `×N` qui saute — par le mécanisme réel ci-dessus, que personne n'avait écrit. La décision D2/D3
 *   était bonne, sa justification périmée, et son critère de sortie un piège armé.
 *   ⇒ **Critère de sortie, désormais vérifiable** : `zoomIndicator` ne passe à `true` que le jour où
 *   les `contentWidth/contentHeight` transmis au viewport de l'Arbre cessent de dépendre de
 *   `renderedDepth`/`leafCount` — c'est-à-dire deviennent une taille de boîte, comme sur les quatre
 *   autres reprs zoomables.
 *
 *   ⛔ Ne PAS « réparer » ça en gelant `fitScale` : cette décision est déjà tranchée dans
 *   `usePanZoom.ts` et le fichier sert les CINQ reprs zoomables — on régresserait quatre surfaces
 *   saines pour en réparer une.
 */
export const REPRESENTATION_ZOOM: Readonly<Record<RepresentationId, RepresentationZoomProfile>> =
  Object.freeze({
    tree: { zoomable: true, zoomIndicator: false },
    table: { zoomable: false, zoomIndicator: false },
    icicle: { zoomable: true, zoomIndicator: true },
    sunburst: { zoomable: true, zoomIndicator: true },
    treemap: { zoomable: true, zoomIndicator: true },
    galaxie: { zoomable: false, zoomIndicator: false },
    radial: { zoomable: true, zoomIndicator: true },
  })

/** `true` si `repr` monte un `PanZoomViewport`. Ne throw jamais (id inconnu au runtime ⇒ `false`). */
export function isZoomableRepr(repr: RepresentationId): boolean {
  return REPRESENTATION_ZOOM[repr]?.zoomable === true
}

/**
 * `true` si la pilule de cette repr doit afficher son `×N`.
 *
 * ⚠️ **La conjonction avec `zoomable` est le contrat, pas une ceinture-bretelle** : une entrée
 * `{zoomable:false, zoomIndicator:true}` — une faute de frappe dans six mois — publierait sinon un
 * niveau de zoom sur une surface qui ne zoome pas.
 */
export function hasZoomIndicator(repr: RepresentationId): boolean {
  const profil = REPRESENTATION_ZOOM[repr]
  return profil?.zoomable === true && profil.zoomIndicator === true
}

/** Schéma **résolu** (jamais la forme stockée brute) — `available` ORDONNÉ (= ordre du menu). */
export interface RepresentationsConfig {
  /** ORDONNÉ — porte l'ordre d'affichage des tuiles du menu. Jamais vide (floor `['tree']`). */
  available: RepresentationId[]
  /** Toujours ∈ `available` (gate au read). Représentation ouverte par défaut. */
  default: RepresentationId
}

/**
 * Gel récursif (recopié de `shareConfig.ts` l.79-84) : le défaut est partagé par tous les
 * appelants (l'étape « floor/défauts » le rend). Un consommateur qui muterait `config.available`
 * corromprait le défaut du process — silencieusement. Le gel transforme la mutation en TypeError.
 */
function deepFreeze<T>(o: T): T {
  for (const v of Object.values(o as Record<string, unknown>)) {
    if (v && typeof v === 'object') deepFreeze(v)
  }
  return Object.freeze(o)
}

/**
 * Défaut tout-ON-**constructible** (INV-E) — instance vierge : les 6 représentations livrées
 * (`tree`, `table`, `icicle`, `sunburst`, `treemap`, `galaxie`), ouverture sur l'arbre (statu quo —
 * `default: 'tree'`). Avec `galaxie` (23-8), c'est l'état FINAL « tout-ON 6 reprs » du cadrage §P4 :
 * la palette v1 est COMPLÈTE. Aucune ligne DB, zéro migration. (Si `galaxie` devait rester
 * OFF-par-défaut jusqu'à validation, retirer `'galaxie'` d'ICI en le gardant dans
 * `REPRESENTATION_IDS` — 1 ligne ; le composeur l'active.)
 */
export const DEFAULT_REPRESENTATIONS_CONFIG: RepresentationsConfig = deepFreeze({
  available: ['tree', 'table', 'icicle', 'sunburst', 'treemap', 'galaxie', 'radial'],
  default: 'tree',
})

/**
 * Résout la config des représentations — **fonction PURE, filtre au READ, invariant gravé**.
 *
 * ⚠️ **Jamais réparer le store** (patron `share_config`/`default_world`) : l'état stocké
 * `{available, default}` est une *intention* ; ce que rend cette fonction est un *effet*. Un
 * `{available:['table'], default:'tree'}` (default hors available) est LÉGAL en base et n'est
 * jamais réécrit — on normalise seulement à la lecture. Aucun gate d'écriture (il ne protégerait
 * ni de l'ordre des changements, ni des écritures hors-UI psql/seed).
 *
 * Cascade déterministe :
 *  0. **Raw illisible** (absent, non-objet, ou sans tableau `available`) → **défauts PLEINS**
 *     `DEFAULT_REPRESENTATIONS_CONFIG` (INV-E : instance vierge = 2 tuiles, s'ouvre sur l'arbre).
 *  1. `available` = ids de `raw.available` retenus s'ils sont ∈ `REPRESENTATION_IDS` (ordre
 *     préservé, dédupliqué). Typo admin ≡ id retiré du catalogue = **même drop silencieux** (§P4).
 *  2. **Plancher fail-vers-statu-quo** : `available` explicitement présent mais vide / tous ids
 *     inconnus (l'admin A composé, mais rien de constructible) → `['tree']`. ⚠️ Divergence VOULUE
 *     vs `share_config` (où `tabs:[]` est légal) : ici le menu et le backbone a11y en dépendent,
 *     `[]` est *floored*, jamais laissé vide. Distinct du cas 0 (rien composé → 2 tuiles).
 *  3. **Gate `default`** : `raw.default` s'il est ∈ `available`, sinon `available[0]`.
 *
 * **Invariants GRAVÉS (property-test)** : pour TOUT `raw`, `result.available.length > 0` ET
 * `result.default ∈ result.available`.
 */
export function getRepresentationsConfig(raw: unknown): RepresentationsConfig {
  const knownId = (v: unknown): v is RepresentationId =>
    typeof v === 'string' && (REPRESENTATION_IDS as readonly string[]).includes(v)

  const rawObj = raw && typeof raw === 'object' ? (raw as { available?: unknown; default?: unknown }) : null

  // 0 — illisible (pas de tableau `available`) ⇒ défauts pleins. Distingue « vierge » (rien
  // composé → 2 tuiles, INV-E) de « composé mais vide » (floor ['tree'] au cas 2).
  if (!rawObj || !Array.isArray(rawObj.available)) return DEFAULT_REPRESENTATIONS_CONFIG

  // 1 — filtre au read (ordre préservé) + dédup (ensemble, pas liste : un doublon est un no-op).
  const available = [...new Set(rawObj.available.filter(knownId))] as RepresentationId[]

  // 2 — plancher : jamais vide (contrairement à share_config). La table reste montée par le
  // container quoi qu'il arrive (INV-C, couture unique) ; ce floor protège le menu.
  if (available.length === 0) available.push('tree')

  // 3 — gate default : normalisé au read, jamais « réparé » en base.
  const rawDefault = rawObj.default
  const def = knownId(rawDefault) && available.includes(rawDefault) ? rawDefault : available[0]

  return { available, default: def }
}

/**
 * Résout la représentation initiale depuis `?repr=` — **fonction PURE** (testable côté serveur,
 * SÉPARÉE d'`applyFiltersFromURL` : `repr` est du chrome de présentation, orthogonal aux filtres ;
 * `/especes` a un store factory isolé Epic 15). Appelée côté SERVEUR (`page.tsx`) pour l'anti-FOUC.
 *
 * Précédence, gate à SENS UNIQUE : `?repr` **s'il est ∈ `resolved.available`** > `resolved.default`.
 * ⚠️ **AUCUN override env** (pas de piège type `APP_DEFAULT_WORLD`) : l'univers autorisé est
 * `available`, normalisé au read, jamais réécrit.
 */
export function resolveReprFromParams(
  rawRepr: string | string[] | undefined,
  resolved: RepresentationsConfig
): RepresentationId {
  const norm = Array.isArray(rawRepr) ? rawRepr[0] : rawRepr
  const isAvailable = (v: unknown): v is RepresentationId =>
    typeof v === 'string' && (resolved.available as readonly string[]).includes(v)
  return isAvailable(norm) ? norm : resolved.default
}

/**
 * Un preset = un point de départ pré-rempli pour le composeur admin (story 23-4). **EN CODE,
 * jamais DB** (§P4/P5) : un clic remplace l'état de grille sous les yeux, rien n'est sauvé jusqu'à
 * Enregistrer — le preset profite alors de la validation du POST normal. Son `config` est passé
 * par `getRepresentationsConfig` à l'application (re-normalisation + re-seed de l'ordre) : chaque
 * preset DOIT donc satisfaire l'invariant du résolveur (`available.length>0`, `default∈available`)
 * pour être byte-idempotent (property-test).
 */
export interface RepresentationPreset {
  /** Identifiant technique du preset (clé React + testabilité). */
  id: string
  /** Libellé du bouton dans la barre de presets. */
  label: string
  /** Config de départ appliquée à la grille (re-normalisée par `getRepresentationsConfig`). */
  config: RepresentationsConfig
}

/**
 * Les presets réels v1 (§P5). Ils curatent un `default` (quelle vue s'ouvre) + un ordre + un
 * sous-ensemble d'`available` — **suffisant et honnête** : un preset est un point de départ, pas
 * une palette exhaustive. Légal qu'un preset n'inclue pas `icicle`/`sunburst` (byte-idempotent
 * sous `getRepresentationsConfig` : un preset est curaté, pas « tout-ON »).
 * « Tout activer » N'EST PAS ici : c'est une action CALCULÉE dans le composeur (tous les
 * `REPRESENTATION_IDS`), pas une entrée de données.
 *
 * ⭐ **26-11 — décision EXPLICITE : la Couronne n'entre dans AUCUN des deux presets.** Ce n'est pas
 * un oubli, et le réflexe « ajouter la nouvelle repr partout » est exactement ce qu'il fallait
 * éviter (D11). *Naturaliste* ouvre sur la donnée exhaustive (table) et *Grand public* sur l'arbre
 * déroulant : ces deux points de départ sont **curatés**, pas cumulatifs — leur valeur est
 * précisément de ne PAS tout activer. La Couronne reste évidemment activable d'un clic (elle est
 * dans `DEFAULT_REPRESENTATIONS_CONFIG.available`, INV-E, donc allumée sur toute instance vierge)
 * et par « Tout activer ». La rejuger est un arbitrage produit, pas une correction de bug.
 */
export const REPRESENTATION_PRESETS: readonly RepresentationPreset[] = deepFreeze([
  {
    // Donnée-first : la liste hiérarchique navigable/cherchable s'ouvre d'abord.
    id: 'naturaliste',
    label: 'Naturaliste',
    config: { available: ['table', 'tree'], default: 'table' },
  },
  {
    // Grand public : l'arbre visuel s'ouvre en premier.
    id: 'grand_public',
    label: 'Grand public',
    config: { available: ['tree', 'table'], default: 'tree' },
  },
])
