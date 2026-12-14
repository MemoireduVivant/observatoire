// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-3-ouverture` (BAS-3) — **T6 / AC5 : les 2 Server Actions
 * de `/admin/securite` portent leur PROPRE garde.**
 *
 * ⛔ **Une Server Action est un POST vers l'URL de la PAGE** (en-tête `Next-Action`, avec un
 * identifiant stable dans le build) : la garde du **rendu** ne protège pas l'**appel**, et un
 * 403 borné à `/api/admin/*` ne la voit pas (D6). Jusqu'à BAS-3, ces deux actions reposaient
 * entièrement sur le `auth()` de leur page — ce qui suffisait tant que le middleware refusait
 * TOUTE requête anonyme sous `/admin`. BAS-3 retire ce refus pour les lectures.
 *
 * Ce que publierait un `saveSiteAccess` atteignable sans session : le formulaire qui **pose un
 * mot de passe sur le site public entier**. Un visiteur pourrait éteindre la vitrine pour tout
 * le monde. Et `changePassword` : le mot de passe administrateur de l'instance.
 *
 * ⚠️ **Ces gardes valent MÊME si le middleware fait son travail** — c'est un durcissement
 * autonome, et c'est tout l'intérêt : le test appelle l'action DIRECTEMENT, sans passer par le
 * rendu de la page ni par le middleware.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const etat = vi.hoisted(() => ({ session: null as unknown }))

vi.mock('@/auth', () => ({ auth: vi.fn(async () => etat.session) }))
vi.mock('@/lib/adminConfig', () => ({
  saveAdminSection: vi.fn(async () => ({ success: true, updated_at: new Date() })),
  getSiteAccessConfig: vi.fn(async () => ({ enabled: false, hash: 'hash-existant', version: 1 })),
  lireSiteAccessStocke: vi.fn(async () => ({ enabled: false, hash: 'hash-existant', version: 1 })),
  getAdminAuthUpdatedAt: vi.fn(async () => null),
  getAdminAuthHash: vi.fn(async () => ({ hash: '$2a$ANCIEN', mustChangePassword: false, versionSessions: 0 })),
  checkAndIncrementAttempt: vi.fn(async () => ({ blocked: false, count: 1 })),
  resetLoginAttempts: vi.fn(async () => undefined),
}))
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }))
// L'écriture de `admin_auth` lit la ligne sous verrou, dans une transaction : un client simulé.
vi.mock('@/lib/db', () => ({
  default: { connect: vi.fn(async () => ({ query: vi.fn(async () => ({ rows: [] })), release: vi.fn() })) },
}))

vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }))
vi.mock('@/lib/siteAccessEtat', () => ({ invalidateSiteAccessCache: vi.fn() }))
vi.mock('bcryptjs', () => ({
  default: { hash: vi.fn(async () => '$2a$NOUVEAU'), compare: vi.fn(async () => true) },
}))

class RedirectionSentinelle extends Error {
  constructor(public cible: string) { super(`REDIRECT:${cible}`) }
}
vi.mock('next/navigation', () => ({
  redirect: (cible: string) => { throw new RedirectionSentinelle(cible) },
}))

const { saveAdminSection, lireSiteAccessStocke } = await import('@/lib/adminConfig')
const { changePassword, saveSiteAccess } = await import('../actions')
const { invalidateSiteAccessCache } = await import('@/lib/siteAccessEtat')

const mockSave = vi.mocked(saveAdminSection)

/** Exécute l'action et rend la cible de redirection (les Server Actions redirigent toujours). */
async function cible(fn: (fd: FormData) => Promise<void>, fd: FormData): Promise<string> {
  try {
    await fn(fd)
    return '(aucune redirection)'
  } catch (e) {
    if (e instanceof RedirectionSentinelle) return e.cible
    throw e
  }
}

const fdMotDePasse = () => {
  const fd = new FormData()
  fd.set('current_password', 'le-mot-de-passe-actuel')
  fd.set('password', 'un-mot-de-passe-tres-long')
  fd.set('confirm', 'un-mot-de-passe-tres-long')
  return fd
}

const fdSiteAccess = () => {
  const fd = new FormData()
  fd.set('enabled', 'true')
  return fd
}

beforeEach(() => {
  etat.session = null
  mockSave.mockClear()
  delete process.env.SANDBOX_ADMIN_ENABLED
})

describe('BAS-3 / AC5 (négatif) — sans session, les 2 actions rendent la main SANS EFFET', () => {
  it.each([
    ['changePassword', () => cible(changePassword, fdMotDePasse())],
    ['saveSiteAccess', () => cible(saveSiteAccess, fdSiteAccess())],
  ])('%s ⇒ redirige vers /admin/login et n’écrit RIEN', async (_nom, appel) => {
    expect(await appel()).toBe('/admin/login')
    // L'assertion qui compte : aucune écriture. Un redirect posé APRÈS l'écriture serait un
    // refus de façade.
    expect(mockSave).not.toHaveBeenCalled()
  })

  it.each([
    ['changePassword', () => cible(changePassword, fdMotDePasse())],
    ['saveSiteAccess', () => cible(saveSiteAccess, fdSiteAccess())],
  ])('%s ⇒ MÊME comportement quand le bac à sable est allumé', async (_nom, appel) => {
    // ⛔ Le bac à sable n'ouvre JAMAIS ces actions (D10) : le prédicat qui les garde est la
    // session, point. Une session fabriquée en mode sandbox les ferait passer toutes les deux.
    process.env.SANDBOX_ADMIN_ENABLED = '1'
    expect(await appel()).toBe('/admin/login')
    expect(mockSave).not.toHaveBeenCalled()
  })
})

describe('BAS-3 / AC6 — avec une session, les 2 actions se comportent comme avant', () => {
  beforeEach(() => { etat.session = { user: { name: 'admin' } } })

  it('changePassword écrit `admin_auth` et confirme', async () => {
    // Contrôle positif : sans lui, les tests négatifs ci-dessus passeraient à vide sur une
    // action qui ne fait plus rien du tout.
    // L'écriture révoque les sessions admin : l'auteur est renvoyé à la connexion.
    expect(await cible(changePassword, fdMotDePasse())).toBe('/admin/login?changed=1')
    expect(mockSave).toHaveBeenCalledWith(
      'admin_auth',
      expect.objectContaining({ mustChangePassword: false, versionSessions: 1 }),
      expect.anything(),
    )
  })

  it('saveSiteAccess écrit `site_access` ; une activation le dit, pour le message sur les caches', async () => {
    expect(await cible(saveSiteAccess, fdSiteAccess())).toBe('/admin/securite?success=site_activee')
    expect(mockSave).toHaveBeenCalledWith('site_access', expect.objectContaining({ enabled: true }))
  })

  it('saveSiteAccess : l’état écrit devient le dernier état connu de la barrière', async () => {
    const invalider = vi.mocked(invalidateSiteAccessCache)
    invalider.mockClear()
    await cible(saveSiteAccess, fdSiteAccess())
    expect(invalider).toHaveBeenLastCalledWith({ kind: 'activee', version: expect.any(Number) })
    const [{ version }] = invalider.mock.calls.at(-1) as [{ version: number }]
    expect(mockSave).toHaveBeenLastCalledWith('site_access', expect.objectContaining({ enabled: true, version }))
    await cible(saveSiteAccess, new FormData())
    expect(invalider).toHaveBeenLastCalledWith({ kind: 'desactivee' })
  })

  it('saveSiteAccess sur une barrière déjà activée, ou qu’on éteint : confirmation simple', async () => {
    vi.mocked(lireSiteAccessStocke).mockResolvedValueOnce({ enabled: true, hash: 'hash-existant', version: 1 })
    expect(await cible(saveSiteAccess, fdSiteAccess())).toBe('/admin/securite?success=site')
    expect(await cible(saveSiteAccess, new FormData())).toBe('/admin/securite?success=site')
  })

  it('saveSiteAccess : état stocké illisible, rien n’est écrit', async () => {
    // Écrire sur un état non lu repartirait de la version 0 : des cookies révoqués redeviendraient
    // valides, et un changement de mot de passe ne fermerait plus les accès en cours.
    for (const fd of [fdSiteAccess(), new FormData()]) {
      vi.mocked(lireSiteAccessStocke).mockResolvedValueOnce(null)
      fd.set('site_password', 'un-nouveau-mot-de-passe')
      expect(await cible(saveSiteAccess, fd)).toBe('/admin/securite?error=site_save')
    }
    expect(mockSave).not.toHaveBeenCalled()
  })

  it('saveSiteAccess : un nouveau mot de passe part de la version lue, jamais de zéro', async () => {
    vi.mocked(lireSiteAccessStocke).mockResolvedValueOnce({ enabled: true, hash: 'hash-existant', version: 5 })
    const fd = fdSiteAccess()
    fd.set('site_password', 'un-nouveau-mot-de-passe')
    await cible(saveSiteAccess, fd)
    expect(mockSave).toHaveBeenCalledWith('site_access', expect.objectContaining({ version: 6 }))
  })

  it('les validations d’avant sont intactes (mot de passe trop court)', async () => {
    const fd = new FormData()
    fd.set('password', 'court')
    fd.set('confirm', 'court')
    expect(await cible(changePassword, fd)).toBe('/admin/securite?error=length')
    expect(mockSave).not.toHaveBeenCalled()
  })
})
