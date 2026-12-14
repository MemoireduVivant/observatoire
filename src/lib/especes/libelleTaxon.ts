// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * SOURCE UNIQUE du libellé d'un nœud de l'arbre du vivant — story
 * `backlog-arbre-inconnu-libelle-honnete` (AC2).
 *
 * ── Le problème, en une phrase ────────────────────────────────────────────────
 * `Anguis fragilis` — l'Orvet fragile, 3 553 observations, l'un des taxons les plus
 * observés du territoire — était rangé sous un nœud littéralement nommé « Inconnu ».
 * Avec lui les six autres squamates du territoire (Lézard vivipare, Lézard des
 * murailles, Couleuvre helvétique, Vipère péliade…).
 *
 * ⚠️ **Ce n'est PAS une lacune de données, et il n'y a rien à récupérer.** TaxRef
 * n'attribue pas de classe aux squamates parce que *Reptilia* est **paraphylétique** et
 * n'est pas un taxon valide en systématique moderne. Vérifié : zéro valeur récupérable
 * sur les cinq rangs. Le produit faisait donc la bonne chose et l'annonçait comme une
 * panne — un naturaliste lit « Inconnu » au-dessus des reptiles et en conclut que
 * l'outil ne connaît pas les reptiles. L'enjeu est la **crédibilité**, pas l'ergonomie :
 * il n'est pas bloqué, il perd confiance.
 *
 * ⛔ **Ne JAMAIS « réparer » par une table de correction taxonomique locale** (décision
 * D4). Poser `Reptilia` en classe pour les squamates serait une donnée inventée
 * localement, à maintenir sur chaque tenant, invisible dans TaxRef, et **fausse**. AuRA
 * aura exactement le même vide, parce que c'est TaxRef, pas la base. « Chordata →
 * classe non renseignée → Squamata » est l'énoncé **exact** de l'état de la nomenclature.
 *
 * ── Pourquoi le libellé se dérive du RANG, et pas du niveau ───────────────────
 * Les 7 surfaces ne partagent pas `level` : la Galaxie ne rend aucun label et ne parle
 * que par `RepresentationTooltip`, qui reçoit `rang` et l'ignore comme profondeur. `rang`
 * (« monnaie du socle ») est la seule clé présente partout. `LEVEL_TO_RANG` fait le pont
 * là où seul le niveau est disponible.
 *
 * ── Pourquoi un seul libellé générique (D5) ───────────────────────────────────
 * La distinction « rang non applicable (paraphylétique) » vs « rang réellement absent »
 * est vraie dans l'analyse et **illisible à l'écran**. Un seul libellé, dérivé du rang.
 */
import { RANG_LIBELLE, type TaxonRangSupra } from '@/lib/taxonRang'
import { translateTaxonLabel } from '@/utils/formatters'
import { nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'

/**
 * Libellé affiché quand le rang n'est pas renseigné, pour les 5 rangs supra.
 *
 * ⚠️ **Écrit à la main, PAS dérivé de `RANG_LIBELLE` par concaténation.** Un
 * `` `${RANG_LIBELLE[r]} non renseigné` `` produirait « Classe non renseigné » et
 * « Famille non renseigné » : deux fautes d'accord, sur les deux rangs les plus
 * fréquemment vides du territoire (classe = les squamates, la raison d'être de cette
 * story). Le français n'est pas concaténable ; la table l'est.
 */
export const LIBELLE_RANG_NON_RENSEIGNE: Readonly<Record<TaxonRangSupra, string>> = Object.freeze({
  regne: 'Règne non renseigné',
  phylum: 'Embranchement non renseigné',
  classe: 'Classe non renseignée',
  ordre: 'Ordre non renseigné',
  famille: 'Famille non renseignée',
})

/**
 * Repli quand le nœud est marqué mais que son rang est inconnu au runtime (appel non
 * typé, niveau hors 1..5). Neutre et grammaticalement sûr — jamais « undefined » à
 * l'écran, jamais le mot « Inconnu » de retour par la porte de derrière.
 */
const LIBELLE_RANG_ABSENT = 'Rang non renseigné'

/**
 * Libellé affichable d'un nœud de l'arbre.
 *
 * ⚠️ **`isUnknown` est un PARAMÈTRE, pas une déduction.** La tentation permanente est
 * d'écrire `name === UNKNOWN_BUCKET` ici et d'économiser l'argument. Ce serait
 * réintroduire, dans la source unique, exactement la chaîne magique que la story retire
 * (décision D3) : le drapeau est **émis** par `buildTaxoTree` à partir de la valeur
 * SOURCE du rang, seul endroit où l'on sait distinguer « rang vide » d'« un taxon qui
 * s'appelle Inconnu ». Le verrou est dans `inconnuLibelleHonnete.test.ts`.
 *
 * @param name      nom scientifique du nœud (`lb_nom`), ou le jeton d'identité du bucket
 * @param rang      rang supra du nœud — `null` pour la racine synthétique « Vivant »
 * @param isUnknown drapeau ÉMIS en amont ; jamais recalculé depuis `name`
 */
export function libelleNoeudTaxo(
  name: string,
  rang: TaxonRangSupra | null | undefined,
  isUnknown: boolean | undefined
): string {
  return libelleBucket(rang, isUnknown) ?? translateTaxonLabel(name)
}

/**
 * Le libellé du bucket **seul**, ou `null` si le nœud n'en est pas un.
 *
 * Existe pour les surfaces qui nomment le taxon par un autre chemin : l'infobulle de l'Arbre
 * (`infobulleNoeudTaxo`, qui la traduit depuis `backlog-noms-fr-2`, latin en surtitre). Deux
 * fonctions, une seule source : la table des libellés reste unique (AC2), seul le repli diffère.
 */
export function libelleBucket(
  rang: TaxonRangSupra | null | undefined,
  isUnknown: boolean | undefined
): string | null {
  if (!isUnknown) return null
  return rang ? LIBELLE_RANG_NON_RENSEIGNE[rang] ?? LIBELLE_RANG_ABSENT : LIBELLE_RANG_ABSENT
}

/**
 * Titre et surtitre de l'INFOBULLE d'un nœud de l'arbre (série `backlog-noms-fr`, story 2,
 * D2-1) : le nom français en titre, « latin · rang » en surtitre (romain : un rang supra n'est
 * jamais en italique, D-N10). Un bucket garde son libellé de rang absent ; un nom sans
 * traduction s'affiche seul, une fois (D-N1). La racine (`rang` absent) garde son nom.
 */
export function infobulleNoeudTaxo(
  name: string,
  rang: TaxonRangSupra | null | undefined,
  isUnknown: boolean | undefined
): { label: string; surtitre?: { texte: string; italique: boolean } } {
  const bucket = libelleBucket(rang, isUnknown)
  if (bucket !== null || !rang) return { label: bucket ?? name }
  const nom = nomAffichableTaxon({ rang, latin: name })
  if (nom.secondaire === null) return { label: nom.principal }
  return {
    label: nom.principal,
    surtitre: { texte: `${nom.secondaire} · ${RANG_LIBELLE[rang].toLowerCase()}`, italique: nom.italique },
  }
}

/** Ré-export local : évite d'importer `taxonRang` juste pour le libellé de rang. */
export { RANG_LIBELLE }
