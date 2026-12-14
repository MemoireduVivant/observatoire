// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LE RÉSUMÉ DES FILTRES DU MENU DE L'ACCUEIL ESPÈCES, SOUS 1024 PX (story backlog-bandeau-7, D7-7).
 * Une seule ligne : « Modifier les filtres », qui dit combien de filtres sont actifs et ouvre un
 * écran à part, dans le même dialogue, dont le corps est le panneau de toujours (`FiltresPanel` :
 * ses pastilles et son « Tout effacer » en tête, puis ses lignes de choix).
 *
 * ⚠️ Plus court que le résumé des pages de détail (titre, « Tout effacer », pastilles, bouton),
 * et c'est mesuré : ici le résumé partage la hauteur du menu avec la LISTE des espèces, qui doit
 * garder 4 cartes à 390 × 664 sans sélection et 3 avec un taxon supra (AC2 de backlog-mobile-2).
 * Le résumé complet, même sans sa carte, lui laissait 294 px pour 296 sans sélection. Les
 * pastilles et « Tout effacer » ne disparaissent pas : ils sont en tête de l'écran « Filtres », et
 * le pied du menu propose « Effacer les filtres » quand plus aucune espèce ne reste.
 *
 * Il remplace l'accordéon liste/filtres du tiroir (backlog-mobile-2), qui n'existait que parce
 * que la liste et les filtres se partageaient la hauteur du tiroir.
 */

import React, { useState } from 'react'
import { EcranSuivant } from '@/components/filters/FeuilleEcranSuivant'
import { BoutonModifierFiltres, PiedRetourFiltres } from '@/components/filters/ResumeFiltresMenu'

interface ResumeFiltresEspecesProps {
  /** Le nombre de filtres actifs, celui du badge du bouton Menu (`activeTaxoCount`). */
  nb: number
  /** Le corps de l'écran « Filtres » : le panneau de filtrage, monté écran ouvert seulement. */
  children: React.ReactNode
}

export default function ResumeFiltresEspeces({ nb, children }: ResumeFiltresEspecesProps) {
  const [ecranFiltres, setEcranFiltres] = useState(false)
  const fermerEcran = () => setEcranFiltres(false)
  return (
    <div data-testid="menu-filtres-resume" className="shrink-0">
      <BoutonModifierFiltres onClick={() => setEcranFiltres(true)} dataTour="especes.tiroir-filtres" nb={nb} />
      {ecranFiltres && (
        <EcranSuivant titre="Filtres" onRetour={fermerEcran} testId="menu-filtres-ecran" imbrique pied={<PiedRetourFiltres onRetour={fermerEcran} />}>
          {children}
        </EcranSuivant>
      )}
    </div>
  )
}
