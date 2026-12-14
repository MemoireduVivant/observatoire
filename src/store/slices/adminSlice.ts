// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { listeReglee, premierTypePropose, typesProposes } from '@/lib/typesTerritoire'
import type { StateCreator } from 'zustand'
import type { AppState } from './types'
import { STATS_REGISTRY } from '../../lib/statsRegistry'
import type { StatsKeys } from '../../lib/statsRegistry'
import type { AdminConfig } from '../../lib/adminConfig'
import { aplatirMonde } from '../../lib/layoutMonde'
import { normaliserBasemapsConfig } from '../../lib/basemapConfig'
import { MAPTILER_CONFIG } from '../../config/maptiler'

export type AdminSlice = Pick<AppState,
  | 'typesTerritoire' | 'adminFeaturesConfig' | 'adminFiltersConfig'
  | 'adminBasemapsConfig' | 'adminThemeConfig' | 'adminShareConfig' | 'adminShareMenu'
  | 'adminMapConstraintsConfig' | 'adminBetaFeatures'
  | 'adminDefaultAnneeDebut' | 'adminStatsOverrides' | 'adminConfigSignature'
  | 'adminAttributionGeo' | 'adminLayoutTerritoire'
  | 'initFromAdminConfig' | 'initPublicConfig' | 'resetAdminFiltersConfig'
  | 'setAttributionGeo'
>

export const createAdminSlice: StateCreator<AppState, [], [], AdminSlice> = (set) => ({
  typesTerritoire: null,
  adminFeaturesConfig: null,
  adminFiltersConfig: null,
  adminBasemapsConfig: null,
  adminThemeConfig: null,
  // Non hydratés ⇒ `getShareConfig` retombe sur les défauts (fail-open, story 14-5).
  adminShareConfig: null,
  adminShareMenu: null,
  adminMapConstraintsConfig: null,
  // Non hydraté ⇒ le consommateur retombe sur DEFAULT_BETA_FEATURES (OFF, story 14-4).
  adminBetaFeatures: null,
  adminDefaultAnneeDebut: null,
  adminStatsOverrides: null,
  adminConfigSignature: null,
  // Story A3 (AC11) — non hydratée ⇒ aucune mention affichée. C'est l'état NORMAL d'une
  // instance dont les contours ne doivent d'attribution à personne, pas une panne.
  adminAttributionGeo: null,
  // Story backlog-sommaire-9 (AC1 bis) : non hydraté ⇒ `null`. Le nettoyage d'unmount n'y touche pas.
  adminLayoutTerritoire: null,

  // ⛔ Setter dédié, hors des deux signatures positionnelles : il ne peut pas être décalé
  // d'un cran, et une chaîne vide n'entre jamais (le résolveur la rend `undefined`).
  setAttributionGeo: (valeur) => set({ adminAttributionGeo: valeur ?? null }),

  initFromAdminConfig: (statsConfig, typesTerritoire, featuresConfig, filtersConfig, basemapsConfig, themeConfig, shareMenuConfig, mapConstraintsConfig, betaFeatures, shareConfig, layoutTerritoire) => set((state) => {
    // Garde anti-stale (bug 4-5-4) : si la config admin est strictement identique à
    // la précédente init, ne rien faire. Évite le reset des filtres/stats utilisateur
    // lors d'une navigation territoire ↔ comparaison où Server Component fournit les
    // mêmes props admin aux deux Client Components.
    const incomingSignature = JSON.stringify([
      statsConfig, typesTerritoire, featuresConfig ?? null, filtersConfig ?? null,
      basemapsConfig ?? null, themeConfig ?? null, shareMenuConfig ?? null,
      mapConstraintsConfig ?? null,
      // ⚠️ Story 14-4 — SANS cette entrée, un changement de `beta_features` SEUL (toute autre
      // config admin identique) produirait la même signature et l'early return ci-dessous
      // avalerait l'init : Léa activerait une beta sans que rien ne bouge. C'est le mode
      // d'échec exact du bug 4-5-4, dans l'autre sens.
      betaFeatures ?? null,
      // ⚠️ Story 14-5 — même raison, même piège : sans cette entrée, un changement de
      // `share_config` SEUL produirait la même signature et l'early return avalerait l'init.
      // Léa réordonnerait ses onglets sans que rien ne bouge.
      shareConfig ?? null,
      // ⚠️ Story backlog-sommaire-9, même piège encore : sans cette entrée, un layout réglé SEUL
      // produirait la même signature, et les sections rangées par l'admin ne changeraient rien.
      layoutTerritoire ?? null,
    ])
    if (state.adminConfigSignature === incomingSignature) return {}

    // Le monde reçu, MÊME RÉFÉRENCE (stabilisée par `useMondeStable`), posé avant le retour
    // anticipé pour valoir aussi sur `stats_config` vide.
    const result: Partial<AppState> = { adminConfigSignature: incomingSignature, adminLayoutTerritoire: layoutTerritoire ?? null }

    // Territoires : la liste résolue, pour que Sidebar et Map y lisent les types proposés
    // (story backlog-territoires-5, D5-11). Le type actif s'aligne sur le premier type proposé
    // quand la liste est réglée, comme sur une ligne stockée non vide avant la story
    // (pas de traitement spécial pour 'com' — tous les types sont égaux).
    if (typesTerritoire.length > 0) {
      result.typesTerritoire = typesTerritoire
      if (listeReglee(typesTerritoire) && typesProposes(typesTerritoire).length > 0) {
        result.activeTerritoireType = premierTypePropose(typesTerritoire)
      }
    }

    // Features, filtres, basemaps, theme, share_menu — positionnés inconditionnellement si fournis
    if (featuresConfig !== undefined) {
      result.adminFeaturesConfig = featuresConfig
      // Piloter excludeIncompleteYear depuis la config admin
      const showIncomplete = featuresConfig.show_incomplete_year === true
      // Année de début par défaut — pré-remplit le filtre "Depuis l'année"
      const defaultYearStart = featuresConfig.default_year_start ?? null
      result.adminDefaultAnneeDebut = defaultYearStart
      result.filters = {
        ...state.filters,
        excludeIncompleteYear: !showIncomplete,
        anneeDebut: defaultYearStart,
      }
    }
    if (filtersConfig !== undefined) result.adminFiltersConfig = filtersConfig
    if (basemapsConfig !== undefined) {
      // backlog-carte-credits-1 (AC2) : une clé retirée du catalogue se résout ici, à la lecture ;
      // un fond MapTiler sans clé aussi (backlog-fonds-libres-4, AC4).
      const fonds = basemapsConfig ? normaliserBasemapsConfig(basemapsConfig, MAPTILER_CONFIG.apiKey) : basemapsConfig
      result.adminBasemapsConfig = fonds
      if (fonds?.default) result.mapStyle = fonds.default
    }
    if (themeConfig !== undefined) result.adminThemeConfig = themeConfig
    if (shareMenuConfig !== undefined) result.adminShareMenu = shareMenuConfig
    if (shareConfig !== undefined) result.adminShareConfig = shareConfig
    if (mapConstraintsConfig !== undefined) result.adminMapConstraintsConfig = mapConstraintsConfig
    if (betaFeatures !== undefined) result.adminBetaFeatures = betaFeatures

    // Stats : si vide → fallback STATS_REGISTRY (adminEnabledStats reste null = pas de restriction).
    // Sauf un layout RÉGLÉ : l'admin a rangé les graphiques, son ordre s'applique (AC5).
    if (statsConfig.length === 0 && layoutTerritoire?.origine !== 'reglee') return { ...result, adminStatsOverrides: null }

    const enabledStats = statsConfig.filter(s => s.enabled)
    const enabledKeys = enabledStats.map(s => s.key)

    const savedKeys = new Set(statsConfig.map(s => s.key))
    const newVisibleStats = Object.fromEntries(
      STATS_REGISTRY.map(s => {
        const adminStat = enabledStats.find(a => a.key === s.key)
        if (!adminStat) {
          // Stat not yet in admin config — use registry default (not disabled)
          return [s.key, savedKeys.has(s.key) ? false : s.defaultVisible]
        }
        return [s.key, adminStat.visible_by_default]
      })
    ) as Record<StatsKeys, boolean>

    // Ordre initial : celui du layout aplati (sections dans leur ordre, stats de racine à leur
    // place). Sans ligne `layout_config`, le résolveur a dérivé ce layout de `stats_config[].order` :
    // même ordre qu'avant (`layoutEquivalenceTerritoire.test.ts`). ⛔ Aucun `order` lu ici.
    // Sans layout du tout (appel hors des trois clients) : l'ordre du TABLEAU, puis le registre.
    const ordre = layoutTerritoire
      ? aplatirMonde(layoutTerritoire)
      : [...new Set([...statsConfig.map(s => s.key), ...STATS_REGISTRY.map(s => s.key)])]
    // Retenue : activée et visible par défaut (sur l'entrée de `enabledStats`, comme `visibleStats`),
    // ou absente de `stats_config` et visible par défaut au registre.
    const newStatsOrder = ordre.filter(key => {
      const adminStat = enabledStats.find(a => a.key === key)
      if (adminStat) return adminStat.visible_by_default
      return !savedKeys.has(key) && STATS_REGISTRY.some(s => s.key === key && s.defaultVisible)
    }) as StatsKeys[]

    // Enabled keys: saved enabled + new registry stats (treated as enabled until admin decides)
    const newRegistryKeys = STATS_REGISTRY.filter(s => !savedKeys.has(s.key)).map(s => s.key)
    const allEnabledKeys = [...enabledKeys, ...newRegistryKeys]

    // Labels personnalisés : uniquement ceux qui diffèrent du registre
    const newStatsLabels: Record<string, string> = {}
    for (const item of statsConfig) {
      const registryStat = STATS_REGISTRY.find(s => s.key === item.key)
      if (registryStat && item.label !== registryStat.title) {
        newStatsLabels[item.key] = item.label
      }
    }

    // Overrides icône et titre
    const overrides = new Map<string, { icone?: string; titre_alt?: string }>()
    statsConfig.forEach(s => {
      if (s.icone || s.titre_alt) {
        overrides.set(s.key, { icone: s.icone, titre_alt: s.titre_alt })
      }
    })

    return {
      ...result,
      visibleStats: newVisibleStats,
      statsOrder: newStatsOrder,
      adminEnabledStats: allEnabledKeys,
      adminStatsLabels: newStatsLabels,
      adminStatsOverrides: overrides.size > 0 ? overrides : null,
    }
  }),

  initPublicConfig: (basemapsConfigStocke, featuresConfig, typesTerritoire, themeConfig, shareMenuConfig, mapConstraintsConfig, shareConfig) => set((state) => {
    // backlog-carte-credits-1 (AC2) : une clé retirée du catalogue se résout ici, à la lecture,
    // pour `adminBasemapsConfig` comme pour `mapStyle`. La base n'est jamais réécrite. Un fond
    // MapTiler sans clé se lit Positron (backlog-fonds-libres-4, AC4).
    const basemapsConfig = basemapsConfigStocke ? normaliserBasemapsConfig(basemapsConfigStocke, MAPTILER_CONFIG.apiKey) : basemapsConfigStocke
    const showIncomplete = featuresConfig?.show_incomplete_year === true
    const defaultYearStart = featuresConfig?.default_year_start ?? null
    const patch: Partial<AppState> = {
      adminBasemapsConfig: basemapsConfig,
      adminFeaturesConfig: featuresConfig,
      adminDefaultAnneeDebut: defaultYearStart,
      filters: { ...state.filters, excludeIncompleteYear: !showIncomplete, anneeDebut: defaultYearStart },
      // Invalider la signature : un retour ultérieur sur une page territoire doit
      // ré-appliquer la config admin complète (initPublicConfig n'écrit qu'un sous-ensemble).
      adminConfigSignature: null,
      ...(basemapsConfig?.default ? { mapStyle: basemapsConfig.default } : {}),
      ...(themeConfig !== undefined ? { adminThemeConfig: themeConfig } : {}),
      ...(shareMenuConfig !== undefined ? { adminShareMenu: shareMenuConfig } : {}),
      // ⚠️ Story 14-5 — l'oublier ici = `adminShareConfig` jamais hydraté sur `/territoires`.
      // Échec MUET : la cascade retomberait sur le shim (ou les défauts), rien ne casserait,
      // et la composition réglée par Léa serait simplement ignorée sur cette surface.
      ...(shareConfig !== undefined ? { adminShareConfig: shareConfig } : {}),
      ...(mapConstraintsConfig !== undefined ? { adminMapConstraintsConfig: mapConstraintsConfig } : {}),
    }
    if (typesTerritoire && typesTerritoire.length > 0) {
      patch.typesTerritoire = typesTerritoire
      // Aligner sur le premier type proposé selon l'ordre admin, quand la liste est réglée
      if (listeReglee(typesTerritoire) && typesProposes(typesTerritoire).length > 0) {
        patch.activeTerritoireType = premierTypePropose(typesTerritoire)
      }
    }
    return patch
  }),

  // Cleanup d'unmount des Client Components territoire/comparaison.
  // Invalide la signature pour autoriser une re-init complète au remount suivant
  // (sinon initFromAdminConfig avec mêmes props skip via early return → adminFiltersConfig reste null).
  resetAdminFiltersConfig: () => set({ adminFiltersConfig: null, adminConfigSignature: null }),
})
