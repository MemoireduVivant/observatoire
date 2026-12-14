// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Composition du bloc « Répartition Liste rouge » de la fiche taxon (story
 * `backlog-statuts-s4`). PUR : zéro I/O, zéro React — consommé par un Client Component,
 * même discipline que `statutsBloc.ts` (S3) et `shareConfig.ts`.
 *
 * Répond à UNE question : « quelle part des espèces de ce taxon porte quel statut, et
 * combien n'ont jamais été évaluées ? » — avec le dénominateur sous les yeux, parce que
 * confondre « ce groupe va bien » et « personne n'a évalué ce groupe » est le mensonge
 * que ce bloc existe pour rendre impossible.
 *
 * ────────────────────────────────────────────────────────────────────────────────
 * ⚠️ TROIS règles que la relecture ne redécouvre pas toute seule
 *
 * 1. **NUMÉRATEUR ET DÉNOMINATEUR N'ONT PAS LA MÊME CLÉ NATURELLE, et c'est réglé ICI.**
 *    Le statut est attribué au `cd_ref` RÉEL (une sous-espèce peut porter le sien,
 *    distinct de l'espèce parente — INV-004, seconde moitié) ; les espèces, elles, se
 *    comptent en `cd_ref_sp` (INV-004, première moitié). Ce module est le seul endroit
 *    du bloc où les deux se rencontrent : il REPLIE d'abord (`especeKey`), puis retient
 *    **le statut le plus grave** de la grappe (question 7). Mesuré sur
 *    une base réelle : 146 grappes réunissent ≥ 2 `cd_ref` observés, **56 divergent** en code LR.
 *    ⛔ Ne jamais compter sur `cd_ref` « parce que c'est la clé du cube » : le sur-comptage
 *    de +18,4 % a déjà été payé une fois, et il est parfaitement silencieux.
 *
 * 2. **Les pourcentages sont ceux de l'ÉVALUÉ, jamais du présent** (AC3). 12 espèces `NT`
 *    sur 128 évaluées, ce n'est pas 12 sur 341 présentes. Les deux dénominateurs sont
 *    affichés côte à côte pour que personne n'ait à deviner lequel a servi.
 *
 * 3. **Une espèce n'est comptée QUE DANS UNE catégorie** — parce que le cube n'en
 *    transporte qu'une (`classifyStatuts` a déjà retenu une ligne LR par `cd_ref`). La
 *    somme des lignes fait donc exactement 100 % de l'évalué. C'est la décision **D1** de
 *    la story, prise au vu d'une mesure : **704 taxons observés sur 2 415 (29,2 %)**
 *    portent plusieurs codes LR distincts en base, et le bloc n'en montre qu'un — celui
 *    du badge, de la pilule, du waffle et du sankey. ⚠️ **Ce n'est PAS « le plus grave ».**
 *    Entre deux LISTES, `classifyStatuts` tranche par PORTÉE d'abord (nationale avant
 *    régionale avant européenne/mondiale), la gravité n'arbitrant qu'à portée égale : une
 *    espèce `LRN LC` + `LRR EN` sort en **LC**. Le seul repli « le plus grave » de ce module
 *    est celui de la GRAPPE (règle 1 ci-dessus, `grappeGagne`). Les deux règles ont vécu
 *    sous une même phrase, affichée au visiteur, et elle minorait la menace. ⛔ Compter toutes les
 *    appartenances ici SANS toucher `StatutEspece` ni le matcher de l'axe `listeRouge`
 *    ferait diverger ce bloc du filtre qu'il pose et des cinq autres visus statuts de la
 *    même page : « 9 VU » ici, « 7 VU » deux cartes plus bas. C'est exactement la
 *    divergence qu'INV-007 existe pour empêcher. Le bloc le DIT sous le tableau.
 * ────────────────────────────────────────────────────────────────────────────────
 */
import { especeKey } from '@/lib/especeComptable'
import { getIucnCategoryLabel, getIucnColor, lrSeverityRank } from '@/lib/especeStatuts'
import { categorieDeCleStatut, estCleStatutCanonique } from '@/lib/statutsNomenclature'
import type { TaxonStatutCubeEspece } from '@/types/fiche-taxon'

/**
 * Codes qui NE sont PAS une évaluation du risque d'extinction (décision D2).
 *
 * `NE` = jamais examinée. `NA` = examinée puis écartée du périmètre (introduite, marginale,
 * population non évaluable à cette échelle) — l'UICN ne produit alors **aucun** verdict de
 * risque. Les ranger dans l'évalué gonflerait le taux d'évaluation, c'est-à-dire précisément
 * le chiffre que ce bloc existe pour ne pas laisser deviner.
 *
 * ⚠️ `DD` n'y est **pas** : « données insuffisantes » est un verdict d'évaluation (le taxon a
 * été examiné, et le manque de données EST le résultat). L'y ajouter ferait disparaître des
 * espèces réellement examinées du dénominateur.
 *
 * Même frontière que le `HIDDEN_CATEGORIES` de `LrCategoryBadge` (`NA`+`NE`, UX §5.3) —
 * cohérence voulue, mais constante SÉPARÉE : là-bas c'est « faut-il peindre une pastille ? »,
 * ici c'est « cette espèce a-t-elle été évaluée ? ». Deux questions, deux durées de vie.
 */
export const LR_CODES_SANS_EVALUATION: ReadonlySet<string> = new Set(['NA', 'NE'])

/** Le code porte-t-il une évaluation du risque ? `null`, vide et `NA`/`NE` ⇒ non. */
export function estCodeEvalue(code: string | null | undefined): boolean {
  const c = (code ?? '').trim().toUpperCase()
  return c !== '' && !LR_CODES_SANS_EVALUATION.has(c)
}

/** Une catégorie rendue : sa pastille, son effectif, sa part de l'évalué. */
export interface LigneRepartitionLr {
  /** Code UICN normalisé en majuscules (`EN`, `VU`, `CR*`…). Clé de l'axe `listeRouge`. */
  code: string
  /** Libellé UICN (« En danger »), ou le code brut si la table ne le connaît pas. */
  label: string
  /** Teinte UICN officielle (bordure/pastille — jamais du texte sur blanc, cf. revue S3). */
  couleur: string
  /** Espèces (repliées `cd_ref_sp`) dont le statut retenu est ce code. */
  nbEspeces: number
  /** Part **de l'évalué**, en pourcents (non arrondie — l'affichage décide de sa précision). */
  pourcentage: number
}

/** Le modèle complet du bloc. Tout ce que le rendu affiche vient d'ici, rien n'y est recalculé. */
export interface RepartitionLr {
  /** Espèces présentes sur le périmètre courant (dénominateur AFFICHÉ, jamais celui des %). */
  nbPresentes: number
  /** Espèces portant une évaluation (dénominateur DES POURCENTAGES). */
  nbEvaluees: number
  /** `nbPresentes - nbEvaluees`. Affiché **même à 0** (AC4). */
  nbNonEvaluees: number
  /** Catégories présentes, ordonnées par gravité UICN décroissante (jamais par effectif). */
  lignes: LigneRepartitionLr[]
}

const VIDE: RepartitionLr = { nbPresentes: 0, nbEvaluees: 0, nbNonEvaluees: 0, lignes: [] }

/**
 * Le code `candidat` doit-il remplacer `courant` comme statut retenu de la GRAPPE
 * (sous-espèce ⇄ espèce parente) ? Décision de la question 7 : « on garde le plus grave ».
 *
 * TROIS critères, dans cet ordre, et chacun répare un mode d'échec mesuré :
 *
 * 1. **Évalué avant non-évalué.** `lrSeverityRank` rend `+Infinity` pour un code hors table,
 *    alors que `NA`/`NE` valent 10 : sur la seule gravité, un code de Liste rouge LOCALE (`LRW`
 *    wallonne, listes du territoire franco-belge d'Epic 20) perdait contre « non applicable ».
 *    L'espèce basculait alors dans « Non évaluées » et sa catégorie **disparaissait du tableau**
 *    — exactement le trou muet de `LR_BAR_ORDER` que C1 a payé, et l'inverse de ce que promet
 *    le commentaire de l'ordre ci-dessous (« il se range en QUEUE sans disparaître »).
 * 2. **Gravité** (`lrSeverityRank` — C1 : `RE`/`EX`/`EW`/`CR*` DEVANT les menaces).
 * 3. **Départage alphabétique stable.** Sans lui, deux codes de rang ÉGAL (`NA` vs `NE`, deux
 *    codes inconnus) se départageaient par ordre d'ARRIVÉE, c'est-à-dire par le plan
 *    PostgreSQL : un `VACUUM` pouvait changer le libellé affiché sans qu'une ligne ait bougé en
 *    base. C'est le troisième volet d'INV-007 (`cleDepartage`), à un cran de plus — le tri
 *    final des lignes le porte déjà, la réduction de grappe l'avait oublié.
 */
function grappeGagne(candidat: string, courant: string): boolean {
  const evalCandidat = estCodeEvalue(candidat)
  const evalCourant = estCodeEvalue(courant)
  if (evalCandidat !== evalCourant) return evalCandidat
  // ⚠️ Comparaison, JAMAIS soustraction : deux codes hors table valent tous deux `+Infinity`, et
  // `Infinity - Infinity` vaut `NaN` — dont toute comparaison est `false`. Le départage de
  // l'étape 3 aurait alors été sauté en silence sur le cas même qu'il existe pour couvrir.
  const sevCandidat = lrSeverityRank(candidat)
  const sevCourant = lrSeverityRank(courant)
  if (sevCandidat !== sevCourant) return sevCandidat < sevCourant
  return candidat.localeCompare(courant) < 0
}

/**
 * Construit le modèle du bloc à partir du cube statuts (re-dérivé du grain-ligne par
 * `statutsFromRows`, ou servi verbatim en mode dégradé — les deux ont la même forme).
 *
 * ⚠️ **Cette fonction ne filtre RIEN.** L'auto-exclusion de l'axe `listeRouge` (AC7/AC8) est
 * la responsabilité de l'appelant, qui neutralise l'axe AVANT de composer le cube — motif
 * `chordMatrix` du binding taxon. La mettre ici la rendrait invisible au site où le bug se
 * produit, et impossible à partager avec les autres axes possédés.
 */
export function construireRepartitionLr(
  cube: readonly TaxonStatutCubeEspece[],
): RepartitionLr {
  if (cube.length === 0) return VIDE

  // 1. Repli par espèce comptable, en retenant le statut LE PLUS GRAVE de la grappe.
  //    `especeKey` (et non `cd_ref_sp ?? cd_ref`) distingue les trois états : `null` ⇒ le
  //    taxon n'est pas une espèce, il sort du numérateur ET du dénominateur.
  const statutParEspece = new Map<string, string | null>()
  for (const e of cube) {
    const cle = especeKey(e)
    if (cle === null) continue
    const code = (e.lrCode ?? '').trim().toUpperCase()
    const candidat = code === '' ? null : code
    if (!statutParEspece.has(cle)) {
      statutParEspece.set(cle, candidat)
      continue
    }
    const courant = statutParEspece.get(cle)!
    if (candidat !== null && (courant === null || grappeGagne(candidat, courant))) {
      statutParEspece.set(cle, candidat)
    }
  }

  // 2. Effectifs par catégorie ÉVALUÉE.
  const nbPresentes = statutParEspece.size
  const effectifs = new Map<string, number>()
  for (const code of statutParEspece.values()) {
    if (!estCodeEvalue(code)) continue
    effectifs.set(code!, (effectifs.get(code!) ?? 0) + 1)
  }
  const nbEvaluees = [...effectifs.values()].reduce((s, n) => s + n, 0)

  // 3. Ordre par gravité. Un code hors table reçoit `+Infinity` ⇒ il se range en QUEUE sans
  //    disparaître : le faire disparaître rejouerait le trou muet de `LR_BAR_ORDER` (C1), où
  //    une catégorie absente de la liste n'était pas grisée mais retirée du total.
  //    Tie-break alphabétique pour que deux codes de même rang (`NA`/`NE`, deux codes
  //    inconnus) ne dépendent pas de l'ordre d'arrivée, c'est-à-dire du plan PostgreSQL.
  //    ⚠️ Comparaison explicite plutôt que soustraction, pour la même raison que `grappeGagne` :
  //    deux codes hors table donnent `Infinity - Infinity === NaN`. Ici le `||` rattrapait le cas
  //    par accident (`NaN` est falsy) ; un comparateur de tri qui rend `NaN` ne doit pas dépendre
  //    d'un rattrapage.
  const lignes = [...effectifs.entries()]
    .sort(([a], [b]) => {
      const ra = lrSeverityRank(a)
      const rb = lrSeverityRank(b)
      return ra !== rb ? ra - rb : a.localeCompare(b)
    })
    .map(([code, nbEspeces]): LigneRepartitionLr => ({
      code,
      label: getIucnCategoryLabel(code),
      couleur: getIucnColor(code),
      nbEspeces,
      pourcentage: nbEvaluees === 0 ? 0 : (nbEspeces / nbEvaluees) * 100,
    }))

  return { nbPresentes, nbEvaluees, nbNonEvaluees: nbPresentes - nbEvaluees, lignes }
}

/**
 * Codes UICN à MARQUER dans le bloc, projetés depuis la valeur de l'axe `listeRouge`.
 *
 * L'axe porte des **clés d'identité** depuis S2 (`'LRN|TERFXFR|VU'`, ou la forme courte `'VU'`
 * qu'émet tout clic de graphique) ; ce bloc, comme les cubes, ne raisonne que sur la
 * **catégorie**. Sans cette projection, il comparerait une clé longue à un code et ne
 * marquerait RIEN — c'est-à-dire qu'un clic n'aurait aucun retour visuel, silencieusement.
 *
 * ⚠️ **`estCleStatutCanonique` est le garde-fou d'idempotence** (contrat 18-31, repris tel quel
 * de `ficheChartAdapters`) : `parseStatutFiltrable` est tolérant et accepterait un LIBELLÉ déjà
 * résolu (`'Vulnérable'`) comme une catégorie, qu'il rendrait capitalisée. On ne projette donc
 * que ce qui est une clé canonique.
 *
 * ⚠️ **La sentinelle `'aucun'` (« sans statut LR ») ne produit AUCUN code**, et c'est
 * délibéré : elle n'est pas une catégorie, aucune ligne ne peut la porter. La relayer ferait
 * atténuer toutes les lignes pour une sélection introuvable — le pire bug de surlignage, déjà
 * payé en 18-31 par l'autre porte. Le cas est atteignable : `parseFicheShareState` admet `?lr=aucun`.
 */
export function codesLrMarques(v: string | readonly string[] | null | undefined): string[] {
  if (v == null) return []
  const brut = Array.isArray(v) ? v : [v as string]
  const out: string[] = []
  for (const cle of brut) {
    if (!estCleStatutCanonique(cle)) continue
    const c = categorieDeCleStatut(cle)
    if (c === null) continue
    const up = c.toUpperCase()
    if (!out.includes(up)) out.push(up)
  }
  return out
}
