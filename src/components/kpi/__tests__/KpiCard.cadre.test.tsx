// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde d'AC7 (story `backlog-mobile-5-kpi-fiches`) : le variant `'cadre'` n'a PAS bougé.
 *
 * ⚠️ La story repeint le variant `'fiche'` (échelle, icônes 16 px, rangée qui se réorganise,
 * `data-kpi-valeur`). Le cadre 2 de `/especes?repr=table` partage le même composant et la même
 * table ; une classe glissée du mauvais côté le repeindrait sans qu'aucun test de libellé ne
 * rougisse. Il appartient aux stories 1 et 2 de la série, pas à celle-ci.
 *
 * Les deux instantanés ont été ÉCRITS PAR LE CODE D'AVANT LA STORY (commit `e706ee84`, qui ne
 * fait que déplacer le composant), puis la peinture a changé : ils comparent donc l'après à
 * l'avant, pas l'après à lui-même. ⛔ Ne pas les régénérer avec `-u` pour faire passer un diff
 * de ce fichier : un changement du cadre se décide dans sa propre story, qui les régénère en
 * connaissance de cause.
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import EspeceKpiCards, { TaxonKpiCards } from '@/components/fiche-taxon/sections/EspeceKpiCards'
import { resolveProvenance } from '@/lib/provenance'

const ESPECE_KPI = { nb_obs: 102160, nb_communes: 3708, an_min: 2000, an_max: 2026 }
const TAXON_KPI = { nb_obs: 1234567, nb_especes: 604, an_min: 1950, an_max: 2026, nb_zones: 87 }

describe('KpiCard — le variant `cadre` est intact (AC7)', () => {
  it('EspeceKpiCards en `cadre` : HTML identique à l’avant-story', async () => {
    const html = render(<EspeceKpiCards values={ESPECE_KPI} variant="cadre" />).container.innerHTML
    await expect(html).toMatchFileSnapshot('./__snapshots__/cadre-espece-avant-mobile-5.html')
  })

  it('TaxonKpiCards en `cadre`, avec sous-libellé : HTML identique à l’avant-story', async () => {
    const html = render(
      <TaxonKpiCards
        values={TAXON_KPI}
        variant="cadre"
        provenance={resolveProvenance({ source: 'GBIF', qualificatif_especes: 'tous règnes' })}
      />,
    ).container.innerHTML
    await expect(html).toMatchFileSnapshot('./__snapshots__/cadre-taxon-avant-mobile-5.html')
  })
})
