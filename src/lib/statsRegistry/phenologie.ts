// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { StatDefinition } from './types'
import { FILTRES_HORS_DIFFUSION, PHENO_FILTERS } from './baseFilters'
import { extracteurProjete, extracteurProjeteContextuel, type DescripteurProjete } from './extracteurProjete'
import { proprietesTablePhenologie, proprietesTableRosePheno } from '../charts/construire/phenologie'
import { proprietesTableHeatmapGroupeMois } from '../charts/construire/heatmapGroupeMois'

/**
 * Descripteurs de la Vue tableau (story `backlog-vue-tableau-5`, D5-2) : mois numérotés et en toutes
 * lettres (C5) ; la Heatmap nomme sa colonne par le niveau affiché, `dimension` n'est qu'un repli.
 */
const TABLE_PHENOLOGIE: DescripteurProjete = { mode: 'projetee', mesure: 'nb_obs' }
const TABLE_ROSE_PHENO: DescripteurProjete = { mode: 'projetee', mesure: 'nb_obs' }
const TABLE_HEATMAP_GROUPE: DescripteurProjete = { mode: 'projetee', mesure: 'nb_obs', dimension: 'Groupe' }
/**
 * Le calendrier lit une route, pas les observations (D5-3) : sa table se projette depuis les props
 * que le conteneur publie (`EtatVue.props`). La route ignore les filtres taxonomiques et de statut ;
 * la table montre ce que le graphique dessine (D-VT1), le défaut du graphique est consigné à part.
 */
const TABLE_CALENDRIER: DescripteurProjete = { mode: 'projetee', mesure: 'nb_obs', source: 'props' }

export const PHENOLOGIE_STATS: StatDefinition[] = [
  {
    key: 'phenologie',
    availableContexts: ['espece', 'taxon'],
    title: 'Phénologie mensuelle',
    icon: 'Calendar',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'half',
    defaultVisible: true,
    component: 'PhenoLine',
    dataRequirements: ['pheno'],
    category: 'phenologie',
    kind: 'chart',
    table: TABLE_PHENOLOGIE,
    description: "Nombre d'observations par mois (agrégé toutes années)",
    affectedByFilters: PHENO_FILTERS,
    dataExtractor: extracteurProjete('line', proprietesTablePhenologie, TABLE_PHENOLOGIE),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz-only',
      pdfSize: 'half',
      pngLayout: 'viz-only',
    },
    info: {
      axes: { x: 'Mois (janvier à décembre)', y: "Nombre d'observations" },
      method: "Somme des observations par mois, toutes années confondues. Chaque point représente le cumul des observations pour un mois donné sur l'ensemble de la période couverte.",
      insight: "Révèle les pics saisonniers d'activité naturaliste et les périodes creuses. Un creux hivernal est normal pour beaucoup de groupes, mais un pic printanier très marqué peut aussi indiquer un effort d'observation concentré (sorties associatives, protocoles de suivi).",
    },
  },
  {
    key: 'calendarObs',
    availableContexts: ['espece', 'taxon'],
    title: "Calendrier d'observations",
    icon: 'Calendar',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: false,
    mobileMinWidth: 700,
    component: 'CalendarObservations',
    dataRequirements: [],
    category: 'phenologie',
    kind: 'chart',
    table: TABLE_CALENDRIER,
    description: "Intensité des observations par jour sur les dernières années (heatmap calendrier)",
    // Story backlog-sensibilite-7 : le calendrier lit sa route, pas `filterObservations`.
    affectedByFilters: FILTRES_HORS_DIFFUSION,
    dataExtractor: extracteurProjete('calendar', (_commune, _especes, _filtres, etatVue) => etatVue?.props ?? {}, TABLE_CALENDRIER),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz-only',
      pdfSize: 'full',
      pngLayout: 'viz-only',
    },
    info: {
      method: "Chaque case représente un jour de l'année. L'intensité de couleur de chaque case est proportionnelle au nombre d'observations (ou d'espèces distinctes) enregistrées ce jour-là sur le territoire.",
      insight: "Repérez les périodes de forte prospection (printemps, week-ends), les trous d'observation (hivers, vacances), et les pics ponctuels (sorties de groupe, inventaires). Les jours gris clair sont des jours sans aucune donnée — ce sont des cibles prioritaires pour la prospection.",
    },
  },
  {
    key: 'radialBarPheno',
    availableContexts: ['espece', 'taxon'],
    title: 'Rose phénologique',
    icon: 'Sun',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'half',
    defaultVisible: false,
    component: 'RadialBarPhenologie',
    dataRequirements: ['pheno'],
    category: 'phenologie',
    kind: 'chart',
    table: TABLE_ROSE_PHENO,
    description: 'Distribution circulaire des observations sur le cycle annuel (12 mois en rose des vents)',
    affectedByFilters: PHENO_FILTERS,
    dataExtractor: extracteurProjete('radialBar', proprietesTableRosePheno, TABLE_ROSE_PHENO),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz-only',
      pdfSize: 'half',
      pngLayout: 'viz-only',
      uiControlsToHide: ['[data-radialbar-stacked-toggle]'],
    },
    info: {
      method: "Chaque barre représente un mois de l'année, disposé en cercle pour refléter le cycle annuel. La hauteur est proportionnelle au nombre d'observations. En mode empilé, les couleurs montrent la contribution de chaque groupe taxonomique.",
      insight: "Le cercle met en évidence la continuité saisonnière : le creux hivernal (novembre → février) forme un bloc continu, invisible sur un graphique linéaire. Les pics printaniers (mars-juin) signalent la période de forte activité biologique et d'observation. Comparez les groupes : les insectes dominent l'été, les oiseaux sont présents toute l'année.",
    },
  },
  {
    key: 'heatmapGroupe',
    availableContexts: ['taxon'],
    title: 'Saisonnalité par groupe',
    icon: 'LayoutGrid',
    iconColor: 'var(--color-accent-ink-site)',
    width: 'full',
    defaultVisible: true,
    component: 'HeatmapMoisGroupe',
    mobileMinWidth: 550,
    dataRequirements: ['synthese', 'pheno'],
    category: 'phenologie',
    kind: 'chart',
    table: TABLE_HEATMAP_GROUPE,
    description: 'Intensité des observations par groupe taxonomique et mois',
    affectedByFilters: PHENO_FILTERS,
    dataExtractor: extracteurProjeteContextuel('heatmap', proprietesTableHeatmapGroupeMois, TABLE_HEATMAP_GROUPE),
    exportProfile: {
      pdfEnabled: true,
      pdfLayout: 'viz-only',
      pdfSize: 'half',
      pngLayout: 'viz-only',
    },
    info: {
      axes: { x: 'Mois (janvier à décembre)', y: 'Groupe taxonomique INPN' },
      method: "Matrice croisant groupes et mois. L'intensité de couleur de chaque cellule est proportionnelle au nombre d'observations pour ce couple groupe/mois, toutes années confondues.",
      insight: "Révèle les patterns saisonniers propres à chaque groupe. Permet d'identifier les périodes clés de chaque taxon (reproduction oiseaux au printemps, émergence insectes en été, etc.) et les lacunes de prospection hivernale.",
    },
  },
]
