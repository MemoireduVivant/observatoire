// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Actions de session de l'écran Sécurité : le mot de passe actuel est exigé pour en changer (sauf
 * pour l'opérateur), tout changement révoque les sessions admin et renvoie l'auteur à la
 * connexion, et les deux actions de déconnexion font ce que leur nom dit.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const etat = vi.hoisted(() => ({ session: null as unknown }))

class Redirection extends Error {
  constructor(public cible: string) { super(`REDIRECT:${cible}`) }
}

vi.mock('@/auth', () => ({
  auth: vi.fn(async () => etat.session),
  signOut: vi.fn(async (o?: { redirectTo?: string }) => { throw new Redirection(o?.redirectTo ?? '(sans cible)') }),
}))
vi.mock('@/lib/adminConfig', () => ({
  getAdminAuthHash: vi.fn(),
  getSiteAccessConfig: vi.fn(),
  saveAdminSection: vi.fn(),
  lireSiteAccessStocke: vi.fn(),
  checkAndIncrementAttempt: vi.fn(),
  resetLoginAttempts: vi.fn(),
}))
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers({ 'x-real-ip': '203.0.113.7' })) }))
vi.mock('@/lib/sessionAdminEcriture', () => ({
  ecrireMotDePasseAdmin: vi.fn(),
  revoquerSessionsAdmin: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }))
vi.mock('bcryptjs', () => ({ default: { hash: vi.fn(async () => '$2a$NOUVEAU'), compare: vi.fn() } }))
vi.mock('next/navigation', () => ({ redirect: (c: string) => { throw new Redirection(c) } }))

const bcrypt = (await import('bcryptjs')).default
const { signOut } = await import('@/auth')
const { getAdminAuthHash, checkAndIncrementAttempt, resetLoginAttempts } = await import('@/lib/adminConfig')
const { cleDeSource } = await import('@/lib/adresseSource')
const { ecrireMotDePasseAdmin, revoquerSessionsAdmin } = await import('@/lib/sessionAdminEcriture')
const { changePassword, seDeconnecter, deconnecterToutesLesSessions } = await import('../actions')

const compare = vi.mocked(bcrypt.compare)
const lire = vi.mocked(getAdminAuthHash)
const compter = vi.mocked(checkAndIncrementAttempt)
const remettre = vi.mocked(resetLoginAttempts)
const ecrire = vi.mocked(ecrireMotDePasseAdmin)
const revoquer = vi.mocked(revoquerSessionsAdmin)
const deconnexion = signOut as unknown as ReturnType<typeof vi.fn>
const OK = { success: true as const, updated_at: new Date() }
const ADMIN = { user: { name: 'Admin', versionSessions: 0 } }
const OPERATEUR = { user: { name: 'Opérateur', isOperator: true, empreinteOperateur: 'abc' } }

async function cible(fn: (fd: FormData) => Promise<void>, fd = new FormData()): Promise<string> {
  try {
    await fn(fd)
    return '(aucune redirection)'
  } catch (e) {
    if (e instanceof Redirection) return e.cible
    throw e
  }
}

function formulaire(actuel?: string) {
  const fd = new FormData()
  fd.set('password', 'un-mot-de-passe-tres-long')
  fd.set('confirm', 'un-mot-de-passe-tres-long')
  if (actuel !== undefined) fd.set('current_password', actuel)
  return fd
}

beforeEach(() => {
  etat.session = ADMIN
  compare.mockReset()
  lire.mockReset()
  lire.mockResolvedValue({ hash: '$2a$ANCIEN', mustChangePassword: false, versionSessions: 0 })
  ecrire.mockReset()
  ecrire.mockResolvedValue(OK)
  revoquer.mockReset()
  revoquer.mockResolvedValue(OK)
  deconnexion.mockClear()
  compter.mockReset()
  compter.mockResolvedValue({ blocked: false, count: 1 })
  remettre.mockReset()
  vi.stubEnv('COOLIFY_RESOURCE_UUID', 'essai')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('changePassword : preuve du mot de passe actuel', () => {
  it('admin sans mot de passe actuel : refus, aucune écriture', async () => {
    expect(await cible(changePassword, formulaire())).toBe('/admin/securite?error=current')
    expect(ecrire).not.toHaveBeenCalled()
  })

  it('admin, mot de passe actuel faux : refus, aucune écriture', async () => {
    compare.mockResolvedValue(false as never)
    expect(await cible(changePassword, formulaire('faux'))).toBe('/admin/securite?error=current')
    expect(compare).toHaveBeenCalledWith('faux', '$2a$ANCIEN')
    expect(ecrire).not.toHaveBeenCalled()
  })

  it('admin, mot de passe actuel juste : écrit, puis renvoie l’auteur à la connexion', async () => {
    compare.mockResolvedValue(true as never)
    expect(await cible(changePassword, formulaire('juste'))).toBe('/admin/login?changed=1')
    expect(ecrire).toHaveBeenCalledWith({ hash: '$2a$NOUVEAU', mustChangePassword: false })
  })

  it('chaque preuve compte au limiteur de la connexion, remis à zéro par une preuve juste', async () => {
    compare.mockResolvedValue(true as never)
    await cible(changePassword, formulaire('juste'))
    const source = cleDeSource('203.0.113.7')
    expect(compter).toHaveBeenCalledWith(source)
    expect(remettre).toHaveBeenCalledWith(source)
  })

  it('limiteur atteint : refus avant toute comparaison, aucune écriture', async () => {
    compter.mockResolvedValue({ blocked: true, count: 3 })
    expect(await cible(changePassword, formulaire('juste'))).toBe('/admin/securite?error=limite')
    expect(compare).not.toHaveBeenCalled()
    expect(lire).not.toHaveBeenCalled()
    expect(ecrire).not.toHaveBeenCalled()
  })

  it('preuve fausse : le compteur n’est pas remis à zéro', async () => {
    compare.mockResolvedValue(false as never)
    await cible(changePassword, formulaire('faux'))
    expect(compter).toHaveBeenCalledTimes(1)
    expect(remettre).not.toHaveBeenCalled()
  })

  it('champ vide : refus sans compter un essai', async () => {
    expect(await cible(changePassword, formulaire(''))).toBe('/admin/securite?error=current')
    expect(compter).not.toHaveBeenCalled()
  })

  it('lecture du mot de passe actuel en échec : message d’enregistrement, aucune écriture', async () => {
    lire.mockRejectedValue(new Error('connexion perdue'))
    expect(await cible(changePassword, formulaire('juste'))).toBe('/admin/securite?error=save')
    expect(compare).not.toHaveBeenCalled()
    expect(ecrire).not.toHaveBeenCalled()
  })

  it('admin, aucune ligne en base : rien à comparer, refus', async () => {
    lire.mockResolvedValue(null)
    expect(await cible(changePassword, formulaire('quelconque'))).toBe('/admin/securite?error=current')
    expect(ecrire).not.toHaveBeenCalled()
  })

  it('opérateur : dispensé du mot de passe actuel, reste connecté', async () => {
    etat.session = OPERATEUR
    expect(await cible(changePassword, formulaire())).toBe('/admin/securite?success=1')
    expect(compare).not.toHaveBeenCalled()
    expect(compter).not.toHaveBeenCalled()
    expect(ecrire).toHaveBeenCalledWith({ hash: '$2a$NOUVEAU', mustChangePassword: false })
  })

  it('la longueur est contrôlée avant la comparaison', async () => {
    const fd = formulaire('juste')
    fd.set('password', 'court')
    fd.set('confirm', 'court')
    expect(await cible(changePassword, fd)).toBe('/admin/securite?error=length')
    expect(compare).not.toHaveBeenCalled()
  })

  it('écriture refusée : erreur affichée, l’auteur reste connecté', async () => {
    compare.mockResolvedValue(true as never)
    ecrire.mockResolvedValue({ success: false, error: 'refus' } as never)
    expect(await cible(changePassword, formulaire('juste'))).toBe('/admin/securite?error=save')
  })

  it('sans session : renvoi à la connexion, ni comparaison ni écriture', async () => {
    etat.session = null
    expect(await cible(changePassword, formulaire('juste'))).toBe('/admin/login')
    expect(compare).not.toHaveBeenCalled()
    expect(ecrire).not.toHaveBeenCalled()
  })
})

describe('deconnecterToutesLesSessions', () => {
  it('révoque puis déconnecte l’auteur', async () => {
    expect(await cible(deconnecterToutesLesSessions)).toBe('/admin/login?deconnectes=1')
    expect(revoquer).toHaveBeenCalledTimes(1)
    expect(deconnexion).toHaveBeenCalledWith({ redirectTo: '/admin/login?deconnectes=1' })
  })

  it('révocation en échec : erreur affichée, l’auteur reste connecté', async () => {
    revoquer.mockResolvedValue({ success: false, error: 'lecture' } as never)
    expect(await cible(deconnecterToutesLesSessions)).toBe('/admin/securite?error=revocation')
    expect(deconnexion).not.toHaveBeenCalled()
  })

  it('aucun mot de passe enregistré : message propre, réessayer n’y changerait rien', async () => {
    revoquer.mockResolvedValue({ success: false, error: 'Aucun mot de passe enregistré.', code: 'aucun-mot-de-passe' } as never)
    expect(await cible(deconnecterToutesLesSessions)).toBe('/admin/securite?error=revocation_vide')
    expect(deconnexion).not.toHaveBeenCalled()
  })

  it('sans session : renvoi à la connexion, aucune révocation', async () => {
    etat.session = null
    expect(await cible(deconnecterToutesLesSessions)).toBe('/admin/login')
    expect(revoquer).not.toHaveBeenCalled()
  })
})

describe('seDeconnecter', () => {
  it('ferme la session et renvoie à la connexion, sans rien révoquer', async () => {
    expect(await cible(seDeconnecter)).toBe('/admin/login')
    expect(deconnexion).toHaveBeenCalledWith({ redirectTo: '/admin/login' })
    expect(revoquer).not.toHaveBeenCalled()
  })
})
