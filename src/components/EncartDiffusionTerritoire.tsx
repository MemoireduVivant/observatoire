// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * L'encart « Diffusion des observations » de la page territoire (story `backlog-sensibilite-11`,
 * D11-2 à D11-12, AC5 à AC8). Patron `BlocObservationsPerimetre` de la fiche espèce :
 *
 *   Diffusion des observations
 *   [ Toutes (59 signalées plus large) | Observées ici seulement ]   ← la SEULE commande (D11-3)
 *
 * ⛔ Plus de mention de la diffusion (`MENTION_DIFFUSION`) sous la commande, dans les deux
 * dispositions : retirée le 2026-10-23, elle prenait trop de place dans le bandeau latéral.
 * L'explication reste dans les mentions légales (§ diffusion) ; les PNG, les PDF et l'intégration,
 * qui sortent de la page, gardent la leur sous le signal `encart` ; la carte de la fiche espèce aussi.
 *
 * ⛔ Le choix agit sur TOUTE la page (filtre `selectedDiffusion` du store, lu par
 * `filterObservations`) : chiffres clés, graphiques, carte, liste. D'où sa place fixe, entre la
 * rangée de titre (ou le bandeau épinglé) et le cadre Filtres, quel que soit `kpi_placement`
 * (D11-11).
 *
 * Présence décidée par l'identité de la zone, jamais par les filtres (AC5) : la zone porte une
 * observation diffusée plus large hors filtres, ou « Observées ici seulement » est déjà posé (un
 * lien partagé doit pouvoir être défait). L'encart ne clignote donc jamais. Hors registre, hors
 * chipset, non masquable par le visiteur ; coupé par l'admin avec le signal `encart` (D11-1), et
 * alors le filtre ne s'applique plus du tout (D11-9, garde dans `urlUtils` et `filterUtils`).
 */
import { Layers, MapPin, MapPinned } from 'lucide-react'
import { SegmentedChoix } from '@/components/share/ui/ScopeSegmented'
import { useAppStore } from '@/store/useAppStore'
import { useDiffusionTerritoire } from '@/hooks/useDiffusionTerritoire'
import { useDiffusionAffichage } from '@/contexts/DiffusionAffichageContext'
import { encartDiffusionVisible } from '@/lib/diffusionAffichageCore'
import {
  LIBELLE_AFFICHER_ICI,
  LIBELLE_FILTRE_AFFICHER,
  TITRE_EXPLICATION_DIFFUSION,
  libelleAfficherToutes,
} from '@/lib/sensibilite/textesDiffusion'

type ChoixDiffusion = 'toutes' | 'ici'

export function EncartDiffusionTerritoire({ codeZone }: { codeZone: string }) {
  const visible = encartDiffusionVisible(useDiffusionAffichage())
  const observeesIci = useAppStore((s) => s.filters.selectedDiffusion === 'ici')
  const applyFilterEvent = useAppStore((s) => s.applyFilterEvent)
  const { mention, nbSignaleesHorsDiffusion } = useDiffusionTerritoire(codeZone, { compte: visible })

  if (!visible || !(mention || observeesIci)) return null

  const choisir = (choix: ChoixDiffusion) => {
    if ((choix === 'ici') === observeesIci) return
    applyFilterEvent({ filterKey: 'selectedDiffusion', value: choix === 'ici' ? 'ici' : null, source: 'EncartDiffusionTerritoire' })
  }

  return (
    <section className="modern-card p-3 sm:p-4" aria-labelledby="encart-diffusion-titre" data-testid="encart-diffusion">
      <h2
        id="encart-diffusion-titre"
        className="text-base font-semibold flex items-center gap-2 mb-2"
        style={{ color: 'var(--color-primary-ink-site)' }}
      >
        <MapPinned size={18} color="var(--color-accent-ink-site)" aria-hidden="true" />
        <span className="text-gradient">{TITRE_EXPLICATION_DIFFUSION}</span>
      </h2>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <SegmentedChoix<ChoixDiffusion>
          ariaLabel={LIBELLE_FILTRE_AFFICHER}
          value={observeesIci ? 'ici' : 'toutes'}
          onChange={choisir}
          empilerSousLg
          options={[
            { value: 'toutes', label: libelleAfficherToutes(nbSignaleesHorsDiffusion), icon: Layers },
            { value: 'ici', label: LIBELLE_AFFICHER_ICI, icon: MapPin },
          ]}
        />
      </div>
    </section>
  )
}

export default EncartDiffusionTerritoire
