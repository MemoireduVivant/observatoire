// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import RampSwatch from '../shared/RampSwatch'

/**
 * Ligne d'actions contextuelle d'une analyse cartographique ACTIVE — story
 * backlog-choroplethe-analyses-generiques (T3 / ADR-03 / ADR-04).
 *
 * Ce qui agit sur l'analyse qu'on vient d'allumer se rend AU MÊME ENDROIT qu'elle :
 * sa légende (la rampe), ses filtres, sa sortie. Trois zones, dans cet ordre de lecture :
 *
 *   `[RampSwatch + chevron]` · `[filtres]` · `[désactiver]`
 *
 * ⚠️ UN SEUL ARBRE DOM, deux mises en page (ADR-03) : `flex-col @md:flex-row`, jamais deux
 * blocs alternés par un rendu conditionnel. Deux blocs désynchroniseraient l'ordre de
 * tabulation entre étroit et large et doubleraient les tests — et jsdom n'évalue ni
 * `md:` ni `@md:`, donc aucun test unitaire ne verrait la divergence.
 *
 * ⚠️ **CONTAINER QUERY (`@container` + `@md:`), PAS media query (`md:`)** — correction
 * issue de la REVUE NAVIGATEUR de la story, et c'est exactement ce que ce gate sert à
 * attraper. L'ADR-03 disait « ≥ md : une ligne » en pensant à la largeur de l'ÉCRAN. Or
 * cette ligne vit dans la sidebar, large d'environ **250 px** quel que soit l'écran : un
 * `md:flex-row` déclenché à 768 px de VIEWPORT écrasait les trois zones l'une sur l'autre
 * — chip du filtre par-dessus « Désactiver », champ de recherche réduit à une pastille.
 * Le critère utile n'est pas « l'écran est large » mais « MA BOÎTE est large ». Précédent
 * maison : `CadreTaxonInline` (story 26-12, T7), née de la même revue.
 *
 * ⚠️ Le seuil de `@md` est **448 px (28 rem) de CONTENEUR**, pas 768 px de viewport (échelle
 * container Tailwind 4 par défaut, aucun `--container-*` surchargé dans `globals.css`). Ne
 * pas lire l'ADR-03 « ≥ md » comme un seuil d'écran : les deux nombres n'ont ni la même
 * valeur ni le même référent, et c'est précisément la confusion qui a produit le bug.
 *
 * Conséquence assumée : dans la sidebar d'aujourd'hui (~250 px), la ligne est TOUJOURS
 * empilée. Ce n'est pas une classe morte pour autant — elle bascule dès que son conteneur
 * dépasse 448 px (sidebar en feuille tablette, panneau large), sans qu'aucun code ne change.
 *
 * ⚠️ Composant PRÉSENTATIONNEL PUR : aucun accès au store, aucun fetch. Les filtres
 * arrivent par un slot (`filtres`) et la sortie par un handler (`onDisable`) — même
 * discipline que `RampSwatch`. C'est ce qui permet au test de généricité (ADR-05) de
 * monter la ligne d'une analyse factice sans monter la moitié de l'accueil.
 *
 * ⚠️ Le curseur d'opacité N'ENTRE PAS dans cette ligne (T5) : trois zones, pas quatre —
 * il a besoin de toute la largeur pour rester manipulable. Il se rend SOUS elle.
 */
interface AnalyseActionsRowProps {
  /** Stops de la rampe RÉELLEMENT peinte (déjà passée par `choroplethClasses`). */
  stops: readonly string[]
  /** Libellé de l'analyse active — sert les `aria-label`, jamais un « ✕ » nu. */
  analyseLabel: string
  /** Sortie de l'analyse. MÊME réducteur que re-cliquer l'analyse active (ADR-02). */
  onDisable: () => void
  /**
   * Ouverture du sélecteur de rampes (story `backlog-rampes-librairie-et-selecteur`).
   * ⚠️ ABSENT ⇒ le chevron n'est PAS rendu : aucun contrôle mort tant que la story aval
   * n'est pas livrée. Cette story pose le chevron et sa place, pas ce qu'il ouvre.
   */
  onOpenRampPicker?: () => void
  /**
   * Le sélecteur est-il DÉPLIÉ ? Alimente `aria-expanded` (story
   * `backlog-rampes-librairie-et-selecteur`, T4). Défaut `false` : la story amont posait le
   * chevron avant qu'il n'ouvre quoi que ce soit, et son `aria-expanded={false}` en dur
   * devait devenir vrai le jour où il ouvrirait vraiment — c'est aujourd'hui.
   */
  rampPickerOuvert?: boolean
  /** Slot des filtres de l'analyse (aujourd'hui `ChoroplethTaxoSearch`). */
  filtres?: ReactNode
}

export default function AnalyseActionsRow({
  stops,
  analyseLabel,
  onDisable,
  onOpenRampPicker,
  rampPickerOuvert = false,
  filtres,
}: AnalyseActionsRowProps) {
  return (
    // ⚠️ Deux nœuds et non un : un élément ne peut pas interroger SA PROPRE taille
    // (`@container` établit le conteneur, `@md:` est lu par les DESCENDANTS). Le
    // `data-testid` reste sur la racine — c'est le point d'ancrage des tests.
    <div data-testid="analyse-actions-row" className="@container mt-2 px-3">
      <div className="flex flex-col @md:flex-row @md:items-center gap-2">
        {/* Zone 1 — la légende de l'analyse, et le geste qui la changera. */}
        <div className="flex items-center gap-1.5 w-full @md:w-28 shrink-0">
          <RampSwatch stops={stops} className="flex-1" />
          {onOpenRampPicker && (
            <button
              type="button"
              onClick={onOpenRampPicker}
              // `aria-expanded` posé dès la story amont, alors que le chevron n'ouvrait
              // encore rien : il porte maintenant l'état RÉEL du dépliage. C'est
              // exactement pourquoi il avait été mis d'avance — pas ajouté après coup,
              // quand plus personne n'y pense.
              aria-expanded={rampPickerOuvert}
              aria-label={`Changer la rampe de couleurs de « ${analyseLabel} »`}
              className="shrink-0 min-h-11 min-w-11 @md:min-h-0 @md:min-w-0 flex items-center justify-center rounded-lg p-1 text-(--color-accent-ink-site) hover:opacity-80 transition-opacity"
            >
              <ChevronDown
                size={14}
                aria-hidden="true"
                // Rotation du chevron = redondance visuelle d'`aria-expanded`, jamais son
                // remplaçant. `transition-transform` seule : la rotation d'une icône de
                // 14 px n'est pas du mouvement au sens `prefers-reduced-motion`.
                className={`transition-transform ${rampPickerOuvert ? 'rotate-180' : ''}`}
              />
            </button>
          )}
        </div>

        {/* Zone 2 — ce qui filtre CETTE analyse. `min-w-0` : sans lui, le champ de
            recherche refuse de rétrécir dans le `flex-row` large (largeur mini du
            contenu) et pousse « Désactiver » hors de la card. */}
        <div className="flex-1 min-w-0">{filtres}</div>

        {/* Zone 3 — la sortie. Accent en style SECONDAIRE (jamais de fond plein) : sortir
            ne doit pas être aussi attirant qu'entrer. Reprise de l'ADR-03 de
            `backlog-couches-panneau-cosmetique`, dont ce bouton vient. */}
        <button
          type="button"
          onClick={onDisable}
          className="shrink-0 min-h-11 @md:min-h-0 flex items-center justify-center text-center text-xs text-(--color-accent-ink-site) hover:underline focus-visible:underline underline-offset-2 hover:opacity-80 transition-[color,opacity]"
        >
          Désactiver la carte choroplèthe
        </button>
      </div>
    </div>
  )
}
