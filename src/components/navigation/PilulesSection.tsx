// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LES PILULES D'UNE SECTION (story `backlog-sommaire-12`, AC7) : une rangée de boutons qui affichent
 * ou masquent les statistiques d'une section, sous son entrée du sommaire. La story 13a la réutilise
 * dans la page, sans la recopier.
 *
 * ⛔ **Elle ne décide de rien.** Les pilules arrivent toutes faites (`entreesDuSommaire`, noyau de
 * composition) : quelles clés, dans quel ordre, sous quel nom, dans quel état. Le clic appelle le
 * rappel de l'hôte, qui est la bascule même du chipset (`toggleStatVisibility` sur territoire,
 * `toggleStat` sur fiche) : même geste que la case, même état de store, même lien de partage, un seul
 * `stat_toggle`. Zéro import de store.
 *
 * ⚠️ **Un bouton stable, et pas les cases du chipset.** Les deux cases du chipset sont deux éléments
 * différents : basculer remplace l'élément, et le focus tombe sur `<body>`. Ici le même `<button>`
 * reste en place (clé React = la clé de la statistique) ; son nom, le libellé de la case, ne change
 * jamais ; seul `aria-pressed` porte l'état. Le panneau ne se ferme pas au clic.
 *
 * Peinture (story `backlog-sommaire-17`, D-S32, D17-3) : l'ancien dessin des cases du chipset, un
 * petit rectangle aux coins arrondis, sans croix ni numéro. Affichée : le fond du dégradé à son rang
 * (`fondDuRang`, rang lu dans `RangsDegradeContext`, la même carte que les cases cochées : une même
 * statistique, une même couleur), OPAQUE, texte `--color-on-degrade`. Masquée : le gris des
 * statistiques non affichées (`--color-stat-inactive`, texte blanc, contrat de `CaseInactive`) et un
 * « + » `aria-hidden` avant le nom. Le repère d'état n'est jamais la couleur seule : le « + » est là
 * si et seulement si la statistique est masquée. La pilule ne lit plus `.sommaire-pilule` ; seul son
 * anneau de focus lit `--pilule-accent` (posé par la page) ou, à défaut, `--color-toc-accent` (le
 * jeton du sommaire, mesuré sur sa surface). Hauteur : 36 px sous 1024 px, 28 px au-dessus (D-S33).
 * Aucune opacité héritée : sous une entrée grisée à 0, les pilules restent à plein contraste, sinon
 * on ne pourrait plus rallumer ce qu'on a éteint.
 */

import React from 'react'
import type { PiluleSommaire } from '@/lib/charts/composerAffichage'
import { fondDuRang } from '@/lib/charts/degradeDesStatistiques'
import { useRangsDegrade } from '@/contexts/RangsDegradeContext'

/** Le dessin commun, puis l'état (D17-3, D17-4, D17-5). */
const PILULE =
  'inline-flex min-h-9 lg:min-h-7 max-w-full items-center gap-1 rounded-lg border border-white/30 px-2 py-1 text-left text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--pilule-accent,var(--color-toc-accent))]'
const PILULE_AFFICHEE = 'text-(--color-on-degrade)'
// Le survol de la case (ombre, échelle), mais jamais `transition-all` : la pilule reste le même nœud
// à la bascule, et `transition-all` animerait à chaque bascule son fond et, à chaque focus, son anneau
// (de 3 px, la largeur par défaut d'un contour absent, vers 2 px).
const PILULE_MASQUEE = 'text-white transition-[box-shadow,scale] hover:shadow-md hover:scale-105'

export interface PilulesSectionProps {
  /** Le titre de la section : il nomme le groupe pour un lecteur d'écran. */
  titre: string
  pilules: readonly PiluleSommaire[]
  /** La bascule de l'hôte, la même que celle des cases du chipset. */
  onBasculer: (cle: string) => void
  /**
   * Le nom complet de la rangée, quand l'hôte le calcule (story 13a, AC12, AC20 : groupe sans titre,
   * compte des statistiques affichées). Absent : « Statistiques de la section {titre} ».
   */
  nom?: string
  /** La mise en page de la rangée ; absente, celle du panneau du sommaire. */
  className?: string
}

export default function PilulesSection({ titre, pilules, onBasculer, nom, className = 'flex flex-wrap gap-2 px-3 pb-2 pt-1' }: PilulesSectionProps) {
  const rangs = useRangsDegrade()
  if (pilules.length === 0) return null
  return (
    <div role="group" aria-label={nom ?? `Statistiques de la section ${titre}`} className={className}>
      {pilules.map(({ cle, libelle, active }) => {
        // Un libellé admin vide (`adminStatsLabels[cle] === ''`) ne doit pas donner un bouton sans
        // nom : le chipset a le même repli sur son `aria-label` (« Retirer cette statistique »).
        const nomPilule = libelle.trim() || 'Statistique sans titre'
        return (
          <button
            key={cle}
            type="button"
            aria-pressed={active}
            onClick={() => onBasculer(cle)}
            data-testid="sommaire-pilule"
            data-stat-key={cle}
            className={`${PILULE} ${active ? PILULE_AFFICHEE : PILULE_MASQUEE}`}
            // Une seule propriété, `background`, dans les deux états : le même nœud passe de l'un à
            // l'autre, et React refuse de mêler le raccourci et `backgroundColor` d'un rendu au suivant.
            // Variable écrite en clair : Tailwind n'émet le défaut de `@theme` que s'il la lit.
            style={{ background: active ? fondDuRang(rangs.get(cle)) : 'var(--color-stat-inactive)' }}
          >
            {/* L'écart `gap-1` tient lieu d'espace : une espace littérale entre deux enfants flex
                serait effacée. */}
            {!active && <span aria-hidden="true">+</span>}
            <span className="min-w-0 break-words">{nomPilule}</span>
          </button>
        )
      })}
    </div>
  )
}
