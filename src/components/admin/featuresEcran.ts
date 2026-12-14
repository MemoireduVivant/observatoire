// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { AdminConfig } from '@/lib/adminConfig'

/**
 * `features` par défaut des écrans qui le chargent : la base sur laquelle ils fusionnent la valeur
 * lue, avant de la porter comme `valeurComplete` (charge du bac à sable, BAS-10) ou d'en dériver
 * l'état effectif d'un interrupteur.
 *
 * Écrit UNE fois pour les trois pages issues de l'ancien écran Fonctionnalités (story
 * backlog-admin-14a) : « Boutons et filtres », « Page Espèces », « Fiche espèce et taxon ». Ce
 * n'est PAS le défaut du serveur (`DEFAULT_ADMIN_CONFIG`, module serveur) : c'est l'état d'écran
 * d'une instance vierge, identique à celui de l'écran d'origine.
 */
export const DEFAULT_FEATURES_ECRAN: AdminConfig['features'] = {
  share: false,
  download: false,
  comparison: false,
  quick_copy: false,
  chart_info: true,
  chart_fullscreen: false,
  chart_table: false,
  chart_data_export: false,
  chart_png_export: false,
  chart_embed: false,
  show_incomplete_year: false,
  default_year_start: null,
  show_header_kpis: true,
  show_apropos_especes: true,
}
