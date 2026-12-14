// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-especes-vue-derivee-du-filtre-2` (C4, AC14 à AC16) : `?open=` n'est plus écrit
 * par personne. Il reste LU, une fois, par la page, pour que les liens partagés depuis 26-11
 * ouvrent encore quelque chose de juste. Ce fichier prouve les deux fonctions pures de cette
 * lecture ; le câblage (une seule fois, après l'isolation d'axe, sans entrée d'historique) est
 * prouvé au niveau de la page.
 *
 * ⚠️ `parseOpenParam` a DÉMÉNAGÉ depuis `useOpenPathUrl.ts` (supprimé) ; ses cas sont repris tels
 * quels. `serializeOpenParam` a disparu avec l'écriture, mais sa garantie BAS-1bis (D8) se
 * TRANSFÈRE à `urlSansOpen` : retirer `open=` doit laisser `preview` présent et UNIQUE.
 */
import { describe, it, expect } from 'vitest'
import { coordDepuisOpenHerite, OPEN_PARAM, parseOpenParam, urlSansOpen } from '../lienOpenHerite'
import type { TaxonDatum } from '../buildTaxoTree'

describe('parseOpenParam : lecture du chemin hérité', () => {
  it('lit un chemin taxonomique complet, séparateurs compris', () => {
    expect(parseOpenParam('?open=Animalia/Insecta/Coleoptera')).toBe('Animalia/Insecta/Coleoptera')
  })

  it('accepte les espaces et accents des noms de taxons (encodés dans l’URL)', () => {
    expect(parseOpenParam('?open=' + encodeURIComponent('Animalia/Inconnu'))).toBe('Animalia/Inconnu')
  })

  it.each(['', '?', '?repr=radial', '?open=', '?open=%20'])('%j ⇒ null (rien à ouvrir)', (s) => {
    expect(parseOpenParam(s)).toBeNull()
  })

  it('rend la valeur TRIMMÉE (code-review 26-11 : un espace recopié ne doit pas tuer le lien)', () => {
    expect(parseOpenParam('?open=%20Animalia')).toBe('Animalia')
  })
})

const ARBRE: TaxonDatum = {
  name: 'Vivant',
  level: 0,
  children: [
    {
      name: 'Animalia',
      level: 1,
      children: [
        {
          name: 'Chordata',
          level: 2,
          children: [
            { name: 'Aves', level: 3, children: [{ name: 'Passeriformes', level: 4, children: [{ name: 'Turdidae', level: 5, value: 1 }] }] },
          ],
        },
        { name: 'Inconnu', level: 2, isUnknown: true, children: [{ name: 'X', level: 3, value: 1 }] },
      ],
    },
    {
      name: 'Plantae',
      level: 1,
      children: [{ name: 'Tracheophyta', level: 2, children: [{ name: 'Aves', level: 3, children: [{ name: 'Zz', level: 4, value: 1 }] }] }],
    },
  ],
}

describe('coordDepuisOpenHerite : chemin ⇒ coordonnée du filtre, ou rien', () => {
  it('AC14 : un chemin qui résout vers un nœud forable rend sa coordonnée', () => {
    expect(coordDepuisOpenHerite(ARBRE, 'Animalia/Chordata/Aves')).toEqual({ kind: 'supra', rang: 'classe', lbNom: 'Aves' })
    expect(coordDepuisOpenHerite(ARBRE, 'Animalia')).toEqual({ kind: 'supra', rang: 'regne', lbNom: 'Animalia' })
  })

  it.each([
    ['chemin périmé', 'Animalia/Chordata/Dinosauria'],
    ['segment vide', 'Animalia//Aves'],
    ['famille (D2)', 'Animalia/Chordata/Aves/Passeriformes/Turdidae'],
    ['« Inconnu »', 'Animalia/Inconnu'],
    ['nœud sans enfant', 'Animalia/Inconnu/X'],
  ])('AC15 : %s ⇒ null', (_cas, chemin) => {
    expect(coordDepuisOpenHerite(ARBRE, chemin)).toBeNull()
  })

  it('arbre absent ⇒ null, jamais un throw', () => {
    expect(coordDepuisOpenHerite(null, 'Animalia')).toBeNull()
  })

  it('homonymie : le segment du règne est lu, la coordonnée désigne le nœud atteint', () => {
    // Un `Aves` sous Plantae (fixture) : le chemin le désigne, la coordonnée n'emporte que
    // `(rang, nom)`. La page résout ensuite par `findDatumChain` (première occurrence), comme les
    // trois représentations : même homonymie, même nœud qu'un double clic.
    expect(coordDepuisOpenHerite(ARBRE, 'Plantae/Tracheophyta/Aves')).toEqual({ kind: 'supra', rang: 'classe', lbNom: 'Aves' })
  })
})

const CHARGE = Buffer.from(
  JSON.stringify({ theme: { accent_color: '#a76528' }, editorial: { footer: 'Et demain? Vraiment..> oui' } })
).toString('base64')
const AVEC = `https://demo.fr/especes?preview=${encodeURIComponent(CHARGE)}`

describe('urlSansOpen : le retrait de `open=` (C4)', () => {
  it('retire le paramètre sans toucher aux autres', () => {
    const u = new URL(urlSansOpen('https://obs.example/especes?repr=radial&open=Animalia%2FInsecta'))
    expect(u.searchParams.has(OPEN_PARAM)).toBe(false)
    expect(u.searchParams.get('repr')).toBe('radial')
  })

  it('retire aussi un `open=` vide', () => {
    expect(new URL(urlSansOpen('https://obs.example/especes?open=')).searchParams.has(OPEN_PARAM)).toBe(false)
  })

  it('⭐ BAS-1bis / D8 (garantie TRANSFÉRÉE de `serializeOpenParam`) : `preview` reste présent et UNIQUE', () => {
    const brut = urlSansOpen(`${AVEC}&open=Animalia`)
    const u = new URL(brut)
    expect(u.searchParams.get('open')).toBeNull()
    expect(u.searchParams.get('preview')).toBe(CHARGE)
    expect(u.searchParams.getAll('preview')).toHaveLength(1)
    expect(brut.split('preview=').length - 1).toBe(1)
  })
})
