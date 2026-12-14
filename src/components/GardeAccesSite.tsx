// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Pose le garde client de la barrière d'accès (story backlog-acces-instance-privee-1, AC7).
 * Rendu par le RootLayout SEULEMENT barrière activée. Ne rend rien.
 */
import { useEffect } from 'react'
import { installerGardeAcces } from '@/lib/accesRequisClient'

export default function GardeAccesSite() {
  useEffect(() => installerGardeAcces(window), [])
  return null
}
