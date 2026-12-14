// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use server'

/**
 * Server Actions de `/admin/securite` — **extraites de la page par la story BAS-3 (T6, AC5)**.
 *
 * ⛔ **Pourquoi elles ne vivent plus DANS `page.tsx`, et pourquoi chacune porte sa propre
 * garde `auth()`.** Une Server Action est adressée par un identifiant stable dans le build,
 * via un `POST` vers **l'URL de la page** portant un en-tête `Next-Action` : la garde du
 * *rendu* (`const session = await sessionAdmin(); if (!session) redirect(…)` en tête du composant) ne
 * protège **pas** l'*appel*, et un 403 borné à `/api/admin/*` ne le voit pas (D6).
 *
 * Jusqu'à BAS-3, cela n'avait aucune conséquence : le middleware refusait toute requête
 * anonyme sous `/admin`. **BAS-3 retire ce refus pour les lectures**, donc la double garde
 * devient nécessaire. C'est un **durcissement autonome** : il vaut même si le middleware fait
 * son travail — et c'est précisément ce qui permet de le prouver par un appel DIRECT, sans
 * rendu ni middleware (`__tests__/actions.bas3.test.ts`).
 *
 * Ce qu'un appel non gardé publierait sur l'instance de démonstration :
 *  - `changePassword` — le **mot de passe administrateur** de l'instance ;
 *  - `saveSiteAccess` — le formulaire qui **pose un mot de passe sur le site public entier** :
 *    un visiteur pourrait éteindre la vitrine pour tout le monde.
 *
 * ⛔ **Le bac à sable ne les ouvre JAMAIS** (D10) : le prédicat qui garde ces deux actions est
 * la **session**, point. Pas de `estSandboxAnonyme` ici, pas de session fabriquée nulle part —
 * une session factice ferait passer ces deux actions d'un coup, plus `generateTempPassword`,
 * plus toute garde future écrite par quelqu'un qui ignore ce chantier.
 *
 * Patron copié de `admin/change-password/page.tsx` (`gateSession`), déjà dans le dépôt.
 */
import { sessionAdmin } from '@/lib/sessionAdmin'
import { signOut } from '@/auth'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { revalidateTag } from 'next/cache'
import { invalidateSiteAccessCache } from '@/lib/siteAccessEtat'
import bcrypt from 'bcryptjs'
import {
  saveAdminSection,
  lireSiteAccessStocke,
  getAdminAuthHash,
  checkAndIncrementAttempt,
  resetLoginAttempts,
} from '@/lib/adminConfig'
import { adresseSource, cleDeSource } from '@/lib/adresseSource'
import { ecrireMotDePasseAdmin, revoquerSessionsAdmin } from '@/lib/sessionAdminEcriture'

/**
 * Le mot de passe administrateur de l'instance. Session obligatoire, et preuve du mot de passe
 * actuel : tenir une session ne suffit pas à poser un nouveau mot de passe. L'opérateur en est
 * dispensé, c'est son rôle de le remettre quand il est perdu.
 * L'écriture révoque les sessions admin, auteur compris : il est renvoyé à la connexion.
 * Piège : chaque preuve compte au limiteur de la connexion, sinon une session volée devinerait
 * le mot de passe actuel sans borne.
 */
export async function changePassword(formData: FormData): Promise<void> {
  const gateSession = await sessionAdmin()
  if (!gateSession) redirect('/admin/login')
  const estOperateur = gateSession.user.isOperator === true

  const password = formData.get('password') as string
  const confirm = formData.get('confirm') as string

  if (!password || password.length < 12) {
    redirect('/admin/securite?error=length')
  }

  if (password !== confirm) {
    redirect('/admin/securite?error=mismatch')
  }

  if (!estOperateur) {
    const actuel = formData.get('current_password')
    if (typeof actuel !== 'string' || actuel === '') redirect('/admin/securite?error=current')

    const source = cleDeSource(adresseSource(await headers()))
    if ((await checkAndIncrementAttempt(source)).blocked) redirect('/admin/securite?error=limite')

    let stocke: Awaited<ReturnType<typeof getAdminAuthHash>> = null
    let lu = true
    try {
      stocke = await getAdminAuthHash()
    } catch (e) {
      console.error('[securite] lecture du mot de passe actuel impossible:', e)
      lu = false
    }
    if (!lu) redirect('/admin/securite?error=save')
    const prouve = stocke ? await bcrypt.compare(actuel, stocke.hash) : false
    if (!prouve) redirect('/admin/securite?error=current')
    await resetLoginAttempts(source)
  }

  const hash = await bcrypt.hash(password, 12)
  const resultat = await ecrireMotDePasseAdmin({ hash, mustChangePassword: false })
  if (!resultat.success) redirect('/admin/securite?error=save')

  // La session opérateur ne dépend pas de la version des sessions admin : elle reste ouverte.
  if (estOperateur) redirect('/admin/securite?success=1')
  redirect('/admin/login?changed=1')
}

/** Ferme la session de cet appareil. Ne révoque rien : les autres sessions restent ouvertes. */
export async function seDeconnecter(): Promise<void> {
  await signOut({ redirectTo: '/admin/login' })
}

/**
 * Ferme toutes les sessions admin, sur tous les appareils, sans changer le mot de passe.
 * Piège : révoquer d'abord, déconnecter ensuite ; une révocation en échec laisse l'auteur connecté
 * et le lui dit, au lieu de lui faire croire que les autres sessions sont fermées.
 */
export async function deconnecterToutesLesSessions(): Promise<void> {
  const gateSession = await sessionAdmin()
  if (!gateSession) redirect('/admin/login')

  const resultat = await revoquerSessionsAdmin()
  if (!resultat.success) {
    // Sans mot de passe enregistré, réessayer ne changera rien : l'écran le dit autrement.
    if ('code' in resultat && resultat.code === 'aucun-mot-de-passe') redirect('/admin/securite?error=revocation_vide')
    redirect('/admin/securite?error=revocation')
  }

  await signOut({ redirectTo: '/admin/login?deconnectes=1' })
}

/** Le mot de passe qui protège le SITE PUBLIC entier. Session OBLIGATOIRE (AC5). */
export async function saveSiteAccess(formData: FormData): Promise<void> {
  const gateSession = await sessionAdmin()
  if (!gateSession) redirect('/admin/login')

  // Checkbox non coché = absent du FormData (comportement HTML natif)
  const enabled = formData.get('enabled') === 'true'
  const password = formData.get('site_password') as string
  const resetAccess = formData.get('reset_access') === 'true'

  // La config courante porte le haché à conserver et la version à augmenter. Illisible : on
  // n'écrit rien, une version repartie de zéro rendrait valides des cookies révoqués.
  const current = await lireSiteAccessStocke()
  if (current === null) redirect('/admin/securite?error=site_save')

  let hash = current.hash
  let version = current.version

  if (password) {
    if (password.length < 8) {
      redirect('/admin/securite?error=site_length')
    }
    hash = await bcrypt.hash(password, 12)
    // Nouveau mot de passe → invalide les cookies existants
    version = current.version + 1
  } else if (resetAccess) {
    // Forcer la re-authentification sans changer le mot de passe
    version = current.version + 1
  }

  if (enabled && !hash) {
    redirect('/admin/securite?error=site_no_hash')
  }

  const result = await saveAdminSection('site_access', { enabled, hash, version })
  if (!result.success) {
    redirect('/admin/securite?error=site_save')
  }

  revalidateTag('admin-config', { expire: 0 })
  // AC3 : la barrière lit son état par un cache TTL de processus, pas par `revalidateTag`. L'état
  // écrit devient le dernier état connu : une coupure juste après ne rouvre rien.
  invalidateSiteAccessCache(enabled ? { kind: 'activee', version } : { kind: 'desactivee' })
  // Une activation le dit à l'écran : lui seul peut demander de vider un cache placé devant
  // l'instance, qui garde les réponses publiques d'avant.
  if (enabled && !current.enabled) redirect('/admin/securite?success=site_activee')
  redirect('/admin/securite?success=site')
}
