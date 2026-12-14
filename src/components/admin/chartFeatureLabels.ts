// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Libellés et descriptions des 6 toggles `chart_*` — SOURCE UNIQUE de wording (DoD zéro-fork,
 * story 19-12). Consommée par les DEUX pages qui règlent les actions d'un graphique :
 * « Territoires › Boutons et filtres » (features globales) et « Espèces › Fiche espèce et taxon »
 * (surcharges `features.fiche`). Parité textuelle STRICTE : pas de second jeu de textes.
 *
 * Extrait de l'ancien `FonctionnalitesPanel` par la story backlog-admin-14a, qui renomme
 * « Info graphique » en « Explication du graphique » et « Code embed graphique » en « Intégrer un
 * graphique sur un autre site » (S3-D5, guide de rédaction de la story 12).
 *
 * ⚠️ Rangé dans `components/admin` (et non `lib/`) : le cliquet de rédaction
 * (`redactionLibellesAdmin.test.ts`) ne lit que `app/admin` et `components/admin`. Des libellés
 * déplacés hors de sa vue feraient descendre son compte sans qu'un seul mot n'ait changé.
 */
import type { ChartFeatureKey } from '@/lib/charts/ficheFlags'

export const CHART_FEATURE_LABELS: { key: ChartFeatureKey; label: string; description: string }[] = [
  { key: 'chart_info',        label: 'Explication du graphique',                 description: 'Bouton ℹ️ sur chaque graphique affichant les axes, la méthode de calcul et l\'intérêt pédagogique' },
  { key: 'chart_fullscreen',  label: 'Plein écran graphique',                    description: 'Ouvrir un graphique individuel en plein écran' },
  { key: 'chart_table',       label: 'Vue tableau graphique',                    description: 'Afficher les données d\'un graphique sous forme de tableau trié' },
  { key: 'chart_data_export', label: 'Export données graphique',                 description: 'Exporter les données d\'un graphique individuel au format CSV' },
  { key: 'chart_png_export',  label: 'Export PNG graphique',                     description: 'Exporter un graphique en image PNG (standard et fond blanc pour email)' },
  { key: 'chart_embed',       label: 'Intégrer un graphique sur un autre site',  description: 'Copier le code à coller sur un site externe pour y afficher le graphique' },
]
