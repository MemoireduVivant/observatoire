// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Ce que la **pastille Liste rouge des cards** `/especes` montre — SSR-hint résolu serveur
 * (story `backlog-statuts-s6`, réglage (a) + ligne d'en-tête).
 *
 * ⚠️ **Pourquoi un objet à deux champs, et pas deux props.** Les deux réponses viennent de la
 * MÊME clé (`statuts_config.carte`) et se rendent au MÊME endroit : `Zone5Especes` éteint la
 * pastille **et** la phrase qui la nomme d'un seul test. Les séparer ferait deux props à
 * oublier au lieu d'une — et le premier oubli laisserait une phrase d'en-tête expliquant une
 * pastille que plus personne n'affiche : un titre au-dessus du vide, ce que la doctrine du
 * projet interdit (`isCouchesPanelVisible`).
 *
 * ⚠️ **Aucun `pool` ici** : ce module est consommé par un Client Component. La résolution vit
 * dans `statutsConfigServer.ts` (`getStatutsConfig`), le calcul de la portée dans
 * `statutsNomenclature.ts` (`porteeDeCleListeLr`).
 */
import type { PorteeLr } from './statutsNomenclature'

export interface StatutsCarte {
  /** La pastille est-elle servie ? Défaut `true` (statu quo). */
  pilule: boolean
  /**
   * Portée de la Liste rouge **préférée** du tenant, déjà gatée — `null` = aucune préférence.
   *
   * ⚠️ **Une PORTÉE ici, alors que la clé stocke une LISTE** : la ligne d'en-tête doit
   * s'écrire en français (« Liste rouge mondiale en priorité ; sinon… »), et le seul libellé
   * honnête d'une liste sans lire la base est celui de sa portée. Le `cd_sig` n'est jamais
   * traduit en nom de région — c'est ce que S1 (AC5) et S3 interdisent, et qui s'évaporerait
   * sur AuRA ou une base belge.
   */
  porteePreferee: PorteeLr | null
}

/** Défaut = statu quo strict : pastille allumée, aucune préférence. */
export const STATUTS_CARTE_DEFAUT: StatutsCarte = { pilule: true, porteePreferee: null }
