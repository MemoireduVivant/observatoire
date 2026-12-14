// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-02-bas-features-chemin` : AC5 et AC-BAS-4, la charge du bac à sable.
 *
 * ⛔ Le défaut (BAS-10-A) : l'Accueil ou l'onglet Territoires postait la clé RÉELLE `features`, qui
 * REMPLACE l'entrée de la charge (« dernière écriture gagnante »). Après un réglage Espèces
 * (`features_fiche`, `features_especes`), le sous-objet `fiche` ou `show_apropos_especes`
 * disparaissait du lien, bandeau muet. Les deux nouvelles clés logiques s'EMPILENT, dans les
 * deux ordres.
 */
import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, afterEach } from 'vitest'
import { useAdminConfig } from '../useAdminConfig'
import {
  SandboxChargeProvider,
  useSandboxCharge,
} from '@/components/admin/SandboxChargeProvider'
import { SANDBOX_LECTURE_SEULE } from '@/lib/sandboxAdmin'
import { CLES_LOGIQUES_API, LIBELLE_SECTION } from '@/lib/previewCharge'
import type { AdminConfigKey } from '@/lib/adminConfig'

const reponse = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => Promise.resolve(body),
})

const refusSandbox = () => {
  const fetchMock = vi.fn().mockResolvedValue(reponse(403, { error: SANDBOX_LECTURE_SEULE }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const rendreSousProvider = () =>
  renderHook(() => ({ config: useAdminConfig(), charge: useSandboxCharge() }), {
    wrapper: SandboxChargeProvider,
  })

// Story backlog-admin-06 : `save` poste un lot d'UNE entrée (`{ changes: [{ key, data }] }`). On
// déballe cette entrée, et on vérifie au passage que le lot n'en porte qu'une.
const corpsPoste = (fetchMock: ReturnType<typeof vi.fn>, appel = 0) => {
  const { changes } = JSON.parse((fetchMock.mock.calls[appel][1] as { body: string }).body)
  expect(changes).toHaveLength(1)
  return changes[0]
}

/** `features` COMPLET tel que les écrans le portent dans leur `useState`. */
const FEATURES_ECRAN = {
  share: true,
  download: true,
  comparison: true,
  chart_info: true,
  show_incomplete_year: false,
  show_header_kpis: true,
  default_year_start: null,
}

type Save = ReturnType<typeof rendreSousProvider>['result']

const annee = (result: Save, valeur: number | null) =>
  result.current.config.save(
    'features_annee_debut' as AdminConfigKey,
    { default_year_start: valeur },
    { valeurComplete: { ...FEATURES_ECRAN, default_year_start: valeur } }
  )
const territoire = (result: Save, fragment: Record<string, boolean>) =>
  result.current.config.save('features_territoire' as AdminConfigKey, fragment, {
    valeurComplete: { ...FEATURES_ECRAN, ...fragment },
  })
const fiche = (result: Save) =>
  result.current.config.save(
    'features_fiche' as AdminConfigKey,
    { chart_table: true },
    { valeurComplete: { ...FEATURES_ECRAN, fiche: { chart_table: true } } }
  )
const apropos = (result: Save) =>
  result.current.config.save(
    'features_especes' as AdminConfigKey,
    { show_apropos_especes: false },
    { valeurComplete: { ...FEATURES_ECRAN, show_apropos_especes: false } }
  )

const features = (result: Save) =>
  result.current.charge.entrees.get('features') as Record<string, unknown>

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AC5 · les nouvelles clés logiques entrent dans la charge sous `features`', () => {
  it('les deux clés sont classées, nommées en langage produit', () => {
    expect(CLES_LOGIQUES_API).toContain('features_annee_debut')
    expect(CLES_LOGIQUES_API).toContain('features_territoire')
    expect(LIBELLE_SECTION.features_annee_debut).toBeTruthy()
    expect(LIBELLE_SECTION.features_territoire).toBeTruthy()
  })

  it('`features_annee_debut` atterrit sous `features`, jamais sous son nom logique', async () => {
    refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => {
      await annee(result, 1990)
    })
    expect(features(result).default_year_start).toBe(1990)
    expect(features(result).share).toBe(true)
    expect(result.current.charge.entrees.has('features_annee_debut')).toBe(false)
  })

  it('`features_territoire` atterrit sous `features`, fusion de feuilles racine', async () => {
    refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => {
      await territoire(result, { share: false })
    })
    expect(features(result).share).toBe(false)
    expect(features(result).download).toBe(true)
    expect(result.current.charge.entrees.has('features_territoire')).toBe(false)
  })
})

describe('AC5 · les DEUX ordres : la charge porte les deux réglages', () => {
  it('Espèces (`features_fiche`) PUIS Accueil : `fiche` survit', async () => {
    refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => {
      await fiche(result)
    })
    await act(async () => {
      await annee(result, 1990)
    })
    expect(features(result).fiche).toEqual({ chart_table: true })
    expect(features(result).default_year_start).toBe(1990)
  })

  it('Accueil PUIS Espèces (`features_fiche`) : l’année survit', async () => {
    refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => {
      await annee(result, 1990)
    })
    await act(async () => {
      await fiche(result)
    })
    expect(features(result).default_year_start).toBe(1990)
    expect(features(result).fiche).toEqual({ chart_table: true })
  })

  it('le cas BAS-10-A : `features_especes` PUIS onglet Territoires, `show_apropos_especes` survit', async () => {
    refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => {
      await apropos(result)
    })
    await act(async () => {
      await territoire(result, { show_header_kpis: false })
    })
    expect(features(result).show_apropos_especes).toBe(false)
    expect(features(result).show_header_kpis).toBe(false)
  })

  it('onglet Territoires PUIS `features_especes` : les actions territoire survivent', async () => {
    refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => {
      await territoire(result, { show_header_kpis: false })
    })
    await act(async () => {
      await apropos(result)
    })
    expect(features(result).show_header_kpis).toBe(false)
    expect(features(result).show_apropos_especes).toBe(false)
  })

  it('Territoires PUIS Espèces (`features_fiche`) PUIS Accueil : les trois réglages coexistent', async () => {
    refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => {
      await territoire(result, { share: false })
    })
    await act(async () => {
      await fiche(result)
    })
    await act(async () => {
      await annee(result, 2005)
    })
    expect(features(result)).toMatchObject({
      share: false,
      fiche: { chart_table: true },
      default_year_start: 2005,
    })
  })
})

describe('AC-BAS-4 · le POST envoyé au serveur est la clé LOGIQUE et son fragment', () => {
  it('`features_annee_debut` : le fragment seul franchit le réseau, jamais `valeurComplete`', async () => {
    const fetchMock = refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => {
      await annee(result, 1990)
    })
    expect(corpsPoste(fetchMock)).toEqual({
      key: 'features_annee_debut',
      data: { default_year_start: 1990 },
    })
  })

  it('`features_territoire` : le fragment seul, sans `fiche` ni l’année', async () => {
    const fetchMock = refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => {
      await territoire(result, { share: false })
    })
    expect(corpsPoste(fetchMock)).toEqual({ key: 'features_territoire', data: { share: false } })
  })
})
