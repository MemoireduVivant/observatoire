// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — catalogue d'espèces GLOBAL (`/api/especes/catalogue`).
 *
 * Story 10-5 (architecture §AD2 source + C2 fallback / §AD5 endpoint / §AD8 cache).
 * Livre le catalogue **complet** (~9 543 lignes sur une base réelle) en une fois : 1 ligne par
 * `cd_ref` (taxon valide) + textes taxo + `cd_ref_{rang}` supra + `nb_obs` +
 * `nb_communes`. Consommé par l'arbre (10-7), les cards (10-6) et les filtres (10-8).
 *
 * ⚠️ AUCUN filtrage serveur (D6) : aucun query param consommé, aucun `WHERE` issu
 * d'un param HTTP. Le faceting est 100 % client-side (hook `useCatalogueEspeces`).
 * Payload = tableau JSON direct (pas de wrapper `{data}`), cohérent `/api/especes/*`.
 *
 * Multi-tenant : `vm()` partout (jamais `web.*` hardcodé).
 *
 * ── Fallback C2 (`[]` INTERDIT) ──────────────────────────────────────────────
 *   Lecture nominale : VM `observatoire_especes_catalogue` (lookup ~100 ms).
 *   Si la VM est absente (`42P01`/`42703`, instance mdv non provisionnée), on
 *   **bascule sur un live GROUP BY** sur `observatoire_commune` (parité sémantique
 *   stricte avec la VM : même CTE `base` + sous-requêtes cd_ref supra) — on ne
 *   renvoie JAMAIS `[]` (= home `/especes` vide cassée). Pattern de fallback
 *   gracieux de PREP-1 (`fetchTaxonKpi` / `buildTaxonKpiFromRangsSql`).
 *
 *   ⚠️ Ce live GROUP BY est le chemin dégradé **mdv uniquement** (petites bases,
 *   sub-seconde). Sur **une grande base, la VM est un PRÉREQUIS DE DÉPLOIEMENT** : le
 *   GROUP BY sur ~2 M lignes (~3,9 s warm, spike 10-1) est précisément la lenteur
 *   que la VM élimine. La création de la VM en prod est une action opérateur
 *   (runbook 01) ; la VM n'est PAS ajoutée à `HEALTH_EXPECTED_VMS` (logique
 *   aggregates — pas de restart-loop Coolify).
 *
 * ── Pilule Liste Rouge : UNE seule implémentation (story `backlog-statuts-c2`) ──
 *   Le SQL remonte les lignes LR CANDIDATES (`lr_statuts`), `classifyStatuts` tranche
 *   (via `lrCategorieFromBdcRows`). Avant C2 la règle vivait en trois exemplaires — VM
 *   matérialisée, fallback live, TypeScript — et les deux SQL départageaient par ordre
 *   ALPHABÉTIQUE là où le TS départage par GRAVITÉ : 111 espèces mesurées sur une base réelle
 *   voyaient la pilule de leur card contredire le badge de leur propre fiche, toujours
 *   en minorant la menace. On ne teste plus la parité — le second site n'existe plus.
 *
 * Cache : `unstable_cache` côté serveur (`revalidate` aligné sur le refresh
 * nocturne des VMs, clé stable car catalogue global sans variation) + header
 * `CACHE_AGGREGATES_ADMIN` (et NON `CACHE_AGGREGATES` : le périmètre de règnes est appliqué
 * en sortie de cache, cf. la note au `return`). Côté client, les 3 montages concurrents de
 * `useCatalogueEspeces` sur `/especes` partagent une seule requête en vol (dédoublonnage
 * module-level, story `backlog-fiches-cache-24h-dedup-catalogue`) — ce n'est PAS un cache de
 * résultat : deux visites disjointes dans le temps refont bien deux fetch.
 */
import { NextResponse } from 'next/server'
import { unstable_cache, revalidateTag } from 'next/cache'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { getRegionRefCdSig } from '@/lib/regionRef'
import { requetePorteUnPreview, getPerimetrePrevisualise } from '@/lib/adminConfigEffective'
// Story `backlog-statuts-s6` — Liste rouge préférée du tenant, DÉJÀ gatée (une liste masquée
// n'est pas honorée, AC8/D4). Elle part en 3ᵉ argument de la sélection, jamais dans le SQL.
import { getListeLrPreferee } from '@/lib/statutsConfigServer'
import { CACHE_AGGREGATES_ADMIN, entetesSelonPreview } from '@/lib/cacheHeaders'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { CATALOGUE_CACHE_TAG } from '@/lib/cacheTags'
import { getPerimetreRegnes, estPerimetreRestreint, estRegneInclus } from '@/lib/perimetreRegnes'
import { piluleLrFromBdcRows, lrParPorteeFromBdcRows } from '@/lib/especeStatuts'
import type { LigneLrCandidate } from '@/lib/especeStatuts'
// Story `backlog-filtres-especes-3` : matière des filtres de l'accueil Espèce (module pur, partagé
// avec le client).
import { anneesServiesCatalogue, statutsReglementairesDepuisLignes } from '@/lib/especes/catalogueFiltres'
import type { LigneAnneesCatalogue, LigneReglCandidate } from '@/lib/especes/catalogueFiltres'
import { toNumber } from '@/lib/taxonStatsQueries'
import {
  exprNomValide,
  colonnesLectureCatalogue,
  colonnesManquantesCatalogue,
  optionsLectureDepuisColonnes,
  COLONNES_VM_CATALOGUE_BASE,
  LECTURE_CATALOGUE_COMPLETE,
  SQL_COLONNES_VM,
} from '@/lib/especes/catalogueSql'
import type { OptionsLectureCatalogue } from '@/lib/especes/catalogueSql'
// Lot comptage — la mesure servie et le filtre de la liste vivent au point de passage unique du
// comptage distinct (garde `comptageZoneCablage.test.ts`) : cette route ne nomme ni l'un ni l'autre.
import {
  garderRepresentants,
  mesuresServiesCatalogue,
} from '@/lib/fiches/comptageObsDistinctes'
import type { LigneComptageCatalogue } from '@/lib/fiches/comptageObsDistinctes'
// Story B4 — la coupe verticale. ⛔ L'encodage a lieu DANS la fonction mise en cache (D10) :
// c'est la valeur rendue par `queryCatalogue` que `unstable_cache` mesure contre son plafond
// de 2 Mo, pas celle que le `GET` sérialise ensuite.
import {
  encoderCatalogue,
  filtrerCatalogueParRegne,
} from '@/lib/especes/catalogueCompact'
import type { CataloguePayload } from '@/lib/especes/catalogueCompact'
import {
  cdSigANommer,
  cdSigParPortee,
  construireLibellesPorteesLr,
  type NomLieuBdc,
} from '@/lib/especes/libellesPorteesLr'
import { NOMS_LIEUX_LR_SQL } from '@/lib/nomsListesLr'
import type { LibellesPorteesLr } from '@/types/espece-catalogue'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

/** Revalidate du cache serveur (24 h) — aligné sur le refresh nocturne des VMs. */
const CATALOGUE_REVALIDATE_SECONDS = 86_400

/**
 * Colonnes du payload (cohérent type `EspeceCatalogue` + API Contract 10-5). `cd_ref_sp` (repli
 * SSES→espèce, ADR-20-04) est porté par les lectures VM ; il est VOLONTAIREMENT absent du
 * `CATALOGUE_FALLBACK_SQL` (live GROUP BY) : un tenant non migré n'a pas la colonne. Sur ce chemin,
 * `cd_ref_sp` est ABSENT du payload (clé non émise, PAS `null` — cf. `mapRow`) → le client retombe
 * sur `cd_ref` (comptage historique).
 *
 * ⚠️ Lot comptage : la projection est CONSTRUITE (`colonnesLectureCatalogue`), parce que la lecture
 * d'une VM d'ancien schéma ne demande que les colonnes qu'elle porte (AC20).
 */
/**
 * Sous-requête des lignes Liste Rouge **candidates** d'un `cd_ref` (story
 * `backlog-statuts-c2`). AUCUNE sélection ici : la règle « quel code afficher »
 * vit dans `classifyStatuts` et NULLE PART ailleurs (cf. `lrCategorieFromBdcRows`).
 *
 * ⚠️ **Fragment MIROIR** de celui de `scripts/create_web_mv_especes_catalogue.sql`
 * (colonne `lr_statuts`) : les deux sont comparés à la virgule près par
 * `src/lib/__tests__/lrSelectionSourceUnique.test.ts`, parce que c'est exactement
 * là que la divergence VM ↔ live peut se réinstaller (AC3). Éditer les DEUX.
 *
 * Le prédicat reproduit `isLR` (`LIKE 'LR%'` OU `regroupement_type` « rouge »,
 * docs/sql-geonature.md) — c'est ce qui rend la pilule de carte et le badge de fiche
 * identiques par CONSTRUCTION. `cd_ref` n'est PAS un paramètre : la sous-requête
 * est corrélée à `b.cd_ref`, jamais à une entrée HTTP.
 *
 * ⚠️ **`regroupement_type` est PROJETÉ, pas seulement filtré — et c'est la moitié du
 * contrat.** Élargir le `WHERE` à `regroupement_type ILIKE '%rouge%'` sans transporter
 * la colonne est un NO-OP silencieux : la ligne remonte, puis `isLR` la REJETTE côté TS
 * (il ne voit plus qu'un `cd_type_statut` non-`LR%` et un `regroupement_type` vide), et
 * la card perd une pilule que la fiche affiche — `/identite` sélectionne, lui,
 * `regroupement_type`. Exactement la divergence d'INV-007, rentrée par la porte de la
 * projection au lieu de celle du tri. Toute colonne lue par `isLR` doit figurer ici ;
 * garde dédiée dans `lrSelectionSourceUnique.test.ts` (AC3).
 */
// INV-007 (énoncé canonique: docs/invariants/README.md)
// @invariant:INV-007
const LR_STATUTS_SUBQUERY = `(SELECT jsonb_agg(x)
       FROM (SELECT DISTINCT v.cd_type_statut, v.regroupement_type, v.cd_sig, v.code_statut, v.rq_statut, v.cd_doc
               FROM taxonomie.v_bdc_status v
              WHERE v.cd_ref = b.cd_ref
                AND (upper(v.cd_type_statut) LIKE 'LR%' OR v.regroupement_type ILIKE '%rouge%')) x)
      AS lr_statuts`

/**
 * Sous-requête des statuts **non Liste rouge** d'un `cd_ref` (story `backlog-filtres-especes-3`,
 * AC2) : le domaine exact du filtre réglementaire du territoire (même prédicat que
 * `/api/territoires/statuts`), son libellé et le code du type. Aucune sélection, aucun tri : le
 * TypeScript dédoublonne et ordonne (`statutsReglementairesDepuisLignes`).
 *
 * ⚠️ **Fragment MIROIR** de la colonne `regl_statuts` de `scripts/create_web_mv_especes_catalogue.sql`,
 * comparé par `src/lib/especes/__tests__/catalogueRegl.parite.test.ts` : le repli live d'un tenant
 * `mdv` et la VM ne doivent pas proposer deux domaines de valeurs. Éditer les DEUX.
 */
const REGL_STATUTS_SUBQUERY = `(SELECT jsonb_agg(x)
       FROM (SELECT DISTINCT v.cd_type_statut, v.label_statut
               FROM taxonomie.v_bdc_status v
              WHERE v.cd_ref = b.cd_ref
                AND v.cd_type_statut NOT LIKE 'LR%'
                AND (v.regroupement_type IS NULL OR v.regroupement_type NOT ILIKE '%rouge%')) x)
      AS regl_statuts`

/**
 * Lecture nominale — VM précalculée AVEC les lignes LR (`lr_statuts`, C2) et les colonnes du lot
 * comptage (observations distinctes, repliement). Décision : `DECISIONS_LECTURES_CATALOGUE`.
 */
const CATALOGUE_VM_SQL = `SELECT ${colonnesLectureCatalogue(LECTURE_CATALOGUE_COMPLETE)}
  FROM ${vm('observatoire_especes_catalogue')}`

/**
 * Lecture dégradée — VM d'ANCIEN SCHÉMA (`42703`). ⛔ Avant le lot comptage, cette branche
 * supposait que la colonne manquante était `lr_statuts` (« badge LR désactivé ») : un premier
 * diagnostic FAUX et refermé dès qu'une autre colonne manquait (F1). Elle introspecte désormais la
 * VM, NOMME les colonnes manquantes, et ne relit que ce qui existe.
 *
 * ⚠️ On ne lit **jamais** l'ancienne `lr_categorie` en repli : ce serait re-servir le code choisi
 * par le tri alphabétique que C2 existe pour supprimer.
 */
const catalogueVmSqlDegrade = (opts: OptionsLectureCatalogue) =>
  `SELECT ${colonnesLectureCatalogue(opts)}
  FROM ${vm('observatoire_especes_catalogue')}`

/**
 * Fallback C2 — live GROUP BY sur `observatoire_commune` (parité sémantique
 * stricte avec la VM, cf. scripts/create_web_mv_especes_catalogue.sql). Réservé
 * aux instances mdv (VM absente). Les sous-requêtes résolvent le cd_ref du taxon
 * de référence de chaque rang supra (`cd_nom = cd_ref AND id_rang = <code>`,
 * NULLIF chaîne vide → NULL → card sans bouton ; MIN(cd_ref) déterministe).
 */
const CATALOGUE_FALLBACK_SQL = `WITH base AS (
    SELECT
      cd_ref,
      -- B2 / D2 — le repli est appliqué DANS la CTE, par la même expression que les deux
      -- lectures VM : nom_complet reste lu, il cesse d'être transporté jusqu'au payload.
      -- ⛔ C'est ici la COPIE MANUELLE du SQL de la VM : l'oublier ne casse rien sur une
      -- instance qui a la VM et sert un nom vide à tout tenant mdv sans VM.
      ${exprNomValide('MAX(nom_valide)', 'MAX(nom_complet)')} AS nom_valide,
      MAX(nom_vern)    AS nom_vern,
      MAX(group1_inpn) AS group1_inpn,
      MAX(group2_inpn) AS group2_inpn,
      MAX(regne)       AS regne,
      MAX(phylum)      AS phylum,
      MAX(classe)      AS classe,
      MAX(ordre)       AS ordre,
      MAX(famille)     AS famille,
      SUM(nb_obs)::int           AS nb_obs,
      COUNT(DISTINCT insee)::int AS nb_communes,
      -- backlog-filtres-especes-3 (AC3, AC5) : mêmes bornes que la VM. Pas de version repliée :
      -- ce chemin ne replie pas les sous-espèces (il ne porte pas cd_ref_sp).
      MIN(an_obs)::int           AS premiere_annee,
      MAX(an_obs)::int           AS derniere_annee
    FROM ${vm('observatoire_commune')}
    GROUP BY cd_ref
  )
  SELECT
    b.cd_ref,
    b.nom_valide, b.nom_vern,
    b.group1_inpn, b.group2_inpn,
    b.regne, b.phylum, b.classe, b.ordre, b.famille,
    (SELECT MIN(t.cd_ref) FROM taxonomie.taxref t
       WHERE t.lb_nom = NULLIF(b.regne,'')   AND t.cd_nom = t.cd_ref AND t.id_rang = 'KD') AS cd_ref_regne,
    (SELECT MIN(t.cd_ref) FROM taxonomie.taxref t
       WHERE t.lb_nom = NULLIF(b.phylum,'')  AND t.cd_nom = t.cd_ref AND t.id_rang = 'PH') AS cd_ref_phylum,
    (SELECT MIN(t.cd_ref) FROM taxonomie.taxref t
       WHERE t.lb_nom = NULLIF(b.classe,'')  AND t.cd_nom = t.cd_ref AND t.id_rang = 'CL') AS cd_ref_classe,
    (SELECT MIN(t.cd_ref) FROM taxonomie.taxref t
       WHERE t.lb_nom = NULLIF(b.ordre,'')   AND t.cd_nom = t.cd_ref AND t.id_rang = 'OR') AS cd_ref_ordre,
    (SELECT MIN(t.cd_ref) FROM taxonomie.taxref t
       WHERE t.lb_nom = NULLIF(b.famille,'') AND t.cd_nom = t.cd_ref AND t.id_rang = 'FM') AS cd_ref_famille,
    b.nb_obs,
    b.nb_communes,
    b.premiere_annee,
    b.derniere_annee,
    -- Lignes LR candidates — fragment miroir de la VM, AUCUNE sélection.
    -- ⚠️ Plus de paramètre positionnel ici depuis backlog-statuts-c2 : la région de
    -- référence du tenant a quitté le SQL avec la sélection, elle est devenue un
    -- ARGUMENT de classifyStatuts (AC6). Rien n'est interpolé — il n'y a plus rien
    -- à interpoler.
    ${LR_STATUTS_SUBQUERY},
    -- Statuts non LR (backlog-filtres-especes-3) : fragment miroir de la VM.
    ${REGL_STATUTS_SUBQUERY}
  FROM base b`

/**
 * Ligne brute pg (les entiers peuvent arriver en string selon le driver/cast). Les colonnes du lot
 * comptage viennent de `LigneComptageCatalogue` : `undefined` = lecture qui ne les porte pas.
 */
interface CatalogueRow extends LigneComptageCatalogue, LigneAnneesCatalogue {
  cd_ref: string | number
  // Optionnel : absent sur le chemin fallback live (VM/tenant sans la colonne).
  cd_ref_sp?: string | number | null
  // B2 — le repli sur `nom_complet` est appliqué en SQL (`exprNomValide`) : la colonne
  // n'atteint plus le TypeScript, et `nom_valide` porte déjà le résultat du repli.
  nom_valide: string | null
  nom_vern: string | null
  group1_inpn: string | null
  group2_inpn: string | null
  regne: string | null
  phylum: string | null
  classe: string | null
  ordre: string | null
  famille: string | null
  cd_ref_regne: string | number | null
  cd_ref_phylum: string | number | null
  cd_ref_classe: string | number | null
  cd_ref_ordre: string | number | null
  cd_ref_famille: string | number | null
  nb_obs: string | number | null
  nb_communes: string | number | null
  // Lignes LR candidates (jsonb → tableau parsé par node-pg). `undefined` = lecture
  // NO_LR (VM sans la colonne) ; `null` = taxon sans aucune ligne LR. Les deux mènent
  // à une card sans pilule, mais pour des raisons différentes — ne pas les aplatir.
  lr_statuts?: LigneLrCandidate[] | null
  // Story `backlog-filtres-especes-3`, même discipline : `undefined` = lecture sans la colonne
  // (filtre masqué), `null` = aucun statut non LR (« Non réglementé »).
  regl_statuts?: LigneReglCandidate[] | null
}

/** cd_ref supra : `null` préservé (card sans bouton), sinon coercé en number. */
function cdRefSupra(value: string | number | null): number | null {
  if (value === null || value === undefined) return null
  const n = typeof value === 'string' ? Number(value) : value
  return Number.isFinite(n) ? n : null
}

/**
 * `regionRef` = codes `cd_sig` régionaux du tenant, **argument de la sélection LR**
 * depuis `backlog-statuts-c2` (AC6) : il ne transite plus par le SQL, ni en `$1` ni
 * — surtout pas — par interpolation. Il est déjà dans la clé du cache serveur.
 */
function mapRow(
  row: CatalogueRow,
  regionRef: readonly string[],
  listePreferee: string | null,
  replie: boolean
): EspeceCatalogue {
  // Lot comptage — la mesure servie (repliée, distincte, ou ancienne) est choisie UNE fois, au
  // point de passage unique. ⛔ `nb_obs` du payload ne lit jamais la colonne de zone en direct.
  const mesures = mesuresServiesCatalogue(row, replie)
  // UN seul passage sur les lignes candidates pour les TROIS valeurs de la pilule (S5).
  // Trois appels séparés auraient reclassé les mêmes lignes trois fois — 9 549 espèces
  // par construction de cache — et surtout ouvert trois occasions de diverger.
  const pilule = piluleLrFromBdcRows(row.lr_statuts, regionRef, listePreferee)
  // Story `backlog-filtres-especes-3` : les clés ne sont posées QUE si la lecture porte la colonne :
  // une clé absente masque le filtre (AC6), une valeur vide le ferait mentir.
  const annees = anneesServiesCatalogue(row, replie)
  return {
    cd_ref: toNumber(row.cd_ref),
    // ⚠️ INV-004 — `undefined` et `null` ne sont PAS interchangeables ici, et les aplatir
    // l'un sur l'autre est SILENCIEUX. Depuis backlog-comptage-especes-rangs-supra, `null`
    // veut dire « ce taxon n'est PAS une espèce » ; `undefined` veut dire « ce feed ne
    // porte pas la colonne » (repli gracieux sur `cd_ref`). Or `CATALOGUE_FALLBACK_SQL`
    // (live, tenant mdv sans la VM) ne SÉLECTIONNE PAS `cd_ref_sp` : le coercer en `null`
    // déclarait alors CHAQUE ligne non-espèce ⇒ catalogue à **0 espèce** et arbre du vivant
    // **vide**, sur une page par ailleurs parfaitement normale. On préserve donc l'absence
    // (la clé disparaît à la sérialisation JSON, ce qui EST le signal « colonne absente »).
    ...(row.cd_ref_sp === undefined
      ? {}
      : { cd_ref_sp: row.cd_ref_sp === null ? null : toNumber(row.cd_ref_sp) }),
    nom_valide: row.nom_valide,
    nom_vern: row.nom_vern,
    group1_inpn: row.group1_inpn,
    group2_inpn: row.group2_inpn,
    regne: row.regne,
    phylum: row.phylum,
    classe: row.classe,
    ordre: row.ordre,
    famille: row.famille,
    cd_ref_regne: cdRefSupra(row.cd_ref_regne),
    cd_ref_phylum: cdRefSupra(row.cd_ref_phylum),
    cd_ref_classe: cdRefSupra(row.cd_ref_classe),
    cd_ref_ordre: cdRefSupra(row.cd_ref_ordre),
    cd_ref_famille: cdRefSupra(row.cd_ref_famille),
    nb_obs: toNumber(mesures.nb_obs),
    nb_communes: toNumber(mesures.nb_communes),
    // ⚠️ SEUL site de calcul de la pilule LR — il n'y en a plus deux (story
    // `backlog-statuts-c2`). `lrCategorieFromBdcRows` délègue à `classifyStatuts`,
    // celui-là même qui rend le badge de la fiche : la carte et la fiche ne peuvent
    // plus se contredire, faute de second endroit où diverger. `null` couvre
    // indifféremment « taxon non évalué » et « VM sans la colonne » → card sans
    // pilule (UX §5.3), qui est le comportement honnête dans les deux cas.
    lr_categorie: pilule.categorie,
    // Story `backlog-statuts-s5` — la portée de la ligne RETENUE et le nombre de lignes LR.
    // La première rend l'`aria-label`/`title` de la pilule honnête (la portée varie d'une card à
    // l'autre : 59,2 % nationale, 30,3 % européenne, mesuré) ; le second porte le marqueur `+N`.
    lr_portee: pilule.portee,
    lr_nb_statuts: pilule.nbStatuts,
    // AC1 : chaque portée passe par `classifyStatuts`, avec la région et la préférence de la
    // pilule (INV-007) : la portée de la pilule dit, dans le filtre, le code de la pilule.
    ...(row.lr_statuts === undefined
      ? {}
      : { lr_portees: lrParPorteeFromBdcRows(row.lr_statuts, regionRef, listePreferee) }),
    ...(row.regl_statuts === undefined
      ? {}
      : { statuts_regl: statutsReglementairesDepuisLignes(row.regl_statuts) }),
    ...(annees ?? {}),
  }
}

// Noms de lieux des `cd_sig` servis (story `backlog-lr-regionale-noms-de-lieux`, AC1) : la requête
// vit dans `@/lib/nomsListesLr`, partagée avec les en-têtes des colonnes de Listes rouges du tableau
// patrimonial (story `backlog-liste-patrimoniale-colonnes-lr`, AC3). Une seule définition.

/**
 * Le dictionnaire des noms de lieux, ou `null`. ⚠️ **Lecture à côté du verdict** : elle ne
 * touche ni la projection LR ni la sélection, et un échec (base sans `bdc_statut_text`, tenant
 * `mdv`) rend le libellé générique (AC3), jamais un 500.
 */
// INV-007 (énoncé canonique: docs/invariants/README.md) : un nom de lieu ne choisit aucune ligne.
// @invariant-unchanged:INV-007
async function libellesPorteesDepuisBase(
  rows: readonly CatalogueRow[],
  regionCdSig: readonly string[]
): Promise<LibellesPorteesLr | null> {
  const sigs = cdSigParPortee(
    rows.map((r) => r.lr_statuts),
    regionCdSig
  )
  const aNommer = cdSigANommer(sigs)
  if (aNommer.length === 0) return null
  try {
    // lecture-catalogue: noms_lieux
    const res = await pool.query<NomLieuBdc>(NOMS_LIEUX_LR_SQL, [aNommer])
    return construireLibellesPorteesLr(sigs, res.rows)
  } catch (error) {
    console.error('catalogue: noms de lieux des Listes rouges illisibles, libellés génériques', (error as { code?: string } | null)?.code ?? error)
    return null
  }
}

/**
 * Lignes pg → **forme compacte** (story B4, D1/D10). Passage obligé des TROIS chemins de
 * lecture : nominal, relecture `NO_LR` (`42703`) et live `GROUP BY` (`42P01`).
 *
 * ⛔ **`mapRow` RESTE**, et ce n'est pas une inadvertance : le coût des 11 340 objets plats
 * est désormais payé **une fois par entrée de cache**, au lieu d'une fois par visiteur. C'est
 * précisément l'échange que la story achète. Le faire disparaître demanderait de recopier
 * dans l'encodeur la sélection LR de `piluleLrFromBdcRows` — c'est-à-dire de rouvrir INV-007.
 *
 * ⛔ **Un seul point d'encodage pour les trois chemins** : trois appels recopiés
 * divergeraient, et la divergence serait muette (un chemin dégradé ne s'exerce que sur le
 * tenant qui n'a pas la VM, c'est-à-dire jamais en développement).
 */
async function encoderRows(
  rows: CatalogueRow[],
  regionCdSig: readonly string[],
  listePreferee: string | null
): Promise<CataloguePayload> {
  // Lot comptage (D2, F3) — une ligne par groupe, ou le catalogue entier si le repliement est
  // incohérent. ⛔ Le filtre porte sur la LISTE ; les non-espèces restent (volume du total, T-b).
  const { lignes, replie } = garderRepresentants(rows)
  const retard = replie ? lignes.filter((l) => l.nb_obs_sp === null).length : 0
  if (retard > 0) {
    // F2 — la colonne existe, la valeur manque : repli sur la valeur de zone, jamais 0.
    console.error(`catalogue: ${retard} ligne(s) sans mesure repliée (VM en retard, F2) — repli sur le comptage de zone`)
  }
  // Noms de lieux sur les lignes SERVIES (après repliement), dans la même entrée de cache : ils
  // suivent `region_ref` et le preview comme le reste du catalogue (AC1).
  const libellesLr = await libellesPorteesDepuisBase(lignes, regionCdSig)
  return encoderCatalogue(
    lignes.map((r) => mapRow(r, regionCdSig, listePreferee, replie)),
    libellesLr
  )
}

/**
 * Dernier filet C2 — live GROUP BY sur `observatoire_commune` (toujours présente).
 * Chemin dégradé partagé : VM catalogue absente (`42P01`) OU relecture NO_LR
 * elle-même cassée (durcissement T1). Jamais `[]` cassé tant que ce live aboutit.
 */
async function queryLiveFallback(
  regionCdSig: string[],
  listePreferee: string | null
): Promise<CataloguePayload> {
  // ⛔ T-a — ce chemin garde l'ANCIEN comptage, et le dit : un chemin corrigé et un chemin qui ment
  // sans se nommer, c'est deux tenants de la même version qui affichent deux chiffres.
  console.error(
    'catalogue: fallback live GROUP BY observatoire_commune — ANCIEN comptage (rattachements de zone, ' +
      'sous-espèces non repliées) [D-CATALOGUE-FALLBACK]'
  )
  // Aucun paramètre positionnel : le SQL ne remonte que des lignes candidates, la
  // région du tenant est consommée par `classifyStatuts` dans `mapRow` (AC6).
  // lecture-catalogue: live
  const res = await pool.query<CatalogueRow>(CATALOGUE_FALLBACK_SQL)
  return await encoderRows(res.rows, regionCdSig, listePreferee)
}

/**
 * Lecture VM nominale → fallback live GROUP BY (C2) si la VM est absente.
 * Jamais `[]` par construction : si la VM existe et est vide on retourne `[]`
 * (état légitime), mais une VM absente bascule sur le live (jamais une home
 * cassée par un faux `[]`).
 */
// ⛔ **NON EXPORTÉE, et ce n'est pas un oubli.** Next interdit les exports arbitraires depuis
// un `route.ts` : `export async function queryCatalogue` fait échouer la vérification de type
// générée (`.next/types/.../route.ts`, `TS2344 OmitWithTag<…> does not satisfy '{ [x: string]: never }'`).
// La preuve d'AC06-bis — « l'encodage a lieu DANS la fonction mise en cache » — se fait donc en
// espionnant ce que `unstable_cache` reçoit (`catalogue.b4.test.ts`), ce qui est d'ailleurs la
// mesure EXACTE : c'est cette valeur-là que Next pèse contre son plafond de 2 Mo.
async function queryCatalogue(
  regionCdSig: string[],
  listePreferee: string | null
): Promise<CataloguePayload> {
  try {
    // lecture-catalogue: vm_nominale
    const res = await pool.query<CatalogueRow>(CATALOGUE_VM_SQL)
    return await encoderRows(res.rows, regionCdSig, listePreferee)
  } catch (error) {
    const code = (error as { code?: string } | null)?.code
    // ⛔ F1 / AC20 — `42703` est une VM d'ANCIEN SCHÉMA, pas une VM absente : trois cas, pas deux.
    if (code === '42703') return queryVmAncienSchema(regionCdSig, listePreferee)
    if (!code || !PG_UNDEFINED.has(code)) throw error
    // 42P01 = VM absente (instance non provisionnée) → live GROUP BY documenté.
    return queryLiveFallback(regionCdSig, listePreferee)
  }
}

/**
 * VM présente, schéma d'avant un lot (`42703`). On NOMME les colonnes manquantes — c'est le
 * diagnostic que l'opérateur lit en premier —, puis on relit la VM avec ce qu'elle porte. Même
 * repli que l'on ne rend pas un 500 en production, mais plus jamais un repli qui se tait sur sa
 * cause. `/api/health` expose le même constat (`schema_vms`), sans changer son statut (INV-005).
 */
async function queryVmAncienSchema(
  regionCdSig: string[],
  listePreferee: string | null
): Promise<CataloguePayload> {
  try {
    // lecture-catalogue: introspection
    const cols = await pool.query<{ attname: string }>(SQL_COLONNES_VM, [vm('observatoire_especes_catalogue')])
    const presentes = new Set(cols.rows.map((r) => r.attname))
    const baseManquante = COLONNES_VM_CATALOGUE_BASE.filter((c) => !presentes.has(c))
    const manquantes = colonnesManquantesCatalogue(presentes)
    console.error(
      `catalogue: VM d'ANCIEN SCHÉMA (42703), colonne(s) manquante(s) : ${manquantes.join(', ') || '(aucune — course de DDL ?)'}. ` +
        'Jouer scripts/migrate_2026-09_comptage.ts (voir refresh_all_web_mv.sql).'
    )
    if (baseManquante.length > 0) throw Object.assign(new Error('colonnes de base absentes'), { code: '42703' })
    // Chaque bloc relu tout ou rien ; un bloc absent laisse ses clés hors du payload (filtres
    // de l'accueil Espèce masqués, AC6 de backlog-filtres-especes-3).
    const opts = optionsLectureDepuisColonnes(presentes)
    // lecture-catalogue: vm_degradee
    const res = await pool.query<CatalogueRow>(catalogueVmSqlDegrade(opts))
    return await encoderRows(res.rows, regionCdSig, listePreferee)
  } catch (secondaryError) {
    // Filet (T1, backlog-robustesse-fallback-catalogue) : la relecture échoue à son tour (VM en
    // course de DROP/RECREATE, colonnes de base absentes) → live, jamais un 500.
    const secondaryCode = (secondaryError as { code?: string } | null)?.code
    console.error('catalogue: relecture de la VM d\'ancien schéma échouée, bascule live GROUP BY', secondaryCode)
    return queryLiveFallback(regionCdSig, listePreferee)
  }
}

/**
 * Cache cross-requête (clé stable, catalogue global sans variation de param).
 * `revalidate` aligné sur le refresh nocturne. Invalidable à la demande via la
 * route admin `POST /api/admin/revalidate-catalogue` (tag `especes-catalogue`),
 * à déclencher après un `REFRESH` de la VM pour éviter une staleness de 24 h.
 */
const getCatalogueCached = unstable_cache(
  // ⚠️ `listePreferee` est un ARGUMENT du cache, comme `regionCdSig` : la pastille est
  // calculée SERVEUR, donc une entrée de cache est valable pour UNE préférence. La ligne
  // `revalidateTag(CATALOGUE_CACHE_TAG)` du POST admin rend le changement immédiat ; la clé
  // le rend CORRECT même si la revalidation manquait (deux tenants, deux préférences).
  (regionCdSig: string[], listePreferee: string | null) =>
    queryCatalogue(regionCdSig, listePreferee),
  [CATALOGUE_CACHE_TAG],
  { revalidate: CATALOGUE_REVALIDATE_SECONDS, tags: [CATALOGUE_CACHE_TAG] }
)

export const GET = withSiteAccess(async function GET() {
  try {
    // Région de référence du tenant (story prep-postepic10-7) — constante par
    // instance, incluse comme argument du cache (clé stable). ⚠️ Depuis
    // `backlog-statuts-c2` elle gouverne la pilule LR sur les DEUX chemins (VM et
    // live) : la VM ne remonte plus qu'un jeu de lignes candidates, la portée LRN /
    // LRR-régionale / LRR-autre est tranchée ici. Une VM figée sur une autre région
    // n'est donc plus un état possible. Défaut neutre `[]` si non configurée.
    const regionCdSig = await getRegionRefCdSig()
    // Story `backlog-statuts-s6` (b) — la Liste rouge que ce tenant privilégie. `null` (défaut)
    // ⇒ pastille byte-identique à avant la story. ⚠️ Elle entre dans `classifyStatuts`, donc
    // elle déplace le MÊME verdict que le badge de la fiche : c'est ce qui empêche la card et
    // la fiche de diverger (INV-007).
    const listePreferee = await getListeLrPreferee()
    // ⛔ **EN PREVIEW, ON NE TOUCHE PAS AU CACHE PARTAGÉ — ni en lecture, ni en écriture.**
    // Correctif de revue adverse du 2026-09-03 (BAS-1). `region_ref` est une clé
    // PRÉVISUALISABLE (`previewAdminConfigSchema`), et `getRegionRefCdSig()` lit désormais la
    // porte : son résultat est donc, sur le chemin preview, une valeur choisie par le
    // visiteur — passée ici en **argument** de `getCatalogueCached`, c'est-à-dire dans la CLÉ
    // d'un `unstable_cache` à `revalidate` 24 h. C'est mot pour mot la variante que
    // `adminConfigEffective.ts` qualifie de « pire » : cardinalité non bornée, une entrée par
    // lien partagé, pour un usage à un seul visiteur.
    // ⚠️ Aucune des trois gardes ne pouvait le voir : la faute est **à cheval sur deux
    // modules** (la lecture ici, le cache là), et la garde AC3 de BAS-0 cherche le mot
    // « preview » DANS l'appel `unstable_cache(…)`.
    const enPreview = await requetePorteUnPreview()
    let catalogue = enPreview
      ? await queryCatalogue(regionCdSig, listePreferee)
      : await getCatalogueCached(regionCdSig, listePreferee)
    // ⛔ **Migration de forme au déploiement (B4)** : une entrée `unstable_cache` posée AVANT
    // ce déploiement (`revalidate` 24 h) sert encore le TABLEAU PLAT d'avant la story. Sans ce
    // garde, `filtrerCatalogueParRegne` ci-dessous ferait `payload.e.filter(...)` sur
    // `undefined` (un tableau n'a pas de `.e`) → 500 pour TOUT visiteur sur un tenant à
    // périmètre restreint (il en existe en service) pendant toute la fenêtre de staleness. Trouvé en
    // revue adversariale du 2026-09-20 (deux couches, indépendamment). On détecte la forme
    // périmée, on relit en frais pour CETTE requête, et on purge le tag pour que la requête
    // suivante retrouve la forme compacte sans attendre les 24 h.
    if (Array.isArray(catalogue)) {
      console.error('catalogue: entrée de cache périmée (forme tableau, pré-B4) — relecture fraîche')
      revalidateTag(CATALOGUE_CACHE_TAG, { expire: 0 })
      catalogue = await queryCatalogue(regionCdSig, listePreferee)
    }
    // Périmètre taxonomique du tenant (story backlog-perimetre-regnes-admin) — appliqué
    // APRÈS le cache, jamais dedans : le cache a une durée de vie de 24 h et sa clé ne
    // porte pas le périmètre ; l'y inclure ferait survivre le règne retiré une journée
    // entière après le décochage. Filtrer en sortie rend le réglage immédiat, et garde
    // une entrée de cache unique quel que soit le périmètre.
    //
    // Filtrage en mémoire plutôt qu'un `WHERE` : le payload est déjà chargé en entier
    // (~9,5 k lignes, faceting 100 % client-side D6) et les TROIS lectures (VM, VM
    // NO_LR, live GROUP BY) sont couvertes d'un coup — un `WHERE` aurait dû être
    // recopié dans les trois SQL, avec trois occasions de diverger.
    // backlog-admin-04b : le périmètre prévisualisé par le lien passe en argument ; la réponse est
    // alors privée (`entetesSelonPreview` plus bas) et le cache `unstable_cache` n'est pas lu.
    // INV-007 (énoncé canonique: docs/invariants/README.md) : le périmètre retire des lignées, il ne
    // déplace pas le verdict Liste rouge d'une carte.
    // @invariant-unchanged:INV-007
    const perimetre = await getPerimetreRegnes(await getPerimetrePrevisualise())
    // ⛔ **Le règne vit dans la LIGNÉE depuis B4, plus dans la ligne d'espèce** (D5). Lire
    // `e.regne` sur une ligne compacte rendrait `undefined`, et `estRegneInclus(undefined, …)`
    // rend `false` : le catalogue serait **entièrement VIDE** sur tout tenant à périmètre
    // restreint, cas réel mesuré (3 règnes en base, 1 servi). Page normale, zéro espèce,
    // aucune erreur, aucun log. `filtrerCatalogueParRegne` est le seul chemin autorisé.
    //
    // ⚠️ Le dictionnaire n'est **pas élagué** : les lignées orphelines restent (quelques
    // kilooctets). Élaguer imposerait de réindexer les 11 340 lignes, pour rien. Corollaire :
    // le dictionnaire est « les lignées de la VM », **pas** « les lignées servies » — aucun
    // consommateur ne doit l'énumérer pour bâtir un menu.
    const servi = estPerimetreRestreint(perimetre)
      ? filtrerCatalogueParRegne(catalogue, (regne) => estRegneInclus(regne, perimetre))
      : catalogue
    // ⚠️ `CACHE_AGGREGATES_ADMIN` (max-age 1 h), PAS `CACHE_AGGREGATES` (24 h) : le filtre de
    // périmètre est appliqué EN SORTIE DE CACHE juste au-dessus, précisément pour que le
    // décochage d'un règne soit immédiat, et `revalidateTag(CATALOGUE_CACHE_TAG)` poursuit le
    // même but côté serveur. Un `max-age` navigateur de 24 h annulerait les deux : le visiteur
    // déjà venu continuerait de voir le règne retiré une journée entière. Cf. la note de
    // `CACHE_AGGREGATES_ADMIN`.
    return NextResponse.json(servi, { headers: entetesSelonPreview(CACHE_AGGREGATES_ADMIN, enPreview) })
  } catch (error) {
    console.error('Erreur API especes/catalogue:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
