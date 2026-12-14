// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { NextAuthConfig } from 'next-auth'
import { DUREE_SESSION_ADMIN_S } from '@/lib/sessionAdminCore'

// auth.config.ts — Edge-compatible (pas d'imports Node.js ici)
// Les providers Credentials (non edge-compat) sont ajoutés dans auth.ts

// Fail-fast : en production, AUTH_SECRET absent = sessions invalides au redémarrage serverless
// Ne pas lever en dev/build pour ne pas bloquer `npm run build`
if (process.env.NODE_ENV === 'production' && !process.env.AUTH_SECRET) {
  throw new Error('[auth.config] AUTH_SECRET est requis en production (nextauth v5)')
}

export const authConfig: NextAuthConfig = {
  // trustHost : requis derrière un reverse proxy (Netlify CDN) pour valider les callbacks
  // Sans ce flag, NextAuth v5 rejette les requêtes en prod avec "Untrusted Host"
  trustHost: true,
  // Douze heures depuis la connexion : une journée de travail. Le cookie expire après douze heures
  // sans activité ; le plafond d'une session active est l'heure de connexion, jugée par le noyau.
  session: { maxAge: DUREE_SESSION_ADMIN_S },
  pages: {
    signIn: '/admin/login',
  },
  callbacks: {
    authorized({ auth, request: { nextUrl } }) {
      // Les pages d'authentification sont toujours accessibles (évite la boucle de redirections)
      const PUBLIC_ADMIN_PATHS = ['/admin/login', '/admin/change-password']
      if (PUBLIC_ADMIN_PATHS.some((p) => nextUrl.pathname === p || nextUrl.pathname.startsWith(p + '/'))) {
        return true
      }
      const isLoggedIn = !!auth?.user
      const isAdminRoute = nextUrl.pathname.startsWith('/admin')
      if (isAdminRoute) {
        if (isLoggedIn) return true
        return false // Redirige vers /admin/login
      }
      return true // Toutes les autres routes sont publiques
    },
    jwt({ token, user }) {
      // À la connexion seulement : le jeton garde la marque de l'identifiant qui l'a émis. Elle
      // n'est jamais rafraîchie ici, c'est ce qui permet de révoquer une session en cours.
      if (user) {
        token.mustChangePassword = user.mustChangePassword ?? false
        token.isOperator = user.isOperator ?? false
        token.versionSessions = user.versionSessions
        token.empreinteOperateur = user.empreinteOperateur ?? null
        token.connecteA = Math.floor(Date.now() / 1000)
      }
      return token
    },
    session({ session, token }) {
      if (session.user) {
        session.user.mustChangePassword = token.mustChangePassword ?? false
        session.user.isOperator = token.isOperator ?? false
        session.user.versionSessions = token.versionSessions
        session.user.empreinteOperateur = token.empreinteOperateur ?? null
        session.user.connecteA = token.connecteA
      }
      return session
    },
  },
  providers: [], // Providers Credentials ajoutés dans auth.ts (Node.js uniquement)
}
