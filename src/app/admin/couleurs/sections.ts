// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Rangement de la page Couleurs (story backlog-admin-25) : quatre sections (la quatrième, Sommaire,
 * depuis la story backlog-sommaire-3b), et dans chacune ses réglages, dans l'ordre où la page les rend. **C'est la seule déclaration de cet ordre** : la page
 * la parcourt, aucun ordre n'est écrit ailleurs.
 *
 * Règle de rangement, sur ce que la couleur habille :
 *   · Identité   : la marque, reprise partout (primaire, accent et le texte posé dessus, couleur
 *                  des noms et icônes de liste, fond de page) ;
 *   · Graphiques : ce qui dessine les données (rampe des graphiques, contours de territoire) ;
 *   · Interface  : l'état des commandes que le visiteur manipule, et leurs textes d'appoint ;
 *   · Sommaire   : le bouton flottant et le panneau qui mènent d'une section à l'autre.
 *
 * Chaque réglage déclare les champs de `theme` qu'il écrit : le test de couverture
 * (`__tests__/sections.test.ts`) exige que chaque champ de `themeSchema` soit écrit par exactement
 * un réglage rangé. Ajouter une couleur, c'est ajouter son réglage ici, puis brancher son élément
 * dans l'aperçu (`ApercuCouleurs.tsx`) ou dire pourquoi il n'en a pas. Doc :
 * `docs/admin-config/theme.md`, section « Page Couleurs : sections et aperçu ».
 */
import { BarChart2, List, Palette, SlidersHorizontal, type LucideIcon } from 'lucide-react'
import type { AdminConfig } from '@/lib/adminConfig'

export type ChampTheme = keyof AdminConfig['theme']

export type IdReglage =
  | 'primaire'
  | 'accent'
  | 'texteAccent'
  | 'icone'
  | 'fond'
  | 'graphiques'
  | 'arbre'
  | 'contours'
  | 'bordureChamps'
  | 'formeChargement'
  | 'animationOrbe'
  | 'tailleOrbeFiche'
  | 'chargement'
  | 'teinteChargement'
  | 'statsInactives'
  | 'texteSecondaire'
  | 'sommaireTexte'
  | 'sommaireAccent'

export interface ReglageCouleur {
  /** Titre du bloc, rendu en `<h3>`. */
  titre: string
  /** Aide sous le titre. */
  aide: string
  /** Les champs de `theme` que ce réglage écrit. */
  champs: readonly ChampTheme[]
}

export type IdSection = 'identite' | 'graphiques' | 'interface' | 'sommaire'

export interface SectionCouleurs {
  id: IdSection
  titre: string
  icone: LucideIcon
  phrase: string
  /** Réglages de la section, dans l'ordre de rendu. Vide : la section n'est pas rendue. */
  reglages: readonly IdReglage[]
}

export const REGLAGES_COULEURS: Readonly<Record<IdReglage, ReglageCouleur>> = {
  primaire: {
    titre: 'Couleur primaire',
    aide: 'Boutons, accents, sidebar, éléments interactifs de l’interface',
    champs: ['primary_ramp'],
  },
  accent: {
    titre: 'Couleur d’accentuation',
    // Story backlog-admin-29 (AC9) : l'accent peint aussi des boutons depuis la story 24.
    aide: 'Dégradés des titres, boutons et pastilles d’action du site et de l’administration.',
    champs: ['accent_color'],
  },
  // Story backlog-admin-29 : une propriété de l'accent, rangée dans son bloc, pas une couleur
  // d'interface. Trois choix, jamais une pipette (D1).
  texteAccent: {
    titre: 'Texte sur la couleur d’accentuation',
    aide:
      'Libellés des boutons, pastilles et menus peints avec la couleur d’accentuation, sur le site ' +
      'comme dans l’administration. Par défaut : automatique, le plus lisible des deux.',
    champs: ['on_accent_text'],
  },
  icone: {
    titre: 'Noms de territoire et icônes de liste',
    aide: 'Couleur des noms de commune/zone dans les listes et des icônes associées (type de territoire, observations, espèces)',
    champs: ['icon_color'],
  },
  fond: {
    titre: 'Fond de page',
    aide: 'Couleurs de fond de l’interface publique',
    champs: ['background_auto', 'background_ramp'],
  },
  graphiques: {
    titre: 'Couleurs des graphiques',
    // Story backlog-admin-17 (AC9) : ce que voit le visiteur, jamais la bibliothèque qui dessine.
    aide: 'Couleurs des graphiques et des représentations de l’arbre du vivant',
    champs: ['chart_ramp'],
  },
  // Story backlog-arbre-couleurs-3 (D3-9) : comment la rampe des graphiques s'applique à l'arbre.
  // Aucun nom de teinte : le réglage dit une répartition, pas une couleur. Pas d'élément dans
  // l'aperçu collant (`ApercuCouleurs.tsx`) : les aperçus de l'arbre vivent dans le réglage même
  // (`ApercuArbreCouleurs.tsx`, story backlog-arbre-couleurs-4).
  arbre: {
    titre: 'Couleurs de l’arbre du vivant',
    aide:
      'S’applique aux représentations de l’accueil Espèces : mosaïque, empilement, rayonnement, couronne ' +
      'et galaxie. Par défaut : une couleur par grand groupe.',
    champs: ['arbre_mode', 'arbre_tirage', 'arbre_largeur', 'arbre_epingles'],
  },
  contours: {
    titre: 'Contours de polygone',
    aide: 'Couleur des contours de territoire sur la carte, commutée automatiquement selon le ton du fond actif',
    champs: ['polygon_color_light', 'polygon_color_dark'],
  },
  // Story backlog-admin-19 : nommé par son rôle ; « doré » n'apparaît que comme défaut (consensus S2).
  bordureChamps: {
    titre: 'Bordure des champs',
    aide:
      'Contour des champs de recherche, des listes déroulantes et des déclencheurs de filtres. ' +
      'Chaque emplacement garde sa propre transparence. Par défaut : doré clair.',
    champs: ['field_border_color'],
  },
  // Story backlog-admin-18 : nommé par son rôle, jamais par sa teinte (consensus S2).
  // Story backlog-chargement-orbes (AC7) : la forme et l'animation encadrent la couleur ; une orbe
  // aussi bien qu'une roue suit la couleur de chargement.
  formeChargement: {
    titre: 'Forme du chargement',
    aide:
      'Ce que vos visiteurs voient pendant le chargement des fiches, de la carte, du calendrier et des listes : ' +
      'une roue qui tourne, ou une orbe animée en points. Par défaut : la roue.',
    champs: ['spinner_style'],
  },
  animationOrbe: {
    titre: 'Animation de l’orbe',
    aide: 'Le mouvement des points, le même sur tout le site. Par défaut : Respiration.',
    champs: ['spinner_orbe_etat'],
  },
  tailleOrbeFiche: {
    titre: 'Taille de l’orbe des fiches',
    aide:
      'Sur l’écran « Chargement des données… » des fiches et de l’accueil Espèces, de 64 à 240 px. ' +
      'Plus elle est grande, plus ses points s’adoucissent. Par défaut : 160 px.',
    champs: ['spinner_orbe_taille_fiche'],
  },
  chargement: {
    titre: 'Couleur de chargement',
    aide: 'Roue ou orbe affichée pendant le chargement des pages, de la carte et des listes. Par défaut : ambre.',
    champs: ['spinner_color'],
  },
  teinteChargement: {
    titre: 'Couleurs du chargement',
    aide:
      'Une seule couleur : la couleur de chargement partout. Couleurs des graphiques : la carte, le calendrier, ' +
      'l’arbre du vivant, les listes et la comparaison prennent chacun une des 7 couleurs des graphiques. ' +
      'Les fiches gardent toujours la couleur de chargement. Par défaut : une seule couleur.',
    champs: ['spinner_teinte'],
  },
  // Story backlog-admin-20 : libellé et aide tranchés le 2026-10-02.
  statsInactives: {
    titre: 'Statistiques non affichées',
    aide:
      'Fond des statistiques que le visiteur peut ajouter à la page. Le libellé est écrit en blanc : ' +
      'choisissez une teinte assez soutenue. Par défaut : gris.',
    champs: ['stat_inactive_color'],
  },
  // Story backlog-admin-34 : nommé par son rôle ; « gris clair » n'apparaît que comme défaut.
  texteSecondaire: {
    titre: 'Texte secondaire',
    aide:
      'Phrases d’aide, sources, crédits des photos et compteurs discrets des fiches. ' +
      'Choisissez une teinte assez soutenue pour le fond de vos pages. Par défaut : gris clair.',
    champs: ['muted_text_color'],
  },
  // Story backlog-sommaire-3b : un réglage par seuil de lisibilité (texte 4,5:1, accent 3:1).
  // Story backlog-sommaire-12 : les aides nomment ce que le sommaire montre désormais (descriptions,
  // graphiques à afficher ou masquer, que le site public appelle « pilules ») ; vocabulaire admin, « graphique ».
  // « Assombrie » ne promet pas la lisibilité : c'est le badge qui la dit, sur le panneau.
  // Story backlog-sommaire-17 (D17-9) : les pilules ne prennent plus ces deux couleurs (dégradé ou gris
  // des statistiques non affichées), sauf l'anneau du clavier : les aides ne les nomment plus.
  sommaireTexte: {
    titre: 'Texte du sommaire',
    aide:
      'Noms et descriptions des sections, libellé du bouton flottant et nombre de graphiques par section. ' +
      'Par défaut : la couleur primaire, assombrie si elle est trop claire.',
    champs: ['toc_text_color'],
  },
  sommaireAccent: {
    titre: 'Icônes et surbrillance du sommaire',
    aide:
      'Icônes, barre et fond de la section en cours, contour des nombres, trait sous le titre, fond au survol et contour du graphique sélectionné au clavier. ' +
      'Les fonds en reprennent une teinte légère. Par défaut : la couleur d’accentuation, assombrie si elle est trop claire.',
    champs: ['toc_accent_color'],
  },
}

export const SECTIONS_COULEURS: readonly SectionCouleurs[] = [
  {
    id: 'identite',
    titre: 'Identité',
    icone: Palette,
    phrase: 'Les couleurs de votre marque, reprises dans tout l’observatoire.',
    reglages: ['primaire', 'accent', 'texteAccent', 'icone', 'fond'],
  },
  {
    id: 'graphiques',
    titre: 'Graphiques',
    icone: BarChart2,
    phrase: 'Les couleurs qui dessinent vos données : graphiques et contours sur la carte.',
    reglages: ['graphiques', 'arbre', 'contours'],
  },
  {
    id: 'interface',
    titre: 'Interface',
    icone: SlidersHorizontal,
    phrase: 'Les couleurs des commandes que vos visiteurs manipulent, et de leurs textes d’appoint.',
    // Places fixées ici, quel que soit l'ordre de livraison du lot : « Bordure des champs »
    // (story 19), « Couleur de chargement » (story 18), « Statistiques non affichées » (story 20),
    // puis « Texte secondaire » en dernier (story 34).
    // Story backlog-chargement-orbes : forme, animation, couleur puis couleurs du chargement, groupés.
    reglages: [
      'bordureChamps',
      'formeChargement',
      'animationOrbe',
      'tailleOrbeFiche',
      'chargement',
      'teinteChargement',
      'statsInactives',
      'texteSecondaire',
    ],
  },
  {
    id: 'sommaire',
    titre: 'Sommaire',
    icone: List,
    phrase: 'Les couleurs du sommaire qui mène vos visiteurs d’une section à l’autre, dans les fiches et les pages de territoire.',
    reglages: ['sommaireTexte', 'sommaireAccent'],
  },
]

/** Les sections que la page rend : une section sans réglage ne l'est pas. */
export function sectionsRendues(sections: readonly SectionCouleurs[] = SECTIONS_COULEURS): SectionCouleurs[] {
  return sections.filter((s) => s.reglages.length > 0)
}

export interface Couverture {
  /** Champs du schéma qu'aucun réglage rangé n'écrit. */
  nonRanges: string[]
  /** Champs écrits par plus d'un réglage rangé. */
  enDouble: string[]
  /** Champs déclarés par un réglage rangé mais absents du schéma. */
  inconnus: string[]
}

/**
 * Couverture des champs du schéma par les réglages RANGÉS dans une section (un réglage déclaré
 * mais rangé nulle part ne compte pas : la page ne le rendrait pas).
 */
export function couvertureChamps(
  champsSchema: readonly string[],
  sections: readonly SectionCouleurs[] = SECTIONS_COULEURS,
  reglages: Readonly<Record<string, ReglageCouleur>> = REGLAGES_COULEURS,
): Couverture {
  const ecrits = new Map<string, number>()
  for (const s of sections) {
    for (const id of s.reglages) {
      for (const champ of reglages[id]?.champs ?? []) ecrits.set(champ, (ecrits.get(champ) ?? 0) + 1)
    }
  }
  return {
    nonRanges: champsSchema.filter((c) => !ecrits.has(c)),
    enDouble: [...ecrits].filter(([, n]) => n > 1).map(([c]) => c),
    inconnus: [...ecrits.keys()].filter((c) => !champsSchema.includes(c)),
  }
}
