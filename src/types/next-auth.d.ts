// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { DefaultSession } from 'next-auth'
import type { DefaultJWT } from 'next-auth/jwt'

declare module 'next-auth' {
  interface Session {
    user: {
      mustChangePassword?: boolean
      isOperator?: boolean
      versionSessions?: number
      empreinteOperateur?: string | null
      connecteA?: number
    } & DefaultSession['user']
  }
  interface User {
    mustChangePassword?: boolean
    isOperator?: boolean
    versionSessions?: number
    empreinteOperateur?: string | null
    connecteA?: number
  }
}

declare module 'next-auth/jwt' {
  interface JWT extends DefaultJWT {
    mustChangePassword?: boolean
    isOperator?: boolean
    versionSessions?: number
    empreinteOperateur?: string | null
    connecteA?: number
  }
}
