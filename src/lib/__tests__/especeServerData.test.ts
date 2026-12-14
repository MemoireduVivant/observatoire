// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC7 — helper SSR `getEspeceIdentite`.
 *
 * Story 8-1 (architecture §4.7). Mock `pool.query` via `vi.mock('@/lib/db')`
 * pour vérifier la requête paramétrée et la transformation des colonnes
 * snake_case vers camelCase. Le helper est appelé depuis le Server Component
 * `app/espece/[cd_ref]/page.tsx` pour décider `notFound()` et générer le
 * `<title>` métadata.
 *
 * Story 9-2 : cas bypass E2E (AC2) — flag présent + cookie valide → pas de
 * pool.query ; flag absent → requête DB inchangée (non-régression).
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'

// backlog-admin-04b : la route lit la porte du preview (périmètre de règnes prévisualisable, gate
// de cache) ; hors requête Next, `headers()` jette. Ni preview, ni périmètre prévisualisé.
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
  getPerimetrePrevisualise: async () => null,
}))

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))

import pool from '@/lib/db'
import { getEspeceIdentite, getTaxonIdentite } from '../especeServerData'
import { computeBypassToken } from '../e2eBypass'

const mockQuery = vi.mocked(pool.query)

function makeHeaders(cookie: string | null): { get(name: string): string | null } {
  return { get: (name: string) => (name === 'cookie' ? cookie : null) }
}

beforeEach(() => {
  mockQuery.mockReset()
  delete process.env.OBS_E2E_BYPASS_SECRET
})

afterEach(() => {
  delete process.env.OBS_E2E_BYPASS_SECRET
})

describe('getEspeceIdentite', () => {
  it('retourne un objet identité quand la requête remonte 1 ligne', async () => {
    mockQuery.mockResolvedValue({
      rows: [{
        cd_ref: '60630',
        diffusee: true,
        lb_nom: 'Lutra lutra',
        nom_vern: "Loutre d'Europe",
        group2_inpn: 'Mammifères',
      }],
    } as never)

    const result = await getEspeceIdentite(60630)
    expect(result).toMatchObject({
      cdRef: 60630,
      nomValide: 'Lutra lutra',
      nomVern: "Loutre d'Europe",
      group2Inpn: 'Mammifères',
    })
  })

  it('retourne null si aucune ligne ne remonte', async () => {
    mockQuery.mockResolvedValue({ rows: [] } as never)
    const result = await getEspeceIdentite(99999999)
    expect(result).toBeNull()
  })

  it("utilise une requête paramétrée ($1) sur taxonomie.taxref avec cd_nom = cd_ref", async () => {
    mockQuery.mockResolvedValue({ rows: [] } as never)
    await getEspeceIdentite(12345)
    expect(mockQuery).toHaveBeenCalledTimes(1)
    const [sql, params] = mockQuery.mock.calls[0]
    expect(sql).toContain('taxonomie.taxref')
    // Prédicat « taxon valide », insensible à l'alias de table : la story
    // backlog-perimetre-regnes-admin a aliasé la CTE en `tx` pour pouvoir y greffer le
    // filtre de périmètre. C'est le PRÉDICAT qui compte ici, pas sa graphie.
    expect(sql).toMatch(/(\w+\.)?cd_nom = (\w+\.)?cd_ref/)
    expect(sql).toContain('$1')
    // Périmètre LIBRE par défaut (aucune ligne admin_config dans ce test) ⇒ aucun
    // paramètre supplémentaire : le SQL reste celui d'avant la story.
    expect(params).toEqual([12345])
  })

  it('gère gracieusement un nom_vern null', async () => {
    mockQuery.mockResolvedValue({
      rows: [{
        cd_ref: '12345',
        diffusee: true,
        lb_nom: 'Foo bar',
        nom_vern: null,
        group2_inpn: 'Insectes',
      }],
    } as never)

    const result = await getEspeceIdentite(12345)
    expect(result).toMatchObject({
      cdRef: 12345,
      nomValide: 'Foo bar',
      nomVern: null,
      group2Inpn: 'Insectes',
    })
  })

  // ── Story 9-2 : cas bypass E2E ──────────────────────────────────────────────

  it('9-2 AC2 — bypass actif + cookie valide → retourne fixture sans appel pool.query', async () => {
    const secret = 'secret-vitest-9-2'
    process.env.OBS_E2E_BYPASS_SECRET = secret
    const token = computeBypassToken(secret)
    const headers = makeHeaders(`obs_e2e_bypass=${token}`)

    const result = await getEspeceIdentite(60585, headers)
    expect(result).not.toBeNull()
    expect(result?.cdRef).toBe(60585)
    expect(result?.nomValide).toBe('Vulpes vulpes')
    expect(result?.nomVern).toBe('Renard roux')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('9-2 AC2 — bypass actif + cookie invalide → pool.query exécuté normalement', async () => {
    process.env.OBS_E2E_BYPASS_SECRET = 'secret-vitest-9-2'
    mockQuery.mockResolvedValue({ rows: [] } as never)
    const headers = makeHeaders('obs_e2e_bypass=token_invalide')

    await getEspeceIdentite(60585, headers)
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('9-2 AC2 (non-régression) — sans reqHeaders, pool.query exécuté normalement', async () => {
    // Même avec secret présent, sans headers → bypass inerte
    process.env.OBS_E2E_BYPASS_SECRET = 'un-secret'
    mockQuery.mockResolvedValue({ rows: [] } as never)

    await getEspeceIdentite(60585)
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('9-2 AC7 (non-régression) — OBS_E2E_BYPASS_SECRET absent → pool.query exécuté normalement', async () => {
    mockQuery.mockResolvedValue({
      rows: [{ cd_ref: '60585', lb_nom: 'Vulpes vulpes', nom_vern: 'Renard roux', group2_inpn: 'Mammifères', diffusee: true }],
    } as never)
    const validToken = computeBypassToken('n-importe-quel-secret')
    const headers = makeHeaders(`obs_e2e_bypass=${validToken}`)

    // Sans le secret env, le bypass est inerte même avec un token "valide"
    const result = await getEspeceIdentite(60585, headers)
    expect(mockQuery).toHaveBeenCalledTimes(1)
    expect(result?.nomValide).toBe('Vulpes vulpes')
  })

  // ── Story 9-3 AC3 : enrichissement cdRefAncetres (additif) ──────────────────

  it('9-3 AC3 — expose cdRefAncetres (cd_ref ancêtres) en plus des champs Epic 8', async () => {
    mockQuery.mockResolvedValue({
      rows: [{
        cd_ref: '60630',
        diffusee: true,
        lb_nom: 'Lutra lutra',
        nom_vern: "Loutre d'Europe",
        group2_inpn: 'Mammifères',
        cd_ref_regne: '183716',
        cd_ref_phylum: '183717',
        cd_ref_classe: '359',
        cd_ref_ordre: '2621',
        cd_ref_famille: '187088',
      }],
    } as never)

    const result = await getEspeceIdentite(60630)
    // champs Epic 8 intacts
    expect(result).toMatchObject({
      cdRef: 60630,
      nomValide: 'Lutra lutra',
      nomVern: "Loutre d'Europe",
      group2Inpn: 'Mammifères',
    })
    // enrichissement 9-3
    expect(result?.cdRefAncetres).toEqual({
      regne: 183716,
      phylum: 183717,
      classe: 359,
      ordre: 2621,
      famille: 187088,
    })
  })

  it('9-3 AC3 — cdRefAncetres tous null quand les jointures ne résolvent rien', async () => {
    mockQuery.mockResolvedValue({
      rows: [{
        cd_ref: '12345',
        diffusee: true,
        lb_nom: 'Foo bar',
        nom_vern: null,
        group2_inpn: null,
        cd_ref_regne: null,
        cd_ref_phylum: null,
        cd_ref_classe: null,
        cd_ref_ordre: null,
        cd_ref_famille: null,
      }],
    } as never)

    const result = await getEspeceIdentite(12345)
    expect(result?.cdRefAncetres).toEqual({
      regne: null, phylum: null, classe: null, ordre: null, famille: null,
    })
  })
})

describe('getTaxonIdentite (Story 9-3 AC1/AC2)', () => {
  const taxonRow = {
    cd_ref: '187088',
    lb_nom: 'Paridae',
    regne: 'Animalia',
    phylum: 'Chordata',
    classe: 'Aves',
    ordre: 'Passeriformes',
    famille: 'Paridae',
    cd_ref_regne: '183716',
    cd_ref_phylum: '183717',
    cd_ref_classe: '359',
    cd_ref_ordre: '2621',
    cd_ref_famille: '187088',
  }

  it('AC1 — rang↔cd_ref cohérent → identité + cdRefAncetres', async () => {
    mockQuery.mockResolvedValue({ rows: [taxonRow] } as never)

    const result = await getTaxonIdentite('famille', 187088)
    expect(result).toEqual({
      cdRef: 187088,
      rang: 'famille',
      lbNom: 'Paridae',
      regne: 'Animalia',
      phylum: 'Chordata',
      classe: 'Aves',
      ordre: 'Passeriformes',
      famille: 'Paridae',
      cdRefAncetres: {
        regne: 183716, phylum: 183717, classe: 359, ordre: 2621, famille: 187088,
      },
    })
  })

  it('AC1 — incohérence rang↔cd_ref → null (CTE self exige id_rang = $2)', async () => {
    // cd_ref de famille annoncé en rang ordre → la garde id_rang renvoie 0 ligne
    mockQuery.mockResolvedValue({ rows: [] } as never)
    const result = await getTaxonIdentite('ordre', 187088)
    expect(result).toBeNull()
  })

  it('AC1 — cd_ref inexistant → null', async () => {
    mockQuery.mockResolvedValue({ rows: [] } as never)
    const result = await getTaxonIdentite('famille', 9999998)
    expect(result).toBeNull()
  })

  it('AC1 — requête paramétrée $1 (cdRef) + $2 (id_rang valeur, pas interpolation)', async () => {
    mockQuery.mockResolvedValue({ rows: [] } as never)
    await getTaxonIdentite('famille', 187088)
    expect(mockQuery).toHaveBeenCalledTimes(1)
    const [sql, params] = mockQuery.mock.calls[0]
    expect(sql).toContain('taxonomie.taxref')
    // Insensible à l'alias (`tx`), cf. commentaire du test jumeau plus haut.
    expect(sql).toMatch(/(\w+\.)?cd_nom = (\w+\.)?cd_ref/)
    expect(sql).toMatch(/(\w+\.)?id_rang = \$2/)
    // Périmètre LIBRE par défaut ⇒ pas de 3ᵉ paramètre.
    expect(params).toEqual([187088, 'FM']) // RANG_ID['famille']
  })

  it('AC2 — bypass actif + cookie valide + rang cohérent → fixture sans pool.query', async () => {
    const secret = 'secret-vitest-9-3'
    process.env.OBS_E2E_BYPASS_SECRET = secret
    const token = computeBypassToken(secret)
    const headers = makeHeaders(`obs_e2e_bypass=${token}`)

    // Fixture 186141 = Paridae (rang 'FM') dans e2eBypass (cd_ref validé sur une base réelle)
    const result = await getTaxonIdentite('famille', 186141, headers)
    expect(result).not.toBeNull()
    expect(result?.cdRef).toBe(186141)
    expect(result?.rang).toBe('famille')
    expect(result?.lbNom).toBe('Paridae')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('9-9 — bypass taxon expose la lignée ancêtre (fil cliquable E2E)', async () => {
    const secret = 'secret-vitest-9-9'
    process.env.OBS_E2E_BYPASS_SECRET = secret
    const token = computeBypassToken(secret)
    const headers = makeHeaders(`obs_e2e_bypass=${token}`)

    // Canidae (186214) : lignée Mammalia complète câblée dans la fixture
    const result = await getTaxonIdentite('famille', 186214, headers)
    expect(result?.lbNom).toBe('Canidae')
    expect(result?.regne).toBe('Animalia')
    expect(result?.classe).toBe('Mammalia')
    expect(result?.cdRefAncetres).toEqual({
      regne: 183716, phylum: 185694, classe: 186206, ordre: 186212, famille: 186214,
    })
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('AC2 — bypass actif mais rang incohérent avec la fixture → requête DB normale', async () => {
    process.env.OBS_E2E_BYPASS_SECRET = 'secret-vitest-9-3'
    const token = computeBypassToken('secret-vitest-9-3')
    const headers = makeHeaders(`obs_e2e_bypass=${token}`)
    mockQuery.mockResolvedValue({ rows: [] } as never)

    // Fixture 186141 est une famille (FM) ; on l'annonce en classe → pas de bypass
    await getTaxonIdentite('classe', 186141, headers)
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })

  it('AC2 (non-régression) — flag env absent → bypass inerte → requête DB', async () => {
    mockQuery.mockResolvedValue({ rows: [] } as never)
    const token = computeBypassToken('peu-importe')
    const headers = makeHeaders(`obs_e2e_bypass=${token}`)

    await getTaxonIdentite('famille', 186141, headers)
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })
})

// ─── Story `backlog-sensibilite-5a` (B8) : la règle d'existence ─────────────────────────────

describe('règle d’existence (B8) : une fiche n’existe que si une observation est diffusée', () => {
  const ligne = (diffusee: boolean | null) => ({
    cd_ref: '60630', lb_nom: 'Lutra lutra', nom_vern: null, group2_inpn: 'Mammifères', diffusee,
  })

  it('l’EXISTS sur la couche est dans la requête d’identité (un aller-retour), corrélé à tx.cd_ref', async () => {
    mockQuery.mockResolvedValue({ rows: [ligne(true)] } as never)
    expect(await getEspeceIdentite(60630)).not.toBeNull()
    expect(mockQuery).toHaveBeenCalledTimes(1)
    const sql = String(mockQuery.mock.calls[0][0])
    expect(sql).toContain('FROM diffusion.obs_diffusion o')
    expect(sql).toContain('WHERE tref.cd_ref = tx.cd_ref')
    expect(sql).toMatch(/\) AS diffusee/)
  })

  it.each([false, null])('espèce seule sans observation diffusée (%s), aucune sous-espèce : null, la réponse d’un inconnu', async (d) => {
    mockQuery
      .mockResolvedValueOnce({ rows: [ligne(d)] } as never)
      .mockResolvedValueOnce({ rows: [] } as never) // sous-espèces observées du catalogue
    expect(await getEspeceIdentite(60631)).toBeNull()
  })

  it('espèce seule sans observation, une sous-espèce diffusée : la fiche existe (groupe de sse=1)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [ligne(false)] } as never)
      .mockResolvedValueOnce({ rows: [{ cd_ref: 60632 }] } as never) // sous-espèces observées
      .mockResolvedValueOnce({ rows: [{ existe: true }] } as never)
    const r = await getEspeceIdentite(60633)
    expect(r?.nomValide).toBe('Lutra lutra')
    const [sqlGroupe, paramsGroupe] = mockQuery.mock.calls[2]
    expect(String(sqlGroupe)).toContain('tref.cd_ref = ANY($1::int[])')
    expect(paramsGroupe).toEqual([[60633, 60632]])
  })

  it('le groupe non plus n’a rien de diffusé : null', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [ligne(false)] } as never)
      .mockResolvedValueOnce({ rows: [{ cd_ref: 60635 }] } as never)
      .mockResolvedValueOnce({ rows: [{ existe: false }] } as never)
    expect(await getEspeceIdentite(60634)).toBeNull()
  })

  it('couche absente : CoucheIndisponibleError remonte, jamais une fiche servie sans contrôle (B7)', async () => {
    mockQuery.mockRejectedValue(Object.assign(new Error('relation "diffusion.obs_diffusion" does not exist'), { code: '42P01' }))
    await expect(getEspeceIdentite(60636)).rejects.toMatchObject({ name: 'CoucheIndisponibleError', codePg: '42P01' })
  })

  it('taxon supra : l’EXISTS est dans la requête, sur la colonne du rang, corrélé à tx.lb_nom', async () => {
    mockQuery.mockResolvedValue({ rows: [] } as never)
    expect(await getTaxonIdentite('famille', 187089)).toBeNull()
    const sql = String(mockQuery.mock.calls[0][0])
    expect(sql).toContain('FROM diffusion.obs_diffusion o')
    expect(sql).toContain('WHERE tref.famille = tx.lb_nom')
    expect(mockQuery).toHaveBeenCalledTimes(1)
  })
})
