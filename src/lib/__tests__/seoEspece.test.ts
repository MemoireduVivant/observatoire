// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  resolveEspeceTitle,
  resolveEspeceSubtitle,
  resolveTitleForAxe,
  resolveSubtitleForAxe,
  qualifierAxe,
} from '@/lib/seoEspece'
import { GENERIC_PRODUCT_NAME } from '@/lib/productIdentity'
import { readFileSync } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const here = path.dirname(fileURLToPath(import.meta.url))

// Bloc SEO territoire minimal pour les tests
const SEO_BASE = {
  title: 'Mon Observatoire',
  subtitle: 'Observatoire naturaliste',
  description: '',
  og_title: '',
  og_description: '',
  og_url: '',
  lang: 'fr',
  robots: 'noindex',
}

describe('resolveEspeceTitle (story 12-4, AC2 — fallback champ par champ)', () => {
  it('retourne seo.espece.title quand présent et non vide', () => {
    expect(
      resolveEspeceTitle({ ...SEO_BASE, espece: { title: 'Catalogue espèces', subtitle: '' } })
    ).toBe('Catalogue espèces')
  })

  it('retombe sur seo.title quand seo.espece.title est absent', () => {
    expect(
      resolveEspeceTitle({ ...SEO_BASE, espece: { title: '', subtitle: '' } })
    ).toBe('Mon Observatoire')
  })

  it('retombe sur seo.title quand seo.espece est absent (config legacy — INV-E)', () => {
    expect(resolveEspeceTitle({ ...SEO_BASE })).toBe('Mon Observatoire')
  })

  it('retourne "" si les deux champs sont vides (les call-sites apposent leur propre défaut)', () => {
    expect(resolveEspeceTitle({ ...SEO_BASE, title: '' })).toBe('')
  })
})

describe('resolveEspeceSubtitle (story 12-4, AC2)', () => {
  it('retourne seo.espece.subtitle quand présent et non vide', () => {
    expect(
      resolveEspeceSubtitle({ ...SEO_BASE, espece: { title: '', subtitle: 'Sous-titre espèces' } })
    ).toBe('Sous-titre espèces')
  })

  it('retombe sur seo.subtitle quand seo.espece.subtitle est vide', () => {
    expect(
      resolveEspeceSubtitle({ ...SEO_BASE, espece: { title: 'E', subtitle: '' } })
    ).toBe('Observatoire naturaliste')
  })

  it('retombe sur seo.subtitle quand seo.espece absent (config legacy — INV-E)', () => {
    expect(resolveEspeceSubtitle({ ...SEO_BASE })).toBe('Observatoire naturaliste')
  })
})

// ════════════════════════════════════════════════════════════════════════════
// backlog-toggle-monde-titre — AC1/AC2/AC5 : résolution par AXE (D1)
// Table de vérité gelée (§Contrat de résolution) :
//   seo.espece présent : axe territoire → seo.title | axe espèce → espece.title || seo.title
//   seo.espece absent  : axe territoire → seo.title | axe espèce → seo.title
// AUCUNE cellule ne contient de générique : le <h1> n'est jamais générique.
// ════════════════════════════════════════════════════════════════════════════

const SEO_DIFFERENCIE = {
  ...SEO_BASE,
  espece: { title: 'Catalogue espèces', subtitle: 'Toute la faune et la flore' },
}

describe('resolveTitleForAxe (AC1 — table de vérité)', () => {
  it('espece présent × axe territoire → seo.title (jamais le titre espèce)', () => {
    expect(resolveTitleForAxe(SEO_DIFFERENCIE, 'territoire')).toBe('Mon Observatoire')
  })

  it('espece présent × axe espèce → seo.espece.title', () => {
    expect(resolveTitleForAxe(SEO_DIFFERENCIE, 'espece')).toBe('Catalogue espèces')
  })

  it('espece absent × axe territoire → seo.title', () => {
    expect(resolveTitleForAxe(SEO_BASE, 'territoire')).toBe('Mon Observatoire')
  })

  it('espece absent × axe espèce → seo.title (fallback partagé)', () => {
    expect(resolveTitleForAxe(SEO_BASE, 'espece')).toBe('Mon Observatoire')
  })

  it('seo.espece.title vidé par l’admin (chaîne vide) → retombe sur seo.title, PAS sur ""', () => {
    // F-dette-1 : c'est exactement le cas que la cascade `??` de especes/page.tsx cassait.
    const vide = { ...SEO_BASE, espece: { title: '', subtitle: '' } }
    expect(resolveTitleForAxe(vide, 'espece')).toBe('Mon Observatoire')
  })

  it('seo.title vide → chaîne vide (le call-site appose le fallback unique)', () => {
    expect(resolveTitleForAxe({ ...SEO_BASE, title: '' }, 'territoire')).toBe('')
    expect(resolveTitleForAxe({ ...SEO_BASE, title: '' }, 'espece')).toBe('')
  })
})

describe('resolveSubtitleForAxe (AC1 — table de vérité)', () => {
  it('espece présent × axe territoire → seo.subtitle', () => {
    expect(resolveSubtitleForAxe(SEO_DIFFERENCIE, 'territoire')).toBe('Observatoire naturaliste')
  })

  it('espece présent × axe espèce → seo.espece.subtitle', () => {
    expect(resolveSubtitleForAxe(SEO_DIFFERENCIE, 'espece')).toBe('Toute la faune et la flore')
  })

  it('espece absent → seo.subtitle sur les deux axes', () => {
    expect(resolveSubtitleForAxe(SEO_BASE, 'territoire')).toBe('Observatoire naturaliste')
    expect(resolveSubtitleForAxe(SEO_BASE, 'espece')).toBe('Observatoire naturaliste')
  })

  it('seo.espece.subtitle vidé par l’admin → retombe sur seo.subtitle', () => {
    const vide = { ...SEO_BASE, espece: { title: 'E', subtitle: '' } }
    expect(resolveSubtitleForAxe(vide, 'espece')).toBe('Observatoire naturaliste')
  })

  it('seo.subtitle vide → chaîne vide', () => {
    expect(resolveSubtitleForAxe({ ...SEO_BASE, subtitle: '' }, 'territoire')).toBe('')
  })
})

describe('qualifierAxe (AC2 — structurellement incapable d’écraser une valeur tenant)', () => {
  it('rend la paire symétrique gelée (D8)', () => {
    expect(qualifierAxe('espece')).toBe('Par espèce')
    expect(qualifierAxe('territoire')).toBe('Par territoire')
  })

  it('ne prend pas `seo` en paramètre — vérifié sur la SIGNATURE, pas sur l’arité', () => {
    // ⚠️ `Function.length` ne mord pas : il ignore les paramètres optionnels et le
    // rest, donc `qualifierAxe(axe, seo?)` rendrait toujours `1` — précisément la
    // régression que cette garde prétend interdire. On lit la signature réelle.
    const src = readFileSync(path.resolve(here, '../seoEspece.ts'), 'utf-8')
    const signature = src.match(/export function qualifierAxe\(([^)]*)\)/)?.[1]
    expect(signature).toBeDefined()
    expect(signature).not.toMatch(/seo/i)
    expect(signature).not.toMatch(/,/)
  })
})

describe('fallback unique (AC3 — F-dette-2)', () => {
  it('la constante partagée vaut le littéral historique', () => {
    expect(GENERIC_PRODUCT_NAME).toBe('Mon Observatoire')
  })

  it('aucun des 5 call-sites recensés ne réimplémente le littéral en dur', () => {
    // ⚠️ Une assertion sur la VALEUR de la constante ne mord pas : un 6ᵉ
    // `'Mon Observatoire'` hardcodé demain ne ferait rougir personne. C'est
    // l'ABSENCE du littéral aux call-sites qui est le contrat d'AC3.
    const racine = path.resolve(here, '../..')
    const callSites = [
      'app/layout.tsx',
      'app/especes/page.tsx',
      'app/espece/[cd_ref]/page.tsx',
      'app/taxon/[rang]/[id]/page.tsx',
      'components/admin/AdminSidebar.tsx',
    ]
    for (const f of callSites) {
      const src = readFileSync(path.resolve(racine, f), 'utf-8')
      expect(src, `${f} doit importer GENERIC_PRODUCT_NAME`).toContain('GENERIC_PRODUCT_NAME')
      expect(src, `${f} ne doit plus porter le littéral`).not.toMatch(
        /['"`](Mon )?Observatoire['"`]/,
      )
    }
  })
})

describe('titres composés d’espaces (fallback ultime réellement atteint)', () => {
  // `' '` est truthy : une cascade `||` nue le laisse passer et le call-site
  // n'appose JAMAIS `GENERIC_PRODUCT_NAME` ⇒ `<h1>` et `<title>` visuellement
  // vides, en silence, pour un tenant qui a juste saisi une espace.
  it('titre blanc → chaîne vide, sur les deux axes', () => {
    expect(resolveTitleForAxe({ ...SEO_BASE, title: '   ' }, 'territoire')).toBe('')
    expect(
      resolveTitleForAxe({ ...SEO_BASE, title: '   ', espece: { title: '  ', subtitle: '' } }, 'espece'),
    ).toBe('')
  })

  it('sous-titre blanc → chaîne vide', () => {
    expect(resolveSubtitleForAxe({ ...SEO_BASE, subtitle: ' ' }, 'territoire')).toBe('')
  })

  it('titre entouré d’espaces → trimmé (sinon D7 juge « différenciés » deux titres identiques)', () => {
    expect(resolveTitleForAxe({ ...SEO_BASE, title: ' Mon Obs ' }, 'territoire')).toBe('Mon Obs')
  })

  it('un titre espèce blanc retombe sur le jeu partagé', () => {
    expect(
      resolveTitleForAxe({ ...SEO_BASE, title: 'Partagé', espece: { title: '   ', subtitle: '' } }, 'espece'),
    ).toBe('Partagé')
  })
})
