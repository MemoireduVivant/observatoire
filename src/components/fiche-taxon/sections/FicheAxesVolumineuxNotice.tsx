// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Message HONNÊTE du mode dégradé « taxon trop volumineux » (Epic 17, story 17-7 — T4/T6,
 * AC-7.5b / AC-7.6c). Affiché À LA PLACE des axes grain-ligne (« Affiner sous ce <rang> » /
 * Liste Rouge / réglementaire) quand le KPI annonce `donneesVolumineuses` (nb_obs > seuil 17-2) :
 * le dataset grain-ligne n'est PAS fetché (skip avant requête, 17-5) → les axes lourds
 * seraient sinon masqués SILENCIEUSEMENT, indistincts de l'auto-masquage `availableAxes`.
 *
 * Pourquoi un message DÉDIÉ (≠ masquage muet) : `availableAxes` masque un axe SANS donnée
 * (résultat, silencieux à dessein) ; ici l'axe AURAIT des valeurs, mais on ne charge pas le
 * dataset (trop gros). L'utilisateur doit comprendre que c'est le VOLUME, pas l'absence de
 * données (sinon « bug : pourquoi pas de filtre taxo sur les Oiseaux ? »).
 *
 * ⚠️ Texte ADAPTÉ par 17-7 (Option C, AC-7.6c) : les filtres lieu/mois/année **recalculent
 * désormais** réellement les totaux côté serveur (re-fetch paramétré), ils ne sont plus
 * « seulement utilisables en lecture ».
 *
 * ⚠️ Texte RÉ-ÉCRIT par prep-postepic17-8 (AC-8.5b) : le mot « sous-taxon » a DISPARU du
 * message — la navigation descendante (`FicheSousGroupesDescente`, juste au-dessus) couvre
 * désormais le sous-taxon par NAVIGATION (ouvrir la fiche de l'enfant R+1). SEULE l'exploration
 * FINE par STATUT (catégorie Liste rouge / réglementaire en ENTRÉE, axes grain-ligne, D-STATS.3)
 * reste indisponible sur ce volume (NO-GO du 2026-06-18, dette acceptée) — c'est ce que
 * ce message dit. Carte (17-6) + calendrier (17-4) restent OPÉRANTS. Garantie A3 « ~80 % de la
 * valeur conservée même dégradé ».
 *
 * a11y : le SENS passe par le TEXTE (jamais la couleur seule), icône décorative
 * (`aria-hidden`). Tailwind only, présentationnel pur.
 */

import { Info } from 'lucide-react'
import type { TaxonRangSupra } from '@/lib/taxonRang'

/** Intitulé du rang (élision correcte) — « ce règne », « cet ordre »… */
const RANG_DEMONSTRATIF: Record<TaxonRangSupra, string> = {
  regne: 'ce règne',
  phylum: 'cet embranchement',
  classe: 'cette classe',
  ordre: 'cet ordre',
  famille: 'cette famille',
}

export interface FicheAxesVolumineuxNoticeProps {
  /** Rang supra de la fiche — précise « sous {ce règne} » dans le message. */
  rang: TaxonRangSupra
}

export default function FicheAxesVolumineuxNotice({ rang }: FicheAxesVolumineuxNoticeProps) {
  return (
    <div
      data-testid="fiche-axes-volumineux-notice"
      className="mt-2 pl-3 border-l-2 border-amber-300/50 flex flex-col gap-1"
    >
      <p className="flex items-center gap-1.5 text-xs font-medium text-gray-600">
        <Info size={13} aria-hidden="true" className="shrink-0 text-amber-500" />
        Exploration fine par statut (Liste rouge / réglementaire) indisponible sous{' '}
        {RANG_DEMONSTRATIF[rang]}&nbsp;: trop d&apos;observations à charger.
      </p>
      <p className="text-xs text-muted-text italic pl-[1.4rem]">
        Les filtres lieu, mois et année (ci-dessus) recalculent bien les chiffres affichés ;
        la carte et le calendrier restent pleinement utilisables. Pour explorer un sous-groupe,
        ouvrez sa fiche via les liens ci-dessus.
      </p>
    </div>
  )
}
