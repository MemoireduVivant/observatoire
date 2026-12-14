// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { sessionAdmin } from '@/lib/sessionAdmin'
import { getAdminConfigCached, getAdminAuthHash } from '@/lib/adminConfig'
import { doitChangerMotDePasse } from '@/lib/rotationMotDePasseAdmin'
import { AdminSidebar } from '@/components/admin/AdminSidebar'
import { OperatorBanner } from '@/components/admin/OperatorBanner'
import { SandboxBanner } from '@/components/admin/SandboxBanner'
import { SandboxChargeProvider } from '@/components/admin/SandboxChargeProvider'
import { AdminDraftProvider } from '@/components/admin/AdminDraftProvider'
// Story 28-4.5 (AC7) — rendue aux CINQ portes de ce layout, pas au seul retour final.
// ⚠️ La porte qu'un téléphone franchit VRAIMENT est `/admin/login`, servie par un retour nu :
// une note posée en bas ne serait jamais vue par la personne à qui elle s'adresse (F4).
import { NoteOrdinateur } from '@/components/admin/NoteOrdinateur'
import { estSandboxAnonyme } from '@/lib/sandboxAdminGuards'
import { verdictAcces } from '@/lib/siteAccess'
import { getAppMode } from '@/lib/appMode'
// Story backlog-admin-22 (AC6) : le SEUL importeur du wrapper serveur (garde `buildInfoCablage.test.ts`).
import { getVersionLogiciel } from '@/lib/buildInfo'
import { cheminDePage, hrefDepuisChemin, SEPARATEUR_CHEMIN } from '@/components/admin/adminNav'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import type { Metadata } from 'next'

/**
 * Story backlog-admin-14a (AC2) — le titre du document porte le chemin de la page dans le menu
 * (« Territoires › Graphiques · Administration »), le même que son fil d'Ariane : deux pages
 * s'appellent « Graphiques », et deux onglets du navigateur doivent pouvoir se distinguer.
 *
 * Lu sur `x-pathname` (posé par le middleware sur chaque requête, navigation douce comprise) et
 * résolu par le registre, jamais par une table de titres recopiée. Hors registre (connexion,
 * changement de mot de passe), aucune surcharge : le titre du site reste.
 */
export async function generateMetadata(): Promise<Metadata> {
  const pathname = (await headers()).get('x-pathname')
  const href = hrefDepuisChemin(pathname)
  const chemin = href ? cheminDePage(href) : null
  return chemin ? { title: `${chemin.join(SEPARATEUR_CHEMIN)} · Administration` } : {}
}

/**
 * Story backlog-admin-08 (AC6) — portée des encres : `.text-gradient` y lit `--color-accent-ink` et
 * `--color-primary-ink` (règle `.admin-encres`, `globals.css`) au lieu des couleurs brutes du
 * tenant. Elle enveloppe CHAQUE retour de ce layout : le menu est hors de `<main>`, et `/admin/login`
 * et `/admin/change-password` sont servis nus. `display: contents` : aucune boîte, aucun effet de
 * mise en page ; les variables CSS, elles, s'héritent quand même.
 */
function EncresAdmin({ children }: { children: React.ReactNode }) {
  return <div className="admin-encres contents">{children}</div>
}

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const session = await sessionAdmin()

  // Story BAS-3 (D3, AC12) — le visiteur du bac à sable : PAS de session ET flag posé. Les
  // deux conditions, jamais le flag seul : sur l'instance de démonstration, l'exploitant
  // connecté garde exactement l'interface qu'il a toujours eue (AC6).
  const sandbox = estSandboxAnonyme(session)

  // Pas de session (et pas de bac à sable) : le middleware a déjà redirigé les routes
  // protégées. Ici on est sur une page publique (login, change-password) → pas de sidebar.
  //
  // ⛔ Story BAS-3 (G7, AC1) — SANS la condition `!sandbox`, le bac à sable serait un écran
  // UNIQUE SANS ISSUE : `AdminSidebar` porte les 12 liens de navigation, et rien d'autre ne
  // permet d'atteindre les neuf autres écrans qu'on vient d'ouvrir.
  if (!session && !sandbox) {
    return <EncresAdmin><NoteOrdinateur />{children}</EncresAdmin>
  }

  const headersList = await headers()
  const pathname = headersList.get('x-pathname') ?? ''
  const onLoginPage = pathname.startsWith('/admin/login')
  if (onLoginPage) {
    return <EncresAdmin><NoteOrdinateur />{children}</EncresAdmin>
  }

  const isOperator = session?.user?.isOperator === true
  const onChangePage = pathname.startsWith('/admin/change-password')

  // Story BAS-3 — les deux pages PUBLIQUES restent nues en bac à sable. Afficher au visiteur
  // anonyme le formulaire de rotation du mot de passe admin, encadré d'une sidebar de
  // back-office, serait au mieux incompréhensible (l'action, elle, porte sa propre garde).
  if (sandbox && onChangePage) {
    return <EncresAdmin><NoteOrdinateur />{children}</EncresAdmin>
  }

  // Story backlog-revue-demo (AC4, constat B5-C-06) : le RootLayout exempte `/admin` de la
  // barrière parce que NextAuth le garde. Le bac à sable lève cette garde pour un anonyme : il
  // reçoit donc ici le verdict du reste du site, le formulaire d'accès. La connexion
  // (`/admin/login`, plus haut) reste ouverte à l'exploitant.
  if (sandbox) {
    const verdict = await verdictAcces({ classe: 'gated', surface: 'page', entetes: headersList })
    // preview-lien-exempt: même renvoi que le RootLayout, retour par `sanitizeFrom` (anti open-redirect).
    if (verdict.kind === 'refuse') redirect(`/acces?from=${encodeURIComponent(pathname || '/admin')}`)
  }

  // Source de vérité = DB (immunise contre les ancien JWT survivants quand
  // Netlify perd le Set-Cookie sur NEXT_REDIRECT en NextAuth v5 beta).
  // Les opérateurs MDV ne sont pas soumis à la rotation admin.
  //
  // ⛔ Story BAS-3 (G8, D11, AC1) — le bac à sable SAUTE cette gate, et ce n'est pas un
  // raccourci : `mustChange` vaut `stored === null || stored.mustChangePassword === true`, et
  // `stored === null` est l'état d'une base où la clé `admin_auth` n'a JAMAIS été écrite,
  // c'est-à-dire l'instance de démonstration au premier déploiement. Sans ce saut, les dix
  // écrans ouverts redirigeraient tous vers `/admin/change-password`. La rotation ne concerne
  // que le TITULAIRE du mot de passe : un visiteur anonyme n'a rien à faire tourner.
  if (!sandbox && !isOperator) {
    const stored = await getAdminAuthHash()
    const mustChange = doitChangerMotDePasse(stored)
    if (mustChange) {
      if (!onChangePage) {
        redirect('/admin/change-password')
      }
      // Sur change-password en état "à rotater" → pas de sidebar
      return <EncresAdmin><NoteOrdinateur />{children}</EncresAdmin>
    }
    // Admin déjà finalisé qui revient sur change-password → renvoyer au dashboard
    if (onChangePage) {
      redirect('/admin')
    }
  }

  const adminConfig = await getAdminConfigCached() // preview-cablage-exempt: l'ecran admin lit la config REELLE de la base, jamais un preview (BAS-0, decision 5)
  // Story backlog-admin-14a (AC3) — le menu suit le mode RÉEL : le groupe d'un monde non publié
  // disparaît. `getAppMode()` lit `APP_MODE` en premier, puis la base (cache 30 s, invalidé à
  // l'écriture de `app_mode`) ; il ne lit jamais le preview (BAS-0, décision 5).
  const appMode = await getAppMode()
  // Story backlog-admin-22 (D6, D7, D8, AC8) : même ligne pour l'admin tenant et l'Opérateur MDV.
  // ⛔ En bac à sable anonyme, elle n'est PAS calculée : absente du HTML et de la charge RSC, pas
  // seulement masquée. L'hôte de la chaîne copiée est celui de la requête, jamais
  // `NEXT_PUBLIC_BASE_URL` (qui peut manquer, ou désigner le produit et non l'instance).
  const version = sandbox ? null : getVersionLogiciel(headersList.get('host'))

  return (
    <EncresAdmin>
    {/* ⛔ Story backlog-admin-10 (AC5, AC7) : les brouillons vivent dans le LAYOUT, au-dessus du
        menu et des pages, pour la raison qui y a mis l'accumulateur (BAS-4, D3) : un état de page
        ne survit pas à coup sûr à une navigation `?monde=`, le layout ne se remonte jamais. Le menu
        est DEDANS : ses liens portent la garde de sortie. */}
    <AdminDraftProvider>
      {/* Story backlog-admin-25 : `h-screen`, pas `min-h-screen`. Avec `min-h-screen`, la colonne
          `overflow-y-auto` grandissait avec son contenu et ne défilait jamais (la fenêtre défilait),
          mais restait le conteneur de défilement des éléments `sticky` : ils se calaient sur une
          boîte immobile (aperçu de la page Couleurs). La colonne défile désormais pour de bon ; le
          menu reste en place et a son propre défilement. */}
      <div className="flex h-screen">
        <AdminSidebar
          logoData={adminConfig.logo.data}
          logoAlt={adminConfig.logo.alt}
          siteTitle={adminConfig.seo.title}
          isOperator={isOperator}
          sandbox={sandbox}
          appMode={appMode}
          version={version}
        />
        <div className="flex-1 flex flex-col overflow-y-auto">
          {/* Story 28-4.5 (AC7) — AU-DESSUS des deux bandeaux : elle annonce une limite d'usage,
              la lire après un bandeau d'opérateur ou de bac à sable en ferait une note de bas
              de page. C'est la cinquième et dernière porte. */}
          <NoteOrdinateur />
          {isOperator && <OperatorBanner />}
          {/* Story BAS-3 (D9, AC12) — même place, même motif qu'`OperatorBanner`. Les deux
              conditions sont mutuellement exclusives par construction (`isOperator` exige une
              session, `sandbox` exige son absence) : il n'y a jamais deux bandeaux. */}
          {/* ⛔ Story BAS-4 (D3, AC2) — l'accumulateur enveloppe le bandeau ET les `children`, et
              il vit dans le LAYOUT : les 10 écrans ouverts sont atteints par navigation DOUCE
              (`AdminSidebar`), donc un état de page ne survivrait pas au changement d'écran et le
              visiteur repartirait avec un lien ne portant que son dernier réglage.
              ⚠️ Monté INCONDITIONNELLEMENT, et c'est plus sûr qu'une branche de plus : sur une
              instance normale l'écriture réussit, le refus 403 n'a jamais lieu, et l'accumulateur
              reste vide par construction (AC11). */}
          <SandboxChargeProvider sandbox={sandbox}>
            {sandbox && <SandboxBanner />}
            <main className="flex-1 p-6 admin-content">
              {children}
            </main>
          </SandboxChargeProvider>
        </div>
      </div>
    </AdminDraftProvider>
    </EncresAdmin>
  )
}
