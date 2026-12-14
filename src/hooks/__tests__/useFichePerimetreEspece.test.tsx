// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-fiche-espece-perimetre-sous-especes` (D5, AC8, AC12, AC13) : matière effective de la
 * fiche espèce selon le périmètre.
 *
 * ⛔ L'AC13 est la raison d'être de ce fichier : pendant le chargement du groupe, la fiche montre
 * ENCORE la ronde 1, entière (KPI, courbes, territoires, journalier de l'espèce seule) ; puis tout
 * bascule d'un bloc. Jamais un KPI du groupe sur une courbe de l'espèce.
 */
import type { ReactNode } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'

const fetchSilent = vi.fn()
vi.mock('@/lib/data/_fetchApi', () => ({ fetchSilent: (...a: unknown[]) => fetchSilent(...a) }))
const territoiresGroupe = vi.fn()
vi.mock('@/utils/csvLoader', async (orig) => ({
  ...(await orig<typeof import('@/utils/csvLoader')>()),
  loadEspeceTerritoiresGroupe: (...a: unknown[]) => territoiresGroupe(...a),
}))

import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { useFicheFilters } from '@/hooks/useFicheFilters'
import { useFichePerimetreEspece, type MatiereFicheEspece } from '../useFichePerimetreEspece'
import { ZONE_ABSENTE } from '@/lib/fiches/selectors'
import type { EspeceStatsPayload } from '@/types/fiche-espece'
import type { ObservationFiltrableRow } from '@/lib/fiches/observationsFiltrablesQuery'

const statsSeule: EspeceStatsPayload = {
  kpi: { nb_obs: 13442, nb_communes: 2400, an_min: 1970, an_max: 2025 },
  pheno: [], annuel: [], anMois: [{ an_obs: 2020, mois_obs: 5, nb_obs: 13442 }],
} as unknown as EspeceStatsPayload
const statsGroupe = {
  ...statsSeule,
  kpi: { nb_obs: 14732, nb_communes: 2545, an_min: 1970, an_max: 2025 },
  anMois: [{ an_obs: 2020, mois_obs: 5, nb_obs: 14732 }],
} as unknown as EspeceStatsPayload
const ronde1: MatiereFicheEspece = {
  stats: statsSeule,
  territoires: { rows: [{ type_territoire: 'com', code_zone: 'A', nom_zone: 'A', an_obs: 2020, mois_obs: 5, nb_obs: 1 }] },
  journalier: [{ date_iso: '2020-05-01', nb_obs: 1 }],
  observations: [],
}
const TERR_GROUPE = { rows: [{ type_territoire: 'com', code_zone: 'A', nom_zone: 'A', an_obs: 2020, mois_obs: 5, nb_obs: 2 }] }

const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body })

function flux(): ObservationFiltrableRow[] {
  const l = (cd_ref: string, nb_obs: number): ObservationFiltrableRow => ({
    type_territoire: ZONE_ABSENTE, code_zone: ZONE_ABSENTE, nom_zone: ZONE_ABSENTE, an_obs: 2020, mois_obs: 5,
    cd_ref, cd_ref_sp: '3741', nom_valide: cd_ref, nom_vern: null, group1_inpn: null, group2_inpn: null,
    ordre: null, famille: null, classe: null, phylum: null, regne: null, nb_obs,
  })
  return [l('3741', 13442), l('3745', 1290)]
}

const wrapper = ({ children }: { children: ReactNode }) => <FicheStoreProvider>{children}</FicheStoreProvider>

function monter(opts: Partial<Parameters<typeof useFichePerimetreEspece>[0]> = {}) {
  return renderHook(
    () => ({
      m: useFichePerimetreEspece({ cdRef: 3741, disponible: true, loadJournalier: false, ronde1, fluxGroupe: flux(), ...opts }),
      f: useFicheFilters(),
    }),
    { wrapper },
  )
}

beforeEach(() => {
  fetchSilent.mockReset()
  territoiresGroupe.mockReset()
})

describe('useFichePerimetreEspece', () => {
  it('« Espèce seule » : la ronde 1 telle quelle, AUCUNE requête (AC17)', () => {
    const { result } = monter()
    expect(result.current.m.stats).toBe(ronde1.stats)
    expect(result.current.m.territoires).toBe(ronde1.territoires)
    expect(result.current.m.perimetreAffiche).toBe('seule')
    expect(fetchSilent).not.toHaveBeenCalled()
    expect(territoiresGroupe).not.toHaveBeenCalled()
  })

  it('choix non disponible (sous-espèce, pas de sous-espèces) : la ronde 1 même si le choix est posé', () => {
    const { result } = monter({ disponible: false })
    act(() => result.current.f.applyFilterEvent({ axis: 'perimetreEspece', value: 'avec_sous_especes', source: 't' }))
    expect(result.current.m.stats).toBe(ronde1.stats)
    expect(fetchSilent).not.toHaveBeenCalled()
  })

  it('AC13 : pendant le chargement, TOUTE la matière reste celle de l’espèce ; puis tout bascule ensemble', async () => {
    let resoudreStats: (v: unknown) => void = () => {}
    fetchSilent.mockImplementation((url: string) => {
      if (url.includes('/stats/')) return new Promise((r) => { resoudreStats = r })
      return Promise.resolve(json({}))
    })
    territoiresGroupe.mockResolvedValue(TERR_GROUPE)
    const { result } = monter()
    act(() => result.current.f.applyFilterEvent({ axis: 'perimetreEspece', value: 'avec_sous_especes', source: 't' }))

    // En vol : ronde 1 entière, indicateur allumé.
    expect(result.current.m.rafraichissement).toBe(true)
    expect(result.current.m.perimetreAffiche).toBe('seule')
    expect(result.current.m.stats).toBe(ronde1.stats)
    expect(result.current.m.territoires).toBe(ronde1.territoires)
    expect(result.current.m.journalier).toBe(ronde1.journalier)

    await act(async () => { resoudreStats(json(statsGroupe)) })
    await waitFor(() => expect(result.current.m.perimetreAffiche).toBe('avec_sous_especes'))
    // Tout au groupe, d'un bloc.
    expect(result.current.m.stats?.kpi.nb_obs).toBe(14732)
    expect(result.current.m.territoires).toBe(TERR_GROUPE)
    expect(result.current.m.rafraichissement).toBe(false)
    // D7 : matière distincte = repli du flux des pastilles (13 442 + 1 290).
    expect(result.current.m.stats?.anMois).toEqual([{ an_obs: 2020, mois_obs: 5, nb_obs: 14732 }])
    const urls = fetchSilent.mock.calls.map((c) => String(c[0]))
    expect(urls.some((u) => u.includes('/api/especes/3741/stats/?sse=1'))).toBe(true)
  })

  it('retour à « Espèce seule » : immédiat, sans requête ; puis retour au groupe sans requête (paquet gardé)', async () => {
    fetchSilent.mockImplementation(() => Promise.resolve(json(statsGroupe)))
    territoiresGroupe.mockResolvedValue(TERR_GROUPE)
    const { result } = monter()
    act(() => result.current.f.applyFilterEvent({ axis: 'perimetreEspece', value: 'avec_sous_especes', source: 't' }))
    await waitFor(() => expect(result.current.m.perimetreAffiche).toBe('avec_sous_especes'))
    const appels = fetchSilent.mock.calls.length
    act(() => result.current.f.applyFilterEvent({ axis: 'perimetreEspece', value: 'seule', source: 't' }))
    expect(result.current.m.stats).toBe(ronde1.stats)
    act(() => result.current.f.applyFilterEvent({ axis: 'perimetreEspece', value: 'avec_sous_especes', source: 't' }))
    expect(result.current.m.perimetreAffiche).toBe('avec_sous_especes')
    expect(fetchSilent.mock.calls.length).toBe(appels)
  })

  it('AC12 : groupe sous le seuil ⇒ observations du GROUPE chargées pour le repli « données limitées »', async () => {
    const petit = { ...statsGroupe, kpi: { nb_obs: 3, nb_communes: 1, an_min: 2020, an_max: 2020 } }
    fetchSilent.mockImplementation((url: string) =>
      Promise.resolve(json(url.includes('/observations/') ? { observations: [{ rang: 1, date: '2020-05-01', an: 2020, mois: 5, jour: 1, observateur: 'Anonyme' }] } : petit)),
    )
    territoiresGroupe.mockResolvedValue(TERR_GROUPE)
    const { result } = monter()
    act(() => result.current.f.applyFilterEvent({ axis: 'perimetreEspece', value: 'avec_sous_especes', source: 't' }))
    await waitFor(() => expect(result.current.m.observations).toHaveLength(1))
    const obs = fetchSilent.mock.calls.map((c) => String(c[0])).find((u) => u.includes('/observations/'))!
    expect(obs).toContain('sse=1')
    expect(obs).toContain('limit=5')
  })

  it('journalier : chargé en groupe seulement si le calendrier est rendu', async () => {
    fetchSilent.mockImplementation((url: string) =>
      Promise.resolve(json(url.includes('/journalier/') ? { journalier: [{ date_iso: '2020-05-02', nb_obs: 7 }] } : statsGroupe)),
    )
    territoiresGroupe.mockResolvedValue(TERR_GROUPE)
    const { result } = monter({ loadJournalier: true })
    act(() => result.current.f.applyFilterEvent({ axis: 'perimetreEspece', value: 'avec_sous_especes', source: 't' }))
    await waitFor(() => expect(result.current.m.perimetreAffiche).toBe('avec_sous_especes'))
    expect(result.current.m.journalier).toEqual([{ date_iso: '2020-05-02', nb_obs: 7 }])
  })

  it('échec : retour à « Espèce seule » (la pastille ne ment pas) et erreur dite', async () => {
    fetchSilent.mockImplementation(() => Promise.resolve({ ok: false, status: 500, json: async () => ({}) }))
    territoiresGroupe.mockResolvedValue(TERR_GROUPE)
    const { result } = monter()
    act(() => result.current.f.applyFilterEvent({ axis: 'perimetreEspece', value: 'avec_sous_especes', source: 't' }))
    await waitFor(() => expect(result.current.m.erreur).toBe(true))
    expect(result.current.f.filters.perimetreEspece).toBe('seule')
    expect(result.current.m.stats).toBe(ronde1.stats)
  })
})
