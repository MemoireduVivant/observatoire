// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Pilule d'état UNIQUE de la fiche — « Non filtré » (story backlog-pilule-etat-unique).
 *
 * SOURCE UNIQUE du badge affiché sur une surface de fiche qui NE REFLÈTE PAS les filtres actifs :
 * les 24 cartes via `FichePromotedChartCard`, le KPI, la carte de répartition, la table espèces.
 * Un seul libellé, un seul style, jamais N variantes. Distincte de la notice GLOBALE
 * `FicheTropLargeNotice` (bandeau en tête) : ici c'est le signal PAR surface.
 *
 * ⚠️ **Le nom du fichier est faux — dette de nommage ASSUMÉE** (D2). Ce composant ne dit plus
 * « Lecture seule » : il a absorbé « Filtres indisponibles » et porte désormais le message
 * SORTANT (l'état de la donnée). Le fichier n'a PAS été renommé dans la story qui a fait ce
 * changement : un renommage de fichier superposé à un changement de libellé ET à un renommage de
 * testid aurait produit trois diffs illisibles empilés. À reprendre séparément si la dette gêne.
 *
 * ⚠️ **D6 — un seul style : `InfoPill` accent coloré.** Le gris et le `cursor-not-allowed` de
 * l'ex-`FiltresIndisponiblesPill` ont disparu, et ce n'est pas cosmétique : une pilule grisée se
 * lit comme un CONTRÔLE DÉSACTIVÉ — or il ne manque rien ici, il y a une information positive à
 * transmettre sur ce qu'on regarde ; grise, elle disparaît au moment où elle compte. Et
 * `cursor-not-allowed` promettait un bouton qui n'a jamais existé.
 *
 * Présentationnel pur, `InfoPill` (icône `Eye`), a11y : le sens passe par le texte.
 * ⚠️ `InfoPill` (partagé avec le TERRITOIRE) n'est pas modifié — le `data-testid` est porté par un
 * conteneur `inline-flex` neutre, jamais par la pilule partagée.
 */
import { Eye } from 'lucide-react'
import InfoPill from '@/components/ui/InfoPill'
import {
  NON_FILTRE_LABEL,
  NON_FILTRE_TITLE,
  NON_FILTRE_ARIA,
} from '@/lib/fiches/ficheDegradeMessages'

export interface LectureSeulePillProps {
  /**
   * `data-testid` du conteneur (ancrage E2E par surface : `non-filtre-{statKey}`,
   * `non-filtre-fiche.kpi`, `non-filtre-fiche.map`, `especes-non-filtre`). Absent ⇒ aucun
   * attribut posé (surfaces sans ancrage).
   */
  testId?: string
}

export default function LectureSeulePill({ testId }: LectureSeulePillProps = {}) {
  return (
    <span data-testid={testId} className="inline-flex">
      <InfoPill
        icon={Eye}
        label={NON_FILTRE_LABEL}
        ariaLabel={NON_FILTRE_ARIA}
        title={NON_FILTRE_TITLE}
      />
    </span>
  )
}
