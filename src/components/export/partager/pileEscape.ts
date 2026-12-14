// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * PILE DES FERMEURS « Escape » — story 28-3.5 (D6), pour le SEUL nesting introduit par la
 * feuille de partage.
 *
 * ⛔ **Ce module ne referme PAS la dette `[P2]` du dépôt** (`deferred-work.md:1482` :
 * `ShareExportModal` et `ChartFullscreenDialog` posent chacun leur `keydown` sans coordination,
 * deux modales ouvertes ⇒ un seul Escape ferme les deux). Il la referme pour le nesting que
 * cette story crée, et pour lui seul. `ChartFullscreenDialog` n'est PAS câblé ici : le faire
 * serait le « corriger au passage » que D6 interdit, et cela demanderait de raisonner sur trois
 * empilements au lieu d'un.
 *
 * ⚠️ **Pourquoi une pile plutôt qu'une phase de capture + `stopPropagation`.** La capture est
 * l'autre remède que D6 autorisait, et elle a un angle mort qu'aucun test ne rattrape ensuite :
 * quand l'événement est dispatché SUR `document` lui-même (ce que fait `fireEvent.keyDown(
 * document)`, et ce que ferait tout émetteur synthétique), `document` est la *cible* — ses
 * écouteurs capture et bulle sont alors invoqués dans leur ORDRE D'AJOUT, pas par phase. Le
 * handler du premier niveau, ajouté à l'ouverture de la modale, passerait donc **avant** celui
 * du second, et un Escape fermerait les deux d'un coup. La pile ne dépend d'aucune phase : elle
 * dit qui est au sommet, et c'est tout.
 *
 * ⚠️ **Le fermeur inscrit doit être STABLE** (créé une fois par ouverture, pas à chaque rendu).
 * Un effet qui dépend de `onClose` — dont l'identité change à chaque rendu du parent, comme
 * dans `TerritoirePageClient` — se ré-exécuterait et **rempilerait le premier niveau AU
 * SOMMET** pendant que le second est ouvert : l'Escape reviendrait au mauvais niveau, sans un
 * mot. Les deux appelants passent donc par une `ref`. Verrou : le cas « re-rendu du parent » de
 * `ShareExportModalFeuille.28-3.5.test.tsx`.
 */

export type FermeurEscape = () => void

const pile: FermeurEscape[] = []

/**
 * Inscrit `fermeur` au sommet. Rend la fonction de retrait, à appeler au démontage.
 *
 * ⚠️ Le retrait cible l'entrée par IDENTITÉ (`lastIndexOf`), jamais « la dernière » : un
 * démontage désordonné (React ne garantit pas l'ordre des nettoyages entre deux arbres)
 * dépilerait sinon le voisin.
 */
export function empilerEscape(fermeur: FermeurEscape): () => void {
  pile.push(fermeur)
  return () => {
    const i = pile.lastIndexOf(fermeur)
    if (i !== -1) pile.splice(i, 1)
  }
}

/**
 * Le fermeur du dessus, ou `undefined` si la pile est vide. Depuis backlog-smartphone-3 (D6),
 * c'est le seul gestionnaire d'Escape de la feuille (celui du tronc) qui l'appelle : l'écran
 * suivant s'inscrit ici par `FeuilleEcranSuivant` (`inscrireRetour`), sans écouteur à lui.
 */
export function sommetEscape(): FermeurEscape | undefined {
  return pile[pile.length - 1]
}

/** `true` si `fermeur` est le niveau du dessus — donc celui qu'un Escape doit fermer. */
export function escapeAuSommet(fermeur: FermeurEscape): boolean {
  return pile.length > 0 && pile[pile.length - 1] === fermeur
}

/**
 * Vide la pile. **Tests uniquement** — le module est un singleton, et une entrée oubliée par un
 * test contaminerait le suivant en rendant son Escape inerte (échec muet, dépendant du RANG du
 * test dans le fichier : exactement le piège que `ShareExportModal.test.tsx` documente pour ses
 * `mockImplementation` persistantes).
 */
export function __viderPileEscape(): void {
  pile.length = 0
}
