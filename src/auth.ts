// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import NextAuth from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import bcrypt from 'bcryptjs'
import { timingSafeEqual, createHash } from 'crypto'
import { authConfig } from './auth.config'
import {
  getAdminAuthHash,
  checkAndIncrementAttempt,
  resetLoginAttempts,
} from '@/lib/adminConfig'
import { adresseSource, cleDeSource } from '@/lib/adresseSource'
import { logAdminAudit } from '@/lib/adminAudit'
import { empreinteHacheOperateur } from '@/lib/sessionAdminEtat'

export const { auth, handlers, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: {
        password: { label: 'Mot de passe', type: 'password' },
      },
      async authorize(credentials, request) {
        if (!credentials?.password) return null
        const password = credentials.password as string

        // Compteur par source, sur l'adresse que pose le proxy de confiance (story
        // backlog-revue-demo, AC3) : les essais d'un anonyme ne verrouillent que lui.
        const source = cleDeSource(adresseSource(request?.headers ?? new Headers()))
        const operatorHash = process.env.OPERATOR_PASSWORD_HASH

        // Résolution du secret admin cible AVANT l'incrément du rate-limit : un boot
        // sans secret configuré n'est pas une tentative de login (sinon H3 : consommation
        // silencieuse des slots rate-limit pendant la fenêtre de déploiement).
        const stored = await getAdminAuthHash()
        const initial = !stored ? process.env.ADMIN_INITIAL_PASSWORD : null
        if (!operatorHash && !stored && !initial) return null

        // Incrémenter atomiquement le compteur (P-5 : élimine le TOCTOU read-then-write).
        // ⛔ AVANT le chemin opérateur (constat B5-C-05) : sans cela, le mot de passe opérateur,
        // commun à plusieurs instances, se devinait sans aucune borne.
        const { blocked } = await checkAndIncrementAttempt(source)
        if (blocked) return null

        // Accès opérateur Mémoire du Vivant (hors-bande), borné par le même compteur.
        if (operatorHash) {
          const isOperator = await bcrypt.compare(password, operatorHash)
          if (isOperator) {
            await resetLoginAttempts(source)
            // Audit trail compliance v0.1.0 — fail-soft pour l'audit log uniquement (helper
            // logAdminAudit try/catch interne, cf. src/lib/adminAudit.ts L31-39). NB : bcrypt.compare
            // et resetLoginAttempts ci-dessus peuvent throw — non couverts par le fail-soft.
            await logAdminAudit({ actor: 'operator', action: 'login' })
            return {
              id: 'operator',
              name: 'Opérateur MDV',
              mustChangePassword: false,
              isOperator: true,
              empreinteOperateur: empreinteHacheOperateur(operatorHash),
            }
          }
        }
        if (!stored && !initial) return null

        if (!stored) {
          // Premier login : vérifier ADMIN_INITIAL_PASSWORD via comparaison timing-safe
          const inputHash = createHash('sha256').update(password).digest()
          const refHash = createHash('sha256').update(initial as string).digest()
          if (!timingSafeEqual(inputHash, refHash)) return null
          await resetLoginAttempts(source)
          return { id: 'admin', name: 'Admin', mustChangePassword: true, versionSessions: 0 }
        }

        const valid = await bcrypt.compare(password, stored.hash)
        if (!valid) return null

        await resetLoginAttempts(source)
        return {
          id: 'admin',
          name: 'Admin',
          mustChangePassword: stored.mustChangePassword ?? false,
          versionSessions: stored.versionSessions,
        }
      },
    }),
  ],
})
