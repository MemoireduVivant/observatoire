// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * backlog-filtre-taxo-unifie-territoire : GARDES STATIQUES du champ « Groupe taxonomique ».
 *
 * Les preuves de comportement vivent dans `rechercheTaxonUnifiee.test.ts` (noyau) et
 * `RechercheTaxonUnifiee.filterBar.test.tsx` (vrai store, parité d'URL). Ce fichier ferme les
 * portes qu'aucun rendu ne verrait :
 *
 * - **G5** : aucune requête. Les suggestions viennent des listes `available*` déjà en mémoire ;
 *   la page est à ~115 requêtes en cascade, on n'en ajoute pas une.
 * - **G6** : le champ est une SAISIE. Il n'écrit que par `applyFilterEvent`, dans le `stateKey`
 *   résolu par `stateKeyTaxoUnifie` ; aucune septième clé de store (`selectedTaxonUnifie`) ne
 *   doit naître : liens partagés, « Tout effacer », exports et PDF énumèrent des clés et
 *   l'ignoreraient sans un bruit.
 * - **G7** : le territoire et l'accueil Espèce, pas la fiche. La fiche est intouchée, divergence
 *   ASSUMÉE : ne pas « harmoniser ». L'accueil Espèce a reçu l'ENTRÉE admin
 *   (backlog-filtres-especes-2, F5/F10), éteinte par défaut, puis son interface
 *   (backlog-filtres-especes-4, AC2) : le MÊME composant, alimenté par le catalogue, et la même
 *   écriture par `applyFilterEvent` (G6 vaut pour ses deux monteurs).
 *
 * Valve : `taxo-unifie-exempt: <raison>` sur la ligne fautive.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'
import { ARBRE_FILTER_KEYS, FICHE_FILTER_KEYS, ARBRE_FILTER_REGISTRY, FICHE_FILTER_REGISTRY } from '../filterConfig'

const SRC = path.join(__dirname, '..', '..')
const VALVE = /taxo-unifie-exempt:\s*\S/
const lire = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8')
const code = (rel: string) => stripComments(lire(rel))

/** Lignes de code qui matchent (commentaires blanchis), valve lue sur la ligne brute. */
function lignes(rel: string, motif: RegExp): string[] {
  const brutes = lire(rel).split('\n')
  return code(rel).split('\n').flatMap((l, i) => (motif.test(l) && !VALVE.test(brutes[i]) ? [`${rel}:${i + 1}  ${brutes[i].trim()}`] : []))
}

function fichiersSource(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules' || e.name === 'test') continue
      fichiersSource(p, acc)
    } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) acc.push(path.relative(SRC, p))
  }
  return acc
}

const COMPOSANT = 'components/RechercheTaxonUnifiee.tsx'
const NOYAU = 'lib/filters/rechercheTaxonUnifiee.ts'
const BARRE = 'components/FilterBar.tsx'
const ACCUEIL = 'components/especes/FiltresTaxoDropdowns.tsx'

describe('G5 : aucune requête ajoutée', () => {
  const RESEAU = /\bfetch\s*\(|\bsendBeacon\s*\(|\bXMLHttpRequest\b|\bEventSource\b|\bcsvLoader\b|['"`]\/api\//

  it('le motif mord (auto-test)', () => {
    expect(RESEAU.test("const r = await fetch('/x')")).toBe(true)
    expect(RESEAU.test("loadX('/api/choropleth/suggestions')")).toBe(true)
    expect(RESEAU.test('const index = construireIndexTaxoUnifie(especes, disponibles)')).toBe(false)
  })

  it.each([COMPOSANT, NOYAU, BARRE, ACCUEIL])('%s ne parle pas au réseau', (rel) => {
    expect(lignes(rel, RESEAU)).toEqual([])
  })
})

describe('G6 : une saisie, jamais un état', () => {
  it('le composant ne touche pas au store : il ne fait que remonter (cle, valeur)', () => {
    const src = code(COMPOSANT)
    expect(src).not.toMatch(/\buseAppStore\b|@\/store\/|from\s+['"][^'"]*\/store(?:\/|['"])/)
    expect(src).not.toMatch(/\b(?:setFilter|removeFilter|applyFilterEvent|clearFilters)\b/)
  })

  it('la barre écrit par applyFilterEvent, sur le stateKey résolu par le registre', () => {
    const src = code(BARRE)
    const debut = src.indexOf("case 'taxon_unifie':")
    expect(debut).toBeGreaterThan(-1)
    const bloc = src.slice(debut, src.indexOf('case ', debut + 10))
    expect(bloc).toMatch(/applyFilterEvent\(\s*\{\s*filterKey:\s*stateKeyTaxoUnifie\(\s*cle\s*\)/)
    expect(bloc).not.toMatch(/\bsetFilter\s*\(/)
  })

  it('l’accueil Espèce écrit de même : applyFilterEvent, sur le stateKey résolu par le registre', () => {
    const src = code(ACCUEIL)
    const debut = src.indexOf('<RechercheTaxonUnifiee')
    expect(debut).toBeGreaterThan(-1)
    const bloc = src.slice(debut, src.indexOf('/>', debut))
    expect(bloc).toMatch(/onToggle=\{\(cle,\s*valeur\)\s*=>\s*poser\(\s*stateKeyTaxoUnifie\(\s*cle\s*\)/)
    // `poser` est le seul chemin d'écriture du fichier, et il passe par applyFilterEvent.
    expect(src).toMatch(/applyFilterEvent\(\s*\{\s*filterKey,\s*value,\s*source\s*\}\s*\)/)
    expect(src).not.toMatch(/\bsetFilter\s*\(/)
  })

  it('le stateKey vient du registre, jamais d’une table recopiée dans le noyau', () => {
    const src = code(NOYAU)
    expect(src).not.toMatch(/['"]selected(?:Group2|Regne|Phylum|Classe|Ordre|Famille)['"]/)
    expect(src).toMatch(/getFilterByKey\(\s*cle\s*\)\?\.stateKey/)
  })

  it('aucune septième clé de store « taxon unifié » dans `src/**`', () => {
    const SEPTIEME = /\bselectedTaxo(?:n)?Unifi/
    expect(SEPTIEME.test('filters.selectedTaxonUnifie')).toBe(true)
    const fautes = fichiersSource(SRC).flatMap((rel) => lignes(rel, SEPTIEME))
    expect(fautes).toEqual([])
  })
})

describe('G7 : le territoire et l’accueil Espèce, jamais la fiche (AC14)', () => {
  it('aucun membre ajouté au registre de la fiche', () => {
    expect(FICHE_FILTER_KEYS as readonly string[]).not.toContain('taxon_unifie')
    expect(FICHE_FILTER_REGISTRY.map((f) => f.key)).not.toContain('taxon_unifie')
  })

  it('accueil Espèce (backlog-filtres-especes-2) : une entrée admin, éteinte par défaut', () => {
    expect(ARBRE_FILTER_KEYS as readonly string[]).toContain('taxon_unifie')
    expect(ARBRE_FILTER_REGISTRY.find((f) => f.key === 'taxon_unifie')?.defaultEnabled).toBe(false)
  })

  it('le composant n’est monté que par la barre territoire et le panneau de l’accueil Espèce', () => {
    const IMPORT = /from\s+['"][^'"]*RechercheTaxonUnifiee['"]/
    const monteurs = fichiersSource(SRC).filter((rel) => rel !== COMPOSANT && IMPORT.test(code(rel)))
    expect(monteurs.sort()).toEqual([BARRE, ACCUEIL].sort())
  })
})
