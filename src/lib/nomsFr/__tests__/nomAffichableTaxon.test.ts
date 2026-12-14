// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le helper unique d'affichage d'un nom de taxon (story `backlog-noms-fr-1`, D1-5).
 *
 * Règle D-N1 : le nom français en principal, le latin en second ; sans nom français, le latin
 * seul, jamais en double, jamais vide. `italique` qualifie le nom LATIN, où qu'il soit rendu
 * (D-N10 : italique du genre jusqu'en dessous, romain au-dessus).
 *
 * Les surcharges d'espèces sont injectées par un module généré simulé : le mécanisme est testé
 * ici, les lignes réelles du TSV n'y entrent qu'après relecture humaine (AC6).
 */
import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/nomsFr/nomsFr.genere', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/nomsFr/nomsFr.genere')>()
  return { ...reel, SURCHARGES_ESPECES_FR: { 10502: 'Lucane cerf-volant' } }
})

import {
  nomAffichableTaxon,
  nomAffichableValeur,
  infobulleTaxon,
  latinsDontLeNomFrContient,
  especesDontLaSurchargeContient,
} from '../nomAffichableTaxon'

const LUCANE = 'Cerf-volant (mâle), Biche (femelle), Lucane, Lucane cerf-volant'
const CITRON = 'Citron (Le), Limon (Le), Piéride du Nerprun (La)'

describe('nomAffichableTaxon : rangs supra', () => {
  it('Aves (classe) : « Oiseaux » en principal, le latin en second, en romain', () => {
    expect(nomAffichableTaxon({ rang: 'classe', latin: 'Aves' })).toEqual({
      principal: 'Oiseaux',
      secondaire: 'Aves',
      nature: 'fr',
      italique: false,
    })
  })

  it('une famille absente du fichier : le latin seul, une fois', () => {
    expect(nomAffichableTaxon({ rang: 'famille', latin: 'Succineidae' })).toEqual({
      principal: 'Succineidae',
      secondaire: null,
      nature: 'latin',
      italique: false,
    })
  })

  it('la clé est (rang, lb_nom) : un nom connu à un autre rang ne traduit pas (D-N8)', () => {
    // « Aves » n'existe qu'au rang classe : demandé comme famille, il reste latin.
    expect(nomAffichableTaxon({ rang: 'famille', latin: 'Aves' }).nature).toBe('latin')
  })

  it('un nom français identique au latin ne s’affiche pas en double', () => {
    // « Primates » est la même graphie en français et en latin : rien à mettre en second.
    expect(nomAffichableTaxon({ rang: 'ordre', latin: 'Primates' })).toEqual({
      principal: 'Primates',
      secondaire: null,
      nature: 'latin',
      italique: false,
    })
  })

  it('`__proto__` et les clés du prototype ne traduisent rien (Object.hasOwn)', () => {
    expect(nomAffichableTaxon({ rang: 'famille', latin: '__proto__' }).principal).toBe('__proto__')
    expect(nomAffichableTaxon({ rang: 'ordre', latin: 'toString' }).principal).toBe('toString')
  })
})

describe('nomAffichableTaxon : espèces', () => {
  it('Lucanus cervus sous surcharge : le nom surchargé en principal, le latin en italique', () => {
    expect(nomAffichableTaxon({ rang: 'espece', latin: 'Lucanus cervus', nomVern: LUCANE, cdRef: 10502 })).toEqual({
      principal: 'Lucane cerf-volant',
      secondaire: 'Lucanus cervus',
      nature: 'fr',
      italique: true,
    })
  })

  it('Gonepteryx rhamni : le premier segment TaxRef, article retiré', () => {
    expect(nomAffichableTaxon({ rang: 'espece', latin: 'Gonepteryx rhamni', nomVern: CITRON, cdRef: 54417 })).toEqual({
      principal: 'Citron',
      secondaire: 'Gonepteryx rhamni',
      nature: 'fr',
      italique: true,
    })
  })

  it('une espèce sans nom_vern : le latin seul, en italique', () => {
    expect(nomAffichableTaxon({ rang: 'espece', latin: 'Atheta fungi', nomVern: null, cdRef: 1 })).toEqual({
      principal: 'Atheta fungi',
      secondaire: null,
      nature: 'latin',
      italique: true,
    })
  })

  it('jamais vide : un nom_vern fait d’articles seuls retombe sur le latin', () => {
    expect(nomAffichableTaxon({ rang: 'espece', latin: 'Xus yus', nomVern: ' (Le) , ' }).principal).toBe('Xus yus')
  })
})

describe('latinsDontLeNomFrContient : index inverse supra (recherche, D-N3)', () => {
  it('« amphibiens » trouve Amphibia au rang classe, accents et casse indifférents', () => {
    expect(latinsDontLeNomFrContient('classe', 'amphibiens')).toEqual(['Amphibia'])
    expect(latinsDontLeNomFrContient('classe', 'OISEAU')).toEqual(['Aves'])
    expect(latinsDontLeNomFrContient('famille', 'anatides')).toEqual(['Anatidae'])
  })

  it('cherche le nom français, pas le latin (la route cherche déjà le latin en ILIKE)', () => {
    // « Primates » : nom français identique au latin, il n'ajoute rien à la recherche latine.
    expect(latinsDontLeNomFrContient('ordre', 'primates')).toEqual([])
  })

  it('une saisie vide ne rend rien (jamais tout le dictionnaire)', () => {
    expect(latinsDontLeNomFrContient('classe', '   ')).toEqual([])
  })

  it('borné au rang demandé', () => {
    expect(latinsDontLeNomFrContient('famille', 'oiseaux')).toEqual([])
  })
})

describe('especesDontLaSurchargeContient : un nom éditorial est cherchable (D-N3, D-N4)', () => {
  it('trouve le cd_ref dont la surcharge contient la saisie, accents et casse indifférents', () => {
    expect(especesDontLaSurchargeContient('LUCANE CERF')).toEqual([10502])
  })

  it('saisie vide ou sans correspondance : rien', () => {
    expect(especesDontLaSurchargeContient(' ')).toEqual([])
    expect(especesDontLaSurchargeContient('renard')).toEqual([])
  })
})

describe('nomAffichableValeur : une valeur de rang inconnu (série de graphique au drill)', () => {
  it('sans rang : la clé lb_nom seule suffit (Pieridae → Piéridés)', () => {
    expect(nomAffichableValeur('Pieridae')).toEqual({ principal: 'Piéridés', secondaire: 'Pieridae', nature: 'fr', italique: false })
  })

  it('un groupe INPN (déjà français) ou un latin absent ressort tel quel, sans second nom', () => {
    expect(nomAffichableValeur('Oiseaux')).toEqual({ principal: 'Oiseaux', secondaire: null, nature: 'latin', italique: false })
    expect(nomAffichableValeur('Succineidae').secondaire).toBeNull()
    expect(nomAffichableValeur('__proto__').principal).toBe('__proto__')
  })

  it('avec rang : la clé (rang, lb_nom) de nomAffichableTaxon', () => {
    expect(nomAffichableValeur('Aves', 'classe').principal).toBe('Oiseaux')
    expect(nomAffichableValeur('Aves', 'famille').principal).toBe('Aves')
  })
})

describe('infobulleTaxon : les props de ChartTooltipContent (D-N11)', () => {
  it('nom français : titre français, latin et rang en surtitre romain', () => {
    expect(infobulleTaxon(nomAffichableValeur('Aves', 'classe'), 'classe')).toEqual({
      label: 'Oiseaux', labelItalique: false, surtitre: { texte: 'Aves · classe', italique: false },
    })
  })

  it('espèce nommée : surtitre latin en italique ; sans rang connu, pas de « · rang »', () => {
    const nom = nomAffichableTaxon({ rang: 'espece', latin: 'Gonepteryx rhamni', nomVern: 'Citron (Le), Limon (Le)', cdRef: 54417 })
    expect(infobulleTaxon(nom)).toEqual({ label: 'Citron', labelItalique: false, surtitre: { texte: 'Gonepteryx rhamni', italique: true } })
  })

  it('sans nom français : le titre seul, en italique pour une espèce, romain pour un supra', () => {
    expect(infobulleTaxon(nomAffichableTaxon({ rang: 'espece', latin: 'Xus yus', nomVern: null }))).toEqual({ label: 'Xus yus', labelItalique: true })
    expect(infobulleTaxon(nomAffichableValeur('Succineidae'))).toEqual({ label: 'Succineidae', labelItalique: false })
  })
})

describe('revue de code backlog-noms-fr : bornes du helper', () => {
  it('« Ansériformes » reste distinct de « Anseriformes » : les accents comptent', () => {
    expect(nomAffichableTaxon({ rang: 'ordre', latin: 'Anseriformes' })).toMatchObject({ principal: 'Ansériformes', secondaire: 'Anseriformes' })
  })

  it('un nom français qui ne diffère du latin que par la casse ne se double pas', () => {
    expect(nomAffichableValeur('Primates').secondaire).toBeNull()
    expect(nomAffichableTaxon({ rang: 'espece', latin: 'Primates', nomVern: 'primates' }).secondaire).toBeNull()
  })
})
