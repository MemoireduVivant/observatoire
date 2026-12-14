// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Résolution SERVEUR du set de `cd_ref` passant un filtre conservation (story opt-in #1,
 * voie D-B). C'est l'ENABLER manquant : en mode dégradé, le grain-ligne client n'est PAS
 * chargé → le client ne peut PAS calculer le set `cd_ref` passant `listeRouge`/`statutRegl`
 * (≠ carte 18-37 en mode servi, qui le fait côté client via `filteredCdRefs` puis
 * `?cd_refs=`). La voie serveur D-B avait été explicitement DIFFÉRÉE par 18-37 — elle est
 * livrée ici.
 *
 * Zéro duplication (Dev Notes) :
 *  - périmètre : `buildPerimetreCdRefsSql` (réemploie `buildStatsFilterClauses`) ;
 *  - statuts BDC : `buildTaxonStatutsSql` (2ᵉ passe déjà utilisée par `/statuts`) ;
 *  - classification : `classifyStatuts` (réutilisé tel quel — JAMAIS réécrit).
 *
 * Le résultat (`number[]`) est passé aux builders via `opts.cdRefs`
 * (`AND cd_ref = ANY($N::int[])`). Set vide ⇒ `ANY('{}')` ⇒ résultat vide HONNÊTE.
 */
import pool from '@/lib/db'
import {
  buildPerimetreCdRefsSql,
  buildTaxonStatutsSql,
  type StatsFilterOpts,
  type TaxonStatutRow,
} from '@/lib/taxonStatsQueries'
import { classifyStatuts, type RegionRef } from '@/lib/especeStatuts'
// Story `backlog-statuts-s6` — la préférence est lue ICI plutôt que reçue en option : ce
// service est déjà server-only (il requête `pool`), et `getListeLrPreferee` est dédupliqué
// par requête (`cache()` React). Un paramètre de plus serait un maillon de plus à oublier,
// et son oubli ferait filtrer sur un code que le badge n'affiche plus — en silence.
import { getListeLrPreferee } from '@/lib/statutsConfigServer'
import {
  cleStatutFiltrable,
  statutFiltrableMatchAny,
  CLE_SANS_STATUT_LR,
} from '@/lib/statutsNomenclature'
import type { EspeceStatutBdc } from '@/types/fiche-espece'
import type { EspeceStatutsClassed } from '@/lib/especeStatuts'

/**
 * Un `cd_ref` (déjà classé) passe-t-il le filtre conservation ? PUR — testable hors I/O.
 *
 * - `listeRouge` : **clés d'identité de statut** (`'VU'` toutes portées, `'LRN|TERFXFR|VU'`
 *   portée nommée — story `backlog-statuts-s2`) — OR intra-axe : la ligne LR retenue
 *   (`classed.lr`) doit être retenue par l'un des filtres demandés. Set vide ⇒ axe non
 *   contraint (passe).
 *   ⚠️ **Le même matcher que le client** (`statutFiltrableMatch`), et c'est le point : ce
 *   prédicat et `filterRows` répondent à la même question sur deux chemins (re-fetch serveur en
 *   mode dégradé vs filtrage client). Deux implémentations de « ce statut passe-t-il ? »
 *   divergeraient exactement comme les trois exemplaires de la sélection LR mesurés en C2 —
 *   avec, ici, le luxe supplémentaire de ne diverger QUE sur un chemin, donc de ne se voir
 *   qu'en dégradé volume.
 * - `statutRegl` : tags `protege`/`znieff` — OR intra-axe : protection présente (pour
 *   `protege`) OU déterminante ZNIEFF présente (pour `znieff`). Set vide ⇒ passe.
 * - Combinaison : AND inter-axes (miroir exact du `filterRows` client, AC5).
 */
export function statutFilterPasses(
  classed: EspeceStatutsClassed,
  listeRouge: readonly string[],
  statutRegl: readonly string[],
): boolean {
  const cleLigne =
    classed.lr === null
      ? CLE_SANS_STATUT_LR
      : cleStatutFiltrable({
          cd_type_statut: classed.lr.cd_type_statut ?? null,
          cd_sig: classed.lr.cd_sig ?? null,
          categorie: classed.lr.code,
        }) ?? CLE_SANS_STATUT_LR

  const lrPass = listeRouge.length === 0 || statutFiltrableMatchAny(listeRouge, cleLigne)

  const reglPass =
    statutRegl.length === 0 ||
    statutRegl.some(
      (tag) =>
        (tag === 'protege' && classed.protection !== null) ||
        (tag === 'znieff' && classed.determinante !== null),
    )

  return lrPass && reglPass
}

export interface ResolveStatutFilterOpts {
  /** VM source (résolue par `resolveLieuVm` — `observatoire_commune` par défaut). */
  vm: string
  /** Colonne de périmètre whitelistée (`'cd_ref'` espèce / `RANG_COL[rang]` supra). */
  whereCol: string
  /** Valeur de périmètre (`cd_ref` entier espèce / `lb_nom` supra) → `$1` positionnel. */
  whereParam: string | number | number[]
  /** Codes IUCN demandés (axe `listeRouge`). */
  listeRouge: readonly string[]
  /** Tags réglementaires demandés (axe `statutRegl`). */
  statutRegl: readonly string[]
  /** Région de référence du tenant (priorité LRR/ZDET dans `classifyStatuts`). */
  regionRef: RegionRef
  /**
   * Clauses temporel/lieu scopant le périmètre (`{ filters, lieu }`). NE doit PAS porter
   * cdRefs/groupes/taxo (appliqués à la requête principale qui intersecte).
   */
  filterOpts?: StatsFilterOpts
}

/**
 * Résout le set de `cd_ref` (du périmètre) passant `listeRouge`/`statutRegl`. Appelée
 * UNIQUEMENT quand au moins un de ces deux axes est posé (sinon aucune clause `cd_refs`).
 *
 * Deux requêtes : (1) `cd_ref` distincts du périmètre (temporel/lieu honorés) ;
 * (2) leurs statuts BDC en un aller-retour (`= ANY`). Classification en JS, set passant
 * retourné. Périmètre vide ⇒ `[]` (la requête principale renverra un résultat vide cohérent).
 */
export async function resolveStatutFilterCdRefs(opts: ResolveStatutFilterOpts): Promise<number[]> {
  const { vm, whereCol, whereParam, listeRouge, statutRegl, regionRef, filterOpts } = opts

  const perim = buildPerimetreCdRefsSql(vm, whereCol, filterOpts)
  const perimResult = await pool.query<{ cd_ref: number }>(perim.sql, [whereParam, ...perim.extraParams])
  const candidates = perimResult.rows.map((r) => Number(r.cd_ref))
  if (candidates.length === 0) return []

  const statutsResult = await pool.query<TaxonStatutRow>(buildTaxonStatutsSql(), [candidates])

  // Regroupe les statuts par cd_ref (même pattern que composeTaxonStatutsCube).
  const statutsParEspece = new Map<number, EspeceStatutBdc[]>()
  for (const row of statutsResult.rows) {
    const { cd_ref, ...statut } = row
    const liste = statutsParEspece.get(cd_ref)
    if (liste) liste.push(statut)
    else statutsParEspece.set(cd_ref, [statut])
  }

  const listePreferee = await getListeLrPreferee()
  const passing: number[] = []
  for (const cdRef of candidates) {
    const classed = classifyStatuts(statutsParEspece.get(cdRef) ?? [], regionRef, listePreferee)
    if (statutFilterPasses(classed, listeRouge, statutRegl)) passing.push(cdRef)
  }
  return passing
}
