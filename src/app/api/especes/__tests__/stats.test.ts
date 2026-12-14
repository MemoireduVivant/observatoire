// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC10 — route /api/especes/[cd_ref]/stats (Story 8-6).
 *
 * Mock `pool.query` via `vi.mock('@/lib/db')`. Vérifie validation cd_ref,
 * paramétrage SQL, multi-tenant (vm()), et structure du payload `{ kpi, pheno, annuel, anMois }`.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

// BAS-1 (correctif de revue adverse du 2026-09-03) — cette route consulte désormais
// `requetePorteUnPreview()` pour refuser d'écrire dans un cache PARTAGÉ quand la requête porte
// un preview. Le prédicat appelle `headers()`, qui lève hors contexte de requête : sous Vitest
// il n'y en a aucun, et c'est DÉLIBÉRÉ côté production (le `DynamicServerError` doit remonter,
// cf. `adminConfigEffective.ts`). On le rebranche donc sur « pas de preview » — le régime
// nominal, celui de 100 % des tenants —, sans rien changer au chemin exercé.
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
}))


vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { invalidateFicheConfigCache } from '@/lib/adminConfig'
import { GET as getStats } from '../[cd_ref]/stats/route'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => {
  mockQuery.mockReset()
  // ⚠️ A7/D3 — `getDonneesVolumineusesThreshold()` est CACHÉ (TTL de process + dédup en vol)
  // depuis `backlog-perf-budget-clients-pool` : c'est ce qui a retiré le cinquième client du
  // pool sur le chemin nominal des fiches. Corollaire pour CE fichier : sans cette remise à
  // zéro, la route n'émet la lecture du seuil que dans le premier cas exécuté, et la SÉQUENCE
  // de `mockResolvedValueOnce` que ces tests vérifient se décale — silencieusement, et selon
  // l'ordre des cas. On repart donc systématiquement d'un cache froid.
  invalidateFicheConfigCache()
})

/**
 * ⚠️ Forme de ligne du KPI VM-FIRST (story `backlog-comptage-obs-distinctes-1-fiches`).
 * `nb_obs_zone` porte une valeur DIFFÉRENTE À DESSEIN : le payload doit rendre la mesure
 * DISTINCTE (1247) et jamais la somme de rattachements (1999). Deux valeurs identiques
 * rendraient ce test vert sur un câblage qui servirait la mauvaise des deux.
 */
const kpiRow = {
  nb_obs_distinct: '1247',
  nb_obs_zone: '1999',
  nb_communes: '127',
  an_min: 1998,
  an_max: 2025,
}

const phenoRows = [
  { mois_obs: 1, nb_obs: '12' },
  { mois_obs: 5, nb_obs: '142' },
  { mois_obs: 12, nb_obs: '8' },
]

// Grain temporel story 16-1 (nb_especes présent en SQL mais ignoré côté espèce).
const annuelRows = [
  { an_obs: 2023, nb_obs: '120', nb_especes: '1' },
  { an_obs: 2024, nb_obs: '200', nb_especes: '1' },
]

const anMoisRows = [
  { an_obs: 2023, mois_obs: 5, nb_obs: '80'  },
  { an_obs: 2024, mois_obs: 6, nb_obs: '150' },
]

function callRoute(cdRef: string) {
  return getStats(new Request(`http://localhost/api/especes/${cdRef}/stats`), {
    params: Promise.resolve({ cd_ref: cdRef }),
  })
}

function mockKpiPheno() {
  // Ordre du Promise.all (story 16-11) : kpi, pheno, annuel, anMois.
  // + 5ᵉ requête depuis story opt-in #2 : seuil tenant (admin_config.fiche_config) —
  //   rows:[] → getDonneesVolumineusesThreshold retourne le défaut 60 000.
  mockQuery
    .mockResolvedValueOnce({ rows: [kpiRow] } as never)
    .mockResolvedValueOnce({ rows: phenoRows } as never)
    .mockResolvedValueOnce({ rows: annuelRows } as never)
    .mockResolvedValueOnce({ rows: anMoisRows } as never)
    .mockResolvedValueOnce({ rows: [] } as never)
}

describe('GET /api/especes/[cd_ref]/stats — validation', () => {
  it('retourne 400 quand cd_ref est non numérique', async () => {
    const res = await callRoute('abc')
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('cd_ref invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 400 quand cd_ref dépasse la borne haute', async () => {
    const res = await callRoute('10000000')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })
})

describe('GET /api/especes/[cd_ref]/stats — payload structuré', () => {
  it('retourne 200 + payload { kpi, pheno, annuel, anMois } pour un cd_ref valide', async () => {
    mockKpiPheno()
    const res = await callRoute('60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({
      kpi: { nb_obs: 1247, nb_communes: 127, an_min: 1998, an_max: 2025 },
      pheno: [
        { mois_obs: 1, nb_obs: 12 },
        { mois_obs: 5, nb_obs: 142 },
        { mois_obs: 12, nb_obs: 8 },
      ],
      annuel: [
        { an_obs: 2023, nb_obs: 120 },
        { an_obs: 2024, nb_obs: 200 },
      ],
      anMois: [
        { an_obs: 2023, mois_obs: 5, nb_obs: 80  },
        { an_obs: 2024, mois_obs: 6, nb_obs: 150 },
      ],
      // Story 17-2 (AC-2.3) : nb_obs 1247 < seuil 60 000 → drapeau false.
      donneesVolumineuses: false,
    })
  })

  it('lance 5 requêtes Promise.all (kpi + pheno + annuel + anMois + seuil tenant)', async () => {
    mockKpiPheno()
    await callRoute('60630')
    // 5ᵉ = résolution du seuil tenant (admin_config.fiche_config, story opt-in #2).
    expect(mockQuery).toHaveBeenCalledTimes(5)
    const [seuilSql, seuilParams] = mockQuery.mock.calls[4]
    expect(seuilSql).toContain('admin_config')
    expect(seuilParams).toEqual(['fiche_config'])
  })

  it("retourne KPI=0 + pheno=[] + annuel=[] + anMois=[] quand le cd_ref n'a aucune obs", async () => {
    // ⚠️ Défaut `mockResolvedValue` (et non quatre `…Once`) : une VM de comptage VIDE fait
    // retomber CHAQUE série sur sa requête live (patron `coldVmFirstRows`), donc la route
    // émet jusqu'à une requête de REPLI par série. Une file de mocks à longueur fixe
    // s'épuisait et faisait rendre 500 — ce test couvre désormais ce chemin pour de bon.
    // (La concurrence reste de 4 : les deux requêtes d'une série sont SÉQUENTIELLES.)
    mockQuery.mockResolvedValue({ rows: [] } as never)
    mockQuery
      // VM interrogée, espèce inconnue des DEUX mesures ⇒ 0 honnête (et non un repli fantôme).
      .mockResolvedValueOnce({
        rows: [{ nb_obs_distinct: null, nb_obs_zone: null, nb_communes: null, an_min: null, an_max: null }],
      } as never)
    const res = await callRoute('60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.kpi).toEqual({ nb_obs: 0, nb_communes: 0, an_min: null, an_max: null })
    expect(body.pheno).toEqual([])
    expect(body.annuel).toEqual([])
    expect(body.anMois).toEqual([])
  })

  it('annuel = clé VM-only [{an_obs, nb_obs}] sans nb_especes côté espèce (story 16-1)', async () => {
    mockKpiPheno()
    await callRoute('60630')
    // 3ᵉ requête = annuel. ⚠️ Depuis `backlog-comptage-obs-distinctes-1-fiches`, le chemin
    // FROID lit la VM de comptage distinct (grain SANS zone) et NON `observatoire_commune` :
    // sommer des rattachements cross-communes déformait la PENTE de la courbe.
    const [annuelSql, annuelParams] = mockQuery.mock.calls[2]
    expect(annuelSql).toContain('web.observatoire_espece_temporel')
    expect(annuelSql).not.toContain('web.observatoire_commune')
    expect(annuelSql).toContain('cd_ref = $1')
    expect(annuelSql).toContain('GROUP BY an_obs')
    expect(annuelParams).toEqual([60630])
    // 4ᵉ requête = anMois (an × mois).
    const [anMoisSql, anMoisParams] = mockQuery.mock.calls[3]
    expect(anMoisSql).toContain('GROUP BY an_obs, mois_obs')
    expect(anMoisParams).toEqual([60630])
  })
})

describe('GET /api/especes/[cd_ref]/stats — multi-tenant + paramétrage SQL', () => {
  it('utilise des requêtes paramétrées ($1) sur cd_ref pour kpi + pheno', async () => {
    mockKpiPheno()
    await callRoute('60630')
    const [kpiSql, kpiParams] = mockQuery.mock.calls[0]
    const [phenoSql, phenoParams] = mockQuery.mock.calls[1]
    expect(kpiSql).toContain('$1')
    expect(kpiParams).toEqual([60630])
    expect(phenoSql).toContain('$1')
    expect(phenoSql).toContain('GROUP BY mois_obs')
    expect(phenoParams).toEqual([60630])
  })

  it('résout la VM via vm() (multi-tenant) — kpi sur observatoire_commune', async () => {
    mockKpiPheno()
    await callRoute('60630')
    const [kpiSql] = mockQuery.mock.calls[0]
    expect(kpiSql).toContain('web.observatoire_commune')
  })
})


describe('GET /api/especes/[cd_ref]/stats — erreurs', () => {
  it('retourne 500 générique sans fuiter le détail SQL', async () => {
    mockQuery.mockRejectedValue(new Error('DB connection refused: secret-host:5432'))
    const res = await callRoute('60630')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
    expect(JSON.stringify(body)).not.toContain('secret-host')
  })
})
