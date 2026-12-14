// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-10-cles-logiques-portables` (BAS-10) — **T2/T3 : la traduction
 * au POINT DE CAPTURE, et le POST qui ne bouge pas.**
 *
 * Couvre AC1–AC3 (les trois réglages entrent dans la charge sous leur vraie clé), **AC5** (⛔ le
 * POST envoyé au serveur est INCHANGÉ) et AC11 (deux écritures de `features` dans une session).
 *
 * ## ⛔ Pourquoi AC5 est un AC négatif, et pourquoi il est le plus coûteux à trahir
 *
 * Le serveur écrit ces trois clés par un `jsonb_set` **PATH-SCOPÉ** : c'est ce qui empêche le
 * panneau Espèces, qui poste `{ fiche: … }`, d'effacer `kpi_placement.territoire`. Traduire la
 * clé **avant l'envoi** — le raccourci qui « simplifierait » le code — rétablirait donc, sur une
 * instance NORMALE, la panne exacte que `backlog-kpi-placement` a payée en revue adverse : toast
 * vert, `updated_at` qui avance, réglage de l'autre monde perdu sans un mot.
 *
 * La traduction vit donc **uniquement** sur la branche du refus 403, là où aucune requête
 * n'aboutit — et ce test le prouve sur les trois clés.
 */
import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, afterEach } from 'vitest'
import { useAdminConfig } from '../useAdminConfig'
import {
  SandboxChargeProvider,
  useSandboxCharge,
} from '@/components/admin/SandboxChargeProvider'
import { SANDBOX_LECTURE_SEULE } from '@/lib/sandboxAdmin'
import { CLES_LOGIQUES_API } from '@/lib/previewCharge'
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

/** Le corps réellement envoyé au serveur, décodé. */
// Story backlog-admin-06 : `save` poste un lot d'UNE entrée (`{ changes: [{ key, data }] }`). On
// déballe cette entrée, et on vérifie au passage que le lot n'en porte qu'une.
const corpsPoste = (fetchMock: ReturnType<typeof vi.fn>, appel = 0) => {
  const { changes } = JSON.parse((fetchMock.mock.calls[appel][1] as { body: string }).body)
  expect(changes).toHaveLength(1)
  return changes[0]
}

/** `features` COMPLET, tel que l'écran `/admin/fonctionnalites?monde=especes` le porte. */
const FEATURES_ECRAN = {
  share: true,
  download: true,
  comparison: true,
  fiche: { chart_info: false },
}

/** `kpi_placement` COMPLET, tel que `/admin/statistiques` le porte dans `kpiPlacementPersiste`. */
const KPI_ECRAN = { fiche: 'flux', territoire: 'entete' }

// ⛔ `afterEach`, jamais `beforeEach` (revue adverse du 2026-09-12) : écrit avant, le `fetch`
// stubé par le DERNIER test du fichier n'est jamais retiré et survit à la suite — un fichier
// voisin peut alors hériter d'un `fetch` qui rend 403 en boucle, selon l'ordre d'exécution.
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('BAS-10 / AC1–AC3 — la clé logique est TRADUITE au point de capture', () => {
  it('AC1 · `features_especes` atterrit sous `features`, section complète', async () => {
    refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => {
      await result.current.config.save(
        'features_especes' as AdminConfigKey,
        { show_apropos_especes: false },
        { valeurComplete: FEATURES_ECRAN }
      )
    })
    expect(result.current.charge.entrees.get('features')).toEqual({
      ...FEATURES_ECRAN,
      show_apropos_especes: false,
    })
    expect(result.current.charge.entrees.has('features_especes')).toBe(false)
  })

  it('AC2 · `features_fiche` atterrit sous `features`, surcharges `fiche.*` fondues', async () => {
    refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => {
      await result.current.config.save(
        'features_fiche' as AdminConfigKey,
        { chart_table: true },
        { valeurComplete: FEATURES_ECRAN }
      )
    })
    const features = result.current.charge.entrees.get('features') as Record<string, unknown>
    expect(features.fiche).toEqual({ chart_info: false, chart_table: true })
    expect(features.share).toBe(true)
  })

  it('AC3 · `kpi_placement_surface` atterrit sous `kpi_placement`, LES DEUX champs', async () => {
    refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => {
      await result.current.config.save(
        'kpi_placement_surface' as AdminConfigKey,
        { fiche: 'entete' },
        { valeurComplete: KPI_ECRAN }
      )
    })
    expect(result.current.charge.entrees.get('kpi_placement')).toEqual({
      fiche: 'entete',
      territoire: 'entete',
    })
  })
})

describe('BAS-10 / AC5 — ⛔ le POST envoyé au serveur est INCHANGÉ', () => {
  it.each([
    ['features_especes', { show_apropos_especes: false }, FEATURES_ECRAN],
    ['features_fiche', { chart_table: true }, FEATURES_ECRAN],
    ['kpi_placement_surface', { fiche: 'entete' }, KPI_ECRAN],
  ])('%s : la clé LOGIQUE et le fragment path-scopé partent comme avant', async (cle, fragment, complet) => {
    const fetchMock = refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => {
      await result.current.config.save(cle as AdminConfigKey, fragment, { valeurComplete: complet })
    })
    expect(corpsPoste(fetchMock)).toEqual({ key: cle, data: fragment })
    // ⛔ Et surtout : la valeur complète ne franchit PAS le réseau. Elle ne sert qu'à la charge.
    expect(JSON.stringify(corpsPoste(fetchMock))).not.toContain('"share"')
  })

  it('⛔ aucune clé RÉELLE traduite ne franchit le réseau, sur aucune des trois', async () => {
    // ⚠️ **Ce test remplace la « sonde de mutation (c) » d'origine, qui ne pouvait pas rougir**
    // (revue adverse du 2026-09-12) : elle construisait un littéral local puis vérifiait que deux
    // chaînes écrites à la main différaient, sans exercer une seule ligne de production. La vraie
    // sonde est le `it.each` ci-dessus — traduire avant le `fetch` le fait rougir sur les trois
    // clés. Celui-ci en est le pendant NÉGATIF, et il mord de la même façon : il exige que la clé
    // réelle soit absente du corps, ce qu'une traduction prématurée violerait immédiatement.
    for (const [logique, reelle, fragment, complet] of [
      ['features_especes', 'features', { show_apropos_especes: false }, FEATURES_ECRAN],
      ['features_fiche', 'features', { chart_table: true }, FEATURES_ECRAN],
      ['kpi_placement_surface', 'kpi_placement', { fiche: 'entete' }, KPI_ECRAN],
    ] as const) {
      const fetchMock = refusSandbox()
      const { result } = rendreSousProvider()
      await act(async () => {
        await result.current.config.save(logique as AdminConfigKey, fragment, { valeurComplete: complet })
      })
      const corps = corpsPoste(fetchMock)
      expect(corps.key).toBe(logique)
      expect(corps.key).not.toBe(reelle)
      expect(CLES_LOGIQUES_API as readonly string[]).toContain(corps.key)
    }
  })

  it('une écriture qui RÉUSSIT ne capture rien, valeur complète ou pas (zéro régression)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(reponse(200, { updated_at: new Date().toISOString() }))
    )
    const { result } = rendreSousProvider()
    await act(async () => {
      await result.current.config.save(
        'kpi_placement_surface' as AdminConfigKey,
        { fiche: 'entete' },
        { valeurComplete: KPI_ECRAN }
      )
    })
    expect(result.current.charge.entrees.size).toBe(0)
  })
})

describe('BAS-10 / AC4 — ⛔ la fusion PRÉSERVE, prouvé SUR LE CÂBLAGE et non sur la fonction pure', () => {
  /**
   * ⚠️ **Ce bloc est celui qui manquait, et son absence rendait AC4 invérifiable** (revue adverse
   * du 2026-09-12, mesuré). Les tests AC4 de `previewChargeClesLogiques.bas10.test.ts` passent par
   * un helper local qui **réimplémente** le point de capture : appliquer la faute naïve dans le
   * code de production — `enregistrerDansCharge(traduction.cle, data)`, c'est-à-dire exactement
   * le geste que la JSDoc du module appelle « le geste naturel » — y laissait **16/16 verts**.
   *
   * AC4 n'était donc prouvé que sur `TRADUCTION_CLE_LOGIQUE`, jamais à l'endroit où la faute
   * s'écrirait. Ces trois tests-ci passent par le hook RÉEL et son provider RÉEL : ils rougissent
   * sous cette mutation, ce qu'aucun test étiqueté AC4 ne faisait.
   */
  it('`features_especes` ne touche ni `share`, ni `download`, ni `comparison`, ni `fiche`', async () => {
    refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => {
      await result.current.config.save(
        'features_especes' as AdminConfigKey,
        { show_apropos_especes: false },
        { valeurComplete: FEATURES_ECRAN }
      )
    })
    const features = result.current.charge.entrees.get('features') as Record<string, unknown>
    expect(features.share).toBe(true)
    expect(features.download).toBe(true)
    expect(features.comparison).toBe(true)
    expect(features.fiche).toEqual({ chart_info: false })
  })

  it('`features_fiche` en DELTA préserve les surcharges `fiche.*` que l’écran n’a pas touchées', async () => {
    // ⛔ Le cas que D2 nomme : un spread `{ ...complet, fiche: fragment }` serait juste PAR
    // ACCIDENT aujourd'hui, et faux dès que le payload devient un delta. On poste donc un delta.
    refusSandbox()
    const complet = { ...FEATURES_ECRAN, fiche: { chart_info: false, chart_png_export: false } }
    const { result } = rendreSousProvider()
    await act(async () => {
      await result.current.config.save(
        'features_fiche' as AdminConfigKey,
        { chart_table: true },
        { valeurComplete: complet }
      )
    })
    const features = result.current.charge.entrees.get('features') as Record<string, unknown>
    expect(features.fiche).toEqual({ chart_info: false, chart_png_export: false, chart_table: true })
    expect(features.share).toBe(true)
  })

  it('⛔ `kpi_placement_surface` sur `fiche` laisse `territoire` INTACT — le cas MUET', async () => {
    // Des trois, c'est le seul qu'aucun refus de schéma ne rattrape : le fragment nu est ACCEPTÉ,
    // retenu, zéro retrait — lien valide, `territoire` effacé, démonstration fausse en silence.
    refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => {
      await result.current.config.save(
        'kpi_placement_surface' as AdminConfigKey,
        { fiche: 'entete' },
        { valeurComplete: KPI_ECRAN }
      )
    })
    expect(result.current.charge.entrees.get('kpi_placement')).toEqual({
      fiche: 'entete',
      territoire: 'entete',
    })
  })
})

describe('BAS-10 / AC11 — deux écritures de `features` dans la même session', () => {
  it('les deux clés logiques du MÊME clic « Enregistrer » s’empilent', async () => {
    // `handleSaveEspeces` poste `features_fiche` PUIS `features_especes`, à la suite.
    refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => {
      await result.current.config.save(
        'features_fiche' as AdminConfigKey,
        { chart_table: true },
        { valeurComplete: FEATURES_ECRAN }
      )
    })
    await act(async () => {
      await result.current.config.save(
        'features_especes' as AdminConfigKey,
        { show_apropos_especes: false },
        { valeurComplete: FEATURES_ECRAN }
      )
    })
    const features = result.current.charge.entrees.get('features') as Record<string, unknown>
    expect(features.show_apropos_especes).toBe(false)
    expect(features.fiche).toEqual({ chart_info: false, chart_table: true })
    expect(result.current.charge.entrees.size).toBe(1)
  })

  it('l’onglet Territoires (clé RÉELLE) puis l’onglet Espèces : les deux réglages survivent', async () => {
    refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => {
      await result.current.config.save('features', { ...FEATURES_ECRAN, share: false })
    })
    await act(async () => {
      await result.current.config.save(
        'features_especes' as AdminConfigKey,
        { show_apropos_especes: false },
        { valeurComplete: FEATURES_ECRAN }
      )
    })
    const features = result.current.charge.entrees.get('features') as Record<string, unknown>
    expect(features.share).toBe(false) // ⛔ le réglage de l'onglet Territoires SURVIT
    expect(features.show_apropos_especes).toBe(false)
  })
})

describe('BAS-10 / repli et non-régression', () => {
  it('sans `valeurComplete`, la clé logique garde le comportement d’avant la story', async () => {
    refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => {
      await result.current.config.save('features_especes' as AdminConfigKey, { show_apropos_especes: false })
    })
    expect(result.current.charge.entrees.get('features_especes')).toEqual({
      show_apropos_especes: false,
    })
    expect(result.current.charge.entrees.has('features')).toBe(false)
  })

  it('⛔ une valeur complète passée sur une clé RÉELLE est ignorée — la section postée fait foi', async () => {
    // Une clé réelle poste DÉJÀ la section complète : empiler une « base » dessus n'aurait aucun
    // sens et rendrait impossible de RETIRER un champ (le contrat « dernière écriture gagnante »).
    refusSandbox()
    const { result } = rendreSousProvider()
    await act(async () => {
      await result.current.config.save('theme', { v: 2 }, { valeurComplete: { v: 1, autre: true } })
    })
    expect(result.current.charge.entrees.get('theme')).toEqual({ v: 2 })
  })

  it('⛔ HORS PROVIDER, le hook ne lève JAMAIS avec une valeur complète', async () => {
    refusSandbox()
    const { result } = renderHook(() => useAdminConfig())
    await act(async () => {
      await result.current.save(
        'kpi_placement_surface' as AdminConfigKey,
        { fiche: 'entete' },
        { valeurComplete: KPI_ECRAN }
      )
    })
    expect(result.current.dernierRefusSandbox()).toBe(true)
  })

  it('⛔ l’accumulateur ne partage AUCUNE référence avec l’état de l’écran', async () => {
    // La fusion part de `complet`, un objet d'ÉTAT : sans copie, un écran qui mute son state en
    // place après le refus ferait voyager dans le lien une valeur que le POST n'a jamais portée.
    refusSandbox()
    const { result } = rendreSousProvider()
    const etatEcran = { share: true, download: true, comparison: true, fiche: { chart_info: false } }
    await act(async () => {
      await result.current.config.save(
        'features_especes' as AdminConfigKey,
        { show_apropos_especes: false },
        { valeurComplete: etatEcran }
      )
    })
    etatEcran.fiche.chart_info = true // mutation en place, après coup
    const features = result.current.charge.entrees.get('features') as { fiche: { chart_info: boolean } }
    expect(features.fiche.chart_info).toBe(false)
  })

  // ⚠️ **Le test « la mutation arrive avant le flush React » a été RETIRÉ d'ici, et ce retrait
  // est un constat, pas un abandon** (revue adverse du 2026-09-12) : `act()` draine les
  // microtasks, donc la fenêtre est refermée avant qu'un test de rendu ne puisse l'observer — il
  // restait vert avec ET sans le figeage, c'est-à-dire qu'il ne prouvait rien. Le figeage est
  // testé là où il vit et où il peut rougir : `previewChargeClesLogiques.bas10.test.ts`,
  // « `fusionner` ne voit PAS une mutation postérieure de l'état de l'écran ».

  it.each([
    ['null', null],
    ['un tableau', []],
    ['une chaîne (la sortie de `resolveKpiPlacement`)', 'flux'],
    ['un nombre', 0],
  ])(
    '⛔ une valeur complète qui n’est pas un objet (%s) NE traduit pas — la clé retombe hors périmètre',
    async (_libelle, complet) => {
      // ⚠️ **La garde est de FORME, jamais `=== undefined`** (revue adverse du 2026-09-12). Les
      // fusions sont des spreads NUS : `{ ...null }` rend `{}`, donc une valeur non-objet
      // produirait le **fragment nu** sous la vraie clé — l'injection naïve, dans sa variante
      // MUETTE (`{ fiche: 'entete' }` est ACCEPTÉ par le schéma, `territoire` effacé, zéro
      // retrait). Le repli correct est celui d'avant la story : la clé logique entre telle
      // quelle, et le producteur la retire EN LA NOMMANT.
      refusSandbox()
      const { result } = rendreSousProvider()
      await act(async () => {
        await result.current.config.save(
          'kpi_placement_surface' as AdminConfigKey,
          { fiche: 'entete' },
          { valeurComplete: complet }
        )
      })
      expect(result.current.charge.entrees.has('kpi_placement')).toBe(false)
      expect(result.current.charge.entrees.get('kpi_placement_surface')).toEqual({ fiche: 'entete' })
    }
  )
})
