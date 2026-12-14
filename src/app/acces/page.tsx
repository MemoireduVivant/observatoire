// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import bcrypt from 'bcryptjs'
import { Lock } from 'lucide-react'
import { checkAndIncrementAccesAttempt, getSiteAccessConfig, resetAccesAttempts } from '@/lib/adminConfig'
import { adresseSource, cleDeSource } from '@/lib/adresseSource'
// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : MÊME verdict que le
// RootLayout, sur le même état. Les deux ne peuvent donc pas se contredire, et `/acces` ne peut
// pas renvoyer vers une page qui la renverrait ici (pas de boucle par construction).
import { invalidateSiteAccessCache, lireEtatSiteAccess } from '@/lib/siteAccessEtat'
import { contexteBarriere, verdictAcces } from '@/lib/siteAccess'
import { SITE_ACCESS_COOKIE, SITE_ACCESS_COOKIE_DUREE_S, signerCookieAcces } from '@/lib/siteAccessCore'
// Story BAS-1 (AC2) — porte UNIQUE, pour le SEUL `config.seo.title` lu plus bas.
// ⚠️ La gate elle-même ne passe PAS par ici : elle lit `getSiteAccessConfig()` (import
// ci-dessus), et `site_access` est de toute façon retirée à l'aiguillage par
// `CLES_JAMAIS_PREVISUALISABLES`. Double filet : un lien preview ne peut ni éteindre
// cette gate, ni la contourner.
import { getAdminConfigForRequest } from '@/lib/adminConfigEffective'
import { sanitizeFrom } from '@/lib/sanitizeFrom'
// Story 28-4.5 (AC2) — le vocabulaire des cibles tactiles, nommé UNE FOIS par 28-1.6.
// ⛔ Jamais recopié en littéral `min-h-[44px]` : ce serait un second vocabulaire.
import { CIBLE_TACTILE_ISOLEE } from '@/lib/responsive/touchTargets'

export default async function AccesPage(props: {
  searchParams: Promise<{ from?: string; error?: string }>
}) {
  const searchParams = await props.searchParams
  const from = searchParams?.from ?? '/'
  const error = searchParams?.error

  // Barrière désactivée, ou visiteur déjà autorisé (cookie valide ou badge) → rediriger.
  const verdict = await verdictAcces({ classe: 'gated', surface: 'page', entetes: await headers() })
  if (verdict.kind === 'autorise') {
    // preview-lien-exempt: gate `site_access`, HORS PÉRIMÈTRE ASSUMÉ (BAS-1bis, D9) — `sanitizeFrom` n’accepte qu’un chemin nu, et élargir un anti open-redirect pour un confort de navigation est un chantier de sécurité, pas une story de liens.
    redirect(sanitizeFrom(from))
  }

  const config = await getAdminConfigForRequest()
  const siteName = config.seo.title || 'Observatoire'

  async function submitPassword(formData: FormData) {
    'use server'
    const input = formData.get('password') as string
    if (!input) {
      // preview-lien-exempt: gate `site_access`, HORS PÉRIMÈTRE ASSUMÉ (BAS-1bis, D9) — `sanitizeFrom` n’accepte qu’un chemin nu, et élargir un anti open-redirect pour un confort de navigation est un chantier de sécurité, pas une story de liens.
      redirect(`/acces?from=${encodeURIComponent(sanitizeFrom(from))}&error=wrong`)
    }

    const sa = await getSiteAccessConfig()
    if (!sa.enabled || !sa.hash) {
      // preview-lien-exempt: gate `site_access`, HORS PÉRIMÈTRE ASSUMÉ (BAS-1bis, D9) — `sanitizeFrom` n’accepte qu’un chemin nu, et élargir un anti open-redirect pour un confort de navigation est un chantier de sécurité, pas une story de liens.
      redirect(sanitizeFrom(from))
    }

    // Borne d'essais par source, avant toute comparaison : une source au-delà de sa borne ne coûte
    // plus un calcul de haché. Source inconnue : pas de borne, sa clé serait partagée par tous.
    const headersList = await headers()
    const adresse = adresseSource(headersList)
    const source = adresse ? cleDeSource(adresse) : null
    if (source && (await checkAndIncrementAccesAttempt(source)).blocked) {
      // preview-lien-exempt: barrière d'accès, `sanitizeFrom` n'accepte qu'un chemin nu et le renvoi ne porte aucun aperçu.
      redirect(`/acces?from=${encodeURIComponent(sanitizeFrom(from))}&error=limite`)
    }

    const ok = await bcrypt.compare(input, sa.hash)
    if (!ok) {
      // preview-lien-exempt: gate `site_access`, HORS PÉRIMÈTRE ASSUMÉ (BAS-1bis, D9) — `sanitizeFrom` n’accepte qu’un chemin nu, et élargir un anti open-redirect pour un confort de navigation est un chantier de sécurité, pas une story de liens.
      redirect(`/acces?from=${encodeURIComponent(sanitizeFrom(from))}&error=wrong`)
    }

    if (source) await resetAccesAttempts(source)

    // D9 : `Secure` toujours en production ; en développement seulement derrière https (Safari
    // refuse un cookie `Secure` sur http://localhost).
    const secure =
      process.env.NODE_ENV === 'production' || (headersList.get('x-forwarded-proto') || 'http') === 'https'

    // Sans AUTH_SECRET, aucun cookie ne serait jamais reconnu : on ne pose rien plutôt qu'un
    // cookie signé par un secret de repli connu de tous.
    const ctx = contexteBarriere()
    if (!ctx.secret) {
      console.error('[site_access] AUTH_SECRET absent : aucun cookie d’accès ne peut être signé')
      // preview-lien-exempt: gate `site_access`, HORS PÉRIMÈTRE ASSUMÉ (BAS-1bis, D9) — `sanitizeFrom` n’accepte qu’un chemin nu, et élargir un anti open-redirect pour un confort de navigation est un chantier de sécurité, pas une story de liens.
      redirect(`/acces?from=${encodeURIComponent(sanitizeFrom(from))}&error=wrong`)
    }

    // La version signée est la version FRAÎCHE (celle du hash qui vient d'être vérifié). Si l'état
    // en cache de ce processus est en retard (mot de passe changé depuis un autre conteneur), on
    // l'invalide : sinon le cookie neuf serait lu « ancienne version » jusqu'à la fin du TTL.
    const etat = await lireEtatSiteAccess()
    if (etat.kind !== 'activee' || etat.version !== sa.version) invalidateSiteAccessCache({ kind: 'activee', version: sa.version })
    const version = sa.version
    const cookieStore = await cookies()
    cookieStore.set(
      SITE_ACCESS_COOKIE,
      await signerCookieAcces({ secret: ctx.secret, instance: ctx.instance, version, maintenant: ctx.maintenant }),
      {
        httpOnly: true,
        secure,
        sameSite: 'lax',
        path: '/',
        maxAge: SITE_ACCESS_COOKIE_DUREE_S, // 30 jours, aussi signés dans le cookie
      },
    )

    // preview-lien-exempt: gate `site_access`, HORS PÉRIMÈTRE ASSUMÉ (BAS-1bis, D9) — `sanitizeFrom` n’accepte qu’un chemin nu, et élargir un anti open-redirect pour un confort de navigation est un chantier de sécurité, pas une story de liens.
    redirect(sanitizeFrom(from))
  }

  // Story 28-4.5 (AC4) — la coquille est ancrée EN HAUT sous 640 : centrée, elle plaçait le
  // champ au milieu de l'écran, c'est-à-dire sous le clavier virtuel dès qu'il se déploie.
  // ⛔ `min-h-screen` n'est PAS converti en `dvh` : R5 exempte les `min-h-*` de centrage des
  // pages de service, 28-4.4 est propriétaire de la question, et `dvh` suit le chrome du
  // navigateur, PAS le clavier. Le remède est la mise en page, pas l'unité.
  // ⚠️ La réserve de zone sûre haute devient obligatoire PAR cet ancrage : centrée, la carte
  // ne touchait aucun bord ; ancrée en haut, elle passe sous l'encoche, puisque
  // `viewportFit: 'cover'` est posé depuis 28-1.6.
  return (
    <div className="min-h-screen flex items-start sm:items-center justify-center px-4 pt-[calc(2rem_+_env(safe-area-inset-top))] pb-8 sm:pt-0 sm:pb-0">
      <div className="modern-card p-6 w-full max-w-sm">
        <h2 className="text-base text-gradient flex items-center gap-1.5 mb-6">
          <Lock size={22} className="shrink-0" style={{ color: 'var(--color-accent-ink-site)' }} />
          {siteName}
        </h2>

        <form action={submitPassword} className="space-y-4">
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1">
              Mot de passe
            </label>
            {/* ⛔ AUCUN `inputMode` : le mot de passe du site n'est pas numérique par contrat
                (`admin/securite/actions.ts` ne valide qu'une longueur ≥ 8 avant `bcrypt.hash`,
                et son champ de saisie est un `type="password" minLength={8}`). Un pavé
                numérique ici rendrait un secret alphabétique impossible à saisir au pouce.
                ⛔ Et `autoComplete="current-password"`, jamais `one-time-code` : le cookie posé
                vit 30 jours et le secret est partagé — sur iOS, `one-time-code` écarte la
                proposition du gestionnaire de mots de passe, le seul geste qui rende cette
                page tenable sur un téléphone. */}
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              autoFocus
              required
              className={`w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                         focus:outline-hidden focus:ring-2 focus:border-transparent input-admin ${CIBLE_TACTILE_ISOLEE}`}
            />
          </div>

          {(error === 'wrong' || error === 'limite') && (
            <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {error === 'limite' ? 'Trop d’essais. Réessayez dans quelques minutes.' : 'Mot de passe incorrect'}
            </p>
          )}

          {/* `inline-flex items-center justify-center` : contrat d'emploi de la constante — un
              plancher sans centrage agrandit la boîte et laisse le libellé dans un coin.
              `w-full sm:w-auto` : seul contrôle de soumission d'un formulaire à un champ, il
              n'a aucune raison de rester une pastille de 92 px au bas d'un écran de téléphone. */}
          <button
            type="submit"
            className={`inline-flex items-center justify-center w-full sm:w-auto py-2 px-4
                       rounded-lg text-(--color-on-accent) text-sm font-medium
                       transition-opacity hover:opacity-90 ${CIBLE_TACTILE_ISOLEE}`}
            style={{ background: 'var(--color-accent)' }}
          >
            Accéder
          </button>
        </form>
      </div>
    </div>
  )
}
