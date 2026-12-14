// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { sessionAdmin } from '@/lib/sessionAdmin'
import { redirect } from 'next/navigation'
import { Lock, Globe, LogOut } from 'lucide-react'
import { AdminCard, AdminPage } from '@/components/admin/kit'
import { AdminNotice } from '@/components/admin/AdminNotice'
import { getAdminAuthUpdatedAt, getSiteAccessConfig, getSiteAccessUpdatedAt } from '@/lib/adminConfig'
import { changePassword, saveSiteAccess, seDeconnecter, deconnecterToutesLesSessions } from './actions'
import { SecuriteSuccessToast } from './SecuriteSuccessToast'
import { DangerZone } from './DangerZone'
import { CarteBarriereSource } from './CarteBarriereSource'
import { lireBarriereSource } from '@/lib/barriereSourceServeur'
import { CarteDeclarationsSources } from './CarteDeclarationsSources'
import { lireResumeCouche } from '@/lib/sensibilite/resumeCoucheServeur'

export default async function SecuritePage(
  props: {
    searchParams: Promise<{ error?: string; success?: string }>
  }
) {
  const searchParams = await props.searchParams;
  const session = await sessionAdmin()
  if (!session) redirect('/admin/login')

  // Story backlog-admin-13c (AC5) : une date par carte, par le formateur unique.
  const updatedAt = await getAdminAuthUpdatedAt()
  const siteAccessUpdatedAt = await getSiteAccessUpdatedAt()
  const siteAccess = await getSiteAccessConfig()
  // Story backlog-sensibilite-6a (AC6) : même information que `barriere_source` de /api/health.
  const barriereSource = await lireBarriereSource()
  // Story backlog-sensibilite-8 (AC3) : la déclaration de chaque source, jamais dans /api/health.
  const resumeCouche = await lireResumeCouche()
  const error = searchParams?.error
  const success = searchParams?.success
  // L'opérateur remet un mot de passe perdu : il n'a pas à connaître l'actuel.
  const estOperateur = session.user.isOperator === true

  // ⛔ Story BAS-3 (T6, AC5) — `changePassword` et `saveSiteAccess` ont été EXTRAITES dans
  // `./actions.ts`, où chacune porte désormais sa propre garde `auth()`. Elles vivaient ici,
  // inline, et reposaient entièrement sur le `auth()` de cette page — ce qui suffisait tant
  // que le middleware refusait toute requête anonyme sous `/admin`. BAS-3 retire ce refus
  // pour les lectures : une Server Action étant un POST vers l'URL de la PAGE, la garde du
  // rendu ne protège plus son appel (D6). Ne pas les ré-inliner.

  const errorMessages: Record<string, string> = {
    length: 'Le mot de passe doit contenir au minimum 12 caractères',
    mismatch: 'Les mots de passe ne correspondent pas',
    site_length: "Le mot de passe d'accès doit contenir au minimum 8 caractères",
    site_no_hash: "Définir un mot de passe avant d'activer la protection",
    site_save: 'Erreur lors de la sauvegarde',
    current: 'Le mot de passe actuel est incorrect',
    save: 'Le mot de passe n’a pas pu être enregistré. Réessayez',
    limite: 'Trop d’essais. Réessayez dans quelques minutes',
    revocation: 'Les sessions n’ont pas pu être fermées. Réessayez',
    revocation_vide: 'Aucun mot de passe n’est encore enregistré : changez d’abord le mot de passe, ce qui ferme aussi les sessions ouvertes',
  }

  // ⛔ Story backlog-admin-13c (S3-D1) : Sécurité est la SEULE exception à la barre
  // d'enregistrement. Ses écritures sont des Server Actions, une par carte, avec leur bouton : le
  // kit seulement (AdminPage, AdminCard), jamais `useAdminDraft` ni `SaveBar` sous ce dossier.
  return (
    <>
    <AdminPage
      titre="Sécurité"
      href="/admin/securite"
      description="Qui peut ouvrir votre observatoire et son administration : le mot de passe des pages publiques, celui de l’administration, et la remise à zéro de la configuration."
    >
      {/* ── Accès site ── */}
      <AdminCard
        titre="Accès à l’application"
        icone={Globe}
        modifieLe={siteAccessUpdatedAt}
        description={
          <>
            Accès global : un seul mot de passe protège <strong>toutes les pages publiques</strong>, les mondes Territoires et Espèces inclus. Les visiteurs le saisissent une fois (cookie 30 jours). L&apos;espace admin reste toujours accessible.
          </>
        }
      >

        <form action={saveSiteAccess} className="space-y-4">
          {/* Toggle enabled : piste allumée à l'encre d'accent du tenant, comme tous les
              interrupteurs de l'admin, plus le vert en dur.
              La case est `sr-only` : son focus clavier se voit sur la piste (`peer-focus-visible:`),
              contour à l'encre d'accent, jamais `outline-none` seul. */}
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-(--admin-text)">Protection activée</span>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                name="enabled"
                value="true"
                defaultChecked={siteAccess.enabled}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-200 rounded-full peer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-(--color-accent-ink)
                              peer-checked:after:translate-x-full peer-checked:after:border-white
                              after:content-[''] after:absolute after:top-[2px] after:left-[2px]
                              after:bg-white after:border-gray-300 after:border after:rounded-full
                              after:h-5 after:w-5 after:transition-all
                              peer-checked:bg-(--color-accent-ink)" />
            </label>
          </div>

          {/* Nouveau mot de passe */}
          <div>
            <label htmlFor="site_password" className="block text-sm font-medium text-(--admin-text) mb-1">
              Mot de passe d&apos;accès
              {siteAccess.hash && (
                <span className="text-xs text-(--admin-text-muted) font-normal ml-2">(laisser vide pour conserver l&apos;actuel)</span>
              )}
            </label>
            <input
              id="site_password"
              name="site_password"
              type="password"
              minLength={8}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                         focus:outline-hidden focus:ring-2 focus:border-transparent input-admin"
              placeholder={siteAccess.hash ? '••••••••' : 'Définir un mot de passe'}
            />
            <p className="text-xs text-(--admin-text-muted) mt-1">Minimum 8 caractères. Changer le mot de passe invalide les accès existants</p>
          </div>

          {/* Forcer re-authentification */}
          {siteAccess.hash && (
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                name="reset_access"
                value="true"
                className="rounded border-gray-300"
              />
              <span className="text-sm text-(--admin-text)">Forcer la re-saisie du mot de passe pour tous les visiteurs</span>
            </label>
          )}

          {error?.startsWith('site_') && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {errorMessages[error] ?? 'Une erreur est survenue'}
            </p>
          )}

          {(success === 'site' || success === 'site_activee') && (
            <p className="text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
              Configuration enregistrée
            </p>
          )}

          {success === 'site_activee' && (
            <AdminNotice ton="avertissement">
              Si un service de cache est placé devant votre observatoire (Cloudflare, Netlify), videz-le maintenant : ce qu&apos;il a gardé avant l&apos;activation reste lisible sans mot de passe tant qu&apos;il n&apos;est pas vidé.
            </AdminNotice>
          )}

          <button
            type="submit"
            className="py-2 px-4 rounded-lg text-(--color-on-accent) text-sm font-medium
                       transition-shadow enabled:hover:shadow-md"
            style={{ background: 'var(--color-accent)' }}
          >
            Enregistrer
          </button>
        </form>
      </AdminCard>

      {/* ── Mot de passe admin ── */}
      <AdminCard titre="Mot de passe administrateur" icone={Lock} modifieLe={updatedAt}>

        <form action={changePassword} className="space-y-4">
          {!estOperateur && (
            <div>
              <label htmlFor="current_password" className="block text-sm font-medium text-(--admin-text) mb-1">
                Mot de passe actuel
              </label>
              <input
                id="current_password"
                name="current_password"
                type="password"
                required
                autoComplete="current-password"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                           focus:outline-hidden focus:ring-2 focus:border-transparent input-admin"
              />
            </div>
          )}

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-(--admin-text) mb-1">
              Nouveau mot de passe
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              minLength={12}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                         focus:outline-hidden focus:ring-2 focus:border-transparent input-admin"
            />
            <p className="text-xs text-(--admin-text-muted) mt-1">Minimum 12 caractères</p>
          </div>

          <div>
            <label htmlFor="confirm" className="block text-sm font-medium text-(--admin-text) mb-1">
              Confirmer le mot de passe
            </label>
            <input
              id="confirm"
              name="confirm"
              type="password"
              required
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm
                         focus:outline-hidden focus:ring-2 focus:border-transparent input-admin"
            />
          </div>

          {error && !error.startsWith('site_') && !error.startsWith('revocation') && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {errorMessages[error] ?? 'Une erreur est survenue'}
            </p>
          )}

          <p className="text-xs text-(--admin-text-muted)">
            {estOperateur
              ? 'Changer le mot de passe ferme les sessions de l’administrateur. La vôtre reste ouverte.'
              : 'Changer le mot de passe ferme toutes les sessions de l’administration : vous devrez vous reconnecter.'}
          </p>

          {success === '1' && (
            <p className="text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
              Mot de passe modifié
            </p>
          )}

          <button
            type="submit"
            className="py-2 px-4 rounded-lg text-(--color-on-accent) text-sm font-medium
                       transition-shadow enabled:hover:shadow-md"
            style={{ background: 'var(--color-accent)' }}
          >
            Enregistrer
          </button>
        </form>
      </AdminCard>

      {/* ── Sessions : chaque action est une Server Action, avec son bouton ── */}
      <AdminCard
        titre="Sessions de l’administration"
        icone={LogOut}
        description="Une session se ferme douze heures après la connexion, sur l’appareil où vous vous êtes connecté."
      >
        <div className="flex flex-wrap gap-3">
          <form action={seDeconnecter}>
            <button
              type="submit"
              className="py-2 px-4 rounded-lg border border-gray-300 text-sm font-medium text-(--admin-text)
                         transition-shadow enabled:hover:shadow-md"
            >
              Se déconnecter
            </button>
          </form>
          <form action={deconnecterToutesLesSessions}>
            <button
              type="submit"
              className="py-2 px-4 rounded-lg border border-gray-300 text-sm font-medium text-(--admin-text)
                         transition-shadow enabled:hover:shadow-md"
            >
              Déconnecter toutes les sessions
            </button>
          </form>
        </div>
        <p className="text-xs text-(--admin-text-muted) mt-3">
          {estOperateur
            ? '« Déconnecter toutes les sessions » ferme celles de l’administrateur sur tous les appareils, et la vôtre sur celui-ci. Vos sessions ouvertes ailleurs ne se ferment qu’en changeant la variable OPERATOR_PASSWORD_HASH.'
            : '« Déconnecter toutes les sessions » ferme aussi celles qui sont ouvertes sur d’autres appareils, sans changer le mot de passe.'}
        </p>
        {error?.startsWith('revocation') && (
          <p className="text-sm text-(--admin-danger) bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-3">
            {errorMessages[error] ?? errorMessages.revocation}
          </p>
        )}
      </AdminCard>

      {/* ── Barrière de la source, lecture seule (story backlog-sensibilite-6a, AC6) ── */}
      <CarteBarriereSource etat={barriereSource} />

      {/* ── Déclaration des sources, lecture seule (story backlog-sensibilite-8, AC3) ── */}
      <CarteDeclarationsSources etat={resumeCouche} />

      {/* ── Zone dangereuse — relocalisée depuis /admin/editorial (story 12-6) ──
          Quarantaine visuelle conservée telle quelle (bas de page, bordure rouge,
          confirmation en deux temps par boutons). Déplacement d'écran pur (INV-D). */}
      <DangerZone />
    </AdminPage>

      <SecuriteSuccessToast />
    </>
  )
}
