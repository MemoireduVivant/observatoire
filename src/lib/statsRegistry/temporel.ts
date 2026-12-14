// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { StatDefinition } from './types'
import { TEMPORAL_FILTERS } from './baseFilters'
import { extracteurProjete, extracteurProjeteContextuel, type DescripteurProjete } from './extracteurProjete'
import { proprietesTableDecouvertes } from '../charts/construire/decouvertes'
import { proprietesTableAreaBumpFamilles, proprietesTableBumpFamilles } from '../charts/construire/famillesParAnnee'
import { proprietesTableFraicheur } from '../charts/construire/fraicheur'
import { proprietesTableAccumulation } from '../charts/construire/accumulation'
import { proprietesTableEffortRichesse } from '../charts/construire/effortRichesse'
import {
  proprietesTableEvolutionGroupes, proprietesTableObsAnnuelles, proprietesTableRichesseAnnuelle,
} from '../charts/construire/anneesParNiveau'

/**
 * Descripteurs de la Vue tableau des stats portées (story `backlog-vue-tableau-5`, D5-2). Le niveau
 * affiché nomme la colonne des graphiques par niveau : `dimension` n'est qu'un repli.
 */
const TABLE_OBS_ANNUELLES: DescripteurProjete = { mode: 'projetee', mesure: 'nb_obs', dimension: 'Groupe' }
const TABLE_EVOLUTION_GROUPES: DescripteurProjete = { mode: 'projetee', mesure: 'nb_obs', dimension: 'Groupe' }
const TABLE_RICHESSE_ANNUELLE: DescripteurProjete = { mode: 'projetee', mesure: 'nb_especes', dimension: 'Groupe' }
const TABLE_DECOUVERTES: DescripteurProjete = { mode: 'projetee', mesure: 'nb_nouvelles_especes' }
const TABLE_BUMP_FAMILLES: DescripteurProjete = { mode: 'projetee', mesure: 'rang', mesuresAnnexes: ['nb_obs'], dimension: 'Famille' }
const TABLE_AREA_BUMP_FAMILLES: DescripteurProjete = { mode: 'projetee', mesure: 'nb_obs', dimension: 'Famille' }
const TABLE_FRAICHEUR: DescripteurProjete = { mode: 'projetee', mesure: 'nb_especes' }
const TABLE_ACCUMULATION: DescripteurProjete = { mode: 'projetee', mesure: 'nb_especes_cumule' }
/** Une colonne par série dessinée, dans l'ordre des séries : espèces, puis observations. */
const TABLE_EFFORT_RICHESSE: DescripteurProjete = { mode: 'projetee', mesure: 'nb_especes', mesuresAnnexes: ['nb_obs'] }

export const TEMPOREL_STATS: StatDefinition[] = [
  {
    key: 'evolutionGroupes',
    availableContexts: ['taxon'],
    title: 'Évolution des groupes',
    icon: 'Waves',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: false,
    component: 'GroupsEvolutionStream',
    mobileMinWidth: 600,
    dataRequirements: ['synthese'],
    category: 'temporel',
    kind: 'chart',
    table: TABLE_EVOLUTION_GROUPES,
    description: 'Évolution de la composition par groupe taxonomique au fil des années',
    affectedByFilters: TEMPORAL_FILTERS,
    dataExtractor: extracteurProjeteContextuel('bar', proprietesTableEvolutionGroupes, TABLE_EVOLUTION_GROUPES),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz-only',
      pdfSize: 'half',
      pngLayout: 'viz-only',

    },
    info: {
      axes: { x: 'Année', y: "Nombre d'observations (empilé)" },
      method: "Graphique en aires empilées (stream) montrant l'évolution annuelle du nombre d'observations par groupe taxonomique. Les couches sont empilées autour d'un axe central pour mieux visualiser les tendances relatives.",
      insight: "Permet de détecter l'émergence ou le déclin de certains groupes au fil du temps. Un groupe qui s'épaissit peut refléter un effort de prospection ciblé ou une dynamique de population réelle.",
    },
  },
  {
    key: 'observationsAnnuelles',
    availableContexts: ['espece', 'taxon'],
    title: 'Observations par année',
    icon: 'BarChart2',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: false,
    component: 'ObservationsAnnuellesBar',
    mobileMinWidth: 550,
    dataRequirements: ['synthese'],
    category: 'temporel',
    kind: 'chart',
    table: TABLE_OBS_ANNUELLES,
    description: "Volume total d'observations par année",
    affectedByFilters: TEMPORAL_FILTERS,
    dataExtractor: extracteurProjeteContextuel('bar', proprietesTableObsAnnuelles, TABLE_OBS_ANNUELLES),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz-only',
      pdfSize: 'half',
      pngLayout: 'viz-only',

    },
    info: {
      axes: { x: 'Année', y: "Nombre total d'observations" },
      method: "Somme de toutes les observations (nb_obs) par année. Chaque barre représente le volume global d'observations enregistrées sur le territoire pour une année donnée.",
      insight: "Révèle la dynamique de l'effort d'observation sur le territoire. Une croissance régulière indique une montée en puissance de la collecte de données. Les chutes brutales peuvent signaler des interruptions de programme ou des changements méthodologiques.",
    },
  },
  {
    key: 'bumpFamilles',
    availableContexts: ['taxon'],
    title: 'Classement des 10 familles les plus observées',
    icon: 'TrendingUp',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: false,
    component: 'BumpFamilles',
    mobileMinWidth: 700,
    dataRequirements: ['synthese'],
    category: 'temporel',
    kind: 'chart',
    table: TABLE_BUMP_FAMILLES,
    description: "Évolution du classement des familles par nombre d'observations année par année",
    affectedByFilters: TEMPORAL_FILTERS,
    dataExtractor: extracteurProjete('bump', proprietesTableBumpFamilles, TABLE_BUMP_FAMILLES),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz-only',
      pdfSize: 'full',
      pngLayout: 'viz-only',
      legendBehavior: 'numbered-below',
    },
    info: {
      axes: { x: 'Année', y: 'Rang (1 = famille la plus observée)' },
      method: "Classement annuel des familles taxonomiques par nombre d'observations : la POSITION RELATIVE des familles année par année (qui domine). Chaque ligne suit l'évolution du rang d'une famille au fil des années. Seules les familles les plus représentées sont affichées pour la lisibilité.",
      insight: "Répond à « qui est devant ? » — met en évidence les familles qui gagnent ou perdent en visibilité au fil du temps. Un changement de rang peut refléter une évolution écologique réelle (colonisation, déclin) ou un changement dans les protocoles d'observation. Lecture COMPLÉMENTAIRE de « Évolution des 10 familles » (streamgraph), qui montre le volume — l'épaisseur du ruban : le 1ᵉʳ d'un classement peut être au coude-à-coude en rang mais écraser tout le monde en volume.",
    },
  },
  {
    key: 'areaBumpFamilles',
    availableContexts: ['taxon'],
    title: 'Évolution des 10 familles les plus observées',
    icon: 'TrendingUp',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: false,
    component: 'AreaBumpFamilles',
    mobileMinWidth: 700,
    dataRequirements: ['synthese'],
    category: 'temporel',
    kind: 'chart',
    table: TABLE_AREA_BUMP_FAMILLES,
    description: "Évolution du rang et du volume d'observations des familles au fil des années",
    affectedByFilters: TEMPORAL_FILTERS,
    dataExtractor: extracteurProjete('bump', proprietesTableAreaBumpFamilles, TABLE_AREA_BUMP_FAMILLES),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz-only',
      pdfSize: 'half',
      pngLayout: 'viz-only',
    },
    info: {
      axes: { x: 'Année', y: "Nombre d'observations (l'épaisseur du ruban = le volume ; rang calculé automatiquement)" },
      method: "Agrégation du VOLUME d'observations de chaque famille année par année. Les 10 familles avec le plus d'observations cumulées sont affichées. La position verticale représente le classement, et surtout l'ÉPAISSEUR du ruban représente le nombre d'observations — combien chaque famille pèse.",
      insight: "Répond à « qui pèse, et combien ? » — l'épaisseur du ruban montre le volume d'observations de chaque famille. Les croisements de bandes signalent un changement de dominance ; l'épaisseur montre si un dépassement est serré ou net. Lecture COMPLÉMENTAIRE de « Classement des 10 familles » (rang) : une famille au coude-à-coude en rang peut écraser les autres en volume.",
    },
  },
  {
    key: 'funnelFraicheur',
    availableContexts: ['taxon'],
    title: 'Fraîcheur des connaissances',
    icon: 'Filter',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'half',
    defaultVisible: true,
    component: 'FunnelFraicheur',
    dataRequirements: [],
    category: 'temporel',
    kind: 'chart',
    table: TABLE_FRAICHEUR,
    description: "Entonnoir des espèces observées selon la fraîcheur des données (historique → 10 ans → 5 ans → cette année)",
    affectedByFilters: TEMPORAL_FILTERS,
    dataExtractor: extracteurProjete('funnel', proprietesTableFraicheur, TABLE_FRAICHEUR),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz-only',
      pdfSize: 'half',
      pngLayout: 'viz-only',
    },
    info: {
      method: "Comptage des espèces distinctes (cd_ref) observées sur le territoire, filtrées par période : toutes années confondues, 10 dernières années, 5 dernières années, année en cours. Chaque étage de l'entonnoir est un sous-ensemble du précédent.",
      insight: "La différence entre deux étages représente les espèces \"perdues de vue\" — non réobservées sur la période. Un rétrécissement brutal entre \"5 ans\" et \"cette année\" peut indiquer un manque de prospection ou un appauvrissement réel du territoire. Ces espèces sont des cibles prioritaires pour les prochaines sorties terrain.",
    },
  },
  {
    key: 'accumulationCurve',
    availableContexts: ['taxon'],
    title: 'Accumulation d\'espèces',
    icon: 'TrendingUp',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: true,
    component: 'AccumulationCurve',
    mobileMinWidth: 550,
    dataRequirements: ['synthese'],
    category: 'temporel',
    kind: 'chart',
    table: TABLE_ACCUMULATION,
    description: 'Courbe cumulative du nombre d\'espèces découvertes sur le territoire au fil des années',
    affectedByFilters: TEMPORAL_FILTERS,
    dataExtractor: extracteurProjete('line', proprietesTableAccumulation, TABLE_ACCUMULATION),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz-only',
      pdfSize: 'half',
      pngLayout: 'viz-only',
    },
    info: {
      axes: { x: 'Année', y: 'Nombre cumulé d\'espèces distinctes' },
      method: "Pour chaque espèce observée sur le territoire, l'année de première observation est identifiée. Le graphique montre le nombre cumulé d'espèces au fil du temps : combien d'espèces différentes avaient été vues au moins une fois à chaque date.",
      insight: "Si la courbe atteint un plateau (elle s'aplatit), l'inventaire du territoire est probablement proche de la complétude. Si elle continue de monter régulièrement, des espèces restent à découvrir — c'est un appel à poursuivre les prospections. Un plateau suivi d'une reprise peut indiquer un nouveau groupe taxo prospecté ou un changement écologique.",
    },
  },
  {
    key: 'effortRichesse',
    availableContexts: ['taxon'],
    title: 'Effort vs Richesse',
    icon: 'Activity',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: true,
    component: 'EffortRichesseLine',
    mobileMinWidth: 550,
    dataRequirements: ['synthese'],
    category: 'temporel',
    kind: 'chart',
    table: TABLE_EFFORT_RICHESSE,
    description: 'Comparaison normalisée de l\'effort d\'observation (nb observations) et de la richesse spécifique (nb espèces) par année',
    affectedByFilters: TEMPORAL_FILTERS,
    dataExtractor: extracteurProjete('line', proprietesTableEffortRichesse, TABLE_EFFORT_RICHESSE),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz-only',
      pdfSize: 'half',
      pngLayout: 'viz-only',
    },
    info: {
      axes: { x: 'Année', y: 'Valeur normalisée (% du maximum)' },
      method: "Deux métriques superposées : le nombre total d'observations (effort de prospection) et le nombre d'espèces distinctes (richesse observée), normalisées en pourcentage de leur maximum respectif pour permettre la comparaison visuelle. Les valeurs absolues sont affichées dans le tooltip au survol.",
      insight: "Si les deux courbes montent en parallèle, l'augmentation de richesse pourrait être un artefact de l'effort d'observation accru — prudence dans l'interprétation. Si la richesse stagne alors que l'effort augmente, l'inventaire approche de la complétude. Si la richesse augmente sans effort supplémentaire, c'est un signal écologique réel (colonisation, changement climatique).",
    },
  },
  {
    key: 'decouvertesAnnuelles',
    availableContexts: ['taxon'],
    title: 'Rythme de découverte',
    icon: 'Sparkles',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'half',
    defaultVisible: false,
    component: 'DecouvertesAnnuellesBar',
    // Story 28-2.5 — ici la règle 1 de D6 ne s'était pas trompée (axe catégoriel horizontal ⇒
    // palier), c'est la DIVERGENCE fiche ↔ territoire de F4 qui est corrigée : la même stat
    // défilait à 550 sur la fiche et se comprimait sur le territoire, à la même largeur d'écran.
    // Mesuré en navigateur contre la base réelle le 2026-09-07, à 390 px : 27 années sur 230 px
    // de largeur intérieure ⇒ les libellés d'années se CHEVAUCHENT et deviennent illisibles,
    // quand la même stat à 550 sur la fiche les sépare proprement et affiche leurs valeurs.
    // ⛔ Le 550 n'est pas un nombre neuf : c'est la valeur que `FICHE_MOBILE_MIN_WIDTH` portait
    // déjà pour cette clé, remontée ici. Sa ligne fiche a été RETIRÉE dans le même diff (G7 :
    // une clé ne porte jamais les deux vérités) et la fiche hérite désormais de cette valeur
    // par la cascade `ficheStatMobileMinWidth` — comportement fiche inchangé, à dessein.
    // ⚠️ Le « 27 années » est le volume du tenant MESURÉ (base réelle, 2026-09-07), pas une constante
    // du produit : un tenant à faible profondeur d'historique héritera d'un défilement pour un
    // chevauchement qu'il n'a pas. Coût assumé (c'est déjà le régime des 20 planchers antérieurs,
    // tous posés sur un seul jeu de données), nommé ici pour n'être pas redécouvert. Item `28-2.5-E`.
    // ⚠️ Troisième surface héritée et non mesurée : `ComparisonStatsGrid` (item `28-2.5-D`).
    mobileMinWidth: 550,
    dataRequirements: ['synthese'],
    category: 'temporel',
    kind: 'chart',
    table: TABLE_DECOUVERTES,
    description: 'Nombre de nouvelles espèces observées pour la première fois chaque année sur le territoire',
    affectedByFilters: TEMPORAL_FILTERS,
    dataExtractor: extracteurProjete('bar', proprietesTableDecouvertes, TABLE_DECOUVERTES),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz-only',
      pdfSize: 'half',
      pngLayout: 'viz-only',
    },
    info: {
      axes: { x: 'Année', y: 'Nombre de nouvelles espèces' },
      method: "Pour chaque année, comptage des espèces observées pour la toute première fois sur le territoire. Une espèce n'est comptée que l'année de sa première détection, pas les années suivantes.",
      insight: "Un rythme de découverte qui décroît régulièrement est normal — on a trouvé les espèces faciles en premier. Un pic tardif (ex: +60 espèces en 2020) peut signaler une campagne de prospection ciblée, l'arrivée d'un nouveau naturaliste sur le territoire, ou un changement écologique réel. Un rythme qui tombe à zéro depuis plusieurs années suggère un inventaire complet — ou un manque de prospection.",
    },
  },
  {
    key: 'richesseAnnuelle',
    availableContexts: ['taxon'],
    title: 'Richesse spécifique par année',
    icon: 'Activity',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: true,
    component: 'RichesseAnnuelleBar',
    mobileMinWidth: 550,
    dataRequirements: ['synthese'],
    category: 'temporel',
    kind: 'chart',
    table: TABLE_RICHESSE_ANNUELLE,
    description: 'Nombre d\'espèces distinctes (cd_ref) par année, empilées par groupe taxonomique',
    affectedByFilters: TEMPORAL_FILTERS,
    dataExtractor: extracteurProjeteContextuel('bar', proprietesTableRichesseAnnuelle, TABLE_RICHESSE_ANNUELLE),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz-only',
      pdfSize: 'half',
      pngLayout: 'viz-only',

    },
    info: {
      axes: { x: 'Année', y: "Nombre d'espèces distinctes" },
      method: "Comptage des espèces distinctes (cd_ref uniques) observées chaque année, empilées par groupe taxonomique INPN. Une espèce observée plusieurs fois la même année n'est comptée qu'une fois.",
      insight: "Mesure la richesse spécifique annuelle du territoire. Contrairement au volume d'observations, cet indicateur reflète davantage la diversité réelle. Une hausse de richesse avec un volume stable suggère un effort de prospection mieux réparti.",
    },
  },
]
