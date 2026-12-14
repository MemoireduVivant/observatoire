// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { DefinitionPatrimoniale } from '../lib/patrimoniale'

// Types pour les données GeoJSON
export interface CommuneProperties {
  insee: string
  nom: string
  wikipedia?: string
  surf_ha?: number
}

export interface CommuneFeature {
  type: 'Feature'
  properties: CommuneProperties
  geometry: {
    type: 'Polygon' | 'MultiPolygon'
    coordinates: number[][][] | number[][][][]
  }
}

export interface CommuneCollection {
  type: 'FeatureCollection'
  features: CommuneFeature[]
}

// Types pour les données CSV - Noms réels des colonnes
export interface SyntheseInsee {
  'Insee (Synthese!Insee)': string
  'An Obs': number
  'Mois Obs'?: number
  'Cd Ref': string
  // [20-2 / ADR-20-04 · backlog-comptage-especes-rangs-supra] Espèce comptable.
  //
  // ⚠️ TROIS états, jamais deux :
  //   `undefined` → le feed ne porte pas la colonne, cas réel des anciens flux
  //                 ⇒ repli gracieux sur `Cd Ref`, comportement d'avant 20-2.
  //   `null`      → le taxon n'est PAS une espèce (genre, famille, ordre…) ⇒ non comptable.
  //   valeur      → espèce repliée (sous-espèce → parente).
  //
  // Tout consommateur de comptage passe par `especeKeyFeed()` de
  // `src/lib/especeComptable.ts`. **Jamais** `o['Cd Ref Sp'] ?? o['Cd Ref']` : cette
  // écriture confond les deux premiers états et recompte les genres comme des espèces.
  'Cd Ref Sp'?: string | null
  'Nb Obs': number
  // Story backlog-sensibilite-7 : la part de `Nb Obs` que la zone ne connaît qu'à l'échelle d'une
  // unité de diffusion (`Nb Obs Diluees`), la part de celle-ci dont l'unité déborde de la zone
  // (`Nb Obs Signalees`), et le grain le plus fin des diluées (`Grain Dilue`). Absents d'un feed
  // CSV statique ou d'une VM d'avant la couche : lus par `src/lib/sensibilite/dilution.ts`, qui
  // les tient pour 0 et `null` (toutes les observations précises, l'écran d'avant la story).
  'Nb Obs Diluees'?: number
  'Nb Obs Signalees'?: number
  'Grain Dilue'?: string | null
  // Story backlog-diffusion-etiquette-compte : les grains des seules signalées, masque de bits
  // (`commune` = 1, `maille5` = 2, `maille10` = 4). Absent d'une VM construite avant la colonne.
  'Grains Signales'?: number
}

export interface PhenoMoisInsee {
  'Insee (Pheno!Mois!Insee)': string
  'Mois Obs': number
  'CD REF (pheno!mois!insee)': string
  'Nb Donnees': number
  // Story backlog-sensibilite-7 : la part diluée de `Nb Donnees` (mois tramés des exports PDF).
  'Nb Donnees Diluees'?: number
}

export interface Taxonomie {
  'Cd Nom': string
  'CD REF (taxonomie)': string
  'Nom Valide': string
  'Group1 Inpn': string
  'Group2 Inpn': string
  'Group3 Inpn': string
  'Ordre': string
  'Famille': string
  'Classe': string
  'Phylum': string
  'Regne': string
  'Nom Complet': string
  'Nom Vern': string
  'Rang': string
  'Sous Famille': string
  'Tribu': string
  'URL': string
  'Gbif Id': string
  'Afficher Niveau': string
  'Afficher Niveau good': string
  'Habitat': string
}

export interface ListeRouge {
  'CD NOM (lists!rouges)': string
  'Code Statut': string
  'Label Statut': string
  'Lb Adm Tr': string
  'Lb Type Statut': string
  /**
   * Story `backlog-lr-territoire-verdict-partage` (AC1) — les colonnes que lit la sélection
   * partagée (`classifyStatuts`, INV-007) : `isLR` et `porteeLr` lisent `cd_type_statut` et
   * `regroupement_type`, le départage final (`cleDepartage`) lit `cd_doc`.
   *
   * ⚠️ **Sans elles, `joinSpeciesData` rejette TOUTES les lignes** : plus aucun badge Liste
   * rouge sur aucune page territoire, sans erreur. Garde de projection :
   * `lrSelectionSourceUnique.test.ts`.
   *
   * **Optionnelles** : les anciens flux ne les portaient pas, et les tests qui
   * fabriquent `listeRouge` à la main n'en ont pas besoin. `cd_doc` est du TEXTE (segment d'identité de ligne, S1), et
   * `null` quand la `v_bdc_status` du tenant n'a pas la colonne (repli de la route).
   */
  'CD TYPE STATUT (lists!rouges)'?: string
  'REGROUPEMENT TYPE (lists!rouges)'?: string
  'CD DOC (lists!rouges)'?: string | null
}

export interface Statut {
  'CD NOM (statuts)': string
  'CD TYPE STATUT (statuts)': string
  'CODE STATUT (statuts)': string
  'LABEL STATUT (statuts)': string
  'LB TYPE STATUT (statuts)': string
  // Regroupement réglementaire de `v_bdc_status` (Protection / Directives européennes /
  // Réglementation / Conventions internationales / Liste rouge / Plan national / ZNIEFF /
  // SENSIBILITE). Source unique de la définition « protégé » (story 20-5, cf. src/lib/statutProtection.ts).
  'REGROUPEMENT TYPE (statuts)': string
}

export interface FilterState {
  selectedGroupe: string | null
  selectedGroup2: string | null
  selectedMois: number | number[] | null // Support des filtres multiples
  selectedRegne: string | null
  selectedPhylum: string | null
  selectedClasse: string | null
  selectedOrdre: string | null
  selectedFamille: string | null
  selectedAnnee: number | number[] | null // Support des filtres multiples
  selectedRedListCategory: string | string[] | null // Support des filtres multiples
  selectedStatutReglementaire: string | string[] | null // Support des filtres multiples
  // Accueil Espèce (backlog-filtres-especes-5) : la portée du filtre Liste rouge (`nationale`…,
  // `PORTEES_LR_ACCUEIL`) et la région de la portée régionale (`cd_sig`). Les catégories vivent
  // dans `selectedRedListCategory`. Le territoire ne les pose jamais.
  selectedLrPortee: string | null
  selectedLrRegion: string | null
  // Accueil Espèce (backlog-filtres-especes-6) : le tri de la liste (`TRIS_ACCUEIL`), `null` = tri
  // par défaut. Pas un filtre (ni chip, ni facette) : il ordonne la liste sans la réduire. Le
  // territoire ne le pose jamais.
  selectedTriEspeces: string | null
  // Accueil Espèce (backlog-filtres-especes-7) : les filtres d'OBSERVATION (années, mois, lieux),
  // ceux que le catalogue ne porte pas et qui déclenchent la surcouche serveur. `null` = aucun. Un
  // objet, pas des clés éparses : le territoire a déjà `selectedMois`, `anneeDebut` et `anneeFin`,
  // et `clearFilters` pose `anneeDebut` au défaut ADMIN du territoire, qui déclencherait la surcouche
  // à chaque arrivée. Le territoire ne le pose jamais.
  selectedObservationEspeces: {
    anneeMin: number | null
    anneeMax: number | null
    mois: number[]
    lieu: { type: string; codes: string[] } | null
  } | null
  // Accueil Espèce (backlog-filtres-especes-12) : les raccourcis qui sont un FILTRE NOMMÉ
  // (patrimoniales, eee, non_revues, nouvelles) et les seuils d'années calculés au geste.
  // « En ce moment » n'y entre jamais : il pose un mois dans `selectedObservationEspeces`.
  // `null` = aucun. Le territoire ne le pose jamais. Forme : `FiltreRaccourcis` (`raccourcisAccueil.ts`).
  selectedRaccourcisEspeces: {
    ids: Array<'patrimoniales' | 'eee' | 'non_revues' | 'nouvelles'>
    derniereAvant: number
    premiereDepuis: number
    // Définition patrimoniale de l'instance, posée au geste avec les seuils
    // (backlog-patrimoniale-definition-instance).
    patrimoniale: DefinitionPatrimoniale
  } | null
  selectedEspece: string | string[] | null // cd_ref espèce(s) sélectionnée(s) — multi-select depuis SpeciesTable/ListePatrimoniale/TopEspecesBar
  selectedDate: string | string[] | null // ISO "YYYY-MM-DD" — filtre croisé CalendarObservations
  // Story backlog-sensibilite-7 (D-R21) : « Afficher : observées ici seulement ». `null` = toutes.
  // Appliqué par `filterObservations` : chaque ligne du feed perd ses observations signalées (unité
  // de diffusion qui déborde de la zone), une ligne à 0 disparaît. Territoire seul.
  selectedDiffusion: 'ici' | null
  anneeDebut: number | null
  anneeFin: number | null
  excludeIncompleteYear: boolean // Masquer l'année en cours (incomplète) — piloté par config admin
  activeFilters: string[] // Liste des filtres actifs pour l'affichage
}

// Types pour les graphiques
export interface BubbleData {
  id: string
  value: number
  group?: string
  color?: string
}

export interface LineData {
  id: string
  data: Array<{
    x: number | string
    y: number
  }>
}

export interface BarData {
  id: string
  label: string
  value: number
  color?: string
}

export interface TreemapData {
  id: string
  label: string
  value: number
  children?: TreemapData[]
}

// Types pour les interactions croisées
export interface ChartInteraction {
  chartType: 'bubble' | 'line' | 'bar' | 'treemap' | 'chord' | 'stream'
  dataKey: string
  value: string | number
  action: 'click' | 'hover' | 'filter'
}

export interface FilterEvent {
  filterKey: keyof FilterState
  value: string | number | null
  source: string // Quel composant a déclenché le filtre
}

export interface HoverState {
  chartType: string | null
  dataKey: string | null
  value: string | number | null
}

/** Donnée journalière pour le composant @nivo/calendar */
export interface CalendarDay {
  day: string   // format ISO "YYYY-MM-DD"
  value: number // nb observations ou nb espèces distinctes
  // Story backlog-sensibilite-7 : toutes les observations du jour sont diffusées à une échelle plus
  // large (servi par la route seulement quand c'est vrai). Absent : jour plein.
  non_localise?: boolean
}

/** Comptages espèces par tranche de fraîcheur pour le composant @nivo/funnel */
export interface FunnelData {
  total_historique: number
  depuis_10_ans: number
  depuis_5_ans: number
  cette_annee: number
}
