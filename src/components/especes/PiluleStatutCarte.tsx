// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * `PiluleStatutCarte` — la pastille Liste rouge des cards `/especes`, devenue une **porte**
 * (story `backlog-statuts-s5`).
 *
 * ⚠️ **Une porte, pas un verdict.** Mesuré sur une base réelle le 2026-08-05 : **276 pilules (12,3 %)**
 * affichent un code MOINS grave qu'une autre ligne Liste rouge de la même espèce — la *Salamandre
 * tachetée* est `LC` sur la carte et `VU` ailleurs. Ce n'est pas un défaut : la portée tranche
 * avant la gravité (`PRIORITE_SELECTION_PORTEE`, S1/C1). C'est précisément ce que le marqueur
 * `+N` et le lien vers le bloc statuts existent pour racheter — sans quoi la card affirmerait
 * seule un verdict qu'elle n'a pas les moyens de rendre.
 *
 * ⚠️ **L'infobulle au survol n'existe pas au doigt.** Le `title` est un COMPLÉMENT (AC4) : tout
 * ce qu'il dit est aussi dans l'`aria-label`, et le chemin vers la vérité complète est le lien
 * lui-même. Le projet a déjà payé la leçon d'un libellé qui ne vivait qu'au survol.
 *
 * ⚠️ **Aucun marqueur orphelin** (décision D2 du cadrage) : 170 espèces portent un statut Liste
 * rouge dont le code retenu est masqué (`NA`/`NE`), dont 26 avec une menace ailleurs. Un `+4`
 * sans pastille ne dirait ni de quoi il parle ni quelle en est la gravité — et le remède réel est
 * un correctif de SÉLECTION (`classifyStatuts`, donc le badge de la fiche aussi), pas de rendu.
 * Consigné au travail différé.
 *
 * ── Cible tactile : 44 × 24, et pas 44 × 44 (décision D3) ────────────────────────────────
 * La card fait 68 px de haut pour trois lignes. Une zone de 44 px **de haut** couvrirait la card
 * entière et volerait à l'overlay de sélection les clics du titre : le geste « je sélectionne »
 * deviendrait « je quitte la page ». WCAG 2.2 **AA** (24 × 24) est tenu ; **AAA** (44 × 44) ne
 * l'est pas, et l'atteindre coûterait une régression d'interaction.
 * ⛔ La largeur est du **rembourrage en flux**, jamais un calque absolu : un calque de 44 px
 * centré sur une pastille de 26 px déborderait sur le titre et lui volerait ses clics — le même
 * bug, par l'autre porte.
 */
import React from 'react'
import LienInterne from '@/components/LienInterne'
import { LrCategoryBadge, estCategorieAffichable } from '@/components/especes/LrCategoryBadge'
import { getIucnCategoryLabel } from '@/lib/especeStatuts'

export interface PiluleStatutCarteProps {
  /** Code UICN retenu (`lr_categorie`). Absent / masqué ⇒ aucune pilule, aucun lien. */
  code?: string | null
  /** Libellé de la portée de la ligne retenue (`lr_portee`), résolu serveur. */
  portee?: string | null
  /** Nombre de lignes Liste rouge portées par l'espèce (`lr_nb_statuts`). */
  nbStatuts?: number | null
  /** Nom affiché de l'espèce — l'`aria-label` doit dire DE QUOI il parle. */
  titre: string
  /** URL de la fiche, ancrée sur le bloc statuts (`ANCRE_STATUTS_ESPECE`). */
  href: string
  /** Card sélectionnée : le marqueur passe sur fond dégradé. */
  selected?: boolean
}

/**
 * Phrase commune au `title` et à l'`aria-label`.
 *
 * ⚠️ **« statuts Liste rouge », jamais « statuts de conservation »** : le compte porte sur les
 * seules lignes LR que la card a sous la main, et **712 espèces sur 2 415** en portent davantage
 * (le *Sonneur à ventre jaune* a 4 lignes LR pour 14 statuts de conservation). L'exemple d'AC3
 * disait « statuts de conservation » ; la mesure dit que ce serait faux.
 */
export function libellePilule(
  code: string,
  portee: string | null | undefined,
  nbStatuts: number
): string {
  const upper = code.trim().toUpperCase()
  const categorie = getIucnCategoryLabel(upper)
  // ⚠️ **Le code visible ouvre la phrase — WCAG 2.5.3 « Label in Name », niveau A.** Le seul
  // texte que l'utilisateur VOIT sur ce contrôle est le code (`VU`) ; s'il n'apparaît pas dans
  // le nom accessible, « cliquer VU » en commande vocale ne matche rien et la pilule devient
  // inatteignable à la voix. La story argumente longuement sur un critère AA (2.5.8, cible
  // tactile) — celui-ci est de niveau A et coûtait une concaténation.
  // `CR*` n'a volontairement pas de libellé court (décision C1, AC2 : son intitulé source est une
  // phrase, pas un nom de catégorie) ⇒ `getIucnCategoryLabel` replie sur le code. On ne le
  // répète alors pas : « CR*, Liste rouge… », jamais « CR* — CR*, … ».
  const tete = categorie === upper ? upper : `${upper} — ${categorie}`
  const source = portee ? `Liste rouge ${portee.toLocaleLowerCase('fr-FR')}` : 'Liste rouge'
  const autres = nbStatuts > 1 ? `, ${nbStatuts} statuts Liste rouge` : ''
  return `${tete}, ${source}${autres}`
}

function PiluleStatutCarteComponent({
  code,
  portee,
  nbStatuts,
  titre,
  href,
  selected = false,
}: PiluleStatutCarteProps) {
  // Même prédicat que la pastille elle-même : sans peinture, pas de porte (sinon un lien
  // focusable et invisible resterait dans l'ordre de tabulation de la liste).
  if (!estCategorieAffichable(code)) return null

  // `Number.isInteger`, pas `isFinite` : `2.5` passait, et rendait littéralement « +1.5 » sur la
  // card plus « 2.5 statuts Liste rouge » dans l'`aria-label`. Un compte de lignes ne peut être
  // qu'un entier positif — tout le reste est un payload abîmé, qui retombe sur « une seule ».
  const n = typeof nbStatuts === 'number' && Number.isInteger(nbStatuts) && nbStatuts >= 0
    ? nbStatuts
    : 1
  // Le marqueur compte les AUTRES : la pastille en montre déjà un.
  const autres = Math.max(0, n - 1)
  const phrase = libellePilule(code as string, portee, n)

  return (
    <LienInterne
      href={href}
      // `pointer-events-auto` : le contenu de la card est `pointer-events-none` pour que les
      // clics « corps » retombent sur l'overlay de sélection. Ce lien en est un SIBLING dans le
      // DOM, jamais un descendant — c'est ce qui tient la levée de `nested-interactive` (AC1 de
      // prep-postepic10-1) tout en rendant la pastille cliquable.
      // ⚠️ **`justify-center` n'est PAS cosmétique — c'est la moitié de la décision D3.** En
      // `flex-start` (le défaut), la pastille reste collée à gauche et les ~18 px de rembourrage
      // s'accumulent ENTIÈREMENT à sa DROITE, c'est-à-dire contre le titre : viser le début du nom
      // de l'espèce et rater de 10 px vers la gauche faisait quitter `/especes` au lieu de
      // sélectionner la card. C'est exactement l'asymétrie de punition que D3 invoque pour refuser
      // 44 × 44 — évitée en superposition (pas de calque absolu), pas en adjacence. Centré, le
      // rembourrage se répartit et son côté gauche mange la marge de la card, pas le titre.
      // jsdom n'a pas de layout : aucun test ne peut voir ça, seule la revue navigateur le peut.
      className="pointer-events-auto shrink-0 inline-flex items-center justify-center gap-1 min-w-11 min-h-6 rounded-full transition-all duration-200 hover:drop-shadow-md focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--color-primary)"
      aria-label={`${phrase}, voir le détail sur la fiche de ${titre}`}
      title={`${phrase}. Voir le détail.`}
    >
      {/* ⚠️ `titre={null}` : sans lui, DEUX `title` imbriqués se disputent le survol, et c'est le
          plus pauvre (celui de la pastille, qui ignore la portée et le nombre) qui gagne au-dessus
          de la pastille elle-même. Le survol dirait alors moins que le clavier. */}
      <LrCategoryBadge code={code} titre={null} />
      {autres > 0 && (
        // ⚠️ **Non coloré, et `aria-hidden`** (AC2). Non coloré : une quatrième teinte hors
        // échelle UICN ne se lirait pas « gravité inconnue », elle se rangerait quelque part sur
        // l'échelle sans qu'on sache où. `aria-hidden` : l'`aria-label` du lien dit déjà le
        // nombre, et le laisser lisible le ferait annoncer deux fois.
        <span
          aria-hidden="true"
          className={`text-xs font-medium leading-none tabular-nums ${
            selected ? 'text-white/85' : 'text-gray-500'
          }`}
        >
          +{autres}
        </span>
      )}
    </LienInterne>
  )
}

/** Mémoïsé : la liste virtualisée monte/démonte beaucoup de cards au scroll. */
export const PiluleStatutCarte = React.memo(PiluleStatutCarteComponent)
export default PiluleStatutCarte
