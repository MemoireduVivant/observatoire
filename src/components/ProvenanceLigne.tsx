// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LA LIGNE DE PROVENANCE (story `backlog-instances-gbif-5a-bloc-provenance`, D-5a-5).
 *
 * Une ligne de texte discret sous un bandeau de chiffres de tête : ni modale ni bouton, lisible
 * sans clic, sur téléphone compris. Un seul composant pour les six surfaces, qui ne connaît
 * qu'une chose : `useProvenance()`. Pas de provenance ⇒ `null`, aucun nœud dans le DOM (AC1).
 *
 * ⚠️ Les segments viennent de `formatLigneProvenance`, déjà ordonnés et sans séparateur : le
 * « · » est posé ICI, entre deux segments, donc la ligne ne commence jamais par un séparateur
 * quand un champ optionnel manque (AC13).
 *
 * ⚠️ Du texte réel, jamais `aria-hidden` (AC13). `text-gray-600` : contraste ≥ 7:1 sur blanc,
 * ≥ 4,5:1 sur les fonds clairs translucides de `.modern-card` et du fond de page.
 *
 * ⛔ Aucune icône : inutile ici, et un import de `lucide-react` dans un composant rendu côté
 * serveur fait échouer le prerender sans nommer la cause (panne mesurée le 2026-09-04,
 * `PreviewRejeteBanner`). Ce composant est client, mais rien ne justifie d'en prendre le risque.
 */

import { useProvenance } from './ProvenanceProvider'
import { formatLigneProvenance } from '@/lib/provenance'

export default function ProvenanceLigne({
  avecQualificatif = false,
  className = '',
}: {
  /**
   * `true` sur les surfaces dont les cellules sont à hauteur FIXE (en-tête étroit des accueils, `AxeBanner`) : le
   * qualificatif des espèces y est porté par cette ligne, faute de place sous « Espèces ».
   */
  avecQualificatif?: boolean
  className?: string
}) {
  const provenance = useProvenance()
  if (provenance === null) return null
  const segments = formatLigneProvenance(provenance, { avecQualificatif })
  return (
    <p
      data-testid="provenance-ligne"
      className={`text-xs leading-snug text-gray-600 ${className}`.trim()}
    >
      {segments.join(' · ')}
    </p>
  )
}
