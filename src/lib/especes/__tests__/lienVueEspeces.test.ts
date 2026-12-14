// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-especes-partage-vue-filtree` (T1, T5) : le module PUR du lien de vue de
 * `/especes`. Écriture (AC1 à AC7), lecture et résolution (AC8 à AC12).
 *
 * L'arbre est construit par le MÊME chemin que la page (`buildTreeSource` puis `buildTaxoTree`),
 * pour que la résolution du zoom voie la vraie compaction des rangs (INV-008).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SupraCoord } from '@/components/dashboards/representations/types'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { LigneeFiltre } from '@/store/slices/types'
import { buildTreeSource } from '@/components/especes/treeSourceAdapter'
import { buildTaxoTree } from '../buildTaxoTree'
import { memeVue, type VueArbreHistorique } from '../historiqueVueArbre'
import {
  MAX_LONGUEUR_VALEUR,
  MAX_VALEURS_PAR_CLE,
  PARAMS_LIEN_SEULS,
  PARAMS_VUE,
  ecrireLienVueEspeces,
  lireLienVueEspeces,
  resoudreLienVueEspeces,
  urlSansVueLien,
  type FiltresLienVue,
} from '../lienVueEspeces'

const base: Omit<EspeceCatalogue, 'cd_ref'> = {
  nom_valide: null, nom_vern: null, group1_inpn: null, group2_inpn: 'Oiseaux',
  regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Passeriformes', famille: 'Turdidae',
  cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
  nb_obs: 10, nb_communes: 1,
}
const CATALOGUE: EspeceCatalogue[] = [
  { ...base, cd_ref: 1, cd_ref_sp: 1 } as EspeceCatalogue,
  { ...base, cd_ref: 2, cd_ref_sp: 2, ordre: 'Accipitriformes', famille: 'Accipitridae' } as EspeceCatalogue,
  {
    ...base, cd_ref: 3, cd_ref_sp: 3, group2_inpn: 'Insectes',
    phylum: 'Arthropoda', classe: 'Insecta', ordre: 'Hymenoptera', famille: 'Apidae',
  } as EspeceCatalogue,
  // INV-008 : lignée COMPACTÉE, sans classe. Sous Chordata, l'ordre Squamata est FRÈRE de la
  // classe Aves (même cran), et un nœud de profondeur 3 n'est donc pas forcément une classe.
  {
    ...base, cd_ref: 4, cd_ref_sp: 4, group2_inpn: 'Reptiles',
    classe: null, ordre: 'Squamata', famille: 'Lacertidae',
  } as EspeceCatalogue,
]
const SOURCE = buildTreeSource(CATALOGUE)
const ARBRE = buildTaxoTree(SOURCE.speciesData, SOURCE.observedCdRefs, SOURCE.cdRefByNode)
const CTX = { catalogue: CATALOGUE, arbreTaxo: ARBRE }

const c = (rang: SupraCoord['rang'], lbNom: string): SupraCoord => ({ kind: 'supra', rang, lbNom })
const ORIGIN = 'https://demo.exemple'
const ecrire = (filtres: FiltresLienVue, racineVue: SupraCoord | null = null, repr = 'tree') =>
  ecrireLienVueEspeces({ origin: ORIGIN, filtres, racineVue, repr, reprDefaut: 'tree' })
const params = (lien: string) => [...new URL(lien).searchParams.entries()]

// ─── Écriture ────────────────────────────────────────────────────────────────

describe('Écriture du lien (AC1 à AC7)', () => {
  it('AC1 : vue globale, représentation par défaut ⇒ `<origin>/especes`, sans `?`', () => {
    expect(ecrire({})).toBe(`${ORIGIN}/especes`)
    expect(ecrire({ selectedClasse: null, selectedGroup2: [] })).toBe(`${ORIGIN}/especes`)
  })

  it('AC2 : double clic sur Oiseaux en Couronne ⇒ repr, classe, zoom, et rien d’autre', () => {
    const lien = ecrire({ selectedClasse: 'Aves' }, c('classe', 'Aves'), 'radial')
    expect(params(lien)).toEqual([
      ['classe', 'Aves'],
      ['zoom', 'classe:Aves'],
      ['repr', 'radial'],
    ])
    // Lisible à l'œil : le `:` n'est pas échappé.
    expect(lien).toBe(`${ORIGIN}/especes?classe=Aves&zoom=classe:Aves&repr=radial`)
  })

  it('AC3 : zoomé sur Oiseaux puis clic sur Passériformes ⇒ le filtre a bougé, pas la vue', () => {
    expect(params(ecrire({ selectedOrdre: 'Passeriformes' }, c('classe', 'Aves')))).toEqual([
      ['ordre', 'Passeriformes'],
      ['zoom', 'classe:Aves'],
    ])
  })

  it('AC4 : multi-sélection ⇒ paramètre RÉPÉTÉ, ordre conservé, jamais une virgule', () => {
    const lien = ecrire({ selectedClasse: ['Aves', 'Insecta'] })
    expect(params(lien)).toEqual([
      ['classe', 'Aves'],
      ['classe', 'Insecta'],
    ])
    expect(lien).not.toMatch(/%2C|,/)
  })

  it('AC5 : aucune clé hors des 6 n’entre dans le lien (`anneeDebut`, `selectedMois`…)', () => {
    const filtres = {
      selectedClasse: 'Aves',
      anneeDebut: 2010,
      selectedMois: ['5'],
      selectedGroupe: 'x',
      selectedRedListCategory: 'CR',
      selectedEspece: 'Turdus merula',
    } as unknown as FiltresLienVue
    expect(params(ecrire(filtres))).toEqual([['classe', 'Aves']])
  })

  it('le groupe est écrit sous `groupe`, tel que stocké', () => {
    expect(params(ecrire({ selectedGroup2: 'Oiseaux' }))).toEqual([['groupe', 'Oiseaux']])
  })

  it('un nom portant des caractères spéciaux fait l’aller-retour (encodage)', () => {
    const brut = lireLienVueEspeces(new URL(ecrire({ selectedFamille: 'Famille & co ?#' })).search)
    expect(brut?.lignee.selectedFamille).toEqual(['Famille & co ?#'])
  })

  it('AC6 : `window.location` porte preview, open et un inconnu ⇒ le lien n’en contient aucun', () => {
    window.history.replaceState(null, '', '/especes?preview=QUJD&open=Animalia&x=1')
    expect(window.location.search).toContain('preview=')
    const lien = ecrire({ selectedClasse: 'Aves' }, c('classe', 'Aves'))
    expect(lien).not.toMatch(/preview=|open=|x=1/)
  })

  it('AC7 : le module ne lit ni `window`, ni `document`, ni le store', () => {
    const src = readFileSync(join(process.cwd(), 'src/lib/especes/lienVueEspeces.ts'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '')
    expect(src).not.toMatch(/\bwindow\b|\bdocument\b|\blocation\b/)
    expect(src).not.toMatch(/useAppStore|from ['"]react['"]|@\/store\/useAppStore/)
    expect(src).not.toMatch(/NEXT_PUBLIC_BASE_URL/)
  })
})

// ─── Lecture et résolution ──────────────────────────────────────────────────

/** Vue d'émetteur : la forme que `vueCourante()` inscrit, nœud actif selon la règle du clic (D5). */
function vueEmetteur(lignee: Partial<LigneeFiltre>, racineZoom: SupraCoord | null): VueArbreHistorique {
  const complete: LigneeFiltre = {
    selectedRegne: null, selectedPhylum: null, selectedClasse: null, selectedOrdre: null, selectedFamille: null,
    ...lignee,
  }
  const posees = Object.entries(complete).filter(([, v]) => v !== null)
  const [cle, v] = posees[0] ?? []
  const actif =
    posees.length === 1 && typeof v === 'string'
      ? { rang: ({ selectedRegne: 'regne', selectedPhylum: 'phylum', selectedClasse: 'classe', selectedOrdre: 'ordre', selectedFamille: 'famille' } as const)[cle as keyof LigneeFiltre], cdRef: null, nom: v, nbObs: 0, nbEspeces: 0 }
      : null
  return { v: 1, lignee: complete, activeNode: actif, racineZoom }
}

describe('AC8 : aller-retour écrire ⇒ lire ⇒ résoudre', () => {
  const CAS: Array<[string, Partial<LigneeFiltre>, string | string[] | null, SupraCoord | null]> = [
    ['vue globale', {}, null, null],
    ['filtre seul', { selectedClasse: 'Aves' }, null, null],
    ['filtre + zoom', { selectedClasse: 'Aves' }, null, c('classe', 'Aves')],
    ['filtre descendant sous zoom', { selectedOrdre: 'Passeriformes' }, null, c('classe', 'Aves')],
    ['multi-valeurs', { selectedClasse: ['Aves', 'Insecta'] }, null, null],
    ['multi-valeurs sous zoom', { selectedOrdre: ['Passeriformes', 'Accipitriformes'] }, null, c('classe', 'Aves')],
    ['groupe seul', {}, 'Oiseaux', null],
    ['groupe multiple + filtre', { selectedPhylum: 'Chordata' }, ['Oiseaux', 'Reptiles'], null],
    ['INV-008 : lignée compactée, ordre frère d’une classe', { selectedOrdre: 'Squamata' }, null, c('phylum', 'Chordata')],
  ]

  it.each(CAS)('%s', (_nom, lignee, groupe, racine) => {
    const avant = vueEmetteur(lignee, racine)
    const lien = ecrire({ ...avant.lignee, selectedGroup2: groupe }, racine)
    const brut = lireLienVueEspeces(new URL(lien).search)
    const resolue = brut
      ? resoudreLienVueEspeces(brut, CTX)
      : { lignee: vueEmetteur({}, null).lignee, groupe: null, racineZoom: null, noeudActif: null }
    const apres: VueArbreHistorique = {
      v: 1,
      lignee: resolue.lignee,
      activeNode: resolue.noeudActif ? { ...resolue.noeudActif, cdRef: null, nbObs: 0, nbEspeces: 0 } : null,
      racineZoom: resolue.racineZoom,
    }
    expect(memeVue(apres, avant)).toBe(true)
    expect(resolue.groupe).toEqual(groupe)
  })

  it('la vue globale ne produit aucun lien de vue (lecture ⇒ `null`)', () => {
    expect(lireLienVueEspeces(new URL(ecrire({})).search)).toBeNull()
    expect(lireLienVueEspeces('?repr=radial&preview=QUJD')).toBeNull()
  })
})

describe('AC9 : valeurs écartées une par une, les autres gardées', () => {
  it('absente du catalogue, « Inconnu », vide, trop longue, doublon', () => {
    const long = 'A'.repeat(MAX_LONGUEUR_VALEUR + 1)
    const q = new URLSearchParams()
    for (const v of ['Aves', 'Inexistant', 'Inconnu', '  ', '', long, 'Aves', ' Insecta ']) q.append('classe', v)
    const brut = lireLienVueEspeces(`?${q}`)!
    expect(brut.lignee.selectedClasse).toEqual(['Aves', 'Inexistant', 'Insecta'])
    const r = resoudreLienVueEspeces(brut, CTX)
    expect(r.lignee.selectedClasse).toEqual(['Aves', 'Insecta'])
  })

  it('« inconnu » est écarté quelle que soit la casse', () => {
    expect(lireLienVueEspeces('?ordre=INCONNU&ordre=inconnu')!.lignee.selectedOrdre).toBeUndefined()
  })

  it('au-delà de la 20ᵉ valeur, les suivantes sont écartées', () => {
    const q = new URLSearchParams()
    for (let i = 1; i <= MAX_VALEURS_PAR_CLE + 1; i++) q.append('famille', `F${i}`)
    const brut = lireLienVueEspeces(`?${q}`)!
    expect(brut.lignee.selectedFamille).toHaveLength(MAX_VALEURS_PAR_CLE)
    expect(brut.lignee.selectedFamille).not.toContain(`F${MAX_VALEURS_PAR_CLE + 1}`)
  })

  it('une valeur unique retenue reprend la forme CHAÎNE du store, plusieurs un tableau', () => {
    expect(resoudreLienVueEspeces(lireLienVueEspeces('?classe=Aves&classe=Inexistant')!, CTX).lignee.selectedClasse).toBe('Aves')
    expect(resoudreLienVueEspeces(lireLienVueEspeces('?groupe=Oiseaux&groupe=Zzz')!, CTX).groupe).toBe('Oiseaux')
  })

  it('un groupe absent du catalogue est écarté', () => {
    expect(resoudreLienVueEspeces(lireLienVueEspeces('?groupe=Zzz')!, CTX).groupe).toBeNull()
  })
})

describe('AC10 : zoom écarté, filtre gardé', () => {
  const resout = (q: string) => resoudreLienVueEspeces(lireLienVueEspeces(q)!, CTX)

  it('zoom sur une famille (D2 : une famille ne devient jamais racine)', () => {
    const r = resout('?famille=Turdidae&zoom=famille:Turdidae')
    expect(r.racineZoom).toBeNull()
    expect(r.lignee.selectedFamille).toBe('Turdidae')
  })

  it('famille écartée par son RANG, pas seulement parce qu’elle est une feuille aujourd’hui', () => {
    // Arbre où la famille aurait des enfants : `racineEffective` l'accepterait, la règle D2 non.
    const arbre = structuredClone(ARBRE)!
    const trouve = (n: typeof arbre): typeof arbre | undefined =>
      n.name === 'Turdidae' ? n : (n.children ?? []).map(trouve).find(Boolean)
    trouve(arbre)!.children = [{ name: 'Turdus merula', value: 1, level: 6 }]
    const r = resoudreLienVueEspeces(lireLienVueEspeces('?famille=Turdidae&zoom=famille:Turdidae')!, { catalogue: CATALOGUE, arbreTaxo: arbre })
    expect(r.racineZoom).toBeNull()
  })

  it('zoom sur un taxon inconnu, ou mal formé', () => {
    for (const q of ['?classe=Aves&zoom=classe:Zzz', '?classe=Aves&zoom=Aves', '?classe=Aves&zoom=genre:Turdus', '?classe=Aves&zoom=:Aves', '?classe=Aves&zoom=classe:']) {
      const r = resout(q)
      expect(r.racineZoom, q).toBeNull()
      expect(r.lignee.selectedClasse, q).toBe('Aves')
    }
  })

  it('zoom hors du sous-arbre du filtre restauré', () => {
    const r = resout('?classe=Insecta&zoom=classe:Aves')
    expect(r.racineZoom).toBeNull()
    expect(r.lignee.selectedClasse).toBe('Insecta')
  })

  it('zoom sans filtre restauré (filtre périmé) : jamais une vue zoomée sans filtre', () => {
    expect(resout('?classe=Inexistant&zoom=classe:Aves').racineZoom).toBeNull()
    expect(resout('?zoom=classe:Aves').racineZoom).toBeNull()
  })

  it('zoom sur un nœud sans enfant (lignée qui s’arrête à la classe, INV-008)', () => {
    const catalogue = [
      ...CATALOGUE,
      { ...base, cd_ref: 5, cd_ref_sp: 5, classe: 'Mammalia', ordre: null, famille: null } as EspeceCatalogue,
    ]
    const s = buildTreeSource(catalogue)
    const arbreTaxo = buildTaxoTree(s.speciesData, s.observedCdRefs, s.cdRefByNode)
    const r = resoudreLienVueEspeces(lireLienVueEspeces('?classe=Mammalia&zoom=classe:Mammalia')!, { catalogue, arbreTaxo })
    expect(r.racineZoom).toBeNull()
    expect(r.lignee.selectedClasse).toBe('Mammalia')
  })

  it('arbre pas encore construit : pas de zoom, le filtre reste', () => {
    const r = resoudreLienVueEspeces(lireLienVueEspeces('?classe=Aves&zoom=classe:Aves')!, { catalogue: CATALOGUE, arbreTaxo: null })
    expect(r.racineZoom).toBeNull()
    expect(r.lignee.selectedClasse).toBe('Aves')
  })

  it('zoom valide gardé, et `:` dans le nom coupé au premier', () => {
    expect(resout('?ordre=Passeriformes&zoom=classe:Aves').racineZoom).toEqual(c('classe', 'Aves'))
    expect(lireLienVueEspeces('?zoom=classe:A:B')!.zoom).toEqual({ rang: 'classe', lbNom: 'A:B' })
  })
})

describe('AC11 : nœud actif (D5, la règle du clic)', () => {
  const actif = (q: string) => resoudreLienVueEspeces(lireLienVueEspeces(q)!, CTX).noeudActif

  it('une seule clé à une seule valeur ⇒ ce taxon', () => {
    expect(actif('?classe=Aves&zoom=classe:Aves')).toEqual({ rang: 'classe', nom: 'Aves' })
    expect(actif('?ordre=Passeriformes&groupe=Oiseaux')).toEqual({ rang: 'ordre', nom: 'Passeriformes' })
  })

  it('deux clés, une clé à deux valeurs, seul `groupe`, rien de résolu ⇒ aucun', () => {
    expect(actif('?regne=Animalia&classe=Aves')).toBeNull()
    expect(actif('?classe=Aves&classe=Insecta')).toBeNull()
    expect(actif('?groupe=Oiseaux')).toBeNull()
    expect(actif('?classe=Inexistant')).toBeNull()
  })

  it('une clé à deux valeurs dont une périmée ⇒ la valeur restante devient le nœud actif', () => {
    expect(actif('?classe=Aves&classe=Inexistant')).toEqual({ rang: 'classe', nom: 'Aves' })
  })
})

describe('AC12 : entrée arbitraire, jamais d’exception', () => {
  it.each([
    '?classe=%E0%A4%A',
    '?zoom=%E0%A4%A',
    '?classe=%',
    '?classe&classe&zoom',
    '?zoom=classe:%00',
    '?' + 'classe=Aves&'.repeat(500),
    '?groupe=' + 'x'.repeat(10_000),
    '',
    '?',
    '#classe=Aves',
  ])('%s', (q) => {
    expect(() => new URLSearchParams(q)).not.toThrow()
    expect(() => {
      const brut = lireLienVueEspeces(q)
      if (brut) resoudreLienVueEspeces(brut, CTX)
    }).not.toThrow()
  })

  it('un paramètre de vue présent mais vide reste un lien (il doit quitter l’adresse)', () => {
    const brut = lireLienVueEspeces('?classe=')
    expect(brut).not.toBeNull()
    const r = resoudreLienVueEspeces(brut!, CTX)
    expect(r.lignee.selectedClasse).toBeNull()
    expect(r.racineZoom).toBeNull()
  })
})

describe('urlSansVueLien : retire `zoom`, et lui seul (story backlog-filtres-especes-1)', () => {
  it('garde les 6 filtres, repr, preview (unique) et les inconnus', () => {
    const href = 'https://demo.exemple/especes?regne=A&phylum=B&classe=C&classe=D&ordre=E&famille=F&groupe=G&zoom=classe:C&repr=radial&preview=QUJD&x=1'
    const url = new URL(urlSansVueLien(href))
    expect(PARAMS_LIEN_SEULS).toEqual(['zoom'])
    expect(url.searchParams.has('zoom')).toBe(false)
    // Les filtres sont l'état de la page : l'adresse les garde (décision « converger », 2026-10-01).
    for (const p of PARAMS_VUE.filter((x) => x !== 'zoom')) expect(url.searchParams.has(p), p).toBe(true)
    expect(url.searchParams.getAll('classe')).toEqual(['C', 'D'])
    expect(url.searchParams.get('repr')).toBe('radial')
    expect(url.searchParams.getAll('preview')).toEqual(['QUJD'])
    expect(url.searchParams.get('x')).toBe('1')
    expect(PARAMS_VUE).toHaveLength(7)
  })
})

// ─── Story `backlog-filtres-especes-5` : Liste rouge et réglementaire à l'arrivée ───────────────

describe('story 5 : un lien qui porte une Liste rouge ou un réglementaire', () => {
  it('est lu même sans paramètre de vue', () => {
    const brut = lireLienVueEspeces('?lr=nationale:VU&regl=Protection+nationale')
    expect(brut?.lr).toEqual({ portee: 'nationale', categories: ['VU'] })
    expect(brut?.regl).toEqual(['Protection nationale'])
  })

  it('n’ajoute rien au lien qui n’en porte pas', () => {
    const brut = lireLienVueEspeces('?classe=Aves')!
    expect('lr' in brut).toBe(false)
    expect('regl' in brut).toBe(false)
  })

  it('est confronté au catalogue et au réglage admin', () => {
    const catalogue = [
      { ...CTX.catalogue[0], lr_portees: { nationale: 'VU', europeenne: null, mondiale: null, regionale: [] }, statuts_regl: [{ cd_type_statut: 'PN', label: 'Protection nationale' }] },
      { ...CTX.catalogue[0], cd_ref: 999, lr_portees: null, statuts_regl: [] },
    ]
    const brut = lireLienVueEspeces('?lr=nationale:VU,EN&regl=Protection+nationale&regl=Inconnu')!
    const r = resoudreLienVueEspeces(brut, { ...CTX, catalogue, arbreFilterKeys: ['lr_nationale', 'statuts_regl'] })
    expect(r.lr).toEqual({ portee: 'nationale', region: null, categories: 'VU' })
    expect(r.regl).toBe('Protection nationale')
    // Sans réglage admin : rien n'est posé (le visiteur ne pourrait pas le retirer).
    const sans = resoudreLienVueEspeces(brut, { ...CTX, catalogue })
    expect(sans.lr).toBeNull()
    expect(sans.regl).toBeNull()
  })
})

// ─── Story `backlog-filtres-especes-6` : le tri de la liste à l'arrivée ─────────────────────────

describe('story 6 : un lien qui porte un tri', () => {
  it('est lu même seul (sinon la première écriture de l’adresse l’effacerait)', () => {
    expect(lireLienVueEspeces('?tri=communes')?.tri).toBe('communes')
  })

  it('le défaut ou une valeur hors domaine ne font pas un lien', () => {
    expect(lireLienVueEspeces('?classe=Aves')!.tri).toBeUndefined()
    expect(lireLienVueEspeces('?tri=rare&classe=Aves')!.tri).toBeUndefined()
  })

  it('est retenu si l’admin active le tri, écarté sinon (le visiteur ne pourrait pas le changer)', () => {
    const brut = lireLienVueEspeces('?tri=liste_rouge')!
    expect(resoudreLienVueEspeces(brut, { ...CTX, arbreFilterKeys: ['tri'] }).tri).toBe('liste_rouge')
    expect(resoudreLienVueEspeces(brut, CTX).tri).toBeNull()
    expect(resoudreLienVueEspeces(lireLienVueEspeces('?classe=Aves')!, { ...CTX, arbreFilterKeys: ['tri'] }).tri).toBeNull()
  })

  it('un tri que le catalogue ne permet pas est écarté (années absentes du flux)', () => {
    const brut = lireLienVueEspeces('?tri=derniere_observation')!
    expect(resoudreLienVueEspeces(brut, { ...CTX, arbreFilterKeys: ['tri'] }).tri).toBeNull()
    const avecAnnees = CTX.catalogue.map((e) => ({ ...e, premiere_annee: 1990, derniere_annee: 2001 }))
    expect(resoudreLienVueEspeces(brut, { ...CTX, catalogue: avecAnnees, arbreFilterKeys: ['tri'] }).tri).toBe('derniere_observation')
  })
})

// ─── Story `backlog-filtres-especes-7` : les filtres d'observation à l'arrivée ──────────────────

describe('story 7 : un lien qui porte des années, des mois ou des lieux', () => {
  it('est lu même seul (sinon la première écriture de l’adresse l’effacerait)', () => {
    expect(lireLienVueEspeces('?mois=5,4')?.observation).toEqual({ anneeMin: null, anneeMax: null, mois: [4, 5], lieu: null })
    expect(lireLienVueEspeces('?type_lieu=znieff&lieu=220013')?.observation?.lieu).toEqual({ type: 'znieff', codes: ['220013'] })
  })

  it('un lien sans axe d’observation n’en porte pas', () => {
    expect(lireLienVueEspeces('?classe=Aves')!.observation).toBeUndefined()
    expect(lireLienVueEspeces('?classe=Aves&mois=13')!.observation).toBeUndefined()
  })

  it('chaque axe n’est retenu que si l’admin active son entrée', () => {
    const brut = lireLienVueEspeces('?mois=5&annee_min=2015&type_lieu=com&lieu=80021')!
    expect(resoudreLienVueEspeces(brut, CTX).observation).toBeNull()
    expect(resoudreLienVueEspeces(brut, { ...CTX, arbreFilterKeys: ['mois'] }).observation).toEqual({
      anneeMin: null, anneeMax: null, mois: [5], lieu: null,
    })
    expect(resoudreLienVueEspeces(brut, { ...CTX, arbreFilterKeys: ['annees', 'mois', 'lieu'] }).observation).toEqual({
      anneeMin: 2015, anneeMax: null, mois: [5], lieu: { type: 'com', codes: ['80021'] },
    })
  })
})

// ─── Story `backlog-filtres-especes-9` : le type de lieu doit être proposé par l'instance ────────

describe('story 9 : un lien dont le type de lieu n’est pas proposé', () => {
  const brut = lireLienVueEspeces('?mois=5&type_lieu=znieff&lieu=220013')!
  const cles = ['mois', 'lieu'] as const

  it('écarte le lieu (le sélecteur ne le proposerait pas), garde les autres axes', () => {
    expect(resoudreLienVueEspeces(brut, { ...CTX, arbreFilterKeys: [...cles], typesLieu: ['com', 'epci'] }).observation).toEqual({
      anneeMin: null, anneeMax: null, mois: [5], lieu: null,
    })
  })

  it('le garde quand son type est proposé ; sans liste fournie, aucune contrainte (rétrocompat)', () => {
    expect(resoudreLienVueEspeces(brut, { ...CTX, arbreFilterKeys: [...cles], typesLieu: ['znieff'] }).observation?.lieu).toEqual({
      type: 'znieff', codes: ['220013'],
    })
    expect(resoudreLienVueEspeces(brut, { ...CTX, arbreFilterKeys: [...cles] }).observation?.lieu).toEqual({
      type: 'znieff', codes: ['220013'],
    })
  })
})
