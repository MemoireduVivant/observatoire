// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Builder CSV agrégé « répartition par territoire » de la surface FICHE (story 14-8, grain A figé).
 *
 * PUR : zéro React, zéro DOM, zéro store, zéro I/O (le téléchargement vit dans `DonneesTab`). Sibling
 * de `selectors.ts` — il RÉUTILISE `filterRows` (le prédicat existant) et n'en réimplémente aucun.
 *
 * GRAIN A (figé, ADR §8bis) : une ligne par `(type_territoire, code_zone)` — répartition du taxon
 * par zone administrative nommée, PAS de ventilation par espèce descendante. La source est
 * `rows` (`TerritoireBreakdownRow[]`, story 15-5) : matière Phase 1 toujours chargée (espèce ET
 * supra), `cd_ref` DÉJÀ sommé server-side. `obsFiltrables` a été écarté (go/no-go 14-8 : vide sur
 * fiche espèce + supra volumineux → CSV partiel silencieux).
 *
 * ⚠️ SPECIES-AGNOSTIC (AC4) : `rows` ne porte pas `cd_ref` (sommé) → `filterRows` n'exécute PAS les
 * axes taxo/LR/réglementaire (aucun accesseur fourni). SEULS lieu/mois/année rétrécissent le CSV —
 * un filtre « Vulnérable » sur un supra rend la répartition du taxon ENTIER, et la ligne de
 * métadonnées ne prétend pas le contraire. C'est le grain voulu (« pas de ventilation par espèce »).
 *
 * ⚠️ PAS de `ficheBaseUniverse` (qui restreint à `type_territoire === 'com'` sans lieu posé, anti
 * double-compte KPI) : on veut TOUS les types, une ligne par zone. Aucun double-compte car chaque
 * `(type, zone)` est une ligne distincte (aucune somme cross-type).
 *
 * `nom_taxon`/`cd_ref` viennent de l'IDENTITÉ fiche (constants sur chaque ligne), jamais de `rows`.
 *
 * ── LES DEUX COLONNES FINALES (série `backlog-noms-fr`, story 4, D-N12) ───────────────────────
 * `nom_taxon` est le TITRE de la fiche : le nom français d'une espèce nommée (« Citron », le latin
 * disparaît), le latin d'un taxon supra (« Aves », le français manque). La colonne mélange les deux
 * langues selon le rang ; elle reste telle quelle, à sa place (AC5 : aucune colonne existante ne
 * change de nom, de place ni de contenu). L'en-tête, lui, est le même pour tous les rangs : le nom
 * qui manque dépend du rang, une seule colonne n'en réparerait que la moitié. Deux colonnes
 * s'ajoutent donc en fin de ligne, `nom_valide` (le latin) puis `nom_francais` (en dernier, comme
 * dans tous les exports de la série), nommées par `nomAffichableTaxon` depuis `identity.taxon`.
 * Sans `taxon` au montage, elles restent vides : un nom ne se devine jamais depuis `nom_taxon`.
 */
import { escapeCsvValue } from '@/utils/dataExport'
import { formatDateDDMMYYYY } from '@/utils/formatters'
import { GENERIC_DATA_PROVIDER } from '@/lib/productIdentity'
import { nomAffichableTaxon, type TaxonANommer } from '@/lib/nomsFr/nomAffichableTaxon'
import { filterRows } from './selectors'
import type { TerritoireBreakdownRow } from './territoiresQuery'
import type { FicheFilterState } from './types'

/** Identité fiche préfixée à chaque ligne (constante) — dérivée du montage, pas des `rows`. */
export interface FicheRepartitionIdentity {
  cdRef: string
  /** Le titre de la fiche, colonne `nom_taxon` et nom du fichier : jamais touché (AC5). */
  nomTaxon: string
  /**
   * Le taxon de la fiche, pour les colonnes `nom_valide` et `nom_francais` (D-N12). Absent ⇒ deux
   * cellules vides, jamais un nom deviné.
   */
  taxon?: TaxonANommer
}

/** En-têtes figés (grain A). L'ordre EST le contrat du fichier ; les noms s'ajoutent en fin (D-N12). */
export const FICHE_REPARTITION_CSV_HEADERS = [
  'nom_taxon',
  'cd_ref',
  'type_territoire',
  'code_zone',
  'nom_zone',
  'nb_obs',
  'annee_min',
  'annee_max',
  'nom_valide',
  'nom_francais',
] as const

/** Les deux cellules finales : le latin, puis le nom français (`''` sans nom : jamais le latin deux fois). */
function cellulesNoms(taxon: TaxonANommer | undefined): [string, string] {
  if (!taxon) return ['', '']
  const nom = nomAffichableTaxon(taxon)
  return [taxon.latin, nom.secondaire === null ? '' : nom.principal]
}

interface ZoneAgg {
  type_territoire: string
  code_zone: string
  nom_zone: string
  nb_obs: number
  annee_min: number
  annee_max: number
}

/**
 * Construit le Blob CSV « répartition par territoire » de l'état filtré courant.
 *
 * @param rows    matière UNION brute (`ficheStore.rows`) — jamais `obsFiltrables`.
 * @param filters état LIVE du store fiche (brut) — `filterRows` applique lieu/mois/année.
 * @param identity `nom_taxon` + `cd_ref` de la fiche (préfixés à chaque ligne).
 * @param dataProvider fournisseur du tenant (métadonnées) — fallback neutre.
 */
export function buildFicheRepartitionCsvBlob(
  rows: TerritoireBreakdownRow[],
  filters: FicheFilterState,
  identity: FicheRepartitionIdentity,
  dataProvider: string = GENERIC_DATA_PROVIDER,
): Blob {
  // Le sélecteur EXISTANT (jamais un prédicat maison). Axes grain-ligne inertes ici (§species-agnostic).
  // comptage-source-exempt: une ligne PAR ZONE, somme bornée à une zone (exacte, D7) — jamais cross-zone
  const filtered = filterRows(rows, filters)

  const byZone = new Map<string, ZoneAgg>()
  for (const r of filtered) {
    const key = `${r.type_territoire}|${r.code_zone}`
    const cur = byZone.get(key)
    if (cur) {
      cur.nb_obs += r.nb_obs
      if (r.an_obs < cur.annee_min) cur.annee_min = r.an_obs
      if (r.an_obs > cur.annee_max) cur.annee_max = r.an_obs
    } else {
      byZone.set(key, {
        type_territoire: r.type_territoire,
        code_zone: r.code_zone,
        nom_zone: r.nom_zone,
        nb_obs: r.nb_obs,
        annee_min: r.an_obs,
        annee_max: r.an_obs,
      })
    }
  }

  const aggregated = [...byZone.values()].sort(
    (a, b) =>
      a.type_territoire.localeCompare(b.type_territoire, 'fr') ||
      a.nom_zone.localeCompare(b.nom_zone, 'fr'),
  )

  const metadata =
    `Source: ${dataProvider} | Taxon: ${identity.nomTaxon} (cd_ref ${identity.cdRef})` +
    ` | Répartition par territoire (filtres lieu/mois/année) | Exporté le ${formatDateDDMMYYYY(new Date())}`

  const [nomValide, nomFrancais] = cellulesNoms(identity.taxon)
  const lines: string[] = [
    escapeCsvValue(metadata),
    FICHE_REPARTITION_CSV_HEADERS.join(','),
    ...aggregated.map((a) =>
      [
        escapeCsvValue(identity.nomTaxon),
        escapeCsvValue(identity.cdRef),
        escapeCsvValue(a.type_territoire),
        escapeCsvValue(a.code_zone),
        escapeCsvValue(a.nom_zone),
        escapeCsvValue(a.nb_obs),
        escapeCsvValue(a.annee_min),
        escapeCsvValue(a.annee_max),
        escapeCsvValue(nomValide),
        escapeCsvValue(nomFrancais),
      ].join(','),
    ),
  ]

  return new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
}
