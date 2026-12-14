// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-11-heritage-fiche` (AC1, AC3, AC8) : les liens fiche de l'accueil
 * portent les filtres hérités. Card (fiche espèce, ses deux liens) et panneau d'un nœud (espèce et
 * supra, taxonomie tronquée au nœud).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { CardEspece } from '../CardEspece'
import PanneauDescription from '../PanneauDescription'
import { parseFicheShareState } from '@/lib/fiches/ficheShareState'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { ActiveNode } from '@/store/slices/types'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

const mesange: EspeceCatalogue = {
  cd_ref: 999,
  nom_valide: 'Parus major',
  nom_vern: 'Mésange charbonnière',
  group1_inpn: 'Oiseaux',
  group2_inpn: 'Oiseaux',
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Aves',
  ordre: 'Passeriformes',
  famille: 'Paridae',
  cd_ref_regne: 100,
  cd_ref_phylum: 200,
  cd_ref_classe: 300,
  cd_ref_ordre: 400,
  cd_ref_famille: 500,
  nb_obs: 1234,
  nb_communes: 50,
  lr_categorie: 'VU',
  lr_portee: 'nationale',
  lr_nb_statuts: 1,
}
const catalogue: EspeceCatalogue[] = [mesange]

/** Accueil filtré sur tous les axes. */
const FROM =
  '/especes?classe=Aves&ordre=Passeriformes&groupe=Oiseaux&lr=nationale:VU&regl=Protection+nationale' +
  '&annee_min=2015&annee_max=2025&mois=5&type_lieu=com&lieu=80001,80002&tri=alphabetique'

/** Paramètres hérités d'un href de fiche (sans `from`). */
function herites(href: string): Record<string, string> {
  const q = new URL(href, 'http://x').searchParams
  q.delete('from')
  return Object.fromEntries(q)
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ description: null }), { status: 200 })))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('card de l’accueil', () => {
  it('le lien fiche et le lien statuts héritent des seuls attributs de l’observation (AC3)', () => {
    render(<CardEspece espece={mesange} onSelect={() => {}} fromHref={FROM} />)
    const attendu = { annee_min: '2015', annee_max: '2025', mois: '5', lieu: '80001,80002', type_lieu: 'com' }
    const fiche = screen.getByRole('link', { name: 'Ouvrir la fiche de Mésange charbonnière' })
    expect(herites(fiche.getAttribute('href')!)).toEqual(attendu)
    const statuts = document.querySelector('a[href*="#statuts-espece"]')!
    expect(herites(statuts.getAttribute('href')!)).toEqual(attendu)
    // La provenance reste l'adresse complète de l'accueil (AC5).
    expect(new URL(fiche.getAttribute('href')!, 'http://x').searchParams.get('from')).toBe(FROM)
  })

  it('accueil nu : lien canonique d’avant la story (AC8)', () => {
    render(<CardEspece espece={mesange} onSelect={() => {}} fromHref="/especes" />)
    expect(screen.getByRole('link', { name: 'Ouvrir la fiche de Mésange charbonnière' })).toHaveAttribute(
      'href',
      '/espece/999?from=%2Fespeces'
    )
  })
})

describe('panneau d’un nœud de l’arbre', () => {
  it('nœud classe : taxonomie tronquée sous le nœud et groupe, ni LR ni réglementaire', () => {
    const node: ActiveNode = { rang: 'classe', cdRef: 300, nom: 'Aves', nbObs: 1234, nbEspeces: 1 }
    render(<PanneauDescription node={node} catalogue={catalogue} fromHref={FROM} />)
    const href = screen.getByRole('link', { name: /Voir la fiche complète/i }).getAttribute('href')!
    expect(href.startsWith('/taxon/classe/300?')).toBe(true)
    const { filters } = parseFicheShareState(new URL(href, 'http://x').searchParams)
    expect(filters.taxo).toEqual(['Passeriformes'])
    expect(filters.taxoCol).toBe('ordre')
    expect(filters.groupe).toEqual(['Oiseaux'])
    expect(filters.listeRouge).toBeUndefined()
    expect(filters.statutReglementaire).toBeUndefined()
    expect(filters.annee).toEqual({ min: 2015, max: 2025 })
  })

  it('nœud espèce : mêmes paramètres que la card', () => {
    const node: ActiveNode = { rang: 'espece', cdRef: 999, nom: 'Mésange charbonnière', espece: mesange }
    render(<PanneauDescription node={node} catalogue={catalogue} fromHref={FROM} />)
    const href = screen.getByRole('link', { name: /Voir la fiche complète/i }).getAttribute('href')!
    expect(Object.keys(herites(href)).sort()).toEqual(['annee_max', 'annee_min', 'lieu', 'mois', 'type_lieu'])
  })
})
