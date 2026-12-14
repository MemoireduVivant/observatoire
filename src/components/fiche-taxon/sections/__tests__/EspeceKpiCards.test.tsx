// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests Story 8-6 AC5 — `<EspeceKpiCards>` (composant pur prop-driven).
 *
 * Monte SANS provider Zustand pour vérifier l'absence de dépendance store.
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import EspeceKpiCards, { TaxonKpiCards, lastObsValue } from '../EspeceKpiCards'

describe('EspeceKpiCards', () => {
  it('rend 4 cards : Observations, Communes, Période, Dernière observation — sans provider Zustand', () => {
    render(
      <EspeceKpiCards values={{ nb_obs: 1247, nb_communes: 127, an_min: 1998, an_max: 2025 }} />
    )
    expect(screen.getByText(/Observations totales/)).toBeInTheDocument()
    expect(screen.getByText(/Communes/)).toBeInTheDocument()
    expect(screen.getByText(/Période d'observation/)).toBeInTheDocument()
    expect(screen.getByText(/Dernière observation/)).toBeInTheDocument()
  })

  it('applique formatNumberFull (espaces fines fr-FR)', () => {
    render(
      <EspeceKpiCards values={{ nb_obs: 1247, nb_communes: 127, an_min: 2000, an_max: 2025 }} />
    )
    expect(screen.getByText('1 247')).toBeInTheDocument()
    expect(screen.getByText('127')).toBeInTheDocument()
  })

  it('rend la période "1998–2025" quand an_min ≠ an_max', () => {
    render(
      <EspeceKpiCards values={{ nb_obs: 100, nb_communes: 10, an_min: 1998, an_max: 2025 }} />
    )
    expect(screen.getByText('1998–2025')).toBeInTheDocument()
  })

  it('rend l\'année unique quand an_min == an_max', () => {
    render(
      <EspeceKpiCards values={{ nb_obs: 2, nb_communes: 1, an_min: 2024, an_max: 2024 }} />
    )
    // "2024" apparaît sur la carte Période ET sur la carte Dernière observation (an_max).
    expect(screen.getAllByText('2024').length).toBeGreaterThanOrEqual(1)
  })

  it("affiche \"Pas d'observation\" quand an_min === null", () => {
    render(
      <EspeceKpiCards values={{ nb_obs: 0, nb_communes: 0, an_min: null, an_max: null }} />
    )
    // an_max null → Période ET Dernière observation affichent toutes deux "Pas d'observation".
    expect(screen.getAllByText("Pas d'observation")).toHaveLength(2)
  })

  it('rend l’ANNÉE SEULE en « Dernière observation » — aucune mention d’ancienneté', () => {
    // ⚠️ **Retrait produit 2026-07-30** : le sous-libellé d'ancienneté de la story 16-8
    // (« cette année » / « il y a N ans ») est supprimé de TOUTES les surfaces — fiche espèce,
    // fiche taxon et cadre 2. Ce test est écrit en NÉGATIF sur les trois formulations plutôt
    // qu'en positif sur l'année : réintroduire la ligne grise ne casserait aucune assertion de
    // valeur, alors que c'est précisément elle que le PO a demandé de retirer.
    const cy = new Date().getFullYear()
    for (const an_max of [cy, cy - 1, cy - 6]) {
      const { unmount } = render(
        <EspeceKpiCards values={{ nb_obs: 5, nb_communes: 2, an_min: 2000, an_max }} />
      )
      expect(screen.queryByText('cette année')).not.toBeInTheDocument()
      expect(screen.queryByText(/^il y a /)).not.toBeInTheDocument()
      expect(screen.getAllByText(String(an_max)).length).toBeGreaterThanOrEqual(1)
      unmount()
    }
  })

  it('n\'importe AUCUN module store Zustand (vérification statique du source)', async () => {
    // Vérifie qu'aucun import de useFiltersStore/useStatsStore/applyFilterEvent n'a
    // fui dans le composant (décision du 2026-05-26).
    // Cible les statements `import ... from` pour ignorer les mentions en commentaire.
    const fs = await import('fs')
    const path = await import('path')
    const url = await import('url')
    const here = path.dirname(url.fileURLToPath(import.meta.url))
    const source = fs.readFileSync(path.join(here, '..', 'EspeceKpiCards.tsx'), 'utf8')
    const importLines = source.split('\n').filter((l) => /^import\b/.test(l)).join('\n')
    expect(importLines).not.toMatch(/useFiltersStore|useStatsStore|applyFilterEvent|useAppStore/)
  })
})

describe('TaxonKpiCards (mode supra, Story 9-7 AC3)', () => {
  const VALUES = { nb_obs: 12000, nb_especes: 124, an_min: 1990, an_max: 2025, nb_zones: 312 }

  it('rend 4 KPI dont « Espèces présentes » (remplace Communes) et « Zones »', () => {
    render(<TaxonKpiCards values={VALUES} />)
    expect(screen.getByText(/Observations totales/i)).toBeInTheDocument()
    expect(screen.getByText(/Espèces présentes/i)).toBeInTheDocument()
    expect(screen.getByText(/Période d'observation/i)).toBeInTheDocument()
    expect(screen.getByText(/Zones d'observation/i)).toBeInTheDocument()
    // pas de KPI Communes en mode supra
    expect(screen.queryByText(/^Communes$/)).not.toBeInTheDocument()
  })

  it('applique formatNumberFull sur nb_especes et nb_zones', () => {
    render(<TaxonKpiCards values={VALUES} />)
    expect(screen.getByText('124')).toBeInTheDocument()
    expect(screen.getByText('312')).toBeInTheDocument()
    expect(screen.getByText('12 000')).toBeInTheDocument()
  })

  it('rend la période 1990–2025', () => {
    render(<TaxonKpiCards values={VALUES} />)
    expect(screen.getByText('1990–2025')).toBeInTheDocument()
  })

  it("affiche \"Pas d'observation\" quand an_min/an_max null", () => {
    render(
      <TaxonKpiCards values={{ nb_obs: 0, nb_especes: 0, an_min: null, an_max: null, nb_zones: 0 }} />
    )
    expect(screen.getByText("Pas d'observation")).toBeInTheDocument()
  })
})

describe('lastObsValue (KPI « dernière observation », ex-16-8 amputé de son ancienneté)', () => {
  it('an_max → l’année, telle quelle', () => {
    expect(lastObsValue(2020)).toBe('2020')
    expect(lastObsValue(2026)).toBe('2026')
    // Année future (donnée sale en base) : plus aucun calcul relatif, donc plus aucun moyen
    // de produire « il y a -1 ans ». Le cas défensif de 16-8 disparaît avec sa cause.
    expect(lastObsValue(2027)).toBe('2027')
  })

  it('an_max === null → « Pas d\'observation » (jamais « NaN »)', () => {
    expect(lastObsValue(null)).toBe("Pas d'observation")
  })
})
