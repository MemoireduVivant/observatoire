// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Epic 23 (story 23-2) — DATA-ADAPTER PARTAGÉ de l'arbre du vivant (audit 23-0 §D-2).
 *
 * `buildTaxoTree` / `computeAggregates` / `TaxonDatum` sont **extraits verbatim** de
 * `TreeTaxonomique.tsx` vers ce module **pur** (aucun `'use client'`, aucun React, aucun
 * `@nivo/tree`, aucun `pool`) : la représentation TABLE (23-2) lit la **même** hiérarchie
 * que le dendrogramme sans dépendre du composant Nivo (qui, lui, est mocké dans plusieurs
 * tests d'intégration `/especes` → un import depuis `TreeTaxonomique` y serait `undefined`).
 *
 * `TreeTaxonomique.tsx` **ré-exporte** `buildTaxoTree` / `computeAggregates` / `TaxonDatum`
 * pour la rétro-compat des consommateurs et tests existants (`treeTaxo-count.test.ts`,
 * `nodeDatumToSelection.test.ts`) — même pattern que le déplacement `TaxoSpecies` /
 * `HierarchySource` → `representations/types.ts` en 23-1. Comportement **strictement
 * inchangé** : pur déplacement.
 */
import { TAXON_RANGS_SUPRA, type TaxonRangSupra } from '@/lib/taxonRang'
import { ligneeRangsRenseignes, type SegmentLignee } from '@/lib/taxonLignee'
import { cleEspece } from '@/lib/especeComptable'
import type { FiltrageArbre, TaxoSpecies } from '@/components/dashboards/representations/types'

// Format exact exigé par @nivo/tree (identity="name") ; réutilisé par la TABLE (23-2)
// et le flatten pur (`flattenTaxoTree`). `level` : 0=Vivant, 1=Règne … 5=Famille.
export interface TaxonDatum {
  name: string
  children?: TaxonDatum[]
  value?: number // nb espèces distinctes (COUNT DISTINCT cd_ref_sp) pour les feuilles / agrégé pour les internes
  /**
   * Espèces dont la lignée s'ARRÊTE sur ce nœud INTERNE (story
   * `backlog-rangs-taxo-compaction-trou-mobile`). `undefined` partout ailleurs, donc sur la
   * totalité d'un arbre à lignées complètes — le champ n'existe que pour les branches
   * trouées. Lu par `computeAggregates` seul ; tout autre consommateur lit `value`, qui
   * porte déjà le total.
   */
  ownValue?: number
  level?: number // 0=Vivant, 1=Règne, 2=Phylum, 3=Classe, 4=Ordre, 5=Famille
  cdRef?: number | null // Story 10-7 (AC2) — cd_ref TaxRef du nœud supra (null si absent/territoire)
  isRest?: boolean // Story 10-3 (option C) — nœud agrégat « … +X autres » (non cliquable, jamais filtré)
  /**
   * Story `backlog-arbre-inconnu-libelle-honnete` (AC0 / décision D3) — le nœud agrège les
   * taxons dont CE rang n'est pas renseigné.
   *
   * ⚠️ **ÉMIS ici, jamais déduit d'une comparaison de chaîne en aval.** Avant cette story,
   * huit sites écrivaient `name === UNKNOWN_BUCKET` pour retrouver l'information. Deux
   * conséquences, toutes deux muettes :
   *
   *  1. **Le renommage était impossible.** Changer le libellé cassait du même coup les ids
   *     keyés par chemin et les 5 verrous d'homonymie — donc « Inconnu » était condamné à
   *     rester à l'écran par un détail d'implémentation.
   *  2. **Le piège était déjà armé.** Le remplissage se fait sur la valeur SOURCE, qui vaut
   *     `''` en base (pas `NULL` : la VM catalogue ne passe pas de `NULLIF`, ~160 cd_ref
   *     mesurés). Le jour où quelqu'un remplace `||` par `??` — l'idiome naturel en TS, et
   *     que rien ne distingue à la relecture — la chaîne vide n'est plus attrapée : le nœud
   *     s'appelle `''`, `isUnknown` tombe à `false`, et il devient **cliquable, re-rootable
   *     et sérialisé dans les liens de partage**, les 5 verrous restant verts.
   *
   * Le drapeau ferme les deux : il se calcule sur la valeur source (via `estRangVide`), là
   * où l'on sait encore distinguer « rang vide » d'« un taxon qui s'appelle Inconnu ».
   */
  isUnknown?: boolean
  /**
   * Story `backlog-filtres-especes-10` (AC1, AC3) — espèces du nœud RETENUES par les filtres
   * (`COUNT(DISTINCT cd_ref_sp)`, INV-004), sous-arbre compris. `undefined` = aucun filtre : le nœud
   * est actif. `0` = le nœud est éteint (`etatNoeud`).
   */
  retenues?: number
  /**
   * Espèces du nœud dans le catalogue COMPLET, sous-arbre compris : le « 61 » de « 4 sur 61 ».
   * Posé avec `retenues`, et seulement avec lui.
   *
   * ⚠️ **Distinct de `value`** : en mode retirer, `value` porte les RETENUES (la taille des arcs et
   * des carreaux suit la sélection), et le total du catalogue n'est plus que dans ce champ.
   */
  total?: number
  /**
   * Index de teinte (classe, rang dans la fratrie) calculés sur l'arbre COMPLET, posés par
   * `arbreDeSource` avant l'élagage du mode retirer et lus par `buildClasseIndex` /
   * `buildSiblingIndex`. Sans eux, l'arbre élagué recalculerait ses index : Plantae, devenu
   * premier règne, prendrait la teinte des Animaux (gate visuel du 2026-10-02 : « même couleur
   * qu'au double clic »). Absents hors mode retirer.
   */
  indexClasse?: number
  indexFratrie?: number
  /**
   * Story `backlog-arbre-couleurs-2` (D2-3) : `level` de l'ancre de couleur du nœud, figé avec
   * `indexClasse` sur l'arbre COMPLET. Sans lui, la racine implicite d'un arbre élagué (un ordre
   * sous une classe) deviendrait sa propre ancre et ses familles prendraient un palier de clarté
   * de trop. Absent hors mode retirer et au-dessus de toute ancre.
   */
  niveauAncre?: number
  /**
   * Story `backlog-arbre-couleurs-3` (D3-4) : rang dans la fratrie complète de l'enfant d'ancre
   * dont descend le nœud, et nombre d'ancres de l'arbre COMPLET, figés comme `indexClasse`. Sans
   * eux, sous filtre, la racine implicite (un ordre) deviendrait une ancre sans lignée et la
   * demi-largeur se calculerait sur les seules ancres restantes : les couleurs voisines
   * changeraient au filtre. Absents hors mode retirer.
   */
  indexLignee?: number
  nbAncres?: number
  /**
   * Story `backlog-arbre-couleurs-6` : `cd_ref` de l'ancre de couleur du nœud, figé comme
   * `indexClasse` (posé `null` pour une ancre sans `cd_ref`). Sans lui, la racine implicite d'un arbre
   * élagué (un ordre) prendrait son propre `cd_ref` et perdrait l'épingle de sa classe. Absent hors
   * mode retirer.
   */
  cdRefAncre?: number | null
}

// Story 10-7 (AC4) — mapping niveau → rang supra routable (`TaxonRangSupra`). Utilisé par
// `buildTaxoTree` (résolution `cdRefByNode`) et ré-utilisé côté TABLE. Distinct de
// `LEVEL_TO_FILTER` (clé store) et `LEVEL_TO_LABEL` (libellé tooltip), qui restent internes
// à `TreeTaxonomique` (rendu Nivo).
export const LEVEL_TO_RANG: Partial<Record<number, TaxonRangSupra>> = {
  1: 'regne',
  2: 'phylum',
  3: 'classe',
  4: 'ordre',
  5: 'famille',
}

// Story 7-23 AC2 — bucket "Inconnu" agrège les espèces sans taxonomie côté client.
// Le filtrage SQL sur 'Inconnu' renverrait zéro résultat (la VM a NULL, pas la chaîne
// 'Inconnu'). Consommé par `TreeTaxonomique` (clic désactivé) ET la TABLE (activation
// no-op, parité).
export const UNKNOWN_BUCKET = 'Inconnu'

/**
 * ⚠️ **`UNKNOWN_BUCKET` est un JETON D'IDENTITÉ, plus jamais un libellé** (story
 * `backlog-arbre-inconnu-libelle-honnete`). Ce qui s'affiche vient de
 * `libelleNoeudTaxo()` (`./libelleTaxon.ts`), dérivé du rang. Ne pas « nettoyer » en
 * remplaçant ce littéral par le libellé honnête : la valeur DOIT rester `'Inconnu'`.
 *
 * Raison, mesurée : `urlUtils.ts` purge les chemins de partage via `isUnknownTaxon()`
 * (`filterHelpers.ts`), qui compare à `UNKNOWN_TAXON_LABEL = 'Inconnu'`. Changer le jeton
 * ferait **cesser silencieusement** cette purge et sérialiserait le bucket dans les liens
 * — la violation exacte d'AC-P2, qui interdit par ailleurs de toucher `urlUtils.ts`. Les
 * deux contraintes ne se concilient qu'en gardant le jeton stable et invisible.
 */

/**
 * ⚠️ **`estRangVide` a DÉMÉNAGÉ dans `@/lib/taxonLignee`** (story
 * `backlog-rangs-taxo-compaction-trou-mobile`), avec la règle qu'il servait. Il n'est plus
 * ré-exporté d'ici : deux portes vers le même prédicat, c'est déjà une porte de trop.
 *
 * ⚠️ **`nomsLigneeSupra` a été RETIRÉE, pas renommée.** Elle rendait TOUJOURS cinq noms, les
 * rangs vides résolus au bucket ; la chaîne compte désormais 0 à 5 maillons. Une fonction de
 * même nom au sens inverse aurait laissé ses appelants compiler en indexant par position
 * (`noms[level - 1]`) sur une liste qui n'est plus positionnelle — un décalage d'un cran,
 * muet. Le remplaçant est `ligneeRangsRenseignes` (`@/lib/taxonLignee`), qui porte le rang
 * sur chaque maillon justement pour que personne n'ait à le déduire d'un index.
 */

/** `level` d'un rang : 1=règne … 5=famille. Dérivé de la whitelist, jamais écrit à la main. */
function levelDuRang(rang: TaxonRangSupra): number {
  return TAXON_RANGS_SUPRA.indexOf(rang) + 1
}

/**
 * Nœud en cours de construction. `especes` = les espèces dont la lignée **s'ARRÊTE ici**.
 *
 * ⚠️ **Un nœud peut être terminal ET interne à la fois, et c'est nouveau.** Avant la
 * compaction, toutes les feuilles étaient des familles (level 5) : « avoir des enfants » et
 * « porter des espèces » s'excluaient. Depuis, un ordre peut porter à la fois un taxon sans
 * famille (qui s'arrête sur lui) et un taxon qui continue vers une famille. `computeAggregates`
 * additionne donc les deux — sans quoi les espèces du premier disparaîtraient du compte, en
 * silence, sur les branches les plus trouées (Archaea : 60,6 % de complétude à la famille).
 */
interface NoeudBrut {
  nom: string
  rang: TaxonRangSupra
  /** Clé `${rang}:${nom}` — ⛔ le rang EN FAIT PARTIE, cf. le commentaire de `cleEnfant`. */
  enfants: Map<string, NoeudBrut>
  especes: Set<number>
  /** Sous-ensemble d'`especes` retenu par les filtres (story `backlog-filtres-especes-10`). */
  retenues: Set<number>
}

/**
 * ⛔ **La clé porte le RANG, jamais le seul nom.** Depuis la compaction, deux nœuds de rangs
 * DIFFÉRENTS sont frères sous le même parent (mesuré : sous « Plantes », quatre phylums
 * d'algues et la classe `Equisetopsida`). Un homonyme entre deux de ces rangs — TaxRef en
 * porte, la nomenclature n'interdit pas un même nom à deux rangs — collapserait alors deux
 * branches en une seule, avec un compte d'espèces faux et aucune erreur.
 */
function cleEnfant(seg: SegmentLignee): string {
  return `${seg.rang}:${seg.nom}`
}

// 1.3 — Algorithme de construction de l'arbre : nb espèces distinctes (pas nb_obs)
//
// ⚠️ **La hiérarchie n'a plus une profondeur FIXE de 5 niveaux** (story
// `backlog-rangs-taxo-compaction-trou-mobile`). Elle suit la chaîne des rangs RENSEIGNÉS de
// chaque taxon : une orchidée pend sous « Plantes » à la profondeur 2 tout en étant une
// CLASSE (`level: 3`). C'est la distinction `level` (rang taxonomique, invariant) /
// profondeur de vue que `partitionLayout` fait déjà explicitement — « `level`, JAMAIS
// `depth` » — qui rend cette compaction possible sans toucher aux six représentations :
// tout ce qui raisonne en RANG lit `level`, et `level` reste vrai.
//
// ⛔ Ce qui change en revanche, et qui est ASSUMÉ (D-B1-4) : un anneau de la couronne
// radiale ne porte plus un rang unique. Les branches ne sont pas comparables entre règnes,
// et ce n'est pas un défaut d'affichage, c'est l'état du savoir. Le remède est l'étiquette
// de rang sur le nœud, jamais l'homogénéisation.
//
// [ADR-20-04] La `value` d'une feuille = `COUNT(DISTINCT cd_ref_sp)` — une SSES et son
// espèce parente partagent le même `cd_ref_sp` → une seule espèce comptée. On accumule donc
// un `Set<cd_ref_sp>` par nœud TERMINAL (via `cleEspece`).
//
// ⚠️ [backlog-comptage-especes-rangs-supra] UN TAXON QUI N'EST PAS UNE ESPÈCE N'ENTRE PAS
// DANS L'ARBRE (`cdRefSp === null` ⇒ ligne sautée). Ce n'est pas une règle d'affichage :
// l'arbre est un arbre d'espèces.
//
// ⚠️ **Un taxon dont AUCUN des cinq rangs n'est renseigné n'entre pas non plus**, faute de
// nœud auquel le rattacher — et lui en fabriquer un serait exactement le libellé de
// substitution que la story interdit. Mesuré le 2026-09-22 : **0 cas** sur le catalogue
// d'une instance en service, **3 taxons** sur les ~301 000 de TaxRef entier. La divergence possible avec
// le KPI d'espèces est donc bornée à ces 3 taxons, et seulement s'ils sont observés.
//
// ⚠️ [backlog-filtres-especes-10] Avec `filtrage`, chaque nœud porte en plus `retenues` et `total`
// (AC1, AC3) : l'arbre reste ENTIER, l'annotation est le mode griser. L'élagage du mode retirer
// est `elaguer` (`arbreFiltre.ts`), appliqué par `arbreDeSource` sur cet arbre annoté : la
// construction ne connaît pas les modes, elle compte. Seul `filtrage.selection` est lu ici.
export function buildTaxoTree(
  speciesData: ReadonlyMap<string, TaxoSpecies>,
  observedCdRefs: ReadonlySet<string>,
  cdRefByNode?: ReadonlyMap<string, number>,
  filtrage?: Pick<FiltrageArbre, 'selection'>
): TaxonDatum | null {
  const racine = new Map<string, NoeudBrut>()

  Array.from(observedCdRefs).forEach(cdRef => {
    const sp = speciesData.get(cdRef)
    if (!sp) return
    // Clé de dédup = espèce parente (cd_ref_sp) ; `null` ⇒ pas une espèce ⇒ pas de nœud.
    const cdRefSp = cleEspece(Number(cdRef), sp.cdRefSp)
    if (cdRefSp === null) return

    // ⛔ La chaîne vient du résolveur PUR, seul endroit qui décide (D-B1-3). Ne jamais
    // re-dériver ici « ce rang manque-t-il ? » : une seconde règle de nommage produirait des
    // clés décalées d'un cran par rapport au dépliage, donc un dépliage sans effet — zéro
    // erreur, zéro test rouge.
    const lignee = ligneeRangsRenseignes(sp)
    if (lignee.length === 0) return

    let niveau = racine
    let courant: NoeudBrut | null = null
    for (const seg of lignee) {
      const cle = cleEnfant(seg)
      let noeud = niveau.get(cle)
      if (!noeud) {
        noeud = { nom: seg.nom, rang: seg.rang, enfants: new Map(), especes: new Set(), retenues: new Set() }
        niveau.set(cle, noeud)
      }
      courant = noeud
      niveau = noeud.enfants
    }
    // L'espèce est portée par le DERNIER maillon renseigné de sa lignée, quel que soit son rang.
    courant!.especes.add(cdRefSp)
    if (filtrage?.selection.has(cdRef)) courant!.retenues.add(cdRefSp)
  })

  if (racine.size === 0) return null

  // Story 10-7 (AC2) — cd_ref TaxRef du nœud supra depuis la source injectée.
  //
  // ⛔ **La map est keyée par RANG RÉEL, jamais par niveau — et c'est ce qui la protège**
  // (décision D2 de `backlog-arbre-inconnu-libelle-honnete`, que la compaction rend plus
  // critique encore, pas moins). Depuis la compaction, la PROFONDEUR d'un nœud ne dit plus
  // son rang : un keying par position résoudrait `Equisetopsida` comme un phylum. Or
  // `getTaxonIdentite` vérifie `id_rang`, donc la perte silencieuse du lien (`cdRef: null`
  // ⇒ card sans bouton) se transformerait en **404** pour l'utilisateur.
  const cdRefOf = (rang: TaxonRangSupra, nom: string): number | null =>
    cdRefByNode?.get(`${rang}:${nom}`) ?? null

  const versDatum = (n: NoeudBrut): TaxonDatum => {
    const datum: TaxonDatum = {
      name: n.nom,
      level: levelDuRang(n.rang),
      cdRef: cdRefOf(n.rang, n.nom),
    }
    if (n.enfants.size > 0) {
      datum.children = Array.from(n.enfants.values()).map(versDatum)
      if (filtrage) {
        // Une espèce n'est portée que par UN nœud terminal : la somme des enfants plus la part
        // propre est donc un compte DISTINCT, sans double compte (même raisonnement que `value`).
        datum.retenues = n.retenues.size + datum.children.reduce((s, c) => s + (c.retenues ?? 0), 0)
        datum.total = n.especes.size + datum.children.reduce((s, c) => s + (c.total ?? 0), 0)
      }
      // Espèces qui s'arrêtent sur un nœud INTERNE : portées à part pour rester additives
      // ET idempotentes (`computeAggregates` écrase `value`, jamais `ownValue`).
      if (n.especes.size > 0) datum.ownValue = n.especes.size
    } else {
      datum.value = n.especes.size // COUNT(DISTINCT cd_ref_sp) (ADR-20-04)
      if (filtrage) {
        datum.retenues = n.retenues.size
        datum.total = n.especes.size
      }
    }
    return datum
  }

  const children = Array.from(racine.values()).map(versDatum)
  const vivant: TaxonDatum = { name: 'Vivant', level: 0, children }
  if (filtrage) {
    vivant.retenues = children.reduce((s, c) => s + (c.retenues ?? 0), 0)
    vivant.total = children.reduce((s, c) => s + (c.total ?? 0), 0)
  }
  return vivant
}

/** Ce que {@link valeurPropre} lit d'un nœud, et rien d'autre. */
export interface NoeudValeur {
  readonly children?: readonly unknown[]
  readonly ownValue?: number
  readonly value?: number
}

// INV-008 (énoncé canonique: docs/invariants/README.md) — @invariant:INV-008
/**
 * La part d'espèces **PROPRE** à un nœud — celle qu'un `.sum()` de d3 doit additionner, et
 * la seule. Source UNIQUE de l'idiome, consommée par les trois layouts d3 du dépôt
 * (`partitionLayout`, `radialTreeLayout`, `treemapLayout`).
 *
 * ⛔ **Le `0` sur les nœuds internes était juste, il ne l'est plus** (story
 * `backlog-rangs-taxo-compaction-trou-mobile`). Les trois layouts écrivaient
 * `d.children?.length ? 0 : d.value ?? 0` : correct tant que seules les feuilles portaient des
 * espèces. Depuis que la chaîne de rangs se raccourcit, un nœud INTERNE peut porter les
 * espèces dont la lignée s'arrête sur lui — et le `0` les faisait **disparaître du compte**
 * de leur propre branche, en silence, sans qu'aucun total n'ait l'air faux (il reste
 * cohérent, simplement trop petit). Mesuré le 2026-09-22 : la Mosaïque annonçait 3 espèces
 * sous un règne qui en porte 4.
 *
 * ⚠️ `value` sur un interne est le TOTAL (écrit par {@link computeAggregates}) : l'additionner
 * double-compterait. D'où deux champs, et ce prédicat pour n'avoir jamais à choisir.
 *
 * Signature STRUCTURELLE et en lecture seule ({@link NoeudValeur}) : la fonction ne lit que ces
 * trois champs, et la Couronne (`RadialTreeDatum`, `children` en `readonly`) doit pouvoir la
 * consommer sans cast ni affaiblissement de son contrat.
 */
export function valeurPropre(d: NoeudValeur): number {
  return d.children && d.children.length > 0 ? d.ownValue ?? 0 : d.value ?? 0
}

// Calcule les valeurs agrégées des nœuds internes (somme récursive des feuilles)
// Permet au tooltip d'afficher le nombre d'espèces pour tous les nœuds (AC8)
//
// ⚠️ **`ownValue` s'AJOUTE à la somme des enfants** (story
// `backlog-rangs-taxo-compaction-trou-mobile`). Depuis la compaction, un nœud interne peut
// porter ses propres espèces terminales — celles dont la lignée s'arrête sur lui. Les
// ignorer les ferait disparaître du compte de leur branche, en silence.
//
// ⛔ **La part propre vit dans un champ SÉPARÉ, jamais dans `value`.** Cette fonction ÉCRASE
// `value` ; l'y ranger rendrait un second appel sur le même arbre double-compteur — et rien
// n'interdit à un rendu de recalculer.
export function computeAggregates(node: TaxonDatum): number {
  if (!node.children || node.children.length === 0) {
    return node.value ?? 0
  }
  const total =
    (node.ownValue ?? 0) +
    node.children.reduce((sum, child) => sum + computeAggregates(child), 0)
  node.value = total
  return total
}
