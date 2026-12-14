// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { signIn } from '@/auth'
import { AuthError } from 'next-auth'
import { redirect } from 'next/navigation'
import { getAdminConfigCached, getAdminAuthHash } from '@/lib/adminConfig'
import { destinationApresConnexion } from '@/lib/rotationMotDePasseAdmin'

// Anti open-redirect : seules les destinations internes admin sont autorisées.
function sanitizeCallbackUrl(callbackUrl: string | undefined): string {
  if (!callbackUrl) return '/admin'
  // Rejet : URL absolue (http://, https://, //evil.com), schémas exotiques, paths externes.
  if (!callbackUrl.startsWith('/admin/') && callbackUrl !== '/admin') return '/admin'
  // Rejet : `/admin/login` lui-même (boucle).
  if (callbackUrl.startsWith('/admin/login')) return '/admin'
  return callbackUrl
}

export default async function LoginPage(
  props: {
    searchParams: Promise<{ error?: string; callbackUrl?: string; changed?: string; deconnectes?: string }>
  }
) {
  const searchParams = await props.searchParams
  const error = searchParams.error
  const changed = searchParams.changed
  const deconnectes = searchParams.deconnectes
  const safeCallbackUrl = sanitizeCallbackUrl(searchParams.callbackUrl)
  const adminConfig = await getAdminConfigCached() // preview-cablage-exempt: l'ecran admin lit la config REELLE de la base, jamais un preview (BAS-0, decision 5)
  const siteTitle = adminConfig.seo.title

  async function login(formData: FormData) {
    'use server'
    const rawCallbackUrl = formData.get('callbackUrl')
    const redirectTo = sanitizeCallbackUrl(
      typeof rawCallbackUrl === 'string' ? rawCallbackUrl : undefined,
    )
    // `redirect: false` : la page d'arrivée se décide ici, rotation d'abord, jamais par le
    // layout (`src/lib/rotationMotDePasseAdmin.ts`). Un mot de passe faux lève toujours.
    try {
      await signIn('credentials', {
        password: formData.get('password'),
        redirect: false,
      })
    } catch (err) {
      if (err instanceof AuthError) {
        const errorParams = new URLSearchParams({ error: '1' })
        if (redirectTo !== '/admin') errorParams.set('callbackUrl', redirectTo)
        redirect(`/admin/login?${errorParams.toString()}`)
      }
      throw err
    }
    // preview-lien-exempt: cible toujours sous /admin (rotation, ou page bornée par sanitizeCallbackUrl).
    redirect(destinationApresConnexion(await getAdminAuthHash(), redirectTo))
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100">
      <div className="modern-card p-8 w-full max-w-sm">
        <div className="text-center mb-6">
          <div className="w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-3"
               style={{ background: 'var(--color-primary)' }}>
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"
                 fill="none" stroke="var(--color-on-primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
              <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
            </svg>
          </div>
          <h1 className="text-xl font-bold" style={{ color: 'var(--color-primary-ink)' }}>
            Administration
          </h1>
          <p className="text-sm text-gray-600 mt-1">{siteTitle}</p>
        </div>

        <form action={login} className="space-y-4">
          <input type="hidden" name="callbackUrl" value={safeCallbackUrl} />
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1">
              Mot de passe
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              autoFocus
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                         focus:outline-hidden focus:ring-2 focus:border-transparent input-admin"
            />
          </div>

          {(changed || deconnectes) && (
            <p className="text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
              {changed
                ? 'Mot de passe modifié. Connectez-vous avec votre nouveau mot de passe.'
                : 'Toutes les sessions ont été fermées. Connectez-vous de nouveau.'}
            </p>
          )}

          {error && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              Identifiants invalides
            </p>
          )}

          {/* Aplat de l'accent du tenant, texte « on » (comme
              « Enregistrer ») ; le logo au-dessus garde le primaire, hors de ce périmètre. */}
          <button
            type="submit"
            className="w-full py-2 px-4 rounded-lg text-(--color-on-accent) text-sm font-medium
                       transition-shadow enabled:hover:shadow-md focus:outline-hidden focus:ring-2 focus:ring-offset-2 focus:ring-(--color-accent-ink)"
            style={{ background: 'var(--color-accent)' }}
          >
            Connexion
          </button>
        </form>
      </div>
    </div>
  )
}
