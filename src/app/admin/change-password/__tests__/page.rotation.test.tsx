// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Rotation obligatoire du mot de passe admin (`/admin/change-password`) : l'action de la page passe
 * par l'écriture commune de `admin_auth`, augmente la version des sessions et renvoie l'auteur à
 * la connexion. L'opérateur et un admin déjà finalisé n'y écrivent rien.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { ReactElement, ReactNode } from 'react'

const etat = vi.hoisted(() => ({ session: null as unknown }))

class Redirection extends Error {
  constructor(public cible: string) { super(`REDIRECT:${cible}`) }
}

vi.mock('@/auth', () => ({ auth: vi.fn(async () => etat.session) }))
vi.mock('@/lib/adminConfig', () => ({
  getAdminAuthHash: vi.fn(),
  saveAdminSection: vi.fn(),
  resetLoginAttempts: vi.fn(async () => undefined),
}))
vi.mock('@/lib/db', () => ({
  default: { connect: vi.fn(async () => ({ query: vi.fn(async () => ({ rows: [] })), release: vi.fn() })) },
}))
vi.mock('bcryptjs', () => ({ default: { hash: vi.fn(async () => '$2b$12$' + 'n'.repeat(53)) } }))
vi.mock('next/navigation', () => ({ redirect: (c: string) => { throw new Redirection(c) } }))

const { getAdminAuthHash, saveAdminSection } = await import('@/lib/adminConfig')
const { default: ChangePasswordPage } = await import('../page')

const lire = vi.mocked(getAdminAuthHash)
const ecrire = vi.mocked(saveAdminSection)
const TEMPORAIRE = { hash: '$2b$12$' + 't'.repeat(53), mustChangePassword: true, versionSessions: 4 }
const FINALISE = { hash: '$2b$12$' + 'n'.repeat(53), mustChangePassword: false, versionSessions: 5 }

/** L'action serveur du formulaire de la page, lue dans l'arbre rendu. */
async function actionDuFormulaire(): Promise<(fd: FormData) => Promise<void>> {
  const arbre = await ChangePasswordPage({ searchParams: Promise.resolve({}) })
  const chercher = (n: ReactNode): ((fd: FormData) => Promise<void>) | null => {
    if (!n || typeof n !== 'object') return null
    if (Array.isArray(n)) {
      for (const e of n) {
        const r = chercher(e)
        if (r) return r
      }
      return null
    }
    const el = n as ReactElement<{ action?: unknown; children?: ReactNode }>
    if (el.type === 'form' && typeof el.props.action === 'function') return el.props.action as (fd: FormData) => Promise<void>
    return chercher(el.props?.children)
  }
  const action = chercher(arbre)
  if (!action) throw new Error('formulaire introuvable')
  return action
}

async function cible(action: (fd: FormData) => Promise<void>): Promise<string> {
  const fd = new FormData()
  fd.set('password', 'un-mot-de-passe-tres-long')
  fd.set('confirm', 'un-mot-de-passe-tres-long')
  try {
    await action(fd)
    return '(aucune redirection)'
  } catch (e) {
    if (e instanceof Redirection) return e.cible
    throw e
  }
}

beforeEach(() => {
  etat.session = { user: { name: 'Admin', versionSessions: 4 } }
  lire.mockReset()
  ecrire.mockReset()
  ecrire.mockResolvedValue({ success: true, updated_at: new Date() } as never)
})

describe('rotation obligatoire', () => {
  it('écrit le nouveau mot de passe, augmente la version des sessions et renvoie l’auteur à la connexion', async () => {
    lire
      .mockResolvedValueOnce(TEMPORAIRE) // porte de l'action : rotation attendue
      .mockResolvedValueOnce(TEMPORAIRE) // lecture sous verrou de l'écriture
      .mockResolvedValueOnce(FINALISE) // relecture de contrôle
    const action = await actionDuFormulaire()
    expect(await cible(action)).toBe('/admin/login?changed=1')
    expect(ecrire).toHaveBeenCalledTimes(1)
    expect(ecrire).toHaveBeenCalledWith(
      'admin_auth',
      { hash: FINALISE.hash, mustChangePassword: false, versionSessions: 5 },
      expect.objectContaining({ query: expect.any(Function) }),
    )
  })

  it('première connexion d’une instance neuve (aucune ligne) : version 1', async () => {
    lire.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce({ ...FINALISE, versionSessions: 1 })
    const action = await actionDuFormulaire()
    expect(await cible(action)).toBe('/admin/login?changed=1')
    expect(ecrire.mock.calls[0][1]).toMatchObject({ versionSessions: 1 })
  })

  it('admin déjà finalisé : renvoyé, rien n’est écrit', async () => {
    lire.mockResolvedValue(FINALISE)
    const action = await actionDuFormulaire()
    expect(await cible(action)).toBe('/admin?error=already-finalized')
    expect(ecrire).not.toHaveBeenCalled()
  })

  it('opérateur : renvoyé, rien n’est écrit', async () => {
    // La page le renvoie au tableau de bord dès le rendu ; l'action, postée quand même
    // (formulaire ouvert avant, ou requête forgée), le refuse à son tour.
    const operateur = { user: { name: 'Opérateur', isOperator: true, empreinteOperateur: 'abc' } }
    etat.session = operateur
    await expect(ChangePasswordPage({ searchParams: Promise.resolve({}) })).rejects.toThrow('REDIRECT:/admin')
    etat.session = { user: { name: 'Admin', versionSessions: 4 } }
    const action = await actionDuFormulaire()
    etat.session = operateur
    expect(await cible(action)).toBe('/admin?error=operator-cannot-rotate')
    expect(ecrire).not.toHaveBeenCalled()
  })
})
