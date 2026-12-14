// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-embed-sites-autorises (AC12) : la page « Territoires › Boutons et filtres » lit
 * `embed_config` côté SERVEUR (server-only, absente de `GET /api/admin/config`), son jeton de
 * version, sa date et l'état de la barrière d'accès, puis les passe au panneau.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

const etat = vi.hoisted(() => ({
  stored: null as unknown,
  reperes: null as unknown,
  barriere: { kind: 'desactivee' } as { kind: string },
  clesReperes: [] as string[],
}))

vi.mock('@/lib/embed/embedConfig', () => ({
  getEmbedConfigStored: vi.fn(async () => etat.stored),
}))
vi.mock('@/lib/adminConfig', () => ({
  getAdminConfigReperes: vi.fn(async (cles: string[]) => {
    etat.clesReperes = cles
    return etat.reperes
  }),
}))
vi.mock('@/lib/siteAccessEtat', () => ({ lireEtatSiteAccess: vi.fn(async () => etat.barriere) }))
vi.mock('../BoutonsEtFiltresPanel', () => ({ BoutonsEtFiltresPanel: () => null }))

import BoutonsEtFiltresPage from '../page'

async function propsTransmises(): Promise<Record<string, unknown>> {
  const page = (await BoutonsEtFiltresPage()) as { props: { children: { props: Record<string, unknown> } } }
  return page.props.children.props
}

beforeEach(() => {
  etat.stored = null
  etat.reperes = null
  etat.barriere = { kind: 'desactivee' }
  delete process.env.SANDBOX_ADMIN_ENABLED
})

describe('page Boutons et filtres : embed_config lue côté serveur (AC12)', () => {
  it('valeur stockée, version, date et barrière passées au panneau', async () => {
    etat.stored = { frame_ancestors: ['https://www.gon.fr'] }
    etat.reperes = { embed_config: { version: 'v-embed', modifieA: new Date('2026-10-02T12:05:00Z') } }
    etat.barriere = { kind: 'activee' }
    const p = await propsTransmises()
    expect(etat.clesReperes).toEqual(['embed_config'])
    expect(p.embedConfig).toEqual({ frame_ancestors: ['https://www.gon.fr'] })
    expect(p.embedConfigVersion).toBe('v-embed')
    // 12:05 UTC en été = 14:05 à Paris (formateur unique).
    expect(p.embedConfigModifieLe).toBe('02/10/2026 à 14:05')
    expect(p.barriereActive).toBe(true)
    expect(p.previewDisponible).toBe(false)
  })

  it('jamais réglée : null, version null (la ligne n’existe pas), pas de date', async () => {
    etat.reperes = { embed_config: { version: null, modifieA: null } }
    const p = await propsTransmises()
    expect(p.embedConfig).toBeNull()
    expect(p.embedConfigVersion).toBeNull()
    expect(p.embedConfigModifieLe).toBeNull()
    expect(p.barriereActive).toBe(false)
  })

  it('base injoignable : version inconnue (rien à contrôler), aucune date', async () => {
    etat.reperes = null
    const p = await propsTransmises()
    expect(p.embedConfigVersion).toBeUndefined()
    expect(p.embedConfigModifieLe).toBeNull()
  })

  it('barrière illisible : comptée active (dans le doute, on ferme)', async () => {
    etat.barriere = { kind: 'illisible' }
    const p = await propsTransmises()
    expect(p.barriereActive).toBe(true)
  })
})
