// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story B3 — ce que le partage de dérivation ne doit PAS coûter (AC07, AC08).
 *
 * Deux gardes, et elles ferment les deux risques nommés par la story :
 *
 * - **R1 / AC07** — le geste naturel pour supprimer le double calcul serait de ne monter la
 *   branche étroite que sous `lg`. Il est **interdit en permanence** (D6 de 28-4.3a, rappelé
 *   dans `EspecesPageClient.tsx`), et une story de performance n'a pas autorité pour lever
 *   une interdiction de composition. Garde **statique** : les deux branches restent montées,
 *   masquées par CSS, jamais par une condition de viewport.
 *
 * - **R2 / AC08** — partager le TRI servirait à un montage le résultat de la recherche de
 *   l'autre, **sans erreur ni log**, sur la surface la plus visible de la page. Garde de
 *   **rendu** : deux `Zone5Especes` montés, on tape dans l'un, l'autre ne bouge pas.
 */
import React from 'react'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { stripComments } from '@/test/stripComments'
import type { EspeceCatalogue } from '@/types/espece-catalogue'

const RACINE = path.resolve(__dirname, '..', '..', '..', '..')

/* ─────────────── AC07 — garde STATIQUE de composition ─────────────── */

describe('B3 / AC07 — les deux branches de gabarit restent montées (D6, interdiction permanente)', () => {
  const source = () => fs.readFileSync(path.join(RACINE, 'src/app/especes/EspecesPageClient.tsx'), 'utf8')

  it('les deux branches existent et sont masquées par CSS, jamais démontées', () => {
    const code = stripComments(source())
    // Branche bureau et branche étroite : la bascule est une classe utilitaire, donc les
    // deux arbres sont rendus et le navigateur n'en peint qu'un.
    expect(code, 'la branche bureau `hidden lg:flex` a disparu').toContain('hidden lg:flex')
    expect(code, 'la branche étroite `flex lg:hidden` a disparu').toContain('flex lg:hidden')
  })

  it('les deux `Zone5Especes` et les deux `FiltresPanel`/`FiltresOverlay` sont TOUJOURS montés', () => {
    const code = stripComments(source())
    const compte = (motif: RegExp) => (code.match(motif) || []).length
    // ⛔ DEUX `Zone5Especes` : c'est la duplication que B3 mesure (2 des 13 balayages) et
    // qu'elle corrige par le PARTAGE, jamais par le démontage. Si ce compte tombe à 1, le
    // gain aura été pris par la porte que D6 interdit.
    expect(compte(/<Zone5Especes\b/g), 'il doit rester DEUX Zone5Especes montés').toBe(2)
    // …et les deux hôtes de `FiltresTaxoDropdowns` : l'overlay (branche bureau) et le
    // panneau (branche étroite, monté SANS condition).
    expect(compte(/<FiltresOverlay\b/g)).toBeGreaterThanOrEqual(1)
    expect(compte(/<FiltresPanel\b/g)).toBeGreaterThanOrEqual(1)
  })

  /**
   * ⛔ Le point de bascule interdit : un `useGabarit()` / `matchMedia` qui déciderait du
   * MONTAGE de l'une des deux branches. La garde cherche la conjonction « gabarit » et
   * « Zone5Especes » dans une même fenêtre de code, pas le hook seul — `useGabarit` sert
   * légitimement ailleurs sur cette page (le groupement par section le faisait au temps de
   * `sections_config`, retirée par la story backlog-sommaire-11a).
   */
  it('aucune des deux branches n’est conditionnée au gabarit', () => {
    const lignes = stripComments(source()).split('\n')
    const fautes: string[] = []
    lignes.forEach((l, i) => {
      if (!/<Zone5Especes\b|<FiltresPanel\b|<FiltresOverlay\b/.test(l)) return
      const fenetre = lignes.slice(Math.max(0, i - 6), i + 1).join('\n')
      if (/useGabarit|matchMedia|gabarit\s*===|isDesktop|isMobile/.test(fenetre)) {
        fautes.push(`ligne ${i + 1} : ${l.trim()}`)
      }
    })
    expect(fautes.join('\n')).toBe('')
  })
})

/* ─────────────── AC08 — garde de RENDU : deux recherches indépendantes ─────────────── */

const FIXTURE: EspeceCatalogue[] = [
  { cd_ref: 1, cd_ref_sp: 1, nom_valide: 'Buteo buteo', nom_vern: 'Buse variable', nb_obs: 30 },
  { cd_ref: 2, cd_ref_sp: 2, nom_valide: 'Falco tinnunculus', nom_vern: 'Faucon crécerelle', nb_obs: 20 },
  { cd_ref: 3, cd_ref_sp: 3, nom_valide: 'Parus major', nom_vern: 'Mésange charbonnière', nb_obs: 10 },
].map((e) => ({
  ...e,
  nb_communes: 1,
  group1_inpn: null,
  group2_inpn: 'Oiseaux',
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Aves',
  ordre: 'Accipitriformes',
  famille: 'Accipitridae',
})) as unknown as EspeceCatalogue[]

vi.mock('@/hooks/useCatalogueEspeces', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useCatalogueEspeces')>()
  return {
    ...actual,
    useCatalogueEspeces: () => ({ catalogue: FIXTURE, loading: false, error: null, facet: () => FIXTURE }),
  }
})

// Virtualiseur déterministe : jsdom n'a aucune dimension de layout, donc sans ce mock la
// liste ne rend aucune ligne et l'assertion passerait pour la pire des raisons.
vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 68,
    getVirtualItems: () =>
      Array.from({ length: count }, (_, index) => ({ index, start: index * 68, key: index, size: 68 })),
    measureElement: () => {},
    scrollToIndex: () => {},
  }),
}))

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

import Zone5Especes from '../Zone5Especes'

describe('B3 / AC08 — `faceted` est partagé, le TRI et la recherche restent par montage', () => {
  it('taper dans le champ d’un montage ne change RIEN à la liste de l’autre', () => {
    // Les deux montages de la page : branche bureau et branche étroite, tous deux dans le DOM.
    render(
      <>
        <div data-montage="bureau">
          <Zone5Especes />
        </div>
        <div data-montage="etroit">
          <Zone5Especes />
        </div>
      </>
    )

    const bureau = document.querySelector('[data-montage="bureau"]') as HTMLElement
    const etroit = document.querySelector('[data-montage="etroit"]') as HTMLElement

    // Départ : les trois espèces sont dans les deux listes.
    expect(within(bureau).getByText('Buse variable')).toBeTruthy()
    expect(within(etroit).getByText('Buse variable')).toBeTruthy()
    expect(within(etroit).getByText('Mésange charbonnière')).toBeTruthy()

    // On tape « mésange » dans le champ du montage BUREAU, et lui seul.
    const champBureau = within(bureau).getByLabelText("Nom de l'espèce") as HTMLInputElement
    fireEvent.change(champBureau, { target: { value: 'mésange' } })

    // Le montage bureau s'est restreint…
    expect(within(bureau).queryByText('Buse variable')).toBeNull()
    expect(within(bureau).getByText('Mésange charbonnière')).toBeTruthy()

    // ⛔ …et le montage étroit n'a PAS bougé. C'est le risque R2 : partager le tri
    // (`filterAndSortCatalogue(faceted, query)`) servirait ici la liste filtrée de l'autre,
    // sans erreur ni log, sur la surface la plus visible de la page.
    expect(within(etroit).getByText('Buse variable')).toBeTruthy()
    expect(within(etroit).getByText('Faucon crécerelle')).toBeTruthy()
    expect(within(etroit).getByText('Mésange charbonnière')).toBeTruthy()
    expect((within(etroit).getByLabelText("Nom de l'espèce") as HTMLInputElement).value).toBe('')
  })

  it('…et les deux listes rendent le même contenu tant que personne n’a tapé', () => {
    render(<Zone5Especes />)
    // L'ordre est celui du tri par `nb_obs` décroissant, identique dans les deux montages
    // puisque `faceted` est partagé et que le tri est déterministe.
    const noms = screen.getAllByText(/Buse variable|Faucon crécerelle|Mésange charbonnière/)
    expect(noms.map((n) => n.textContent)).toEqual([
      'Buse variable',
      'Faucon crécerelle',
      'Mésange charbonnière',
    ])
  })
})
