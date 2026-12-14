// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Formulaire d'accès du site : une source ne tente qu'un nombre borné de mots de passe par
 * fenêtre. La borne est par source, sans fusible global : un fusible fermerait `/acces` à tous
 * sur les essais d'un seul. Source inconnue (aucun en-tête d'adresse) : pas de borne, une clé
 * partagée par tous serait ce même fusible.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { ReactElement } from 'react'

const etat = vi.hoisted(() => ({
  entetes: new Headers(),
  cookiePose: vi.fn(),
  compter: vi.fn(),
  remettre: vi.fn(),
  comparer: vi.fn(),
}))

class Redirection extends Error {
  constructor(public cible: string) { super(`REDIRECT:${cible}`) }
}
vi.mock('next/navigation', () => ({ redirect: (cible: string) => { throw new Redirection(cible) } }))
vi.mock('next/headers', () => ({
  headers: async () => etat.entetes,
  cookies: async () => ({ set: etat.cookiePose }),
}))
vi.mock('bcryptjs', () => ({ default: { compare: (...a: unknown[]) => etat.comparer(...a) } }))
vi.mock('@/lib/adminConfig', () => ({
  getSiteAccessConfig: vi.fn(async () => ({ enabled: true, hash: '$2a$HACHE', version: 4 })),
  checkAndIncrementAccesAttempt: (...a: unknown[]) => etat.compter(...a),
  resetAccesAttempts: (...a: unknown[]) => etat.remettre(...a),
}))
vi.mock('@/lib/adminConfigEffective', () => ({
  getAdminConfigForRequest: vi.fn(async () => ({ seo: { title: 'Observatoire de test' } })),
}))
vi.mock('@/lib/siteAccess', () => ({
  verdictAcces: vi.fn(async () => ({ kind: 'refuse', code: 'site_access_required' })),
  contexteBarriere: () => ({ secret: 'secret-de-test-pour-la-barriere', instance: 'instance-de-test', maintenant: Date.now() }),
}))

import AccesPage from '../page'

/** L'action serveur du formulaire, cherchée dans l'arbre rendu par la page. */
function actionDuFormulaire(noeud: unknown): ((fd: FormData) => Promise<void>) | null {
  if (noeud === null || typeof noeud !== 'object') return null
  if (Array.isArray(noeud)) {
    for (const enfant of noeud) {
      const trouvee = actionDuFormulaire(enfant)
      if (trouvee) return trouvee
    }
    return null
  }
  const element = noeud as ReactElement<{ action?: unknown; children?: unknown }>
  if (element.type === 'form' && typeof element.props?.action === 'function') {
    return element.props.action as (fd: FormData) => Promise<void>
  }
  return actionDuFormulaire(element.props?.children)
}

/** Soumet le mot de passe et rend la cible de la redirection. */
async function soumettre(motDePasse: string, from = '/territoires'): Promise<string> {
  const page = await AccesPage({ searchParams: Promise.resolve({ from }) })
  const action = actionDuFormulaire(page)
  if (!action) throw new Error('formulaire introuvable')
  const fd = new FormData()
  fd.set('password', motDePasse)
  try {
    await action(fd)
    return '(aucune redirection)'
  } catch (e) {
    if (e instanceof Redirection) return e.cible
    throw e
  }
}

beforeEach(() => {
  vi.stubEnv('COOLIFY_RESOURCE_UUID', 'abc')
  vi.stubEnv('AUTH_SECRET', 'secret-de-test-pour-la-barriere')
  etat.entetes = new Headers({ 'x-real-ip': '203.0.113.7' })
  etat.cookiePose.mockReset()
  etat.compter.mockReset()
  etat.compter.mockResolvedValue({ blocked: false })
  etat.remettre.mockReset()
  etat.comparer.mockReset()
  etat.comparer.mockResolvedValue(false)
})
afterEach(() => vi.unstubAllEnvs())

describe('borne d’essais par source', () => {
  it('source au-delà de sa borne : refus dit à l’écran, mot de passe jamais comparé, aucun cookie', async () => {
    etat.compter.mockResolvedValue({ blocked: true })
    etat.comparer.mockResolvedValue(true)
    expect(await soumettre('le-bon-mot-de-passe')).toBe('/acces?from=%2Fterritoires&error=limite')
    expect(etat.comparer).not.toHaveBeenCalled()
    expect(etat.cookiePose).not.toHaveBeenCalled()
  })

  it('essai admis et mot de passe faux : compté sous la clé de la source, jamais sous son adresse', async () => {
    expect(await soumettre('un-mauvais')).toBe('/acces?from=%2Fterritoires&error=wrong')
    expect(etat.compter).toHaveBeenCalledTimes(1)
    const [cle] = etat.compter.mock.calls[0] as [string]
    expect(cle).toMatch(/^[0-9a-f]{24}$/)
    expect(cle).not.toContain('203')
    expect(etat.remettre).not.toHaveBeenCalled()
  })

  it('bon mot de passe : cookie posé, compteur de la source remis à zéro', async () => {
    etat.comparer.mockResolvedValue(true)
    expect(await soumettre('le-bon-mot-de-passe')).toBe('/territoires')
    expect(etat.cookiePose).toHaveBeenCalledTimes(1)
    expect(etat.remettre).toHaveBeenCalledWith(etat.compter.mock.calls[0][0])
  })

  it('deux sources : deux clés, les essais de l’une ne comptent pas pour l’autre', async () => {
    await soumettre('un-mauvais')
    etat.entetes = new Headers({ 'x-real-ip': '203.0.113.99' })
    await soumettre('un-mauvais')
    expect(etat.compter.mock.calls[0][0]).not.toBe(etat.compter.mock.calls[1][0])
  })

  it('source inconnue : aucune borne, le mot de passe est vérifié comme avant', async () => {
    etat.entetes = new Headers()
    etat.comparer.mockResolvedValue(true)
    expect(await soumettre('le-bon-mot-de-passe')).toBe('/territoires')
    expect(etat.compter).not.toHaveBeenCalled()
    expect(etat.remettre).not.toHaveBeenCalled()
  })
})
