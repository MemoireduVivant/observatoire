// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LE BANDEAU LATÉRAL DES PAGES DE DÉTAIL (story `backlog-bandeau-5-contenant-bandeau`, D-S22,
 * D-S24, D-S28, amendée par `backlog-bandeau-9`, D-S31). Le second contenant du contenu de la page :
 * le premier est le menu plein écran sous 1024 px (`MenuPage`, story `backlog-bandeau-3`), celui-ci
 * est la colonne de gauche à partir de 1024 px, en disposition `lateral`.
 *
 * Ce module est un CONTENANT : il ne lit aucun store, aucune clé admin, aucun gabarit. L'hôte
 * (la page territoire, les deux explorables de fiche) décide par `bandeauLateralActif` et lui
 * passe ce qu'il rend.
 *
 * ## Ce qu'il porte, de haut en bas
 *
 * 1. `tete` : LA tête de la page (retour, `h1`, actions, chiffres de tête), montée une seule fois.
 *    Elle n'est ni copiée ni extraite : l'hôte la rend ici au lieu de la rendre en tête de `<main>`.
 *    Une seule `ShareExportModal`, un seul `h1`.
 * 2. `sousLaTete` : ce qui suit la tête à toutes les largeurs (chiffres clés épinglés, diffusion).
 * 3. `outils` : ce qui n'existe qu'à partir de 1024 px (le résumé des filtres, le sommaire). Sous
 *    1024 px, le menu de la page les porte : le bloc est en `display: none`, hors de l'arbre
 *    d'accessibilité (un seul `<nav>` « Sections de la page » exposé).
 *
 * ## La bascule est en CSS
 *
 * Sous 1024 px, la rangée, le bandeau latéral, son défileur et l'enveloppe du premier niveau sont
 * en `display: contents` (`max-lg:contents`) : la tête, puis ce qui la suit, sont des cadres de la
 * pile de `<main data-pile-cadres>`, dans l'ordre et avec l'écart de `classique`. À partir de 1024
 * px, le bandeau latéral est une colonne `sticky` de 320 px, bornée à la hauteur de la fenêtre,
 * qui défile seule (`overscroll-contain`). ⛔ Jamais `fixed` : le pied de page passerait dessous.
 *
 * ## Le défileur est le conteneur nommé `bandeau` (story `backlog-bandeau-8`, D8-8, D8-9)
 *
 * `lg:@container/bandeau` : ce qui est monté dedans lit sa largeur par `@max-md/bandeau:` (les
 * chiffres clés compacts, `ChiffresCompacts` ; la diffusion empilée, `SegmentedChoix`). Préfixé
 * `lg:` : sous 1024 px, le défileur est en `display: contents` et aucun conteneur `bandeau` n'existe,
 * toutes ces variantes y sont inertes. ⛔ Toujours NOMMÉ : une requête anonyme vise l'ancêtre
 * conteneur le plus proche, et une carte devenue conteneur la capterait en silence (garde
 * `conteneursNommesCablage.test.ts`). Le confinement `inline-size` ne fait pas du défileur le bloc
 * conteneur de l'écran « Filtres » (`absolute inset-0`) : il reste posé sur le bandeau `sticky`.
 *
 * L'ascenseur respire : `lg:pr-3` écarte la barre superposée (macOS par défaut) des cartes, et
 * `lg:[scrollbar-gutter:stable]` réserve la place d'une barre classique (Windows, macOS « toujours
 * afficher ») pour que rien ne saute quand l'arbre du sommaire s'ouvre et que l'ascenseur apparaît.
 *
 * ## La colonne des graphiques est le conteneur nommé `colonne` (story `backlog-bandeau-9`, D-S31)
 *
 * `lg:@container/colonne` : la règle `@container colonne` de `globals.css` met les grilles de
 * groupe et le duo « En quelques mots » des fiches sur une piste tant que la colonne est plus
 * étroite que la grille du classique à 1024 px (976 px) ; au-delà, les demi-largeurs se placent
 * côte à côte, avec les paires du classique. Une mesure de boîte, pas un gabarit : rien ici ne lit
 * l'écran. Préfixé `lg:` pour la même raison que le défileur. Le confinement `inline-size` n'est
 * pas un confinement de mise en page : la colonne ne devient le bloc conteneur d'aucun `fixed`
 * (sonde de `demi-largeurs-lateral-bandeau-9.spec.ts`).
 *
 * ## Le contrat d'écran suivant
 *
 * « Modifier les filtres » ouvre l'écran « Filtres » DANS le bandeau latéral (`EcranSuivant`), qui
 * n'est pas modal : ni `FocusLock`, ni `role="dialog"`, ni `inert` posé sur la page. Le
 * `FeuilleEcranSuivant` enveloppe tout le contenu du bandeau latéral, tête comprise : pendant que
 * l'écran est ouvert, ce qu'il couvre est `inert`. L'écran couvre le bandeau latéral entier : son
 * bloc conteneur est le bandeau `sticky` (positionné), ancêtre du défileur, donc il ne défile pas
 * avec lui. Escape de repli (Safari, sans `CloseWatcher`) : écouté sur le bandeau latéral seulement,
 * jamais sur `document`, il dépile le plus haut des retours.
 *
 * Inactif (`classique`, mode présentation), il rend `tete` puis `children`, le DOM d'avant la story.
 */

import React, { useCallback, useRef } from 'react'
import { FeuilleEcranSuivant, usePublierCompteFeuille, type InscrireRetour } from '@/components/filters/FeuilleEcranSuivant'
import { closeWatcherDisponible } from '@/hooks/useFermetureFeuille'
import { useFermerSousSeuil } from '@/hooks/useFermerSousSeuil'

/** Le nom de la colonne, pour les tests et le CSS. */
export const ATTR_BANDEAU_LATERAL = 'data-bandeau-lateral'

export interface MiseEnPageLateraleProps {
  /** `bandeauLateralActif(...)`, calculé une fois par l'hôte. */
  actif: boolean
  tete: React.ReactNode
  /** Ce qui suit la tête à toutes les largeurs. Ignoré inactif : l'hôte le rend à sa place. */
  sousLaTete?: React.ReactNode
  /** Ce qui n'existe qu'à partir de 1024 px. Ignoré inactif. */
  outils?: React.ReactNode
  /**
   * Le libellé du nombre d'observations (« 47 003 observations ») que l'écran de choix reprend
   * (« ← Retour · 47 003 observations »), comme le pied d'une feuille. `null` ou absent : « Retour ».
   */
  compte?: string | null
  /** La colonne des graphiques (et, sous 1024 px, la barre du menu de la page). */
  children: React.ReactNode
}

/** Publie le nombre pour les écrans suivants (contrat de `FeuilleEcranSuivant`), ne rend rien. */
function PublierCompte({ compte }: { compte: string | null }) {
  usePublierCompteFeuille(compte)
  return null
}

export default function MiseEnPageLaterale({ actif, tete, sousLaTete, outils, compte = null, children }: MiseEnPageLateraleProps) {
  // Les retours des écrans suivants, en pile (patron de `MenuPage`) : Escape de repli ferme le plus
  // haut. Là où `CloseWatcher` existe, chaque écran pose le sien et cet écouteur se tait.
  const retours = useRef<Array<() => void>>([])
  const inscrireRetour = useCallback<InscrireRetour>((retour) => {
    retours.current.push(retour)
    return () => {
      retours.current = retours.current.filter((r) => r !== retour)
    }
  }, [])
  const surTouche = useCallback((e: React.KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented || closeWatcherDisponible()) return
    const dernier = retours.current[retours.current.length - 1]
    if (!dernier) return
    e.preventDefault()
    dernier()
  }, [])

  useFermerSousSeuil(actif, retours)

  if (!actif) {
    return (
      <>
        {tete}
        {children}
      </>
    )
  }

  return (
    <div data-mise-en-page-laterale className="max-lg:contents lg:flex lg:items-start lg:gap-espace-cadre">
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- délégation : Échap remonte des contrôles du bandeau et ferme l'écran suivant */}
      <div
        {...{ [ATTR_BANDEAU_LATERAL]: '' }}
        onKeyDown={surTouche}
        className="max-lg:contents lg:sticky lg:top-[calc(1rem_+_env(safe-area-inset-top))] lg:flex lg:h-[calc(100svh_-_2rem_-_env(safe-area-inset-top))] lg:w-80 lg:shrink-0 lg:flex-col lg:self-start"
      >
        <div
          data-bandeau-lateral-defilement
          className="max-lg:contents lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overflow-x-hidden lg:overscroll-contain lg:pb-1 lg:pr-3 lg:[scrollbar-gutter:stable] lg:@container/bandeau"
        >
          <FeuilleEcranSuivant
            inscrireRetour={inscrireRetour}
            classePremierNiveau="max-lg:contents lg:flex lg:flex-col lg:gap-espace-cadre"
            classeEmplacement="max-lg:hidden"
          >
            <PublierCompte compte={compte} />
            {tete}
            {sousLaTete}
            {outils && (
              <div data-bandeau-lateral-outils data-print-hide className="max-lg:hidden flex flex-col gap-espace-cadre">
                {outils}
              </div>
            )}
          </FeuilleEcranSuivant>
        </div>
      </div>
      <div data-une-colonne className="max-lg:contents lg:@container/colonne lg:flex lg:min-w-0 lg:flex-1 lg:flex-col lg:gap-espace-cadre">
        {children}
      </div>
    </div>
  )
}
