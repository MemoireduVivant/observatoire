// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// site-access-exempt: NextAuth, porte de connexion de l'admin (AC5).
// Barrière d'accès d'une instance privée : liste figée dans siteAccessCablage.test.ts.
import { handlers } from '@/auth'

export const { GET, POST } = handlers
