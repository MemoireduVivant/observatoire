// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-statuts-s5` — ce que la pilule de carte a le droit de dire.
 *
 * Trois surfaces, une seule règle : `piluleLrFromBdcRows` (code + portée + nombre),
 * `libellePorteeNeutre` (le libellé qui n'affirme pas ce qu'il ignore) et
 * `libellePorteeServie` (la ligne d'en-tête, AC5).
 */
import { describe, it, expect } from 'vitest'
import { piluleLrFromBdcRows, lrCategorieFromBdcRows } from '@/lib/especeStatuts'
import type { LigneLrCandidate } from '@/lib/especeStatuts'
import {
  libellePorteeNeutre,
  libellePorteeServie,
  PHRASE_PORTEE_SERVIE_DEFAUT,
  ORDRE_REPLI_PORTEES,
  PRIORITE_SELECTION_PORTEE,
  LIBELLE_PORTEE,
  PORTEES_LR,
  type PorteeLr,
} from '@/lib/statutsNomenclature'

const lrn = (code: string): LigneLrCandidate => ({
  cd_type_statut: 'LRN',
  cd_sig: 'TERFXFR',
  code_statut: code,
  regroupement_type: 'Liste rouge',
})
const lrm = (code: string): LigneLrCandidate => ({
  cd_type_statut: 'LRM',
  cd_sig: 'WORLD',
  code_statut: code,
  regroupement_type: 'Liste rouge',
})
const lrr = (code: string, sig: string): LigneLrCandidate => ({
  cd_type_statut: 'LRR',
  cd_sig: sig,
  code_statut: code,
  regroupement_type: 'Liste rouge',
})

describe('piluleLrFromBdcRows — code, portée et nombre en un seul passage', () => {
  it('rend le code retenu, la portée de la ligne retenue et le nombre de lignes LR', () => {
    // Cas mesuré : Salamandre tachetée — `LC` national retenu, `VU` ailleurs.
    const p = piluleLrFromBdcRows([lrn('LC'), lrm('VU'), lrr('NT', 'INSEER32')])
    expect(p.categorie).toBe('LC')
    expect(p.portee).toBe('Nationale')
    expect(p.nbStatuts).toBe(3)
  })

  it('aucune ligne ⇒ tout est vide (card sans pilule, sans marqueur)', () => {
    expect(piluleLrFromBdcRows(null)).toEqual({ categorie: null, portee: null, nbStatuts: 0 })
    expect(piluleLrFromBdcRows([])).toEqual({ categorie: null, portee: null, nbStatuts: 0 })
    expect(piluleLrFromBdcRows(undefined)).toEqual({ categorie: null, portee: null, nbStatuts: 0 })
  })

  it('⛔ une ligne à code VIDE ne compte pas — c\'est un trou, pas un statut', () => {
    // Le trou de C2 : une `LRN` sans code battait une `LRR VU` par la PORTÉE. Elle est écartée
    // du badge ; la compter ferait promettre « +1 » pour une ligne que la fiche rendra sans
    // pastille.
    const p = piluleLrFromBdcRows([lrn(''), lrr('VU', 'INSEER32')])
    expect(p.categorie).toBe('VU')
    expect(p.nbStatuts).toBe(1)
  })

  it('⛔ ne compte QUE les lignes Liste rouge, même si le feed en porte d\'autres', () => {
    // Le fragment SQL ne remonte que des lignes LR, mais le compte ne s'appuie pas sur cette
    // promesse : il rejoue `isLR`. Une protection glissée dans le feed ne doit pas gonfler le
    // marqueur — elle n'apparaîtra pas dans la famille « Liste rouge » de la fiche.
    const protection: LigneLrCandidate = {
      cd_type_statut: 'PN',
      code_statut: 'Art. 2',
      regroupement_type: 'Protection',
    }
    expect(piluleLrFromBdcRows([lrn('VU'), protection]).nbStatuts).toBe(1)
  })

  it('la portée suit la région de référence du tenant', () => {
    const lignes = [lrr('EN', 'INSEER32')]
    // Sans région connue : `porteeLr` classe en `regionale-autre`, mais on ne l'AFFIRME pas.
    expect(piluleLrFromBdcRows(lignes).portee).toBe('Régionale')
    // Région connue : la LRR du tenant est bien la sienne.
    expect(piluleLrFromBdcRows(lignes, ['INSEER32']).portee).toBe('Régionale')
    // Région connue mais AUTRE : là, on peut le dire.
    expect(piluleLrFromBdcRows(lignes, ['INSEER99']).portee).toBe('Régionale (autre région)')
  })

  it('`lrCategorieFromBdcRows` reste exactement le code retenu (adaptateur, pas 2ᵉ règle)', () => {
    const cas: Array<[LigneLrCandidate[], readonly string[]]> = [
      [[lrn('LC'), lrm('VU')], []],
      [[lrr('EN', 'INSEER32'), lrn('LC')], ['INSEER32']],
      [[lrn(''), lrr('VU', 'INSEER32')], []],
      [[], []],
    ]
    for (const [lignes, region] of cas) {
      expect(lrCategorieFromBdcRows(lignes, region)).toBe(
        piluleLrFromBdcRows(lignes, region).categorie
      )
    }
  })
})

describe('libellePorteeNeutre — ne pas affirmer ce qu\'on ignore', () => {
  it('sans région de référence, `regionale-autre` est rendue NEUTRE', () => {
    // `porteeLr` classe TOUTE LRR en `regionale-autre` quand la région du tenant est inconnue.
    // Écrire « autre région » sur la Liste rouge du tenant lui-même serait une affirmation
    // fausse produite par une ABSENCE d'information.
    expect(libellePorteeNeutre('regionale-autre', [])).toBe('Régionale')
    expect(libellePorteeNeutre('regionale-autre', ['INSEER32'])).toBe('Régionale (autre région)')
  })

  it('les autres portées ne sont jamais neutralisées', () => {
    for (const p of PORTEES_LR) {
      if (p === 'regionale-autre') continue
      expect(libellePorteeNeutre(p, [])).toBe(LIBELLE_PORTEE[p])
      expect(libellePorteeNeutre(p, ['INSEER32'])).toBe(LIBELLE_PORTEE[p])
    }
  })
})

describe('libellePorteeServie — la ligne d\'en-tête (AC5)', () => {
  it('sans préférence résolue, nomme la RÈGLE et pas une liste', () => {
    expect(libellePorteeServie()).toBe(PHRASE_PORTEE_SERVIE_DEFAUT)
    expect(libellePorteeServie(null)).toBe(PHRASE_PORTEE_SERVIE_DEFAUT)
    // Une phrase qui nommerait UNE liste serait fausse pour 915 cards sur 2 245 (F1).
    expect(PHRASE_PORTEE_SERVIE_DEFAUT).not.toBe('Liste rouge nationale.')
  })

  it('avec une préférence résolue (S6), nomme la liste ET le repli', () => {
    // ⚠️ **Corrigé par S6/D3, sur mesure.** S5 rendait « Liste rouge nationale. » tout court ;
    // mesuré sur une base réelle le 2026-08-05, 35 % à 82 % des cards à statut ne portent PAS la liste
    // préférée et affichent le code d'une autre — la phrase mentait alors sur la majorité des
    // pastilles qu'elle explique. Elle dit désormais les deux.
    expect(libellePorteeServie('nationale')).toContain('Liste rouge nationale en priorité')
    expect(libellePorteeServie('nationale')).toContain('sinon régionale')
    expect(libellePorteeServie('europeenne')).toContain('Liste rouge européenne en priorité')
  })

  it('⛔ le repli ne RÉPÈTE jamais la portée déjà nommée comme préférée', () => {
    // ⚠️ **La version d'origine de cette assertion gravait le défaut** : elle exigeait la
    // présence de `ORDRE_REPLI_PORTEES` ENTIER dans la phrase, donc elle ne pouvait pas voir
    // « Liste rouge mondiale en priorité ; sinon … européenne **ou mondiale** », ni
    // « nationale en priorité ; sinon **nationale**, … ». Relevé en revue adverse de S6.
    for (const p of ['nationale', 'europeenne', 'mondiale'] as const) {
      const phrase = libellePorteeServie(p)
      const [tete, repli] = phrase.split(' ; sinon ')
      expect(tete, `« ${phrase} » ne nomme pas la préférence`).toContain('en priorité')
      const mot = LIBELLE_PORTEE[p].toLocaleLowerCase('fr-FR')
      expect(
        repli,
        `« ${phrase} » réénonce dans son repli la portée dont l'absence le déclenche`
      ).not.toContain(mot)
    }
    // ⚠️ L'exception, et elle est le seul cas subtil : une base réelle porte DEUX Listes rouges
    // régionales. Préférer l'une laisse l'autre dans le repli — retirer le mot « régionale »
    // affirmerait qu'aucune liste régionale ne peut plus être servie (faux pour 2 648 taxons).
    expect(libellePorteeServie('regionale-courante')).toContain('sinon nationale, puis régionale')
  })

  it("⛔ une portée qu'on ne sait pas nommer ne fait PAS retomber sur la phrase d'avant le réglage", () => {
    // ⚠️ Le trou mesuré : `region_ref` vaut `null` sur une base réelle (l'état par DÉFAUT du produit),
    // donc préférer une LRR — le cas d'usage n°1 du réglage — donne `'regionale-autre'`. La
    // phrase par défaut affirme « nationale, puis régionale, …, DANS CET ORDRE », c'est-à-dire
    // la règle d'AVANT la préférence, pendant que `lrPriority` l'applique bel et bien (rang
    // `-1`). L'en-tête disait donc l'inverse des pastilles qu'il explique.
    for (const p of ['regionale-autre', 'inconnue'] as const) {
      const phrase = libellePorteeServie(p)
      expect(phrase, `« ${p} » retombe sur la phrase d'avant le réglage`).not.toBe(
        PHRASE_PORTEE_SERVIE_DEFAUT
      )
      expect(phrase).toContain('en priorité')
    }
    // « Régionale (autre région) » qualifie une LIGNE, pas une politique d'affichage : dans
    // une phrase d'en-tête, la parenthèse affirmerait que l'observatoire privilégie la liste
    // d'une région qui n'est pas la sienne.
    expect(libellePorteeServie('regionale-autre')).toBe(
      libellePorteeServie('regionale-courante')
    )
    // Et « Portée non identifiée » n'a toujours rien à faire dans une phrase d'accueil.
    expect(libellePorteeServie('inconnue').toLocaleLowerCase('fr-FR')).not.toContain(
      'non identifiée'
    )
  })

  it('⚠️ la phrase par défaut énonce les portées dans l\'ordre de PRIORITE_SELECTION_PORTEE', () => {
    // C'est la SEULE chose qui rend la phrase vraie. Réordonner la table de priorité sans
    // corriger la phrase ne casse rien de visible — cette assertion est ce qui rougit.
    // Les mots-clés sont DÉRIVÉS de `LIBELLE_PORTEE`, jamais recopiés : une seconde table
    // rejouerait la divergence que ce lot entier existe pour tuer.
    const phrase = PHRASE_PORTEE_SERVIE_DEFAUT.toLocaleLowerCase('fr-FR')
    const motCle = (p: PorteeLr): string =>
      LIBELLE_PORTEE[p].toLocaleLowerCase('fr-FR').replace(/\s*\(.*\)$/, '')

    const nommees = (PORTEES_LR as readonly PorteeLr[])
      .filter((p) => p !== 'inconnue')
      .sort((a, b) => PRIORITE_SELECTION_PORTEE[a] - PRIORITE_SELECTION_PORTEE[b])

    const positions = nommees.map((p) => {
      const i = phrase.indexOf(motCle(p))
      expect(i, `la phrase par défaut ne nomme pas « ${motCle(p)} »`).toBeGreaterThanOrEqual(0)
      return i
    })
    for (let i = 1; i < positions.length; i++) {
      expect(
        positions[i],
        `« ${motCle(nommees[i])} » est énoncée avant « ${motCle(nommees[i - 1])} », ` +
          'ce que PRIORITE_SELECTION_PORTEE contredit'
      ).toBeGreaterThanOrEqual(positions[i - 1])
    }
  })

  it('⛔ « Portée non identifiée » n\'a rien à faire dans une phrase d\'accueil', () => {
    expect(PHRASE_PORTEE_SERVIE_DEFAUT).not.toContain(LIBELLE_PORTEE.inconnue)
  })
})
