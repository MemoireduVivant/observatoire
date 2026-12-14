// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Point d'émission UNIQUE de `page_view` (story analytics-2, AC1) — et poseur du hint
 * on/off client. Rend `null` : ce composant n'a aucune surface, il est monté une seule
 * fois dans `src/app/layout.tsx`, à côté de `<Toaster/>`.
 *
 * ⚠️ **Pourquoi ici et pas dans le middleware.** `src/proxy.ts` est écrit **sans `pg`
 * pour l'admin** (`auth.config.ts` est choisi précisément « sans pg, bcrypt ni crypto
 * Node ») et s'exécute avant chaque requête : il n'insère pas. Le faire appeler `/api/track` en fan-out doublerait
 * chaque requête serveur. Le beacon client est le seul chemin cohérent avec le socle
 * (analytics-1) : `sendBeacon`, zéro `fetch` bloquant, zéro impact TTI.
 *
 * ⚠️ **Pourquoi le hint est posé en PHASE DE RENDU et non dans un `useEffect`.** React
 * exécute **tous les rendus avant tous les effets**, et les effets **enfants avant ceux du
 * parent**. Un `fiche_view` émis depuis `useFicheEspeceData` (hook profond) part donc
 * AVANT l'effet de ce composant : poser le hint dans un effet le laisserait `undefined`
 * au moment qui compte, et le beacon partirait pour rien sur une instance OFF —
 * c'est-à-dire, par défaut, toutes. L'écriture est idempotente, bornée à `window`, et
 * sautée en SSR.
 *
 * Le hint reste une **OPTIMISATION** : l'autorité du on/off est le serveur
 * (`/api/track` no-op quand `analytics_config.enabled` est faux — analytics-1, AC2).
 * Ce composant appelle donc `track()` inconditionnellement ; c'est `track.ts` qui coupe.
 */

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import { track } from '@/lib/analytics/track'
import { normalizeTrackedPath } from '@/lib/analytics/targetGrammar'

/**
 * ⚠️ **La grammaire de chemin a DÉMÉNAGÉ** (analytics-3, AC1) vers
 * `src/lib/analytics/targetGrammar.ts` — module PUR, source unique, désormais partagée avec
 * l'**ingestion** (`POST /api/track`). Elle était ici prisonnière d'un composant
 * `'use client'`, donc inatteignable côté serveur : INV-006 n'avait aucune application
 * runtime, et un `curl` écrivait ce que ce composant refusait d'émettre.
 *
 * Les deux symboles publics restent ré-exportés depuis ici : aucun call-site tiers ne casse,
 * et les tests d'analytics-2 passent sans modification.
 */
export {
  isTrackablePath,
  normalizeTrackedPath,
  EXCLUDED_PREFIXES,
  MAX_TARGET_LENGTH,
} from '@/lib/analytics/targetGrammar'

export interface AnalyticsPageViewProps {
  /** Valeur résolue de `admin_config['analytics_config'].enabled` (défaut OFF). */
  enabled: boolean
}

export default function AnalyticsPageView({ enabled }: AnalyticsPageViewProps) {
  const pathname = usePathname()
  // Dernier chemin RÉELLEMENT émis. Un `useRef` (et non un effet à deps vides) est la garde
  // qui tient sous StrictMode : le double-invoke de dev **re-joue les effets sur le même
  // fiber** sans détruire le ref, alors qu'un effet à deps vides est bel et bien rejoué.
  // (Un démontage RÉEL, lui, emporte le ref — il n'y en a pas ici : une seule instance,
  // montée pour la vie du document.) Il neutralise aussi les re-renders (contexte, thème).
  const lastSent = useRef<string | null>(null)

  if (typeof window !== 'undefined') {
    window.__OBS_ANALYTICS_ENABLED__ = enabled
  }

  useEffect(() => {
    // Exclusions + grammaire de chemin + slash final, en un seul point (cf. la fonction).
    const path = normalizeTrackedPath(pathname)
    if (path === null) return
    // Dédoublonnage sur la valeur NORMALISÉE : `/especes` et `/especes/` sont le même écran,
    // ils ne doivent pas produire deux événements l'un après l'autre.
    if (lastSent.current === path) return
    lastSent.current = path
    // `target` = le chemin SEUL. Jamais `location.search` (query potentiellement
    // nominative), jamais le hash, jamais `document.referrer`. `usePathname()` ne porte
    // aucun des trois par construction — et on n'utilise pas `useSearchParams()`, qui
    // ferait basculer tout l'arbre du RootLayout en rendu client (bailout CSR).
    track('page_view', { target: path })
  }, [pathname])

  return null
}
