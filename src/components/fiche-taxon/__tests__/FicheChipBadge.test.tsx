// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests du cœur de chip PARTAGÉ `<FicheChipBadge>` (story 18-15, T4) — EXTRAIT de
 * `FichePromotedChartCard` pour brancher le chip sur les surfaces non-cartes (KPI / carte).
 *
 * Vérifie : (1) rendu du badge à partir des axes réactifs (`FICHE_STAT_AXIS_NATURE`) ;
 * (2) libellés issus de la table UNIQUE des deux mondes, SANS verbe de nature ;
 * (3) retrait GLOBAL par axe (clic × vide l'axe entier, sans toucher les autres) — y compris
 * le nouvel axe `groupe` ; (4) auto-nullification (aucun filtre / `filterable=false` ⇒ rien) ;
 * (5) pilule « Tout effacer » de portée page câblée sur `reset`.
 *
 * ⚠️ story `backlog-popover-filtres-ordre-libelles-tout-effacer` (D6) — les sélecteurs ne portent
 * PLUS « Filtré · » / « Mis en évidence · » : les deux verbes ont été retirés du RENDU. La
 * distinction filtre/surlignage existe toujours dans le TYPE (`ChipNature`, toujours calculée
 * par `ficheChipDetails`) — elle n'est simplement plus dite au visiteur. Ne pas relire ces
 * titres comme « le surlignage a disparu ».
 *
 * Monté sous `<FicheStoreProvider>` (le composant THROW sinon — store isolé AD1/CS4).
 */
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import FicheChipBadge from '../FicheChipBadge'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import type { FicheFilterState } from '@/lib/fiches/types'
import type { TerritoireBreakdownRow } from '@/lib/fiches/territoiresQuery'

function renderBadge(
  statKey: string,
  filters: FicheFilterState,
  opts: { filterable?: boolean; rows?: TerritoireBreakdownRow[] } = {},
) {
  return render(
    <FicheStoreProvider filters={filters} rows={opts.rows ?? []}>
      <FicheChipBadge statKey={statKey} filterable={opts.filterable} />
    </FicheStoreProvider>,
  )
}

const row = (code_zone: string, nom_zone: string): TerritoireBreakdownRow =>
  ({ code_zone, nom_zone } as TerritoireBreakdownRow)

const EMPTY: FicheFilterState = { temporal: null, geographic: null, annee: null }

describe('FicheChipBadge — cœur de chip partagé (18-15)', () => {
  it('aucun filtre ⇒ rend null (auto-nullification, sûr dans un en-tête)', () => {
    const { container } = renderBadge('fiche.kpi', EMPTY)
    expect(container.querySelector('button[aria-label^="Supprimer le filtre"]')).toBeNull()
    expect(container.textContent).toBe('')
  })

  it('KPI + mois ⇒ chip « Mois » (le KPI re-dérive sur mois, 🔴), SANS verbe', () => {
    const { container } = renderBadge('fiche.kpi', { ...EMPTY, temporal: [6] })
    expect(container.querySelector('button[aria-label="Supprimer le filtre Mois"]')).not.toBeNull()
    expect(screen.getByText('Juin')).toBeInTheDocument()
  })

  it('carte : mois + lieu ⇒ SEUL le mois (le lieu ne concerne pas la carte, honnêteté)', () => {
    const { container } = renderBadge(
      'fiche.map',
      { ...EMPTY, geographic: '80001', temporal: [6] },
      { rows: [row('80001', 'Abbeville')] },
    )
    expect(container.querySelector('button[aria-label="Supprimer le filtre Mois"]')).not.toBeNull()
    expect(container.querySelector('button[aria-label="Supprimer le filtre Lieu"]')).toBeNull()
  })

  it('heatmapGroupe + groupe (axe SURLIGNÉ) ⇒ chip « Groupe », clic × vide l\'axe groupe', () => {
    // L'axe est de nature `surlignage` — le libellé ne le dit plus (D6), le comportement de
    // retrait est inchangé.
    const { container } = renderBadge('heatmapGroupe', { ...EMPTY, groupe: ['Oiseaux'] })
    const btn = container.querySelector('button[aria-label="Supprimer le filtre Groupe"]')
    expect(btn).not.toBeNull()
    fireEvent.click(btn!)
    // retrait GLOBAL : l'axe groupe est vidé ⇒ le chip disparaît.
    expect(container.querySelector('button[aria-label^="Supprimer le filtre"]')).toBeNull()
  })

  it('AC6 — aucun libellé rendu ne porte de verbe de nature, quelle que soit la nature', () => {
    // `phenologie` mélange les deux natures : `temporal` SURLIGNE, `geographic`/`annee` FILTRENT.
    // C'est le cas où les deux verbes coexistaient dans le même popover.
    const { container } = renderBadge(
      'phenologie',
      { temporal: [6], geographic: '80001', annee: { min: 2000, max: null } },
      { rows: [row('80001', 'Abbeville')] },
    )
    const labels = Array.from(container.querySelectorAll('button[aria-label^="Supprimer le filtre "]'))
      .map((b) => b.getAttribute('aria-label')!)
    expect(labels.length).toBeGreaterThan(1)
    expect(labels.some((l) => /Filtré · |Mis en évidence · /.test(l))).toBe(false)
  })

  it('AC4/D5 — ordre canonique appliqué et « Période » ≠ « Mois » (fin de l\'homonymie)', () => {
    const { container } = renderBadge(
      'phenologie',
      { temporal: [6], geographic: '80001', annee: { min: 2000, max: null } },
      { rows: [row('80001', 'Abbeville')] },
    )
    const labels = Array.from(container.querySelectorAll('button[aria-label^="Supprimer le filtre "]'))
      .map((b) => b.getAttribute('aria-label')!)
    // OÙ → QUAND (cadre) → QUAND (pointe)
    expect(labels).toEqual([
      'Supprimer le filtre Lieu',
      'Supprimer le filtre Période',
      'Supprimer le filtre Mois',
    ])
    expect(new Set(labels).size).toBe(labels.length)
  })

  it('AC7 — la pilule « Tout effacer » est rendue et vide TOUS les axes (portée page)', () => {
    const { container } = renderBadge('fiche.kpi', {
      temporal: [6],
      geographic: '80001',
      annee: { min: 2000, max: null },
    }, { rows: [row('80001', 'Abbeville')] })
    const pilule = container.querySelector('button[aria-label="Effacer tous les filtres de la page"]')
    expect(pilule).not.toBeNull()
    fireEvent.click(pilule!)
    // `reset` du store fiche vide tout ⇒ plus aucune ligne ⇒ le cœur rend null.
    expect(container.querySelector('button[aria-label^="Supprimer le filtre"]')).toBeNull()
    expect(container.textContent).toBe('')
  })

  it('filterable=false ⇒ aucun chip même si un filtre est posé', () => {
    const { container } = renderBadge('fiche.kpi', { ...EMPTY, temporal: [6] }, { filterable: false })
    expect(container.querySelector('button[aria-label^="Supprimer le filtre"]')).toBeNull()
  })
})
