// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 16-6 AC6/AC7/AC13 — prédicats de GATE (A.10). Le vrai livrable : sans ces tests,
 * le garde-fou n'est pas verrouillé. Fixtures aux deux bords du seuil.
 */
import { describe, it, expect } from 'vitest'
import type {
  TaxonSaisonGroupePoint,
  TaxonStatutCubeEspece,
  TaxonStructureEspece,
} from '@/types/fiche-taxon'
import { buildTaxoHierarchy } from '../heavyChartTransforms'
import {
  passesGroupCardinalityGate,
  passesFamilleCardinalityGate,
  passesEspeceCardinalityGate,
  passesCardinalityGate,
  passesHierarchyGate,
  passesStatusMassGate,
} from '../heavyChartGates'

const structure = (over: Partial<TaxonStructureEspece>): TaxonStructureEspece => ({
  cd_ref: '1', nom_valide: 'Esp', nom_vern: null, group2_inpn: 'Oiseaux',
  famille: 'F', ordre: 'Passeriformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia',
  annees: [{ an_obs: 2010, nb_obs: 1 }], ...over,
})

const statut = (over: Partial<TaxonStatutCubeEspece>): TaxonStatutCubeEspece => ({
  cd_ref: '1', group2_inpn: 'Oiseaux', lrCode: null, protege: false, znieff: false,
  annees: [{ an_obs: 2010, nb_obs: 1 }], ...over,
})

/** Ordre RICHE : 1 chaîne d'ascendance, ≥5 familles, chacune ≥1 espèce → profondeur 2. */
function ordreRiche(nbFamilles: number): TaxonStructureEspece[] {
  return Array.from({ length: nbFamilles }, (_, i) =>
    structure({ cd_ref: String(i), nom_valide: `Esp ${i}`, famille: `Famille ${i}` }))
}

describe('passesHierarchyGate', () => {
  it('ordre riche (≥5 familles, ≥2 niveaux) → true', () => {
    const root = buildTaxoHierarchy(ordreRiche(6))
    expect(passesHierarchyGate(root, 'ordre')).toBe(true)
  })

  it('rang famille → false d\'emblée (dégénérescence par rang)', () => {
    const root = buildTaxoHierarchy(ordreRiche(6))
    expect(passesHierarchyGate(root, 'famille')).toBe(false)
  })

  it('ordre pauvre (< 5 familles directes) → false', () => {
    const root = buildTaxoHierarchy(ordreRiche(3))
    expect(passesHierarchyGate(root, 'ordre')).toBe(false)
  })

  it('arbre à 1 anneau (une seule espèce, chaîne mono-enfant) → false', () => {
    const root = buildTaxoHierarchy([structure({ cd_ref: '1' })])
    expect(passesHierarchyGate(root, 'classe')).toBe(false)
  })

  it('arbre null → false', () => {
    expect(passesHierarchyGate(null, 'regne')).toBe(false)
  })
})

describe('passesStatusMassGate', () => {
  it('< 5 espèces à statut → false', () => {
    const especes = Array.from({ length: 4 }, (_, i) => statut({ cd_ref: String(i), lrCode: 'VU' }))
    expect(passesStatusMassGate(especes)).toBe(false)
  })

  it('≥ 5 espèces à statut (LR menacée) → true', () => {
    const especes = Array.from({ length: 5 }, (_, i) => statut({ cd_ref: String(i), lrCode: 'EN' }))
    expect(passesStatusMassGate(especes)).toBe(true)
  })

  it('protégée / ZNIEFF comptent comme « à statut » ; LC seule ne compte pas', () => {
    const especes = [
      statut({ cd_ref: '1', protege: true }),
      statut({ cd_ref: '2', znieff: true }),
      statut({ cd_ref: '3', lrCode: 'CR' }),
      statut({ cd_ref: '4', lrCode: 'NT' }),
      statut({ cd_ref: '5', lrCode: 'VU' }),
      statut({ cd_ref: '6', lrCode: 'LC' }), // non menacée, non réglementée → ignorée
    ]
    expect(passesStatusMassGate(especes)).toBe(true) // 5 à statut (6e = LC ignorée)
  })
})

const saison = (over: Partial<TaxonSaisonGroupePoint>): TaxonSaisonGroupePoint => ({
  mois_obs: 6, group2_inpn: 'Oiseaux', nb_obs: 1, ...over,
})

describe('passesGroupCardinalityGate (story 18-7)', () => {
  it('1 seul groupe (toute la descendance dans « Oiseaux ») → false', () => {
    const points = [
      saison({ mois_obs: 3, group2_inpn: 'Oiseaux' }),
      saison({ mois_obs: 6, group2_inpn: 'Oiseaux' }),
      saison({ mois_obs: 9, group2_inpn: 'Oiseaux' }),
    ]
    expect(passesGroupCardinalityGate(points)).toBe(false)
  })

  it('≥2 groupes distincts → true', () => {
    const points = [
      saison({ group2_inpn: 'Oiseaux' }),
      saison({ group2_inpn: 'Mammifères' }),
    ]
    expect(passesGroupCardinalityGate(points)).toBe(true)
  })

  it('groupe fantôme présent uniquement sur des mois invalides (0/13) → ignoré', () => {
    const points = [
      saison({ mois_obs: 5, group2_inpn: 'Oiseaux' }),
      saison({ mois_obs: 0, group2_inpn: 'Mammifères' }), // hors [1,12] → ignoré
      saison({ mois_obs: 13, group2_inpn: 'Reptiles' }), // hors [1,12] → ignoré
    ]
    // Seul « Oiseaux » est à mois valide ⇒ 1 groupe rendu ⇒ false (pas de heatmap à 1 ligne).
    expect(passesGroupCardinalityGate(points)).toBe(false)
  })

  it('`null` et `\'Inconnu\'` normalisés sur la même clé (pas de double comptage)', () => {
    const points = [
      saison({ group2_inpn: null as unknown as string }),
      saison({ group2_inpn: 'Inconnu' }),
    ]
    // `null || 'Inconnu'` === 'Inconnu' ⇒ 1 seule clé ⇒ false.
    expect(passesGroupCardinalityGate(points)).toBe(false)
  })

  it('saison vide → false', () => {
    expect(passesGroupCardinalityGate([])).toBe(false)
  })
})

describe('passesFamilleCardinalityGate (story 18-49)', () => {
  it('1 seule famille (taxon mono-famille) → false', () => {
    const especes = [
      structure({ cd_ref: '1', famille: 'Anatidae' }),
      structure({ cd_ref: '2', famille: 'Anatidae' }),
    ]
    expect(passesFamilleCardinalityGate(especes)).toBe(false)
  })

  it('≥2 familles distinctes → true', () => {
    const especes = [
      structure({ cd_ref: '1', famille: 'Anatidae' }),
      structure({ cd_ref: '2', famille: 'Carabidae' }),
    ]
    expect(passesFamilleCardinalityGate(especes)).toBe(true)
  })

  it('`null` et `\'Inconnu\'` normalisés sur la même clé (pas de double comptage)', () => {
    const especes = [
      structure({ cd_ref: '1', famille: null as unknown as string }),
      structure({ cd_ref: '2', famille: 'Inconnu' }),
    ]
    expect(passesFamilleCardinalityGate(especes)).toBe(false)
  })

  it('espèces vides → false', () => {
    expect(passesFamilleCardinalityGate([])).toBe(false)
  })
})

describe('passesCardinalityGate (généralisation 18-56) + passesEspeceCardinalityGate', () => {
  it('passesCardinalityGate : compte les clés distinctes via keyFn, seuil par défaut 2', () => {
    expect(passesCardinalityGate([{ k: 'a' }, { k: 'a' }], (x) => x.k)).toBe(false)
    expect(passesCardinalityGate([{ k: 'a' }, { k: 'b' }], (x) => x.k)).toBe(true)
  })

  it('passesCardinalityGate : seuil personnalisable', () => {
    expect(passesCardinalityGate([{ k: 'a' }, { k: 'b' }], (x) => x.k, 3)).toBe(false)
    expect(passesCardinalityGate([{ k: 'a' }, { k: 'b' }, { k: 'c' }], (x) => x.k, 3)).toBe(true)
  })

  it('passesEspeceCardinalityGate : 1 cd_ref distinct (mono-spécifique) → false', () => {
    const especes = [
      structure({ cd_ref: '1', famille: 'Anatidae' }),
      structure({ cd_ref: '1', famille: 'Anatidae' }), // même cd_ref
    ]
    expect(passesEspeceCardinalityGate(especes)).toBe(false)
  })

  it('passesEspeceCardinalityGate : ≥ 2 cd_ref distincts → true', () => {
    const especes = [
      structure({ cd_ref: '1' }),
      structure({ cd_ref: '2' }),
    ]
    expect(passesEspeceCardinalityGate(especes)).toBe(true)
  })

  it('passesEspeceCardinalityGate : espèces vides → false', () => {
    expect(passesEspeceCardinalityGate([])).toBe(false)
  })
})
