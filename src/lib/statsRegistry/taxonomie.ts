// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { StatDefinition } from './types'
import { BASE_FILTERS } from './baseFilters'
import { extracteurProjete, extracteurProjeteContextuel, type DescripteurProjete } from './extracteurProjete'
import { proprietesTableGroupes } from '../charts/construire/groupes'
import { proprietesTableGalaxie } from '../charts/construire/galaxie'
import { proprietesTablePieGroupes } from '../charts/construire/pieGroupes'
import { SEUIL_AUTRES } from '../charts/regroupementAutres'
import { proprietesTableSwarm } from '../charts/construire/swarm'
import { proprietesTableTopEspeces } from '../charts/construire/topEspeces'
import { proprietesTableProfilFamilles } from '../charts/construire/profilFamilles'
import { proprietesTableScatterFamilles } from '../charts/construire/scatterFamilles'
import { proprietesTableTreemapTaxo } from '../charts/construire/treemapTaxo'
import { proprietesTableSunburstTaxo } from '../charts/construire/sunburstTaxo'
import { proprietesTableTreeTaxo } from '../charts/construire/treeTaxo'

/** Treemap et Sunburst : surfaces en observations (la mesure dessinée), espèces en annexe (D6-1). */
const TABLE_TREEMAP_TAXO: DescripteurProjete = { mode: 'projetee', mesure: 'nb_obs', mesuresAnnexes: ['nb_especes'] }
const TABLE_SUNBURST_TAXO: DescripteurProjete = { mode: 'projetee', mesure: 'nb_obs', mesuresAnnexes: ['nb_especes'] }
/** Arbre du vivant : nœuds en nombre d'espèces (D6-5), au drill local publié par le graphique. */
const TABLE_TREE_TAXO: DescripteurProjete = { mode: 'projetee', mesure: 'nb_especes' }
/**
 * Groupes taxonomiques : bulles en observations, espèces en annexe (D4-2). La colonne est nommée
 * par le niveau affiché (le constructeur la renomme : « Sous-groupe », « Ordre »…).
 */
const TABLE_GROUPES: DescripteurProjete = { mode: 'projetee', mesure: 'nb_obs', mesuresAnnexes: ['nb_especes'], dimension: 'Groupe' }
/** Répartition groupes (Pie) : secteurs en observations, part en annexe, « Autres » plié comme le graphique (D4-2, D4-3). */
const TABLE_PIE_GROUPES: DescripteurProjete = {
  mode: 'projetee', mesure: 'nb_obs', mesuresAnnexes: ['part_pct'], dimension: 'Groupe', regroupementAutres: SEUIL_AUTRES,
}
/** Galaxie taxonomique : un lien par famille dessinée, groupe puis famille (D4-2, D4-4). */
const TABLE_GALAXIE: DescripteurProjete = { mode: 'projetee', mesure: 'nb_obs', dimension: 'Groupe', dimensionCible: 'Famille' }
/** Distribution individuelle : un point par espèce, rangé par le niveau affiché (D4-2). */
const TABLE_SWARM: DescripteurProjete = { mode: 'projetee', mesure: 'nb_obs', dimension: 'Groupe' }
/** Top espèces : barres en observations ; la couleur dit le sous-groupe (`group2`, D4-2). */
const TABLE_TOP_ESPECES: DescripteurProjete = { mode: 'projetee', mesure: 'nb_obs', dimension: 'Sous-groupe' }
/** Richesse vs Abondance : les deux axes, espèces en x puis observations en y (D4-2). */
const TABLE_SCATTER_FAMILLES: DescripteurProjete = { mode: 'projetee', mesure: 'nb_especes', mesuresAnnexes: ['nb_obs'], dimension: 'Famille' }

/**
 * Profil multi-axes (story `backlog-vue-tableau-7`, D7-2) : une colonne par axe, en valeurs brutes ;
 * les mesures sont portées par les axes des props, la mesure du descripteur est le premier axe.
 */
const TABLE_PROFIL_FAMILLES: DescripteurProjete = { mode: 'projetee', mesure: 'nb_especes', mesuresAnnexes: ['nb_obs', 'nb_statuts', 'nb_mois', 'nb_annees'], dimension: 'Famille' }

export const TAXONOMIE_STATS: StatDefinition[] = [
  {
    key: 'groupes',
    // story 18-47 — porté en fiche TAXON-ONLY (Décision A : espèce dégénérée à 1 group2_inpn).
    availableContexts: ['taxon'],
    title: 'Groupes taxonomiques',
    icon: 'Leaf',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'half',
    defaultVisible: true,
    component: 'GroupBubble',
    dataRequirements: ['synthese'],
    category: 'taxonomie',
    kind: 'chart',
    table: TABLE_GROUPES,
    description: 'Répartition des observations par groupe taxonomique INPN',
    affectedByFilters: BASE_FILTERS,
    dataExtractor: extracteurProjeteContextuel('pie', proprietesTableGroupes, TABLE_GROUPES),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz+table',
      pdfSize: 'half',
      pngLayout: 'viz+table',
      tableColumns: ['label', 'nb_sp', 'nb_obs'],
    },
    info: {
      axes: { x: 'Groupe taxonomique INPN', y: "Nombre d'observations" },
      method: "Somme des observations regroupées par group2_inpn (classification INPN niveau 2). La taille de chaque bulle est proportionnelle au nombre total d'observations du groupe.",
      insight: "Permet d'identifier rapidement quels groupes taxonomiques sont les plus documentés sur le territoire. Un déséquilibre fort peut refléter un biais d'observation (ex. forte pression ornithologique) plutôt qu'une réalité écologique.",
    },
  },
  {
    key: 'pieGroupes',
    // story 18-55 — porté en fiche TAXON-only (camembert group2_inpn). Espèce exclue (1 espèce ⇒
    // 1 seul group2, secteur unique à 100 % = dégénéré, Décision A). Jumeau quasi-clone de `groupes`
    // (18-47) : même agrégat, forme camembert vs bulles. defaultVisible:false IMPÉRATIF (anti-doublon).
    availableContexts: ['taxon'],
    title: 'Répartition groupes (Pie)',
    icon: 'PieChart',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'half',
    defaultVisible: false,
    component: 'PieGroupes',
    // Story 28-2.5 — CONTRE-EXEMPLE MESURÉ de la règle 1 de D6 (`FICHE_MOBILE_MIN_WIDTH`), qui
    // classait tout camembert `'fluide'` au motif qu'une figure radiale « rétrécit sans que rien
    // ne se chevauche ». Rien ne se chevauche en effet, et la figure disparaît quand même : les
    // 220 px de marge horizontale (`PIE_MARGINS.dashboard` 110 + 110) ne sont pas du chrome, ils
    // PORTENT LES ÉTIQUETTES. Mesuré en navigateur contre la base réelle le 2026-09-07, à 390 px
    // de viewport : boîte 310 px ⇒ largeur intérieure 90 px ⇒ RAYON 45 px, quand les radiales
    // saines de la MÊME page en rendent 118 à 123 (`groupes` 123, `networkGalaxie` et
    // `sunburstTaxo` 118) ; à 360 px, rayon 30. Le tout dans une carte de
    // 400 px de haut, dont la moitié basse reste vide — la hauteur ne bride rien, la LARGEUR
    // bride tout.
    // ⛔ Le remède n'est PAS de compacter la marge (elle porte les étiquettes : on obtiendrait
    // une figure plus grande et sans clé de lecture), c'est le plancher que portent déjà les
    // 20 autres stats valuées.
    // ⚠️ 500 et pas 550 : à 500 le rayon atteint 130 px et la bride BASCULE sur la hauteur —
    // 550 rend exactement le même rayon (mesuré) et coûterait du défilement pour rien.
    // ⚠️ TROISIÈME SURFACE, héritée et NON MESURÉE : `stat.mobileMinWidth` est aussi lu par
    // `ComparisonStatsGrid` (grille de comparaison, 2 colonnes) avec un `syncGroup`. Le plancher
    // y arme donc un défilement dont aucune cellule n'a été mesurée par 28-2.5 — effet attendu
    // (les boîtes y sont plus étroites qu'au territoire, R4 s'applique a fortiori), mais non
    // constaté. Item `28-2.5-D`.
    mobileMinWidth: 500,
    dataRequirements: ['synthese'],
    category: 'taxonomie',
    kind: 'chart',
    table: TABLE_PIE_GROUPES,
    description: 'Répartition proportionnelle des observations par groupe taxonomique (camembert)',
    affectedByFilters: BASE_FILTERS,
    dataExtractor: extracteurProjeteContextuel('pie', proprietesTablePieGroupes, TABLE_PIE_GROUPES),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz+table',
      pdfSize: 'half',
      pngLayout: 'viz+table',
      tableColumns: ['label', 'percent', 'nb_obs'],
    },
    info: {
      method: "Répartition proportionnelle du nombre d'observations par groupe taxonomique. Les groupes représentant moins de 2% sont regroupés dans \"Autres\".",
      insight: "Visualisez en un coup d'œil quel groupe domine les observations du territoire. Un secteur très dominant peut indiquer un effort d'observation concentré sur ce groupe plutôt qu'une réelle prépondérance écologique.",
    },
  },
  {
    key: 'treeTaxo',
    availableContexts: [],
    title: 'Arbre du vivant',
    icon: 'GitBranch',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: false,
    component: 'TreeTaxonomique',
    mobileMinWidth: 550,
    dataRequirements: ['synthese'],
    category: 'taxonomie',
    kind: 'chart',
    table: TABLE_TREE_TAXO,
    description: 'Structure hiérarchique du vivant de ce territoire (Règne → Ordre)',
    affectedByFilters: BASE_FILTERS,
    dataExtractor: extracteurProjete('tree', proprietesTableTreeTaxo, TABLE_TREE_TAXO),
    exportProfile: {
      pdfEnabled: false,
      pdfLayout: 'poster',
      pdfSize: 'full',
      pngLayout: 'poster',
      exportWidth: 1200,
    },
    info: {
      method: "Arbre taxonomique des espèces observées sur le territoire, de la racine (Règne) jusqu'à l'Ordre (vue par défaut). Chaque nœud représente un taxon, sa taille est proportionnelle au nombre d'espèces qu'il contient. Cliquez sur un nœud interne pour zoomer vers ses descendants. Cliquez sur un nœud feuille pour filtrer.",
      insight: "Explorez la diversité structurelle de votre territoire. Un ordre avec beaucoup de branches (familles) est taxonomiquement diversifié. Comparez les branches : une branche large et profonde indique un groupe bien représenté. Une branche courte et étroite signale un groupe marginal — ou une piste de prospection.",
    },
  },
  {
    key: 'topEspeces',
    availableContexts: ['taxon'],
    title: 'Top espèces',
    icon: 'Star',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'half',
    defaultVisible: true,
    component: 'TopEspecesBar',
    dataRequirements: ['synthese'],
    category: 'taxonomie',
    kind: 'chart',
    table: TABLE_TOP_ESPECES,
    description: 'Classement des 15 espèces les plus observées sur le territoire',
    affectedByFilters: BASE_FILTERS,
    dataExtractor: extracteurProjete('topEspeces', proprietesTableTopEspeces, TABLE_TOP_ESPECES),
    mobileMinWidth: 600,
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz-only',
      pdfSize: 'half',
      pngLayout: 'viz-only',
    },
    info: {
      axes: { x: 'Nombre d\'observations', y: 'Espèce (nom vernaculaire)' },
      method: "Classement des 15 espèces les plus observées sur le territoire, tous groupes confondus. Le nombre d'observations est la somme de toutes les données disponibles, toutes années confondues. La couleur indique le groupe taxonomique.",
      insight: "Les espèces les plus observées sont souvent les plus communes (Moineau domestique, Merle noir…). Un classement dominé par un seul groupe (ex: que des oiseaux) peut indiquer un biais de prospection vers ce groupe. Cliquez sur une espèce pour filtrer l'ensemble du dashboard et explorer son profil détaillé.",
    },
  },
  {
    key: 'kpiCards',
    availableContexts: ['espece', 'taxon'],
    title: 'Indicateurs clés',
    icon: 'Gauge',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: true,
    component: null,  // rendu externalisé — HORS componentMap, HORS dashboardStats
    dataRequirements: ['synthese'],
    category: 'taxonomie',
    kind: 'kpi',
    table: { mode: 'exemptee', raison: "la carte de chiffres clés est déjà une table de chiffres" },
    description: 'Bandeau de 5 indicateurs clés : total espèces, espèces menacées (CR/EN/VU), observations, espèces protégées, dernière année d\'observation',
    affectedByFilters: BASE_FILTERS,
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz-only',
      pdfSize: 'third',
      pngLayout: 'viz-only',
    },
    // story 19-15 — seed du défaut info (la seule stat territoire qui en était dépourvue).
    info: {
      method: "Synthèse chiffrée du territoire calculée sur l'ensemble des données disponibles (toutes années confondues) : nombre d'espèces distinctes (cd_ref), espèces menacées au sens des Listes rouges (catégories CR, EN, VU), volume total d'observations, espèces bénéficiant d'une protection réglementaire, et année de la dernière observation enregistrée.",
      insight: "Donne en un coup d'œil l'ampleur et l'enjeu de conservation du territoire. Un fort taux d'espèces menacées ou protégées signale une responsabilité patrimoniale ; une dernière année d'observation ancienne peut révéler un défaut de prospection récente.",
    },
  },
  {
    key: 'scatterRichesse',
    availableContexts: ['taxon'],
    title: 'Richesse vs Abondance',
    icon: 'Crosshair',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: false,
    component: 'ScatterRichesseAbondance',
    mobileMinWidth: 550,
    dataRequirements: ['synthese'],
    category: 'taxonomie',
    kind: 'chart',
    table: TABLE_SCATTER_FAMILLES,
    description: 'Corrélation richesse spécifique (nb espèces) vs abondance (nb obs) par famille',
    affectedByFilters: BASE_FILTERS,
    dataExtractor: extracteurProjete('scatter', proprietesTableScatterFamilles, TABLE_SCATTER_FAMILLES),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz+table',
      pdfSize: 'half',
      pngLayout: 'viz+table',
      tableColumns: ['label', 'nb_sp', 'nb_obs'],
      tableTop: 20,
    },
    info: {
      axes: { x: "Nombre d'espèces (richesse)", y: "Nombre d'observations (abondance)" },
      method: "Chaque point représente une famille taxonomique, positionnée selon son nombre d'espèces distinctes (axe X) et son volume total d'observations (axe Y). La taille du point est proportionnelle au nombre d'observations.",
      insight: "Identifie les familles « sur-observées » (beaucoup d'obs pour peu d'espèces, ex. Anatidae) et les familles « sous-prospectées » (beaucoup d'espèces mais peu d'observations). Aide à cibler les efforts de prospection futurs.",
    },
  },
  {
    key: 'networkGalaxie',
    availableContexts: [],
    title: 'Galaxie taxonomique',
    icon: 'Network',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'half',
    defaultVisible: false,
    component: 'NetworkGalaxie',
    dataRequirements: ['synthese'],
    category: 'taxonomie',
    kind: 'chart',
    table: TABLE_GALAXIE,
    description: 'Réseau des relations groupe → famille pour les top 40 familles',
    affectedByFilters: BASE_FILTERS,
    dataExtractor: extracteurProjete('network', proprietesTableGalaxie, TABLE_GALAXIE),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz+table',
      pdfSize: 'half',
      pngLayout: 'viz+table',
      tableColumns: ['label', 'nb_sp', 'nb_obs'],
      legendBehavior: 'numbered-below',
      tableTop: 20,
    },
    info: {
      method: "Graphe en réseau reliant chaque groupe taxonomique INPN à ses familles les plus observées (top 40). La taille de chaque noeud est proportionnelle au nombre d'observations. Les liens montrent l'appartenance hiérarchique.",
      insight: "Offre une vue d'ensemble de la structure taxonomique du territoire. Les groupes très ramifiés (beaucoup de familles) signalent une grande diversité. Les familles isolées ou dominantes ressortent visuellement.",
    },
  },
  {
    key: 'sunburstTaxo',
    availableContexts: ['taxon'],
    title: 'Hiérarchie taxonomique',
    icon: 'Target',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'half',
    defaultVisible: true,
    component: 'SunburstTaxonomique',
    dataRequirements: ['synthese'],
    category: 'taxonomie',
    kind: 'chart',
    table: TABLE_SUNBURST_TAXO,
    description: 'Composition taxonomique en anneaux radiaux (règne → classe → ordre → famille)',
    affectedByFilters: BASE_FILTERS,
    dataExtractor: extracteurProjete('sunburst', proprietesTableSunburstTaxo, TABLE_SUNBURST_TAXO),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'poster',
      pdfSize: 'full',
      pngLayout: 'poster',
      pdfNote: 'Graphique interactif — naviguez dans le dashboard pour explorer les niveaux taxonomiques.',
    },
    info: {
      method: "Diagramme en anneaux concentriques représentant la hiérarchie taxonomique : règne (centre), puis classe, ordre et famille (extérieur). La taille de chaque arc est proportionnelle au nombre d'observations. Navigation par clic pour zoomer dans un sous-arbre.",
      insight: "Donne une vision synthétique de la composition taxonomique complète du territoire. Permet de repérer en un coup d'oeil les groupes dominants et les branches peu représentées de l'arbre du vivant.",
    },
  },
  {
    key: 'parallelCoordFamilles',
    availableContexts: [],
    title: 'Profil multi-axes familles',
    icon: 'SlidersHorizontal',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: false,
    component: 'ParallelCoordinatesFamilles',
    mobileMinWidth: 600,
    dataRequirements: ['synthese', 'statuts'],
    category: 'taxonomie',
    kind: 'chart',
    table: TABLE_PROFIL_FAMILLES,
    description: 'Comparaison des familles sur 5 axes normalisés (richesse, abondance, statuts, saisonnalité, durée)',
    affectedByFilters: BASE_FILTERS,
    dataExtractor: extracteurProjete('parallel', proprietesTableProfilFamilles, TABLE_PROFIL_FAMILLES),
    exportProfile: {
      pdfEnabled: false,
      pdfLayout: 'poster',
      pdfSize: 'full',
      pngLayout: 'poster',
      pdfNote: 'Graphique interactif — naviguez dans le dashboard pour explorer les axes.',
    },
    info: {
      axes: { x: '5 axes normalisés (0–1)', y: 'Familles taxonomiques' },
      method: "Chaque famille est représentée par une ligne traversant 5 axes parallèles normalisés entre 0 et 1 : richesse spécifique, abondance, proportion d'espèces menacées, étalement saisonnier et ancienneté des données. La normalisation permet la comparaison inter-axes.",
      insight: "Permet de comparer le « profil » de différentes familles sur plusieurs dimensions simultanément. Les familles dont les lignes se croisent ont des profils contrastés. Utile pour identifier les familles atypiques du territoire.",
    },
  },
  {
    key: 'treemapTaxo',
    availableContexts: ['taxon'],
    title: 'Treemap taxonomique',
    icon: 'Layers',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: false,
    component: 'TreemapTaxonomique',
    mobileMinWidth: 500,
    dataRequirements: ['synthese'],
    category: 'taxonomie',
    kind: 'chart',
    table: TABLE_TREEMAP_TAXO,
    description: 'Hiérarchie taxonomique en rectangles imbriqués (règne→classe→ordre→famille) avec drill-down',
    affectedByFilters: BASE_FILTERS,
    dataExtractor: extracteurProjete('treemap', proprietesTableTreemapTaxo, TABLE_TREEMAP_TAXO),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz-only',
      pdfSize: 'full',
      pngLayout: 'viz-only',
    },
    info: {
      method: "Rectangles imbriqués (treemap) représentant la hiérarchie taxonomique. La surface de chaque rectangle est proportionnelle au nombre d'observations. Navigation par clic pour zoomer dans un niveau taxonomique (drill-down).",
      insight: "Complète le sunburst en offrant une lecture plus analytique de la composition taxonomique. Les rectangles les plus grands signalent les groupes dominants. Le drill-down permet d'explorer finement chaque branche.",
    },
  },
  {
    key: 'swarmplotEspeces',
    availableContexts: ['taxon'],
    title: 'Distribution individuelle espèces',
    icon: 'ScatterChart',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: false,
    component: 'SwarmplotEspeces',
    mobileMinWidth: 600,
    dataRequirements: ['synthese'],
    category: 'taxonomie',
    kind: 'chart',
    table: TABLE_SWARM,
    description: 'Top 300 espèces représentées individuellement par groupe taxonomique (nb observations)',
    affectedByFilters: BASE_FILTERS,
    dataExtractor: extracteurProjeteContextuel('swarm', proprietesTableSwarm, TABLE_SWARM),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz+table',
      pdfSize: 'half',
      pngLayout: 'viz+table',
      tableColumns: ['label', 'nb_obs'],
      tableTop: 20,
    },
    info: {
      axes: { x: 'Groupe taxonomique INPN', y: "Nombre d'observations par espèce" },
      method: "Chaque point représente une espèce individuelle, positionnée verticalement selon son nombre d'observations et regroupée horizontalement par groupe taxonomique. Limité aux 300 espèces les plus observées pour la lisibilité.",
      insight: "Permet de visualiser la distribution des observations au niveau de l'espèce, pas du groupe. Révèle les espèces « vedettes » (points hauts isolés) et la densité d'espèces peu observées (nuage de points bas).",
    },
  },
]
