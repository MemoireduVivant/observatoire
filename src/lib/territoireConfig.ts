// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { vm } from './dbSchema'
// B13' / D7 — la grille de mailles servie est décidée UNE fois, dans `grilleMailles.ts`.
// ⚠️ Ce fichier n'était la « source supposée » que pour LUI-MÊME : les deux builders de
// `taxonStatsQueries.ts` portaient la valeur en dur et ne l'ont jamais lue (§F6).
import { GRILLE_MAILLE_SERVIE } from './grilleMailles'

export interface TerritoireConfig {
  vm: string
  codeCol: string
  nomCol: string
  areaTypeCode: string  // valeur bat.type_code pour la route geojson
  typeCol?: string      // utilisé Story 2.3 pour pnr/rnn
  typeVal?: string      // utilisé Story 2.3
  maxZonesForSearch: number
  listIconName: string  // nom de l'icône Lucide pour les items de liste (résolu dans Sidebar.tsx)
  // Type servi par la VM générique `observatoire_zonage` (story backlog-territoires-4) : config
  // rendue par `resolveTerritoireConfig` (`territoireConfigServeur.ts`), jamais par ce fichier.
  generique?: true
}

// Mapping type → config VM. Le préfixe schéma (`web.` ou `mdv.`) est résolu au
// démarrage du process via `vm()` qui lit `process.env.DB_SCHEMA`.
// La désactivation par instance (ex : un territoire sans znieff/ens/pnr/rnn)
// se gère via l'admin (table `admin_config['territories_config']`) — pas ici.
export const TERRITOIRE_CONFIG: Record<string, TerritoireConfig | null> = {
  com:     { vm: vm('observatoire_commune'),    codeCol: 'insee',     nomCol: 'nom_commune', areaTypeCode: 'COM',     maxZonesForSearch: 200, listIconName: 'Home'     },
  znieff:  { vm: vm('observatoire_znieff'),     codeCol: 'code_zone', nomCol: 'nom_zone',    areaTypeCode: 'ZNIEFF1', maxZonesForSearch: 200, listIconName: 'LandPlot' },
  ens:     { vm: vm('observatoire_ens'),        codeCol: 'code_zone', nomCol: 'nom_zone',    areaTypeCode: 'ENS',     maxZonesForSearch: 200, listIconName: 'TreePine' },
  pnr:     { vm: vm('observatoire_protection'), codeCol: 'code_zone', nomCol: 'nom_zone',    areaTypeCode: 'PNR',     typeCol: 'type_zone', typeVal: 'PNR', maxZonesForSearch: 200, listIconName: 'Trees' },
  rnn:     { vm: vm('observatoire_protection'), codeCol: 'code_zone', nomCol: 'nom_zone',    areaTypeCode: 'RNN',     typeCol: 'type_zone', typeVal: 'RNN', maxZonesForSearch: 200, listIconName: 'Shield' },
  epci:    { vm: vm('observatoire_epci'),       codeCol: 'code_zone', nomCol: 'nom_zone',    areaTypeCode: 'EPCI',    maxZonesForSearch: 200, listIconName: 'Building2' },
  mailles: { vm: vm('observatoire_mailles'),    codeCol: 'code_zone', nomCol: 'nom_zone',    areaTypeCode: GRILLE_MAILLE_SERVIE, maxZonesForSearch: 0,   listIconName: 'LayoutGrid' },
}

// Libellés UI pluriel — utilisés dans les listes et sélecteurs (page d'accueil, TerritoireSelector, etc.)
export const TERRITOIRE_LABELS: Record<string, string> = {
  com:     'Communes',
  znieff:  'ZNIEFF Type I',
  ens:     'Espaces naturels sensibles',
  pnr:     'Parcs naturels régionaux',
  rnn:     'Réserves naturelles nationales',
  epci:    'Intercommunalités',
  mailles: 'Mailles 10×10 km',
}

// Libellés UI singulier — utilisés dans les surtitres de fiche (au-dessus du nom de la zone)
export const TERRITOIRE_LABELS_SINGULAR: Record<string, string> = {
  com:     'Commune',
  znieff:  'ZNIEFF Type I',
  ens:     'Espace naturel sensible',
  pnr:     'Parc naturel régional',
  rnn:     'Réserve naturelle nationale',
  epci:    'Intercommunalité',
  mailles: 'Maille 10×10 km',
}

// Ordre d'affichage dans le sélecteur
export const TERRITOIRE_ORDER = ['com', 'znieff', 'ens', 'pnr', 'rnn', 'epci', 'mailles']

// Le nombre de types proposés aux visiteurs se compte sur la liste résolue (types de la base
// compris) : `nbTypesTerritoireProposes` de `typesTerritoire.ts` (story backlog-territoires-5).

export function getTerritoireConfig(type: string): TerritoireConfig | null {
  // `Object.hasOwn` : `TERRITOIRE_CONFIG['constructor']` rendrait le constructeur d'Object.
  return Object.hasOwn(TERRITOIRE_CONFIG, type) ? TERRITOIRE_CONFIG[type] : null
}
