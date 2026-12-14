// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * URL d'une tuile WMTS de la Géoplateforme IGN (`data.geopf.fr`, sans clé, Licence Ouverte 2.0).
 *
 * Noyau sans import : lu par le catalogue des fonds (`basemapConfig.ts`, Plan IGN, photographies
 * aériennes) et par celui du relief (`terrainSource.ts`, estompage, story
 * backlog-fonds-libres-9-estompage-ign). Chaque couche a son style et sa matrice de tuiles :
 * l'estompage n'existe qu'en `estompage_grayscale` sur `PM_0_15`, les fonds en `normal` sur `PM`.
 */
export const wmtsIgn = (
  couche: string,
  format: 'image/png' | 'image/jpeg',
  style = 'normal',
  matriceTuiles = 'PM',
): string =>
  `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${couche}&STYLE=${style}&FORMAT=${format}&TILEMATRIXSET=${matriceTuiles}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`
