// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { CommuneData, SpeciesData } from '../../utils/dataJoiner'
import type { ChartTableData } from '../../utils/chartDataExport'
import type { FilterState } from '../../types'
import type { MesureTable } from '../charts/projeterTable'

/**
 * État de VUE d'un graphique que les filtres ne portent pas (story `backlog-vue-tableau-6`, D6-5) :
 * le chemin de drill local de l'Arbre du vivant. Le conteneur le publie (`onEtatVue`), `ChartCard`
 * le passe à l'extracteur en 4ᵉ argument. Absent (PDF, CSV hors carte) : la table part de la racine.
 */
export interface EtatVue {
  chemin?: readonly string[]
  /**
   * Les props que le conteneur passe à sa présentation, quand elles ne se reconstruisent pas depuis
   * les observations (story `backlog-vue-tableau-5`, D5-3 : le calendrier lit une route). Réservé
   * aux stats dont le descripteur porte `source: 'props'`.
   */
  props?: unknown
  /**
   * Le bouton « Masquer "Non évalué" » du Sankey (story `backlog-vue-tableau-7`) : la table masque
   * ce que le graphique masque. Absent (PDF, CSV hors carte) : rien n'est masqué.
   */
  masquerNonEvalue?: boolean
}

export type DataExtractorFn = (
  commune: CommuneData,
  speciesData: Map<string, SpeciesData>,
  filters?: FilterState,
  etatVue?: EtatVue,
) => ChartTableData

/**
 * Paliers de largeur mobile — union FERMÉE des 5 valeurs réellement en service
 * (story 28-2.1, D3). Ce n'est pas une échelle inventée : c'est l'inventaire des 20
 * `mobileMinWidth` déjà réglés stat par stat côté territoire et validés à l'usage.
 * Les « trois paliers » d'un cadrage antérieur auraient retouché 7 de ces réglages.
 *
 * ⛔ Élargir l'union est une DÉCISION de rendu (mesure + revue navigateur), jamais un
 * effet de bord d'un ajout de stat.
 */
export type MobilePalier = 450 | 500 | 550 | 600 | 700

export interface StatInfo {
  axes?: { x: string; y: string }
  method: string
  insight: string
}

export interface ExportProfile {
  pdfEnabled: boolean
  pdfLayout: 'viz-only' | 'viz+table' | 'poster'
  pdfNote?: string
  pdfSize: 'full' | 'half' | 'third' | 'page'
  pngLayout: 'viz-only' | 'viz+table' | 'poster'
  tableColumns?: Array<'label' | 'nb_sp' | 'nb_obs' | 'percent' | 'valeur'>
  tableTop?: number
  exportWidth?: number
  legendBehavior?: 'numbered-below' | 'default'
  uiControlsToHide?: string[]
}

/**
 * Sous-ensemble de `FicheContext` (jamais `'territoire'`) — capability STATIQUE
 * fiche d'une stat (story 16-4, A.2/A.5). Type LOCAL au registre territoire pour
 * éviter tout cycle d'import `statsRegistry` ↔ `fiches/*` ; réconcilié avec
 * `FicheContext` privé de `'territoire'` dans le résolveur unique
 * `availableContextsForKey` (`@/lib/visu/toggleableVisu`).
 */
export type FicheCapabilityContext = 'espece' | 'taxon'

/**
 * D'où vient la Vue tableau d'une stat (story `backlog-vue-tableau-1`, D1-3 ; contrat :
 * `docs/tables/contrat-vue-tableau.md`). Champ OBLIGATOIRE au registre territoire comme au registre
 * fiche, verrouillé par `descripteurTable.test.ts` (cliquet sur `extraite` et `absente`).
 *  - `projetee` : `projeterTable(famille, props, contexte)` ; mesure DESSINÉE et dimension nommées ici ;
 *  - `extraite` : transitoire, l'extracteur historique n'est pas encore porté sur le projecteur ;
 *  - `liste` : la liste est le tableau (D-VT6), si et seulement si `kind: 'table'` ;
 *  - `exemptee` : pas de table, pour une raison écrite (D-VT7) ;
 *  - `absente` : transitoire, aucune table aujourd'hui ; ne peut que décroître.
 */
export type DescripteurTable =
  | {
      mode: 'projetee'
      mesure: MesureTable
      mesuresAnnexes?: MesureTable[]
      dimension?: string
      /** Seconde dimension d'un flux (sankey, chord) : la cible du lien. */
      dimensionCible?: string
      /** Seuil du pliage « Autres » que le graphique applique (story `backlog-vue-tableau-4`, D4-3). */
      regroupementAutres?: number
      /**
       * `props` : la table se projette depuis les props que le conteneur publie (`EtatVue.props`),
       * pas depuis un constructeur (story `backlog-vue-tableau-5`, D5-3 : les données viennent d'une
       * route). Hors carte (PDF), rien n'est publié : jamais `pdfLayout: 'viz+table'`.
       */
      source?: 'props'
    }
  | { mode: 'extraite' }
  | { mode: 'liste' }
  | { mode: 'exemptee'; raison: string }
  | { mode: 'absente' }

export interface StatDefinition {
  key: string
  /**
   * Capability STATIQUE (story 16-4, A.2 « capability = statique, dans le registre »)
   * : contextes FICHE où la stat a du sens selon les DONNÉES — jamais élargie par
   * l'admin. Renseignée stat par stat d'après la classification figée A.5
   * (6 « pour tout » `['espece','taxon']`, 21 `['taxon']`, 8 écartées `[]`). `[]` =
   * stat territoire-only / écartée (n'apparaît jamais en fiche). Source de vérité du
   * résolveur unique `availableContextsForKey` consommé par la validation writer
   * `admin ∩ registre` ET le rendu admin. Champ OBLIGATOIRE (anti-oubli au prochain
   * ajout de stat — verrouillé par test paramétrique).
   */
  availableContexts: FicheCapabilityContext[]
  title: string
  icon: string
  iconColor?: string
  width: 'half' | 'full'
  defaultVisible: boolean
  component: string | null
  dataRequirements: string[]
  category: 'taxonomie' | 'phenologie' | 'conservation' | 'temporel' | 'cartographie' | 'liste'
  // Discriminante de rendu — élimine les special-cases call-site (AC3 #3 R1).
  // 'chart' = composant Nivo standard rendu via componentMap | 'table' = liste rendue via TABLE_COMPONENT_MAP | 'kpi' = bandeau KPI hors-grille | 'map' = carte rendue via <ObsMap> hors-grille (AC5 R3-bis Solution A)
  kind: 'chart' | 'table' | 'kpi' | 'map'
  description: string
  info?: StatInfo
  dataExtractor?: DataExtractorFn
  /** Origine de la Vue tableau (D1-3). OBLIGATOIRE : voir {@link DescripteurTable}. */
  table: DescripteurTable
  affectedByFilters?: string[]
  /**
   * Largeur minimale (px) en dessous de laquelle le graphique cesse d'être lisible.
   * Consommée par `MobileScrollContainer` (défilement horizontal plutôt que compression).
   *
   * ⚠️ Le type est l'union `MobilePalier` : les 5 valeurs sont l'INVENTAIRE RÉEL des 23
   * réglages territoire, pas un choix de cadrage. Aucune valeur libre —
   * une union est ce qui rend impossible le `483` que personne ne saura justifier six mois
   * plus tard. Un nouveau palier se décide, il ne se saisit pas.
   *
   * ⛔ **LA RÈGLE QUI DIT S'IL EN FAUT UN NE VIT PAS ICI** : elle est la règle **D6 (+1bis)**,
   * docstring de `FICHE_MOBILE_MIN_WIDTH` (`src/lib/fiches/registry.ts`). Le renvoi est explicite
   * parce que le point d'APPLICATION et la DOCTRINE sont dans deux fichiers différents depuis
   * 28-2.5 : qui écrit un `mobileMinWidth:` ici ne passe jamais par là-bas. ⚠️ 1bis n'a **aucun**
   * discriminant mécanique — le rapport marge/boîte est un signal de suspicion, le verdict vient
   * d'une mesure au navigateur (rayon comparé aux voisines, `<text>` dépassant du SVG).
   *
   * ⛔ DÉCLARÉ ICI ET NULLE PART AILLEURS dans `src/lib/**` (story 28-2.1, G7). En
   * particulier `FicheVisuEntry` n'en porte PAS : la cascade fiche
   * (`ficheStatMobileMinWidth`) a DEUX étapes, pas trois. Une seconde déclaration créerait
   * deux vérités sur la même question, qui divergeraient au premier ajustement territoire
   * sans qu'aucun test ne rougisse. Verrou : `src/lib/fiches/__tests__/mobileMinWidth.test.ts` (R1).
   */
  mobileMinWidth?: MobilePalier
  exportProfile?: ExportProfile
  // Ordre d'affichage des entrées kind: 'table' dans la grille de comparaison (AC7 R3-bis).
  // Si non renseigné, fallback à 999 puis tri stable par déclaration.
  tableOrder?: number
}
