// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Noms des Listes rouges, lus en base (stories `backlog-lr-regionale-noms-de-lieux` et
 * `backlog-liste-patrimoniale-colonnes-lr`, AC3).
 *
 * ⚠️ **Une seule requête de noms de lieux** : {@link NOMS_LIEUX_LR_SQL} sert la route du catalogue
 * (filtre de l'accueil Espèce) et les en-têtes des colonnes du tableau patrimonial. Le nom vit dans
 * `taxonomie.bdc_statut_text.lb_adm_tr`, la seule table qui le porte (ni `v_bdc_status`, ni
 * `bdc_statut`).
 *
 * ⛔ **Aucun `unstable_cache` ici** : les clés à nommer viennent de `stats_config`, que le bac à
 * sable prévisualise. Une clé de cache partagé qui en dépendrait servirait le réglage d'un visiteur
 * aux suivants (en-tête de `adminConfigEffective.ts`). Deux petites requêtes paramétrées, et
 * seulement quand des colonnes sont réglées.
 *
 * Server-only (`pool`).
 */
import pool from '@/lib/db'
import { cleListeLr, parseCleListeLr } from './statutsNomenclature'
import { libelleColonneLr, nomsLieuxUniquesParSig, resolveColonnesLr, type ColonneLr } from './colonnesLr'
import type { NomLieuBdc } from './especes/libellesPorteesLr'

/**
 * Noms de lieux des `cd_sig` donnés en `$1`. `enable` comme la vue : un texte désactivé ne nomme
 * rien de ce qui est servi. ⛔ Les codes passent en `$1`, jamais dans la chaîne.
 */
export const NOMS_LIEUX_LR_SQL = `SELECT DISTINCT upper(trim(t.cd_sig)) AS cd_sig, t.lb_adm_tr
  FROM taxonomie.bdc_statut_text t
 WHERE upper(trim(t.cd_sig)) = ANY($1::text[])
   AND t.enable = true`

/** Libellé de chaque type de liste donné en `$1` (« Liste rouge nationale »), repli d'en-tête. */
export const LIBELLES_TYPES_LR_SQL = `SELECT upper(trim(t.cd_type_statut)) AS cd_type_statut, min(t.lb_type_statut) AS lb_type_statut
  FROM taxonomie.bdc_statut_type t
 WHERE upper(trim(t.cd_type_statut)) = ANY($1::text[])
 GROUP BY 1`

/**
 * Les listes (`cd_type_statut`, `cd_sig`) que la base porte, parmi les types donnés en `$1` : un
 * texte ACTIVÉ suffit, comme pour `v_bdc_status`. Sert R4 (une colonne sur une liste absente de la
 * base est ignorée à l'écran).
 */
export const LISTES_PRESENTES_SQL = `SELECT DISTINCT upper(trim(t.cd_type_statut)) AS cd_type_statut, upper(trim(t.cd_sig)) AS cd_sig
  FROM taxonomie.bdc_statut_text t
 WHERE upper(trim(t.cd_type_statut)) = ANY($1::text[])
   AND t.enable = true`

/**
 * Lit une table de référence ; une base qui ne la porte pas (tenant `mdv`) rend `null`, jamais un
 * 500. L'appelant décide du repli.
 */
async function lire<R>(sql: string, codes: string[], quoi: string): Promise<R[] | null> {
  if (codes.length === 0) return []
  try {
    const res = await pool.query<R & Record<string, unknown>>(sql, [codes])
    return res.rows
  } catch (error) {
    console.error(`colonnes Liste rouge : ${quoi} illisibles, repli`, (error as { code?: string } | null)?.code ?? error)
    return null
  }
}

/**
 * Le nom de chaque liste donnée (`'LRN|TERFXFR'` → « Liste rouge France métropolitaine »), lu en
 * base, avec les replis de {@link libelleColonneLr}. Clé malformée : ignorée. Liste vide : aucune
 * requête. Sert les en-têtes du tableau et l'écran admin, qui nomme les listes de la même façon.
 */
export async function nommerListesLr(cles: readonly string[]): Promise<Record<string, string>> {
  const listes = cles.map((c) => ({ cle: c, l: parseCleListeLr(c) })).filter((x) => x.l !== null)
  if (listes.length === 0) return {}
  const sigs = [...new Set(listes.map((x) => x.l!.cd_sig).filter((s) => s !== ''))].sort()
  const types = [...new Set(listes.map((x) => x.l!.cd_type_statut))].sort()
  const [lignesLieux, lignesTypes] = await Promise.all([
    lire<NomLieuBdc>(NOMS_LIEUX_LR_SQL, sigs, 'noms de lieux'),
    lire<{ cd_type_statut: string; lb_type_statut: string | null }>(LIBELLES_TYPES_LR_SQL, types, 'libellés de types'),
  ])
  const lieux = nomsLieuxUniquesParSig(lignesLieux ?? [])
  const libellesTypes: Record<string, string> = {}
  for (const t of lignesTypes ?? []) {
    const l = (t.lb_type_statut ?? '').trim()
    if (l) libellesTypes[t.cd_type_statut] = l
  }
  const out: Record<string, string> = {}
  for (const { cle } of listes) out[cle] = libelleColonneLr(cle, lieux, libellesTypes)
  return out
}

/**
 * Les colonnes réglées dans `stats_config`, avec leur en-tête, dans l'ordre. `[]` sans réglage, et
 * alors aucune requête. ⛔ La seule résolution : l'écran et l'export lisent ce qu'elle rend (AC7).
 */
export async function resoudreColonnesLr(statsConfig: unknown): Promise<ColonneLr[]> {
  const cles = resolveColonnesLr(statsConfig)
  if (cles.length === 0) return []
  const types = [...new Set(cles.map((c) => parseCleListeLr(c)?.cd_type_statut).filter((t): t is string => !!t))].sort()
  const [noms, presentes] = await Promise.all([
    nommerListesLr(cles),
    lire<{ cd_type_statut: string; cd_sig: string | null }>(LISTES_PRESENTES_SQL, types, 'listes présentes'),
  ])
  // R4 : une liste que la base ne porte plus n'a pas de colonne (jamais une réparation du réglage,
  // l'admin la montre « absente de la base »). Table illisible : on ne retire rien.
  const enBase = presentes === null ? null : new Set(presentes.map((l) => cleListeLr(l)))
  return cles.filter((cle) => enBase === null || enBase.has(cle)).map((cle) => ({ cle, libelle: noms[cle] }))
}
