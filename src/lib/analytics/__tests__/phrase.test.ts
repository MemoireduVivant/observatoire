// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC5①/AC6/AC7 (story analytics-3) — la phrase copiable.
 *
 * Cette phrase est destinée à être **collée dans un mail à un élu**. Chaque test ci-dessous
 * protège une faute qui ne casse rien à l'écran et discrédite le produit une fois lue :
 * un pourcentage sur trois visiteurs, un delta sur un mois partiel, un « undefined » au
 * milieu d'une phrase, le mot « personnes » sur un chiffre qui n'en compte pas.
 */
import { describe, it, expect } from 'vitest'
import {
  phraseCourte,
  phraseLongue,
  formatMoisFr,
  moisPrecedent,
  PETIT_ECHANTILLON_SEUIL,
  type PhraseInput,
} from '../phrase'

const BASE: PhraseInput = {
  mois: '2026-07',
  enCours: false,
  vide: false,
  visites: 1240,
  deltaPct: 18,
  pctMobile: 63,
  vedette: { nomVern: 'Chevreuil', nomValide: 'Capreolus capreolus' },
  ficheTop: '/especes',
}

/** Toutes les branches, pour les assertions transverses « jamais undefined / NaN ». */
const TOUTES_LES_BRANCHES: PhraseInput[] = [
  BASE,
  { ...BASE, deltaPct: null },
  { ...BASE, deltaPct: 0 },
  { ...BASE, deltaPct: -42 },
  { ...BASE, enCours: true, deltaPct: null },
  { ...BASE, vedette: null },
  { ...BASE, vedette: { nomVern: null, nomValide: 'Capreolus capreolus' } },
  { ...BASE, vedette: { nomVern: null, nomValide: null } },
  { ...BASE, vedette: { nomVern: '  ', nomValide: 'Capreolus capreolus' } },
  { ...BASE, pctMobile: null },
  { ...BASE, ficheTop: null },
  { ...BASE, visites: 0, vide: true, deltaPct: null, pctMobile: null, vedette: null, ficheTop: null },
  { ...BASE, visites: 1 },
]

describe('formatMoisFr / moisPrecedent', () => {
  it('formate un mois en français', () => {
    expect(formatMoisFr('2026-07')).toBe('juillet 2026')
    expect(formatMoisFr('2026-01')).toBe('janvier 2026')
    expect(formatMoisFr('2026-12')).toBe('décembre 2026')
  })

  it('rend une entrée hors format telle quelle (jamais « NaN »)', () => {
    expect(formatMoisFr('bricolage')).toBe('bricolage')
    expect(formatMoisFr('2026-13')).toBe('2026-13')
  })

  it('franchit l’année à l’envers', () => {
    expect(moisPrecedent('2026-01')).toBe('2025-12')
    expect(moisPrecedent('2026-07')).toBe('2026-06')
  })
})

describe('phraseCourte — véracité du vocabulaire', () => {
  it('dit « visites », jamais « visiteurs » ni « personnes »', () => {
    // Le cookieless salé-par-jour déduplique DANS la journée, pas entre les jours : un total
    // mensuel est une somme d'uniques quotidiens. L'appeler « personnes » sur-compte.
    for (const input of TOUTES_LES_BRANCHES) {
      const t = phraseCourte(input).texte
      expect(t).not.toMatch(/visiteur/i)
      expect(t).not.toMatch(/personne/i)
      expect(t).not.toMatch(/unique/i)
    }
  })

  it('cite le nombre de visites et le mois', () => {
    const t = phraseCourte(BASE).texte
    expect(t).toContain('juillet 2026')
    expect(t).toMatch(/1[\s  ]240 visites/)
  })

  it('accorde le singulier', () => {
    expect(phraseCourte({ ...BASE, visites: 1 }).texte).toContain('1 visite.')
  })
})

describe('phraseCourte — petit échantillon et mois en cours (AC6c / AC6d)', () => {
  it('delta masqué (null) ⇒ AUCUN pourcentage dans la sortie', () => {
    const t = phraseCourte({ ...BASE, deltaPct: null }).texte
    expect(t).not.toContain('%')
    expect(t).not.toMatch(/progress|recul/i)
  })

  it('mois en cours ⇒ aucun delta évoqué', () => {
    const t = phraseCourte({ ...BASE, enCours: true, deltaPct: null }).texte
    expect(t).not.toContain('%')
  })

  it('la phrase reste complète et fière sans delta', () => {
    const t = phraseCourte({ ...BASE, deltaPct: null }).texte
    expect(t).toContain('juillet 2026')
    expect(t).toContain('Chevreuil')
  })

  it('delta 0 ⇒ « stable », pas « progressé de 0 % »', () => {
    const t = phraseCourte({ ...BASE, deltaPct: 0 }).texte
    expect(t).toMatch(/stable/i)
    expect(t).not.toContain('0 %')
  })

  it('delta négatif ⇒ « reculé de X % » (valeur absolue, jamais « -42 % »)', () => {
    const t = phraseCourte({ ...BASE, deltaPct: -42 }).texte
    expect(t).toContain('reculé de 42 %')
    expect(t).not.toContain('-42')
  })

  it('le seuil de petit échantillon est nommé et vaut 20', () => {
    expect(PETIT_ECHANTILLON_SEUIL).toBe(20)
  })
})

describe('phraseCourte — espèce vedette (AC6b)', () => {
  it('nom vernaculaire présent ⇒ utilisé, aucun nom à mettre en italique', () => {
    const p = phraseCourte(BASE)
    expect(p.texte).toContain('Chevreuil')
    expect(p.nomScientifique).toBeNull()
  })

  it('vernaculaire absent ⇒ nom scientifique, signalé pour l’italique', () => {
    const p = phraseCourte({ ...BASE, vedette: { nomVern: null, nomValide: 'Capreolus capreolus' } })
    expect(p.texte).toContain('Capreolus capreolus')
    expect(p.nomScientifique).toBe('Capreolus capreolus')
  })

  it('nom_vern TaxRef multiple ⇒ le premier nom, article retiré, jamais la liste (backlog-noms-fr-4)', () => {
    const p = phraseCourte({ ...BASE, vedette: { cdRef: 54417, nomVern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)', nomValide: 'Gonepteryx rhamni' } })
    expect(p.texte).toContain("L'espèce vedette du mois était Citron.")
    expect(p.texte).not.toContain('Limon')
  })

  it('vernaculaire vide / espaces ⇒ traité comme absent', () => {
    const p = phraseCourte({ ...BASE, vedette: { nomVern: '  ', nomValide: 'Capreolus capreolus' } })
    expect(p.nomScientifique).toBe('Capreolus capreolus')
  })

  it('identité totalement irrésolvable ⇒ phrase valide SANS mention d’espèce', () => {
    const t = phraseCourte({ ...BASE, vedette: { nomVern: null, nomValide: null } }).texte
    expect(t).not.toMatch(/espèce vedette/i)
    expect(t).toContain('juillet 2026')
  })

  it('aucune vedette ⇒ phrase valide sans mention d’espèce', () => {
    const t = phraseCourte({ ...BASE, vedette: null }).texte
    expect(t).not.toMatch(/espèce vedette/i)
    expect(t).toMatch(/visites/)
  })
})

describe('phraseCourte — état vide (AC6a)', () => {
  it('rend une attente chaleureuse, jamais une phrase à zéros', () => {
    const t = phraseCourte({ ...BASE, vide: true, visites: 0 }).texte
    expect(t).toMatch(/aucune visite/i)
    expect(t).not.toContain('0 visites')
  })

  it('0 visite sans drapeau `vide` ⇒ même traitement (jamais « a reçu 0 visites »)', () => {
    expect(phraseCourte({ ...BASE, visites: 0 }).texte).toMatch(/aucune visite/i)
  })
})

describe('phraseLongue — 2 à 3 phrases, mêmes règles', () => {
  it('traduit le chemin en libellé HUMAIN — jamais une URL brute dans un mail à un élu', () => {
    const t = phraseLongue(BASE).texte
    expect(t).toContain('la liste des espèces')
    expect(t).not.toContain('/especes')
    expect(t).not.toMatch(/\//) // aucun chemin d'URL, nulle part
  })

  it('chemin sans libellé connu (route dynamique) ⇒ proposition OMISE, pas rendue illisible', () => {
    const t = phraseLongue({ ...BASE, ficheTop: '/territoire/com/80001' }).texte
    expect(t).not.toMatch(/page la plus consultée/i)
    expect(t).not.toContain('80001')
  })

  it('ajoute la page la plus consultée et la part mobile', () => {
    const t = phraseLongue(BASE).texte
    expect(t).toMatch(/page la plus consultée/i)
    expect(t).toContain('63 %')
  })

  it('n’invente rien quand les compléments manquent', () => {
    const t = phraseLongue({ ...BASE, ficheTop: null, pctMobile: null }).texte
    expect(t).not.toMatch(/page la plus consultée/i)
    expect(t).not.toMatch(/téléphone/i)
  })

  it('porte l’argument de vente RGPD (sans cookie, exemption CNIL)', () => {
    expect(phraseLongue(BASE).texte).toMatch(/sans cookie/i)
    expect(phraseLongue(BASE).texte).toMatch(/CNIL/)
  })

  it('état vide ⇒ se réduit à la phrase courte (aucun complément à zéros)', () => {
    const input = { ...BASE, vide: true, visites: 0 }
    expect(phraseLongue(input).texte).toBe(phraseCourte(input).texte)
  })

  it('reste sans pourcentage quand le delta est masqué', () => {
    const t = phraseLongue({ ...BASE, deltaPct: null, pctMobile: null }).texte
    expect(t).not.toContain('%')
  })
})

describe('phrase — aucune branche ne produit undefined / NaN / null', () => {
  it.each(TOUTES_LES_BRANCHES.map((input, i) => [i, input] as const))(
    'branche %i',
    (_i, input) => {
      for (const texte of [phraseCourte(input).texte, phraseLongue(input).texte]) {
        expect(texte).not.toContain('undefined')
        expect(texte).not.toContain('NaN')
        expect(texte).not.toContain('null')
        expect(texte.length).toBeGreaterThan(20)
        // Ni double espace, ni ponctuation orpheline : c'est destiné à un copier-coller.
        expect(texte).not.toMatch(/\s{2}/)
        expect(texte).not.toMatch(/\s\./)
      }
    },
  )
})
