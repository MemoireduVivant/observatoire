// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-mobile-2-panneau-especes-liste` (D7, AC6) : un seul nom par rang sur `/especes`.
 *
 * La capture 4 montrait, sur le même écran, la puce « Phylum: Mollusques » et le
 * bandeau de périmètre « Embranchement · Mollusques ». Deux tables de noms de rang : `CHIP_LABELS`
 * dans `FiltresPanel`, `RANG_LIBELLE` dans `taxonRang.ts`. La puce dérive désormais de la seconde.
 *
 * La garde compare les DEUX rendus, rang par rang, sur les cinq rangs de `TAXON_RANGS_SUPRA` :
 * c'est l'accord des deux surfaces qui est le contrat, pas une chaîne attendue écrite ici (qui
 * serait une troisième table). Le témoin statique vérifie que la source ne réécrit pas « Phylum ».
 */
import React from 'react'
import path from 'node:path'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, act, cleanup, within } from '@testing-library/react'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { useAppStore } from '@/store/useAppStore'
import { RANG_LIBELLE, TAXON_RANGS_SUPRA, type TaxonRangSupra } from '@/lib/taxonRang'

vi.mock('@/hooks/useCatalogueEspeces', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useCatalogueEspeces')>()
  return {
    ...actual,
    useCatalogueEspeces: () => ({
      catalogue: [] as EspeceCatalogue[],
      loading: false,
      error: null,
      facet: () => [],
    }),
  }
})
vi.mock('@/hooks/useAnciensNoms', () => ({ useAnciensNoms: () => [] }))
vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: () => ({
    getTotalSize: () => 0,
    getVirtualItems: () => [],
    measureElement: () => {},
    scrollToIndex: () => {},
  }),
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

import FiltresPanel from '../FiltresPanel'
import Zone5Especes from '../Zone5Especes'

/** Clé du `filtersSlice` portée par la puce de chaque rang. */
const CLE_STORE: Record<TaxonRangSupra, 'selectedRegne' | 'selectedPhylum' | 'selectedClasse' | 'selectedOrdre' | 'selectedFamille'> = {
  regne: 'selectedRegne',
  phylum: 'selectedPhylum',
  classe: 'selectedClasse',
  ordre: 'selectedOrdre',
  famille: 'selectedFamille',
}

/** Une valeur latine par rang ; seule la partie « nom du rang » est comparée. */
const VALEUR: Record<TaxonRangSupra, string> = {
  regne: 'Animalia',
  phylum: 'Mollusca',
  classe: 'Gastropoda',
  ordre: 'Stylommatophora',
  famille: 'Helicidae',
}

beforeEach(() => {
  act(() => {
    useAppStore.getState().setActiveNode(null)
    useAppStore.getState().clearFilters()
  })
})

/** Le nom de rang que la puce affiche : lu dans le nom accessible de sa croix. */
function rangDeLaPuce(rang: TaxonRangSupra): string {
  act(() => {
    useAppStore.getState().setFilter(CLE_STORE[rang], VALEUR[rang])
  })
  render(<FiltresPanel />)
  const croix = screen.getByRole('button', { name: /^Retirer le filtre / })
  const m = /^Retirer le filtre (.+?): /.exec(croix.getAttribute('aria-label') ?? '')
  cleanup()
  act(() => useAppStore.getState().clearFilters())
  return m?.[1] ?? '(aucun)'
}

/** Le nom de rang que le bloc de périmètre de `Zone5Especes` affiche pour un nœud du rang. */
function rangDuBandeau(rang: TaxonRangSupra): string {
  act(() => {
    useAppStore.getState().setActiveNode({ rang, cdRef: 1, nom: VALEUR[rang], nbObs: 10, nbEspeces: 2 })
  })
  render(<Zone5Especes />)
  const bloc = screen.getByRole('region', { name: /Périmètre courant/i })
  // Le wrapper du bloc porte `title="{rang} · {nom}"` (infobulle du nom tronqué) : c'est la
  // même expression que le micro-label visible, sans dépendre d'une classe.
  const porteur = Array.from(bloc.querySelectorAll('[title]')).find((el) =>
    (el.getAttribute('title') ?? '').endsWith(` · ${VALEUR[rang]}`),
  )
  const libelle = porteur?.getAttribute('title')?.split(' · ')[0] ?? '(aucun)'
  // Le micro-label visible dit la même chose que l'infobulle.
  expect(within(bloc).getByText(libelle)).toBeTruthy()
  cleanup()
  act(() => useAppStore.getState().setActiveNode(null))
  return libelle
}

describe('AC6 · la puce et le bandeau de périmètre nomment le rang de la même façon', () => {
  it.each(TAXON_RANGS_SUPRA.map((r) => [r]))('%s', (rang) => {
    const puce = rangDeLaPuce(rang)
    const bandeau = rangDuBandeau(rang)
    expect(bandeau, 'le bandeau lit `RANG_LIBELLE`').toBe(RANG_LIBELLE[rang])
    expect(
      puce,
      `la puce du rang \`${rang}\` dit « ${puce} » et le bandeau « ${bandeau} » : deux tables de ` +
        'noms de rang sur le même écran (capture 4, « Phylum » contre « Embranchement »).',
    ).toBe(bandeau)
  })
})

// ── Témoin statique : aucune table locale ne réécrit le nom latin d'un rang ─────────────────────
const ICI = path.dirname(fileURLToPath(import.meta.url))
const SOURCE = readFileSync(path.join(ICI, '..', 'FiltresPanel.tsx'), 'utf8')

/** Retire les commentaires `//` et `/* … *\/` : un commentaire peut citer « Phylum ». */
const sansCommentaires = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
/** Un littéral de chaîne qui vaut exactement « Phylum ». */
const ECRIT_PHYLUM = /['"`]Phylum['"`]/

describe('AC6 · « Phylum » n’est plus écrit dans `FiltresPanel.tsx` hors commentaire', () => {
  it('la source ne contient aucun littéral « Phylum »', () => {
    expect(SOURCE.length).toBeGreaterThan(1_000)
    expect(ECRIT_PHYLUM.test(sansCommentaires(SOURCE))).toBe(false)
  })

  it('⚠️ TÉMOIN : le détecteur rougit sur une table locale qui réécrit « Phylum »', () => {
    expect(ECRIT_PHYLUM.test(sansCommentaires("const T = { selectedPhylum: 'Phylum' }"))).toBe(true)
    expect(ECRIT_PHYLUM.test(sansCommentaires("// selectedPhylum: 'Phylum'"))).toBe(false)
  })
})
