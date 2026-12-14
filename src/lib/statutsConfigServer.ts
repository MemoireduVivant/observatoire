// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Résolveur **SERVEUR** de `admin_config['statuts_config']` (story `backlog-statuts-s6`).
 *
 * ⚠️ **La règle d'unicité porte sur le RÉSOLVEUR, pas sur ce module** — et l'écrire autrement
 * serait une assertion non exécutable, le motif qu'INV-007 documente lui-même. Trois Server
 * Components lisent la clé brute et la donnent à `resolveStatutsConfig` (le noyau pur) parce
 * qu'ils ont déjà l'objet `adminConfig` complet en main : `/especes`, `/espece/[cd_ref]` et
 * l'écran admin. Ce qui ne doit **jamais** se dédoubler, c'est l'interprétation de la valeur —
 * un `carte?.pilule !== false` recopié à un call-site, un masque comparé à la main. Le seul
 * helper vraiment unique ici est {@link getListeLrPreferee} : lui porte le gate (AC8/D4), et
 * c'est de lui que dépend l'unicité du verdict d'INV-007.
 *
 * ⚠️ **Server-only** — importe `pool` (via `getAdminConfigForRequest`). Un Client Component
 * importe `@/lib/statutsConfig` (noyau PUR : formes, résolveur, gates, inventaire). Même
 * partition que `betaFlags` / `betaFeatures` et `perimetreRegnesCore` / `perimetreRegnes`.
 *
 * ⚠️ **Pas de cache module-level dédié**, contrairement à `perimetreRegnes` : cette clé est
 * PUBLIQUE (elle passe par `getAdminConfigForRequest`, taggé `admin-config` sur le chemin
 * sans preview), donc le
 * `revalidateTag('admin-config')` du POST admin suffit — patron `layers_config` /
 * `choropleth_default`. Ajouter un TTL ici créerait un second horizon de fraîcheur sans
 * rien résoudre.
 *
 * ⚠️ **Pas de `getStatutsConfigStored()` non plus, et c'est une CONSÉQUENCE de l'idiome
 * inversé** : `default_world` et `perimetre_regnes` ont besoin de distinguer « le tenant a
 * tout coché » de « le tenant n'a jamais rien réglé », parce que leurs deux états se
 * rendraient différemment. Ici les deux états sont **le même écran** (aucun masque = toutes
 * les cases cochées) : une lecture « brute » n'aurait aucun consommateur, donc aucune raison
 * d'exister.
 */
import { cache } from 'react'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
// Story BAS-1 (AC2, D4) — porte UNIQUE des surfaces publiques.
// ⚠️ Effet DOUBLEMENT DIFFÉRÉ : ce helper n'est appelé depuis aucune page (3 routes API et
// 2 services), donc il attend **BAS-2** ; et `statuts_config` n'est PAS dans le schéma
// preview, donc il attend aussi **BAS-5**. Ne pas chercher pourquoi « ça ne marche pas »
// après BAS-2 : c'est écrit ici.
import { getAdminConfigForRequest, estSignalDeRenduDynamique } from '@/lib/adminConfigEffective'
import { cleListeLr } from '@/lib/statutsNomenclature'
import {
  agregerInventaireStatuts,
  gateListePreferee,
  resolveStatutsConfig,
  INVENTAIRE_STATUTS_VIDE,
  type InventaireStatuts,
  type LigneInventaireStatuts,
  type MetaListeLr,
  type ResolvedStatutsConfig,
} from '@/lib/statutsConfig'

/**
 * Prédicat « cette ligne est-elle une Liste rouge ? », côté SQL.
 *
 * ⚠️ **Miroir de `isLR`** (`especeStatuts.ts`) et du fragment `LR_STATUTS_SUBQUERY` de la
 * route catalogue : `cd_type_statut LIKE 'LR%'` **OU** `regroupement_type` « rouge ». Un
 * périmètre plus étroit ferait disparaître de l'écran admin une liste que la fiche affiche —
 * l'admin ne pourrait alors ni la masquer ni la préférer, sans savoir pourquoi.
 *
 * ⛔ **Ce fragment ÉNUMÈRE, il ne SÉLECTIONNE jamais** (INV-007) : aucun `ORDER BY` sur le
 * code, aucun `LIMIT 1`, aucun `min/max(code_statut)`. La règle de sélection Liste rouge
 * reste dans `classifyStatuts` et nulle part ailleurs.
 */
export const SQL_EST_LIGNE_LR = `(upper(v.cd_type_statut) LIKE 'LR%' OR v.regroupement_type ILIKE '%rouge%')`

/**
 * Configuration RÉSOLUE — la valeur que toute surface doit consommer.
 *
 * Fail-open : `getAdminConfig` rend déjà `DEFAULT_ADMIN_CONFIG` quand la DB est
 * indisponible ; le `catch` ferme le dernier chemin (clé illisible) sur le **statu quo**.
 */
export const getStatutsConfig = cache(async (): Promise<ResolvedStatutsConfig> => {
  try {
    const config = await getAdminConfigForRequest()
    return resolveStatutsConfig((config as { statuts_config?: unknown }).statuts_config)
  } catch (erreur) {
    // ⛔ Ce `catch` ferme le chemin « clé illisible » sur le statu quo, et RIEN d'autre.
    // Depuis que la porte appelle `headers()`, il voyait aussi passer le `DynamicServerError`
    // de Next — celui qui marque la route dynamique. Avalé, il servait la config statuts par
    // défaut en se faisant passer pour un fail-open. Relevé en revue adverse le 2026-09-03.
    if (estSignalDeRenduDynamique(erreur)) throw erreur
    return resolveStatutsConfig(undefined)
  }
})

/**
 * Liste rouge préférée du tenant, **gatée** (AC8/D4 : ignorée si elle est masquée), prête à
 * partir en 3ᵉ argument de `classifyStatuts`.
 *
 * ⚠️ **C'est CE helper que consomment les call-sites, jamais `carte.listePreferee` brut** :
 * le gate est la seule chose qui empêche la sélection d'honorer une liste que l'admin a
 * déclarée invisible dans le même écran.
 */
export const getListeLrPreferee = cache(async (): Promise<string | null> => {
  return gateListePreferee(await getStatutsConfig())
})

/** Une ligne de `v_bdc_status` réduite, telle que la remonte l'inventaire. */
interface InventaireRow {
  familles: string[] | null
  listes: Array<{ cd_type_statut: string | null; cd_sig: string | null }> | null
}

/**
 * Les MEMBRES que la base de CETTE instance contient — pour que l'écran admin propose des
 * cases tirées de la base, **jamais une liste codée en dur** (AC5/AC6). Le produit est
 * générique : une base belge doit voir ses listes à elle.
 *
 * ⚠️ **Le périmètre est celui du CATALOGUE** (les espèces réellement observées), pas
 * `v_bdc_status` en entier : une base réelle y porte 31 199 taxons à statut pour 2 641 espèces
 * observées. Chiffrer sur la table brute afficherait à l'admin des volumes qu'aucun visiteur
 * ne verra jamais. Repli sur `observatoire_commune` si la VM catalogue est absente (instance
 * mdv non provisionnée), puis inventaire VIDE — l'écran dit alors « non déterminable »
 * plutôt que de casser la page admin (fail-open, patron `getRegnesPresents`).
 *
 * ⚠️ **La clé de liste est construite par `cleListeLr` en TypeScript**, à partir du couple
 * remonté en jsonb — jamais concaténée en SQL : le séparateur n'a qu'une définition.
 */
export async function getInventaireStatuts(): Promise<InventaireStatuts> {
  const meta = await getMetaListesLr()
  const projection = `
      array_agg(DISTINCT coalesce(trim(v.regroupement_type), '')) AS familles,
      jsonb_agg(DISTINCT jsonb_build_object('cd_type_statut', v.cd_type_statut, 'cd_sig', v.cd_sig))
        FILTER (WHERE ${SQL_EST_LIGNE_LR}) AS listes`
  const requetes = [
    `SELECT ${projection}
       FROM taxonomie.v_bdc_status v
       JOIN ${vm('observatoire_especes_catalogue')} c ON c.cd_ref = v.cd_ref
      GROUP BY v.cd_ref`,
    `SELECT ${projection}
       FROM taxonomie.v_bdc_status v
       JOIN (SELECT DISTINCT cd_ref FROM ${vm('observatoire_commune')}) c ON c.cd_ref = v.cd_ref
      GROUP BY v.cd_ref`,
  ]
  for (const sql of requetes) {
    try {
      const r = await pool.query<InventaireRow>(sql)
      // ⚠️ **« Absente OU VIDE », patron `coldVmFirstRows` — et l'oublier a un coût précis.**
      // Une VM catalogue CRÉÉE mais pas encore rafraîchie ne lève pas : elle rend zéro ligne.
      // Sans ce `continue`, l'inventaire se figeait sur `familles: []` + des listes toutes à
      // « 0 espèce », ce qui a trois effets muets à la fois : le garde-fou « non déterminable »
      // (qui exige les DEUX vides) ne se déclenche pas, aucun fieldset Familles n'apparaît, et
      // l'avertissement « plus aucun détail » ne peut plus jamais se lever. L'admin masque
      // alors à l'aveugle, sur un écran qui chiffre faussement son impact à zéro.
      if (r.rows.length === 0) continue
      const lignes: LigneInventaireStatuts[] = r.rows.map((row) => ({
        familles: row.familles ?? [],
        listes: (row.listes ?? []).map((l) => cleListeLr(l)),
      }))
      return agregerInventaireStatuts(lignes, meta)
    } catch {
      // VM absente / colonne manquante → on tente la source suivante.
    }
  }
  return INVENTAIRE_STATUTS_VIDE
}

/**
 * Libellé et niveau administratif de chaque Liste rouge, **lus sur la ligne** — jamais une
 * table `cd_sig → nom de région`, que S1 (AC5) et S3 interdisent et qui s'évaporerait sur
 * AuRA ou une base belge. `niveau_admin` est précisément ce qui distingue les deux
 * LRR d'une base de Picardie (« Région » vs « Ancienne région »).
 *
 * ⚠️ **Le `GROUP BY` ne porte QUE sur les expressions normalisées, et les colonnes brutes
 * passent par `min()`.** La première version y ajoutait `v.cd_type_statut, v.cd_sig` en clair,
 * ce qui **annulait** la normalisation : une base dont `cd_sig` est un `bpchar` rembourré, ou
 * dont la casse varie, rendait plusieurs lignes pour une même {@link cleListeLr}, et le
 * TypeScript gardait la **première arrivée** — c'est-à-dire le plan PostgreSQL. Un `VACUUM`
 * pouvait donc faire disparaître le `niveau_admin` d'une liste, seul discriminant entre les
 * deux LRR : l'admin cochait alors une case sans pouvoir savoir laquelle. C'est le 3ᵉ volet
 * d'INV-007 (« ce n'est pas la gravité qui ment, c'est le nom de la source ») rejoué dans
 * l'écran de réglage. `min()` est indépendant de l'ordre de lecture ; le résultat ne l'est plus.
 */
async function getMetaListesLr(): Promise<MetaListeLr[]> {
  try {
    const r = await pool.query<{
      cd_type_statut: string
      cd_sig: string | null
      libelle: string | null
      niveau: string | null
    }>(`
      SELECT min(v.cd_type_statut) AS cd_type_statut,
             min(v.cd_sig)         AS cd_sig,
             min(v.lb_type_statut) AS libelle,
             min(v.niveau_admin)   AS niveau
        FROM taxonomie.v_bdc_status v
       WHERE ${SQL_EST_LIGNE_LR}
       GROUP BY upper(trim(v.cd_type_statut)), upper(trim(coalesce(v.cd_sig, '')))`)
    const parCle = new Map<string, MetaListeLr>()
    for (const row of r.rows) {
      const cle = cleListeLr(row)
      if (parCle.has(cle)) continue
      parCle.set(cle, {
        cle,
        libelle: (row.libelle ?? '').trim() || cle,
        niveauAdmin: (row.niveau ?? '').trim() || null,
      })
    }
    return [...parCle.values()]
  } catch {
    return []
  }
}
