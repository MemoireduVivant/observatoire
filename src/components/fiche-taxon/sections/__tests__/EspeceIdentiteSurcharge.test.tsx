// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le H1 de la fiche espèce suit la surcharge éditoriale du fichier `noms-fr.tsv` (story
 * `backlog-noms-fr-1`, D1-7, AC4) : la liste et la fiche portent le même nom pour le même
 * `cd_ref`, et le premier segment TaxRef descend dans « Aussi appelé ».
 *
 * La surcharge est simulée : la ligne réelle n'entre au TSV qu'après relecture.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { EspeceIdentiteTaxRef } from '@/types/fiche-espece'

vi.mock('@/lib/nomsFr/nomsFr.genere', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/nomsFr/nomsFr.genere')>()
  return { ...reel, SURCHARGES_ESPECES_FR: { 10502: 'Lucane cerf-volant' } }
})

import { EspeceTitreCard } from '../EspeceIdentite'

const LUCANE: EspeceIdentiteTaxRef = {
  cd_ref: '10502',
  lb_nom: 'Lucanus cervus',
  nom_complet: 'Lucanus cervus (Linnaeus, 1758)',
  nom_vern: 'Cerf-volant (mâle), Biche (femelle), Lucane, Lucane cerf-volant',
  lb_auteur: '(Linnaeus, 1758)',
  group1_inpn: 'Arthropodes',
  group2_inpn: 'Insectes',
  regne: 'Animalia',
  phylum: 'Arthropoda',
  classe: 'Insecta',
  ordre: 'Coleoptera',
  famille: 'Lucanidae',
  genre: 'Lucanus',
  cdRefAncetres: { regne: null, phylum: null, classe: null, ordre: null, famille: null },
}

describe('<EspeceTitreCard> sous surcharge éditoriale (AC4)', () => {
  it('le H1 est le nom surchargé', () => {
    render(<EspeceTitreCard identite={LUCANE} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Lucane cerf-volant')
  })

  it('« Cerf-volant (mâle) » apparaît dans « Aussi appelé », le nom surchargé n’y est pas répété', () => {
    render(<EspeceTitreCard identite={LUCANE} />)
    expect(screen.getByText('Aussi appelé : Cerf-volant (mâle), Biche (femelle), Lucane')).toBeInTheDocument()
  })
})
