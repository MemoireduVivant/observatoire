// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { describeGpkgError } from '@/lib/data/share'

/**
 * Story 14-1 (AC1/AC6) — distinction réseau vs serveur du message d'erreur GPKG.
 * Le helper pur `describeGpkgError` est testé isolément (pas de rendu React).
 */
describe('describeGpkgError', () => {
  const res = (init: { status?: number; synthetic?: boolean; body?: unknown }): Response => {
    const headers: Record<string, string> = {}
    if (init.synthetic) headers['X-Synthetic'] = '1'
    return new Response(init.body === undefined ? null : JSON.stringify(init.body), {
      status: init.status ?? 500,
      headers,
    })
  }

  it('Response synthétique X-Synthetic:1 → message RÉSEAU (joindre le serveur)', async () => {
    const msg = await describeGpkgError(res({ status: 503, synthetic: true }))
    expect(msg).toMatch(/Impossible de joindre le serveur/)
    expect(msg).not.toMatch(/Export GPKG indisponible/)
  })

  it('500 avec corps {error} → message SERVEUR incluant statut + error', async () => {
    const msg = await describeGpkgError(res({ status: 500, body: { error: 'Erreur serveur' } }))
    expect(msg).toMatch(/Export GPKG indisponible \(500\)/)
    expect(msg).toMatch(/Erreur serveur/)
    expect(msg).not.toMatch(/Impossible de joindre le serveur/)
  })

  it('500 sans corps JSON parsable → message serveur avec statut, sans crash', async () => {
    const notJson = new Response('<html>oops</html>', { status: 500 })
    const msg = await describeGpkgError(notJson)
    expect(msg).toMatch(/Export GPKG indisponible \(500\)/)
  })

  it('404 avec corps {error} → statut 404 propagé dans le message', async () => {
    const msg = await describeGpkgError(res({ status: 404, body: { error: 'Territoire introuvable' } }))
    expect(msg).toMatch(/Export GPKG indisponible \(404\)/)
    expect(msg).toMatch(/Territoire introuvable/)
  })

  // Story 14-11 (AC3) — module natif indisponible : message HUMAIN, SANS code HTTP.
  it('503 + reason native-unavailable → message humain SANS « 503 »/« 500 » ni « Export GPKG indisponible »', async () => {
    const msg = await describeGpkgError(
      res({ status: 503, body: { error: 'Export GPKG temporairement indisponible', reason: 'native-unavailable' } })
    )
    expect(msg).not.toMatch(/503/)
    expect(msg).not.toMatch(/500/)
    expect(msg).not.toMatch(/Export GPKG indisponible/)
    expect(msg).toMatch(/momentanément indisponible/)
    expect(msg).toMatch(/pas lié à votre sélection/)
  })

  it('503 SANS reason classé → fallback message serveur avec statut (non native)', async () => {
    const msg = await describeGpkgError(res({ status: 503, body: { error: 'Service Unavailable' } }))
    expect(msg).toMatch(/Export GPKG indisponible \(503\)/)
  })
})
