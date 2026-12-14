// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { extractListePatrimoniale } from '../statDataExtractors'
import type { StatDefinition } from './types'
import { BASE_FILTERS, TEMPORAL_FILTERS } from './baseFilters'
import { extracteurProjete, extracteurProjeteContextuel, type DescripteurProjete } from './extracteurProjete'
import { proprietesTableListesRouges } from '../charts/construire/listesRouges'
import { proprietesTableStatutsReglementaires } from '../charts/construire/statutsReglementaires'
import { proprietesTableWaffleStatuts } from '../charts/construire/waffleStatuts'
import { proprietesTableBumpStatutsLR } from '../charts/construire/bumpStatutsLR'
import { proprietesTableChordStatuts } from '../charts/construire/chordStatuts'
import { proprietesTableSankeyStatuts } from '../charts/construire/sankeyStatuts'
import { proprietesTableRadar } from '../charts/construire/radar'
import { proprietesTableMarimekko } from '../charts/construire/marimekko'

/**
 * Descripteurs de la Vue tableau des stats de conservation portées (story `backlog-vue-tableau-7`,
 * D7-2) : la catégorie UICN dans l'ordre du graphique, puis la mesure dessinée.
 */
const TABLE_LISTES_ROUGES: DescripteurProjete = { mode: 'projetee', mesure: 'nb_especes', dimension: 'Catégorie UICN' }
/** Le libellé du statut que la tuile affiche (jamais le type de texte). */
const TABLE_STATUTS_REGLEMENTAIRES: DescripteurProjete = { mode: 'projetee', mesure: 'nb_especes', dimension: 'Statut' }
const TABLE_WAFFLE_STATUTS: DescripteurProjete = { mode: 'projetee', mesure: 'nb_especes', mesuresAnnexes: ['part_pct'], dimension: 'Catégorie UICN' }
/** La courbe dessine un nombre d'espèces (axe log), pas un rang : la table aussi. */
const TABLE_BUMP_STATUTS_LR: DescripteurProjete = { mode: 'projetee', mesure: 'nb_especes', dimension: 'Catégorie UICN' }
/** Flux : le niveau affiché (nommé par le constructeur, `dimension` n'est qu'un repli), puis la catégorie UICN. */
const TABLE_CHORD_STATUTS: DescripteurProjete = { mode: 'projetee', mesure: 'nb_especes', dimension: 'Groupe', dimensionCible: 'Catégorie UICN' }
/** Une ligne par axe : son libellé (unité comprise), puis la valeur brute, sous le nom du territoire. */
const TABLE_RADAR: DescripteurProjete = { mode: 'projetee', mesure: 'nb_especes', dimension: 'Axe' }
/** Une ligne par cellule : le niveau affiché, la catégorie, les espèces, la part dans la colonne. */
const TABLE_MARIMEKKO: DescripteurProjete = { mode: 'projetee', mesure: 'nb_especes', mesuresAnnexes: ['part_pct'], dimension: 'Groupe', dimensionCible: 'Catégorie UICN' }
const TABLE_SANKEY_STATUTS: DescripteurProjete = { mode: 'projetee', mesure: 'nb_especes', dimension: 'Groupe', dimensionCible: 'Catégorie UICN' }

export const CONSERVATION_STATS: StatDefinition[] = [
  {
    key: 'listesRouges',
    availableContexts: ['taxon'],
    title: 'Statuts listes rouges',
    icon: 'ShieldAlert',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'half',
    defaultVisible: true,
    component: 'RedListBar',
    mobileMinWidth: 450,
    dataRequirements: ['statuts'],
    category: 'conservation',
    kind: 'chart',
    table: TABLE_LISTES_ROUGES,
    description: 'Espèces par catégorie UICN (CR, EN, VU, NT, LC)',
    affectedByFilters: BASE_FILTERS,
    dataExtractor: extracteurProjete('redListBar', proprietesTableListesRouges, TABLE_LISTES_ROUGES),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz-only',
      pdfSize: 'half',
      pngLayout: 'viz-only',
    },
    info: {
      axes: { x: 'Catégorie Liste rouge UICN', y: "Nombre d'espèces" },
      method: "Comptage des espèces distinctes (cd_ref) par catégorie de menace UICN : CR (en danger critique), EN (en danger), VU (vulnérable), NT (quasi menacé), LC (préoccupation mineure). Basé sur les statuts BDC nationaux et régionaux.",
      insight: "Donne une photographie de la pression de menace sur la biodiversité du territoire. La présence d'espèces CR ou EN signale des enjeux de conservation prioritaires. La proportion LC/NT renseigne sur la santé globale des communautés.",
    },
  },
  {
    key: 'statutsReglementaires',
    availableContexts: ['taxon'],
    title: 'Statuts réglementaires',
    icon: 'Scale',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'half',
    defaultVisible: true,
    component: 'StatusTreemap',
    dataRequirements: ['statuts'],
    category: 'conservation',
    kind: 'chart',
    table: TABLE_STATUTS_REGLEMENTAIRES,
    description: 'Répartition des espèces par type de protection réglementaire',
    affectedByFilters: BASE_FILTERS,
    dataExtractor: extracteurProjete('treemap', proprietesTableStatutsReglementaires, TABLE_STATUTS_REGLEMENTAIRES),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz+table',
      pdfSize: 'half',
      pngLayout: 'viz+table',
      tableColumns: ['label', 'nb_sp', 'nb_obs'],
    },
    info: {
      method: "Comptage des espèces distinctes (cd_ref) par type de statut réglementaire (protection nationale, directive Habitats, convention de Berne, etc.). Une espèce peut apparaître dans plusieurs catégories. La surface de chaque rectangle est proportionnelle au nombre d'espèces.",
      insight: "Montre l'étendue de la couverture réglementaire sur le territoire. Un territoire avec beaucoup d'espèces protégées a des obligations légales fortes en matière d'aménagement et de gestion.",
    },
  },
  {
    key: 'sankeyGroupesStatuts',
    availableContexts: ['taxon'],
    title: 'Sankey Groupes → Statuts',
    icon: 'Workflow',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: false,
    component: 'SankeyGroupesStatuts',
    mobileMinWidth: 600,
    dataRequirements: ['synthese', 'statuts'],
    category: 'conservation',
    kind: 'chart',
    table: TABLE_SANKEY_STATUTS,
    description: 'Flux directionnels entre groupes taxonomiques et catégories de liste rouge UICN',
    affectedByFilters: BASE_FILTERS,
    dataExtractor: extracteurProjeteContextuel('sankey', proprietesTableSankeyStatuts, TABLE_SANKEY_STATUTS),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz-only',
      pdfSize: 'full',
      pngLayout: 'viz-only',
      uiControlsToHide: ['[data-sankey-non-evalue-toggle]'],
    },
    info: {
      method: "Chaque flux relie un groupe taxonomique (à gauche) à une catégorie de liste rouge UICN (à droite). La largeur du flux est proportionnelle au nombre d'espèces dans ce croisement. Les espèces sans évaluation LR sont regroupées dans \"Non évalué\".",
      insight: "Identifiez quels groupes contribuent aux catégories les plus menacées (CR, EN, VU). Une bande large vers \"Non évalué\" signale un déficit de connaissance sur ce groupe — ces espèces mériteraient une évaluation. Comparez la diversité des flux : un groupe avec des bandes vers toutes les catégories est bien connu, un groupe avec une seule bande massive est sous-évalué.",
    },
  },
  {
    key: 'marimekkoGroupesStatuts',
    availableContexts: [],
    title: 'Marimekko Groupes × Statuts',
    icon: 'LayoutList',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: false,
    component: 'MarimekkoGroupesStatuts',
    mobileMinWidth: 550,
    dataRequirements: ['synthese', 'statuts'],
    category: 'conservation',
    kind: 'chart',
    table: TABLE_MARIMEKKO,
    description: 'Taille relative des groupes taxonomiques avec profil de conservation normalisé',
    affectedByFilters: BASE_FILTERS,
    dataExtractor: extracteurProjeteContextuel('marimekko', proprietesTableMarimekko, TABLE_MARIMEKKO),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz-only',
      pdfSize: 'full',
      pngLayout: 'viz-only',
    },
    info: {
      method: "Chaque barre représente un groupe taxonomique. La largeur est proportionnelle au nombre total d'espèces du groupe. L'empilement interne (normalisé à 100%) montre la répartition par catégorie UICN. Lecture combinée : taille relative des groupes ET profil de conservation de chacun.",
      insight: "Comparez les barres étroites (petits groupes) aux barres larges (groupes dominants). Un petit groupe avec beaucoup de rouge/orange est proportionnellement plus menacé qu'un grand groupe avec la même quantité absolue de menacées. La largeur contextualise la menace.",
    },
  },
  {
    key: 'listePatrimoniale',
    availableContexts: [],
    title: 'Espèces patrimoniales',
    icon: 'Star',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: true,
    component: null,  // rendu externalisé — TerritoirePageClient.tsx
    dataRequirements: ['synthese', 'taxonomie', 'statuts'],
    category: 'conservation',
    kind: 'table',
    table: { mode: 'liste' },
    // Story `backlog-patrimoniale-definition-instance` (AC7) : aucune catégorie citée, la
    // définition est celle de l'instance (`statuts_config.patrimoniale`).
    description: 'Tableau des espèces à enjeux de conservation, selon la définition des espèces patrimoniales réglée pour l\'observatoire',
    affectedByFilters: BASE_FILTERS,
    // Story `backlog-vue-tableau-6` (D6-5) : le 4ᵉ argument d'un extracteur est l'état de VUE
    // (`EtatVue`) ; celui d'`extractListePatrimoniale` est `colonnesLr`, que seul
    // `TerritoirePageClient` lui passe. L'enveloppe empêche l'un d'arriver à la place de l'autre.
    dataExtractor: (commune, speciesData, filters) => extractListePatrimoniale(commune, speciesData, filters),
    exportProfile: {
      pdfEnabled: false,
      pdfLayout: 'viz-only',
      pdfSize: 'half',
      pngLayout: 'viz-only',
    },
    tableOrder: 2,
    info: {
      // ⛔ Aucune catégorie citée (AC7) : la phrase qui énonce la définition est générée et
      // affichée AVANT ce texte (`phraseMethodePatrimoniale`), depuis le réglage de l'instance.
      method: "Liste des espèces observées sur le territoire présentant un enjeu de conservation. Triable par statut Liste rouge, groupe, nombre d'observations ou dernière année.",
      insight: "Cette liste est un outil de gestion : elle identifie les espèces qui justifient une attention particulière. Les espèces CR et EN sont prioritaires pour les actions de conservation. Les espèces protégées réglementairement imposent des obligations légales en cas d'aménagement.",
    },
  },
  {
    key: 'chordStatuts',
    // story 18-52 — porté en fiche TAXON-only (espèce dégénérée : 1 group2 × 1 statut). minRang:'phylum'
    // + gate cardinalité group2 + hasStatuts via FICHE_PLACEMENT/ficheComposeStatsOrder (Décision A/C/D).
    availableContexts: ['taxon'],
    title: 'Groupes × Statuts LR',
    icon: 'GitBranch',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: false,
    mobileMinWidth: 550,
    component: 'ChordGroupesStatuts',
    dataRequirements: ['synthese', 'statuts'],
    category: 'conservation',
    kind: 'chart',
    table: TABLE_CHORD_STATUTS,
    description: 'Distribution des statuts de conservation (LR) par groupe taxonomique',
    affectedByFilters: BASE_FILTERS,
    dataExtractor: extracteurProjeteContextuel('chord', proprietesTableChordStatuts, TABLE_CHORD_STATUTS),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz+table',
      pdfSize: 'half',
      pngLayout: 'viz+table',
      tableColumns: ['label', 'nb_sp', 'nb_obs'],
      exportWidth: 800,
    },
    info: {
      method: "Diagramme de cordes reliant chaque groupe taxonomique à ses catégories de menace UICN. L'épaisseur de chaque lien est proportionnelle au nombre d'espèces concernées. Permet de croiser taxonomie et conservation en un seul graphique.",
      insight: "Identifie quels groupes concentrent les espèces les plus menacées. Un groupe avec des liens épais vers CR/EN signale un enjeu de conservation prioritaire pour ce taxon sur le territoire.",
    },
  },
  {
    key: 'waffleStatuts',
    availableContexts: ['taxon'],
    title: 'Statuts de conservation',
    icon: 'Grid2X2',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'half',
    defaultVisible: true,
    component: 'WaffleStatutsConservation',
    dataRequirements: ['statuts'],
    category: 'conservation',
    kind: 'chart',
    table: TABLE_WAFFLE_STATUTS,
    description: 'Proportion d\'espèces par catégorie UICN sous forme de grille (100 cellules)',
    affectedByFilters: BASE_FILTERS,
    dataExtractor: extracteurProjete('waffle', proprietesTableWaffleStatuts, TABLE_WAFFLE_STATUTS),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz-only',
      pdfSize: 'half',
      pngLayout: 'viz-only',
    },
    info: {
      method: "Grille de 100 cellules où chaque cellule représente 1% des espèces évaluées. Les couleurs correspondent aux catégories UICN (CR, EN, VU, NT, LC). La proportion visuelle correspond exactement à la proportion réelle.",
      insight: "Représentation intuitive de la proportion d'espèces menacées vs non menacées. Plus les couleurs chaudes (rouge/orange) occupent de surface, plus le territoire concentre d'espèces à enjeu de conservation.",
    },
  },
  {
    key: 'bumpStatutsLR',
    availableContexts: ['taxon'],
    title: 'Évolution espèces menacées',
    icon: 'TrendingDown',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: false,
    component: 'BumpStatutsLR',
    mobileMinWidth: 600,
    dataRequirements: ['synthese', 'statuts'],
    category: 'conservation',
    kind: 'chart',
    table: TABLE_BUMP_STATUTS_LR,
    description: 'Évolution du nombre d\'espèces par catégorie UICN (CR/EN/VU/NT/LC) au fil des années',
    affectedByFilters: TEMPORAL_FILTERS,
    dataExtractor: extracteurProjete('bump', proprietesTableBumpStatutsLR, TABLE_BUMP_STATUTS_LR),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz-only',
      pdfSize: 'half',
      pngLayout: 'viz-only',
    },
    info: {
      axes: { x: 'Année', y: 'Rang de la catégorie UICN' },
      method: "Classement annuel des catégories de menace UICN par nombre d'espèces observées. Chaque ligne suit l'évolution du rang d'une catégorie au fil du temps. Montre si les espèces menacées gagnent ou perdent en représentation relative.",
      insight: "Permet de suivre l'évolution temporelle de la proportion d'espèces menacées dans les observations. Une catégorie CR/EN qui monte dans le classement peut signaler une amélioration de la détection ou une dégradation réelle des milieux.",
    },
  },
  {
    key: 'radarComparaison',
    availableContexts: ['taxon'],
    title: 'Profil biodiversité',
    icon: 'Radar',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'half',
    defaultVisible: false,
    component: 'RadarComparaison',
    // Story 28-2.5 — second CONTRE-EXEMPLE MESURÉ de la règle 1 de D6, et le seul des
    // 21 graphiques MESURÉS par la story dont le relevé ait trouvé du texte RÉELLEMENT COUPÉ
    // (⛔ « le seul du dépôt » serait un superlatif non prouvé : 10 des 31 charts n'ont pas été
    // mesurés, leur cas étant tranché par F2 — ils défilent déjà à leur palier). Un radar n'a pas d'axe
    // catégoriel horizontal, la règle 1 le classait donc `'fluide'` ; mais ses libellés d'axes
    // vivent HORS de la figure, dans les 160 px de marge horizontale (`RADAR_MARGINS.dashboard`
    // 80 + 80). Mesuré en navigateur contre la base réelle le 2026-09-07 : 3 libellés amputés à
    // 360, 390 ET 412 px de viewport (« Ancienneté (nb années) » et « Abondance (nb obs) » sont
    // tranchés par le bord du SVG), 0 à 768.
    // ⚠️ 450 — le plus PETIT palier de l'union — suffit : à 450 les 5 libellés sont entiers
    // (vérifié à l'écran, `docs/captures/28-2.5/`). Ne pas monter plus haut « pour être sûr » :
    // au-delà, c'est la hauteur qui bride le rayon (83 px de 450 à 550, identique), donc le
    // défilement supplémentaire n'achèterait rien.
    // ⚠️ Critère d'arrêt DIFFÉRENT de celui de `pieGroupes` (500), et c'est délibéré : ici le
    // défaut est du TEXTE COUPÉ, donc le seuil est le plus petit palier qui le rétablit ; là-bas
    // c'est un RAYON écrasé, donc le seuil est le plus petit palier qui le sature. Deux défauts,
    // deux critères — ne pas transposer l'un à l'autre.
    // ⚠️ Troisième surface héritée et non mesurée : `ComparisonStatsGrid` (item `28-2.5-D`).
    mobileMinWidth: 450,
    dataRequirements: ['synthese', 'statuts'],
    category: 'conservation',
    kind: 'chart',
    table: TABLE_RADAR,
    description: 'Profil 5 axes du territoire : richesse, abondance, espèces menacées, diversité taxonomique, ancienneté',
    affectedByFilters: BASE_FILTERS,
    dataExtractor: extracteurProjete('radar', proprietesTableRadar, TABLE_RADAR),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz+table',
      pdfSize: 'half',
      pngLayout: 'viz+table',
      tableColumns: ['label', 'valeur'],
    },
    info: {
      method: "Diagramme radar à 5 axes normalisés : richesse spécifique, abondance totale, proportion d'espèces menacées, diversité taxonomique (nombre de familles) et ancienneté des données (première année d'observation). Chaque axe est normalisé entre 0 et 1.",
      insight: "Synthétise le « profil biodiversité » du territoire en une forme géométrique. Un pentagone équilibré indique un territoire bien documenté et diversifié. Une forme asymétrique révèle des points forts et des lacunes à investiguer.",
    },
  },
]
