// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les sept sections de lecture d'origine : **une proposition de départ, et rien d'autre** (story
 * `backlog-sommaire-11a`, AC5).
 *
 * **D6 annulée dans son application aux sections (étage 2), étage 1 maintenu, ADR-SOMMAIRE-01**
 * (`docs/adr/sommaire-layout-config-sections.md`). Les sections d'une page sont désormais celles
 * du layout du tenant (`layout_config`) : le sommaire, le groupement du chipset et les ancres
 * `data-section` lisent le dispositif dérivé du monde (`deriverDispositif`, `layoutMonde.ts`),
 * plus ce module. Sans section dans le layout, aucun sommaire.
 *
 * Ce module ne sert plus qu'à `proposerLayout` (`layoutConfig.ts`), qui part de ces sept sections
 * pour proposer un premier layout à l'admin (bouton « Partir des sections proposées », story 14b).
 * ⛔ Aucun lecteur à l'exécution ailleurs : garde `chartSectionsCablage.test.ts`.
 *
 * Ce qui reste vrai de la proposition :
 *
 * 1. **`null` veut dire « hors proposition » OU « clé inconnue ».** Les deux sont indiscernables
 *    dans la signature ; la garde d'exhaustivité teste une **équivalence** (`sectionOf(k) === null`
 *    ⇔ `CLES_HORS_SOMMAIRE.has(k)` sur les clés connues).
 * 2. **`CLES_HORS_SOMMAIRE` est la rangée de tête** (`rangeeDeTete.ts`) : la proposition laisse
 *    ces clés à la racine, en tête, jamais dans une section.
 * 3. **L'ordre proposé est FIXE** : `SECTION_ORDER` est un littéral.
 *
 * Module **pur et feuille** : aucun `'use client'`, aucune I/O, aucun `pool`, aucun React. Les
 * visus natives `fiche.*` sont traitées par une table explicite locale plutôt qu'en important
 * `@/lib/fiches/registry` (qui importe déjà `STATS_REGISTRY`).
 */

import { STATS_REGISTRY, type StatDefinition } from '@/lib/statsRegistry'
import { CLES_RANGEE_DE_TETE } from './rangeeDeTete'

/** Les sept sections de lecture, identiques sur les trois gabarits (D6 de l'Epic 28). */
export type SectionId =
  | 'taxonomie'
  | 'phenologie'
  | 'conservation'
  | 'temporel'
  | 'cartographie'
  | 'liste'
  | 'presentation'

/**
 * Ordre canonique d'affichage — **littéral figé**, jamais dérivé d'un ordre d'affichage ni
 * d'un registre (point 3 de l'en-tête).
 */
export const SECTION_ORDER = [
  'taxonomie',
  'phenologie',
  'conservation',
  'temporel',
  'cartographie',
  'liste',
  'presentation',
] as const satisfies readonly SectionId[]

/**
 * Libellés visiteur. Choix **produit**, pas choix de développement (rétro Epic 23, action A6) : toute
 * correction se fait ici, jamais dans un call-site.
 */
export const SECTION_LABELS = {
  taxonomie: 'Espèces',
  phenologie: 'Saisons',
  conservation: 'Conservation',
  temporel: 'Dans le temps',
  cartographie: 'Carte',
  liste: 'Liste',
  presentation: 'Présentation',
} satisfies Record<SectionId, string>

/**
 * Les deux faces du même organe : un bandeau de chiffres rendu en tête de page, qui n'est pas
 * une **destination** de navigation.
 *
 * ⚠️ **Ce que fait réellement le code, contre la lecture naturelle du cadrage** : `sectionOf`
 * consulte ce Set EN PREMIER et rend `null` — ces clés n'ont donc **aucune** section
 * consultable, et il n'existe volontairement aucune API pour en obtenir une. La formule du
 * cadrage (« le KPI garde une section, c'est le sommaire qui l'exclut ») décrit l'INTENTION
 * produit, pas la signature : ne pas la lire comme la promesse d'un second accesseur.
 *
 * ⚠️ Exportée précisément pour que l'exclusion soit **nommée une fois** au lieu d'être recopiée
 * en deux `key !== 'kpiCards'`, et pour que 28-3.4 puisse distinguer « exclue du sommaire » de
 * « inconnue » — les deux rendent `null`, seul ce Set les sépare (point 2 de l'en-tête).
 */
export const CLES_HORS_SOMMAIRE: ReadonlySet<string> = CLES_RANGEE_DE_TETE

/**
 * Dérivation `StatDefinition['category']` → `SectionId` pour les visus territoire (et donc
 * pour les 26 stats promues au catalogue fiche, qui sont les mêmes entrées).
 *
 * Patron repris de `CATEGORY_AXIS` (`src/lib/fiches/registry.ts`) : un `Record` typé par
 * l'union des catégories, **impossible à laisser incomplet** au prochain ajout de catégorie —
 * le compilateur s'en charge, et la checklist d'ajout d'une visu n'a rien à déclarer de plus.
 */
const CATEGORY_SECTION: Record<StatDefinition['category'], SectionId> = {
  taxonomie: 'taxonomie',
  phenologie: 'phenologie',
  conservation: 'conservation',
  temporel: 'temporel',
  cartographie: 'cartographie',
  liste: 'liste',
}

/**
 * Les 10 visus natives `fiche.*` hors bandeau KPI. Table **explicite** : ces clés n'ont pas de
 * `category` (elles ne vivent pas dans `STATS_REGISTRY`), et l'alternative — importer
 * `@/lib/fiches/registry` — coûterait la propriété « module feuille » (voir en-tête).
 *
 * ⚠️ Les cinq `kind:'editorial'` tombent tous en `'presentation'` : c'est la raison d'être de
 * l'ancien `sectionsDuCatalogue`, dont la règle vit dans `segmentsDeLaSurface` (`composerAffichage.ts`) :
 * aucune surface territoire ne peut peupler cette section.
 */
const NATIF_FICHE_SECTION: Record<string, SectionId> = {
  'fiche.map': 'cartographie',
  'fiche.statutsDetail': 'conservation',
  'fiche.repartitionLr': 'conservation',
  'fiche.accumulationObs': 'temporel',
  'fiche.capsule': 'presentation',
  'fiche.positionTaxo': 'presentation',
  'fiche.apropos': 'presentation',
  'fiche.repartitionMonde': 'presentation',
  'fiche.galeriePhotos': 'presentation',
  'fiche.especes': 'liste',
}

/** Index `key → category`, construit une fois (le registre est figé au chargement du module). */
const CATEGORIE_PAR_CLE: ReadonlyMap<string, StatDefinition['category']> = new Map(
  STATS_REGISTRY.map((stat) => [stat.key, stat.category] as const),
)

/**
 * Section de lecture d'une clé de visualisation — **total** sur les 46 clés connues
 * (`STATS_REGISTRY` ∪ `FICHE_VISU_REGISTRY` ∪ `FICHE_PROMOTED_KEYS`).
 *
 * Ordre de résolution, strict :
 *  1. clé hors sommaire ⇒ `null` ;
 *  2. visu native `fiche.*` ⇒ sa section explicite ;
 *  3. clé de `STATS_REGISTRY` (territoire ou promue) ⇒ section dérivée de sa `category` ;
 *  4. clé inconnue ⇒ `null`.
 *
 * ⚠️ (1) et (4) rendent la même valeur : `null` ne distingue pas « exclue » de « inconnue »
 * (point 1 de l'en-tête).
 */
export function sectionOf(key: string): SectionId | null {
  if (CLES_HORS_SOMMAIRE.has(key)) return null

  // ⚠️ `Object.hasOwn` et NON `NATIF_FICHE_SECTION[key]` nu : un objet littéral hérite de
  // `Object.prototype`, donc `sectionOf('constructor')` rendait la FONCTION `Object` — valeur
  // truthy, retournée telle quelle, en violation directe de la signature `SectionId | null`.
  // La signature accepte `string`, et ce n'est PAS parce que les call-sites passeraient des
  // littéraux : sur les huit expressions d'ancre livrées, cinq passent une VARIABLE
  // (`sectionOf(stat.key)`, `sectionOf(key)` sur `renderedStatsOrder`, `sectionOf(slot.key)` ×2).
  // Une clé d'URL ou de configuration peut donc y transiter — c'est le cas nominal, pas le cas
  // limite —, et le symptôme aval serait un `data-section="function Object() { [native code] }"`.
  const natif = Object.hasOwn(NATIF_FICHE_SECTION, key) ? NATIF_FICHE_SECTION[key] : undefined
  if (natif) return natif

  const categorie = CATEGORIE_PAR_CLE.get(key)
  if (categorie) return CATEGORY_SECTION[categorie]

  return null
}
