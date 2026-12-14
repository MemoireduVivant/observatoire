// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect, vi, afterEach } from 'vitest'
import { generateTerritoireShareLink, generateComparisonShareLink, generateEmbedUrl, applyFiltersFromURL, encodeMetaToBase64url, decodeMetaFromBase64url, encodeCiteToBase64url, decodeCiteFromBase64url, encodeChoroplethFiltreToParams, parseChoroplethFiltreFromParams, parseChoroplethUrlState, encodeChoroplethNoneParam, hasChoroplethUrlSignal, decideChoroplethBootstrap, parseChoroplethRampFromParams, encodeChoroplethRampParam } from '../urlUtils'
import type { ChoroplethFiltre } from '@/lib/choroplethTaxo'
import type { ChoroplethDefaultResolved } from '@/lib/choroplethDefault'
import { CHOROPLETH_RAMPS } from '@/lib/choroplethColors'

// jsdom fournit window.location avec origin = 'http://localhost:3000' (port Next.js par défaut)
const BASE = window.location.origin

afterEach(() => {
  history.pushState({}, '', '/')
})

// --- Shim d'URL du filtre choroplèthe 1D (story backlog-choropleth-b, AC13/D3) ---

describe('shim URL choroplèthe (AC13)', () => {
  it('cas 1 — format neuf : round-trip encode → parse préserve rang/id/label (dont nom d\'espèce)', () => {
    const filtre: ChoroplethFiltre = { kind: 'espece', rang: 'espece', id: 60585, label: 'Vulpes vulpes' }
    const params = encodeChoroplethFiltreToParams(filtre)
    // Écriture = format neuf uniquement (jamais le quadruplet legacy).
    expect(params.get('choroRang')).toBe('espece')
    expect(params.get('choroValeur')).toBe('60585')
    expect(params.has('group2')).toBe(false)
    expect(params.has('cd_ref')).toBe(false)
    expect(parseChoroplethFiltreFromParams(params)).toEqual(filtre)
  })

  it('cas 1 bis — round-trip supra (groupe)', () => {
    const filtre: ChoroplethFiltre = { kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux' }
    expect(parseChoroplethFiltreFromParams(encodeChoroplethFiltreToParams(filtre))).toEqual(filtre)
  })

  it('cas 2 — ancien format COMPLET → neuf : niveau le plus profond (cd_ref → espèce) gagne', () => {
    const params = new URLSearchParams('group2=Oiseaux&ordre=Passeriformes&famille=Corvidae&cd_ref=123')
    expect(parseChoroplethFiltreFromParams(params)).toEqual({
      kind: 'espece', rang: 'espece', id: 123, label: '123',
    })
  })

  it('cas 3 — ancien format à niveau INTERMÉDIAIRE (groupe seul, sans espèce) → filtre groupe', () => {
    const params = new URLSearchParams('group2=Oiseaux')
    expect(parseChoroplethFiltreFromParams(params)).toEqual({
      kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux',
    })
  })

  it('legacy avec niveau profond invalide (cd_ref=abc) → retombe gracieusement sur le niveau supérieur', () => {
    const params = new URLSearchParams('group2=Oiseaux&ordre=Passeriformes&cd_ref=abc')
    expect(parseChoroplethFiltreFromParams(params)).toEqual({
      kind: 'supra', rang: 'ordre', id: 'Passeriformes', label: 'Passeriformes',
    })
  })

  it('lien de la fausse espèce (choroValeur=0) → aucun filtre, jamais une carte grise (backlog-noms-fr-0)', () => {
    const params = new URLSearchParams('choroRang=espece&choroValeur=0&choroLabel=Amphibia')
    expect(parseChoroplethFiltreFromParams(params)).toBeNull()
  })

  it('aucun param exploitable → null', () => {
    expect(parseChoroplethFiltreFromParams(new URLSearchParams(''))).toBeNull()
    // 'Inconnu' est un bucket sans valeur → ignoré (pas de filtre fantôme).
    expect(parseChoroplethFiltreFromParams(new URLSearchParams('group2=Inconnu'))).toBeNull()
  })
})

// --- Défaut choroplèthe accueil : ?choro=none + précédence (story backlog-choropleth-d, AC3/D3) ---

describe('parseChoroplethUrlState — lecture URL accueil (D3)', () => {
  it('URL vide → aucun signal (metric null, filtre null, none false)', () => {
    const s = parseChoroplethUrlState(new URLSearchParams(''))
    expect(s).toEqual({ metric: null, filtre: null, none: false, ramp: null })
    expect(hasChoroplethUrlSignal(s)).toBe(false)
  })

  it('?metric=species seul → metric species, signal présent', () => {
    const s = parseChoroplethUrlState(new URLSearchParams('metric=species'))
    expect(s.metric).toBe('species')
    expect(hasChoroplethUrlSignal(s)).toBe(true)
  })

  it('?metric=garbage → metric null (whitelist stricte)', () => {
    expect(parseChoroplethUrlState(new URLSearchParams('metric=garbage')).metric).toBeNull()
  })

  it('TOUTE analyse déclarée est LISIBLE dans l\'URL — whitelist dérivée, pas recopiée', () => {
    // ⚠️ Revue adverse de `backlog-choroplethe-analyses-generiques` : ce parseur portait
    // `m === 'obs' || m === 'species'`, deux littéraux codés en dur. Un lien partagé sur une
    // troisième analyse était donc IGNORÉ en silence — le destinataire ouvrait le défaut
    // admin, une AUTRE carte que celle de l'expéditeur, sans un mot.
    //
    // ⚠️ Itère `CHOROPLETH_RAMPS` (whitelist serveur-safe que le compilateur force à couvrir
    // tout le registre) : c'est ce qui fait MORDRE ce test le jour d'une 3ᵉ analyse.
    for (const id of Object.keys(CHOROPLETH_RAMPS)) {
      expect(parseChoroplethUrlState(new URLSearchParams(`metric=${id}`)).metric).toBe(id)
    }
  })

  it('D3 — ?choro=none SANS filtre → none true (marqueur « vide » explicite)', () => {
    const s = parseChoroplethUrlState(new URLSearchParams('choro=none'))
    expect(s).toEqual({ metric: null, filtre: null, none: true, ramp: null })
    expect(hasChoroplethUrlSignal(s)).toBe(true)
  })

  it('D3 — distinction absence / vide : « pas de paramètre » ≠ « ?choro=none »', () => {
    // Le cœur de D3 : sans marqueur, on ne peut jamais partager « sans filtre » depuis une
    // instance qui applique un défaut. Les deux états DOIVENT être distinguables.
    const absence = parseChoroplethUrlState(new URLSearchParams(''))
    const vide = parseChoroplethUrlState(new URLSearchParams('choro=none'))
    expect(absence.none).toBe(false)
    expect(vide.none).toBe(true)
  })

  it('D3 — un filtre concurrent PRIME sur ?choro=none (présence ≠ absence)', () => {
    const s = parseChoroplethUrlState(new URLSearchParams('choro=none&choroRang=famille&choroValeur=Canidae&choroLabel=Canid%C3%A9s'))
    expect(s.filtre).toEqual({ kind: 'supra', rang: 'famille', id: 'Canidae', label: 'Canidés' })
    expect(s.none).toBe(false)
  })

  it('round-trip ?choro=none : encode → parse préserve none', () => {
    const params = encodeChoroplethNoneParam()
    expect(params.get('choro')).toBe('none')
    expect(parseChoroplethUrlState(params).none).toBe(true)
  })
})

describe('decideChoroplethBootstrap — précédence URL > défaut > OFF (AC3, le vrai risque)', () => {
  const defautSpeciesAves: ChoroplethDefaultResolved = {
    metric: 'species',
    filtre: { kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux' },
  }

  it('AC3 cas 1 — aucun paramètre choro + défaut {species, Oiseaux} → le défaut s\'applique', () => {
    const url = parseChoroplethUrlState(new URLSearchParams(''))
    expect(decideChoroplethBootstrap(url, defautSpeciesAves)).toEqual({
      metric: 'species',
      filtre: { kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux' },
    })
  })

  it('AC3 cas 2 — ?choro=none + défaut {species, Oiseaux} → choroplèthe SANS filtre', () => {
    const url = parseChoroplethUrlState(new URLSearchParams('choro=none'))
    expect(decideChoroplethBootstrap(url, defautSpeciesAves)).toEqual({ metric: 'obs', filtre: null })
  })

  it('AC3 cas 3 — ?metric=obs&rang=famille&valeur=Canidae + défaut {species, Oiseaux} → l\'URL gagne', () => {
    const url = parseChoroplethUrlState(new URLSearchParams('metric=obs&choroRang=famille&choroValeur=Canidae&choroLabel=Canidae'))
    expect(decideChoroplethBootstrap(url, defautSpeciesAves)).toEqual({
      metric: 'obs',
      filtre: { kind: 'supra', rang: 'famille', id: 'Canidae', label: 'Canidae' },
    })
  })

  it('AC7 — ni URL ni défaut (vierge) → null (choroplèthe OFF, comportement actuel)', () => {
    const url = parseChoroplethUrlState(new URLSearchParams(''))
    expect(decideChoroplethBootstrap(url, null)).toBeNull()
  })

  it('URL avec filtre mais sans metric → metric repli obs (l\'URL gagne quand même)', () => {
    const url = parseChoroplethUrlState(new URLSearchParams('choroRang=groupe&choroValeur=Oiseaux&choroLabel=Oiseaux'))
    expect(decideChoroplethBootstrap(url, defautSpeciesAves)).toEqual({
      metric: 'obs',
      filtre: { kind: 'supra', rang: 'groupe', id: 'Oiseaux', label: 'Oiseaux' },
    })
  })
})

// --- encodeMetaToBase64url / decodeMetaFromBase64url ---

describe('encodeMetaToBase64url / decodeMetaFromBase64url', () => {
  it('aller-retour : encode puis décode un objet JSON Tiptap simple', () => {
    const tiptapDoc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Bonjour monde' }] }] }
    const encoded = encodeMetaToBase64url(tiptapDoc)
    expect(typeof encoded).toBe('string')
    expect(encoded.length).toBeGreaterThan(0)
    // Pas de caractères non-URL-safe
    expect(encoded).not.toMatch(/[+/=]/)
    const decoded = decodeMetaFromBase64url(encoded)
    expect(decoded).toEqual(tiptapDoc)
  })

  it('encode et décode un objet avec des caractères UTF-8 (accents)', () => {
    const obj = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Données écologiques à préserver — forêt' }] }] }
    const encoded = encodeMetaToBase64url(obj)
    expect(decodeMetaFromBase64url(encoded)).toEqual(obj)
  })

  it('décodeMetaFromBase64url retourne null pour une chaîne invalide', () => {
    expect(decodeMetaFromBase64url('not-valid-base64url!!!')).toBeNull()
  })

  it('décodeMetaFromBase64url retourne null pour du JSON invalide', () => {
    // base64url d'une chaîne qui n'est pas du JSON valide
    const notJson = btoa('this is not json').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    expect(decodeMetaFromBase64url(notJson)).toBeNull()
  })
})

// --- generateTerritoireShareLink ---

describe('generateTerritoireShareLink', () => {
  it('génère un lien de territoire sans filtre', () => {
    expect(generateTerritoireShareLink('znieff', 'FR220080001', {})).toBe(
      `${BASE}/territoire/znieff/FR220080001`
    )
  })

  it('génère un lien avec le bon chemin de territoire', () => {
    const link = generateTerritoireShareLink('epci', '200066587', { selectedGroupe: 'Oiseaux' })
    expect(link).toContain('/territoire/epci/200066587')
    expect(link).toContain('selectedGroupe=Oiseaux')
  })

  it('encode selectedMois en numéro', () => {
    const link = generateTerritoireShareLink('ens', 'ENS_001', { selectedMois: ['Février'] })
    expect(link).toContain('selectedMois=2')
  })
})

// --- generateTerritoireShareLink avec metaContent ---

describe('generateTerritoireShareLink — meta', () => {
  it('ajoute ?meta= quand metaContent est fourni avec du contenu', () => {
    const metaContent = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Bienvenue' }] }] }
    const link = generateTerritoireShareLink('com', '80021', {}, undefined, metaContent)
    expect(link).toContain('meta=')
    // La valeur doit être URL-safe (pas de + ni /)
    const url = new URL(link)
    const metaParam = url.searchParams.get('meta')!
    expect(metaParam).not.toMatch(/[+/=]/)
    // Aller-retour
    expect(decodeMetaFromBase64url(metaParam)).toEqual(metaContent)
  })

  it('n\'ajoute pas ?meta= quand metaContent est absent', () => {
    const link = generateTerritoireShareLink('com', '80021', {})
    expect(link).not.toContain('meta')
  })

  it('combine filtres, stats et meta dans la même URL', () => {
    const metaContent = { type: 'doc', content: [] }
    const link = generateTerritoireShareLink('znieff', 'FR220', { selectedGroupe: 'Oiseaux' }, ['groupes'], metaContent)
    expect(link).toContain('selectedGroupe=Oiseaux')
    expect(link).toContain('stats=groupes')
    expect(link).toContain('meta=')
  })
})

// --- generateEmbedUrl ---

describe('generateEmbedUrl', () => {
  it('génère une URL embed sans filtre', () => {
    expect(generateEmbedUrl('znieff', 'FR220080001', 'groupes', {})).toBe(
      `${BASE}/embed/znieff/FR220080001/groupes`
    )
  })

  it('encode les filtres actifs en query string', () => {
    const url = generateEmbedUrl('com', '80021', 'phenologie', { selectedGroupe: 'Oiseaux' })
    expect(url).toContain('/embed/com/80021/phenologie')
    expect(url).toContain('selectedGroupe=Oiseaux')
  })

  it('encode selectedMois en numéro', () => {
    const url = generateEmbedUrl('ens', 'ENS_001', 'groupes', { selectedMois: ['Février', 'Mars'] })
    expect(url).toContain('selectedMois=2%2C3')
  })

  it('encode les filtres multi-valeur en CSV', () => {
    const url = generateEmbedUrl('epci', '200066587', 'listesRouges', { selectedRedListCategory: ['CR', 'EN'] })
    expect(url).toContain('selectedRedListCategory=CR%2CEN')
  })

  it('ignore activeFilters et les valeurs null', () => {
    const url = generateEmbedUrl('com', '80021', 'groupes', {
      selectedGroupe: 'Oiseaux',
      selectedMois: null,
      activeFilters: ['selectedGroupe'],
    })
    expect(url).toContain('selectedGroupe=Oiseaux')
    expect(url).not.toContain('activeFilters')
    expect(url).not.toContain('selectedMois')
  })
})

// --- generateTerritoireShareLink avec statsOrder ---

describe('generateTerritoireShareLink — stats', () => {
  it('encode statsOrder dans le paramètre stats', () => {
    const link = generateTerritoireShareLink('com', '80001', {}, ['groupes', 'phenologie'])
    expect(link).toContain('stats=groupes%2Cphenologie')
  })

  it('n\'ajoute pas le paramètre stats si statsOrder est vide', () => {
    const link = generateTerritoireShareLink('com', '80001', {}, [])
    expect(link).not.toContain('stats')
  })

  it('n\'ajoute pas le paramètre stats si statsOrder est absent', () => {
    const link = generateTerritoireShareLink('com', '80001', {})
    expect(link).not.toContain('stats')
  })

  it('combine filtres et stats dans la même URL', () => {
    const link = generateTerritoireShareLink('znieff', 'FR220', { selectedGroupe: 'Oiseaux' }, ['groupes'])
    expect(link).toContain('selectedGroupe=Oiseaux')
    expect(link).toContain('stats=groupes')
  })
})

// --- encodeCiteToBase64url / decodeCiteFromBase64url ---

describe('encodeCiteToBase64url / decodeCiteFromBase64url', () => {
  it('aller-retour : encode puis décode une chaîne simple', () => {
    const text = 'Observatoire Exemple / Source Exemple (2026). Données naturalistes.'
    const encoded = encodeCiteToBase64url(text)
    expect(typeof encoded).toBe('string')
    expect(encoded).not.toMatch(/[+/=]/)
    expect(decodeCiteFromBase64url(encoded)).toBe(text)
  })

  it('encode et décode une chaîne avec accents et caractères spéciaux', () => {
    const text = 'Données écologiques — forêt à préserver (2026)'
    expect(decodeCiteFromBase64url(encodeCiteToBase64url(text))).toBe(text)
  })

  it('decodeCiteFromBase64url retourne null pour une chaîne invalide', () => {
    expect(decodeCiteFromBase64url('!!!invalid!!!')).toBeNull()
  })

  it('retourne une chaîne (pas un objet JSON) — différent de decodeMetaFromBase64url', () => {
    const text = 'Ma citation'
    const decoded = decodeCiteFromBase64url(encodeCiteToBase64url(text))
    expect(typeof decoded).toBe('string')
  })
})

// --- generateTerritoireShareLink avec shareOptions ---

describe('generateTerritoireShareLink — shareOptions', () => {
  it('ajoute ?cite= quand shareOptions.cite est fourni', () => {
    const cite = 'Observatoire Exemple (2026). Données naturalistes.'
    const link = generateTerritoireShareLink('com', '80001', {}, undefined, undefined, { cite })
    expect(link).toContain('cite=')
    const url = new URL(link)
    const citeParam = url.searchParams.get('cite')!
    expect(citeParam).not.toMatch(/[+/=]/)
    expect(decodeCiteFromBase64url(citeParam)).toBe(cite)
  })

  it('n\'ajoute pas ?cite= quand shareOptions.cite est absent', () => {
    const link = generateTerritoireShareLink('com', '80001', {}, undefined, undefined, {})
    expect(link).not.toContain('cite=')
  })

  it('ajoute ?view=present quand viewPresent est true', () => {
    const link = generateTerritoireShareLink('com', '80001', {}, undefined, undefined, { viewPresent: true })
    expect(link).toContain('view=present')
  })

  it('n\'ajoute pas ?view= quand viewPresent est false/absent', () => {
    const link = generateTerritoireShareLink('com', '80001', {}, undefined, undefined, { viewPresent: false })
    expect(link).not.toContain('view=')
  })

  it('ajoute ?lock=1 quand lock est true', () => {
    const link = generateTerritoireShareLink('com', '80001', {}, undefined, undefined, { lock: true })
    expect(link).toContain('lock=1')
  })

  it('ajoute ?expires= quand expiresMs est fourni', () => {
    const ts = 1800000000000
    const link = generateTerritoireShareLink('com', '80001', {}, undefined, undefined, { expiresMs: ts })
    expect(link).toContain(`expires=${ts}`)
  })

  it('ajoute ?pin= quand pinHash est fourni', () => {
    const hash = 'abc123def456'
    const link = generateTerritoireShareLink('com', '80001', {}, undefined, undefined, { pinHash: hash })
    expect(link).toContain(`pin=${hash}`)
  })

  it('ajoute ?action=pdf quand action est "pdf"', () => {
    const link = generateTerritoireShareLink('com', '80001', {}, undefined, undefined, { action: 'pdf' })
    expect(link).toContain('action=pdf')
  })

  it('ajoute ?action=synthese et ?action=donnees correctement', () => {
    const link1 = generateTerritoireShareLink('com', '80001', {}, undefined, undefined, { action: 'synthese' })
    const link2 = generateTerritoireShareLink('com', '80001', {}, undefined, undefined, { action: 'donnees' })
    expect(link1).toContain('action=synthese')
    expect(link2).toContain('action=donnees')
  })

  it('combine plusieurs shareOptions dans la même URL', () => {
    const link = generateTerritoireShareLink('znieff', 'FR220', {}, undefined, undefined, {
      viewPresent: true,
      lock: true,
      action: 'pdf',
    })
    expect(link).toContain('view=present')
    expect(link).toContain('lock=1')
    expect(link).toContain('action=pdf')
  })

  it('n\'affecte pas les appelants existants (6ème paramètre optionnel)', () => {
    const link = generateTerritoireShareLink('com', '80001', { selectedGroupe: 'Oiseaux' }, ['groupes'])
    expect(link).toContain('selectedGroupe=Oiseaux')
    expect(link).toContain('stats=groupes')
    expect(link).not.toContain('cite=')
    expect(link).not.toContain('lock=')
  })
})

// --- generateComparisonShareLink ---

describe('generateComparisonShareLink', () => {
  it('génère un lien avec /comparaison et compareWith quand codeComparison est fourni', () => {
    const link = generateComparisonShareLink('com', '80021', '80001', {})
    expect(link).toContain('/territoire/com/80021/comparaison')
    expect(link).toContain('compareWith=80001')
  })

  it('n\'ajoute pas compareWith si codeComparison est null', () => {
    const link = generateComparisonShareLink('znieff', 'FR220', null, {})
    expect(link).toContain('/territoire/znieff/FR220/comparaison')
    expect(link).not.toContain('compareWith')
  })

  it('encode les filtres actifs dans l\'URL', () => {
    const link = generateComparisonShareLink('epci', '200066587', '200012345', { selectedGroupe: 'Oiseaux' })
    expect(link).toContain('/territoire/epci/200066587/comparaison')
    expect(link).toContain('compareWith=200012345')
    expect(link).toContain('selectedGroupe=Oiseaux')
  })

  it('retourne l\'URL sans query string si aucun filtre et pas de codeComparison', () => {
    const link = generateComparisonShareLink('com', '80021', null, {})
    expect(link).toBe(`${BASE}/territoire/com/80021/comparaison`)
  })

  it('n\'ajoute pas compareWith si codeComparison est une chaîne vide', () => {
    const link = generateComparisonShareLink('com', '80021', '', {})
    expect(link).not.toContain('compareWith')
    expect(link).toBe(`${BASE}/territoire/com/80021/comparaison`)
  })
})

// --- applyFiltersFromURL ---

describe('applyFiltersFromURL', () => {
  it('n\'appelle pas setFilter si la query string est vide', () => {
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).not.toHaveBeenCalled()
  })

  it('applique un filtre simple depuis l\'URL', () => {
    history.pushState({}, '', '?selectedGroupe=Oiseaux')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    // R6 AC6 : bootstrap URL passe `{ force: true }` pour contourner la garde isViewLocked
    expect(setFilter).toHaveBeenCalledWith('selectedGroupe', 'Oiseaux', { force: true })
  })

  it('ignore activeFilters dans l\'URL', () => {
    history.pushState({}, '', '?activeFilters=foo&selectedGroupe=Plantes')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    const calls = setFilter.mock.calls.map(([key]) => key)
    expect(calls).not.toContain('activeFilters')
    expect(calls).toContain('selectedGroupe')
  })

  it('convertit anneeDebut et anneeFin en nombre entier', () => {
    history.pushState({}, '', '?anneeDebut=2015&anneeFin=2023')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).toHaveBeenCalledWith('anneeDebut', 2015, { force: true })
    expect(setFilter).toHaveBeenCalledWith('anneeFin', 2023, { force: true })
  })

  it('convertit un seul mois numérique en nombre', () => {
    history.pushState({}, '', '?selectedMois=6')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).toHaveBeenCalledWith('selectedMois', 6, { force: true })
  })

  it('convertit plusieurs mois numériques en tableau de nombres', () => {
    history.pushState({}, '', '?selectedMois=1%2C3%2C12')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).toHaveBeenCalledWith('selectedMois', [1, 3, 12], { force: true })
  })

  // Un lien partagé après un clic sur une année porte `selectedAnnee=2023` : restaurée en chaîne,
  // l'année ne valait aucune ligne (`'2023' !== 2023`) et la page s'ouvrait à zéro partout.
  it('convertit une seule année en nombre', () => {
    history.pushState({}, '', '?selectedAnnee=2023')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).toHaveBeenCalledWith('selectedAnnee', 2023, { force: true })
  })

  it('convertit plusieurs années en tableau de nombres', () => {
    history.pushState({}, '', '?selectedAnnee=2022%2C2023')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).toHaveBeenCalledWith('selectedAnnee', [2022, 2023], { force: true })
  })

  it('écarte une année non numérique au lieu de poser un filtre à zéro résultat', () => {
    history.pushState({}, '', '?selectedAnnee=deux-mille')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter.mock.calls.map(([key]) => key)).not.toContain('selectedAnnee')
  })

  it('applique plusieurs filtres en un seul appel', () => {
    history.pushState({}, '', '?selectedGroupe=Oiseaux&anneeDebut=2020')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).toHaveBeenCalledTimes(2)
  })

  it('ignore le paramètre stats pour setFilter', () => {
    history.pushState({}, '', '?stats=groupes%2Cphenologie&selectedGroupe=Oiseaux')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    const calledKeys = setFilter.mock.calls.map(([k]) => k)
    expect(calledKeys).not.toContain('stats')
    expect(calledKeys).toContain('selectedGroupe')
  })

  it('appelle setStatsFromURL avec les clés ordonnées depuis ?stats=', () => {
    history.pushState({}, '', '?stats=groupes%2Cphenologie%2ClistesRouges')
    const setFilter = vi.fn()
    const setStatsFromURL = vi.fn()
    applyFiltersFromURL(setFilter, setStatsFromURL)
    expect(setStatsFromURL).toHaveBeenCalledWith(['groupes', 'phenologie', 'listesRouges'])
  })

  it('n\'appelle pas setStatsFromURL si ?stats= est absent', () => {
    history.pushState({}, '', '?selectedGroupe=Oiseaux')
    const setFilter = vi.fn()
    const setStatsFromURL = vi.fn()
    applyFiltersFromURL(setFilter, setStatsFromURL)
    expect(setStatsFromURL).not.toHaveBeenCalled()
  })

  it('fonctionne sans setStatsFromURL (rétrocompatibilité)', () => {
    history.pushState({}, '', '?stats=groupes&selectedGroupe=Oiseaux')
    const setFilter = vi.fn()
    expect(() => applyFiltersFromURL(setFilter)).not.toThrow()
    expect(setFilter).toHaveBeenCalledWith('selectedGroupe', 'Oiseaux', { force: true })
  })

  it('ignore le paramètre meta pour setFilter', () => {
    history.pushState({}, '', '?meta=abc123&selectedGroupe=Plantes')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    const calledKeys = setFilter.mock.calls.map(([k]) => k)
    expect(calledKeys).not.toContain('meta')
    expect(calledKeys).toContain('selectedGroupe')
  })

  it('ignore les paramètres 5.2b (cite, view, lock, expires, pin, action) pour setFilter', () => {
    history.pushState({}, '', '?cite=abc&view=present&lock=1&expires=9999&pin=deadbeef&action=pdf&selectedGroupe=Oiseaux')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    const calledKeys = setFilter.mock.calls.map(([k]) => k)
    expect(calledKeys).not.toContain('cite')
    expect(calledKeys).not.toContain('view')
    expect(calledKeys).not.toContain('lock')
    expect(calledKeys).not.toContain('expires')
    expect(calledKeys).not.toContain('pin')
    expect(calledKeys).not.toContain('action')
    expect(calledKeys).toContain('selectedGroupe')
  })

  it('ignore le paramètre from (5.2c) pour setFilter', () => {
    history.pushState({}, '', '?from=dGVzdEBleGFtcGxlLmZy&selectedGroupe=Oiseaux')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    const calledKeys = setFilter.mock.calls.map(([k]) => k)
    expect(calledKeys).not.toContain('from')
    expect(calledKeys).toContain('selectedGroupe')
  })

  // ─── Propagation choroplèthe → territoire (Story 7.12) ───────────────────

  it('mappe group2 → selectedGroup2 (propagation choroplèthe)', () => {
    history.pushState({}, '', '?group2=Oiseaux')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).toHaveBeenCalledWith('selectedGroup2', 'Oiseaux', { force: true })
    const calledKeys = setFilter.mock.calls.map(([k]) => k)
    expect(calledKeys).not.toContain('group2')
  })

  it('mappe cd_ref → selectedEspece (propagation espèce choroplèthe)', () => {
    history.pushState({}, '', '?cd_ref=4587')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).toHaveBeenCalledWith('selectedEspece', '4587', { force: true })
    const calledKeys = setFilter.mock.calls.map(([k]) => k)
    expect(calledKeys).not.toContain('cd_ref')
  })

  it('group2 et cd_ref combinés : les deux sont bien mappés', () => {
    history.pushState({}, '', '?group2=Oiseaux&cd_ref=4587')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    const calledKeys = setFilter.mock.calls.map(([k]) => k)
    expect(calledKeys).toContain('selectedGroup2')
    expect(calledKeys).toContain('selectedEspece')
    expect(calledKeys).not.toContain('group2')
    expect(calledKeys).not.toContain('cd_ref')
  })

  it('mappe ordre → selectedOrdre et famille → selectedFamille', () => {
    history.pushState({}, '', '?group2=Oiseaux&ordre=Passériformes&famille=Turdidae')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    const calls = Object.fromEntries(setFilter.mock.calls.map(c => [c[0], c[1]]))
    expect(calls.selectedGroup2).toBe('Oiseaux')
    expect(calls.selectedOrdre).toBe('Passériformes')
    expect(calls.selectedFamille).toBe('Turdidae')
  })

  it('précédence cd_ref vs selectedEspece : cd_ref gagne (l\'autre est ignoré du loop)', () => {
    history.pushState({}, '', '?cd_ref=4587&selectedEspece=12345')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    const especeValues = setFilter.mock.calls.filter(c => c[0] === 'selectedEspece').map(c => c[1])
    // selectedEspece n'est appliqué qu'une fois — la valeur de cd_ref (4587), pas la valeur URL 12345
    expect(especeValues).toEqual(['4587'])
  })
})

// ─── Lot 1 hardening URL (backlog-cleanup-url-hardening) ─────────────────────

describe('applyFiltersFromURL — AC1 garde "Inconnu" transverse', () => {
  it('skip un filtre simple `?ordre=Inconnu`', () => {
    history.pushState({}, '', '?ordre=Inconnu')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    // ordre cascade : sanitize → null → setFilter pas appelé pour selectedOrdre
    const calledKeys = setFilter.mock.calls.map(([k]) => k)
    expect(calledKeys).not.toContain('selectedOrdre')
  })

  it('skip un filtre simple `?selectedFamille=Inconnu`', () => {
    history.pushState({}, '', '?selectedFamille=Inconnu')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).not.toHaveBeenCalled()
  })

  it('retire `Inconnu` d\'un array : `?selectedFamille=Coleoptera,Inconnu` → `[Coleoptera]`', () => {
    history.pushState({}, '', '?selectedFamille=Coleoptera%2CInconnu')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).toHaveBeenCalledWith('selectedFamille', ['Coleoptera'], { force: true })
  })

  it('skip si l\'array ne contient que `Inconnu` : `?selectedOrdre=Inconnu,Inconnu`', () => {
    history.pushState({}, '', '?selectedOrdre=Inconnu%2CInconnu')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    const calledKeys = setFilter.mock.calls.map(([k]) => k)
    expect(calledKeys).not.toContain('selectedOrdre')
  })

  it('cascade choroplèthe sanitize `?cd_ref=Inconnu`', () => {
    history.pushState({}, '', '?cd_ref=Inconnu')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    const calledKeys = setFilter.mock.calls.map(([k]) => k)
    expect(calledKeys).not.toContain('selectedEspece')
    expect(calledKeys).not.toContain('cd_ref')
  })

  it('case-insensitive : `?ordre=inconnu` est skip aussi', () => {
    history.pushState({}, '', '?ordre=inconnu')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    const calledKeys = setFilter.mock.calls.map(([k]) => k)
    expect(calledKeys).not.toContain('selectedOrdre')
  })

  // Code review patches (P5) — couverture des 2 derniers params de la liste AC1.2
  // (`?selectedGroup2=`, `?selectedEspece=`) qui passent par le generic loop.
  it('skip un filtre simple `?selectedGroup2=Inconnu` (generic loop)', () => {
    history.pushState({}, '', '?selectedGroup2=Inconnu')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    const calledKeys = setFilter.mock.calls.map(([k]) => k)
    expect(calledKeys).not.toContain('selectedGroup2')
  })

  it('skip un filtre simple `?selectedEspece=Inconnu` (generic loop)', () => {
    history.pushState({}, '', '?selectedEspece=Inconnu')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    const calledKeys = setFilter.mock.calls.map(([k]) => k)
    expect(calledKeys).not.toContain('selectedEspece')
  })

  // Code review patch (P8) — `?ordre=%20%20%20` (whitespace-only) ne doit pas poser
  // un filtre = '   ' string blanche (sanitizeCascadeValue trim+empty-check).
  it('skip whitespace-only `?ordre=%20%20%20` (single-value path trim)', () => {
    history.pushState({}, '', '?ordre=%20%20%20')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    const calledKeys = setFilter.mock.calls.map(([k]) => k)
    expect(calledKeys).not.toContain('selectedOrdre')
  })
})

describe('applyFiltersFromURL — AC2 excludeIncompleteYear boolean parsing', () => {
  it('parse `?excludeIncompleteYear=true` → boolean true', () => {
    history.pushState({}, '', '?excludeIncompleteYear=true')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).toHaveBeenCalledWith('excludeIncompleteYear', true, { force: true })
  })

  it('parse `?excludeIncompleteYear=false` → boolean false', () => {
    history.pushState({}, '', '?excludeIncompleteYear=false')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).toHaveBeenCalledWith('excludeIncompleteYear', false, { force: true })
  })

  it('skip si la valeur n\'est pas `true` ou `false` (anti-pollution string `\'true\'`)', () => {
    history.pushState({}, '', '?excludeIncompleteYear=garbage')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).not.toHaveBeenCalled()
  })

  it('case-insensitive : `?excludeIncompleteYear=TRUE` parse aussi', () => {
    history.pushState({}, '', '?excludeIncompleteYear=TRUE')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).toHaveBeenCalledWith('excludeIncompleteYear', true, { force: true })
  })

  it('round-trip : encodeFiltersToParams omet `excludeIncompleteYear` (clé excluable)', () => {
    // `excludeIncompleteYear` est dans EXCLUDABLE_FILTER_KEYS — encodeFiltersToParams
    // ne l'émet jamais. Donc le contrat aller-retour est : URL n'écrit pas la clé,
    // mais peut la lire (cas legacy bookmark / partage v0.1.0-rc).
    const link = generateTerritoireShareLink('com', '80021', { excludeIncompleteYear: true } as Parameters<typeof generateTerritoireShareLink>[2])
    expect(link).not.toContain('excludeIncompleteYear')
  })

  // Code review patch (P6) — vrai test round-trip côté parser : un URL legacy
  // contenant la clé doit la restaurer correctement (lecture).
  it('round-trip parser : URL `?excludeIncompleteYear=true` → setFilter(true)', () => {
    history.pushState({}, '', '?excludeIncompleteYear=true')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).toHaveBeenCalledWith('excludeIncompleteYear', true, { force: true })
  })

  // Code review patch (P1) — régression critique : `?excludeIncompleteYear=true,false`
  // tombait dans le comma-branch AVANT le boolean parser, injectant un string array
  // dans un boolean field. La branche dédiée doit être prioritaire et skip ce payload.
  it('payload `?excludeIncompleteYear=true,false` (comma) → skip (pas de string array injecté)', () => {
    history.pushState({}, '', '?excludeIncompleteYear=true%2Cfalse')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).not.toHaveBeenCalled()
  })
})

describe('applyFiltersFromURL — AC3 cascade comma-split', () => {
  it('`?ordre=Coleoptera,Lepidoptera` cascade → array', () => {
    history.pushState({}, '', '?ordre=Coleoptera%2CLepidoptera')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).toHaveBeenCalledWith('selectedOrdre', ['Coleoptera', 'Lepidoptera'], { force: true })
  })

  it('`?cd_ref=4587,4588` cascade → array de strings', () => {
    history.pushState({}, '', '?cd_ref=4587%2C4588')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).toHaveBeenCalledWith('selectedEspece', ['4587', '4588'], { force: true })
  })

  it('`?ordre=Coleoptera` (sans virgule) reste string (compatibilité descendante)', () => {
    history.pushState({}, '', '?ordre=Coleoptera')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).toHaveBeenCalledWith('selectedOrdre', 'Coleoptera', { force: true })
  })

  it('précédence préservée : `?cd_ref=4587,4588&selectedEspece=12345` → cd_ref gagne', () => {
    history.pushState({}, '', '?cd_ref=4587%2C4588&selectedEspece=12345')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    const especeValues = setFilter.mock.calls.filter(c => c[0] === 'selectedEspece').map(c => c[1])
    expect(especeValues).toEqual([['4587', '4588']])
  })

  it('cohérence AC1 + AC3 : `?famille=Coleoptera,Inconnu,Lepidoptera` → array sans Inconnu', () => {
    history.pushState({}, '', '?famille=Coleoptera%2CInconnu%2CLepidoptera')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).toHaveBeenCalledWith('selectedFamille', ['Coleoptera', 'Lepidoptera'], { force: true })
  })

  // Code review patch (P11) — cascade value-based : un `?cd_ref=Inconnu` sanitisé
  // (cdRefValue=null) ne doit plus bloquer un `selectedEspece=12345` legitime du
  // generic loop. Avant le patch, hasChoroplethCascade était présence-based →
  // double silent zero (ni cascade ni URL n'appliquait selectedEspece).
  it('régression P11 : `?cd_ref=Inconnu&selectedEspece=12345` → selectedEspece=12345 appliqué', () => {
    history.pushState({}, '', '?cd_ref=Inconnu&selectedEspece=12345')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    const especeValues = setFilter.mock.calls.filter(c => c[0] === 'selectedEspece').map(c => c[1])
    expect(especeValues).toEqual(['12345'])
  })
})

describe('applyFiltersFromURL — AC5 selectedEspece string coercion', () => {
  it('cd_ref simple est coercé en string (jamais number)', () => {
    history.pushState({}, '', '?cd_ref=4587')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    const calls = setFilter.mock.calls.filter(c => c[0] === 'selectedEspece')
    expect(calls.length).toBe(1)
    const value = calls[0][1]
    expect(typeof value).toBe('string')
    expect(value).toBe('4587')
  })

  it('cd_ref array : tous les éléments sont des strings', () => {
    history.pushState({}, '', '?cd_ref=4587%2C4588%2C4589')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    const calls = setFilter.mock.calls.filter(c => c[0] === 'selectedEspece')
    const value = calls[0][1]
    expect(Array.isArray(value)).toBe(true)
    ;(value as unknown[]).forEach(v => expect(typeof v).toBe('string'))
  })
})

// --- generateTerritoireShareLink avec shareOptions.from (5.2c) ---

describe('generateTerritoireShareLink — shareOptions.from', () => {
  it('ajoute ?from= quand shareOptions.from est fourni', () => {
    const email = 'test@example.fr'
    const link = generateTerritoireShareLink('com', '80001', {}, undefined, undefined, { from: email })
    expect(link).toContain('from=')
    const url = new URL(link)
    const fromParam = url.searchParams.get('from')!
    expect(fromParam).not.toMatch(/[+/=]/)
    expect(decodeCiteFromBase64url(fromParam)).toBe(email)
  })

  it('n\'ajoute pas ?from= quand shareOptions.from est absent', () => {
    const link = generateTerritoireShareLink('com', '80001', {}, undefined, undefined, {})
    expect(link).not.toContain('from=')
  })

  it('n\'ajoute pas ?from= quand shareOptions.from est une chaîne vide', () => {
    const link = generateTerritoireShareLink('com', '80001', {}, undefined, undefined, { from: '' })
    expect(link).not.toContain('from=')
  })
})

// --- ?ramp= : palette visiteur (story backlog-rampes-librairie-et-selecteur, T6/ADR-07) ---

describe('?ramp= — palette visiteur dans l\'URL', () => {
  it('AC12 — un id CONNU est lu', () => {
    expect(parseChoroplethRampFromParams(new URLSearchParams('ramp=viridis'))).toBe('viridis')
    expect(parseChoroplethUrlState(new URLSearchParams('ramp=viridis')).ramp).toBe('viridis')
  })

  it('AC12 — un id INCONNU est ignoré SILENCIEUSEMENT (null), jamais une erreur', () => {
    // « Jamais d'erreur pour une couleur » (ADR-07). Un lien partagé après le retrait d'une
    // rampe du catalogue doit ouvrir une carte, pas un toast.
    expect(() => parseChoroplethRampFromParams(new URLSearchParams('ramp=nawak'))).not.toThrow()
    expect(parseChoroplethRampFromParams(new URLSearchParams('ramp=nawak'))).toBeNull()
  })

  it('paramètre absent, vide ou blanc ⇒ null', () => {
    expect(parseChoroplethRampFromParams(new URLSearchParams(''))).toBeNull()
    expect(parseChoroplethRampFromParams(new URLSearchParams('ramp='))).toBeNull()
    expect(parseChoroplethRampFromParams(new URLSearchParams('ramp=%20%20'))).toBeNull()
  })

  it('la casse n\'est PAS normalisée — les ids du catalogue sont en minuscules', () => {
    // Verrou de contrat : accepter `?ramp=Viridis` demanderait de choisir une normalisation,
    // donc de la maintenir partout (curation admin comprise). On préfère un repli honnête.
    expect(parseChoroplethRampFromParams(new URLSearchParams('ramp=Viridis'))).toBeNull()
  })

  it('⚠️ `ramp` n\'est PAS un signal choroplèthe — il n\'auto-active JAMAIS la carte', () => {
    // Une palette est une PRÉSENTATION, pas une analyse. Sans cette règle, un
    // `?ramp=viridis` seul ferait s'ouvrir une carte colorée chez un tenant qui l'a
    // laissée éteinte — le destinataire verrait autre chose que l'expéditeur.
    const s = parseChoroplethUrlState(new URLSearchParams('ramp=viridis'))
    expect(s.ramp).toBe('viridis')
    expect(hasChoroplethUrlSignal(s)).toBe(false)
  })

  it('round-trip encode → parse', () => {
    const sp = encodeChoroplethRampParam('ylgnbu')
    expect(parseChoroplethRampFromParams(sp)).toBe('ylgnbu')
  })

  it('coexiste avec les autres params sans les perturber', () => {
    const s = parseChoroplethUrlState(new URLSearchParams('metric=species&ramp=greys'))
    expect(s.metric).toBe('species')
    expect(s.ramp).toBe('greys')
  })
})

// --- Story backlog-sensibilite-7 : le filtre « Afficher : observées ici seulement » voyage ---

describe('selectedDiffusion dans l’adresse', () => {
  it('le lien de partage le porte', () => {
    const lien = generateTerritoireShareLink('com', '80021', { selectedDiffusion: 'ici' } as never)
    expect(new URL(lien).searchParams.get('selectedDiffusion')).toBe('ici')
  })

  it('la restauration pose `ici`, et seulement `ici`', () => {
    history.pushState({}, '', '?selectedDiffusion=ici')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter).toHaveBeenCalledWith('selectedDiffusion', 'ici', { force: true })
  })

  it('story 11 (AC14) : encart coupé, `ici` est ignoré et les autres filtres du lien restent lus', () => {
    history.pushState({}, '', '?selectedDiffusion=ici&anneeDebut=2010')
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter, undefined, { diffusionFiltrable: false })
    const cles = setFilter.mock.calls.map(([k]) => k)
    expect(cles).not.toContain('selectedDiffusion')
    expect(cles).toContain('anneeDebut')
  })

  it.each(['toutes', 'ICI', 'ici,ici', '1'])('valeur forgée « %s » : écartée, jamais coercée', (v) => {
    history.pushState({}, '', `?selectedDiffusion=${encodeURIComponent(v)}`)
    const setFilter = vi.fn()
    applyFiltersFromURL(setFilter)
    expect(setFilter.mock.calls.map(([k]) => k)).not.toContain('selectedDiffusion')
  })
})
