// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * SOURCE UNIQUE de la chaîne de rangs affichée pour un taxon — story
 * `backlog-rangs-taxo-compaction-trou-mobile` (D-B1-1, D-B1-3).
 *
 * ── La règle, énoncée une fois ────────────────────────────────────────────────
 * **Aucun rang taxonomique n'est présumé renseigné. La chaîne affichée est celle des
 * rangs effectivement renseignés dans le référentiel, dans l'ordre, et l'absence d'un
 * rang est un raccourci de la chaîne, jamais un nœud vide, jamais un libellé de
 * substitution.**
 *
 * Une orchidée : `Plantae > Equisetopsida > Asparagales > Orchidaceae`, sans phylum.
 * Une algue rouge garde le sien : `Plantae > Rhodophyta > Florideophyceae > …`.
 *
 * ── Pourquoi un résolveur, et pas un `if` ─────────────────────────────────────
 * ⛔ **Le trou n'est pas une propriété du référentiel, c'est une propriété du couple
 * (règne, rang), et il se déplace.** Mesuré sur TaxRef le 2026-09-13 : chez Plantae le
 * phylum manque à 89,2 %, chez Fungi il est plein à 100 % et c'est la **classe** qui
 * manque à 26,6 %, chez Archaea c'est la **famille** (60,6 % de complétude).
 *
 * Un correctif « sauter le phylum » a été acté un tour plus tôt dans le cadrage de ce
 * lot, et il est **faux** : chez Fungi il écarterait un rang plein et conserverait un
 * rang troué, soit l'inverse exact de l'intention. Il n'était pas insuffisant, il était
 * faux dans son principe.
 *
 * ⇒ D'où D-B1-2 corollaire 1 : **aucun nom de rang ni de règne ne figure dans une
 * condition de ce module.** Un `if (rang === 'phylum')` violerait la règle *même si le
 * résultat est bon aujourd'hui* — c'est la forme qui garantit la propriété, pas le
 * comportement observé sur la branche qu'on a testée. La garde est statique
 * (`src/lib/__tests__/rangsCompactionCablage.test.ts`), pas le compilateur.
 *
 * ── Pourquoi une règle par règne avec seuil a été écartée ─────────────────────
 * Un seuil à 90 % supprimerait la classe pour **tout** le règne Fungi (73,4 %) : 28 297
 * champignons qui ont une vraie classe la perdraient, pour corriger l'affichage des
 * 10 236 qui n'en ont pas. ⛔ Le coût d'un seuil par règne dépend de l'endroit où le
 * pourcentage tombe, et rien dans la règle ne le signale.
 *
 * ── Ce que ce module ne promet pas (D-B1-4) ───────────────────────────────────
 * ⚠️ Il ne rend pas les branches **comparables**. Un arbre Fungi aura structurellement
 * moins de niveaux qu'un arbre Animalia, et ce n'est pas un défaut d'affichage, c'est
 * l'état du savoir. Conséquence visible, mesurée : les enfants directs de « Plantes »
 * sont quatre phylums d'algues **et** une classe (`Equisetopsida`, 89 % de la branche).
 * Le remède est d'**étiqueter le rang sur le nœud**, jamais d'homogénéiser — d'où le
 * `rang` porté par chaque segment ci-dessous.
 *
 * Module **pur** : aucun `pool`, aucun `process.env`, aucun React. Consommé par l'arbre
 * du vivant (client) comme par les fils d'Ariane.
 */
import { TAXON_RANGS_SUPRA, type TaxonRangSupra } from '@/lib/taxonRang'

/** Les cinq valeurs brutes de rang d'un taxon, telles que la source les porte. */
export type SourceRangs = Partial<Record<TaxonRangSupra, string | null | undefined>>

/** Un maillon de la chaîne : un rang **renseigné** et le nom qu'il porte. */
export interface SegmentLignee {
  rang: TaxonRangSupra
  nom: string
}

/**
 * Un rang est « vide » quand la source ne porte aucune valeur exploitable.
 *
 * ⚠️ **La chaîne vide compte, et c'est le cœur du sujet.** En base les rangs manquants
 * sont des `''`, pas des `NULL` (la VM catalogue ne passe pas de `NULLIF`). Un prédicat
 * qui ne testerait que la nullité (`??`, `== null`, `isNil`) laisserait passer `''`
 * comme un nom de taxon valide : le nœud s'appellerait `''`, en silence. Le prédicat est
 * nommé et partagé précisément pour qu'aucun site n'ait à re-décider de ça.
 *
 * ⛔ Il teste `.trim()`, mais le nom RENDU reste la valeur source : on écarte, on ne
 * réécrit pas (D-B1-3 — « on compacte, on ne remplace jamais »).
 */
export function estRangVide(valeur: string | null | undefined): boolean {
  return valeur === null || valeur === undefined || valeur.trim() === ''
}

/**
 * La chaîne ordonnée des rangs **renseignés** d'un taxon — le seul endroit qui décide.
 *
 * ⛔ **On compacte, on ne remplace jamais.** Pas de `COALESCE(phylum, classe)`, qui
 * produirait un nœud étiqueté « embranchement » portant une classe : faux, et cohérent,
 * donc invisible. Chaque segment porte le rang **réel** de sa valeur, ce qui est aussi
 * ce qui permet à l'arbre de garder un `level` juste alors que sa profondeur de vue,
 * elle, se raccourcit.
 *
 * ⛔ **Un rang absent n'est jamais un regroupement** (D-B1-2 corollaire 3). Deux taxons
 * sans classe ne partagent pas une classe : chez Fungi cela fabriquerait un agrégat
 * artificiel d'un quart du règne. Ici cela découle de la forme — un rang vide ne produit
 * simplement aucun segment, donc aucune clé de regroupement.
 *
 * La sortie est `TAXON_RANGS_SUPRA` filtrée, jamais une liste écrite à la main : l'ordre
 * et la composition suivent la whitelist, et un rang qu'on lui retirerait disparaîtrait
 * d'ici sans qu'on touche à ce fichier.
 */
export function ligneeRangsRenseignes(source: SourceRangs): SegmentLignee[] {
  const segments: SegmentLignee[] = []
  for (const rang of TAXON_RANGS_SUPRA) {
    const valeur = source[rang]
    if (estRangVide(valeur)) continue
    segments.push({ rang, nom: valeur as string })
  }
  return segments
}

/**
 * Les seuls NOMS de la chaîne — commodité de lecture pour les call-sites qui n'ont pas
 * besoin du rang (construction de clés de chemin, comparaison de lignées).
 *
 * ⚠️ **Dérivé de `ligneeRangsRenseignes`, jamais recalculé.** Une seconde traversée des
 * cinq colonnes serait une seconde règle de nommage : deux call-sites qui ne s'accordent
 * pas sur « ce rang manque-t-il ? » produisent des clés décalées d'un cran, donc un
 * dépliage sans effet — zéro erreur, zéro test rouge.
 */
export function nomsLigneeRangs(source: SourceRangs): string[] {
  return ligneeRangsRenseignes(source).map((seg) => seg.nom)
}
