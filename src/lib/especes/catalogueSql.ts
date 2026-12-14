// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Fragments SQL partagés du catalogue d'espèces.
 *
 * ⚠️ **Ce module existe parce qu'un `route.ts` Next.js n'a pas le droit d'exporter autre
 * chose que ses handlers** : le type généré dans `.next/types` rejette tout export nommé
 * supplémentaire (`does not satisfy the constraint '{ [x: string]: never; }'`). Une règle
 * SQL qu'une ancre-test doit pouvoir évaluer ne peut donc pas vivre dans la route.
 */
import {
  COLONNES_COMPTAGE_CATALOGUE,
  COLONNES_COMPTAGE_VMS_TAXON,
  SQL_COLONNES_COMPTAGE_CATALOGUE,
} from '@/lib/fiches/comptageObsDistinctes'

/**
 * Repli `nom_valide` → `nom_complet`, **écrit UNE fois** et appliqué aux TROIS lectures du
 * catalogue (story B2 `backlog-perf-catalogue-poids-mort-et-barre-oblique`, D2).
 *
 * Jusqu'à B2, `nom_complet` était ÉMIS dans le payload uniquement pour servir de repli à
 * deux call-sites client — **580 811 octets décodés / ≈ 87 309 transférés**, soit 10,3 %
 * de la route, pour un repli qui ne se déclenche sur aucune des 11 340 lignes d'une base réelle.
 *
 * ⛔ **Le champ n'est pas supprimé « parce que zéro sur ce tenant ».** Ce serait une mesure
 * de tenant, et rien dans le schéma GeoNature n'oblige `nom_valide` à être renseigné sur
 * toute base — le même raisonnement circulaire que D1 rejette pour `regne`. Le repli
 * **remonte dans le SQL** : il coûte zéro octet là où il ne se déclenche pas, et préserve
 * le comportement là où il se déclencherait.
 *
 * ⭐ Effet de bord voulu : les deux call-sites repliaient avec des opérateurs DIFFÉRENTS
 * (`||` chez `CardEspece`, qui traite `''` comme absent ; `??` chez `Zone5Especes`, qui ne
 * le traite pas), sous un commentaire qui se disait « miroir » — une ligne à `nom_valide: ''`
 * s'affichait sur la card et portait `nom: ''` dans `activeNode`. Le `NULLIF(btrim(…), '')`
 * ferme la divergence à la source.
 *
 * ⚠️ Prend ses deux opérandes en ARGUMENTS parce que la CTE du repli live agrège (`MAX(…)`)
 * là où les deux lectures VM lisent des colonnes nues : une constante figée aurait imposé
 * une **seconde écriture** de la règle, c'est-à-dire exactement la divergence VM ↔ live que
 * la route connaît déjà par ailleurs (`LR_STATUTS_SUBQUERY`, INV-007).
 *
 * ⛔ La colonne `nom_complet` **reste dans la VM** (`create_web_mv_especes_catalogue.sql`) :
 * elle a un second lecteur serveur, `/api/choropleth/suggestions`, dont elle est un axe de
 * correspondance. L'y retirer « pour finir le ménage » ferait perdre des résultats à la
 * recherche d'espèces du choroplèthe, sans erreur ni log.
 */
export const exprNomValide = (nomValide: string, nomComplet: string) =>
  `COALESCE(NULLIF(btrim(${nomValide}), ''), ${nomComplet})`

/* ══════════════════════════════════════════════════════════════════════════
 * Les LECTURES de `/api/especes/catalogue` et leur décision de comptage
 * (story `backlog-comptage-especes-1-lot-comptage`, T-a, AC13, AC20, AC21).
 * ══════════════════════════════════════════════════════════════════════════ */

/**
 * ⛔ Chaque `pool.query` de la route porte, sur la ligne qui le précède, un marqueur
 * `lecture-catalogue: <clé>` d'une clé de cette table. La garde `catalogueLecturesCablage.test.ts`
 * l'exige, dans les deux sens : une requête sans marqueur rougit, une clé sans requête aussi.
 * C'est ce qui rend la question « quel comptage ce chemin sert-il ? » impossible à ne pas se poser
 * quand on ajoute une quatrième lecture.
 */
export const DECISIONS_LECTURES_CATALOGUE = {
  vm_nominale:
    'Lecture VM, colonnes du lot comprises : observations distinctes, sous-espèces repliées (une ligne par espèce).',
  introspection:
    'Sur `42703` seulement : liste les colonnes RÉELLES de la VM (pg_attribute), pour NOMMER celles qui manquent (AC20) et relire avec ce qui existe. Aucun comptage.',
  vm_degradee:
    'VM d’ancien schéma : relit les colonnes présentes. Sans les colonnes du lot, sert l’ANCIEN comptage (rattachements de zone, sous-espèces en double), et un console.error NOMME les colonnes manquantes.',
  live:
    'VM absente (`42P01`) : live GROUP BY sur observatoire_commune, ANCIEN comptage, avoué. Le corriger demanderait un COUNT(DISTINCT id_synthese) cross-zones à la requête, 8 789 ms mesurés sur une base réelle.',
  noms_lieux:
    'Après n’importe laquelle des trois autres : les noms de lieux des portées Liste rouge servies (`bdc_statut_text.lb_adm_tr`, story `backlog-lr-regionale-noms-de-lieux`). Aucun comptage.',
} as const
export type LectureCatalogue = keyof typeof DECISIONS_LECTURES_CATALOGUE

/**
 * Années d'observation (story `backlog-filtres-especes-3`, AC3), par ligne et par groupe replié.
 * UN bloc, comme les colonnes du lot comptage : une demi-paire d'années ne se replie pas.
 */
export const COLONNES_ANNEES_CATALOGUE = [
  'premiere_annee', 'derniere_annee', 'premiere_annee_sp', 'derniere_annee_sp',
] as const

/** Colonnes historiques, que toute lecture VM exige. Leur absence envoie au live. */
export const COLONNES_VM_CATALOGUE_BASE = [
  'cd_ref', 'cd_ref_sp', 'nom_valide', 'nom_complet', 'nom_vern', 'group1_inpn', 'group2_inpn',
  'regne', 'phylum', 'classe', 'ordre', 'famille',
  'cd_ref_regne', 'cd_ref_phylum', 'cd_ref_classe', 'cd_ref_ordre', 'cd_ref_famille',
  'nb_obs', 'nb_communes',
] as const

/**
 * TOUTES les colonnes que la route peut lire dans la VM. ⛔ Garde statique de schéma (AC21,
 * `catalogueLecturesCablage.test.ts`) : chacune doit être PRODUITE par
 * `scripts/create_web_mv_especes_catalogue.sql`, vérifiée par la bascule et par l'assertion de
 * `refresh_all_web_mv.sql`. Une colonne lue ici et oubliée là-bas serait un `42703` en production.
 */
export const COLONNES_VM_CATALOGUE_LUES = [
  ...COLONNES_VM_CATALOGUE_BASE,
  'lr_statuts',
  ...COLONNES_COMPTAGE_CATALOGUE,
  'regl_statuts',
  ...COLONNES_ANNEES_CATALOGUE,
] as const

/** Colonnes optionnelles lues par la VM dont l'absence est un ancien schéma, jamais une panne. */
export function colonnesManquantesCatalogue(presentes: ReadonlySet<string>): string[] {
  return COLONNES_VM_CATALOGUE_LUES.filter((c) => !presentes.has(c))
}

/**
 * Introspection d'une VM. ⛔ `pg_attribute`, JAMAIS `information_schema.columns` : ce dernier ne
 * liste pas les colonnes d'une vue matérialisée (0 ligne mesurée sur une base réelle le 2026-09-29).
 * `$1` = nom qualifié résolu serveur par `vm()`, jamais une entrée HTTP.
 */
export const SQL_COLONNES_VM = `SELECT attname
  FROM pg_attribute
 WHERE attrelid = to_regclass($1) AND attnum > 0 AND NOT attisdropped`

/** Ce qu'une lecture VM projette, en blocs (chacun tout ou rien). */
export interface OptionsLectureCatalogue {
  lr: boolean
  comptage: boolean
  /** `regl_statuts` (story `backlog-filtres-especes-3`, AC2). */
  regl: boolean
  /** `COLONNES_ANNEES_CATALOGUE` (même story, AC3). */
  annees: boolean
}

/** Lecture nominale : tous les blocs. */
export const LECTURE_CATALOGUE_COMPLETE: OptionsLectureCatalogue = { lr: true, comptage: true, regl: true, annees: true }

/**
 * Projection de la lecture VM. Nominale : tout. Dégradée : seulement ce que la VM porte, les
 * colonnes du lot comptant pour UN bloc (toutes ou aucune : une demi-colonne ne se replie pas).
 */
export function colonnesLectureCatalogue(opts: OptionsLectureCatalogue): string {
  return [
    `cd_ref, cd_ref_sp, ${exprNomValide('nom_valide', 'nom_complet')} AS nom_valide, nom_vern`,
    'group1_inpn, group2_inpn',
    'regne, phylum, classe, ordre, famille',
    'cd_ref_regne, cd_ref_phylum, cd_ref_classe, cd_ref_ordre, cd_ref_famille',
    'nb_obs, nb_communes',
    ...(opts.comptage ? [SQL_COLONNES_COMPTAGE_CATALOGUE] : []),
    ...(opts.lr ? ['lr_statuts'] : []),
    ...(opts.regl ? ['regl_statuts'] : []),
    ...(opts.annees ? [COLONNES_ANNEES_CATALOGUE.join(', ')] : []),
  ].join(',\n       ')
}

/**
 * Blocs qu'une VM d'ancien schéma porte encore, d'après ses colonnes réelles (`42703`).
 * ⛔ Un bloc incomplet est ABSENT : le relire à moitié referait le `42703`.
 */
export function optionsLectureDepuisColonnes(presentes: ReadonlySet<string>): OptionsLectureCatalogue {
  return {
    lr: presentes.has('lr_statuts'),
    comptage: COLONNES_COMPTAGE_CATALOGUE.every((c) => presentes.has(c)),
    regl: presentes.has('regl_statuts'),
    annees: COLONNES_ANNEES_CATALOGUE.every((c) => presentes.has(c)),
  }
}

/**
 * Les six VMs zonales portent, depuis la bascule sur la couche de diffusion (story
 * `backlog-sensibilite-4`), la part de `nb_obs` qui n'est connue qu'à l'échelle de l'unité de
 * diffusion (`nb_obs_diluees`), et depuis la story 7 la part de celle-ci dont l'unité déborde de
 * la zone (`nb_obs_signalees`) et le grain le plus fin des diluées (`grain_dilue`), depuis la story
 * `backlog-diffusion-etiquette-compte` les grains des signalées (`grains_signales`, masque de bits).
 * Servies par `territoires/synthese` ; une VM qui ne les porte pas (`42703`) est lue sans elles.
 */
export const COLONNES_DILUTION_ZONALES: Readonly<Record<string, readonly string[]>> = {
  observatoire_commune: ['nb_obs_diluees', 'nb_obs_signalees', 'grain_dilue', 'grains_signales'],
  observatoire_znieff: ['nb_obs_diluees', 'nb_obs_signalees', 'grain_dilue', 'grains_signales'],
  observatoire_ens: ['nb_obs_diluees', 'nb_obs_signalees', 'grain_dilue', 'grains_signales'],
  observatoire_protection: ['nb_obs_diluees', 'nb_obs_signalees', 'grain_dilue', 'grains_signales'],
  observatoire_epci: ['nb_obs_diluees', 'nb_obs_signalees', 'grain_dilue', 'grains_signales'],
  observatoire_mailles: ['nb_obs_diluees', 'nb_obs_signalees', 'grain_dilue', 'grains_signales'],
}

/**
 * Le schéma que le CODE attend des VMs dont un lot a changé la forme. Lu par `/api/health`
 * (champ `schema_vms`, informatif, INV-005) et par la garde de schéma, qui exige que l'assertion
 * de `refresh_all_web_mv.sql` vérifie EXACTEMENT ces colonnes, et que
 * `scripts/migrate_2026-09_comptage.ts` vérifie exactement celles de ses trois VMs.
 * ⛔ Une entrée ici ne change JAMAIS `HEALTH_EXPECTED_VMS` ni le score de santé : les VMs zonales
 * y sont pour leur colonne, le champ `schema_vms` reste informatif.
 */
export const SCHEMA_ATTENDU_VMS: Readonly<Record<string, readonly string[]>> = {
  observatoire_especes_catalogue: [
    'lr_statuts',
    ...COLONNES_COMPTAGE_CATALOGUE,
    'regl_statuts',
    ...COLONNES_ANNEES_CATALOGUE,
  ],
  ...COLONNES_COMPTAGE_VMS_TAXON,
  ...COLONNES_DILUTION_ZONALES,
}

/**
 * Colonnes MANQUANTES par VM, en une requête (`/api/health`). `$1` = schéma (`DB_SCHEMA`), `$2` =
 * noms de VM, `$3` = colonnes attendues (tableaux parallèles). ⛔ `pg_attribute`, jamais
 * `information_schema.columns` (aveugle aux vues matérialisées).
 */
export const SQL_SCHEMA_VMS = `SELECT v.vm,
       to_regclass($1 || '.' || v.vm) IS NOT NULL AS existe,
       array_remove(array_agg(CASE WHEN a.attname IS NULL THEN v.col END), NULL) AS manquantes
  FROM unnest($2::text[], $3::text[]) AS v(vm, col)
  LEFT JOIN pg_attribute a
         ON a.attrelid = to_regclass($1 || '.' || v.vm) AND a.attname = v.col
        AND a.attnum > 0 AND NOT a.attisdropped
 GROUP BY v.vm`
