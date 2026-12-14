// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Catalogue des ancres de visite : la SEULE liste des ancres (story `backlog-visites-3-ancres`, D3-1).
 *
 * Une ancre est un attribut `data-tour="<ancre>"` posé sur un élément d'écran ; quand plusieurs
 * éléments la partagent (une carte d'espèce par `cd_ref`), `data-tour-cle="<cle>"` les distingue.
 * Le type `AncreVisite` est tiré de cette liste : une étape qui nomme une ancre absente du
 * catalogue ne compile pas. Le préfixe nomme l'écran.
 *
 * ⛔ Une ancre ne change aucun comportement (D3-5) : posée sur un élément conditionnel, elle l'est
 * à l'intérieur de la condition. Retirer ou renommer une ancre fait rougir
 * `visitesAncresCablage.test.ts` : la visite au stand casserait sans un test rouge.
 */
export const ANCRES_VISITE = [
  // Parcours de test du moteur : posées par les tests eux-mêmes, jamais sur un écran réel.
  'visite-test-1',
  'visite-test-2',
  'visite-test-3',
  /** Accueil territoire, le `<span>` qui enrobe `TerritoireSelector` (barre latérale ; dans le tiroir sous 1024 px). */
  'accueil.type-territoire',
  /** Accueil territoire, le bouton « Menu » qui ouvre le menu de la page (sous 1024 px seulement). */
  'accueil.tiroir',
  /** Accueil territoire, une option du menu du type (cle = type, ex. `pnr`) ; menu ouvert seulement. */
  'accueil.type-option',
  /** Accueil territoire, le bouton fiche d'une zone (cle = code de zone) ; absent d'une zone sans observation. */
  'accueil.zone-fiche',
  /**
   * Accueil territoire, le cadre de la carte, posé sur la seule instance montée (barre latérale au
   * large, plein écran sous 1024 px). Story `backlog-visites-12-contenu-v1` : l'avant et l'après du
   * choix du type de zone.
   */
  'accueil.carte',
  /** Page territoire, la zone du graphique de phénologie ; absente si la stat est masquée. */
  'territoire.pheno',
  /** Page territoire, le menu des groupes d'espèces (bouton en barre ; ligne de la feuille des filtres sous 1024 px). */
  'territoire.filtre-groupes',
  /**
   * Page territoire, le bouton qui donne accès aux filtres sous 1024 px seulement : le bouton « Menu »
   * de la barre du menu de la page, qui porte les filtres (story backlog-bandeau-3, AC20 ; c'était le
   * bouton « Filtres » de la feuille). Le nom de l'ancre est gardé : il est écrit dans le contenu.
   */
  'territoire.filtres-feuille',
  /**
   * Page territoire, la carte entière du graphique « Groupes taxonomiques » ; absente si la stat est
   * masquée. Story `backlog-visites-13-retours-2026-10-29` : le cadrage des graphiques du haut (D13-4).
   */
  'territoire.groupes',
  /** Page territoire, la carte entière du graphique « Statuts listes rouges » ; absente si la stat est masquée. */
  'territoire.listes-rouges',
  /** Page territoire, la carte entière du graphique « Statuts réglementaires » ; absente si la stat est masquée. */
  'territoire.statuts-reglementaires',
  /** Page territoire, le bloc « Espèces patrimoniales » ; absent si la section est masquée. */
  'territoire.patrimoniales',
  /** Page territoire, le lien « Fiche » d'une ligne des espèces patrimoniales (cle = `cd_ref`). */
  'territoire.patrimoniale-fiche',
  /** Fiche, le bloc « Détail des statuts » ; absent (`null`) pour un taxon sans statut. */
  'fiche.statuts',
  /** Fiche, la carte de la phénologie. */
  'fiche.pheno',
  /**
   * Fiche, la carte du graphique « Listes rouges ». Sur la fiche taxon, elle porte sa sélection en
   * `data-tour-selection` (codes séparés par des virgules) : l'attente `attribut` de la V2 (D13-8).
   */
  'fiche.listes-rouges',
  /** Fiche taxon supra, la liste des espèces descendantes (chargée), filtrée avec la fiche. */
  'fiche.especes',
  /**
   * Fiche espèce ou taxon, le cadre de tête (retour, titre, actions). Story
   * `backlog-visites-12-contenu-v1` : l'arrivée sur la fiche. Jamais le Sommaire, qui ne paraît
   * qu'une fois cette tête sortie de l'écran.
   */
  'fiche.entete',
  /** Fiche, le bloc des chiffres clés. */
  'fiche.kpi',
  /** Fiche, le bouton « Lien » (copie du lien). */
  'fiche.lien',
  /** Fiche, un lien de rang du fil d'Ariane (cle = rang, ex. `classe`) ; absent sur le rang courant. */
  'fiche.ariane-rang',
  /** Fiche taxon supra, le bouton « Activer les filtres sur ce taxon » ; disparaît au clic. */
  'fiche.optin',
  /** Fiche, la section « Carte d'occurrence » (jamais la carte MapLibre, montée au défilement). */
  'fiche.carte',
  /** Accueil espèce, le bouton « Filtres » (1024 px et plus ; en dessous, les filtres sont dans le tiroir). */
  'especes.filtres',
  /** Accueil espèce, le bouton « Menu » qui ouvre le menu de la page : la liste et les filtres (sous 1024 px). */
  'especes.tiroir',
  /** Accueil espèce, le bouton « Modifier les filtres » du menu, qui ouvre l'écran « Filtres » (sous 1024 px). */
  'especes.tiroir-filtres',
  /**
   * Accueil espèce, les catégories de la Liste rouge : les pastilles du panneau des filtres, ou la
   * ligne « Catégories » de l'écran « Filtres » du menu. Absentes si l'admin n'offre aucune portée de
   * Liste rouge.
   */
  'especes.lr-categories',
  /** Accueil espèce, la liste virtualisée des espèces ; absente si la liste est vide. */
  'especes.liste',
  /** Accueil espèce, la carte d'une espèce (cle = `cd_ref`) ; non montée hors de la fenêtre virtualisée. */
  'especes.carte',
  /** Accueil espèce, le lien fiche d'une carte (cle = `cd_ref`). */
  'especes.carte-fiche',
  /** Accueil espèce, le bouton « Représentation » ; absent s'il n'y a qu'une représentation. */
  'especes.representation',
  /** Accueil espèce, une vignette du menu des représentations (cle = id, ex. `table`) ; menu ouvert. */
  'especes.representation-option',
  /** Accueil espèce, un nœud de l'arbre tableau (cle = `data-node-key`, ex. `phylum:Chordata`). */
  'especes.arbre-noeud',
  /**
   * Accueil espèce, le cadre de la représentation active (couronne, tableau…), posé aux deux sites
   * (bureau, étroit) : la recherche retient celui qui est visible. Story
   * `backlog-visites-13-retours-2026-10-29` : la couronne grisée, le double clic, le tableau.
   */
  'especes.vue',
  /** Accueil espèce, mode Tableau, cadre du taxon : les chiffres clés d'un taxon supra (chargés). Bureau seulement. */
  'especes.cadre-kpi',
  /** Accueil espèce, mode Tableau, cadre du taxon : la répartition Listes rouges d'un taxon supra (chargée). Bureau seulement. */
  'especes.cadre-statuts',
  /** Accueil espèce, mode Tableau, cadre du taxon : la liste des espèces descendantes (chargée). Bureau seulement. */
  'especes.cadre-liste',
] as const

/**
 * Les ancres répétées, que seule une `cle` désigne (`data-tour-cle`). Une étape qui en nomme une
 * sans `cle` viserait le premier élément trouvé : la garde de contenu l'interdit.
 */
export const ANCRES_VISITE_A_CLE: readonly (typeof ANCRES_VISITE)[number][] = [
  'accueil.type-option',
  'accueil.zone-fiche',
  'territoire.patrimoniale-fiche',
  'fiche.ariane-rang',
  'especes.carte',
  'especes.carte-fiche',
  'especes.representation-option',
  'especes.arbre-noeud',
]

/** Les ancres du parcours de test, posées par les tests : la garde de pose les ignore. */
export const PREFIXE_ANCRE_TEST = 'visite-test-'

/**
 * Le sélecteur CSS d'une ancre. Les valeurs viennent du catalogue et du contenu du dépôt, jamais
 * d'une saisie : on échappe tout de même, une clé (`cd_ref`, code de zone) restant une donnée.
 */
export function selecteurAncre(ancre: string, cle?: string): string {
  const base = `[data-tour="${echapper(ancre)}"]`
  return cle === undefined ? base : `${base}[data-tour-cle="${echapper(cle)}"]`
}

function echapper(v: string): string {
  // Guillemet, antislash et caractères de contrôle (\n, \f lèvent une SyntaxError) : échappement hexa CSS.
  return v.replace(/["\\\u0000-\u001f\u007f]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `)
}
