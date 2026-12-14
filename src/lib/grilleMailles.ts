// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * **La grille de mailles servie par l'observatoire — décidée UNE fois, ici.**
 * Story `backlog-perf-choix-taille-maille` (B13'), décision D7.
 *
 * ## Le défaut que ce module ferme, et pourquoi il était muet
 *
 * Avant B13', la grille était écrite à **cinq endroits** (§F6 de la story), et **deux
 * d'entre eux ne lisaient aucune configuration** : `buildTaxonMaillesSql` et
 * `buildTaxonMaillesGpkgSql` portaient `'M10'` en dur, sans paramètre de grille, alors que
 * `TERRITOIRE_CONFIG.mailles.areaTypeCode` prétendait être la source. Un tenant dont la
 * grille diffère — **et il en existe un : Cap Biodiversité porte M2 peuplé et rattaché** —
 * laissait donc `territoireConfig` dire une chose et la carte de fiche en servir une autre.
 *
 * ⛔ **Et la divergence ne rougissait nulle part.** Les deux routes qui appellent ces
 * builders dégradent en `200 { features: [] }` quand la jointure ne trouve rien : le
 * symptôme est **une carte vide sur une fiche**, sans erreur, sans log, sans test rouge.
 * C'est la raison pour laquelle la garde associée est **statique** et cherche le
 * **littéral** : un `'M10'` réintroduit demain ne casse rien de visible.
 *
 * ## Ce que ce module N'EST PAS
 *
 * ⛔ **Ni un réglage tenant, ni une clé `admin_config`** (D8). Le cadrage du lot exclut
 * l'adaptatif en toutes lettres, et la clé `admin_config` de représentation cartographique
 * a été refusée à 4 voix sur 4 le 2026-09-15. Une bascule de grille n'est pas un
 * changement de constante : `${DB_SCHEMA}.observatoire_mailles` ne porte **que** la grille
 * servie, et les fiches lisent `geom_simplified` sur elle seule (§F5), donc changer cette
 * valeur impose une bascule de vue matérialisée par le runbook 01, sur les deux instances,
 * plus le miroir `mdv-pipeline`. Ce module rend la décision **unique et relisible**, il ne la
 * rend pas **bon marché**.
 *
 * ⚠️ **Les autres grilles sont des TYPES DE TERRITOIRE, pas des grilles de fiche** (story
 * `backlog-territoires-7-grilles`). Depuis la VM générique (story `backlog-territoires-4`),
 * `geom_simplified` porte aussi les contours des grilles construites comme types (`m5`,
 * `m20`…), par leur code source. Les fiches n'en voient rien : elles filtrent par
 * {@link sqlGrilleMailleServie}. Proposer une grille aux visiteurs ne change donc pas la carte
 * des fiches, et la grille des fiches ne se règle toujours pas.
 *
 * ⛔ **Aucun `pool`, aucun accès base** : patron `betaFlags.ts` / `shareConfig.ts` /
 * `kpiPlacement.ts`. C'est ce qui permet à un Client Component de l'importer.
 *
 * ## Les deux scripts SQL ne le lisent pas, et ne le peuvent pas
 *
 * `scripts/create_web_mv_mailles.sql` et `scripts/create_web_mv_geom_simplified.sql` ne
 * sont pas du TypeScript : ils portent un **renvoi en commentaire** vers ce fichier (AC14).
 * Le renvoi est tout ce qu'un `psql` puisse offrir, et c'est ce qui rend la divergence
 * lisible à qui édite le SQL.
 */

/**
 * Les six grilles de mailles présentes dans `ref_geo.bib_areas_types` sur les bases
 * GeoNature de référence. ⚠️ Seule {@link GRILLE_MAILLE_SERVIE} sert les fiches (§F5). Les
 * cinq autres sont des types de territoire possibles (`TYPES_GRILLES`, `contratZonage.ts`),
 * construits seulement quand l'opérateur les met au profil ; la liste sert aussi au prédicat
 * de code de grille et à la garde statique, qui a une liste à interdire.
 */
export const CODES_GRILLE_MAILLE = ['M1', 'M2', 'M5', 'M10', 'M20', 'M50'] as const

export type CodeGrilleMaille = (typeof CODES_GRILLE_MAILLE)[number]

/**
 * **La grille servie.** Le verdict qui l'a fixée repose sur trois critères ordonnés (D4),
 * mesurés sur une instance en service.
 *
 * ⚠️ **Changer cette valeur ne suffit pas** — et c'est tout l'objet du renvoi ci-dessous :
 * `observatoire_mailles`, et donc les contours que les fiches joignent, ne portent que cette
 * grille. Une valeur changée ici sans bascule de la vue matérialisée rend une carte **vide**,
 * pas une carte plus fine.
 */
export const GRILLE_MAILLE_SERVIE: CodeGrilleMaille = 'M10'

/**
 * **Le côté d'une maille, en toutes lettres**, pour les surfaces qui le disent au visiteur.
 *
 * ⛔ **Il est DÉRIVÉ de la grille servie, jamais recopié** (B12b, AC17) — c'est la sixième
 * écriture de la taille de grille qu'on referme, et elle vivait dans une phrase, pas dans un
 * code : `` `Maille 10 km · ${props.code}` `` (`ObsPointTooltip.tsx`) et « Observations par
 * maille de 10 km » (la légende de `EspeceMap`). ⚠️ **La garde de B13' ne pouvait pas les voir** :
 * elle cherche les CODES (`'M10'`), pas la prose « 10 km ». Un changement de grille aurait donc
 * laissé deux surfaces annoncer une taille qui n'est plus celle qu'on sert — le pire cas, car la
 * carte resterait juste et son étiquette mentirait.
 *
 * ⚠️ `Record` EXHAUSTIF sur les six codes : une septième grille ne compile pas tant qu'elle n'a
 * pas son côté, plutôt que de rendre `undefined` dans une phrase visible.
 *
 * Une seule table, en kilomètres : le côté en toutes lettres, les libellés des grilles comme
 * types de territoire et leur rang s'en dérivent (story `backlog-territoires-7-grilles`, D7-2).
 */
const COTE_MAILLE_KM: Record<CodeGrilleMaille, number> = {
  M1: 1,
  M2: 2,
  M5: 5,
  M10: 10,
  M20: 20,
  M50: 50,
}

/** Le côté de la maille SERVIE, en toutes lettres (« 10 km »). */
export const COTE_MAILLE_SERVIE: string = `${COTE_MAILLE_KM[GRILLE_MAILLE_SERVIE]} km`

/**
 * Le nom d'une maille servie, tel qu'un panneau l'annonce : « Maille 10 km ».
 *
 * ⛔ **La TAILLE vit ici et dans la légende, jamais dans un bouton de bascule** : avec une maille
 * adaptative l'étiquette varierait d'une page à l'autre et le contrôle lui-même paraîtrait
 * instable (D7 de B10, AC11).
 */
export const LIBELLE_MAILLE_SERVIE = `Maille ${COTE_MAILLE_SERVIE}`

/** Le code de grille est-il l'un des six connus ? */
export function estCodeGrilleMaille(valeur: string): valeur is CodeGrilleMaille {
  return (CODES_GRILLE_MAILLE as readonly string[]).includes(valeur)
}

/** La grille passée est-elle CELLE QUE LE PRODUIT SERT ? (prédicat de D7) */
export function estGrilleMailleServie(valeur: string): boolean {
  return valeur === GRILLE_MAILLE_SERVIE
}

// ── Les grilles comme TYPES DE TERRITOIRE (story `backlog-territoires-7-grilles`) ──────────────
// Chaque taille de maille est un type distinct (D-T8), servi par la VM générique et proposé par
// l'admin ; `mailles` reste l'identifiant de la grille servie. Rien ici ne touche la grille des
// fiches : D7 et D8 tiennent, `GRILLE_MAILLE_SERVIE` est la seule que les fiches lisent.

/**
 * Le libellé d'une grille comme type de territoire : « Mailles 5×5 km », « Maille 5×5 km ».
 * Dérivé du côté, jamais recopié ; celui de la grille servie égale le libellé de `mailles`
 * (`territoireConfig.ts`, test `grilleMaillesTypes.test.ts`).
 */
export function libelleGrille(code: CodeGrilleMaille, nombre: 'pluriel' | 'singulier'): string {
  const km = COTE_MAILLE_KM[code]
  return `${nombre === 'pluriel' ? 'Mailles' : 'Maille'} ${km}×${km} km`
}

/** Le rang d'une grille dans un menu : son côté en kilomètres ; `null` pour un code qui n'est pas une grille. */
export function rangGrille(code: string): number | null {
  return estCodeGrilleMaille(code) ? COTE_MAILLE_KM[code] : null
}

/**
 * **Le volume des grilles fines, pour un million d'observations** (D-T8, D7-6) : une VM lourde,
 * une construction longue, et aucune observation floutée (les unités de dilution ne descendent pas
 * sous 5 km, `docs/diffusion/couche.md`). Ordre de grandeur rapporté à un million d'observations
 * depuis la mesure d'une base réelle du 2026-10-11 : 2 702 Mo pour M1 et
 * 1 680 Mo pour M2 sur 5,28 millions d'observations
 * (`docs/instances/mesures/mesure-types-zonage-2026-10-11.md`), soit environ 510 et 320 Mo par
 * million. L'application ne lit ni le profil ni la fabrication : elle ne peut pas estimer pour
 * l'instance.
 */
const VOLUME_MESURE_GRILLE_FINE: Partial<Record<CodeGrilleMaille, string>> = {
  M1: '500 Mo',
  M2: '300 Mo',
}

/** Le volume d'une grille fine pour un million d'observations (« 500 Mo »), ou `null` pour toute autre grille et tout autre code. */
export function volumeGrilleFine(code: string | undefined): string | null {
  return code !== undefined && estCodeGrilleMaille(code) ? (VOLUME_MESURE_GRILLE_FINE[code] ?? null) : null
}

/**
 * Le fragment SQL `«  <alias>.area_type_code = '<grille servie>'  »`, tel que les deux
 * builders de `taxonStatsQueries.ts` le portaient en dur.
 *
 * ⚠️ **Pourquoi un fragment interpolé et non un paramètre positionnel `$N`.** Les deux
 * builders rendent des `$1`/`$2` déjà numérotés et l'un d'eux rend une simple `string`
 * (pas de tableau de paramètres) : insérer un positionnel décalerait la numérotation de
 * deux requêtes servies en production pour un gain nul. La valeur interpolée est une
 * **constante serveur statique**, jamais une entrée HTTP — exactement le régime que
 * `docs/sql-geonature.md` accorde déjà à `config.vm` et `config.codeCol`. Le typage
 * `CodeGrilleMaille` ferme la porte : aucune chaîne libre n'atteint ce point.
 *
 * ⛔ L'alias est fourni par l'appelant et **interpolé** : c'est un identifiant de requête
 * écrit dans le dépôt, jamais une donnée. Le contrôle ci-dessous ne le « nettoie » pas, il
 * refuse — un alias qui ne serait pas un identifiant simple est un défaut de programmation,
 * pas une valeur à réparer.
 */
export function sqlGrilleMailleServie(alias: string, colonne = 'area_type_code'): string {
  if (!/^[a-z_][a-z0-9_]*$/i.test(alias) || !/^[a-z_][a-z0-9_]*$/i.test(colonne)) {
    throw new Error(
      `sqlGrilleMailleServie : alias/colonne non identifiant (« ${alias}.${colonne} »).`,
    )
  }
  return `${alias}.${colonne} = '${GRILLE_MAILLE_SERVIE}'`
}
