// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { sessionAdmin } from '@/lib/sessionAdmin'
import { redirect } from 'next/navigation'
import { Lock } from 'lucide-react'
import { getAdminAuthHash, resetLoginAttempts } from '@/lib/adminConfig'
import { ecrireMotDePasseAdmin } from '@/lib/sessionAdminEcriture'
import bcrypt from 'bcryptjs'

export default async function ChangePasswordPage(
  props: {
    searchParams: Promise<{ error?: string; success?: string }>
  }
) {
  const searchParams = await props.searchParams;
  const session = await sessionAdmin()
  if (!session) redirect('/admin/login')
  // L'opérateur n'a rien à faire tourner, mais la connexion l'envoie ici sur une instance à
  // initialiser. Piège : ce renvoi vit dans la page ; dans le layout, il viderait l'écran.
  if (session.user?.isOperator) redirect('/admin')

  const error = searchParams?.error
  const success = searchParams?.success

  async function changePassword(formData: FormData) {
    'use server'

    // R-MED-1 : gate strict sur le flux first-login.
    // Source de vérité = DB (le JWT peut être obsolète si Netlify a perdu le
    // Set-Cookie après une rotation précédente). Seul un état DB "à rotater"
    // (stored null ou stored.mustChangePassword === true) autorise ce form.
    // Les opérateurs MDV (hors-bande) et les admins déjà finalisés doivent
    // passer par /admin/securite avec vérification de l'ancien mot de passe.
    const gateSession = await sessionAdmin()
    if (!gateSession?.user) {
      redirect('/admin/login')
    }
    if (gateSession.user.isOperator) {
      redirect('/admin?error=operator-cannot-rotate')
    }
    const gateStored = await getAdminAuthHash()
    if (gateStored && gateStored.mustChangePassword === false) {
      redirect('/admin?error=already-finalized')
    }

    const password = formData.get('password') as string
    const confirm = formData.get('confirm') as string

    if (!password || password.length < 12) {
      redirect('/admin/change-password?error=length')
    }

    if (password !== confirm) {
      redirect('/admin/change-password?error=mismatch')
    }

    const hash = await bcrypt.hash(password, 12)
    let saveError: string | null = null
    try {
      const saved = await ecrireMotDePasseAdmin({ hash, mustChangePassword: false })
      if (!saved.success) {
        console.error('[change-password] écriture du mot de passe refusée:', saved.error)
        saveError = saved.error
      }
    } catch (err) {
      console.error('[change-password] écriture du mot de passe en erreur:', err)
      saveError = 'db-error'
    }
    if (saveError !== null) {
      redirect('/admin/change-password?error=save')
    }

    // Vérification post-save : relire depuis la DB pour confirmer que mustChangePassword=false
    const verify = await getAdminAuthHash()
    console.error('[change-password] post-save verify:', {
      found: !!verify,
      mustChangePassword: verify?.mustChangePassword,
      hashPrefix: verify?.hash?.substring(0, 7),
    })
    if (!verify || verify.mustChangePassword !== false) {
      console.error('[change-password] verify FAILED — mustChangePassword still true in DB')
      redirect('/admin/change-password?error=save')
    }

    await resetLoginAttempts()

    // L'écriture a augmenté la version des sessions : le jeton de l'auteur ne vaut plus, comme
    // tous ceux émis avant elle. Il est renvoyé à la connexion, où il saisit son nouveau mot de passe.
    redirect('/admin/login?changed=1')
  }

  const errorMessages: Record<string, string> = {
    length: 'Le mot de passe doit contenir au minimum 12 caractères',
    mismatch: 'Les mots de passe ne correspondent pas',
    save: 'Erreur lors de la sauvegarde du mot de passe. Vérifiez les logs Netlify.',
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100">
      <div className="modern-card p-8 w-full max-w-sm">
        <div className="text-center mb-6">
          <div className="w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-3"
               style={{ background: 'var(--color-primary)' }}>
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"
                 fill="none" stroke="var(--color-on-primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
            </svg>
          </div>
          <h1 className="text-xl text-gradient flex items-center justify-center gap-2">
            <Lock size={22} className="shrink-0" style={{ color: 'var(--color-accent-ink)' }} />
            Définir le mot de passe
          </h1>
          <p className="text-sm text-gray-600 mt-1">Requis avant l&apos;accès à l&apos;administration</p>
        </div>

        <form action={changePassword} className="space-y-4">
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1">
              Nouveau mot de passe
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              autoFocus
              minLength={12}
              autoComplete="new-password"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                         focus:outline-hidden focus:ring-2 focus:border-transparent input-admin"
            />
            <p className="text-xs text-gray-600 mt-1">Minimum 12 caractères</p>
          </div>

          <div>
            <label htmlFor="confirm" className="block text-sm font-medium text-gray-700 mb-1">
              Confirmer le mot de passe
            </label>
            <input
              id="confirm"
              name="confirm"
              type="password"
              required
              autoComplete="new-password"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                         focus:outline-hidden focus:ring-2 focus:border-transparent input-admin"
            />
          </div>

          {error && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {errorMessages[error] ?? 'Une erreur est survenue'}
            </p>
          )}

          {success && (
            <p className="text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
              Mot de passe modifié avec succès
            </p>
          )}

          <button
            type="submit"
            className="w-full py-2 px-4 rounded-lg text-(--color-on-accent) text-sm font-medium
                       transition-shadow enabled:hover:shadow-md"
            style={{ background: 'var(--color-accent)' }}
          >
            Enregistrer
          </button>
        </form>
      </div>
    </div>
  )
}
