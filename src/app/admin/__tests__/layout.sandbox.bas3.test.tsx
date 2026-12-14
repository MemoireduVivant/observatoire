// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-3-ouverture` (BAS-3) — **T4 : la porte n°2 vue du RENDU.**
 *
 * Deux pièges vivent dans le même fichier (`src/app/admin/layout.tsx`), et aucun des deux ne
 * fait de bruit :
 *
 *  - **G7** — sans session, le layout retourne `<>{children}</>` : **pas de sidebar**, donc
 *    pas de navigation. Le bac à sable serait un écran unique sans issue, et le prospect
 *    n'aurait aucun moyen d'atteindre les neuf autres écrans qu'on vient d'ouvrir.
 *  - **G8** — la gate `mustChangePassword` lit la base : sur une instance où `admin_auth`
 *    vaut `null` (l'état d'un déploiement frais), `mustChange` est **vrai** et TOUT `/admin/*`
 *    redirige vers `/admin/change-password`. Ce n'est pas un cas d'école, c'est l'état par
 *    défaut.
 *
 * ⚠️ La gate de rotation ne concerne que le TITULAIRE du mot de passe : un visiteur anonyme
 * n'a rien à faire tourner.
 */
import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'

const etat = vi.hoisted(() => ({
  session: null as unknown,
  authHash: null as { hash: string; mustChangePassword: boolean } | null,
  pathname: '/admin/identite',
  appMode: 'dual' as 'dual' | 'territoire' | 'espece',
  barriere: { kind: 'desactivee' } as { kind: string; version?: number },
}))

vi.mock('@/auth', () => ({ auth: vi.fn(async () => etat.session) }))
// La barrière `site_access`, que le layout applique à l'anonyme du bac à sable (story
// backlog-revue-demo, AC4) : état piloté par le test, aucune base.
vi.mock('@/lib/siteAccessEtat', () => ({ lireEtatSiteAccess: vi.fn(async () => etat.barriere) }))
vi.mock('@/lib/adminConfig', () => ({
  getAdminConfigCached: vi.fn(async () => ({
    logo: { data: '', alt: '' },
    seo: { title: 'Observatoire' },
  })),
  getAdminAuthHash: vi.fn(async () => etat.authHash),
}))
// Story backlog-admin-14a (AC3) : le layout lit le mode RÉEL pour le menu.
vi.mock('@/lib/appMode', () => ({ getAppMode: vi.fn(async () => etat.appMode) }))
vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers({ 'x-pathname': etat.pathname, host: 'obs.example.org' })),
}))
// Story backlog-admin-22 (AC8) : la version est lue par le wrapper serveur, mocké ici pour que
// le test ne dépende ni du disque ni d'un build.
const VERSION_TEST = {
  libelle: 'Version a1b2c3d · 2 oct. 2026',
  titre: 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678',
  aCopier: 'a1b2c3d (a1b2c3d4e5f60718293a4b5c6d7e8f9012345678) · 2026-10-02 · obs.example.org',
}
const getVersionLogiciel = vi.hoisted(() => vi.fn((_hote: string | null) => null as unknown))
vi.mock('@/lib/buildInfo', () => ({ getVersionLogiciel }))

class RedirectionSentinelle extends Error {
  constructor(public cible: string) {
    super(`REDIRECT:${cible}`)
  }
}
vi.mock('next/navigation', () => ({
  redirect: (cible: string) => { throw new RedirectionSentinelle(cible) },
  usePathname: () => etat.pathname,
  // Story backlog-admin-10 : le layout monte `AdminDraftProvider`, dont la confirmation de sortie
  // navigue par le routeur.
  useRouter: () => ({ push: vi.fn() }),
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

const AdminLayout = (await import('../layout')).default
const { generateMetadata } = await import('../layout')
const { NAV_ITEMS } = await import('@/components/admin/adminNav')
const { CHEMINS_ADMIN_FERMES_EN_SANDBOX } = await import('@/lib/sandboxAdmin')
const { render, screen } = await import('@testing-library/react')
const { MESSAGE_REFUS_SANDBOX } = await import('@/lib/sandboxAdmin')

/** Rend le layout et renvoie l'arbre. */
async function rendu(): Promise<React.ReactElement> {
  return (await AdminLayout({ children: <p>contenu</p> })) as React.ReactElement
}

const BANDEAU =
  'Bac à sable : vous manipulez le véritable back-office. Rien n’est enregistré, votre configuration ne vit que dans l’adresse de cette page.'

beforeEach(() => {
  getVersionLogiciel.mockReset()
  getVersionLogiciel.mockImplementation(() => VERSION_TEST)
  etat.session = null
  etat.authHash = null // ⚠️ l'état d'une instance fraîchement déployée (G8)
  etat.pathname = '/admin/identite'
  etat.barriere = { kind: 'desactivee' }
  delete process.env.SANDBOX_ADMIN_ENABLED
})

// ─── AC9 : sans le flag, le layout est celui d’aujourd’hui ───────────────────

describe('BAS-3 / AC9 — sans le flag, un anonyme n’obtient AUCUNE interface', () => {
  it('pas de sidebar, pas de bandeau (le middleware a déjà redirigé)', async () => {
    const { container } = render(await rendu())
    expect(container.querySelector('aside')).toBeNull()
    expect(screen.queryByText(BANDEAU)).toBeNull()
  })
})

// ─── AC1 + AC12 : la sidebar et le bandeau ───────────────────────────────────

describe('BAS-3 / AC1 — en bac à sable anonyme, le layout rend une VRAIE interface', () => {
  beforeEach(() => { process.env.SANDBOX_ADMIN_ENABLED = '1' })

  it('⛔ la sidebar est rendue : sans elle, le bac à sable est un écran sans issue (G7)', async () => {
    const { container } = render(await rendu())
    expect(container.querySelector('aside')).not.toBeNull()
  })

  it('⛔ AUCUNE redirection vers `/admin/change-password`, même sans `admin_auth` (G8)', async () => {
    // `stored === null` est l'état d'une base où la clé n'a jamais été écrite — c'est-à-dire
    // l'instance de démonstration au premier déploiement. Sans ce saut, TOUS les écrans
    // ouverts redirigent vers un formulaire de rotation de mot de passe.
    await expect(rendu()).resolves.toBeTruthy()
  })

  it('le visiteur n’est JAMAIS opérateur (aucune entrée `Reset mdp client`)', async () => {
    render(await rendu())
    expect(screen.queryByText('Reset mdp client')).toBeNull()
    expect(screen.queryByText(/Mode opérateur/)).toBeNull()
  })
})

describe('BAS-3 / AC12 — le bandeau d’aveu', () => {
  it('est rendu en bac à sable anonyme, avec le texte VERBATIM de D9', async () => {
    process.env.SANDBOX_ADMIN_ENABLED = '1'
    render(await rendu())
    expect(screen.getByText(BANDEAU)).toBeTruthy()
  })

  it('⛔ n’est JAMAIS rendu pour une session authentifiée (AC6)', async () => {
    process.env.SANDBOX_ADMIN_ENABLED = '1'
    etat.session = { user: { name: 'admin' } }
    etat.authHash = { hash: 'x', mustChangePassword: false }
    render(await rendu())
    expect(screen.queryByText(BANDEAU)).toBeNull()
  })

  it('⛔ n’est JAMAIS rendu sans le flag', async () => {
    etat.session = { user: { name: 'admin' } }
    etat.authHash = { hash: 'x', mustChangePassword: false }
    render(await rendu())
    expect(screen.queryByText(BANDEAU)).toBeNull()
  })

  it('le message de refus d’écriture ne PROMET rien de chiffré ni d’exhaustif (D4)', () => {
    // ⛔ « tous les réglages », « démonstration complète », « les 32 paramètres », « lien
    // permanent » : toute promesse chiffrée ou exhaustive devient fausse à la clé suivante.
    for (const interdit of [/tous les réglages/i, /complèt/i, /\d+ paramètres/i, /permanent/i]) {
      expect(MESSAGE_REFUS_SANDBOX).not.toMatch(interdit)
      expect(BANDEAU).not.toMatch(interdit)
    }
  })
})

// ─── AC18 : les 2 entrées de navigation masquées ─────────────────────────────

describe('BAS-3 / AC18 — la sidebar masque les 2 entrées qui mènent à un écran fermé', () => {
  beforeEach(() => { process.env.SANDBOX_ADMIN_ENABLED = '1' })

  it('ni « Fréquentation » ni « Sécurité » en bac à sable anonyme', async () => {
    // Un lien visible vers un écran qui redirige vers un formulaire de mot de passe est le
    // seul faux pas capable de casser la démonstration alors que tout le reste fonctionne.
    render(await rendu())
    expect(screen.queryByText('Fréquentation')).toBeNull()
    expect(screen.queryByText('Sécurité')).toBeNull()
  })

  // ⚠️ Les comptes sont DÉRIVÉS du registre (story backlog-admin-14a, test 2) : une liste recopiée
  // ici divergerait au premier écran ajouté, en silence.
  const ouverts = () => NAV_ITEMS.filter((e) => !(CHEMINS_ADMIN_FERMES_EN_SANDBOX as readonly string[]).includes(e.href))

  it('les écrans ouverts, eux, sont TOUS liés (contrôle positif)', async () => {
    // Sans ce contrôle, une sidebar cassée rendrait le test précédent vert à vide.
    const { container } = render(await rendu())
    expect(ouverts().length).toBeGreaterThanOrEqual(15)
    for (const { href } of ouverts()) {
      expect(container.querySelector(`nav a[href="${href}"]`), `entrée manquante : ${href}`).not.toBeNull()
    }
  })

  it('⛔ l’exploitant CONNECTÉ garde toutes ses entrées, flag posé ou non (AC6)', async () => {
    etat.session = { user: { name: 'admin' } }
    etat.authHash = { hash: 'x', mustChangePassword: false }
    const { container } = render(await rendu())
    expect(container.querySelectorAll('nav a')).toHaveLength(NAV_ITEMS.length)
    expect(screen.getByText('Fréquentation')).toBeTruthy()
    expect(screen.getAllByText('Sécurité').length).toBeGreaterThan(0)
  })
})

// ─── Les 2 pages publiques restent sans interface ────────────────────────────

describe('BAS-3 — `/admin/login` et `/admin/change-password` restent nues en bac à sable', () => {
  beforeEach(() => { process.env.SANDBOX_ADMIN_ENABLED = '1' })

  it.each(['/admin/login', '/admin/change-password'])('%s ⇒ ni sidebar ni bandeau', async (p) => {
    // Afficher au visiteur anonyme le formulaire de rotation du mot de passe admin, encadré
    // d'une sidebar de back-office, serait au mieux incompréhensible. Ces deux pages restent
    // ce qu'elles sont : des pages publiques, nues.
    etat.pathname = p
    const { container } = render(await rendu())
    expect(container.querySelector('aside')).toBeNull()
    expect(screen.queryByText(BANDEAU)).toBeNull()
  })
})

describe('backlog-revue-demo / AC4 — barrière active, l’anonyme du bac à sable reçoit le verdict du site', () => {
  beforeEach(() => {
    process.env.SANDBOX_ADMIN_ENABLED = '1'
    etat.barriere = { kind: 'activee', version: 1 }
  })

  it('sans cookie d’accès : renvoyé vers le formulaire d’accès, chemin conservé', async () => {
    await expect(rendu()).rejects.toMatchObject({ cible: '/acces?from=%2Fadmin%2Fidentite' })
  })

  it('la connexion reste ouverte à l’exploitant', async () => {
    etat.pathname = '/admin/login'
    const { container } = render(await rendu())
    expect(container.querySelector('aside')).toBeNull()
  })

  it('une session admin ne passe pas par la barrière (statu quo)', async () => {
    etat.session = { user: { name: 'admin' }, expires: '2099-01-01T00:00:00.000Z' }
    etat.authHash = { hash: 'x', mustChangePassword: false }
    const { container } = render(await rendu())
    expect(container.querySelector('aside')).not.toBeNull()
  })
})

// ─── Story backlog-admin-14a — le menu suit le mode RÉEL, le titre porte le chemin ─────────

describe('backlog-admin-14a — layout : mode d’application et titre du document', () => {
  beforeEach(() => {
    etat.session = { user: { name: 'admin' } }
    etat.authHash = { hash: 'x', mustChangePassword: false }
    etat.appMode = 'dual'
    delete process.env.SANDBOX_ADMIN_ENABLED
  })

  it('AC3 — mode `territoire` : le groupe Espèces n’est pas rendu', async () => {
    etat.appMode = 'territoire'
    const { container } = render(await rendu())
    expect(container.querySelector('nav a[href^="/admin/especes"]')).toBeNull()
    expect(container.querySelector('nav a[href="/admin/territoires/graphiques"]')).not.toBeNull()
  })

  it('AC-BAS-6 — en bac à sable aussi, le menu suit le mode RÉEL (jamais le preview)', async () => {
    etat.session = null
    process.env.SANDBOX_ADMIN_ENABLED = '1'
    etat.appMode = 'dual'
    const { container } = render(await rendu())
    expect(container.querySelector('nav a[href="/admin/especes"]')).not.toBeNull()
  })

  it.each([
    ['/admin/territoires/graphiques/', 'Territoires › Graphiques · Administration'],
    ['/admin/especes/graphiques', 'Espèces › Graphiques · Administration'],
    ['/admin/', 'Accueil · Administration'],
    ['/admin/securite', 'Sécurité · Administration'],
  ])('AC2 — %s ⇒ <title> « %s »', async (chemin, titre) => {
    etat.pathname = chemin
    expect(await generateMetadata()).toEqual({ title: titre })
  })

  it('AC2 — hors registre (connexion) : aucune surcharge, le titre du site reste', async () => {
    etat.pathname = '/admin/login'
    expect(await generateMetadata()).toEqual({})
  })
})

// ─── Story backlog-admin-22 : la version du logiciel selon le rôle (AC8, D6, D7) ────────────

describe('backlog-admin-22 / AC8 : la ligne de version selon le rôle', () => {
  const ADMIN = { hash: 'x', mustChangePassword: false }
  /** Les props passées à `AdminSidebar`, lues dans l'arbre rendu par le layout. */
  function propsMenu(arbre: React.ReactElement): Record<string, unknown> {
    let trouve: Record<string, unknown> | null = null
    const parcourir = (n: unknown): void => {
      if (trouve || !n || typeof n !== 'object') return
      if (Array.isArray(n)) { n.forEach(parcourir); return }
      const el = n as React.ReactElement<Record<string, unknown>>
      if ((el.type as { name?: string })?.name === 'AdminSidebar') { trouve = el.props; return }
      parcourir(el.props?.children)
    }
    parcourir(arbre)
    if (!trouve) throw new Error('AdminSidebar absent de l’arbre')
    return trouve
  }

  it('admin tenant : la ligne est rendue, l’hôte vient de l’en-tête `host`', async () => {
    etat.session = { user: { name: 'admin' } }
    etat.authHash = ADMIN
    render(await rendu())
    expect(getVersionLogiciel).toHaveBeenCalledWith('obs.example.org')
    expect(screen.getByRole('button', { name: /^Copier la version du logiciel/ })).toHaveTextContent(VERSION_TEST.libelle)
  })

  it('Opérateur MDV : la MÊME ligne (D6)', async () => {
    etat.session = { user: { name: 'op', isOperator: true } }
    const arbre = await rendu()
    expect(propsMenu(arbre).version).toEqual(VERSION_TEST)
  })

  it('⛔ bac à sable anonyme : la version n’est ni calculée ni passée (D7)', async () => {
    process.env.SANDBOX_ADMIN_ENABLED = '1'
    const arbre = await rendu()
    expect(getVersionLogiciel).not.toHaveBeenCalled()
    expect(propsMenu(arbre).version ?? null).toBeNull()
    const { container } = render(arbre)
    expect(container.textContent).not.toContain('a1b2c3d')
    expect(screen.queryByRole('button', { name: /version/i })).toBeNull()
  })

  it('l’exploitant CONNECTÉ sur l’instance de bac à sable voit la ligne', async () => {
    process.env.SANDBOX_ADMIN_ENABLED = '1'
    etat.session = { user: { name: 'admin' } }
    etat.authHash = ADMIN
    render(await rendu())
    expect(screen.getByRole('button', { name: /^Copier la version du logiciel/ })).toBeTruthy()
  })

  it('rien de résoluble : aucune ligne', async () => {
    etat.session = { user: { name: 'admin' } }
    etat.authHash = ADMIN
    getVersionLogiciel.mockImplementation(() => null)
    render(await rendu())
    expect(screen.queryByRole('button', { name: /version/i })).toBeNull()
  })
})
