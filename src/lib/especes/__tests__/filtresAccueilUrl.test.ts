// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-1-etat-url` : le module PUR de l'état des filtres de l'accueil
 * Espèce dans l'adresse. Aller-retour (AC2), valeurs hors domaine (AC3), état vide, adresses
 * dérivées (`?from=`, AC5 ; preview, AC6).
 */
import { describe, it, expect } from 'vitest'
import { TERRITOIRE_ORDER } from '@/lib/territoireConfig'
import { parseFromHref } from '@/lib/parseFromHref'
import {
  ETAT_FILTRES_ACCUEIL_VIDE,
  MAX_CODES_LIEU,
  MAX_LONGUEUR_VALEUR,
  MAX_VALEURS_PAR_CLE,
  PARAMS_FILTRES_ACCUEIL,
  TYPES_LIEU_ACCUEIL,
  analyser,
  etatDepuisFiltres,
  hrefAccueilEspeces,
  porteDesFiltres,
  serialiser,
  urlAvecFiltres,
  type EtatFiltresAccueil,
} from '../filtresAccueilUrl'

const V = ETAT_FILTRES_ACCUEIL_VIDE
const etat = (partiel: Partial<Omit<EtatFiltresAccueil, 'taxo'>> & { taxo?: Partial<EtatFiltresAccueil['taxo']> }): EtatFiltresAccueil => ({
  ...V,
  ...partiel,
  taxo: { ...V.taxo, ...(partiel.taxo ?? {}) },
})

// ─── Aller-retour (AC2) ──────────────────────────────────────────────────────

const CAS: Array<[string, EtatFiltresAccueil]> = [
  ['état vide', V],
  ['une classe', etat({ taxo: { classe: ['Aves'] } })],
  ['lignée complète et groupe', etat({
    taxo: { regne: ['Animalia'], phylum: ['Chordata'], classe: ['Aves'], ordre: ['Passeriformes'], famille: ['Turdidae'], groupe: ['Oiseaux'] },
  })],
  ['multi-sélection, ordre de pose conservé', etat({ taxo: { ordre: ['Passeriformes', 'Accipitriformes'], groupe: ['Oiseaux', 'Insectes'] } })],
  ['valeur avec espace, accent, esperluette et virgule', etat({ taxo: { famille: ['Famille & co, ?#'], groupe: ['Mousses et hépatiques'] } })],
  ['Liste rouge', etat({ lr: { portee: 'nationale', categories: ['VU', 'EN', 'CR*'] } })],
  ['réglementaire avec virgule dans le libellé', etat({ regl: ['Protection nationale', 'Directive Habitats, Faune, Flore'] })],
  ['années bornées', etat({ anneeMin: 2010, anneeMax: 2022 })],
  ['année min seule', etat({ anneeMin: 1990 })],
  ['mois', etat({ mois: [4, 5, 12] })],
  ['plusieurs lieux d’un type', etat({ lieu: { type: 'com', codes: ['80021', '80001'] } })],
  ['tri', etat({ tri: 'alphabetique' })],
  ['raccourcis', etat({ raccourcis: ['patrimoniales', 'en_ce_moment'] })],
  ['tous les axes', etat({
    taxo: { classe: ['Aves'], groupe: ['Oiseaux'] },
    lr: { portee: 'regionale', categories: ['NT'] },
    regl: ['Protection nationale'],
    anneeMin: 2000,
    anneeMax: 2024,
    mois: [6],
    lieu: { type: 'znieff', codes: ['220013455'] },
    tri: 'liste_rouge',
    raccourcis: ['nouvelles'],
  })],
]

describe('AC2 : analyser(serialiser(e)) ≡ e', () => {
  it.each(CAS)('%s', (_nom, e) => {
    expect(analyser(serialiser(e))).toEqual(e)
    // …et à travers une vraie adresse, encodage compris.
    expect(analyser(new URL(`https://x.test/especes?${serialiser(e)}`).searchParams)).toEqual(e)
  })

  it('l’état vide donne une adresse nue : aucun paramètre', () => {
    expect([...serialiser(V)]).toEqual([])
    expect(hrefAccueilEspeces(V)).toBe('/especes')
    expect(analyser('')).toEqual(V)
  })

  it('le tri par défaut ne s’écrit pas', () => {
    expect(serialiser(etat({ tri: 'observations' })).has('tri')).toBe(false)
  })

  it('grammaire : valeurs libres RÉPÉTÉES, codes en CSV, `groupe` (pas `group2_inpn`)', () => {
    const p = serialiser(etat({
      taxo: { classe: ['Aves', 'Insecta'], groupe: ['Oiseaux'] },
      regl: ['A', 'B'],
      mois: [4, 5],
      lieu: { type: 'com', codes: ['80021', '80001'] },
      lr: { portee: 'nationale', categories: ['VU', 'EN'] },
    }))
    expect(p.getAll('classe')).toEqual(['Aves', 'Insecta'])
    expect(p.getAll('regl')).toEqual(['A', 'B'])
    expect(p.get('groupe')).toBe('Oiseaux')
    expect(p.has('group2_inpn')).toBe(false)
    expect(p.get('mois')).toBe('4,5')
    expect(p.get('lieu')).toBe('80021,80001')
    expect(p.get('type_lieu')).toBe('com')
    expect(p.get('lr')).toBe('nationale:VU,EN')
  })

  it('même grammaire que le lien de vue livré le 2026-09-30 : un lien déjà partagé se relit', () => {
    const e = analyser('?regne=Animalia&classe=Aves&classe=Insecta&groupe=Oiseaux&zoom=classe:Aves&repr=radial')
    expect(e.taxo.regne).toEqual(['Animalia'])
    expect(e.taxo.classe).toEqual(['Aves', 'Insecta'])
    expect(e.taxo.groupe).toEqual(['Oiseaux'])
  })
})

// ─── Hors domaine (AC3) ──────────────────────────────────────────────────────

describe('AC3 : hors domaine ⇒ ignoré, jamais levé', () => {
  it.each([
    ['clé inconnue', '?foo=bar&group2_inpn=Oiseaux', V],
    ['mois 13, 0, non numérique, décimal', '?mois=13,0,abc,4.5,-1', V],
    ['mois valides gardés, triés, dédoublonnés', '?mois=12,4,13,4', etat({ mois: [4, 12] })],
    ['année non numérique', '?annee_min=deux-mille&annee_max=2e3', V],
    ['année hors plage', '?annee_min=1066&annee_max=9999', V],
    ['bornes croisées', '?annee_min=2020&annee_max=2010', V],
    ['type_lieu hors whitelist', '?type_lieu=departement&lieu=80', V],
    ['lieu sans type', '?lieu=80021', V],
    ['type sans lieu', '?type_lieu=com', V],
    ['codes de lieu malformés écartés', '?type_lieu=com&lieu=80021,../etc,a b,80001', etat({ lieu: { type: 'com', codes: ['80021', '80001'] } })],
    ['portée LR inconnue', '?lr=departementale:VU', V],
    ['LR sans portée', '?lr=VU,EN', V],
    ['LR sans catégorie valide', '?lr=nationale:ZZ,', V],
    ['catégories LR inconnues écartées', '?lr=mondiale:ZZ,EN', etat({ lr: { portee: 'mondiale', categories: ['EN'] } })],
    ['tri inconnu', '?tri=hasard', V],
    ['raccourci inconnu écarté', '?raccourci=patrimoniales,secret', etat({ raccourcis: ['patrimoniales'] })],
    ['valeur taxo vide ou « Inconnu »', '?classe=&ordre=Inconnu&famille=%20%20', V],
    ['encodage invalide', '?classe=%E0%A4%A&mois=%ZZ', analyser('?classe=%E0%A4%A&mois=%ZZ')],
  ])('%s', (_nom, q, attendu) => {
    expect(() => analyser(q)).not.toThrow()
    expect(analyser(q)).toEqual(attendu)
  })

  it('le domaine TAXO n’est pas validé à l’analyse (le catalogue n’est pas chargé)', () => {
    expect(analyser('?classe=Inexistant').taxo.classe).toEqual(['Inexistant'])
  })

  it('valeurs libres bornées : longueur, nombre, doublons', () => {
    const longue = 'x'.repeat(MAX_LONGUEUR_VALEUR + 1)
    expect(analyser(`?classe=${longue}`).taxo.classe).toEqual([])
    const nombreuses = Array.from({ length: MAX_VALEURS_PAR_CLE + 5 }, (_, i) => `ordre=O${i}`).join('&')
    expect(analyser(`?${nombreuses}`).taxo.ordre).toHaveLength(MAX_VALEURS_PAR_CLE)
    expect(analyser('?classe=Aves&classe=%20Aves%20').taxo.classe).toEqual(['Aves'])
  })

  it('codes de lieu bornés', () => {
    const codes = Array.from({ length: MAX_CODES_LIEU + 10 }, (_, i) => String(80000 + i)).join(',')
    expect(analyser(`?type_lieu=com&lieu=${codes}`).lieu?.codes).toHaveLength(MAX_CODES_LIEU)
  })
})

// ─── Pont avec le store ──────────────────────────────────────────────────────

describe('etatDepuisFiltres : le store vers l’adresse', () => {
  it('chaîne, tableau, null', () => {
    const e = etatDepuisFiltres({ selectedClasse: 'Aves', selectedOrdre: ['A', 'B'], selectedFamille: null, selectedGroup2: 'Oiseaux' })
    expect(e).toEqual(etat({ taxo: { classe: ['Aves'], ordre: ['A', 'B'], groupe: ['Oiseaux'] } }))
  })
  it('store vide ⇒ état vide', () => {
    expect(etatDepuisFiltres({})).toEqual(V)
  })
})

describe('porteDesFiltres', () => {
  it('même un paramètre vide ou hors domaine compte ; les paramètres étrangers non', () => {
    expect(porteDesFiltres(new URLSearchParams('classe='))).toBe(true)
    expect(porteDesFiltres(new URLSearchParams('mois=13'))).toBe(true)
    expect(porteDesFiltres(new URLSearchParams('repr=radial&preview=QUJD&zoom=classe:Aves'))).toBe(false)
  })
})

// ─── Adresses dérivées ───────────────────────────────────────────────────────

describe('AC5 : `hrefAccueilEspeces`, la valeur du `?from=`', () => {
  it('porte les filtres et le `repr` hors défaut ; passe `parseFromHref`', () => {
    const href = hrefAccueilEspeces(etat({ taxo: { classe: ['Aves'], groupe: ['Mousses et hépatiques'] } }), { courante: 'radial', defaut: 'tree' })
    expect(href.startsWith('/especes?')).toBe(true)
    expect(new URL(href, 'https://x.test').searchParams.get('repr')).toBe('radial')
    expect(parseFromHref(href)).toBe(href)
  })
  it('`repr` au défaut ⇒ omis', () => {
    expect(hrefAccueilEspeces(V, { courante: 'tree', defaut: 'tree' })).toBe('/especes')
  })
  it('l’état de tous les axes passe `parseFromHref`', () => {
    const [, tous] = CAS[CAS.length - 1]
    const href = hrefAccueilEspeces(tous)
    expect(parseFromHref(href)).toBe(href)
  })
})

describe('revue : l’écriture applique les bornes de la lecture', () => {
  it('`serialiser` écarte inconnu, trop long, doublons et au-delà du plafond ; l’aller-retour est stable', () => {
    const trop = Array.from({ length: MAX_VALEURS_PAR_CLE + 5 }, (_, i) => `Fam${i}`)
    const e = etat({ taxo: { classe: ['Inconnu', ' Aves ', 'Aves', 'x'.repeat(MAX_LONGUEUR_VALEUR + 1)], famille: trop } })
    const rendu = analyser(serialiser(e))
    expect(rendu.taxo.classe).toEqual(['Aves'])
    expect(rendu.taxo.famille).toHaveLength(MAX_VALEURS_PAR_CLE)
    expect(analyser(serialiser(rendu))).toEqual(rendu)
  })
  it('`hrefAccueilEspeces` trop long replie sur `/especes` au lieu d’un `?from=` rejeté', () => {
    const tous = Array.from({ length: MAX_VALEURS_PAR_CLE }, (_, i) => `Été éphémère ${i} ${'é'.repeat(30)}`)
    const href = hrefAccueilEspeces(etat({ taxo: { famille: tous, ordre: tous, classe: tous } }))
    expect(href).toBe('/especes')
  })
})

describe('AC6 : `urlAvecFiltres` remplace les filtres et eux seuls', () => {
  it('`preview` reste présent et UNIQUE, `repr` et les étrangers restent', () => {
    const href = 'https://x.test/especes?preview=QUJD&repr=radial&classe=Aves&mois=4&foo=1'
    const url = new URL(urlAvecFiltres(href, etat({ taxo: { ordre: ['Passeriformes'] } })))
    expect(url.searchParams.getAll('preview')).toEqual(['QUJD'])
    expect(url.searchParams.get('repr')).toBe('radial')
    expect(url.searchParams.get('foo')).toBe('1')
    expect(url.searchParams.has('classe')).toBe(false)
    expect(url.searchParams.has('mois')).toBe(false)
    expect(url.searchParams.get('ordre')).toBe('Passeriformes')
  })
  it('état vide ⇒ plus aucun paramètre de filtre', () => {
    const url = new URL(urlAvecFiltres('https://x.test/especes?classe=Aves&preview=QUJD', V))
    expect(PARAMS_FILTRES_ACCUEIL.some((p) => url.searchParams.has(p))).toBe(false)
    expect(url.search).toBe('?preview=QUJD')
  })
})

describe('garde de parité', () => {
  it('`TYPES_LIEU_ACCUEIL` = `TERRITOIRE_ORDER` (un 8ᵉ type doit être admis ici aussi)', () => {
    expect([...TYPES_LIEU_ACCUEIL]).toEqual(TERRITOIRE_ORDER)
  })
})

// ─── Story `backlog-filtres-especes-5` : Liste rouge (région) et réglementaire ──────────────────

describe('story 5 : la région de la portée régionale', () => {
  it('aller-retour avec une région désignée', () => {
    const e = etat({ lr: { portee: 'regionale', region: 'INSEER32', categories: ['VU', 'EN'] } })
    const p = serialiser(e)
    expect(p.get('lr')).toBe('regionale@INSEER32:VU,EN')
    expect(analyser(p)).toEqual(e)
  })

  it.each<[string, string, EtatFiltresAccueil]>([
    ['région posée sur une autre portée : écartée, la portée reste', '?lr=nationale@INSEER32:VU', etat({ lr: { portee: 'nationale', categories: ['VU'] } })],
    ['région illisible : écartée', '?lr=regionale@<x>:VU', etat({ lr: { portee: 'regionale', categories: ['VU'] } })],
    ['deux régions : aucune retenue', '?lr=regionale@A@B:VU', etat({ lr: { portee: 'regionale', categories: ['VU'] } })],
  ])('%s', (_nom, search, attendu) => {
    expect(analyser(search)).toEqual(attendu)
  })
})

describe('story 5 : etatDepuisFiltres lit la Liste rouge et le réglementaire', () => {
  it('portée, région et catégories du store', () => {
    const e = etatDepuisFiltres({ selectedLrPortee: 'regionale', selectedLrRegion: 'INSEER32', selectedRedListCategory: ['VU', 'EN'] })
    expect(e.lr).toEqual({ portee: 'regionale', region: 'INSEER32', categories: ['VU', 'EN'] })
  })

  it('une région sur une portée non régionale n’est pas écrite', () => {
    const e = etatDepuisFiltres({ selectedLrPortee: 'nationale', selectedLrRegion: 'INSEER32', selectedRedListCategory: 'VU' })
    expect(e.lr).toEqual({ portee: 'nationale', categories: ['VU'] })
  })

  it('une portée sans catégorie, ou des catégories sans portée, ne s’écrivent pas', () => {
    expect(etatDepuisFiltres({ selectedLrPortee: 'nationale', selectedRedListCategory: null }).lr).toBeNull()
    expect(etatDepuisFiltres({ selectedLrPortee: null, selectedRedListCategory: 'VU' }).lr).toBeNull()
    expect(etatDepuisFiltres({ selectedLrPortee: 'nationale', selectedRedListCategory: ['ZZ'] }).lr).toBeNull()
  })

  it('le réglementaire, « Non réglementé » compris', () => {
    const e = etatDepuisFiltres({ selectedStatutReglementaire: ['Protection nationale', 'Non réglementé'] })
    expect(serialiser(e).getAll('regl')).toEqual(['Protection nationale', 'Non réglementé'])
  })
})

describe('story 6 : etatDepuisFiltres lit le tri de la liste', () => {
  it('le tri du store passe dans l’adresse, le défaut ne s’écrit pas', () => {
    expect(etatDepuisFiltres({ selectedTriEspeces: 'communes' }).tri).toBe('communes')
    expect(serialiser(etatDepuisFiltres({ selectedTriEspeces: 'liste_rouge' })).toString()).toBe('tri=liste_rouge')
    expect(serialiser(etatDepuisFiltres({ selectedTriEspeces: 'observations' })).toString()).toBe('')
  })

  it('absent ou hors domaine : le défaut', () => {
    expect(etatDepuisFiltres({ selectedTriEspeces: null }).tri).toBe('observations')
    expect(etatDepuisFiltres({ selectedTriEspeces: 'rare' }).tri).toBe('observations')
  })
})

describe('story 7 : etatDepuisFiltres porte les filtres d’observation', () => {
  it('années, mois, lieux du store vers l’adresse, aller-retour fidèle', () => {
    const etat = etatDepuisFiltres({
      selectedObservationEspeces: { anneeMin: 2010, anneeMax: 2020, mois: [6, 5, 5], lieu: { type: 'com', codes: ['80021', '02001'] } },
    })
    expect(etat).toMatchObject({ anneeMin: 2010, anneeMax: 2020, mois: [5, 6], lieu: { type: 'com', codes: ['80021', '02001'] } })
    expect(analyser(serialiser(etat))).toEqual(etat)
  })

  it('hors domaine écarté, comme à la lecture : l’adresse ne porte jamais plus que ce qui s’applique', () => {
    const etat = etatDepuisFiltres({
      selectedObservationEspeces: { anneeMin: 2021, anneeMax: 2020, mois: [0, 13], lieu: { type: 'region', codes: ['32'] } },
    })
    expect(etat).toMatchObject({ anneeMin: null, anneeMax: null, mois: [], lieu: null })
    expect(serialiser(etat).toString()).toBe('')
  })
})
