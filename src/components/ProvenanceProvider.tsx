// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Story `backlog-instances-gbif-5a-bloc-provenance` — **la source unique, côté client, de la
 * provenance RÉSOLUE des chiffres.**
 *
 * ## Pourquoi un provider monté dans le RootLayout (D-5a-5)
 *
 * Patron du `SectionsConfigProvider`, retiré avec sa clé (story `backlog-sommaire-11a`) : la fiche
 * espèce et la fiche taxon sont au bout d'une chaîne `page → Loader dynamic → PageClient →
 * FicheTaxon → … → FicheKpiSurface`. Drillée à la main, la valeur se couperait en silence à un
 * maillon, et la ligne de provenance disparaîtrait
 * de la surface la plus regardée sans un bruit. Le RootLayout lit déjà
 * `getAdminConfigForRequest()` : un maillon unique, zéro lecture de base supplémentaire.
 *
 * ⚠️ Il hérite aussi de la porte preview, mais la clé n'y passe pas : `provenance` est absente
 * de `previewAdminConfigSchema` (refus, pas report), donc un `?preview=` ne peut pas y poser une
 * fausse provenance.
 *
 * ⛔ **Défaut `null`, et le hook ne throw JAMAIS sans provider** : `global-error.tsx` remplace le
 * RootLayout, et des dizaines de tests montent les surfaces isolément. Hors provider, aucune
 * ligne : c'est le statu quo (AC1), le côté sûr d'une information qui n'a pas de défaut.
 *
 * ⚠️ Corollaire : un provider ABSENT est MUET. Le verrou est la garde statique
 * `src/lib/__tests__/provenanceCablage.test.ts`, jamais un test de rendu.
 */

import { createContext, useContext } from 'react'
import type { Provenance } from '@/lib/provenance'

const ProvenanceContext = createContext<Provenance | null>(null)

export function ProvenanceProvider({
  valeur,
  children,
}: {
  /**
   * La valeur **RÉSOLUE** (`resolveProvenance(config.provenance)`), jamais la brute.
   * ⛔ La brute obligerait chaque surface à résoudre, donc six occasions d'oublier le juge.
   */
  valeur: Provenance | null
  children: React.ReactNode
}) {
  return <ProvenanceContext.Provider value={valeur}>{children}</ProvenanceContext.Provider>
}

/** La provenance RÉSOLUE du tenant, ou `null` s'il n'en a déclaré aucune (ou hors provider). */
export function useProvenance(): Provenance | null {
  return useContext(ProvenanceContext)
}
