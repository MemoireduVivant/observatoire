// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-couronne-labels-1` (D1-1, D1-2, D1-3) : **le repli des chaînes d'enfants uniques
 * de la Couronne.** Module pur : aucun React, aucun DOM. Il s'applique à la VUE MONTÉE
 * (`buildRadialTree`), juste avant le layout (`radialTreeLayout`).
 *
 * ⭐ **Pourquoi replier.** `d3.tree()` pose un enfant unique sur l'angle de son parent : les deux
 * nœuds sont sur le MÊME rayon, et le nom du parent, qui court vers l'extérieur, passe sur le nœud et
 * sur le nom de l'enfant (« Animaux » écrit sur « Chordés », capture du 2026-10-27). L'anti-collision
 * ne le voit pas, et c'est voulu : elle EXEMPTE les paires apparentées, parce que les rejeter
 * déclenchait une cascade par la garde de parenté (45 labels → 9, story 26-13). Le repli supprime la
 * paire au lieu de lui chercher de la place : un maillon qui n'a qu'un enfant n'apporte aucune
 * information de ramification, on ne dessine que le nœud le plus profond de la chaîne, au rang du
 * plus haut, et le chemin complet passe dans l'infobulle.
 *
 * ⭐⭐ **La garde : un maillon replié est un SIMPLE PASSAGE**, et rien d'autre :
 *  · exactement un enfant **dans le catalogue** : un seul enfant MONTÉ ne suffit pas, un phylum peut
 *    avoir une classe montée et un ordre caché sous la profondeur du tenant (`hasHiddenChildren`) ;
 *  · aucune espèce propre (`ownValue`, INV-008) : un nœud interne qui porte des espèces n'est pas
 *    un passage, le replier les effacerait du dessin, en silence ;
 *  · pas un bucket `isUnknown`, et jamais la racine de la vue.
 * Sous cette garde, le maillon et son enfant couvrent EXACTEMENT les mêmes espèces : filtrer l'un ou
 * l'autre retient la même chose, et le clic émet la coordonnée du nœud dessiné.
 *
 * ⭐ **Le centre.** Après repli, si la racine de la vue est la racine synthétique `Vivant` (`id`
 * vide, jamais écrite) et qu'elle n'a qu'un enfant dessiné, cet enfant DEVIENT le centre : sur une
 * instance à un seul règne, le dessin s'ouvre sur le premier taxon qui se ramifie, et la Couronne
 * l'écrit en titre (les maillons absorbés en surtitre). Une vue zoomée, elle, a un taxon pour racine :
 * il reste au centre, il n'est jamais absorbé.
 *
 * ⚠️ **Ce qui n'est PAS replié** : le Tableau (backbone a11y `role="tree"`), qui lit la hiérarchie
 * partagée et garde chaque rang ; et tout ce qui se décide AVANT le montage (profondeur tenant,
 * budget, couleurs : `buildAncres` lit l'arbre complet). Replier en amont de `buildRadialTree`
 * casserait `default_depth` et ferait diverger le Tableau du dessin.
 *
 * ⚠️ **Le repli raisonne en STRUCTURE** (nombre d'enfants, part propre), jamais en nom de rang ni en
 * règne : aucune condition `=== 'phylum'` (`docs/admin-config/perimetre-regnes.md`).
 */
import type { MaillonReplie, RadialDatum } from './radialTreeAdapter'
import { libelleNoeudTaxo } from './libelleTaxon'
import { fratrieMixte } from './rangVisible'

/** Un nœud MONTÉ hors racine de vue est-il un simple passage (voir la garde en tête) ? */
function estPassage(n: RadialDatum): boolean {
  return n.children?.length === 1 && !n.hasHiddenChildren && !((n.ownValue ?? 0) > 0) && !n.isUnknown
}

function maillon(n: RadialDatum): MaillonReplie {
  return { id: n.id, name: n.name, level: n.level, coord: n.coord, isUnknown: n.isUnknown }
}

/**
 * Replie les enfants de `n` (jamais `n` lui-même). Rend **`n` inchangé** (même objet) quand rien
 * n'est replié dessous : un arbre sans chaîne ressort identique, et les mémos qui en dépendent
 * (layout, couleurs, verdicts d'étiquetage) ne se recalculent pas pour rien.
 */
function replierSous(n: RadialDatum): RadialDatum {
  if (!n.children) return n
  let change = false
  const enfants = n.children.map((c) => {
    const r = replierNoeud(c)
    if (r !== c) change = true
    return r
  })
  return change ? { ...n, children: enfants } : n
}

/** Le nœud dessiné à la place de `n` : `n` lui-même, ou le bas de la chaîne qu'il ouvre. */
function replierNoeud(n: RadialDatum): RadialDatum {
  if (!estPassage(n)) return replierSous(n)
  const dessine = replierNoeud(n.children![0])
  return { ...dessine, chaine: [maillon(n), ...(dessine.chaine ?? [])] }
}

/**
 * Story `backlog-couronne-labels-3` (D3-1) : marque `fratrieMixte` sur les enfants de `n` quand
 * leurs `level` diffèrent, avec la fonction des trois autres surfaces (`rangVisible.ts`). Lue sur la
 * vue REPLIÉE : un nœud replié porte le `level` du nœud dessiné, c'est donc lui qu'on compare à ses
 * frères, et un repli peut aussi bien créer une fratrie mixte qu'en défaire une. `n` lui-même n'est
 * jamais marqué (la racine de la vue n'a pas de fratrie). Rend **`n` inchangé** quand rien n'est
 * marqué dessous, comme `replierSous`.
 */
function marquerFratries(n: RadialDatum): RadialDatum {
  if (!n.children) return n
  const mixte = fratrieMixte(n)
  let change = false
  const enfants = n.children.map((c) => {
    const sous = marquerFratries(c)
    const r = mixte ? { ...sous, fratrieMixte: true as const } : sous
    if (r !== c) change = true
    return r
  })
  return change ? { ...n, children: enfants } : n
}

/** Lignes de surtitre au plus, sous le titre central (D1-3). */
export const SURTITRE_LIGNES_MAX = 2

/** Ce que la Couronne écrit à l'HORIZONTALE au centre : le taxon centré, et ses maillons repliés. */
export interface TitreCentre {
  titre: string
  /** Du plus haut au plus bas ; au plus `SURTITRE_LIGNES_MAX` lignes. */
  surtitre: string[]
}

/**
 * Le titre du centre, ou `null` quand le centre n'est pas un taxon (`Vivant`, vue multi-règne).
 *
 * ⭐ **Écrit à l'horizontale, en vue globale comme en vue zoomée.** Un nœud au rayon 0 n'a pas
 * d'angle : `radialLabelPlacement` ne sait pas l'écrire le long d'un rayon, c'était la raison
 * technique de C3 (« la racine de la vue n'est jamais étiquetée »). L'écriture horizontale la lève.
 *
 * Surtitre plafonné : au-delà de deux maillons, on garde les DEUX PLUS PROCHES du titre (les plus
 * informatifs, « … Oiseaux / Passereaux » plutôt que « Animaux / Chordés ») et « … » dit qu'il en
 * manque au-dessus ; le chemin complet reste dans l'infobulle.
 */
export function titreCentre(racine: RadialDatum | null): TitreCentre | null {
  if (!racine || racine.id === '') return null
  const noms = (racine.chaine ?? []).map((m) => libelleNoeudTaxo(m.name, m.coord?.rang ?? null, m.isUnknown))
  const surtitre =
    noms.length <= SURTITRE_LIGNES_MAX
      ? noms
      : noms.slice(-SURTITRE_LIGNES_MAX).map((nom, i) => (i === 0 ? `… ${nom}` : nom))
  return { titre: libelleNoeudTaxo(racine.name, racine.coord?.rang ?? null, racine.isUnknown), surtitre }
}

/**
 * La vue montée, chaînes repliées, centre déplacé sur le premier taxon d'une vue mono-règne, puis
 * fratries mixtes marquées (story `backlog-couronne-labels-3`). `null` rend `null`. Ne mute jamais
 * l'entrée.
 */
export function replierChaines(vue: RadialDatum | null): RadialDatum | null {
  if (!vue) return null
  const racine = replierSous(vue)
  const centre =
    racine.id === '' && racine.children?.length === 1 && !racine.hasHiddenChildren ? racine.children[0] : racine
  return marquerFratries(centre)
}
