// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests Vitest — module `e2eBypass.ts` (Story 9-2, AC1 / AC3 / AC4 / AC7).
 *
 * Cas couverts :
 *   AC7 — flag env absent → null même avec un cookie forgé
 *   AC1 — flag présent + signature valide → identité fixture (espèce)
 *   AC1 — flag présent + signature invalide → null
 *   AC1 — flag présent + cookie absent → null
 *   AC3 — kind:'taxon' + cd_ref cohérent → identité fixture taxon
 *   AC3 — cd_ref incohérent (espece only, pas de taxon) → null pour kind:'taxon'
 *   AC4 — resolveFicheBypass utilisable pour kind:'taxon' (cd_ref famille)
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { resolveFicheBypass, computeBypassToken, versionTuilesE2E } from '../e2eBypass'

const TEST_SECRET = 'secret-de-test-9-2'

function makeHeaders(cookie: string | null): { get(name: string): string | null } {
  return { get: (name: string) => (name === 'cookie' ? cookie : null) }
}

function validCookieHeader(secret: string = TEST_SECRET): string {
  return `obs_e2e_bypass=${computeBypassToken(secret)}`
}

describe('resolveFicheBypass', () => {
  beforeEach(() => {
    delete process.env.OBS_E2E_BYPASS_SECRET
  })

  afterEach(() => {
    delete process.env.OBS_E2E_BYPASS_SECRET
  })

  // ── AC7 : bypass inerte sans flag env ────────────────────────────────────────

  it("AC7 — retourne null si OBS_E2E_BYPASS_SECRET est absent (même cookie forgé)", () => {
    const headers = makeHeaders(validCookieHeader())
    expect(resolveFicheBypass(headers, 60585, 'espece')).toBeNull()
  })

  it("AC7 — retourne null si headers sont null", () => {
    process.env.OBS_E2E_BYPASS_SECRET = TEST_SECRET
    expect(resolveFicheBypass(null, 60585, 'espece')).toBeNull()
  })

  it("AC7 — retourne null si headers sont undefined", () => {
    process.env.OBS_E2E_BYPASS_SECRET = TEST_SECRET
    expect(resolveFicheBypass(undefined, 60585, 'espece')).toBeNull()
  })

  // ── AC1 : signature valide → identité fixture ─────────────────────────────────

  it("AC1 — retourne l'identite fixture Renard roux (60585) avec signature valide", () => {
    process.env.OBS_E2E_BYPASS_SECRET = TEST_SECRET
    const headers = makeHeaders(validCookieHeader())
    const result = resolveFicheBypass(headers, 60585, 'espece')
    expect(result).not.toBeNull()
    expect(result?.cdRef).toBe(60585)
    expect(result?.lbNom).toBe('Vulpes vulpes')
    expect(result?.nomVern).toBe('Renard roux')
    expect(result?.group2Inpn).toBe('Mammifères')
    expect(result?.kind).toBe('espece')
  })

  it("AC1 — retourne l'identite fixture Loutre (60630) avec signature valide", () => {
    process.env.OBS_E2E_BYPASS_SECRET = TEST_SECRET
    const headers = makeHeaders(validCookieHeader())
    const result = resolveFicheBypass(headers, 60630, 'espece')
    expect(result).not.toBeNull()
    expect(result?.cdRef).toBe(60630)
    expect(result?.lbNom).toBe('Lutra lutra')
    expect(result?.nomVern).toBe("Loutre d'Europe")
  })

  it("AC1 — retourne l'identite fixture Pigeon ramier (3424) avec signature valide", () => {
    process.env.OBS_E2E_BYPASS_SECRET = TEST_SECRET
    const headers = makeHeaders(validCookieHeader())
    const result = resolveFicheBypass(headers, 3424, 'espece')
    expect(result).not.toBeNull()
    expect(result?.cdRef).toBe(3424)
    expect(result?.lbNom).toBe('Columba palumbus')
  })

  it("AC1 — retourne null si la signature est invalide (token altere)", () => {
    process.env.OBS_E2E_BYPASS_SECRET = TEST_SECRET
    const headers = makeHeaders('obs_e2e_bypass=deadbeef1234567890abcdef')
    expect(resolveFicheBypass(headers, 60585, 'espece')).toBeNull()
  })

  it("AC1 — retourne null si le cookie est absent du header", () => {
    process.env.OBS_E2E_BYPASS_SECRET = TEST_SECRET
    const headers = makeHeaders(null)
    expect(resolveFicheBypass(headers, 60585, 'espece')).toBeNull()
  })

  it("AC1 — retourne null si le cookie obs_e2e_bypass est absent (autres cookies presents)", () => {
    process.env.OBS_E2E_BYPASS_SECRET = TEST_SECRET
    const headers = makeHeaders('session=abc123; other_cookie=xyz')
    expect(resolveFicheBypass(headers, 60585, 'espece')).toBeNull()
  })

  it("AC1 — retourne null si le secret env differe de celui utilise pour signer", () => {
    process.env.OBS_E2E_BYPASS_SECRET = 'mauvais-secret'
    const headers = makeHeaders(validCookieHeader(TEST_SECRET))
    expect(resolveFicheBypass(headers, 60585, 'espece')).toBeNull()
  })

  it("AC1 — retourne null pour un cd_ref absent de la table de fixtures", () => {
    process.env.OBS_E2E_BYPASS_SECRET = TEST_SECRET
    const headers = makeHeaders(validCookieHeader())
    expect(resolveFicheBypass(headers, 9999999, 'espece')).toBeNull()
  })

  // ── AC3 : kind:'taxon' ────────────────────────────────────────────────────────

  it("AC3 — kind:taxon retourne l'identite fixture Animalia (183716)", () => {
    process.env.OBS_E2E_BYPASS_SECRET = TEST_SECRET
    const headers = makeHeaders(validCookieHeader())
    const result = resolveFicheBypass(headers, 183716, 'taxon')
    expect(result).not.toBeNull()
    expect(result?.kind).toBe('taxon')
    expect(result?.cdRef).toBe(183716)
    expect(result?.lbNom).toBe('Animalia')
    expect(result?.rang).toBe('KD')
  })

  it("AC3 — kind:taxon retourne l'identite fixture Aves (185961)", () => {
    process.env.OBS_E2E_BYPASS_SECRET = TEST_SECRET
    const headers = makeHeaders(validCookieHeader())
    const result = resolveFicheBypass(headers, 185961, 'taxon')
    expect(result).not.toBeNull()
    expect(result?.rang).toBe('CL')
    expect(result?.lbNom).toBe('Aves')
  })

  it("AC3 — fixture incoherente (99001 n'a pas de kind:taxon) → null", () => {
    process.env.OBS_E2E_BYPASS_SECRET = TEST_SECRET
    const headers = makeHeaders(validCookieHeader())
    // 99001 n'a qu'une entree espece — taxon doit retourner null
    expect(resolveFicheBypass(headers, 99001, 'taxon')).toBeNull()
    // Mais espece doit fonctionner
    expect(resolveFicheBypass(headers, 99001, 'espece')).not.toBeNull()
  })

  // ── AC4 : point d'extension taxon (coherence rang) ───────────────────────────

  it("AC4 — resolveFicheBypass(kind:taxon) disponible pour branchement dans getTaxonIdentite", () => {
    process.env.OBS_E2E_BYPASS_SECRET = TEST_SECRET
    const headers = makeHeaders(validCookieHeader())
    // Famille Paridae (cd_ref 186141 validé sur une base réelle)
    const result = resolveFicheBypass(headers, 186141, 'taxon')
    expect(result).not.toBeNull()
    expect(result?.rang).toBe('FM')
    expect(result?.lbNom).toBe('Paridae')
    // 9-9 : lignée ancêtre exposée pour le fil d'Ariane cliquable
    expect(result?.ancetres?.cdRef.classe).toBe(185961)
    expect(result?.ancetres?.labels.regne).toBe('Animalia')
  })

  // ── Multi-cookies ─────────────────────────────────────────────────────────────

  it("extrait correctement le token quand plusieurs cookies sont presents", () => {
    process.env.OBS_E2E_BYPASS_SECRET = TEST_SECRET
    const token = computeBypassToken(TEST_SECRET)
    const headers = makeHeaders(`session=abc; obs_e2e_bypass=${token}; other=xyz`)
    expect(resolveFicheBypass(headers, 60585, 'espece')).not.toBeNull()
  })
})

describe('versionTuilesE2E (story backlog-contours-4, AC8)', () => {
  beforeEach(() => { delete process.env.OBS_E2E_BYPASS_SECRET })
  afterEach(() => { delete process.env.OBS_E2E_BYPASS_SECRET })

  it('inerte sans le secret, même cookies présents', () => {
    expect(versionTuilesE2E(makeHeaders(`${validCookieHeader()}; obs_e2e_version_tuiles=1-a`))).toBeNull()
  })

  it('la version du cookie quand le cookie signé est valide', () => {
    process.env.OBS_E2E_BYPASS_SECRET = TEST_SECRET
    expect(versionTuilesE2E(makeHeaders(`${validCookieHeader()}; obs_e2e_version_tuiles=1-a`))).toBe('1-a')
  })

  it('null sans cookie signé, sur une signature forgée, ou une version mal formée', () => {
    process.env.OBS_E2E_BYPASS_SECRET = TEST_SECRET
    expect(versionTuilesE2E(makeHeaders('obs_e2e_version_tuiles=1-a'))).toBeNull()
    expect(versionTuilesE2E(makeHeaders(`${validCookieHeader('autre')}; obs_e2e_version_tuiles=1-a`))).toBeNull()
    expect(versionTuilesE2E(makeHeaders(`${validCookieHeader()}; obs_e2e_version_tuiles=1-a%3Cscript`))).toBeNull()
    expect(versionTuilesE2E(makeHeaders(validCookieHeader()))).toBeNull()
    expect(versionTuilesE2E(null)).toBeNull()
  })
})
