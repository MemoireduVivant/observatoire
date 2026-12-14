// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Colonnes de Listes rouges du tableau des espèces patrimoniales (story
 * `backlog-liste-patrimoniale-colonnes-lr`).
 *
 * L'administrateur affiche une à trois Listes rouges côte à côte (régionale, nationale…), après la
 * colonne « Statut LR ». **Une colonne n'arbitre rien** (D-LR1) : elle montre ce que dit SA liste,
 * lu dans `SpeciesData.lrParListe`. La liste qui compte (badge « Statut LR », tri par défaut,
 * filtre, compteurs, appartenance) reste le réglage d'instance `statuts_config.carte.liste_preferee`.
 *
 * Le réglage vit dans l'item `listePatrimoniale` de `stats_config` (`colonnes_lr`, R2) :
 * inclusion ORDONNÉE sur un ensemble ouvert (R3). Une liste apparue après l'enregistrement
 * n'apparaît pas toute seule, c'est voulu : une colonne est un ajout délibéré, et l'absence est le
 * statu quo (zéro colonne de plus).
 *
 * ⛔ Module PUR, client comme serveur : ni `pool`, ni React.
 */
import { estCleListeLr, parseCleListeLr, porteeDeCleListeLr } from './statutsNomenclature'
import { libelleRegion, type NomLieuBdc } from './especes/libellesPorteesLr'

/** La seule stat qui porte le réglage. Ailleurs, le schéma refuse le champ (422). */
export const CLE_STAT_COLONNES_LR = 'listePatrimoniale'

/** Trois colonnes au plus : au-delà, le tableau ne tient plus à l'écran. */
export const MAX_COLONNES_LR = 3

/** Ce qu'une cellule dit quand l'espèce n'a pas de ligne dans la liste. Une cellule n'est jamais vide. */
export const PAS_SUR_CETTE_LISTE = 'Pas sur cette liste'

/** Une colonne prête à rendre : sa clé (`'LRN|TERFXFR'`) et son en-tête, résolu côté serveur. */
export interface ColonneLr {
  cle: string
  libelle: string
}

/** Clé de liste normalisée (rognée, majuscules), la forme qu'indexe `lrParListe`. */
export function normaliserCleColonneLr(cle: string): string {
  return cle.trim().toLocaleUpperCase('fr-FR')
}

/**
 * Les clés réglées, dans l'ordre, normalisées, sans doublon, trois au plus. `[]` sans réglage.
 *
 * Lit l'item `listePatrimoniale` de `stats_config` et lui seul : un champ porté par une autre stat
 * (écriture hors API) est ignoré. Une clé malformée est ignorée, jamais réparée.
 */
export function resolveColonnesLr(statsConfig: unknown): string[] {
  if (!Array.isArray(statsConfig)) return []
  const item = statsConfig.find(
    (s): s is { colonnes_lr?: unknown } =>
      typeof s === 'object' && s !== null && (s as { key?: unknown }).key === CLE_STAT_COLONNES_LR
  )
  const brut = item?.colonnes_lr
  if (!Array.isArray(brut)) return []
  const out: string[] = []
  for (const v of brut) {
    if (typeof v !== 'string') continue
    const cle = normaliserCleColonneLr(v)
    if (!estCleListeLr(cle) || out.includes(cle)) continue
    out.push(cle)
    if (out.length === MAX_COLONNES_LR) break
  }
  return out
}

/**
 * `cd_sig → nom de lieu`, pour les seuls codes qui portent UN nom. Deux noms pour un code, et on
 * ne choisit pas : l'en-tête retombe sur son repli.
 */
export function nomsLieuxUniquesParSig(lignes: ReadonlyArray<NomLieuBdc>): Record<string, string> {
  const noms = new Map<string, Set<string>>()
  for (const l of lignes) {
    const sig = (l.cd_sig ?? '').trim().toUpperCase()
    const nom = (l.lb_adm_tr ?? '').trim()
    if (!sig || !nom) continue
    const s = noms.get(sig) ?? new Set<string>()
    s.add(nom)
    noms.set(sig, s)
  }
  const out: Record<string, string> = {}
  for (const [sig, s] of noms) if (s.size === 1) out[sig] = [...s][0]
  return out
}

/**
 * L'en-tête d'une colonne : « Liste rouge » suivi du nom de lieu lu en base, verbatim (D2 de la
 * story « noms de lieux »). Replis, dans l'ordre : une région sans nom se dit « Région 32 »
 * (`libelleRegion`) ; une autre liste, le libellé de son type lu en base (`lb_type_statut`) ; rien
 * en base, « Liste rouge ».
 *
 * ⛔ Ni `INSEER`, ni aucun `cd_sig`, ni aucun `cd_type_statut` ne sort d'ici.
 *
 * @param lieux `cd_sig → lb_adm_tr` (bdc_statut_text), clés en majuscules
 * @param types `cd_type_statut → lb_type_statut` (bdc_statut_type), clés en majuscules
 */
export function libelleColonneLr(
  cle: string,
  lieux: Readonly<Record<string, string>>,
  types: Readonly<Record<string, string>>
): string {
  const liste = parseCleListeLr(cle)
  if (liste === null) return 'Liste rouge'
  const nom = lieux[liste.cd_sig]
  if (nom) return `Liste rouge ${nom}`
  const portee = porteeDeCleListeLr(cle)
  if ((portee === 'regionale-courante' || portee === 'regionale-autre') && /^INSEER\d+$/.test(liste.cd_sig)) {
    return `Liste rouge ${libelleRegion(liste.cd_sig, null)}`
  }
  const type = types[liste.cd_type_statut]?.trim()
  return type || 'Liste rouge'
}
