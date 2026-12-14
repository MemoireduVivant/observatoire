// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les Listes rouges régionales que la base du tenant porte (story
 * `backlog-lr-regionale-noms-de-lieux`, lot B, AC9) : ce que la carte « Listes rouges »
 * laisse choisir, et ce que l'écriture de `region_ref` accepte. Une seule source pour les deux :
 * une région choisissable est une région acceptée.
 *
 * Story `backlog-lr-region-ref-liste-complete` : la carte montre aussi, grisées, les LRR que TaxRef
 * porte mais que la base n'a pas activées (`getRegionsLrNonActivees`). Montrées, jamais
 * choisissables ni acceptées : sans ligne dans `v_bdc_status`, elles ne changeraient rien au site.
 *
 * ⛔ Jamais une région devinée (D4) : ni depuis les observations, ni depuis `ref_geo`. La base dit
 * quelles LRR existent, l'admin choisit.
 *
 * Module SERVEUR (`pool`). La mise en mots vit dans `src/app/admin/especes/regionRefAdmin.ts`,
 * qui n'en importe que le type.
 */
import pool from '@/lib/db'

/** Une Liste rouge régionale présente dans la base du tenant. */
export interface RegionLrPresente {
  /** `cd_sig` normalisé (trim, majuscules). */
  cd_sig: string
  /** `lb_adm_tr` de `bdc_statut_text`, `null` si la base ne le porte pas. */
  nom: string | null
  /** `niveau_admin` (« Région », « Ancienne région »). */
  niveau: string | null
  /** Taxons évalués par cette liste, dans toute la base (TaxRef), pas seulement les observés. */
  nbTaxons: number
}

/** Un exécuteur de requête : le pool, ou le client de la transaction d'un lot. */
interface Executeur {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>
}

/** Prédicat d'une ligne de Liste rouge régionale de `v_bdc_status` (celle que le site lit). */
const SQL_EST_LRR = `upper(trim(v.cd_type_statut)) LIKE 'LRR%'`

/**
 * L'inventaire : chaque LRR portée par au moins un taxon de `v_bdc_status` (la vue filtre déjà
 * `enable`), son nom et son niveau (`bdc_statut_text`), le nombre de taxons qu'elle évalue dans
 * TaxRef. Mesuré sur la base de biodivhdf le 2026-10-07 : 2 lignes, ~1 s avec le tunnel.
 */
const SQL_REGIONS_LR = `SELECT r.cd_sig, r.nb_taxons, n.lb_adm_tr AS nom, n.niveau_admin AS niveau
  FROM (SELECT upper(trim(v.cd_sig)) AS cd_sig, count(DISTINCT v.cd_ref)::int AS nb_taxons
          FROM taxonomie.v_bdc_status v
         WHERE ${SQL_EST_LRR} AND nullif(trim(v.cd_sig), '') IS NOT NULL
         GROUP BY 1) r
  LEFT JOIN LATERAL (
        SELECT t.lb_adm_tr, t.niveau_admin
          FROM taxonomie.bdc_statut_text t
         WHERE upper(trim(t.cd_sig)) = r.cd_sig AND t.enable = true
         ORDER BY t.lb_adm_tr NULLS LAST
         LIMIT 1) n ON true
 ORDER BY n.lb_adm_tr NULLS LAST, r.cd_sig`

/**
 * Les LRR de TaxRef (`bdc_statut_text`, quel que soit `enable`) qu'aucun taxon de `v_bdc_status`
 * ne porte : celles que la base n'a pas activées. Le compte suit la même unité que l'inventaire
 * (`cd_ref` distincts), par `bdc_statut_taxons` (la table plate `bdc_statut` est vide sur les bases
 * récentes). La différence vit en SQL : la fonction ne dépend pas de `getRegionsLrPresentes`.
 * Mesuré sur une base réelle le 2026-10-13 : 25 lignes, ~280 ms avec le tunnel.
 */
const SQL_LRR_NON_ACTIVEES = `SELECT r.cd_sig, r.nb_taxons, r.nom, r.niveau
  FROM (SELECT upper(trim(t.cd_sig)) AS cd_sig, min(t.lb_adm_tr) AS nom, min(t.niveau_admin) AS niveau,
               count(DISTINCT st.cd_ref)::int AS nb_taxons
          FROM taxonomie.bdc_statut_text t
          LEFT JOIN taxonomie.bdc_statut_cor_text_values cv ON cv.id_text = t.id_text
          LEFT JOIN taxonomie.bdc_statut_taxons st ON st.id_value_text = cv.id_value_text
         WHERE upper(trim(t.cd_type_statut)) LIKE 'LRR%' AND nullif(trim(t.cd_sig), '') IS NOT NULL
         GROUP BY 1) r
 WHERE NOT EXISTS (SELECT 1 FROM taxonomie.v_bdc_status v
                    WHERE ${SQL_EST_LRR} AND upper(trim(v.cd_sig)) = r.cd_sig)
 ORDER BY r.nom NULLS LAST, r.cd_sig`

/** Les codes de `$1` qui sont des LRR de la base. ⛔ Les codes en paramètre, jamais dans la chaîne. */
const SQL_LRR_CONNUES = `SELECT DISTINCT upper(trim(v.cd_sig)) AS cd_sig
  FROM taxonomie.v_bdc_status v
 WHERE ${SQL_EST_LRR} AND upper(trim(v.cd_sig)) = ANY($1::text[])`

interface LigneRegion {
  cd_sig: string
  nb_taxons: number
  nom: string | null
  niveau: string | null
}

const versRegion = (row: LigneRegion): RegionLrPresente => ({
  cd_sig: row.cd_sig,
  nom: row.nom?.trim() || null,
  niveau: row.niveau?.trim() || null,
  nbTaxons: Number(row.nb_taxons) || 0,
})

/**
 * Les régions à proposer, ou `null` : base illisible (statuts absents, tenant `mdv` sans
 * référentiel). L'écran le dit, il n'invente pas de liste.
 */
export async function getRegionsLrPresentes(): Promise<RegionLrPresente[] | null> {
  try {
    const r = await pool.query<LigneRegion>(SQL_REGIONS_LR)
    return r.rows.map(versRegion)
  } catch (e) {
    console.error('[region_ref] inventaire des Listes rouges régionales illisible:', (e as { code?: string } | null)?.code ?? e)
    return null
  }
}

/**
 * Les LRR que TaxRef porte et que la base n'a pas activées, ou `null` si illisible. La carte les
 * montre grisées ; illisibles, elle retombe sur les seules activées, sans le dire à l'admin (le
 * journal le dit).
 */
export async function getRegionsLrNonActivees(): Promise<RegionLrPresente[] | null> {
  try {
    const r = await pool.query<LigneRegion>(SQL_LRR_NON_ACTIVEES)
    return r.rows.map(versRegion)
  } catch (e) {
    console.error('[region_ref] inventaire des Listes rouges régionales non activées illisible:', (e as { code?: string } | null)?.code ?? e)
    return null
  }
}

/**
 * Les codes de `cdSig` (normalisés) qui ne sont PAS des LRR de la base. ⚠️ Lève si la base ne
 * répond pas : c'est une garde d'écriture, l'appelant refuse (son échec est bruyant).
 */
export async function regionsInconnues(exec: Executeur, cdSig: readonly string[]): Promise<string[]> {
  const voulues = [...new Set(cdSig.map((c) => c.trim().toUpperCase()).filter((c) => c !== ''))]
  if (voulues.length === 0) return []
  const r = await exec.query(SQL_LRR_CONNUES, [voulues])
  const connues = new Set((r.rows as { cd_sig: string }[]).map((x) => x.cd_sig))
  return voulues.filter((c) => !connues.has(c))
}
