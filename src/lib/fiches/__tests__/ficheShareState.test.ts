// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests T1 (Epic 17, story 17-7) — sérialiseur + parseur d'état fiche.
 *
 * Couvre : round-trip (état complet), bornage/malformés (lien forgé, AC-7.14),
 * anti-vide A5 (`?taxo=` vide → défaut), état vide → URL nue (AC-7.1), et la
 * garde de FOYER UNIQUE (zéro import de `urlUtils.ts` territoire, AC-7.4 / D-DURC.3).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'
import {
  serializeFicheShareState,
  parseFicheShareState,
  isFicheShareSearchEmpty,
  buildFicheRestoreOptions,
  reconcileStatsOrder,
} from '../ficheShareState'
import type { FicheFilterState } from '../types'
import { MAX_CODES_LIEU } from '@/lib/especes/filtresAccueilUrl'

const EMPTY: FicheFilterState = {
  temporal: null,
  geographic: null,
  annee: null,
  selectedAnnees: [],
  taxo: null,
  listeRouge: null,
  statutReglementaire: null,
}

describe('serializeFicheShareState — état → URLSearchParams (AC-7.1)', () => {
  it('état vide ⇒ URLSearchParams VIDE (URL canonique nue, non-régression stateless V1)', () => {
    expect(serializeFicheShareState(EMPTY, []).toString()).toBe('')
  })

  it('encode TOUS les axes + l’ordre des stats', () => {
    const filters: FicheFilterState = {
      temporal: [5, 6],
      geographic: ['80021', '80004'],
      annee: { min: 2010, max: 2020 },
      selectedAnnees: [2018, 2019],
      taxo: ['Vulpes vulpes'],
      listeRouge: ['CR', 'VU'],
      statutReglementaire: ['protege'],
    }
    const sp = serializeFicheShareState(filters, ['phenologie', 'fiche.kpi'])
    expect(sp.get('mois')).toBe('5,6')
    expect(sp.get('annee_min')).toBe('2010')
    expect(sp.get('annee_max')).toBe('2020')
    expect(sp.get('annees')).toBe('2018,2019')
    expect(sp.get('lieu')).toBe('80021,80004')
    expect(sp.get('taxo')).toBe('Vulpes vulpes')
    expect(sp.get('lr')).toBe('CR,VU')
    expect(sp.get('regl')).toBe('protege')
    expect(sp.get('stats')).toBe('phenologie,fiche.kpi')
  })

  it('axe scalaire (temporal/geographic mono) encodé sans crochet de tableau', () => {
    const sp = serializeFicheShareState({ ...EMPTY, temporal: 7, geographic: '80021' })
    expect(sp.get('mois')).toBe('7')
    expect(sp.get('lieu')).toBe('80021')
  })
})

describe('parseFicheShareState — URLSearchParams → état (AC-7.2)', () => {
  it('omet les axes absents (Partial sans clés undefined)', () => {
    const { filters, statsOrder } = parseFicheShareState('')
    expect(filters).toEqual({})
    expect(statsOrder).toEqual([])
  })

  it('restaure temporal scalaire (1 mois) et tableau (≥2 mois)', () => {
    expect(parseFicheShareState('mois=5').filters.temporal).toBe(5)
    expect(parseFicheShareState('mois=5,6').filters.temporal).toEqual([5, 6])
  })

  it('restaure la borne année + le set selectedAnnees', () => {
    const { filters } = parseFicheShareState('annee_min=2010&annee_max=2020&annees=2018,2019')
    expect(filters.annee).toEqual({ min: 2010, max: 2020 })
    expect(filters.selectedAnnees).toEqual([2018, 2019])
  })

  it('restaure lieu (scalaire/tableau), taxo (array 1-élément), lr/regl (tableaux)', () => {
    expect(parseFicheShareState('lieu=80021').filters.geographic).toBe('80021')
    // Story comptage 3 (AC25) — un lien FORGÉ à deux lieux est ramené à son PREMIER code : la fiche
    // ne somme jamais deux zones (une observation à cheval y compterait deux fois).
    expect(parseFicheShareState('lieu=80021,80004').filters.geographic).toBe('80021')
    expect(parseFicheShareState('taxo=Vulpes vulpes').filters.taxo).toEqual(['Vulpes vulpes'])
    expect(parseFicheShareState('lr=CR,VU').filters.listeRouge).toEqual(['CR', 'VU'])
    expect(parseFicheShareState('regl=protege,znieff').filters.statutReglementaire).toEqual(['protege', 'znieff'])
  })

  it('restaure l’ordre des stats (?stats=)', () => {
    expect(parseFicheShareState('stats=phenologie,fiche.kpi').statsOrder).toEqual(['phenologie', 'fiche.kpi'])
  })
})

describe('story backlog-filtres-especes-8 — plusieurs lieux d’un type, type porté par le lien (AC1, AC2)', () => {
  it('écrit `type_lieu` à côté du CSV de codes quand l’état porte le type', () => {
    const sp = serializeFicheShareState({ ...EMPTY, geographic: ['80021', '80100', '80001'], typeLieu: 'com' })
    expect(sp.get('lieu')).toBe('80021,80100,80001')
    expect(sp.get('type_lieu')).toBe('com')
  })

  it('aucun `type_lieu` sans lieu, même si un type traîne dans l’état', () => {
    expect(serializeFicheShareState({ ...EMPTY, geographic: null, typeLieu: 'com' }).has('type_lieu')).toBe(false)
  })

  it('lit TOUS les codes d’un lien typé, et le type', () => {
    const { filters } = parseFicheShareState('type_lieu=com&lieu=80021,80100,80001')
    expect(filters.geographic).toEqual(['80021', '80100', '80001'])
    expect(filters.typeLieu).toBe('com')
  })

  it('un seul code typé → forme scalaire du store, type porté', () => {
    const { filters } = parseFicheShareState('type_lieu=epci&lieu=200070035')
    expect(filters.geographic).toBe('200070035')
    expect(filters.typeLieu).toBe('epci')
  })

  it('codes dédoublonnés, au plus MAX_CODES_LIEU (AC7)', () => {
    const codes = Array.from({ length: MAX_CODES_LIEU + 3 }, (_, i) => `C${i}`)
    expect(parseFicheShareState('type_lieu=com&lieu=80021,80021,80100').filters.geographic).toEqual(['80021', '80100'])
    expect(parseFicheShareState(`type_lieu=com&lieu=${codes.join(',')}`).filters.geographic).toEqual(codes.slice(0, MAX_CODES_LIEU))
  })

  it('NON-RÉGRESSION : un ancien lien `?lieu=<code>` sans type se lit comme avant (aucun type posé)', () => {
    const { filters } = parseFicheShareState('lieu=80021')
    expect(filters.geographic).toBe('80021')
    expect(filters.typeLieu).toBeUndefined()
    // Sans type, un CSV reste ramené à son premier code, comme avant la story.
    expect(parseFicheShareState('lieu=80021,80004').filters.geographic).toBe('80021')
  })

  it('type hors liste → lu comme un lien sans type (premier code, aucun type)', () => {
    const { filters } = parseFicheShareState('type_lieu=region&lieu=32,11')
    expect(filters.geographic).toBe('32')
    expect(filters.typeLieu).toBeUndefined()
  })

  it('`type_lieu` sans lieu → rien', () => {
    expect(parseFicheShareState('type_lieu=com').filters).toEqual({})
  })

  it('aller-retour stable à plusieurs lieux typés', () => {
    const filters: FicheFilterState = { ...EMPTY, geographic: ['80021', '80100'], typeLieu: 'com', temporal: 5 }
    const once = serializeFicheShareState(filters).toString()
    const twice = serializeFicheShareState({ ...EMPTY, ...parseFicheShareState(once).filters }).toString()
    expect(twice).toBe(once)
  })
})

describe('parseFicheShareState — bornage / malformés (lien forgé, AC-7.14)', () => {
  it('?mois=abc,5 → [5] (non-numériques filtrés)', () => {
    expect(parseFicheShareState('mois=abc,5').filters.temporal).toBe(5)
  })

  it('?mois=0,13 (hors 1-12) → omis', () => {
    expect(parseFicheShareState('mois=0,13').filters.temporal).toBeUndefined()
  })

  it('?annee_min=xxx → borne ignorée (annee omis si les deux invalides)', () => {
    expect(parseFicheShareState('annee_min=xxx').filters.annee).toBeUndefined()
  })

  it('?annee_min=1500 (hors plage plausible) → ignoré', () => {
    expect(parseFicheShareState('annee_min=1500').filters.annee).toBeUndefined()
  })

  it('anti-vide A5 — ?taxo= (vide) → axe taxo OMIS (défaut « tout »)', () => {
    expect(parseFicheShareState('taxo=').filters.taxo).toBeUndefined()
    expect(parseFicheShareState('taxo=%20').filters.taxo).toBeUndefined()
  })

  it('anti-vide A5 — ?taxo=Inexistant désérialisé tel quel (domaine NON validé au montage)', () => {
    // L'invariant reduceSingle neutralise la valeur hors-domaine à la 1ʳᵉ interaction ;
    // le parseur (pur, rows absentes) ne valide PAS le domaine — A5.
    expect(parseFicheShareState('taxo=Inexistant').filters.taxo).toEqual(['Inexistant'])
  })
})

describe('round-trip — parse∘serialize est l’identité sur la forme sérialisée (AC-7.3)', () => {
  const CASES: Array<{ name: string; filters: FicheFilterState; stats: string[] }> = [
    { name: 'vide', filters: EMPTY, stats: [] },
    { name: 'temporal scalaire', filters: { ...EMPTY, temporal: 7 }, stats: [] },
    { name: 'temporal multi', filters: { ...EMPTY, temporal: [3, 9] }, stats: ['phenologie'] },
    {
      name: 'état complet',
      filters: {
        temporal: [5, 6],
        // Story comptage 3 (AC25) — un seul lieu : l'état à deux lieux n'est plus atteignable (le
        // parse ramène un lien forgé à son premier code), il ne peut donc plus faire d'aller-retour.
        geographic: '80021',
        annee: { min: 2010, max: 2020 },
        selectedAnnees: [2018],
        taxo: ['Vulpes vulpes'],
        listeRouge: ['CR', 'VU'],
        statutReglementaire: ['protege', 'znieff'],
      },
      stats: ['phenologie', 'fiche.kpi', 'fiche.map'],
    },
  ]

  for (const { name, filters, stats } of CASES) {
    it(`round-trip stable — ${name}`, () => {
      const once = serializeFicheShareState(filters, stats).toString()
      const reparsed = parseFicheShareState(once)
      const twice = serializeFicheShareState(
        { ...EMPTY, ...reparsed.filters },
        reparsed.statsOrder,
      ).toString()
      expect(twice).toBe(once)
    })
  }
})

describe('isFicheShareSearchEmpty', () => {
  it('true pour URL nue / params sans état', () => {
    expect(isFicheShareSearchEmpty('')).toBe(true)
    expect(isFicheShareSearchEmpty('map=mailles')).toBe(true) // param hors-scope ignoré
  })
  it('false dès qu’un axe ou ?stats= est posé', () => {
    expect(isFicheShareSearchEmpty('mois=5')).toBe(false)
    expect(isFicheShareSearchEmpty('stats=phenologie')).toBe(false)
  })
})

describe('buildFicheRestoreOptions — URL → options de store (AC-7.2)', () => {
  it('URL nue ⇒ aucune option (filters ABSENT → défaut admin s’applique, AC2/AC3)', () => {
    expect(buildFicheRestoreOptions('')).toEqual({})
  })

  it('≥1 axe ⇒ filters EXPLICITE complet (état non contraint fusionné)', () => {
    const opts = buildFicheRestoreOptions('mois=5&taxo=Vulpes')
    expect(opts.filters).toEqual({
      temporal: 5,
      geographic: null,
      annee: null,
      selectedAnnees: [],
      taxo: ['Vulpes'],
      listeRouge: null,
      statutReglementaire: null,
      // story 18-9 : l'axe `groupe` entre dans la base non contrainte fusionnée (null = non
      // contraint). NON sérialisé/parsé dans l'URL (partage de lien différé P13.1) — il n'apparaît
      // ici QUE comme champ de l'état complet via `{ ...EMPTY_FICHE_FILTERS, ...filters }`.
      groupe: null,
      // story 18-29 : `excludeIncompleteYear` hérité de EMPTY_FICHE_FILTERS dans la fusion. La valeur
      // est de toute façon SURCHARGÉE par `resolveInitialFicheFilters` depuis le flag admin courant.
      excludeIncompleteYear: true,
      // story backlog-fiche-espece-perimetre-sous-especes : périmètre espèce par défaut (espèce seule).
      perimetreEspece: 'seule',
    })
  })

  it('?stats= ⇒ statsOrder + visibleStats + statsDirty (re-partage encode l’ordre)', () => {
    const opts = buildFicheRestoreOptions('stats=phenologie,fiche.kpi')
    expect(opts.statsOrder).toEqual(['phenologie', 'fiche.kpi'])
    expect(opts.visibleStats).toEqual({ phenologie: true, 'fiche.kpi': true })
    expect(opts.statsDirty).toBe(true)
  })

  it('?stats= absent ⇒ statsOrder/visibleStats ABSENTS (seed registre conservé)', () => {
    const opts = buildFicheRestoreOptions('mois=5')
    expect(opts.statsOrder).toBeUndefined()
    expect(opts.visibleStats).toBeUndefined()
  })
})

describe('buildFicheRestoreOptions — garde URL par contexte (story 18-2, AC1/AC3)', () => {
  const URL = 'stats=sunburstTaxo,phenologie,fiche.kpi'

  /**
   * Story `backlog-statuts-c3` — un lien partagé AVANT la suppression de l'encart « mention
   * statuts » peut encore porter `__ficheStatutsMention` dans son `?stats=`.
   *
   * ⚠️ C'est ICI que la protection vit, et nulle part ailleurs : la clé n'a plus de cas de
   * rendu, mais la grille enveloppe CHAQUE clé de `renderedStatsOrder` dans un `<div>` porteur
   * de son `colSpan` — si elle atteignait le store, elle laisserait un trou pleine largeur,
   * silencieux, pire que la phrase supprimée. La story n'étayait ce point que par un
   * commentaire ; la revue adverse a demandé qu'il devienne exécutable.
   */
  it('story c3 — une clé de mention héritée d’un lien partagé est écartée avant la grille', () => {
    const opts = buildFicheRestoreOptions('stats=__ficheStatutsMention,phenologie', 'taxon')
    expect(opts.statsOrder).toEqual(['phenologie'])
    expect(opts.visibleStats).toEqual({ phenologie: true })
    // Seule au monde, elle ne doit même pas créer d'ordre restauré (sinon grille = 1 case vide).
    expect(buildFicheRestoreOptions('stats=__ficheStatutsMention', 'taxon').statsOrder).toBeUndefined()
  })

  /**
   * ⚠️ Corollaire de la note ci-dessus, et il a mordu : si la protection du lien partagé est
   * « ce qui protège la grille », alors elle doit tenir sur TOUTE clé — y compris celles que
   * personne n'écrit à la main. Les index de capability étaient des objets littéraux
   * (`Object.fromEntries`), donc porteurs d'`Object.prototype` : `?stats=constructor` rendait
   * une FONCTION, que le `?? []` ne rattrapait pas, et le `.includes()` d'en face jetait un
   * `TypeError` **au montage de la fiche** — page blanche sur une URL, pas une case vide.
   * Mesuré en revue adverse ; corrigé en passant les index en `Map` (`toggleableVisu.ts`).
   * Ces clés doivent être écartées comme n'importe quelle clé inconnue, sans bruit.
   */
  it.each(['constructor', 'toString', 'valueOf', '__proto__', 'hasOwnProperty'])(
    'story c3 — `?stats=%s` (clé héritée d’Object.prototype) est écartée, jamais jetée',
    (cle) => {
      expect(() => buildFicheRestoreOptions(`stats=${cle},phenologie`, 'taxon')).not.toThrow()
      expect(buildFicheRestoreOptions(`stats=${cle},phenologie`, 'taxon').statsOrder).toEqual(['phenologie'])
      expect(buildFicheRestoreOptions(`stats=${cle}`, 'taxon').statsOrder).toBeUndefined()
    },
  )

  it("context='espece' ⇒ clé taxon-only droppée, ordre des valides préservé, statsDirty", () => {
    const opts = buildFicheRestoreOptions(URL, 'espece')
    // `sunburstTaxo` (capability ['taxon']) tombe ; `phenologie`/`fiche.kpi` (['espece','taxon']) restent.
    expect(opts.statsOrder).toEqual(['phenologie', 'fiche.kpi'])
    expect(opts.visibleStats).toEqual({ phenologie: true, 'fiche.kpi': true })
    expect(opts.statsDirty).toBe(true)
  })

  it("context='taxon' ⇒ statsOrder complet conservé (non-régression)", () => {
    const opts = buildFicheRestoreOptions(URL, 'taxon')
    expect(opts.statsOrder).toEqual(['sunburstTaxo', 'phenologie', 'fiche.kpi'])
    expect(opts.visibleStats).toEqual({ sunburstTaxo: true, phenologie: true, 'fiche.kpi': true })
    expect(opts.statsDirty).toBe(true)
  })

  it('sans context ⇒ AUCUN drop (rétrocompat dure — clé taxon conservée)', () => {
    const opts = buildFicheRestoreOptions(URL)
    expect(opts.statsOrder).toEqual(['sunburstTaxo', 'phenologie', 'fiche.kpi'])
  })

  it("URL taxon-only forgée sur espèce ⇒ tout droppé ⇒ statsOrder ABSENT (seed s'applique, pas de page vide ni crash)", () => {
    // `fiche.statutsDetail` est ['espece'] : ici on prend des clés taxon-only sur une fiche espèce.
    const opts = buildFicheRestoreOptions('stats=sunburstTaxo,treemapTaxo', 'espece')
    // Drop total → on retombe sur le comportement « ?stats= absent » (seed registre), choix
    // de robustesse : pas de zone analytique vide forcée par une URL forgée.
    expect(opts.statsOrder).toBeUndefined()
    expect(opts.visibleStats).toBeUndefined()
    expect(opts.statsDirty).toBeUndefined()
  })

  it('clé inconnue droppée par contexte (availableContextsForKey → [])', () => {
    const opts = buildFicheRestoreOptions('stats=clefBidon,phenologie', 'espece')
    expect(opts.statsOrder).toEqual(['phenologie'])
  })

  it("vecteur réaliste — clé dashboard territoire (availableContexts:[]) collée sur une URL fiche ⇒ droppée dans les deux contextes", () => {
    // `treeTaxo` est une stat territoire valide mais rendable dans AUCUN contexte fiche
    // (availableContexts: []) — cas distinct d'une clé inconnue, mais drop identique.
    // (story 18-55 : `pieGroupes` n'est plus écartée — passée à ['taxon'] ; `treeTaxo` reste [].)
    expect(buildFicheRestoreOptions('stats=treeTaxo,phenologie', 'espece').statsOrder).toEqual(['phenologie'])
    expect(buildFicheRestoreOptions('stats=treeTaxo,phenologie', 'taxon').statsOrder).toEqual(['phenologie'])
  })

  // Story 18-26 (AC6) — `fiche.especes` est désormais une clé toggleable : elle traverse `?stats=`
  // comme toute autre (round-trip générique), restaurée sur taxon, droppée sur espèce (taxon-only).
  it("18-26 — fiche.especes round-trip ?stats= : conservée sur taxon, droppée sur espèce", () => {
    const url = serializeFicheShareState(EMPTY, ['fiche.kpi', 'fiche.especes']).toString()
    expect(buildFicheRestoreOptions(url, 'taxon').statsOrder).toEqual(['fiche.kpi', 'fiche.especes'])
    // taxon-only (capability ['taxon']) → tombe sur une fiche espèce (garde 18-2).
    expect(buildFicheRestoreOptions(url, 'espece').statsOrder).toEqual(['fiche.kpi'])
  })

  it('filtres NON affectés par le contexte (seul statsOrder est filtré)', () => {
    const opts = buildFicheRestoreOptions('mois=5&stats=sunburstTaxo', 'espece')
    expect(opts.filters?.temporal).toBe(5)
    expect(opts.statsOrder).toBeUndefined() // sunburstTaxo droppé
  })
})

describe('reconcileStatsOrder — honore ?stats= face au compose taxon (AC-7.2)', () => {
  it('restored vide ⇒ ordre composé VERBATIM (non-régression)', () => {
    expect(reconcileStatsOrder([], ['a', 'b', 'c'])).toEqual(['a', 'b', 'c'])
  })

  it('clés restaurées présentes en TÊTE (ordre du lien) + clés composées nouvelles ensuite', () => {
    expect(reconcileStatsOrder(['c', 'a'], ['a', 'b', 'c', 'd'])).toEqual(['c', 'a', 'b', 'd'])
  })

  it('clé restaurée ABSENTE du composé (gate non passé) ⇒ ignorée', () => {
    expect(reconcileStatsOrder(['z', 'b'], ['a', 'b', 'c'])).toEqual(['b', 'a', 'c'])
  })
})

describe('année de début par défaut admin — sérialisée comme un filtre normal (parité territoire)', () => {
  it('année-défaut ({min:defaut,max:null}) ⇒ annee_min encodé (comme anneeDebut territoire)', () => {
    const f: FicheFilterState = { ...EMPTY, annee: { min: 2000, max: null } }
    const sp = serializeFicheShareState(f, [])
    expect(sp.get('annee_min')).toBe('2000')
    expect(sp.get('annee_max')).toBeNull()
  })

  it('round-trip : annee_min=2000 se restaure en { min: 2000, max: null }', () => {
    const f: FicheFilterState = { ...EMPTY, annee: { min: 2000, max: null } }
    const { filters } = parseFicheShareState(serializeFicheShareState(f, []))
    expect(filters.annee).toEqual({ min: 2000, max: null })
  })
})

describe('FOYER PROPRE — divergence territoire assumée (AC-7.4 / D-DURC.3)', () => {
  it('ficheShareState.ts n’importe JAMAIS urlUtils.ts territoire', () => {
    const src = readFileSync(join(process.cwd(), 'src/lib/fiches/ficheShareState.ts'), 'utf8')
    // Cible les vrais IMPORTS / APPELS (la mention dans le doc-comment est légitime).
    expect(src).not.toMatch(/from\s+['"][^'"]*urlUtils['"]/)
    expect(src).not.toMatch(/\b(encodeFiltersToParams|applyFiltersFromURL)\s*\(/)
  })
})

// Story `backlog-filtres-especes-11-heritage-fiche` : la fiche taxon hérite du groupe INPN et d'une
// valeur taxonomique à une colonne donnée (un ordre sous une classe). Le lien doit les porter, sinon
// l'héritage se perd à la première relecture. Mêmes noms que le re-fetch des stats (`taxo_col`, `groupe`).
describe('ficheShareState : groupe et colonne taxo (story 11)', () => {
  it('sérialise le groupe en CSV et la colonne taxo avec sa valeur', () => {
    const p = serializeFicheShareState({ ...EMPTY, taxo: ['Passeriformes'], taxoCol: 'ordre', groupe: ['Oiseaux', 'Insectes'] })
    expect(p.get('taxo')).toBe('Passeriformes')
    expect(p.get('taxo_col')).toBe('ordre')
    expect(p.get('groupe')).toBe('Oiseaux,Insectes')
  })

  it('aucune colonne écrite sans valeur taxo', () => {
    const p = serializeFicheShareState({ ...EMPTY, taxoCol: 'ordre' })
    expect(p.has('taxo_col')).toBe(false)
  })

  it('relit le groupe et la colonne (aller-retour)', () => {
    const p = serializeFicheShareState({ ...EMPTY, taxo: ['Passeriformes'], taxoCol: 'ordre', groupe: ['Oiseaux'] })
    const { filters } = parseFicheShareState(p)
    expect(filters.taxo).toEqual(['Passeriformes'])
    expect(filters.taxoCol).toBe('ordre')
    expect(filters.groupe).toEqual(['Oiseaux'])
  })

  it('écarte une colonne hors liste blanche, et une colonne sans valeur', () => {
    expect(parseFicheShareState('taxo=Aves&taxo_col=genre').filters.taxoCol).toBeUndefined()
    expect(parseFicheShareState('taxo=Aves&taxo_col=genre').filters.taxo).toEqual(['Aves'])
    expect(parseFicheShareState('taxo_col=ordre').filters).toEqual({})
  })

  it('groupe : dédoublonné, vides écartés, borné', () => {
    expect(parseFicheShareState('groupe=Oiseaux,,Oiseaux, Insectes').filters.groupe).toEqual(['Oiseaux', 'Insectes'])
    const trop = Array.from({ length: 40 }, (_, i) => `G${i}`).join(',')
    expect(parseFicheShareState(`groupe=${trop}`).filters.groupe).toHaveLength(20)
  })
})
