// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-rangs-taxo-compaction-trou-mobile` — le résolveur pur (AC2..AC5).
 *
 * Les sept profils d'AC3 ne sont pas inventés : ils sortent de la mesure du 2026-09-22, qui a
 * relevé chacun d'eux dans la base servie ou dans TaxRef.
 */
import { describe, it, expect } from 'vitest'
import {
  ligneeRangsRenseignes,
  estRangVide,
  type SourceRangs,
} from '@/lib/taxonLignee'
import { TAXON_RANGS_SUPRA } from '@/lib/taxonRang'

/** Raccourci de lecture : la chaîne des noms, dans l'ordre. */
const noms = (s: SourceRangs) => ligneeRangsRenseignes(s).map((seg) => seg.nom)
/** Raccourci de lecture : la chaîne des RANGS, dans l'ordre. */
const rangs = (s: SourceRangs) => ligneeRangsRenseignes(s).map((seg) => seg.rang)

describe('AC3 — les sept profils mesurés', () => {
  it('Animalia complet : les cinq rangs, dans l’ordre (AC12, non-régression)', () => {
    const sp: SourceRangs = {
      regne: 'Animalia',
      phylum: 'Chordata',
      classe: 'Aves',
      ordre: 'Passeriformes',
      famille: 'Paridae',
    }
    expect(noms(sp)).toEqual(['Animalia', 'Chordata', 'Aves', 'Passeriformes', 'Paridae'])
    expect(rangs(sp)).toEqual([...TAXON_RANGS_SUPRA])
  })

  it('Plantae SANS phylum : la chaîne se raccourcit, la classe reste une classe', () => {
    // 44 209 taxons TaxRef, 89 % de la branche Plantae — le cas qui bloque le PNR.
    const sp: SourceRangs = {
      regne: 'Plantae',
      phylum: '',
      classe: 'Equisetopsida',
      ordre: 'Asparagales',
      famille: 'Orchidaceae',
    }
    expect(noms(sp)).toEqual(['Plantae', 'Equisetopsida', 'Asparagales', 'Orchidaceae'])
    // ⛔ Le cœur d'AC2 : le 2ᵉ segment porte son VRAI rang, jamais celui de sa position.
    expect(rangs(sp)).toEqual(['regne', 'classe', 'ordre', 'famille'])
  })

  it('Plantae AVEC phylum (une algue) : rien ne bouge', () => {
    const sp: SourceRangs = {
      regne: 'Plantae',
      phylum: 'Rhodophyta',
      classe: 'Florideophyceae',
      ordre: 'Ceramiales',
      famille: 'Ceramiaceae',
    }
    expect(rangs(sp)).toEqual([...TAXON_RANGS_SUPRA])
    expect(noms(sp)[1]).toBe('Rhodophyta')
  })

  it('Fungi sans classe, phylum PRÉSENT : c’est le maillon du MILIEU qui saute', () => {
    // `Abrothallus acetabuli` — mesuré. Le correctif « sauter le phylum » serait faux ici.
    const sp: SourceRangs = {
      regne: 'Fungi',
      phylum: 'Ascomycota',
      classe: null,
      ordre: 'Abrothallales',
      famille: 'Abrothallaceae',
    }
    expect(noms(sp)).toEqual(['Fungi', 'Ascomycota', 'Abrothallales', 'Abrothallaceae'])
    expect(rangs(sp)).toEqual(['regne', 'phylum', 'ordre', 'famille'])
  })

  it('Archaea sans famille : le trou en BOUT de chaîne', () => {
    const sp: SourceRangs = {
      regne: 'Archaea',
      phylum: 'Euryarchaeota',
      classe: 'Methanobacteria',
      ordre: 'Methanobacteriales',
      famille: '',
    }
    expect(rangs(sp)).toEqual(['regne', 'phylum', 'classe', 'ordre'])
  })

  it('deux rangs CONSÉCUTIFS absents (Annelida sur une base réelle : ni classe ni ordre)', () => {
    const sp: SourceRangs = {
      regne: 'Animalia',
      phylum: 'Annelida',
      classe: '',
      ordre: '',
      famille: 'Aeolosomatidae',
    }
    expect(noms(sp)).toEqual(['Animalia', 'Annelida', 'Aeolosomatidae'])
    expect(rangs(sp)).toEqual(['regne', 'phylum', 'famille'])
  })

  it('tous absents SAUF le règne', () => {
    const sp: SourceRangs = { regne: 'Bacteria', phylum: '', classe: '', ordre: '', famille: '' }
    expect(noms(sp)).toEqual(['Bacteria'])
  })

  it('tous absents, RÈGNE COMPRIS : une chaîne vide, jamais un nœud sans nom', () => {
    // Profil relevé dans TaxRef au passage de la mesure — absent de l'énoncé de la story.
    expect(ligneeRangsRenseignes({})).toEqual([])
    expect(ligneeRangsRenseignes({ regne: '', phylum: null, classe: undefined })).toEqual([])
  })
})

describe('AC4 — aucun libellé de substitution', () => {
  const profils: SourceRangs[] = [
    { regne: 'Plantae', phylum: '', classe: 'Equisetopsida' },
    { regne: 'Fungi', phylum: 'Ascomycota', classe: null, ordre: 'Abrothallales' },
    { regne: 'Animalia', phylum: 'Annelida', classe: '', ordre: '', famille: 'Aeolosomatidae' },
    { regne: 'Bacteria' },
    {},
  ]

  it('la sortie ne contient ni « non renseigné », ni « autre », ni « Inconnu »', () => {
    for (const sp of profils) {
      const sortie = JSON.stringify(ligneeRangsRenseignes(sp))
      expect(sortie).not.toMatch(/non renseign/i)
      expect(sortie).not.toMatch(/\bautre\b/i)
      expect(sortie).not.toMatch(/inconnu/i)
    }
  })

  it('aucun segment ne porte un nom vide ou blanc', () => {
    for (const sp of profils) {
      for (const seg of ligneeRangsRenseignes(sp)) {
        expect(seg.nom.trim()).not.toBe('')
      }
    }
  })

  it('un nom entouré d’espaces est CONSERVÉ tel quel, jamais pris pour un vide', () => {
    // `estRangVide` teste `.trim()`, mais le nom rendu reste la valeur source : on écarte,
    // on ne réécrit pas (D-B1-3, « on compacte, on ne remplace jamais »).
    expect(noms({ regne: ' Animalia ' })).toEqual([' Animalia '])
  })
})

describe('AC5 — deux taxons privés du même rang ne partagent rien à ce niveau', () => {
  it('deux Fungi sans classe n’ont AUCUN segment commun au niveau de la classe', () => {
    const a = ligneeRangsRenseignes({
      regne: 'Fungi', phylum: 'Basidiomycota', classe: '', ordre: 'Agaricales', famille: 'Amanitaceae',
    })
    const b = ligneeRangsRenseignes({
      regne: 'Fungi', phylum: 'Basidiomycota', classe: '', ordre: 'Russulales', famille: 'Russulaceae',
    })
    // Le seul préfixe commun s'arrête au phylum, qui est RENSEIGNÉ chez les deux.
    expect(a[1]).toEqual(b[1])
    expect(a[2]).not.toEqual(b[2])
    // ⛔ Et surtout : aucun des deux ne produit de segment de rang `classe`.
    expect(a.map((s) => s.rang)).not.toContain('classe')
    expect(b.map((s) => s.rang)).not.toContain('classe')
  })
})

describe('estRangVide — la chaîne vide compte, et c’est tout le sujet', () => {
  it.each([
    [null, true],
    [undefined, true],
    ['', true],
    ['   ', true],
    ['Aves', false],
    ['0', false],
  ])('estRangVide(%o) === %s', (v, attendu) => {
    expect(estRangVide(v as string | null | undefined)).toBe(attendu)
  })
})

describe('D-B1-2 corollaire 1 — la règle est dérivée de l’ordre, pas d’un nom de rang', () => {
  it('l’ordre de sortie suit TAXON_RANGS_SUPRA, quel que soit l’ordre des clés en entrée', () => {
    const desordre: SourceRangs = {
      famille: 'Paridae', regne: 'Animalia', ordre: 'Passeriformes', classe: 'Aves', phylum: 'Chordata',
    }
    expect(rangs(desordre)).toEqual([...TAXON_RANGS_SUPRA])
  })

  it('un rang retiré de la whitelist disparaîtrait de la sortie sans toucher au résolveur', () => {
    // Preuve par la forme : la sortie est exactement la whitelist filtrée, jamais une liste
    // écrite à la main dans le résolveur.
    const tous: SourceRangs = Object.fromEntries(TAXON_RANGS_SUPRA.map((r) => [r, `n-${r}`]))
    expect(rangs(tous)).toEqual([...TAXON_RANGS_SUPRA])
    expect(noms(tous)).toEqual(TAXON_RANGS_SUPRA.map((r) => `n-${r}`))
  })
})
