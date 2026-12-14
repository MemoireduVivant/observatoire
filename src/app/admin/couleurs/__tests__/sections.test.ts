// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-25 : rangement déclaratif de la page Couleurs (AC1, AC2).
 */
import { describe, it, expect } from 'vitest'
import { List } from 'lucide-react'
import { themeSchema } from '@/lib/adminSchemas'
import {
  REGLAGES_COULEURS,
  SECTIONS_COULEURS,
  couvertureChamps,
  sectionsRendues,
  type SectionCouleurs,
} from '../sections'

const CHAMPS_SCHEMA = Object.keys(themeSchema.shape)

describe('SECTIONS_COULEURS : ordre (AC1)', () => {
  it('quatre sections dans cet ordre : Identité, Graphiques, Interface, Sommaire (story backlog-sommaire-3b)', () => {
    expect(SECTIONS_COULEURS.map((s) => s.titre)).toEqual(['Identité', 'Graphiques', 'Interface', 'Sommaire'])
  })

  it('Identité : primaire, accent puis le texte posé dessus (story 29), noms et icônes, fond de page', () => {
    const identite = SECTIONS_COULEURS[0]
    expect(identite.reglages.map((id) => REGLAGES_COULEURS[id].titre)).toEqual([
      'Couleur primaire',
      'Couleur d’accentuation',
      'Texte sur la couleur d’accentuation',
      'Noms de territoire et icônes de liste',
      'Fond de page',
    ])
  })

  it('Graphiques : couleurs des graphiques, couleurs de l’arbre du vivant, contours de polygone', () => {
    const graphiques = SECTIONS_COULEURS[1]
    expect(graphiques.reglages.map((id) => REGLAGES_COULEURS[id].titre)).toEqual([
      'Couleurs des graphiques',
      'Couleurs de l’arbre du vivant',
      'Contours de polygone',
    ])
  })

  it('Interface : « Bordure des champs » (19), le chargement groupé (18 et orbes), « Statistiques non affichées » (20), « Texte secondaire » (34) en dernier', () => {
    expect(SECTIONS_COULEURS[2].reglages.map((id) => REGLAGES_COULEURS[id].titre)).toEqual([
      'Bordure des champs',
      'Forme du chargement',
      'Animation de l’orbe',
      'Taille de l’orbe des fiches',
      'Couleur de chargement',
      'Couleurs du chargement',
      'Statistiques non affichées',
      'Texte secondaire',
    ])
    expect(sectionsRendues().map((s) => s.id)).toEqual(['identite', 'graphiques', 'interface', 'sommaire'])
  })

  // Story `backlog-sommaire-17` (D17-9) : les pilules ne prennent plus les couleurs du sommaire, sauf
  // l'anneau du clavier ; les aides ne nomment plus « les graphiques à afficher ».
  it('Sommaire (story backlog-sommaire-3b, AC3) : texte, puis icônes et surbrillance, à l’icône de liste', () => {
    const sommaire = SECTIONS_COULEURS[3]
    expect(sommaire.id).toBe('sommaire')
    expect(sommaire.icone).toBe(List)
    expect(sommaire.reglages).toEqual(['sommaireTexte', 'sommaireAccent'])
    expect(REGLAGES_COULEURS.sommaireTexte).toEqual({
      titre: 'Texte du sommaire',
      aide:
        'Noms et descriptions des sections, libellé du bouton flottant et nombre de graphiques par section. ' +
        'Par défaut : la couleur primaire, assombrie si elle est trop claire.',
      champs: ['toc_text_color'],
    })
    expect(REGLAGES_COULEURS.sommaireAccent).toEqual({
      titre: 'Icônes et surbrillance du sommaire',
      aide:
        'Icônes, barre et fond de la section en cours, contour des nombres, trait sous le titre, fond au survol et contour du graphique sélectionné au clavier. ' +
        'Les fonds en reprennent une teinte légère. Par défaut : la couleur d’accentuation, assombrie si elle est trop claire.',
      champs: ['toc_accent_color'],
    })
  })

  it('« Statistiques non affichées » écrit `stat_inactive_color`, avec l’aide tranchée', () => {
    expect(REGLAGES_COULEURS.statsInactives).toEqual({
      titre: 'Statistiques non affichées',
      aide:
        'Fond des statistiques que le visiteur peut ajouter à la page. Le libellé est écrit en blanc : ' +
        'choisissez une teinte assez soutenue. Par défaut : gris.',
      champs: ['stat_inactive_color'],
    })
  })

  it('« Couleur de chargement » écrit `spinner_color`, avec l’aide tranchée (story 18, AC5)', () => {
    expect(REGLAGES_COULEURS.chargement).toEqual({
      titre: 'Couleur de chargement',
      aide: 'Roue ou orbe affichée pendant le chargement des pages, de la carte et des listes. Par défaut : ambre.',
      champs: ['spinner_color'],
    })
  })

  it('story backlog-chargement-orbes (AC7) : forme, animation et couleurs, un champ chacun', () => {
    expect(REGLAGES_COULEURS.formeChargement.champs).toEqual(['spinner_style'])
    expect(REGLAGES_COULEURS.animationOrbe.champs).toEqual(['spinner_orbe_etat'])
    expect(REGLAGES_COULEURS.teinteChargement.champs).toEqual(['spinner_teinte'])
    expect(REGLAGES_COULEURS.tailleOrbeFiche.champs).toEqual(['spinner_orbe_taille_fiche'])
    // L'aide dit que les fiches gardent la couleur de chargement (exigence D5).
    expect(REGLAGES_COULEURS.teinteChargement.aide).toContain('Les fiches gardent toujours la couleur de chargement.')
  })

  it('« Bordure des champs » écrit `field_border_color`, avec l’aide tranchée (story 19, AC5)', () => {
    expect(REGLAGES_COULEURS.bordureChamps).toEqual({
      titre: 'Bordure des champs',
      aide:
        'Contour des champs de recherche, des listes déroulantes et des déclencheurs de filtres. ' +
        'Chaque emplacement garde sa propre transparence. Par défaut : doré clair.',
      champs: ['field_border_color'],
    })
  })

  it('« Texte secondaire » écrit `muted_text_color`, avec l’aide de la story 34 (AC5)', () => {
    expect(REGLAGES_COULEURS.texteSecondaire).toEqual({
      titre: 'Texte secondaire',
      aide:
        'Phrases d’aide, sources, crédits des photos et compteurs discrets des fiches. ' +
        'Choisissez une teinte assez soutenue pour le fond de vos pages. Par défaut : gris clair.',
      champs: ['muted_text_color'],
    })
  })

  it('une section vide n’est pas rendue, une section qui gagne un réglage l’est, à sa place', () => {
    const avecInterface: SectionCouleurs[] = SECTIONS_COULEURS.map((s) =>
      s.id === 'interface' ? { ...s, reglages: ['contours'] } : s,
    )
    expect(sectionsRendues(avecInterface).map((s) => s.id)).toEqual(['identite', 'graphiques', 'interface', 'sommaire'])
  })

  it('les phrases de section (AC10)', () => {
    expect(SECTIONS_COULEURS.map((s) => s.phrase)).toEqual([
      'Les couleurs de votre marque, reprises dans tout l’observatoire.',
      'Les couleurs qui dessinent vos données : graphiques et contours sur la carte.',
      'Les couleurs des commandes que vos visiteurs manipulent, et de leurs textes d’appoint.',
      'Les couleurs du sommaire qui mène vos visiteurs d’une section à l’autre, dans les fiches et les pages de territoire.',
    ])
  })
})

describe('couverture des champs de `themeSchema` (AC2)', () => {
  it('anti-vide : le schéma porte des champs', () => {
    expect(CHAMPS_SCHEMA.length).toBeGreaterThanOrEqual(8)
  })

  it('chaque champ de `themeSchema` est écrit par exactement un réglage rangé', () => {
    const { nonRanges, enDouble, inconnus } = couvertureChamps(CHAMPS_SCHEMA)
    expect(
      nonRanges,
      `Champ(s) de themeSchema sans réglage rangé : ${nonRanges.join(', ')}. Ranger son réglage dans ` +
        'SECTIONS_COULEURS (src/app/admin/couleurs/sections.ts), story backlog-admin-25.',
    ).toEqual([])
    expect(enDouble, `Champ(s) écrit(s) par plusieurs réglages : ${enDouble.join(', ')}`).toEqual([])
    expect(inconnus, `Champ(s) déclaré(s) mais absent(s) du schéma : ${inconnus.join(', ')}`).toEqual([])
  })

  it('anti-tautologie : un champ ajouté au schéma sans réglage rangé est nommé', () => {
    expect(couvertureChamps([...CHAMPS_SCHEMA, 'champ_fictif_color']).nonRanges).toEqual(['champ_fictif_color'])
  })

  it('anti-tautologie : un réglage déclaré mais rangé nulle part ne couvre pas son champ', () => {
    const sansContours = SECTIONS_COULEURS.map((s) => ({ ...s, reglages: s.reglages.filter((id) => id !== 'contours') }))
    expect(couvertureChamps(CHAMPS_SCHEMA, sansContours).nonRanges).toEqual(['polygon_color_light', 'polygon_color_dark'])
  })

  it('anti-tautologie : un champ écrit deux fois est nommé', () => {
    const double = SECTIONS_COULEURS.map((s) => (s.id === 'interface' ? { ...s, reglages: ['accent' as const] } : s))
    expect(couvertureChamps(CHAMPS_SCHEMA, double).enDouble).toEqual(['accent_color'])
  })
})
