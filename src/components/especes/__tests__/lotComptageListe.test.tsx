// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `/especes` côté client — story `backlog-comptage-especes-1-lot-comptage` (D3, D10, T-b, AC11,
 * AC12, AC14).
 *
 * Le feed arrive déjà replié (une ligne par espèce, D2). Il porte ENCORE les non-espèces (genres,
 * familles… `cd_ref_sp` NULL) : elles sont du VOLUME, elles portent des observations du total.
 * Deux règles opposées sur les mêmes lignes, selon la surface, et c'est voulu :
 *   - la LISTE est une surface de COMPTAGE : elle doit contenir exactement le nombre d'espèces que
 *     le compteur annonce ⇒ sans les non-espèces (D3) ;
 *   - la RECHERCHE est une surface de NAVIGATION : « Bombus » doit trouver le genre ⇒ avec, et un
 *     libellé qui le distingue d'une espèce (D10). Ordre non négociable : silence < inexact < correct.
 * ⛔ Le filtre porte sur la LISTE RENDUE, jamais sur le VOLUME COMPTÉ (T-b) : sinon le total de
 * `/especes` perd les observations des non-espèces, et NR-1 casse par la correction même.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { filterAndSortCatalogue } from '../Zone5Especes'
import { CardEspece } from '../CardEspece'
import { deriveCatalogueKpi, deriveTaxonKpi } from '@/app/especes/EspecesPageClient'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/especes', useSearchParams: () => new URLSearchParams() }))

const ligne = (over: Partial<EspeceCatalogue>): EspeceCatalogue => ({
  cd_ref: 1, cd_ref_sp: 1, nom_valide: null, nom_vern: null, group1_inpn: null, group2_inpn: null,
  regne: 'Animalia', phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Hymenoptera', famille: 'Apidae',
  cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
  nb_obs: 1, nb_communes: 1,
  ...over,
})

/** Un feed REPLIÉ : deux espèces, un genre observé au genre, une espèce à classe non renseignée. */
const FEED: EspeceCatalogue[] = [
  ligne({ cd_ref: 10, cd_ref_sp: 10, nom_valide: 'Bombus terrestris', nb_obs: 500 }),
  ligne({ cd_ref: 11, cd_ref_sp: 11, nom_valide: 'Bombus pascuorum', nb_obs: 300 }),
  ligne({ cd_ref: 12, cd_ref_sp: null, nom_valide: 'Bombus', nb_obs: 40 }),
  ligne({ cd_ref: 20, cd_ref_sp: 20, nom_valide: 'Testudo hermanni', classe: '', ordre: 'Testudines', famille: 'Testudinidae', nb_obs: 7 }),
]

describe('D3 — la liste ne contient QUE des espèces', () => {
  it('sans recherche, les non-espèces sortent de la liste', () => {
    expect(filterAndSortCatalogue(FEED, '').map((e) => e.cd_ref)).toEqual([10, 11, 20])
  })

  it('AC11 — la liste perd la ligne, le TOTAL garde ses observations (même test : l’un sans l’autre casse l’autre)', () => {
    const liste = filterAndSortCatalogue(FEED, '')
    const kpi = deriveCatalogueKpi(FEED)
    expect(liste).toHaveLength(kpi.nbEspeces)
    expect(kpi.nbObs).toBe(500 + 300 + 40 + 7)
  })

  it('feed SANS la colonne `cd_ref_sp` (chemin live) : chaque ligne reste une espèce, rien ne disparaît', () => {
    const live = FEED.map(({ cd_ref_sp: _omis, ...reste }) => reste as EspeceCatalogue)
    expect(filterAndSortCatalogue(live, '')).toHaveLength(4)
    expect(deriveCatalogueKpi(live).nbEspeces).toBe(4)
  })
})

describe('D10 — la recherche garde les genres', () => {
  it('« Bombus » trouve le genre ET les espèces', () => {
    expect(filterAndSortCatalogue(FEED, 'bombus').map((e) => e.cd_ref)).toEqual([10, 11, 12])
  })

  it('la card d’une non-espèce le DIT, dans le texte et dans le nom accessible', () => {
    render(<CardEspece espece={FEED[2]} onSelect={() => {}} />)
    expect(screen.getByText(/non identifié à l’espèce/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Bombus, non identifié à l’espèce/i })).toBeTruthy()
  })

  it('la card d’une espèce ne porte pas la mention', () => {
    const { container } = render(<CardEspece espece={FEED[0]} onSelect={() => {}} />)
    expect(container.querySelector('[data-non-espece]')).toBeNull()
  })
})

describe('AC12 — les facettes somment au total, en observations ET en espèces', () => {
  it('Σ deriveTaxonKpi(classe) = deriveCatalogueKpi, branche « non renseignée » (`classe = ""`) comprise', () => {
    const total = deriveCatalogueKpi(FEED)
    const classes = [...new Set(FEED.map((e) => e.classe ?? ''))]
    const parClasse = classes.map((c) => deriveTaxonKpi(FEED, 'classe', c))
    expect(parClasse.reduce((s, k) => s + k.nbObs, 0)).toBe(total.nbObs)
    expect(parClasse.reduce((s, k) => s + k.nbEspeces, 0)).toBe(total.nbEspeces)
    // Et la liste rendue d'une facette a exactement le nombre d'espèces de son compteur.
    for (const c of classes) {
      const facette = FEED.filter((e) => (e.classe ?? '') === c)
      expect(filterAndSortCatalogue(facette, '')).toHaveLength(deriveTaxonKpi(FEED, 'classe', c).nbEspeces)
    }
  })
})
