// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Test PARAMÉTRIQUE — couverture `<FicheTaxonLink>` des tables fiche-taxon.
 * Story 9-8 (AC4), miroir du contrat future-proof Story 8-9.
 *
 * Contrat (brief §4.2, UX §7.7) : TOUTE table listant des `cd_ref` DOIT exposer
 * au moins un lien `/espece/…` par ligne rendue (drill-down descendant). Le test
 * E2E `e2e/fiches-especes/registry-table-link-coverage.spec.ts` (Story 8-9)
 * verrouille ce contrat pour les tables du **registre territoire** (STATS_REGISTRY,
 * rendues sur `/territoire/...`). Or `TaxonEspecesTable` est prop-driven PURE —
 * elle ne vit PAS dans STATS_REGISTRY (pas de store, pas de page territoire) et
 * ne peut donc pas être couverte par l'itération E2E territoire.
 *
 * Ce fichier est la **liste paramétrique sœur** côté fiche-taxon : toute nouvelle
 * table fiche-taxon listant des `cd_ref` s'y ajoute, et le test échoue
 * automatiquement si elle est rendue sans `<FicheTaxonLink>` (a[href^="/espece/"])
 * par ligne. L'asymétrie « table → pas de fiche » ne peut pas réapparaître.
 */
import { describe, it, expect } from 'vitest'
import type { ReactElement } from 'react'
import { render } from '@testing-library/react'
import { TaxonEspecesTable } from '../TaxonEspecesTable'
import type { TaxonEspeceItem } from '@/types/fiche-taxon'

const SEED: TaxonEspeceItem[] = [
  { cd_ref: '60630', nom_vern: 'Loutre', nom_valide: 'Lutra lutra', group2_inpn: 'Mammifères', nb_obs: 90, lrCode: 'VU', protege: true, znieff: true },
  { cd_ref: '60585', nom_vern: 'Renard roux', nom_valide: 'Vulpes vulpes', group2_inpn: 'Mammifères', nb_obs: 600, lrCode: 'LC', protege: false, znieff: false },
]

/**
 * Liste paramétrique des tables fiche-taxon listant des `cd_ref`.
 * → Ajouter ici toute future table (le test la couvre automatiquement).
 */
const FICHE_TAXON_CD_REF_TABLES: ReadonlyArray<{ name: string; render: () => ReactElement; rows: number }> = [
  {
    name: 'TaxonEspecesTable',
    rows: SEED.length,
    render: () => <TaxonEspecesTable especes={SEED} total={SEED.length} fromHref="/taxon/famille/10000" />,
  },
]

describe('Couverture paramétrique <FicheTaxonLink> — tables fiche-taxon (AC4)', () => {
  it('garde-fou : au moins une table fiche-taxon est déclarée', () => {
    expect(FICHE_TAXON_CD_REF_TABLES.length).toBeGreaterThan(0)
  })

  for (const entry of FICHE_TAXON_CD_REF_TABLES) {
    it(`Table "${entry.name}" expose <FicheTaxonLink> (a[href^="/espece/"]) par ligne`, () => {
      const { container } = render(entry.render())
      const table = container.querySelector('table') as HTMLElement
      const bodyRows = table.querySelectorAll('tbody tr')
      expect(bodyRows.length).toBe(entry.rows)
      // Chaque ligne de la table desktop DOIT exposer un lien /espece/.
      for (const tr of Array.from(bodyRows)) {
        expect(tr.querySelector('a[href^="/espece/"]')).not.toBeNull()
      }
    })
  }
})
