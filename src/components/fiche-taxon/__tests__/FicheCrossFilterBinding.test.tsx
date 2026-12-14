// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — renderer de la FAMILLE ANALYTIQUE espèce, piloté par statsOrder
 * (prep-postEpic15-3 — AC5 / C5, ex-15-10a CS1).
 *
 * Vérifie : décomposition statsOrder-driven (1 visu par clé), câblage
 * `onFilterEvent → applyFilterEvent` (jamais `setFilter`), interactivité gatée par
 * `filterable`, carte + statut LR relocalisés rendus dans la zone analytique, placeholder D4
 * quand `statsOrder` est vide. Les charts Nivo + la carte sont MOCKÉS (rendu testé ailleurs).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('../sections/EspeceKpiCards', () => ({
  default: ({ values }: { values: { nb_obs: number } }) => (
    <div data-testid="cap-kpi" data-nb-obs={values.nb_obs} />
  ),
}))
vi.mock('../sections/EspeceMapClientLoader', () => ({
  default: (props: { cdRef: number; urlMap?: string }) => (
    <div data-testid="cap-map" data-cd-ref={props.cdRef} data-url-map={props.urlMap ?? ''} />
  ),
}))
// ⚠️ Le mock portait sur `EspeceStatutsBar` (`../sections/EspeceIdentite`) jusqu'au retrait de
// l'encart consolidé, le 2026-08-06. L'organe statut de la fiche espèce est désormais
// `BlocStatutsEspece` — le testid `cap-statuts` est conservé : c'est le RÔLE qui est testé
// (« un seul organe statut »), pas le composant qui l'occupe.
vi.mock('../sections/BlocStatutsEspece', () => {
  const Bloc = ({ statuts }: { statuts: unknown[] }) => (
    <div data-testid="cap-statuts" data-count={statuts.length} />
  )
  return { BlocStatutsEspece: Bloc, default: Bloc }
})

import FicheCrossFilterBinding from '../FicheCrossFilterBinding'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { useFicheStore } from '@/store/FicheStoreProvider'
import type { TerritoireBreakdownRow } from '@/lib/fiches/territoiresQuery'
import type { EspeceStatsPayload, EspeceStatutBdc } from '@/types/fiche-espece'
import { affichageFicheDeTest } from '@/test/dispositifFixture'

const ROWS: TerritoireBreakdownRow[] = [
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Antrain', an_obs: 2020, mois_obs: 6, nb_obs: 8 },
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Antrain', an_obs: 2021, mois_obs: 3, nb_obs: 4 },
  { type_territoire: 'com', code_zone: '80022', nom_zone: 'Amiens', an_obs: 2020, mois_obs: 6, nb_obs: 30 },
]

const STATS: EspeceStatsPayload = {
  kpi: { nb_obs: 100, nb_communes: 2, an_min: 2010, an_max: 2025 },
  pheno: [{ mois_obs: 5, nb_obs: 100 }],
}

const STATUTS: EspeceStatutBdc[] = [
  { cd_type_statut: 'LRN', code_statut: 'VU', label_statut: 'VU', cd_sig: null, lb_type_statut: 'Liste Rouge nationale', regroupement_type: 'Liste rouge' },
]

const LEGACY_ORDER = ['fiche.kpi', 'fiche.map', 'fiche.statutsDetail']
const LEGACY_VISIBLE = Object.fromEntries(LEGACY_ORDER.map((k) => [k, true]))

function renderBinding(opts: { filterable?: boolean; statuts?: EspeceStatutBdc[] } = {}) {
  return render(
    <FicheStoreProvider ordreFiche={[]} context="espece" rows={ROWS} statsOrder={LEGACY_ORDER} visibleStats={LEGACY_VISIBLE}>
      <FicheCrossFilterBinding affichage={affichageFicheDeTest('espece')}
        stats={STATS}
        filterable={opts.filterable ?? true}
        cdRefNum={60630}
        nomVern="Loutre"
        lbNom="Lutra lutra"
        statuts={opts.statuts ?? STATUTS}
      />
    </FicheStoreProvider>,
  )
}

describe('FicheCrossFilterBinding — rendu analytique statsOrder-driven (AC5)', () => {
  it('rend une visu par clé de statsOrder (kpi + carte + détail des statuts)', () => {
    renderBinding()
    expect(screen.getByTestId('cap-kpi')).toBeInTheDocument()
    // Carte = région autonome conservée (verrouillée E2E).
    expect(screen.getByRole('region', { name: "Section Carte d'occurrence" })).toBeInTheDocument()
    expect(screen.getByTestId('cap-map')).toHaveAttribute('data-cd-ref', '60630')
    // Détail des statuts — seul organe statut depuis le retrait du badge (2026-08-06).
    expect(screen.getByTestId('cap-statuts')).toHaveAttribute('data-count', '1')
  })

  it('organe statut absent quand aucun statut (chip présent mais bloc vide — V1)', () => {
    renderBinding({ statuts: [] })
    expect(screen.queryByTestId('cap-statuts')).not.toBeInTheDocument()
    // les autres visus restent rendues
    expect(screen.getByTestId('cap-kpi')).toBeInTheDocument()
  })

  it("placeholder D4 quand statsOrder est vidé par l'utilisateur (Tout effacer)", () => {
    function Vider() {
      const clearStats = useFicheStore((s) => s.clearStats)
      React.useEffect(() => clearStats(), [clearStats])
      return null
    }
    render(
      <FicheStoreProvider ordreFiche={[]} context="espece" rows={ROWS}>
        <Vider />
        <FicheCrossFilterBinding affichage={affichageFicheDeTest('espece')}
          stats={STATS}
          filterable
          cdRefNum={60630}
          nomVern="Loutre"
          lbNom="Lutra lutra"
          statuts={STATUTS}
        />
      </FicheStoreProvider>,
    )
    expect(screen.getByText(/Aucune statistique affichée/i)).toBeInTheDocument()
    expect(screen.queryByTestId('cap-kpi')).not.toBeInTheDocument()
  })
})

describe('FicheCrossFilterBinding — anti-fuite graphe statut sur espèce (16-9 AC3)', () => {
  // Lit la SOURCE (commentaires retirés) pour prouver que le binding ESPÈCE n'énumère
  // JAMAIS les formes « graphe de distribution » statut comme case rendable. La capability
  // `availableContexts` taxon-only de ces clés est posée par 16-4 ; ici on verrouille le
  // versant binding espèce = `fiche.statutsDetail` (BlocStatutsEspece) est l'UNIQUE
  // représentant statut côté espèce. C'était `fiche.statutLr` (A.5/A.13) jusqu'au 2026-08-06 ;
  // le badge est parti, l'exclusivité qu'il incarnait reste, portée par son ancien détail.
  async function readSrc(file: string) {
    const fs = await import('fs')
    const path = await import('path')
    const url = await import('url')
    const here = path.dirname(url.fileURLToPath(import.meta.url))
    const src = fs.readFileSync(path.join(here, '..', file), 'utf8')
    // Retire blocs /* */ et lignes // — les commentaires citent ces clés (frontière documentée).
    return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
  }

  it('le binding espèce n\'a AUCUN case `listesRouges` / `statutsReglementaires` (graphe = taxon-only)', async () => {
    const codeOnly = await readSrc('FicheCrossFilterBinding.tsx')
    expect(codeOnly).not.toMatch(/case\s+['"]listesRouges['"]/)
    expect(codeOnly).not.toMatch(/case\s+['"]statutsReglementaires['"]/)
    // Le SEUL organe statut espèce est le détail des statuts.
    expect(codeOnly).toMatch(/case\s+['"]fiche\.statutsDetail['"]/)
    // ⛔ Et le badge consolidé retiré le 2026-08-06 n'a PAS de case qui repousse.
    expect(codeOnly).not.toMatch(/case\s+['"]fiche\.statutLr['"]/)
  })

  it('FRONTIÈRE documentée : ces formes graphe vivent dans le binding TAXON (pas espèce)', async () => {
    const taxonCode = await readSrc('FicheTaxonCrossFilterBinding.tsx')
    expect(taxonCode).toMatch(/case\s+['"]listesRouges['"]/)
    expect(taxonCode).toMatch(/case\s+['"]statutsReglementaires['"]/)
    // Symétrie : l'organe statut espèce, lui, est ABSENT du binding taxon.
    expect(taxonCode).not.toMatch(/case\s+['"]fiche\.statutsDetail['"]/)
  })

  it('rendu espèce : UN seul organe statut (le détail), pas de second bloc', () => {
    renderBinding({
      statuts: [
        { cd_type_statut: 'LRN', code_statut: 'VU', label_statut: 'VU', cd_sig: null, lb_type_statut: 'Liste Rouge nationale', regroupement_type: 'Liste rouge' },
        { cd_type_statut: 'PN', code_statut: 'Art. 2', label_statut: 'Protégée', cd_sig: null, lb_type_statut: 'Protection nationale', regroupement_type: 'Protection' },
      ],
    })
    // Exactement un organe statut rendu (BlocStatutsEspece mocké = `cap-statuts`).
    expect(screen.getAllByTestId('cap-statuts')).toHaveLength(1)
  })

  it('n\'importe JAMAIS le singleton territoire ni setFilter', async () => {
    const fs = await import('fs')
    const path = await import('path')
    const url = await import('url')
    const here = path.dirname(url.fileURLToPath(import.meta.url))
    const src = fs.readFileSync(path.join(here, '..', 'FicheCrossFilterBinding.tsx'), 'utf8')
    const importLines = src.split('\n').filter((l) => /^import\b/.test(l)).join('\n')
    expect(importLines).not.toMatch(/useAppStore|store\/slices/)
    const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
    expect(codeOnly).not.toMatch(/\bsetFilter\b/)
  })
})
