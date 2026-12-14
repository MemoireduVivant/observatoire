// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Jointure ISO-2 GBIF ↔ GeoJSON monde — helpers **purs** (story 13-4, le héros).
 *
 * Aucune dépendance DOM ni MapLibre : ce module est importé à la fois par
 *   - le composant carte `RepartitionMondeMap` (construction de l'expression
 *     `fill-color` data-driven MapLibre),
 *   - les tests unitaires (jointure casse/inconnu, AC6) — sans rendre de carte.
 *
 * Le `country_code` GBIF est l'**ISO-2** natif (table `taxon_repartition`, 13-2) ;
 * la propriété `iso2` du GeoJSON (`public/assets/geo/world-countries.geojson`, D2)
 * est dérivée de `ISO_A2_EH` (piège France `-99`, D6). Un code GBIF inconnu du jeu
 * (Kosovo `XK`, `ZZ`, dépendances…) est simplement **non colorié** — jamais une
 * erreur (D3/D6).
 */

import type { RepartitionPays } from './taxonRepartition'

/** Asset planisphère embarqué (servi statique, lazy via la source MapLibre). */
export const WORLD_GEOJSON_URL = '/assets/geo/world-countries.geojson'

/**
 * Codes `country_code` **servis en base** mais **sans feature** dans le GeoJSON
 * livré (Natural Earth 1:50m `admin_0_map_units`, story backlog-repartition-A).
 * Non coloriables — jamais une erreur. Deux natures documentées :
 *   - `ZZ` : placeholder GBIF « pays inconnu » — **aucune** géométrie possible.
 *   - `GI` (Gibraltar), `UM` (US Minor Outlying Is.), `BV` (Île Bouvet) : territoires
 *     **réels** mais **absents** de la couche `admin_0_map_units` à 1:50m (trop petits
 *     / non modélisés à cette résolution). Faux négatif **documenté et borné** — à ne
 *     pas confondre avec le faux **positif** que ce fix corrige (Guyane peinte sous `FR`).
 *
 * ⚠️ `XK` (Kosovo) **n'est PAS ici** : `map_units` le porte via `ISO_A2_EH` → il A une
 * feature (`iso2 = 'XK'`) et se colorie normalement.
 *
 * Contrat verrouillé par le test de couverture (`repartitionGeo.test.ts`, AC-A3) :
 * `codes(base) ⊆ features(GeoJSON) ∪ KNOWN_UNMAPPED`. Tout nouveau code base sans
 * feature (re-seed, nouveau tenant) fait rougir ce test → décision consciente.
 */
export const KNOWN_UNMAPPED: ReadonlySet<string> = new Set(['ZZ', 'GI', 'UM', 'BV'])

/** FeatureCollection minimale (seule la propriété `iso2` de chaque feature nous sert). */
export interface WorldGeoJsonLike {
  features?: ReadonlyArray<WorldFeatureLike>
}

/**
 * Ensemble des `iso2` **portés par une feature** du GeoJSON monde. Normalise la
 * casse et ignore les features sans `iso2` (territoires disputés). Pur — consommé
 * par le garde-fou dev et par les tests de couverture (AC-A3/AC-A5).
 */
export function featureIso2Set(geojson: WorldGeoJsonLike | null | undefined): Set<string> {
  const set = new Set<string>()
  if (!geojson?.features) return set
  for (const f of geojson.features) {
    const code = normalizeIso2(f?.properties?.iso2)
    if (code) set.add(code)
  }
  return set
}

/**
 * Garde-fou **dev** (AC-A5). Renvoie les codes **observés** servis SANS feature dans
 * le GeoJSON **et** non répertoriés dans `KNOWN_UNMAPPED` — c.-à-d. un faux négatif
 * **silencieux non documenté** (précisément le défaut que ce fix corrige : ne pas se
 * laisser la porte pour le réintroduire). Émet un `console.warn` s'il en trouve.
 *
 * **Muet en production** (`NODE_ENV === 'production'` → renvoie `[]` sans avertir) :
 * signal de diagnostic dev/E2E, jamais du bruit console public. `warn` est injectable
 * (défaut `console.warn`) pour un test sans espion global. Pur hors de l'effet console.
 */
export function findUnmappedObservedCodes(
  observed: ReadonlySet<string>,
  featureCodes: ReadonlySet<string>,
  warn: (msg: string) => void = console.warn
): string[] {
  if (process.env.NODE_ENV === 'production') return []
  const missing: string[] = []
  for (const code of observed) {
    if (!featureCodes.has(code) && !KNOWN_UNMAPPED.has(code)) missing.push(code)
  }
  if (missing.length > 0) {
    warn(
      `[repartition] ${missing.length} code(s) GBIF servi(s) sans feature GeoJSON ni ` +
        `entrée KNOWN_UNMAPPED : ${missing.join(', ')} — faux négatif silencieux ` +
        `(feature manquante dans world-countries.geojson ?).`
    )
  }
  return missing
}

/**
 * Ratio partagé carte/skeleton/loader pour éviter le CLS (AC3-bis anti-reflow) ET
 * garantir la gémellité des deux colonnes du duo « En quelques mots » (story 18-19,
 * D1) : le carrousel et la carte adoptent le MÊME `aspect-[3/2]` ⇒ même largeur
 * (`lg:grid-cols-2`) × même ratio ⇒ hauteurs jumelles par construction (zéro hauteur
 * magique). La hauteur dérive désormais de la largeur — le canvas MapLibre est
 * recâblé au resize via un `ResizeObserver` côté `RepartitionMondeMap` (sans lui le
 * canvas dimensionné au `load` ne suivrait pas le conteneur `aspect-ratio`).
 * Défini **ici** (module pur, sans MapLibre) pour que la section et le ClientLoader
 * puissent l'importer sans déclencher l'eval de `maplibre-gl` (qui casse jsdom/SSR).
 */
export const REPARTITION_MAP_HEIGHT_CLASSES = 'aspect-[3/2]'

/**
 * Couleurs de remplissage (D3). Valeurs **littérales** : MapLibre peint sur un
 * canvas WebGL où les variables CSS (`--color-primary`) ne résolvent pas — on
 * réplique donc la teinte thème `#2d5016` (cf. `EspeceMap.tsx`).
 *   - `observed` : pays observé = vert forêt thème.
 *   - `unobserved` : terre non observée = gris clair (distinct de l'océan).
 *   - `background` : océan / fond neutre (presque blanc, plus clair que la terre).
 *   - `stroke` : liseré fin inter-pays (D3) — sans lui, deux voisins observés
 *     fusionnent en une tache.
 */
export const REPARTITION_COLORS = {
  observed: '#2d5016',
  unobserved: '#e5e7eb',
  background: '#f8fafc',
  stroke: '#ffffff',
} as const

/** Propriété ISO-2 portée par chaque feature du GeoJSON embarqué (D2). */
export const ISO2_PROP = 'iso2'

/**
 * Normalise un code pays en ISO-2 canonique (majuscules, sans espaces). Renvoie
 * `null` pour une entrée vide/non-string (robustesse — un code absent ne doit pas
 * polluer le set ni crasher la jointure).
 */
export function normalizeIso2(code: unknown): string | null {
  if (typeof code !== 'string') return null
  const c = code.trim().toUpperCase()
  return c.length > 0 ? c : null
}

/**
 * Ensemble des codes ISO-2 **observés** à colorier, dérivé de la liste GBIF.
 * Normalise la casse et déduplique ; ignore les codes vides. Pur et testable.
 */
export function observedIso2Set(pays: readonly RepartitionPays[] | null | undefined): Set<string> {
  const set = new Set<string>()
  if (!pays) return set
  for (const p of pays) {
    const code = normalizeIso2(p?.country_code)
    if (code) set.add(code)
  }
  return set
}

/** Une feature minimale du GeoJSON monde (seule la propriété `iso2` nous intéresse). */
export interface WorldFeatureLike {
  properties?: { iso2?: string | null } | null
}

/**
 * Nombre de **territoires cartographiés** où le taxon est documenté — dérivé de la
 * liste GBIF en **excluant `KNOWN_UNMAPPED`** (story backlog-repartition-B, DB7/DB8).
 *
 * ⚠️ **Le compteur ≡ le nombre de territoires COLORIÉS sur la carte**, jamais `nb_pays`.
 * On soustrait TOUT `KNOWN_UNMAPPED` (pas seulement `ZZ`) : ce sont exactement les
 * codes que la carte ne peut pas peindre — placeholder `ZZ` (pays inconnu) ET
 * territoires réels sans feature à 1:50m (`GI`/`UM`/`BV`). Sous le contrat de
 * couverture de la story A (`codes(base) ⊆ features ∪ KNOWN_UNMAPPED`), l'ensemble
 * `observedIso2Set \ KNOWN_UNMAPPED` est **exactement** le set colorié. Annoncer un
 * chiffre supérieur à ce que le visiteur voit peint serait un mensonge visuel (la note
 * ultramarin DB10 garantit déjà couleur ⇔ présence documentée).
 *
 * Dérivation **au call-site UI uniquement** : le champ `nb_pays` de la route reste
 * INCHANGÉ (contrat `{pays, nb_pays}` sérialisé, call-sites multiples — décision OUT).
 * Réutilise `observedIso2Set` (normalisation casse + dédup) pour rester byte-aligné
 * sur le set de coloriage de `RepartitionMondeMap`.
 */
export function nbTerritoires(pays: readonly RepartitionPays[] | null | undefined): number {
  const observed = observedIso2Set(pays)
  let n = 0
  for (const code of observed) {
    if (!KNOWN_UNMAPPED.has(code)) n++
  }
  return n
}

/**
 * Couleur de remplissage d'une feature : vert thème si son `iso2` est dans le set
 * observé, gris clair sinon. Casse normalisée des deux côtés ; feature sans `iso2`
 * (territoires disputés, D6) → gris (jamais une erreur). Pur, testable sans DOM.
 */
export function featureFill(feature: WorldFeatureLike, observed: ReadonlySet<string>): string {
  const code = normalizeIso2(feature?.properties?.iso2)
  return code && observed.has(code) ? REPARTITION_COLORS.observed : REPARTITION_COLORS.unobserved
}

/**
 * Expression MapLibre `fill-color` data-driven (`['match', ['get','iso2'], [...codes],
 * observed, unobserved]`). Quand aucun pays n'est observé, MapLibre interdit un
 * `match` à liste d'étiquettes vide → on renvoie la couleur plate `unobserved`
 * (planisphère entièrement gris, jamais un crash — AC3). Sémantiquement identique
 * à `featureFill` (les tests verrouillent l'équivalence).
 */
export function buildFillColorExpression(
  observed: ReadonlySet<string>
): string | unknown[] {
  if (observed.size === 0) return REPARTITION_COLORS.unobserved
  return [
    'match',
    ['get', ISO2_PROP],
    [...observed],
    REPARTITION_COLORS.observed,
    REPARTITION_COLORS.unobserved,
  ]
}
