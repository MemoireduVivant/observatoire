// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests Story 8-5 AC8 — `classifyStatuts` + palette IUCN (AC6).
 */
import { describe, it, expect } from 'vitest'
import {
  classifyStatuts,
  isCurrentRegionRegional,
  getIucnColor,
  getIucnCategoryLabel,
  lrSeverityRank,
  IUCN_COLORS,
  IUCN_CATEGORY_LABELS,
  LR_SEVERITY_RANK,
  LR_MENACE_CATEGORIES,
  LR_STATUT_CATEGORIES,
  lrCategorieFromBdcRows,
} from '@/lib/especeStatuts'
import type { LigneLrCandidate } from '@/lib/especeStatuts'
import { IUCN_OFFICIAL, IUCN_OFFICIAL_FALLBACK, LR_DASHBOARD_RAMP } from '@/lib/iucnColors'
import { contrastRatio, getContrastTextColor, compositeOver } from '@/utils/colors'
import type { EspeceStatutBdc } from '@/types/fiche-espece'

// Région de référence du tenant pour les tests (codes cd_sig SINP/INSEE réels,
// story prep-postepic10-7). Picardie = ancienne région 22 + nouvelle 32 + dépts.
const REGION_PICARDIE = ['INSEER22', 'INSEER32', 'INSEED02', 'INSEED60', 'INSEED80']

function mkStatut(overrides: Partial<EspeceStatutBdc> = {}): EspeceStatutBdc {
  return {
    cd_type_statut: '',
    code_statut: '',
    label_statut: '',
    cd_sig: null,
    lb_type_statut: '',
    regroupement_type: null,
    ...overrides,
  }
}

describe('classifyStatuts', () => {
  it('retourne tout `null` pour un array vide', () => {
    expect(classifyStatuts([])).toEqual({ lr: null, protection: null, determinante: null })
  })

  it('priorise LRN (nationale) sur LRR région courante sur LRR autres', () => {
    const statuts = [
      mkStatut({
        cd_type_statut: 'LRR',
        code_statut: 'EN',
        label_statut: 'EN AuRA',
        cd_sig: 'INSEER84',
        lb_type_statut: 'Liste rouge régionale',
        regroupement_type: 'Liste rouge',
      }),
      mkStatut({
        cd_type_statut: 'LRR',
        code_statut: 'CR',
        label_statut: 'CR région courante',
        cd_sig: 'INSEER22',
        lb_type_statut: 'Liste rouge régionale',
        regroupement_type: 'Liste rouge',
      }),
      mkStatut({
        cd_type_statut: 'LRN',
        code_statut: 'VU',
        label_statut: 'VU France',
        lb_type_statut: 'Liste Rouge nationale',
        regroupement_type: 'Liste rouge',
      }),
    ]
    const res = classifyStatuts(statuts, REGION_PICARDIE)
    expect(res.lr).not.toBeNull()
    expect(res.lr!.code).toBe('VU')
    expect(res.lr!.type).toBe('Liste Rouge nationale')
    expect(res.lr!.color).toBe(IUCN_COLORS.VU)
  })

  it('retient LRR région courante sur LRR autre région si LRN absent (région > gravité)', () => {
    // Garde anti-fragilité : la LRR régionale courante (EN, moins grave) doit
    // gagner sur la LRR d'une autre région (CR, plus grave) — la priorité de
    // PORTÉE (région courante) prime sur la gravité IUCN.
    const statuts = [
      mkStatut({
        cd_type_statut: 'LRR',
        code_statut: 'CR',
        label_statut: 'CR AuRA',
        cd_sig: 'INSEER84',
        lb_type_statut: 'Liste rouge régionale',
      }),
      mkStatut({
        cd_type_statut: 'LRR',
        code_statut: 'EN',
        label_statut: 'EN région courante',
        cd_sig: 'INSEER22',
        lb_type_statut: 'Liste rouge régionale',
      }),
    ]
    const res = classifyStatuts(statuts, REGION_PICARDIE)
    expect(res.lr!.code).toBe('EN')
    expect(res.lr!.color).toBe(IUCN_COLORS.EN)
  })

  it('détecte la protection via cd_type_statut LIKE "PN%"', () => {
    const statuts = [
      mkStatut({
        cd_type_statut: 'PN',
        code_statut: 'Art. 2',
        label_statut: 'Protégée — Art. 2',
        lb_type_statut: 'Protection nationale',
      }),
    ]
    const res = classifyStatuts(statuts)
    expect(res.protection).not.toBeNull()
    expect(res.protection!.code).toBe('Art. 2')
    expect(res.protection!.type).toBe('Protection nationale')
  })

  it('détecte la ZNIEFF déterminante via cd_type_statut LIKE "ZDET%"', () => {
    const statuts = [
      mkStatut({
        cd_type_statut: 'ZDET',
        code_statut: 'Picardie',
        label_statut: 'Dét. ZNIEFF Picardie',
        lb_type_statut: 'Espèce déterminante ZNIEFF',
      }),
    ]
    const res = classifyStatuts(statuts)
    expect(res.determinante).not.toBeNull()
    expect(res.determinante!.code).toBe('Picardie')
  })

  it('classe correctement un trio LRN VU + PN + ZDET', () => {
    const statuts = [
      mkStatut({
        cd_type_statut: 'LRN',
        code_statut: 'VU',
        label_statut: 'VU France',
        lb_type_statut: 'Liste Rouge nationale',
      }),
      mkStatut({
        cd_type_statut: 'PN',
        code_statut: 'Art. 2',
        label_statut: 'Protégée — Art. 2',
        lb_type_statut: 'Protection nationale',
      }),
      mkStatut({
        cd_type_statut: 'ZDET',
        code_statut: 'Picardie',
        label_statut: 'Dét. ZNIEFF Picardie',
        lb_type_statut: 'Espèce déterminante ZNIEFF',
      }),
    ]
    const res = classifyStatuts(statuts)
    expect(res.lr).not.toBeNull()
    expect(res.protection).not.toBeNull()
    expect(res.determinante).not.toBeNull()
  })

  it('retient un statut LR LC seul (info utile, pas omise)', () => {
    const statuts = [
      mkStatut({
        cd_type_statut: 'LRN',
        code_statut: 'LC',
        label_statut: 'LC France',
        lb_type_statut: 'Liste Rouge nationale',
      }),
    ]
    const res = classifyStatuts(statuts)
    expect(res.lr).not.toBeNull()
    expect(res.lr!.code).toBe('LC')
    expect(res.lr!.color).toBe(IUCN_COLORS.LC)
    expect(res.protection).toBeNull()
    expect(res.determinante).toBeNull()
  })

  it('utilise la fallback couleur NA pour un code inconnu', () => {
    const statuts = [
      mkStatut({
        cd_type_statut: 'LRN',
        code_statut: 'XYZ',
        label_statut: 'Inconnu',
        lb_type_statut: 'Liste Rouge nationale',
      }),
    ]
    const res = classifyStatuts(statuts)
    expect(res.lr!.color).toBe('#C1B5A5')
  })

  it('détecte LR via fallback regroupement_type contenant "rouge" (cd_type_statut hors LR%)', () => {
    const statuts = [
      mkStatut({
        cd_type_statut: 'AUTRE',
        code_statut: 'VU',
        label_statut: 'VU',
        lb_type_statut: 'Catégorie alternative',
        regroupement_type: 'Liste rouge mondiale UICN',
      }),
    ]
    const res = classifyStatuts(statuts)
    expect(res.lr).not.toBeNull()
    expect(res.lr!.code).toBe('VU')
  })

  it('détecte Protection via fallback regroupement_type contenant "protection" (cd_type_statut hors PN%)', () => {
    const statuts = [
      mkStatut({
        cd_type_statut: 'DH',
        code_statut: 'Annexe II',
        label_statut: 'Directive Habitats Annexe II',
        lb_type_statut: 'Directive Habitats',
        regroupement_type: 'Protection européenne',
      }),
    ]
    const res = classifyStatuts(statuts)
    expect(res.protection).not.toBeNull()
    expect(res.protection!.code).toBe('Annexe II')
  })

  it('détecte ZNIEFF déterminante via fallback regroupement_type contenant "znieff" (cd_type_statut hors ZDET%)', () => {
    const statuts = [
      mkStatut({
        cd_type_statut: 'AUTRE',
        code_statut: 'HDF',
        label_statut: 'Déterminante Hauts-de-France',
        lb_type_statut: 'Espèce déterminante',
        regroupement_type: 'ZNIEFF Hauts-de-France',
      }),
    ]
    const res = classifyStatuts(statuts)
    expect(res.determinante).not.toBeNull()
    expect(res.determinante!.code).toBe('HDF')
  })
})

// ---------------------------------------------------------------------------
// Story backlog-data-correctness-statuts-lr — tests de garde data-correctness.
// D13 (over-match), D25 (tie-break multi-LRN par gravité), D14 (priorité
// protection / ZNIEFF déterministe, indépendante de l'ordre SQL).
// ---------------------------------------------------------------------------

describe('classifyStatuts — over-match regroupement_type (D13)', () => {
  it('ne laisse pas une « Liste rouge OSPAR » masquer la LRN française', () => {
    // regroupement_type contient « rouge » → over-match isLR. La garde vérifie
    // que la LRN canonique (cd_type_statut LRN) occupe bien le badge, pas OSPAR.
    const statuts = [
      mkStatut({
        cd_type_statut: 'AUTRE',
        code_statut: 'OSPAR',
        label_statut: 'Liste rouge OSPAR',
        lb_type_statut: 'Liste rouge OSPAR (Atlantique Nord-Est)',
        regroupement_type: 'Liste rouge OSPAR',
      }),
      mkStatut({
        cd_type_statut: 'LRN',
        code_statut: 'VU',
        label_statut: 'VU France',
        lb_type_statut: 'Liste Rouge nationale',
        regroupement_type: 'Liste rouge',
      }),
    ]
    const res = classifyStatuts(statuts)
    expect(res.lr!.type).toBe('Liste Rouge nationale')
    expect(res.lr!.code).toBe('VU')
  })

  it('ne laisse pas une « Convention de Bonn (protection internationale) » masquer la PN française', () => {
    // Ordre SQL défavorable : la convention internationale arrive AVANT la PN.
    const statuts = [
      mkStatut({
        cd_type_statut: 'CONV',
        code_statut: 'Annexe I',
        label_statut: 'Convention de Bonn — Annexe I',
        lb_type_statut: 'Convention de Bonn',
        regroupement_type: 'Protection internationale',
      }),
      mkStatut({
        cd_type_statut: 'PN',
        code_statut: 'Art. 2',
        label_statut: 'Protégée — Art. 2',
        lb_type_statut: 'Protection nationale',
        regroupement_type: 'Protection nationale',
      }),
    ]
    const res = classifyStatuts(statuts)
    expect(res.protection!.type).toBe('Protection nationale')
    expect(res.protection!.code).toBe('Art. 2')
  })

  it('ne laisse pas une ZNIEFF non-régionale masquer la ZDET de la région courante', () => {
    const statuts = [
      mkStatut({
        cd_type_statut: 'AUTRE',
        code_statut: 'HDF',
        label_statut: 'Déterminante Hauts-de-France',
        lb_type_statut: 'Espèce déterminante ZNIEFF Hauts-de-France',
        regroupement_type: 'ZNIEFF Hauts-de-France',
      }),
      mkStatut({
        cd_type_statut: 'ZDET',
        code_statut: 'region-courante',
        label_statut: 'Dét. ZNIEFF région courante',
        cd_sig: 'INSEED80',
        lb_type_statut: 'ZNIEFF Déterminantes',
        regroupement_type: 'ZNIEFF',
      }),
    ]
    const res = classifyStatuts(statuts, REGION_PICARDIE)
    expect(res.determinante!.code).toBe('region-courante')
  })
})

describe('classifyStatuts — tie-break multi-LRN par gravité (D25)', () => {
  it("retient EN plutôt que VU quand l'API renvoie [LRN VU, LRN EN]", () => {
    const statuts = [
      mkStatut({
        cd_type_statut: 'LRN',
        code_statut: 'VU',
        label_statut: 'VU France',
        lb_type_statut: 'Liste Rouge nationale',
      }),
      mkStatut({
        cd_type_statut: 'LRN',
        code_statut: 'EN',
        label_statut: 'EN France',
        lb_type_statut: 'Liste Rouge nationale',
      }),
    ]
    const res = classifyStatuts(statuts)
    expect(res.lr!.code).toBe('EN')
    expect(res.lr!.color).toBe(IUCN_COLORS.EN)
  })

  it('retient EN même si EN précède VU (ordre inverse → déterminisme)', () => {
    const statuts = [
      mkStatut({ cd_type_statut: 'LRN', code_statut: 'EN', label_statut: 'EN', lb_type_statut: 'Liste Rouge nationale' }),
      mkStatut({ cd_type_statut: 'LRN', code_statut: 'VU', label_statut: 'VU', lb_type_statut: 'Liste Rouge nationale' }),
    ]
    expect(classifyStatuts(statuts).lr!.code).toBe('EN')
  })

  it('retient CR sur EN et VU (gravité maximale CR > EN > VU)', () => {
    const statuts = [
      mkStatut({ cd_type_statut: 'LRN', code_statut: 'VU', label_statut: 'VU', lb_type_statut: 'Liste Rouge nationale' }),
      mkStatut({ cd_type_statut: 'LRN', code_statut: 'CR', label_statut: 'CR', lb_type_statut: 'Liste Rouge nationale' }),
      mkStatut({ cd_type_statut: 'LRN', code_statut: 'EN', label_statut: 'EN', lb_type_statut: 'Liste Rouge nationale' }),
    ]
    expect(classifyStatuts(statuts).lr!.code).toBe('CR')
  })

  it('ne dégrade pas la priorité LRN > LRR : LRN VU gagne sur LRR CR', () => {
    // La gravité ne s'applique qu'à priorité de portée égale (D25 secondaire).
    const statuts = [
      mkStatut({
        cd_type_statut: 'LRR',
        code_statut: 'CR',
        label_statut: 'CR Picardie',
        cd_sig: 'INPN.FR.PIC.LR',
        lb_type_statut: 'Liste rouge régionale Picardie',
      }),
      mkStatut({
        cd_type_statut: 'LRN',
        code_statut: 'VU',
        label_statut: 'VU France',
        lb_type_statut: 'Liste Rouge nationale',
      }),
    ]
    expect(classifyStatuts(statuts).lr!.code).toBe('VU')
  })
})

describe('classifyStatuts — priorité protection / ZNIEFF déterministe (D14)', () => {
  it("protection : PN prioritaire sur convention internationale quel que soit l'ordre", () => {
    const statuts = [
      mkStatut({
        cd_type_statut: 'PN',
        code_statut: 'Art. 3',
        label_statut: 'Protégée — Art. 3',
        lb_type_statut: 'Protection nationale',
      }),
      mkStatut({
        cd_type_statut: 'CONV',
        code_statut: 'Annexe II',
        label_statut: 'Convention de Berne — Annexe II',
        lb_type_statut: 'Convention de Berne',
        regroupement_type: 'Protection internationale',
      }),
    ]
    expect(classifyStatuts(statuts).protection!.type).toBe('Protection nationale')
  })

  it("protection : Art. 2 (plus restrictif) gagne sur Art. 3 indépendamment de l'ordre SQL", () => {
    const statuts = [
      mkStatut({
        cd_type_statut: 'PN',
        code_statut: 'Art. 3',
        label_statut: 'Protégée — Art. 3',
        lb_type_statut: 'Protection nationale',
      }),
      mkStatut({
        cd_type_statut: 'PN',
        code_statut: 'Art. 2',
        label_statut: 'Protégée — Art. 2',
        lb_type_statut: 'Protection nationale',
      }),
    ]
    expect(classifyStatuts(statuts).protection!.code).toBe('Art. 2')
  })

  it('ZNIEFF : ZDET région courante gagne sur ZDET autre région', () => {
    // Les deux sont des ZDET (priorité de type identique) : seule la région
    // courante (cd_sig configuré) départage. Sans `regionRef`, l'ordre d'arrivée
    // l'emporterait (testé séparément en défaut neutre AC3).
    const statuts = [
      mkStatut({
        cd_type_statut: 'ZDET',
        code_statut: 'autre-region',
        label_statut: 'Dét. ZNIEFF AuRA',
        cd_sig: 'INSEED69',
        lb_type_statut: 'ZNIEFF Déterminantes',
      }),
      mkStatut({
        cd_type_statut: 'ZDET',
        code_statut: 'region-courante',
        label_statut: 'Dét. ZNIEFF région courante',
        cd_sig: 'INSEED02',
        lb_type_statut: 'ZNIEFF Déterminantes',
      }),
    ]
    expect(classifyStatuts(statuts, REGION_PICARDIE).determinante!.code).toBe('region-courante')
  })
})

// ---------------------------------------------------------------------------
// Story prep-postepic10-7 — région de référence paramétrée (déhardcodage Picardie).
// ---------------------------------------------------------------------------

describe('isCurrentRegionRegional (AC1)', () => {
  it('matche un cd_sig exactement présent dans la région (LRR région)', () => {
    const s = mkStatut({ cd_type_statut: 'LRR', cd_sig: 'INSEER22' })
    expect(isCurrentRegionRegional(s, REGION_PICARDIE)).toBe(true)
  })

  it('matche aussi un code département de la région (ZDET)', () => {
    const s = mkStatut({ cd_type_statut: 'ZDET', cd_sig: 'INSEED60' })
    expect(isCurrentRegionRegional(s, REGION_PICARDIE)).toBe(true)
  })

  it('insensible à la casse du cd_sig', () => {
    const s = mkStatut({ cd_type_statut: 'LRR', cd_sig: 'inseer32' })
    expect(isCurrentRegionRegional(s, REGION_PICARDIE)).toBe(true)
  })

  it('ne matche pas un cd_sig hors région (autre région)', () => {
    const s = mkStatut({ cd_type_statut: 'LRR', cd_sig: 'INSEER84' })
    expect(isCurrentRegionRegional(s, REGION_PICARDIE)).toBe(false)
  })

  it('région vide → toujours false (défaut neutre)', () => {
    const s = mkStatut({ cd_type_statut: 'LRR', cd_sig: 'INSEER22' })
    expect(isCurrentRegionRegional(s, [])).toBe(false)
  })

  it('cd_sig null → false', () => {
    const s = mkStatut({ cd_type_statut: 'LRR', cd_sig: null })
    expect(isCurrentRegionRegional(s, REGION_PICARDIE)).toBe(false)
  })
})

describe('classifyStatuts — défaut neutre sans région (AC3)', () => {
  it('aucune LRR priorisée comme régionale : départage par gravité IUCN seule', () => {
    // Sans regionRef, les deux LRR sont à priorité 2 → le tie-break gravité
    // l'emporte (CR > EN). Aucune région n'est privilégiée (jamais Picardie).
    const statuts = [
      mkStatut({ cd_type_statut: 'LRR', code_statut: 'EN', cd_sig: 'INSEER22', lb_type_statut: 'Liste rouge régionale' }),
      mkStatut({ cd_type_statut: 'LRR', code_statut: 'CR', cd_sig: 'INSEER84', lb_type_statut: 'Liste rouge régionale' }),
    ]
    // Défaut (pas de 2ᵉ argument) ET argument explicite `[]` : même résultat.
    expect(classifyStatuts(statuts).lr!.code).toBe('CR')
    expect(classifyStatuts(statuts, []).lr!.code).toBe('CR')
  })

  it('un cd_sig autrefois « Picardie » n\'est plus privilégié par défaut', () => {
    // Régression du finding spike T0 : l\'ancienne logique aurait priorisé un
    // cd_sig contenant « PIC ». Désormais, sans région configurée, EN (région 22)
    // ne gagne PAS sur CR (région 84) — seule la gravité départage.
    const statuts = [
      mkStatut({ cd_type_statut: 'LRR', code_statut: 'EN', cd_sig: 'INSEER22', lb_type_statut: 'Liste rouge régionale Picardie' }),
      mkStatut({ cd_type_statut: 'LRR', code_statut: 'CR', cd_sig: 'INSEER84', lb_type_statut: 'Liste rouge régionale' }),
    ]
    expect(classifyStatuts(statuts).lr!.code).toBe('CR')
  })
})

describe('getIucnColor', () => {
  it.each([
    ['CR', '#A60808'],
    ['EN', '#FC7F3F'],
    ['VU', '#F9E814'],
    ['NT', '#CCE226'],
    ['LC', '#60C659'],
    ['DD', '#D1D1C6'],
    ['NA', '#C1B5A5'],
    ['NE', '#C1B5A5'],
  ])('mappe %s → %s', (code, expected) => {
    expect(getIucnColor(code)).toBe(expected)
  })

  it('fallback sur #C1B5A5 pour un code inconnu', () => {
    expect(getIucnColor('XYZ')).toBe('#C1B5A5')
  })

  it('insensible à la casse', () => {
    expect(getIucnColor('vu')).toBe('#F9E814')
  })
})

describe('getIucnCategoryLabel', () => {
  it('mappe VU → "Vulnérable"', () => {
    expect(getIucnCategoryLabel('VU')).toBe('Vulnérable')
  })

  it('retourne le code brut si inconnu', () => {
    expect(getIucnCategoryLabel('XYZ')).toBe('XYZ')
  })
})

// Story 20-4 AC7 — canonique de sévérité UICN (source unique de tri côté client).
// ⚠️ Assertions d'ORDRE, jamais de valeur absolue : les rangs sont des indices de
// comparaison, pas un contrat. Insérer un code plus grave (backlog-statuts-c1 en a
// inséré QUATRE en tête) décale légitimement tous les suivants — un `toBe(0)` aurait
// rougi pour la bonne implémentation, et l'ordre est la seule propriété qui compte.
describe('lrSeverityRank (story 20-4)', () => {
  it('ordonne CR < EN < VU < NT < LC < DD < NA = NE (croissant)', () => {
    const order = ['CR', 'EN', 'VU', 'NT', 'LC', 'DD'].map(lrSeverityRank)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(new Set(order).size).toBe(order.length) // strictement croissant
    expect(lrSeverityRank('DD')).toBeLessThan(lrSeverityRank('NA'))
    expect(lrSeverityRank('NA')).toBe(lrSeverityRank('NE')) // ex æquo assumé
  })

  it('insensible à la casse', () => {
    expect(lrSeverityRank('vu')).toBe(lrSeverityRank('VU'))
    expect(lrSeverityRank('cr')).toBe(lrSeverityRank('CR'))
  })

  it('renvoie +Infinity pour un code inconnu ou vide', () => {
    expect(lrSeverityRank('XYZ')).toBe(Number.POSITIVE_INFINITY)
    expect(lrSeverityRank('')).toBe(Number.POSITIVE_INFINITY)
  })
})

/**
 * Story `backlog-statuts-c1` — les 4 codes « disparu / éteint » que la base porte
 * (`RE` 306 taxons, `EX` 129, `CR*` 67, `EW` 18 — mesuré sur une base réelle le 2026-08-04) mais que
 * les trois tables ignoraient. Ils tombaient sur `POSITIVE_INFINITY`, c'est-à-dire
 * DERRIÈRE `NE` : une espèce disparue de la région perdait le départage face à une
 * `LC` et s'affichait « préoccupation mineure ».
 *
 * ⚠️ **Non couvrable en E2E** : le serveur Playwright tourne sans DB et ces codes
 * n'apparaissent dans aucune fixture. La preuve est unitaire — ne pas croire un E2E
 * vert sur ce point.
 */
describe('codes disparu/éteint — backlog-statuts-c1', () => {
  const DISPARUS = ['RE', 'EX', 'EW', 'CR*'] as const

  // AC1 — gravité UICN décroissante, les 12 codes connus.
  const ORDRE_CANONIQUE = [
    'EX', 'EW', 'RE', 'CR*', 'CR', 'EN', 'VU', 'NT', 'LC', 'DD', 'NA', 'NE',
  ] as const

  it('AC1 — ordonne EX > EW > RE > CR* > CR > EN > VU > NT > LC > DD > NA = NE', () => {
    const rangs = ORDRE_CANONIQUE.map(lrSeverityRank)
    expect(rangs).toEqual([...rangs].sort((a, b) => a - b))
    // Strictement croissant sur les 11 premiers (NA = NE ex æquo en queue).
    for (let i = 0; i < rangs.length - 2; i++) {
      expect(rangs[i]).toBeLessThan(rangs[i + 1])
    }
    expect(lrSeverityRank('NA')).toBe(lrSeverityRank('NE'))
  })

  it('AC1 — `CR*` se place entre `RE` et `CR` (incertitude sur une disparition)', () => {
    expect(lrSeverityRank('RE')).toBeLessThan(lrSeverityRank('CR*'))
    expect(lrSeverityRank('CR*')).toBeLessThan(lrSeverityRank('CR'))
  })

  it('AC1 — les 4 codes passent DEVANT toutes les catégories de menace ordinaires', () => {
    const pireOrdinaire = Math.min(...['CR', 'EN', 'VU', 'NT', 'LC', 'DD', 'NA', 'NE'].map(lrSeverityRank))
    for (const code of DISPARUS) {
      expect(lrSeverityRank(code)).toBeLessThan(pireOrdinaire)
    }
  })

  it('AC2 — libellé court pour RE / EX / EW', () => {
    expect(getIucnCategoryLabel('RE')).toBe('Disparue au niveau régional')
    expect(getIucnCategoryLabel('EX')).toBe('Éteinte au niveau mondial')
    expect(getIucnCategoryLabel('EW')).toBe("Éteinte à l'état sauvage")
  })

  it("AC2 — PAS de libellé pour `CR*` : son intitulé source est une phrase, pas un nom (→ S1)", () => {
    expect(IUCN_CATEGORY_LABELS['CR*']).toBeUndefined()
    expect(getIucnCategoryLabel('CR*')).toBe('CR*') // repli code brut, jamais une phrase inventée
  })

  it('AC3 — les 4 codes ont une couleur propre, JAMAIS le repli neutre', () => {
    for (const code of DISPARUS) {
      expect(IUCN_OFFICIAL[code]).toBeDefined()
      expect(getIucnColor(code)).not.toBe(IUCN_OFFICIAL_FALLBACK)
      expect(getIucnColor(code)).toBe(IUCN_OFFICIAL[code])
    }
  })

  it('AC3 — les 4 couleurs sont distinctes entre elles et des catégories non-disparues', () => {
    // `CR*` partage délibérément la teinte de `CR` (c'est une CR annotée, norme UICN
    // « CR(PE) » ; c'est le TEXTE du badge qui porte l'astérisque). Les trois codes
    // « disparu » proprement dits, eux, doivent être discernables.
    const familleDisparu = ['RE', 'EX', 'EW'].map((c) => getIucnColor(c))
    expect(new Set(familleDisparu).size).toBe(3)
    const autres = ['CR', 'EN', 'VU', 'NT', 'LC', 'DD', 'NA', 'NE'].map((c) => getIucnColor(c))
    for (const hex of familleDisparu) expect(autres).not.toContain(hex)
    expect(getIucnColor('CR*')).toBe(getIucnColor('CR'))
  })

  /**
   * AC3 — contraste AA (≥ 4,5:1) sur les **deux** motifs de pastille réellement rendus :
   *  1. fond PLEIN + texte `getContrastTextColor` (`LrCategoryBadge`, cards `/especes`) ;
   *  2. fond TEINTÉ `${color}18` (alpha 9,4 %) + texte = la couleur elle-même
   *     (`BadgeLR` d'`EspeceIdentite`, `LrBadge` de `TaxonEspecesTable`).
   *
   * ⚠️ **Bornée aux 4 codes de cette story, et ce n'est pas un oubli** : sur le motif 2,
   * les catégories CLAIRES préexistantes échouent largement (mesuré : VU 1,23:1,
   * NT 1,39:1, DD 1,49:1, NA/NE 1,90:1, LC 2,02:1, EN 2,34:1). Élargir la garde à toute
   * la palette la rendrait rouge d'entrée sur une dette qui n'appartient pas à C1.
   * Consigné dans `deferred-work.md` — ne pas lire ce test comme « la palette est AA ».
   */
  it('AC3 — contraste AA ≥ 4,5:1 sur les deux motifs de pastille', () => {
    const ALPHA_FOND_TEINTE = 0x18 / 255
    for (const code of DISPARUS) {
      const bg = getIucnColor(code)
      // Motif 1 — pastille pleine.
      expect(contrastRatio(bg, getContrastTextColor(bg))).toBeGreaterThanOrEqual(4.5)
      // Motif 2 — pastille bordée : la teinte sert de couleur de TEXTE.
      const fondTeinte = compositeOver(bg, '#ffffff', ALPHA_FOND_TEINTE)
      expect(contrastRatio(bg, fondTeinte)).toBeGreaterThanOrEqual(4.5)
    }
  })

  /**
   * Story `backlog-lr-badge-disparues-infobulle` (AC1) : la famille « disparue » de la RAMPE
   * des tableaux de bord. Teintes sombres, distinctes de `CR` (`#8b0000`) et entre elles ;
   * `CR*` partage la teinte de `CR` (même règle que la palette officielle : l'astérisque
   * porte la différence). `RE` ne reprend pas le `#7A0C25` officiel, trop proche de `CR`.
   * Teintes choisies au validateur du skill `dataviz` (adjacences EX → EW → RE → CR au-dessus
   * des seuils CVD et vision normale).
   */
  it('AC1 rampe : les 4 codes ont une couleur de rampe, distincte de CR sauf CR*', () => {
    for (const code of DISPARUS) expect(LR_DASHBOARD_RAMP[code]).toBeDefined()
    const famille = ['RE', 'EX', 'EW'].map((c) => LR_DASHBOARD_RAMP[c])
    expect(new Set(famille).size).toBe(3)
    const autres = Object.entries(LR_DASHBOARD_RAMP)
      .filter(([c]) => !(DISPARUS as readonly string[]).includes(c))
      .map(([, hex]) => hex.toLowerCase())
    for (const hex of famille) expect(autres).not.toContain(hex.toLowerCase())
    expect(LR_DASHBOARD_RAMP.RE.toLowerCase()).not.toBe(IUCN_OFFICIAL.RE.toLowerCase())
    expect(LR_DASHBOARD_RAMP['CR*']).toBe(LR_DASHBOARD_RAMP.CR)
  })

  it('AC1 rampe : contraste AA ≥ 4,5:1 du texte du badge sur les 4 codes', () => {
    for (const code of DISPARUS) {
      const bg = LR_DASHBOARD_RAMP[code]
      expect(bg, `${code} sans couleur de rampe`).toMatch(/^#[0-9a-f]{6}$/i)
      expect(contrastRatio(bg, getContrastTextColor(bg))).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('AC4 — repli `POSITIVE_INFINITY` conservé, mais aucun des 12 codes connus n’y tombe', () => {
    expect(lrSeverityRank('ZZ')).toBe(Number.POSITIVE_INFINITY)
    expect(lrSeverityRank('CR**')).toBe(Number.POSITIVE_INFINITY)
    for (const code of ORDRE_CANONIQUE) {
      expect(lrSeverityRank(code)).toBeLessThan(Number.POSITIVE_INFINITY)
    }
  })

  // AC5 — le cas qui a motivé la story : LR de MÊME priorité de portée, départagées
  // par la seule sévérité. L'ordre d'ENTRÉE ne doit rien changer (le bug d'origine
  // était un first-wins déguisé : `RE` arrivait avec un rang `Infinity`).
  describe('AC5 — non-régression `classifyStatuts` : le plus grave gagne, dans les deux sens', () => {
    const lrn = (code: string) =>
      mkStatut({ cd_type_statut: 'LRN', code_statut: code, label_statut: code, lb_type_statut: 'Liste rouge nationale' })

    it.each(DISPARUS)('%s l’emporte sur LC, quel que soit l’ordre d’entrée', (code) => {
      expect(classifyStatuts([lrn(code), lrn('LC')]).lr!.code).toBe(code)
      expect(classifyStatuts([lrn('LC'), lrn(code)]).lr!.code).toBe(code)
    })

    it('RE l’emporte aussi sur CR (une disparition n’est pas une menace parmi d’autres)', () => {
      expect(classifyStatuts([lrn('CR'), lrn('RE')]).lr!.code).toBe('RE')
      expect(classifyStatuts([lrn('RE'), lrn('CR')]).lr!.code).toBe('RE')
    })

    it('la couleur portée par le badge est bien celle du code retenu (pas le repli neutre)', () => {
      const res = classifyStatuts([lrn('LC'), lrn('RE')])
      expect(res.lr!.color).toBe(getIucnColor('RE'))
      expect(res.lr!.color).not.toBe(IUCN_OFFICIAL_FALLBACK)
    })
  })

  /**
   * AC6 — **garde auto-découvrante**. Elle n'énumère AUCUNE liste en dur : elle prend
   * l'union des clés des trois tables et exige que chaque code soit dans les trois.
   * Un 13ᵉ code ajouté à une seule table rougit ici, y compris s'il est ajouté dans un
   * fichier que personne ne relit. Sans elle, la faute que C1 corrige — un code présent
   * en base, absent des tables — resterait invisible : rien ne casse, rien ne throw, la
   * pastille s'affiche simplement en gris derrière `NE`.
   *
   * `CR*` est la SEULE exemption, côté libellés uniquement (AC2), et elle est nommée :
   * une exemption anonyme laisserait passer le prochain trou.
   */
  it('AC6 — les 3 tables (rang / libellé / couleur) couvrent exactement le même jeu de codes', () => {
    const SANS_LIBELLE = new Set(['CR*']) // AC2 — intitulé source = une phrase (→ S1)
    const union = new Set([
      ...Object.keys(LR_SEVERITY_RANK),
      ...Object.keys(IUCN_CATEGORY_LABELS),
      ...Object.keys(IUCN_OFFICIAL),
    ])
    const manquants: string[] = []
    for (const code of union) {
      if (!(code in LR_SEVERITY_RANK)) manquants.push(`${code}: absent de LR_SEVERITY_RANK`)
      if (!(code in IUCN_OFFICIAL)) manquants.push(`${code}: absent de IUCN_OFFICIAL (iucnColors.ts)`)
      if (!(code in IUCN_CATEGORY_LABELS) && !SANS_LIBELLE.has(code)) {
        manquants.push(`${code}: absent de IUCN_CATEGORY_LABELS`)
      }
    }
    expect(manquants).toEqual([])
    // ⚠️ Aucune assertion sur le CARDINAL de l'union (`toBe(12)`) : elle rougirait pour la
    // BONNE implémentation le jour où un 13ᵉ code est ajouté correctement aux trois tables
    // — exactement le défaut que T7 a corrigé sur `toBe(0)` quelques lignes plus haut. Ce
    // qui doit mordre, c'est la DISPARITION d'un code connu, pas l'arrivée d'un nouveau.
    for (const code of ORDRE_CANONIQUE) expect(union.has(code)).toBe(true)
  })

  /**
   * Story `backlog-lr-badge-disparues-infobulle` (AC2) : **la rampe des tableaux de bord entre
   * dans la garde.** C'est par elle que le défaut D1 est passé : la garde ci-dessus couvrait les
   * trois tables de la fiche, et `LR_DASHBOARD_RAMP` (badge de la liste patrimoniale, graphiques
   * Nivo des pages territoire) n'avait ni `RE`, ni `EX`, ni `EW`, ni `CR*`. La Pie-grièche grise
   * (`RE`) sortait en tête du tableau, cellule vide.
   *
   * `'Non évalué'` est une clé de LIBELLÉ, pas un code : exemptée, et nommée. `NE` se peint sous
   * elle (même catégorie, cf. `categorieListeRouge`) : seconde exemption, nommée aussi.
   */
  it('AC6 : la rampe des tableaux de bord couvre tout code de LR_SEVERITY_RANK, et rien d’autre', () => {
    const CLE_LIBELLE = 'Non évalué'
    const PEINT_SOUS_LIBELLE = new Set(['NE'])
    const manquants: string[] = []
    for (const code of Object.keys(LR_SEVERITY_RANK)) {
      if (code in LR_DASHBOARD_RAMP) continue
      if (PEINT_SOUS_LIBELLE.has(code) && CLE_LIBELLE in LR_DASHBOARD_RAMP) continue
      manquants.push(`${code}: absent de LR_DASHBOARD_RAMP (iucnColors.ts)`)
    }
    for (const cle of Object.keys(LR_DASHBOARD_RAMP)) {
      if (cle === CLE_LIBELLE) continue
      if (!(cle in LR_SEVERITY_RANK)) manquants.push(`${cle}: dans la rampe, absent de LR_SEVERITY_RANK`)
    }
    expect(manquants).toEqual([])
  })
})

/**
 * Revue de C1 : **régression de deuxième ordre**, invisible dans le
 * périmètre de la story.
 *
 * En donnant un rang FINI à `EX`/`EW`/`RE`/`CR*`, C1 change le code retenu par
 * `classifyStatuts` : une espèce portant `LRR(autre région) RE` + `LRR(autre région) NT`
 * — même priorité de portée, donc départage par la seule sévérité — sortait en `NT`, elle
 * sort désormais en `RE`. Or `RE` n'était dans AUCUN des jeux qui comptent « espèces sous
 * statut » : le correctif faisait donc **baisser** `nbLR`, vider un segment de la barre
 * « Répartition Liste rouge », et pouvait afficher « Aucune espèce menacée » sur un taxon
 * dont des espèces sont éteintes. Le mensonge de C1, remonté d'un cran.
 */
describe('LR_STATUT_CATEGORIES — compteur « sous statut LR » (revue C1)', () => {
  it('couvre les 4 codes disparus EN PLUS des 4 catégories menacées M3', () => {
    for (const code of ['EX', 'EW', 'RE', 'CR*']) {
      expect((LR_STATUT_CATEGORIES as readonly string[])).toContain(code)
    }
    for (const code of LR_MENACE_CATEGORIES) {
      expect((LR_STATUT_CATEGORIES as readonly string[])).toContain(code)
    }
  })

  it('`LR_MENACE_CATEGORIES` reste M3 INTACTE (question distincte, UX §5.2)', () => {
    expect([...LR_MENACE_CATEGORIES]).toEqual(['CR', 'EN', 'VU', 'NT'])
  })

  it('n’admet AUCUNE catégorie non menaçante (LC/DD/NA/NE hors compteur)', () => {
    for (const code of ['LC', 'DD', 'NA', 'NE']) {
      expect((LR_STATUT_CATEGORIES as readonly string[])).not.toContain(code)
    }
  })

  it('le code retenu par `classifyStatuts` face à une NT de même portée reste compté', () => {
    const lrr = (code: string) =>
      mkStatut({ cd_type_statut: 'LRR', cd_sig: 'INSEER99', code_statut: code, label_statut: code, lb_type_statut: 'Liste rouge régionale' })
    // Région de référence VIDE ⇒ les deux statuts tombent dans le même bucket de priorité.
    const retenu = classifyStatuts([lrr('NT'), lrr('RE')], []).lr!.code
    expect(retenu).toBe('RE') // C1
    expect((LR_STATUT_CATEGORIES as readonly string[])).toContain(retenu) // et il reste compté
  })
})

/**
 * Story `backlog-statuts-c2` — la sélection LR de la pilule de carte QUITTE le SQL.
 *
 * `lrCategorieFromBdcRows` est le seul pont entre les lignes LR candidates remontées
 * par la VM / le live GROUP BY et la règle de sélection. Il n'a **aucune règle propre** :
 * il adapte des lignes partielles vers `EspeceStatutBdc` et délègue à `classifyStatuts`.
 * Chaque cas ci-dessous reproduit une divergence RÉELLE, mesurée en base le
 * 2026-08-04 : la colonne « pilule » est ce que rendait le tri alphabétique SQL.
 */
describe('lrCategorieFromBdcRows — source unique de la pilule (backlog-statuts-c2)', () => {
  /** Lignes de MÊME portée (LRR, même cd_sig) : le départage se joue sur la gravité. */
  const memePortee = (codes: string[]): LigneLrCandidate[] =>
    codes.map((code) => ({ cd_type_statut: 'LRR', cd_sig: 'INSEER22', code_statut: code }))

  it('absence de lignes (null / undefined / []) → null, jamais un crash', () => {
    expect(lrCategorieFromBdcRows(null)).toBeNull()
    expect(lrCategorieFromBdcRows(undefined)).toBeNull()
    expect(lrCategorieFromBdcRows([])).toBeNull()
  })

  it.each([
    ['Butor étoilé', ['NA', 'VU'], 'NA', 'VU'],
    ['Fuligule milouin', ['LC', 'NA', 'VU'], 'LC', 'VU'],
    ["Sarcelle d'hiver", ['LC', 'NA', 'VU'], 'LC', 'VU'],
    ['Grande Aigrette', ['LC', 'NT'], 'LC', 'NT'],
    ['Puffin yelkouan', ['DD', 'EN', 'NA'], 'DD', 'EN'],
  ])(
    '%s : %j — l\'ancien tri alphabétique rendait %s, la gravité rend %s',
    (_espece, codes, ancienneP, attendu) => {
      const retenu = lrCategorieFromBdcRows(memePortee(codes as string[]))
      expect(retenu).toBe(attendu)
      expect(retenu).not.toBe(ancienneP) // le bug C2, en négatif
    }
  )

  it('rend EXACTEMENT le code de `classifyStatuts` (aucune règle propre)', () => {
    const lignes = memePortee(['LC', 'NA', 'VU'])
    const viaHelper = lrCategorieFromBdcRows(lignes, REGION_PICARDIE)
    const viaClassify = classifyStatuts(
      lignes.map((l) => mkStatut({ cd_type_statut: l.cd_type_statut!, cd_sig: l.cd_sig!, code_statut: l.code_statut! })),
      REGION_PICARDIE
    ).lr?.code
    expect(viaHelper).toBe(viaClassify)
  })

  it('la PORTÉE prime toujours la gravité : LRN LC bat LRR régionale CR', () => {
    const lignes: LigneLrCandidate[] = [
      { cd_type_statut: 'LRR', cd_sig: 'INSEER22', code_statut: 'CR' },
      { cd_type_statut: 'LRN', cd_sig: null, code_statut: 'LC' },
    ]
    expect(lrCategorieFromBdcRows(lignes, REGION_PICARDIE)).toBe('LC')
  })

  it('honore `regionRef` : la LRR régionale bat la LRR d\'une autre région', () => {
    const lignes: LigneLrCandidate[] = [
      { cd_type_statut: 'LRR', cd_sig: 'INSEER99', code_statut: 'CR' },
      { cd_type_statut: 'LRR', cd_sig: 'INSEER22', code_statut: 'LC' },
    ]
    expect(lrCategorieFromBdcRows(lignes, REGION_PICARDIE)).toBe('LC')
    // Région NEUTRE `[]` : même bucket de priorité ⇒ la gravité tranche.
    expect(lrCategorieFromBdcRows(lignes, [])).toBe('CR')
  })

  it('accepte une ligne LR reconnue par `regroupement_type` seul (parité `isLR`)', () => {
    const lignes: LigneLrCandidate[] = [
      { cd_type_statut: 'XX', regroupement_type: 'Liste rouge', code_statut: 'EN' },
    ]
    expect(lrCategorieFromBdcRows(lignes)).toBe('EN')
  })

  it('ignore une ligne qui n\'est pas Liste Rouge (protection, ZNIEFF)', () => {
    const lignes: LigneLrCandidate[] = [
      { cd_type_statut: 'PN', code_statut: 'Art. 3' },
      { cd_type_statut: 'ZDET', code_statut: 'D' },
    ]
    expect(lrCategorieFromBdcRows(lignes)).toBeNull()
  })

  /**
   * ⚠️ **Ce test affirmait l'inverse au premier jet** (`toBe('')` — « code brut relayé »),
   * et son titre — « tolère … sans planter » — déguisait une RÉGRESSION en robustesse.
   * Le SQL supprimé par C2 portait `AND v.code_statut IS NOT NULL AND v.code_statut <> ''` ;
   * sorti du SQL sans être rapatrié, le filtre manquait, et une ligne à code vide n'est pas
   * inoffensive : voir le cas MÉLANGÉ ci-dessous, le seul observable. Corrigé en revue C2 —
   * le filtre vit désormais dans `classifyStatuts`, donc sur la carte ET sur la fiche.
   */
  it('une ligne LR SANS code n\'est pas un candidat (ni pilule vide, ni badge vide)', () => {
    expect(lrCategorieFromBdcRows([{ cd_type_statut: 'LRN' }])).toBeNull()
    expect(lrCategorieFromBdcRows([{ cd_type_statut: 'LRN', code_statut: null }])).toBeNull()
    expect(lrCategorieFromBdcRows([{ cd_type_statut: 'LRN', code_statut: '  ' }])).toBeNull()
  })

  it('une LRN à code vide ne VOLE PAS la sélection à une LRR qui, elle, a un code', () => {
    // Le cas qui fait perdre une pilule : la PORTÉE tranche avant la gravité, donc la ligne
    // vide (LRN, priorité 0) battait la LRR `VU` (priorité 2) et rendait `''` — carte sans
    // pilule, fiche avec un badge vide, là où `VU` s'affichait avant C2.
    expect(
      lrCategorieFromBdcRows([
        { cd_type_statut: 'LRN', code_statut: '' },
        { cd_type_statut: 'LRR', cd_sig: 'INSEER22', code_statut: 'VU' },
      ], REGION_PICARDIE)
    ).toBe('VU')
  })
})

/**
 * Déterminisme de la sélection (story `backlog-statuts-s3`).
 *
 * ⚠️ **Le verdict de `classifyStatuts` dépendait de l'ORDRE des lignes reçues.** À priorité
 * de portée ÉGALE et gravité ÉGALE, le comparateur est strict (`<`) : c'est donc la première
 * ligne arrivée qui gagne. Or `PRIORITE_SELECTION_PORTEE` met `europeenne`, `mondiale` et
 * `inconnue` **à égalité** — délibérément (S1) — et deux LR de portées différentes portent
 * très souvent le même code (`LC`/`LC`). L'ordre venait de PostgreSQL, qui n'a jamais promis
 * d'ordre sans `ORDER BY`.
 *
 * Mesuré sur une base réelle le 2026-08-05 (`scripts/golden_statuts_s3_distinct.ts`) : **38 des
 * 2 641 taxons** observés portant un statut affichaient « Liste rouge européenne » ou
 * « Liste rouge mondiale » **au hasard du plan d'exécution** — un simple `REFRESH`, un
 * `VACUUM` ou un changement de statistiques pouvait faire basculer le libellé. Le CODE, lui,
 * n'a jamais bougé : ce n'est pas la gravité qui mentait, c'est le nom de la source citée.
 *
 * ⛔ **Le remède ne peut PAS vivre dans le SQL.** Un `ORDER BY … code_statut` dans la route
 * réglait le symptôme en faisant renaître un second lieu de décision de sélection — ce que
 * INV-007 interdit et ce que `lrSelectionSourceUnique.test.ts` détecte. Il vit donc ici, dans
 * l'unique implémentation, et profite à TOUS les call-sites (fiche, carte, catalogue).
 */
describe('classifyStatuts — déterminisme (backlog-statuts-s3)', () => {
  /** Deux LR à égalité parfaite de priorité (LRE et LRM sont rang 3) ET de gravité (LC). */
  const LRE: EspeceStatutBdc = {
    cd_type_statut: 'LRE',
    code_statut: 'LC',
    label_statut: 'Préoccupation mineure',
    cd_sig: 'EUROPE',
    lb_type_statut: 'Liste rouge européenne',
    regroupement_type: 'Liste rouge',
  }
  const LRM: EspeceStatutBdc = {
    ...LRE,
    cd_type_statut: 'LRM',
    cd_sig: 'WORLD',
    lb_type_statut: 'Liste rouge mondiale',
  }

  /**
   * ⚠️ **Le cas que la clé d'origine NE départageait PAS.** `cleDepartage` ne portait que
   * `(cd_type_statut, cd_sig, code_statut, label_statut)` : deux lignes égales sur ces quatre
   * champs mais citant deux documents et deux listes différentes restaient à égalité
   * PARFAITE, donc « premier arrivé », donc plan PostgreSQL. Or `lb_type_statut` est
   * exactement la valeur AFFICHÉE (`type:` du badge) — celle dont le JSDoc de `cleDepartage`
   * dit qu'elle basculait au hasard. La clé existait, mais pas sur le champ qui ment.
   *
   * Les cinq tests d'invariance d'origine ne pouvaient pas le voir : leurs paires diffèrent
   * toujours par `cd_type_statut`, donc la clé tranchait de toute façon. Relevé en revue
   * adverse par deux couches indépendantes.
   */
  it('départage deux lignes qui ne diffèrent QUE par le nom de la liste citée', () => {
    const a: EspeceStatutBdc = {
      cd_type_statut: 'LRE',
      code_statut: 'LC',
      label_statut: 'Préoccupation mineure',
      cd_sig: 'EUROPE',
      lb_type_statut: 'Liste rouge européenne — oiseaux',
      regroupement_type: 'Liste rouge',
      cd_doc: '434629',
    }
    const b: EspeceStatutBdc = { ...a, lb_type_statut: 'Liste rouge européenne — mammifères', cd_doc: '434630' }
    expect(classifyStatuts([a, b]).lr!.type).toBe(classifyStatuts([b, a]).lr!.type)
  })

  it('rend le MÊME verdict quel que soit l’ordre des lignes reçues', () => {
    expect(classifyStatuts([LRE, LRM])).toEqual(classifyStatuts([LRM, LRE]))
  })

  it('… et ce verdict nomme toujours la même liste', () => {
    expect(classifyStatuts([LRM, LRE]).lr?.type).toBe('Liste rouge européenne')
  })

  /**
   * ⚠️ **Le départage ne doit JAMAIS passer devant la gravité** : c'est la classe de mensonge
   * que C1 et C2 existent pour tuer. Ici `LRM EN` est plus grave que `LRE LC` — le tie-break
   * ne doit pas intervenir, quel que soit l'ordre d'arrivée.
   */
  it('ne prend JAMAIS le pas sur la gravité (le cas cd_ref 3081 de S1)', () => {
    const LRM_EN = { ...LRM, code_statut: 'EN', label_statut: 'En danger' }
    for (const ordre of [[LRE, LRM_EN], [LRM_EN, LRE]]) {
      expect(classifyStatuts(ordre).lr?.code).toBe('EN')
    }
  })

  /** Idem pour la portée : une LRN prime une LRE, dans les deux sens d'arrivée. */
  it('ne prend JAMAIS le pas sur la priorité de portée', () => {
    const LRN = {
      ...LRE,
      cd_type_statut: 'LRN',
      cd_sig: 'TERFXFR',
      lb_type_statut: 'Liste rouge nationale',
    }
    for (const ordre of [[LRE, LRN], [LRN, LRE]]) {
      expect(classifyStatuts(ordre).lr?.type).toBe('Liste rouge nationale')
    }
  })

  it('protection et ZNIEFF sont déterministes aussi', () => {
    const PN: EspeceStatutBdc = {
      cd_type_statut: 'PN',
      code_statut: 'NO3',
      label_statut: 'Article 3',
      cd_sig: 'TERFXFR',
      lb_type_statut: 'Protection nationale',
      regroupement_type: 'Protection',
    }
    const PN_BIS: EspeceStatutBdc = { ...PN, cd_sig: 'ETATFRA', label_statut: 'Article 3 bis' }
    expect(classifyStatuts([PN, PN_BIS])).toEqual(classifyStatuts([PN_BIS, PN]))

    const ZDET: EspeceStatutBdc = {
      cd_type_statut: 'ZDET',
      code_statut: 'true',
      label_statut: 'Déterminante ZNIEFF',
      cd_sig: 'INSEED02',
      lb_type_statut: 'ZNIEFF Déterminantes',
      regroupement_type: 'ZNIEFF',
    }
    const ZDET_BIS: EspeceStatutBdc = { ...ZDET, cd_sig: 'INSEED60' }
    expect(classifyStatuts([ZDET, ZDET_BIS])).toEqual(classifyStatuts([ZDET_BIS, ZDET]))
  })
})
