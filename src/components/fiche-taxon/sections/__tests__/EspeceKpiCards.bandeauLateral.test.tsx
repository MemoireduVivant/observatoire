// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-8` (D8-1, D8-3, D8-6, AC1, AC2, AC6) : la forme compacte des chiffres clés
 * des fiches dans le bandeau latéral. Les fiches ne sont pas servies par le serveur d'aperçu : leur
 * DOM se prouve ici, leur géométrie par le composant partagé (E2E du territoire) et au gate.
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import EspeceKpiCards, { TaxonKpiCards, entreesEspece, entreesTaxon } from '../EspeceKpiCards'
import { phraseChiffre } from '@/components/kpi/ChiffresCompacts'
import { resolveProvenance } from '@/lib/provenance'

const FINE = String.fromCharCode(0x202f)
const ESPECE = { nb_obs: 12_470, nb_communes: 127, an_min: 1998, an_max: 2025 }
const TAXON = { nb_obs: 1247, nb_especes: 312, an_min: 1998, an_max: 2025, nb_zones: 48 }
const CHIP = <span data-testid="entonnoir">filtres</span>

describe('EspeceKpiCards et TaxonKpiCards : sans la prop, le DOM d’avant (AC1)', () => {
  it.each([
    ['espèce, sans entonnoir', () => <EspeceKpiCards values={ESPECE} />, () => <EspeceKpiCards values={ESPECE} dansLeBandeauLateral={false} />],
    ['espèce, avec entonnoir', () => <EspeceKpiCards values={ESPECE} chip={CHIP} obsSur={20_000} />, () => <EspeceKpiCards values={ESPECE} chip={CHIP} obsSur={20_000} dansLeBandeauLateral={false} />],
    ['taxon, avec entonnoir', () => <TaxonKpiCards values={TAXON} chip={CHIP} />, () => <TaxonKpiCards values={TAXON} chip={CHIP} dansLeBandeauLateral={false} />],
  ])('%s', (_cas, sans, faux) => {
    const a = render(sans()).container.innerHTML
    const b = render(faux()).container.innerHTML
    expect(b).toBe(a)
    expect(a).not.toContain('data-kpi-compact')
    expect(a).not.toContain('data-coin-kpi')
    expect(a).not.toContain('/bandeau')
  })
})

describe('Forme compacte des fiches (AC2, D8-3)', () => {
  it('fiche espèce : quatre cellules dans l’ordre de la carte, forme d’aujourd’hui enveloppée', () => {
    const { container } = render(<EspeceKpiCards values={ESPECE} dansLeBandeauLateral />)
    const carte = container.firstElementChild as HTMLElement
    expect(carte.className).toContain('@max-md/bandeau:p-3')
    expect(container.querySelector('.\\@max-md\\/bandeau\\:hidden [data-kpi-valeur]')).toBeTruthy()
    expect(screen.getAllByRole('button').map((b) => b.querySelector('.sr-only')?.textContent)).toEqual([
      `Observations totales : 12${FINE}470`,
      'Communes : 127',
      "Période d'observation : de 1998 à 2025",
      'Dernière observation : 2025',
    ])
  })

  it('fiche taxon : Obs., Espèces, Période, Zones ; la provenance en précision', () => {
    render(<TaxonKpiCards values={TAXON} provenance={resolveProvenance({ source: 'GBIF', qualificatif_especes: 'tous règnes' })} dansLeBandeauLateral />)
    expect(screen.getAllByRole('button').map((b) => b.querySelector('.sr-only')?.textContent)).toEqual([
      `Observations totales : 1${FINE}247`,
      'Espèces présentes : 312 (tous règnes)',
      "Période d'observation : de 1998 à 2025",
      "Zones d'observation : 48",
    ])
  })

  it('entrées : une part « sur N », une période égale, une période absente', () => {
    const part = entreesEspece(ESPECE, 20_000)
    expect(phraseChiffre(part[0])).toBe(`Observations : 12${FINE}470 (sur 20${FINE}000)`)
    expect(part[0].valeur.court).toBe(`12,4${FINE}k`)
    expect(part.map((e) => e.libelleCourt)).toEqual(['Obs.', 'Communes', 'Période', 'Dernière obs.'])

    const egale = entreesEspece({ ...ESPECE, an_min: 2024, an_max: 2024 }, null)
    expect(egale[2].valeur).toEqual({ court: '2024', exact: '2024' })

    const absente = entreesTaxon({ ...TAXON, an_min: null, an_max: null }, null, null)
    expect(absente[2].valeur).toEqual({ court: '—', exact: "Pas d'observation" })
    expect(absente.map((e) => e.libelleCourt)).toEqual(['Obs.', 'Espèces', 'Période', 'Zones'])
    expect(phraseChiffre(absente[1])).toBe('Espèces présentes : 312')
  })
})

describe('L’entonnoir laisse une bande, seulement quand il est rendu (D8-6, AC6)', () => {
  it('le coin est marqué et la carte réserve la bande par `has-` sous la requête de conteneur', () => {
    const { container } = render(<EspeceKpiCards values={ESPECE} chip={CHIP} dansLeBandeauLateral />)
    const carte = container.firstElementChild as HTMLElement
    expect(carte.className).toContain('@max-md/bandeau:has-[[data-coin-kpi]>*]:pt-10')
    const coin = container.querySelector('[data-coin-kpi]') as HTMLElement
    expect(coin.className).toBe('absolute top-3 right-3 z-10')
    expect(coin.querySelector('[data-testid="entonnoir"]')).toBeTruthy()
    // Le sélecteur de la bande ne mord que sur un coin NON vide : un entonnoir qui rend `null`
    // (aucun filtre) ne réserve rien.
    expect(carte.matches(':has([data-coin-kpi] > *)')).toBe(true)
  })

  it('un coin vide (entonnoir sans filtre, qui rend `null`) ne satisfait pas le sélecteur', () => {
    const Vide = () => null
    const { container } = render(<TaxonKpiCards values={TAXON} chip={<Vide />} dansLeBandeauLateral />)
    expect(container.querySelector('[data-coin-kpi]')).toBeTruthy()
    expect((container.firstElementChild as HTMLElement).matches(':has([data-coin-kpi] > *)')).toBe(false)
  })
})
