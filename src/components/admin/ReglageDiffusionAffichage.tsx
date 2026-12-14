// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Le réglage de `diffusion_affichage` (stories `backlog-sensibilite-7` puis `-11`, AC15) : quatre
 * cases à cocher natives dans un `fieldset`, présentationnel (valeur résolue en entrée, signal et
 * état en sortie). Monté par `StatistiquesPanel` sur la page Territoires › Graphiques.
 *
 * Libellés au guide de rédaction de l'admin : ils nomment ce que voit le visiteur, jamais la clé ni
 * la règle de diffusion. Sous chaque case, ce que la page perd quand elle est décochée : un fait,
 * sans injonction ni fenêtre de confirmation. Pas d'alerte quand les quatre sont décochées (D11-1 :
 * le gestionnaire assume ce choix).
 */
import { useId } from 'react'
import { TEINTE_AIDE, TEINTE_LIBELLE } from './kit/teintes'
import type { DiffusionAffichage, SignalDiffusion } from '@/lib/diffusionAffichageCore'

const CASES: readonly { signal: SignalDiffusion; libelle: string; aide: string }[] = [
  {
    signal: 'encart',
    libelle: 'Afficher l’encart « Diffusion des observations »',
    aide: 'Décochée, la page n’a plus l’encart ni son choix « Observées ici seulement », et les images et les PDF exportés ne portent plus la phrase qui explique la diffusion.',
  },
  {
    signal: 'hachures',
    libelle: 'Hachurer les mois et les jours non localisés',
    aide: 'Décochée, les graphiques par mois et le calendrier n’ont plus de hachures ni de légende pour ces observations, à l’écran comme dans les images exportées.',
  },
  {
    signal: 'pilules',
    libelle: 'Afficher l’étiquette « signalée dans … » dans la liste des espèces',
    aide: 'Décochée, une espèce dont aucune observation n’est localisée dans le territoire se présente dans la liste comme les autres.',
  },
  {
    signal: 'compteursCarte',
    libelle: 'Afficher le compteur de la carte des observations',
    aide: 'Décochée, la carte n’indique plus combien d’observations elle ne dessine pas.',
  },
]

export function ReglageDiffusionAffichage({
  valeur,
  onChange,
}: {
  valeur: DiffusionAffichage
  onChange: (signal: SignalDiffusion, visible: boolean) => void
}) {
  const nom = useId()
  return (
    <fieldset className="space-y-3" data-testid="reglage-diffusion-affichage">
      <legend className={`text-sm font-medium ${TEINTE_LIBELLE} mb-2`}>
        Signaler sur la page territoire les observations diffusées à une échelle plus large
      </legend>
      {CASES.map((c) => {
        const id = `${nom}-${c.signal}`
        return (
          <div key={c.signal} className="flex items-start gap-3">
            <input
              id={id}
              type="checkbox"
              checked={valeur[c.signal]}
              onChange={(e) => onChange(c.signal, e.target.checked)}
              aria-describedby={`${id}-aide`}
              className="mt-1 cursor-pointer"
            />
            <div>
              <label htmlFor={id} className={`block text-sm font-medium ${TEINTE_LIBELLE} cursor-pointer`}>
                {c.libelle}
              </label>
              <p id={`${id}-aide`} className={`text-xs ${TEINTE_AIDE} mt-0.5`}>
                {c.aide}
              </p>
            </div>
          </div>
        )
      })}
      <p className={`text-xs ${TEINTE_AIDE}`}>
        La colonne de précision des exports de données et la section « Diffusion des observations » des mentions légales restent toujours présentes.
      </p>
    </fieldset>
  )
}
