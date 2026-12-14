// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { premierTypePropose } from '@/lib/typesTerritoire'
import type { StateCreator } from 'zustand'
import type { AppState } from './types'
import type { CommuneData, SpeciesData } from '../../utils/dataJoiner'
import { CHOROPLETH_ALLOWED_RANKS_DEFAULT } from '../../lib/choroplethTaxo'
import { FACTEUR_CONTOUR_DEFAUT } from '../../lib/polygonOutline'
import { FOND_PAR_DEFAUT } from '../../lib/basemapConfig'

export type MapSlice = Pick<AppState,
  | 'selectedCommune' | 'isLoading' | 'mapLoading'
  | 'communeDataLoading' | 'speciesDataLoading' | 'show3D' | 'terrain3d'
  | 'showCommunes' | 'mapStyle' | 'communeData' | 'speciesData'
  | 'choroplethEnabled' | 'choroplethMetric' | 'choroplethData' | 'choroplethLoading' | 'choroplethError' | 'choroplethColorConfig'
  | 'choroplethOutlineWidthFactor' | 'setChoroplethOutlineWidthFactor'
  | 'choroplethReloadToken' | 'retryChoroplethLoad'
  | 'choroplethConfigRows'
  | 'choroplethFiltre' | 'choroplethAllowedRanks' | 'choroplethOpacity'
  | 'choroplethOpacityTouched' | 'choroplethZoomMasked'
  | 'choroplethRamp' | 'choroplethRampPreview' | 'choroplethRampsAllowed'
  | 'layersConfig' | 'setLayersConfig' | 'show3DTouched' | 'terrain3dTouched'
  | 'setSelectedCommune' | 'setLoading' | 'setMapLoading'
  | 'setCommuneDataLoading' | 'setSpeciesDataLoading' | 'setShow3D' | 'setTerrain3D'
  | 'setShowCommunes' | 'setMapStyle' | 'setCommuneData' | 'updateCommuneData'
  | 'setSpeciesData' | 'updateSpeciesData'
  | 'resetMapView'
  | 'setChoroplethEnabled' | 'setChoroplethMetric' | 'setChoroplethData' | 'setChoroplethLoading' | 'setChoroplethError' | 'setChoroplethColorConfig'
  | 'setChoroplethConfigRows'
  | 'setChoroplethFiltre' | 'setChoroplethAllowedRanks' | 'setChoroplethOpacity'
  | 'setChoroplethOpacityByUser' | 'setChoroplethZoomMasked'
  | 'setChoroplethRamp' | 'setChoroplethRampPreview' | 'setChoroplethRampsAllowed'
>

export const createMapSlice: StateCreator<AppState, [], [], MapSlice> = (set, get) => ({
  selectedCommune: null,
  isLoading: true,
  mapLoading: true,
  communeDataLoading: true,
  speciesDataLoading: false,
  show3D: false,
  // ⚠️ `false` — et c'est CE défaut que l'idiome `=== true` de `resolveLayersConfig` reflète
  // (D3). Le passer à `true` ici rendrait l'idiome inversé du noyau pur faux sans qu'aucun de
  // ses tests ne bronche. Le coût réseau (M4 : +2,3× le poids par tuile en montagne) et le
  // quota MapTiler non mesuré (M5) interdisent de toute façon un défaut ON.
  terrain3d: false,
  showCommunes: true,
  mapStyle: FOND_PAR_DEFAUT,
  communeData: null,
  speciesData: null,
  choroplethEnabled: false,
  choroplethMetric: 'obs',
  choroplethData: null,
  choroplethLoading: false,
  choroplethError: null,
  choroplethReloadToken: 0,
  choroplethColorConfig: null,
  choroplethOutlineWidthFactor: FACTEUR_CONTOUR_DEFAUT,
  choroplethConfigRows: null,
  choroplethFiltre: null,
  choroplethAllowedRanks: [...CHOROPLETH_ALLOWED_RANKS_DEFAULT],
  // Défaut 1 = valeur historique en dur de Map.tsx (`'fill-opacity': 1`) : le rendu
  // par défaut ne bouge pas (AC3). Réglage d'affichage, pas de filtre (cf. AC6 ci-dessous).
  choroplethOpacity: 1,
  // Story backlog-choropleth-g2 (AC2/AC2c) — `false` au démarrage : tant que le visiteur n'a
  // rien réglé, le seed admin a le droit de poser le point de départ. NON persisté : un
  // rechargement repart du réglage admin, volontairement.
  choroplethOpacityTouched: false,
  // Story backlog-choropleth-g2 (AC7) — publié par `useChoroplethZoomMasked` pour que la
  // sidebar puisse désactiver les contrôles devenus inopérants. `false` au démarrage : le
  // bandeau de masquage est la réponse à un GESTE, jamais un message d'accueil (AC6a de -g1).
  choroplethZoomMasked: false,
  // Palette visiteur (story backlog-rampes-librairie-et-selecteur) — aucun choix, aucun
  // aperçu, aucune curation connue tant que le bootstrap n'a pas parlé. Les trois défauts
  // rendent EXACTEMENT le comportement d'avant la story : la rampe du tenant est peinte.
  choroplethRamp: null,
  choroplethRampPreview: null,
  choroplethRampsAllowed: null,
  // Composition du panneau « Couches » (story backlog-couches-composition-admin).
  // ⚠️ `null` = « le bootstrap n'a pas encore parlé », JAMAIS « rien n'est exposé » : les
  // consommateurs replient sur le statu quo tant que la valeur n'est pas arrivée.
  layersConfig: null,
  show3DTouched: false,
  terrain3dTouched: false,

  setSelectedCommune: (insee) => set({ selectedCommune: insee }),


  setLoading: (loading) => set({ isLoading: loading, mapLoading: loading }),

  setMapLoading: (v) => set({ mapLoading: v }),

  setCommuneDataLoading: (v) => set({ communeDataLoading: v }),

  setSpeciesDataLoading: (v) => set({ speciesDataLoading: v }),

  // ⚠️ Le drapeau `show3DTouched` est armé ICI, dans le SETTER, et pas au call-site du
  // toggle (ADR-08). Deux conséquences voulues :
  //  1. le défaut tenant `layers_config.defaults.buildings3d` ne s'applique qu'à
  //     l'INITIALISATION — après une interaction, le toggle ne se recoche jamais tout seul ;
  //  2. tout état explicitement partagé par URL l'emporte sur le défaut tenant SANS qu'un
  //     futur émetteur ait à s'en souvenir (il n'y a pas de canal `?3d=` aujourd'hui ; le
  //     jour où il y en aura un, il passera par ce setter et sera protégé d'office).
  // Le défaut tenant, lui, est appliqué par une écriture DIRECTE (`set`) dans le bootstrap —
  // surtout pas par ce setter, qui armerait le drapeau qu'il vient de consulter.
  setShow3D: (show) => set({ show3D: show, show3DTouched: true }),

  // Story `backlog-carte-terrain-3d` (D6) — jumeau EXACT de `setShow3D` ci-dessus, drapeau
  // armé DANS le setter pour les deux mêmes raisons, plus une troisième qui lui est propre :
  // le relief IMPOSE le pitch à l'activation et ne le restaure PAS au décochage (D9). Un
  // défaut tenant qui réécraserait un décochage ne remettrait donc pas seulement une case —
  // il remettrait le visiteur dans une vue inclinée qu'il vient de refuser.
  // ⚠️ Ne touche PAS à `show3D` : les deux 3D sont indépendantes (fenêtres de zoom
  // disjointes, cf. M3). Coupler les drapeaux verrouillerait le défaut tenant des bâtiments
  // dès qu'on effleure le relief, sans que rien ne le signale.
  setTerrain3D: (show) => set({ terrain3d: show, terrain3dTouched: true }),

  setShowCommunes: (show) => set({ showCommunes: show }),

  setMapStyle: (style) => set({ mapStyle: style }),

  setCommuneData: (data: Map<string, CommuneData>) => set({ communeData: data }),

  updateCommuneData: (insee, data: CommuneData) => set((state) => {
    const newMap = new Map(state.communeData || [])
    newMap.set(insee, data)
    return { communeData: newMap }
  }),

  setSpeciesData: (data: Map<string, SpeciesData>) => set({ speciesData: data }),

  updateSpeciesData: (data: Map<string, SpeciesData>) => set((state) => {
    const newMap = new Map(state.speciesData || [])
    data.forEach((value, key) => newMap.set(key, value))
    return { speciesData: newMap }
  }),

  // Désactiver le choroplèthe vide aussi le filtre taxo : sinon la valeur persiste
  // dans le store et réapparaît silencieusement au ré-enable, ce qui surprend les
  // utilisateurs ("pourquoi ce filtre est actif, je ne l'ai pas mis ?").
  // ⚠️ AC6 (backlog-choropleth-c) : NE PAS reset `choroplethOpacity` ici. L'opacité est
  // un réglage d'AFFICHAGE, pas un état de filtre — le disable la préserve volontairement
  // (contraste voulu avec le reset de choroplethFiltre ci-dessus).
  setChoroplethEnabled: (v) => set(
    v ? { choroplethEnabled: v } : { choroplethEnabled: v, choroplethFiltre: null }
  ),

  setChoroplethMetric: (m) => set({ choroplethMetric: m }),

  setChoroplethData: (d) => set({ choroplethData: d }),

  setChoroplethLoading: (v) => set({ choroplethLoading: v }),

  setChoroplethError: (msg) => set({ choroplethError: msg }),

  // Story backlog-choropleth-g1 (AC3) — le bouton « Réessayer » de la légende.
  //
  // ⚠️ Il n'existe aucun autre levier : les deux effets de fetch de `useChoroplethData` ne
  // repartent que sur changement de `enabled` / `filtre` / territoire. C'est pourquoi le
  // message d'erreur d'avant la story demandait au visiteur de « désactiver puis réactiver
  // pour réessayer » — une manœuvre qui, au passage, EFFACE son filtre (cf. `setChoroplethEnabled`).
  //
  // ⚠️ Un compteur monotone, pas un booléen : deux réessais consécutifs après deux échecs
  // doivent produire DEUX fetch. Un drapeau `retryRequested` qu'il faudrait rabaisser
  // laisserait le second clic sans effet — un bouton qui ne fait rien une fois sur deux.
  // On ne touche PAS à `choroplethError` ici : l'effet de fetch le reset lui-même, et le
  // remettre à `null` d'avance ferait clignoter la légende vers 'loading' avant l'effet.
  retryChoroplethLoad: () => set((s) => ({ choroplethReloadToken: s.choroplethReloadToken + 1 })),

  setChoroplethColorConfig: (c) => set({ choroplethColorConfig: c }),

  setChoroplethOutlineWidthFactor: (f) => set({ choroplethOutlineWidthFactor: f }),

  setChoroplethConfigRows: (rows) => set({ choroplethConfigRows: rows }),

  setChoroplethFiltre: (f) => set({ choroplethFiltre: f }),

  setChoroplethAllowedRanks: (r) => set({ choroplethAllowedRanks: r }),

  // Setter plat (comme ses voisins) : la borne du curseur visiteur est portée par le curseur
  // (min/max/step). Le clamp d'une valeur URL hors bornes (D4) appartient à la couche URL
  // accueil, différée à la story de wiring (deferred-work:2211).
  //
  // ⚠️ Story backlog-choropleth-g2 — **ce setter n'arme PAS `choroplethOpacityTouched`**, et
  // c'est sa raison d'être : il porte les écritures qui ne sont pas une intention du visiteur
  // (le seed admin de `useChoroplethData`). Un contrôle visiteur qui l'appellerait par erreur
  // rendrait au seed le droit d'écraser un réglage manuel — sans rien casser de visible.
  setChoroplethOpacity: (v) => set({ choroplethOpacity: v }),

  // Story backlog-choropleth-g2 (AC2) — le setter des CONTRÔLES VISITEUR (curseur, aperçu).
  //
  // ⚠️ Le drapeau est armé ICI, dans le setter, et pas au call-site — patron `setShow3D`
  // (ADR-08) et pour la même raison exactement : l'armer au call-site oblige chaque futur
  // contrôle d'opacité à s'en souvenir, et son oubli est SILENCIEUX (le curseur se remet
  // simplement à sauter, un jour, sur un changement de métrique). L'écriture directe du seed
  // passe, elle, par `setChoroplethOpacity` ci-dessus : elle ne doit surtout pas armer le
  // drapeau qu'elle vient de consulter, sinon le seed se verrouillerait lui-même au premier
  // passage et le réglage admin ne s'appliquerait plus jamais.
  setChoroplethOpacityByUser: (v) => set({ choroplethOpacity: v, choroplethOpacityTouched: true }),

  setChoroplethZoomMasked: (v) => set({ choroplethZoomMasked: v }),

  // Setters plats (comme leurs voisins). ⚠️ AUCUNE validation ici : un id inconnu ou décuré
  // est absorbé à la RÉSOLUTION (`rampStopsFor` retombe sur la rampe tenant), pas par une
  // « réparation » du store. Réparer ici ferait diverger l'état de ce que la carte peint —
  // patron `landingFor` : la valeur stockée est une intention, la valeur résolue un effet.
  setChoroplethRamp: (id) => set({ choroplethRamp: id }),

  setChoroplethRampPreview: (id) => set({ choroplethRampPreview: id }),

  setChoroplethRampsAllowed: (ids) => set({ choroplethRampsAllowed: ids }),

  setLayersConfig: (c) => set({ layersConfig: c }),

  // resetMapView modifie également des champs territoire (selectedZone, showStatsPanel, etc.)
  // C'est acceptable : set() est global dans Zustand et met à jour l'état complet du store
  resetMapView: () => {
    const state = get()
    // Story backlog-territoires-5 (D5-11) : le premier type proposé de la liste résolue.
    const defaultType = state.typesTerritoire ? premierTypePropose(state.typesTerritoire) : 'com'
    set({
      selectedCommune: null,
      selectedZone: null,
      showStatsPanel: false,
      statsPanelCommune: null,
      activeTerritoireType: defaultType,
    })
  },
})
