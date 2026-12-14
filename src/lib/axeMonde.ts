// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Axe de monde — noyau PUR de la bascule territoire ↔ espèce.
 *
 * Story backlog-toggle-monde-titre. Ces fonctions vivaient d'abord dans le module
 * du COMPOSANT de bascule (aujourd'hui `AxeSwitch.tsx`) : `AxeBanner` les important
 * de là, tout fichier de test qui mockait ce composant (deux le font) cassait avec
 * « No "currentAxis" export is defined on the mock ». Un module pur dédié
 * supprime le couplage : on mocke le composant, jamais la logique.
 *
 * ⚠️ Aucun import React, aucun `pool` — consommé par des Client Components.
 * Même discipline que `betaFlags.ts` vs `betaFeatures.ts`.
 */
import { qualifierAxe, type Axe } from '@/lib/seoEspece'

/**
 * Dérive l'axe courant du pathname (`/especes` et ses sous-routes → espèce ;
 * tout le reste → territoire).
 *
 * ⚠️ Match sur FRONTIÈRE DE SEGMENT, pas sur préfixe nu : un `startsWith('/especes')`
 * classait `/especes-archive` dans le monde espèce. Sans conséquence tant que la
 * fonction vivait dans le module du composant (portée close) ; elle est désormais un
 * export de lib, donc invitable sur d'autres surfaces.
 *
 * La fiche `/espece/{cd_ref}` (singulier) relève volontairement de « territoire » :
 * le contrôle ne vit que sur les deux accueils (D3), la fiche ne le rend pas.
 */
export function currentAxis(pathname: string | null): Axe {
  return pathname === '/especes' || pathname?.startsWith('/especes/') ? 'espece' : 'territoire'
}

/**
 * Libellé de la destination (D7) — titre de l'autre monde, SAUF s'il ne
 * différencie rien, auquel cas le qualifieur générique.
 *
 * ⚠️ La condition est une COMPARAISON DE CHAÎNES, pas le booléen admin
 * « Différencier » : elle couvre gratuitement le tenant qui a coché la case puis
 * saisi deux fois le même texte.
 *
 * ⚠️ Consommateur UNIQUE : le nom accessible du lien de destination (`AxeSwitch`).
 * Le helper reste ici (et non inline dans le composant) : D7 est une règle produit,
 * pas un détail de rendu, et le second consommateur peut revenir.
 *
 * ⚠️ Depuis 25-6 son résultat n'est plus l'étiquette ENTIÈRE du lien mais son
 * COMPLÉMENT : le nom accessible commence par le texte visible (`libelleAxe`), et
 * ce libellé-ci vient après (« Espèce — Catalogue espèces », WCAG 2.5.3 Label in
 * Name). Quand il retombe sur le qualifieur, l'appelant n'écrit PAS d'`aria-label`
 * du tout — « Espèce — Par espèce » serait exactement la redondance que D7 proscrit.
 */
export function libelleDestination(
  currentTitle: string,
  otherTitle: string,
  destinationAxis: Axe,
): string {
  // ⚠️ Comparaison et test de vacuité sur la chaîne ROGNÉE : un titre admin réduit à
  // des espaces est truthy, il produisait un libellé blanc (« Espèce —    ») au lieu
  // de retomber sur le qualifieur — et « Obs » vs « Obs  » se lisait comme deux
  // mondes différenciés. Le libellé rendu est lui aussi rogné : il n'entre que dans
  // un nom accessible, où une bordure d'espaces n'a rien à faire.
  const autre = otherTitle.trim()
  return autre && autre !== currentTitle.trim() ? autre : qualifierAxe(destinationAxis)
}

/**
 * Libellé VISIBLE d'un segment du switch de monde (story 25-6, D4).
 *
 * ⚠️ Volontairement DISTINCT de `qualifierAxe` (`seoEspece.ts`), qui rend « Par
 * espèce » / « Par territoire » : ce dernier se lit bien DANS UNE PHRASE
 * (« Explorer Par espèce ») et mal sur une pastille de 2 mots. Deux besoins, deux
 * fonctions — ne pas dériver l'un de l'autre pour « factoriser ».
 *
 * ⚠️ Ce texte est le point d'ancrage de WCAG 2.5.3 (Label in Name) : c'est par lui
 * que DOIT commencer le nom accessible du segment, faute de quoi la commande vocale
 * (« clique sur Espèce ») ne trouve plus la cible.
 */
export function libelleAxe(axe: Axe): string {
  return axe === 'espece' ? 'Espèce' : 'Territoire'
}
