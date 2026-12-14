// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { TrendingUp } from 'lucide-react'
import { useAdminDraft, type EcritureHorsLot, type VersLot } from '@/hooks/useAdminDraft'
import type { ChangementAdmin } from '@/hooks/useAdminConfig'
import { useAbortableLoad } from '@/hooks/useAbortableLoad'
import { SaveBar } from '@/components/admin/SaveBar'
import { AdminNotice } from '@/components/admin/AdminNotice'
import { AdminCard, AdminToggle, ChargementAdmin, ErreurChargementAdmin } from '@/components/admin/kit'
import { DEFAULT_FEATURES_ECRAN } from '@/components/admin/featuresEcran'
import { LegendeInterrupteurs, axesExplicationAffiches } from '@/components/admin/SortableToggleList'
import { EditeurLayout, LIBELLES_EDITEUR, raisonBlocageTitres, type ContexteDisponibilite } from '@/components/admin/EditeurLayout'
import type { SortableItem } from '@/components/admin/SortableToggleList'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { gateListePreferee, resolveStatutsConfig } from '@/lib/statutsConfig'
import { RappelDefinitionPatrimoniale } from '@/components/admin/RappelDefinitionPatrimoniale'
import { ReglageColonnesLr, type ListeColonneAdmin } from '@/components/admin/ReglageColonnesLr'
import type { ReglageItem } from '@/components/admin/SortableToggleList'
import { CLE_STAT_COLONNES_LR } from '@/lib/colonnesLr'
import { ReglageDiffusionAffichage } from '@/components/admin/ReglageDiffusionAffichage'
import {
  resolveDiffusionAffichage,
  sanitizeStoredDiffusionAffichage,
  type DiffusionAffichageConfig,
  type SignalDiffusion,
} from '@/lib/diffusionAffichageCore'
import type { AdminConfig, AdminConfigKey, StatsConfigItem } from '@/lib/adminConfig'
import { egalProfond, versionLue, type EtatBrouillon } from '@/lib/adminDraft'
import type { Monde } from '@/lib/appModeCore'
import { LAYOUT_CONFIG_MONDE_API_KEY, aplatirMonde, type Bloc, type BlocDuMonde } from '@/lib/layoutConfig'
import {
  afficherMonde,
  arbreModifiable,
  blocsEditeur,
  cleVersionMonde,
  ecritureMonde,
  ligneIllisible,
  modifierBlocs,
  mondeSansInconnus,
  mondeStocke,
  porteDesSections,
  vuePourCompter,
  type EcritureMonde,
  type HistoriqueLayout,
} from '@/lib/admin/layoutEcran'
import { reglerPresentation, sectionInitialeAffichee, sectionsSansDescription, type ChampPresentation } from '@/lib/admin/presentationEcran'
import { pageApercuTerritoire, pagesApercuEspeces } from '@/lib/admin/pageApercu'
// preview-fetch-exempt: story `backlog-sommaire-15` (AC10), ces lectures ne choisissent que la page
// qu'ouvre un lien « Voir l’effet… », au clic, sur `insee`, `cd_ref`, `cd_ref_famille` et `nb_obs`,
// qu'aucun preview ne fait varier ; rien n'en est montré à l'admin, qui règle toujours la base réelle.
import { loadCatalogueEspeces, loadCommunesStats } from '@/utils/csvLoader'
import { MondeIllisible } from '@/components/admin/MondeIllisible'
import { AffichageSectionsCard } from './AffichageSectionsCard'
import { LIBELLES_AFFICHAGE_SECTIONS, type CibleApercu } from './affichageSectionsLibelles'
import { nommerInconnus } from '@/components/admin/layoutInconnus'
import { formaterModifieLe } from '@/lib/formaterModifieLe'
import type { StatInfoOverride, StatInfoWorld } from '@/lib/statInfoTypes'
import { loadAdminConfig, loadStatInfo, saveStatInfo, type AdminConfigPayload } from '@/lib/data/admin'
import { visuConfigToFicheItems, ficheItemsToVisuConfig } from '@/lib/visu/adminVisuEditor'
import { toSortableItems, type DecorationDefault, type ItemGraphique } from '@/lib/admin/sortableItemsMapping'
import { CONDITIONS_DONNEES } from '@/lib/fiches/conditionsDonnees'
import { BLOCS_FICHE_EN_CONSTRUCTION } from '@/components/admin/EnConstruction'
import { ficheVisuIconDefaut, ficheVisuRegistryLabel } from '@/lib/fiches/registry'
import { ficheCuratedDefautVisibilite } from '@/lib/visu/ficheVisibility'
import type { AdminVisuConfig } from '@/lib/visu/toggleableVisu'
import type { VisuContext } from '@/lib/visu/toggleableVisu'
import {
  sanitizeStoredKpiPlacement,
  DEFAULT_KPI_PLACEMENT,
  KPI_PLACEMENT_SURFACE_API_KEY,
  estLigneKpi,
  resolveKpiPlacement,
  type KpiPlacement,
  type KpiSurface,
  type KpiPlacementConfig,
} from '@/lib/kpiPlacement'

/**
 * Clé LOGIQUE `features_territoire` (story backlog-admin-02), réduite ici à la seule feuille
 * `show_header_kpis` (story backlog-admin-14a, AC7) : cet écran charge `features` à l'ouverture, et
 * poster la clé réelle effacerait les actions des pages territoire et les surcharges des fiches.
 */
const FEATURES_TERRITOIRE_API_KEY = 'features_territoire' as AdminConfigKey

/**
 * Clé LOGIQUE de l'écriture path-scopée, castée UNE fois vers `AdminConfigKey`.
 *
 * ⚠️ Ce n'est pas une clé de table (le lot en attend une) : le cast est inévitable, mais il vit
 * ICI et nulle part ailleurs. Recopier le littéral à chaque call-site multiplierait les endroits
 * où le compilateur ne dit rien, sur le seul chemin d'écriture du réglage.
 */
const KPI_PLACEMENT_API_KEY = KPI_PLACEMENT_SURFACE_API_KEY as AdminConfigKey

/**
 * Story `backlog-sommaire-14a` : la clé LOGIQUE d'un monde de `layout_config`, castée UNE fois (même
 * raison que `KPI_PLACEMENT_API_KEY`). C'est aussi la clé du brouillon : sa valeur est le monde de
 * l'écran tel que la base le porte, sa version le jeton du monde (`layout_config_monde.<monde>`).
 */
const LAYOUT_API_KEY = LAYOUT_CONFIG_MONDE_API_KEY as AdminConfigKey

/**
 * Story backlog-admin-13b (AC2) : l'explication d'un graphique est une clé du BROUILLON, une par
 * graphique, écrite HORS LOT (table `stat_info_overrides`, jamais `admin_config`). Le préfixe la
 * distingue des clés de configuration ; elle n'est jamais postée dans un lot.
 */
const PREFIXE_EXPLICATION = 'explication:'
export const cleExplication = (statKey: string): string => `${PREFIXE_EXPLICATION}${statKey}`

/**
 * Ce que l'écriture d'une explication poste : D4, « on n'écrit que ce que le formulaire a
 * affiché ». La règle des champs d'axe est celle du formulaire (`axesExplicationAffiches`), lue sur
 * l'explication ENREGISTRÉE, comme le formulaire la lit.
 *
 * ⚠️ Un champ absent est écrit à `NULL` par la route : c'est ainsi qu'un champ vidé s'efface.
 */
export function payloadExplication(
  statKey: string,
  world: StatInfoWorld,
  enregistree: StatInfoOverride | undefined,
  brouillon: StatInfoOverride,
): StatInfoOverride {
  return axesExplicationAffiches(statKey, world, enregistree)
    ? { abscisse: brouillon.abscisse, ordonnee: brouillon.ordonnee, methode: brouillon.methode, interet: brouillon.interet }
    : { methode: brouillon.methode, interet: brouillon.interet }
}

// ─── Défauts de DÉCORATION par monde (story backlog-admin-parite-personnaliser-icone-titre) ──
//
// Chaque monde ne fournit que sa `Map` de défauts ; la cascade « override > défaut > vide »
// vit UNE SEULE FOIS dans `toSortableItems` (D15). C'est la divergence silencieuse entre
// mondes qu'on ferme ici : une cascade recopiée dérive à la première correction faite d'un
// seul côté, et son échec est muet (un défaut s'affiche au lieu d'un override).

const TERRITOIRE_DECORATION_DEFAULTS = new Map<string, DecorationDefault>(
  STATS_REGISTRY.map((s) => [s.key, { icon: s.icon, title: s.title }]),
)

// ⚠️ `ficheVisuIconDefaut` (et non `ficheVisuIconMeta`) : le défaut montré à l'admin DOIT
// être celui que rend le public. `ficheVisuIconMeta` ne connaît que les clés natives
// `fiche.*` ⇒ toutes les clés PROMUES (la majorité du panneau) seraient annoncées « Aucune
// icône » alors que la carte publique en affiche une — exactement le mensonge d'écran que
// l'état « hérité » (D21) existe pour fermer.
function ficheDecorationDefaults(keys: string[]): Map<string, DecorationDefault> {
  return new Map(
    keys.map((key) => [key, { icon: ficheVisuIconDefaut(key)?.icon, title: ficheVisuRegistryLabel(key) }]),
  )
}

// ─── Mapping registre territoire (backend `stats_config`) — iso-comportement ──

// ⛔ Story `backlog-sommaire-14a` (AC7) : plus aucun `order` sur les items. L'ordre affiché vient du
// monde résolu de `layout_config` ; l'ordre de ces listes n'est que celui du brouillon des attributs.
function getDefaultStatsItems(): ItemGraphique[] {
  return toSortableItems(
    STATS_REGISTRY.map((s) => ({ key: s.key })),
    TERRITOIRE_DECORATION_DEFAULTS,
    (_s, i) => ({
      enabled: true,
      visible_by_default: STATS_REGISTRY[i].defaultVisible,
    }),
  )
}

function mergeStatsWithRegistry(saved: StatsConfigItem[]): ItemGraphique[] {
  if (saved.length === 0) return getDefaultStatsItems()

  const savedKeys = new Set(saved.map(s => s.key))

  const savedWithDefaults = toSortableItems(saved, TERRITOIRE_DECORATION_DEFAULTS, (item) => ({
    enabled: item.enabled,
    visible_by_default: item.visible_by_default,
    // Story backlog-liste-patrimoniale-colonnes-lr : le réglage voyage avec l'item jusqu'au lot.
    // Sans cette ligne, le premier enregistrement de la page l'effacerait, sans rien dire.
    ...(item.colonnes_lr ? { colonnes_lr: item.colonnes_lr } : {}),
  }))

  const nouvelles = STATS_REGISTRY.filter(s => !savedKeys.has(s.key))
  const newItems = toSortableItems(
    nouvelles.map((s) => ({ key: s.key })),
    TERRITOIRE_DECORATION_DEFAULTS,
    (_s, i) => ({
      enabled: true,
      visible_by_default: nouvelles[i].defaultVisible,
    }),
  )

  return [...savedWithDefaults, ...newItems]
}

/**
 * L'item de `stats_config` posté, **champ par champ** (AC7) : jamais un spread de l'item de l'écran,
 * qui emporterait `SortableItem.order` et les champs d'affichage (`defaultIconKey`, `defaultTitle`).
 * `colonnes_lr` voyage avec l'item (story `backlog-liste-patrimoniale-colonnes-lr`) : l'omettre
 * l'effacerait au premier enregistrement.
 */
function itemStatsPoste(item: ItemGraphique): StatsConfigItem {
  const poste: StatsConfigItem = {
    key: item.key,
    label: item.label,
    enabled: item.enabled,
    visible_by_default: item.visible_by_default ?? true,
  }
  if (item.icone !== undefined) poste.icone = item.icone
  if (item.titre_alt !== undefined) poste.titre_alt = item.titre_alt
  if (item.colonnes_lr !== undefined) poste.colonnes_lr = item.colonnes_lr
  return poste
}

/**
 * Les items affichés, dans l'ordre du monde résolu (`aplatirMonde`), `order` posé à l'affichage
 * seulement (la liste le porte, le brouillon jamais). Un item hors du catalogue du monde (une stat
 * retirée du registre, encore en base) reste en fin, à sa place relative.
 */
function itemsDansLOrdre(items: readonly ItemGraphique[], ordre: readonly string[]): SortableItem[] {
  const parCle = new Map(items.map((i) => [i.key, i]))
  const vus = new Set<string>()
  const ranges: ItemGraphique[] = []
  for (const cle of ordre) {
    const item = parCle.get(cle)
    if (!item || vus.has(cle)) continue
    vus.add(cle)
    ranges.push(item)
  }
  for (const item of items) if (!vus.has(item.key)) ranges.push(item)
  return ranges.map((item, i) => ({ ...item, order: i }))
}

/** Les attributs que la liste vient de rendre, ramenés dans l'ordre du brouillon : un déplacement n'y change rien. */
function attributsDeLaListe(courants: readonly ItemGraphique[], liste: readonly SortableItem[]): ItemGraphique[] {
  const parCle = new Map(liste.map(({ order: _affichage, ...item }) => [item.key, item]))
  return courants.map((c) => parCle.get(c.key) ?? c)
}

// ─── Mapping registre fiche (backend `visu_config`) — masquer + réordonner ────

function visuConfigToSortableItems(visuConfig: AdminVisuConfig): ItemGraphique[] {
  const entries = visuConfigToFicheItems(visuConfig)
  return toSortableItems(entries, ficheDecorationDefaults(entries.map((e) => e.key)), (e) => ({
    enabled: e.enabled,
    // Story 18-22 : path fiche → défaut PAR CONTEXTE (enum), pas le booléen plat territoire.
    visibleByDefaultCtx: e.visible_by_default,
    availableContexts: e.availableContexts,
    disponibilite: e.disponibilite,
    // Story seuil-rang : seuil + sens RÉSOLUS portés à la ligne éditable.
    minRang: e.minRang,
    minRangSens: e.minRangSens,
    // Story `backlog-admin-31` (AC2) : ce que les données du taxon retirent, lu dans la table.
    conditionDonnees: CONDITIONS_DONNEES[e.key]?.libelle,
    // Badge « En construction » (`EnConstruction.tsx`) : affiché, jamais posté (`buildVisuPayload`
    // copie champ par champ).
    enConstruction: BLOCS_FICHE_EN_CONSTRUCTION.has(e.key),
  }))
}

/**
 * Payload `visu_config` d'une liste de l'écran (UNIQUE writer, INV-F). `prev` est la valeur
 * stockée : `ficheItemsToVisuConfig` en préserve la branche territoire (INV-C).
 */
function buildVisuPayload(items: ItemGraphique[], prev: AdminVisuConfig): AdminVisuConfig {
  return ficheItemsToVisuConfig(
    items.map((item) => ({
      key: item.key,
      label: item.label,
      enabled: item.enabled,
      availableContexts: item.availableContexts ?? [],
      disponibilite: item.disponibilite ?? 'both',
      // Story 18-22 : enum par contexte ; fallback baseline curée (jamais persisté à tort).
      visible_by_default: item.visibleByDefaultCtx ?? ficheCuratedDefautVisibilite(item.key),
      // Story seuil-rang : seuil + sens (omis du payload si au défaut, par ficheItemsToVisuConfig).
      minRang: item.minRang,
      minRangSens: item.minRangSens,
      // Story backlog-admin-parite-personnaliser-icone-titre : décoration. `label` est
      // envoyé BRUT (valeur affichée) : c'est `ficheItemsToVisuConfig` qui décide s'il
      // diffère du registre et mérite d'être persisté (une seule règle, un seul endroit).
      icone: item.icone,
      titre_alt: item.titre_alt,
    })),
    prev,
  )
}

/**
 * Panneau d'édition des graphiques, paramétré par surface (story 12-2 / D-s3), partagé par
 * « Territoires › Graphiques » et « Espèces › Graphiques ».
 *
 *  - `context='territoire'` → `stats_config` (icône, titre, infos par stat, visibilité par
 *    défaut), plus les chiffres de l'en-tête territoire (`features.show_header_kpis`).
 *  - `context='fiche'` → `visu_config` (UNIQUE writer, INV-F) : masquer + réordonner les visus
 *    fiche `adminControllable`. Isolation par surface (INV-C) via les helpers `adminVisuEditor`.
 *  - Les deux : l'emplacement du bandeau KPI de leur surface (`kpi_placement_surface`) et les
 *    explications des graphiques (`stat-info`).
 *
 * Story backlog-admin-13b : un brouillon, une barre. Toutes les clés de configuration partent en
 * UN lot (`saveMany`, tout ou rien) ; les explications s'écrivent APRÈS le lot, hors transaction,
 * avec un verdict par écriture (`useAdminDraft`, option `horsLot`). Plus de bouton dans le panneau
 * ni de message partiel rédigé à la main : le lot ne réussit jamais à moitié.
 */
export function StatistiquesPanel({
  context,
  previewDisponible = false,
  listesColonnesLr,
  communeServie = false,
}: {
  context: VisuContext
  /** Le transport `?preview=` est actif (bac à sable) : « Prévisualiser » est rendu. */
  previewDisponible?: boolean
  /**
   * Story `backlog-liste-patrimoniale-colonnes-lr` (AC9) : les Listes rouges de l'observatoire,
   * nommées et chiffrées par la page serveur, proposées comme colonnes du tableau patrimonial.
   * Territoire seul. Absent : la rubrique n'est pas rendue.
   */
  listesColonnesLr?: readonly ListeColonneAdmin[]
  /**
   * Story `backlog-sommaire-15-reglages-affichage-admin` (AC10) : le type commune est proposé aux
   * visiteurs (`territories_config`, valeur serveur). Faux : « Voir l’effet sur une page
   * territoire » vise l'accueil, sans lire les communes. Territoire seul.
   */
  communeServie?: boolean
}) {
  const isFiche = context === 'fiche'
  const configKey = isFiche ? 'visu_config' : 'stats_config'
  // Story 19-17 : monde d'édition du contenu info (Méthode/Intérêt), discriminé par surface.
  const world: StatInfoWorld = isFiche ? 'fiche' : 'territoire'
  // Story `backlog-kpi-placement-3-admin-et-territoire` — la surface réglée par CE panneau.
  // ⛔ **DÉRIVÉE de `world`, jamais recalculée depuis `isFiche`** (revue adverse 2026-09-03) :
  // le rendu du groupe radio est gaté sur `world` (`estLigneKpi(world, …)`) tandis que la valeur
  // affichée et le champ posté viennent de `surface`. Deux dérivations parallèles de la même
  // chose divergeraient au premier monde d'édition supplémentaire, et leur divergence est
  // exactement le mode de panne AC3 : le radio s'affiche sur la ligne d'un monde et écrit le
  // champ de l'autre, sans que rien ne le dise.
  const surface: KpiSurface = world
  // Story `backlog-sommaire-14a` : le monde de `layout_config` que cet écran range.
  const monde: Monde = isFiche ? 'espece' : 'territoire'

  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  /** La ligne `layout_config` lue, puis telle que l'écran l'a écrite : la base de chaque lecture du monde. */
  const [ligneLayout, setLigneLayout] = useState<unknown>(undefined)
  /**
   * La matière de la dérivation historique : `stats_config` et `visu_config` CHARGÉS, jamais leur
   * brouillon (l'ordre dérivé ne dépend pas d'un interrupteur). `null` avant le chargement.
   */
  const [historique, setHistorique] = useState<HistoriqueLayout | null>(null)
  /** Le monde mis au lot (geste ou transfert) : il devient la référence du brouillon si le lot passe. */
  const layoutPoste = useRef<EcritureMonde | null>(null)
  /** `visu_config` tel que la base le porte : sa branche territoire est préservée au lot (INV-C). */
  const visuStocke = useRef<AdminVisuConfig>({})
  /** Le dernier `visu_config` mis au lot : il devient la valeur stockée si le lot passe. */
  const visuPoste = useRef<AdminVisuConfig | null>(null)
  /** La liste affichée, pour nommer une explication dans un message d'échec. */
  const itemsAffiches = useRef<SortableItem[]>([])
  /** Story `backlog-sommaire-14b` (AC13) : ce que l'éditeur annonce, lu par la région unique de la barre. */
  const [annonce, setAnnonce] = useState<string | null>(null)
  /**
   * Story `backlog-sommaire-15` (AC10) : les lectures des pages d'aperçu, faites au CLIC seulement
   * (le catalogue pèse ~398 Ko), une fois : une lecture du catalogue sert les deux liens Espèces.
   * Un échec n'est pas gardé : le clic suivant relit.
   */
  const lectureCommunes = useRef<Promise<Awaited<ReturnType<typeof loadCommunesStats>> | null> | null>(null)
  const lectureCatalogue = useRef<Promise<Awaited<ReturnType<typeof loadCatalogueEspeces>> | null> | null>(null)

  /**
   * Comment chaque clé du brouillon part dans le lot.
   *
   * ⛔ **`kpi_placement` part sous la clé LOGIQUE `kpi_placement_surface`**, avec le seul champ de
   * CETTE surface : le writer serveur est un `jsonb_set` PATH-SCOPÉ. Poster `kpi_placement`
   * remplacerait le `value` ENTIER et effacerait le réglage de l'autre monde (piège n°1, en-tête de
   * `src/lib/kpiPlacement.ts`). La clé du brouillon porte la section complète de l'écran, servie
   * comme `valeurComplete` à la charge du bac à sable (BAS-10) ; sa version est celle de la clé de
   * TABLE `kpi_placement`.
   * ⛔ Même règle pour `features` (`features_territoire`, réduite à `show_header_kpis`).
   *
   * Story `backlog-sommaire-14a` : le monde de `layout_config` part sous la clé LOGIQUE
   * `layout_config_monde`, ce monde seul et ses seules feuilles modifiées (`ecritureMonde`), avec le
   * jeton du monde. ⛔ **Le transfert de propriété de l'ordre** (AC6) : la clé d'attributs, qui ne
   * porte plus `order`, ajoute au lot la dérivation historique tant que le monde n'a pas de `blocs`.
   * Un seul point d'émission par lot : l'adaptateur de la clé du layout quand elle est modifiée,
   * celui de la clé d'attributs sinon (le serveur refuse deux entrées de même clé en 400).
   */
  const versLot = useMemo<Readonly<Record<string, VersLot>>>(() => {
    const hist = historique ?? { stats_config: undefined, visu_config: undefined }
    const entreeLayout = (e: EcritureMonde): ChangementAdmin => {
      layoutPoste.current = e
      return {
        key: LAYOUT_API_KEY,
        data: e.fragment,
        cleVersion: cleVersionMonde(monde),
        ...(e.ecraserIllisible ? { ecraser_illisible: true } : {}),
        // valeur-complete-exempt: la ligne STOCKÉE assainie dont ce monde est remplacé par ce que le
        // lot écrit (`ecritureMonde`, story 14a), jamais la sortie de `resolveLayoutConfig` : aucun
        // défaut de présentation n'y est matérialisé, et l'autre monde y reste tel que la base le porte.
        options: { valeurComplete: e.ligneApres },
      }
    }
    // Le transfert n'est pas un geste de l'admin : il ne compte pas dans la barre, et il se lit
    // sur la clé du layout NON modifiée (son jeton en est la version).
    const transfert = (etat: EtatBrouillon): ChangementAdmin[] => {
      const layout = etat[LAYOUT_API_KEY]
      if (!layout || !egalProfond(layout.reference, layout.brouillon)) return []
      const e = ecritureMonde(monde, ligneLayout, layout.reference, layout.reference, hist)
      return e ? [{ ...entreeLayout(e), ...(layout.version !== undefined ? { version: layout.version } : {}) }] : []
    }
    // Relecture 14a : quand `layout_config` ne peut pas prendre l'ordre (ligne ou monde illisible, le
    // transfert est alors vide), l'ordre historique reste dans `order` : l'omettre le perdrait en silence.
    const ordreAConserver = (etat: EtatBrouillon): boolean => {
      if (ligneIllisible(ligneLayout)) return true
      const layout = etat[LAYOUT_API_KEY]
      return afficherMonde(monde, ligneLayout, layout?.reference, hist).origine === 'illisible'
    }
    const avecOrdreStats = (postes: StatsConfigItem[]): StatsConfigItem[] => {
      const stocke = Array.isArray(hist.stats_config) ? (hist.stats_config as { key: string; order?: number }[]) : []
      const ordres = new Map(stocke.filter((i) => typeof i.order === 'number').map((i) => [i.key, i.order as number]))
      return postes.map((p) => (ordres.has(p.key) ? ({ ...p, order: ordres.get(p.key) } as StatsConfigItem) : p))
    }
    const avecOrdreVisu = (payload: AdminVisuConfig): AdminVisuConfig => {
      const order = (hist.visu_config as { order?: unknown } | undefined)?.order
      return order ? ({ ...payload, order } as AdminVisuConfig) : payload
    }
    return {
      stats_config: (_reference, brouillon, etat) => {
        const postes = (brouillon as ItemGraphique[]).map(itemStatsPoste)
        return [
          { key: 'stats_config', data: ordreAConserver(etat) ? avecOrdreStats(postes) : postes },
          ...transfert(etat),
        ]
      },
      visu_config: (_reference, brouillon, etat) => {
        const payload = buildVisuPayload(brouillon as ItemGraphique[], visuStocke.current)
        visuPoste.current = payload
        return [{ key: 'visu_config', data: ordreAConserver(etat) ? avecOrdreVisu(payload) : payload }, ...transfert(etat)]
      },
      [LAYOUT_API_KEY]: (reference, brouillon) => {
        const e = ecritureMonde(monde, ligneLayout, reference, brouillon, hist)
        return e ? [entreeLayout(e)] : []
      },
      kpi_placement_surface: (_reference, brouillon) => {
        const placement = brouillon as KpiPlacementConfig
        // ⛔ **Pas de `?? DEFAULT_KPI_PLACEMENT` ici** : un repli écrirait en base la valeur
        // RÉSOLUE, le geste exact que la décision 7 proscrit. L'absence de valeur n'écrit rien.
        const valeur = placement[surface]
        if (valeur === undefined) return []
        return [{ key: KPI_PLACEMENT_API_KEY, data: { [surface]: valeur }, options: { valeurComplete: placement } }]
      },
      features_territoire: (_reference, brouillon) => {
        const features = brouillon as AdminConfig['features']
        return [
          {
            key: FEATURES_TERRITOIRE_API_KEY,
            data: { show_header_kpis: features.show_header_kpis },
            options: { valeurComplete: features },
          },
        ]
      },
    }
  }, [surface, monde, ligneLayout, historique])

  /** La barre compte le monde sur ses blocs affichés : un déplacement vaut un (AC5), jamais un bloc par graphique. */
  const projeterPourCompter = useCallback(
    (cle: string, valeur: unknown) =>
      cle === LAYOUT_API_KEY && historique ? vuePourCompter(monde, ligneLayout, valeur, historique) : valeur,
    [monde, ligneLayout, historique],
  )

  /** Les explications s'écrivent hors lot, une par graphique, par la route `stat-info` de leur monde. */
  const horsLot = useCallback(
    (cle: string): EcritureHorsLot | undefined => {
      if (!cle.startsWith(PREFIXE_EXPLICATION)) return undefined
      const statKey = cle.slice(PREFIXE_EXPLICATION.length)
      const libelle = itemsAffiches.current.find((i) => i.key === statKey)?.label || statKey
      return {
        nom: `l’explication de « ${libelle} »`,
        // Story 19-17 : `world` discrimine la PK `(world, stat_key)` côté route : le texte fiche ne
        // remplace jamais celui du territoire pour une clé promue.
        ecrire: (reference, brouillon) =>
          saveStatInfo(
            statKey,
            payloadExplication(statKey, world, reference as StatInfoOverride | undefined, (brouillon ?? {}) as StatInfoOverride),
            world,
          ),
      }
    },
    [world],
  )

  const draft = useAdminDraft({
    versLot,
    horsLot,
    projeterPourCompter,
    apresSucces: (res, envoyes) => {
      const ecrit = formaterModifieLe(res.updated_at?.[configKey])
      if (ecrit) setUpdatedAt(ecrit)
      if (envoyes.visu_config !== undefined && visuPoste.current) visuStocke.current = visuPoste.current
      // AC6 : le monde écrit devient la référence et son jeton avance, transfert compris (la clé du
      // layout n'était alors pas au lot, le brouillon ne l'aurait pas avancée). Sans quoi le second
      // enregistrement transférerait encore, avec un jeton `null` sur un monde présent : 409.
      // `rebaser`, jamais `charger` : un geste fait PENDANT l'écriture modifie la clé, que `charger`
      // laisserait sur l'ancienne référence et l'ancien jeton (revue 14a, le même 409).
      const poste = layoutPoste.current
      layoutPoste.current = null
      const jeton = res.versions?.[cleVersionMonde(monde)]
      if (poste && jeton !== undefined) {
        setLigneLayout(poste.ligneApres)
        draft.rebaser(LAYOUT_API_KEY, poste.mondeApres, jeton)
      }
    },
  })
  const { charger, modifier } = draft

  // Story 19-17 : le contenu info (Méthode/Intérêt) est éditable dans LES DEUX mondes : on charge
  // le slice d'overrides du `world` courant quelle que soit la surface.
  const { data, isLoading: loading, error } = useAbortableLoad<
    [AdminConfigPayload, Record<string, StatInfoOverride>]
  >(
    (signal) => Promise.all([loadAdminConfig(signal), loadStatInfo(world, signal)]),
    [world],
  )
  const loadError = error !== null

  useEffect(() => {
    if (!data) return
    const [charge, overrides] = data
    const { config } = charge
    let items: ItemGraphique[]
    if (isFiche) {
      const vc = config.visu_config ?? {}
      visuStocke.current = vc
      items = visuConfigToSortableItems(vc)
      charger('visu_config', items, versionLue(charge, 'visu_config'))
      setUpdatedAt(charge.updatedAt['visu_config'] ?? null)
    } else {
      items = mergeStatsWithRegistry(config.stats_config)
      charger('stats_config', items, versionLue(charge, 'stats_config'))
      setUpdatedAt(charge.updatedAt['stats_config'] ?? null)
      // Story backlog-admin-14a : « KPI dans l'en-tête territoire » est réglé ici, par son seul
      // chemin. La section complète (défauts de l'écran compris) est la valeur du brouillon.
      charger('features_territoire', { ...DEFAULT_FEATURES_ECRAN, ...config.features }, versionLue(charge, 'features'))
      // Story `backlog-sensibilite-7` (Q3) : valeur STOCKÉE, via l'assainisseur, jamais le résolveur
      // (qui matérialiserait les quatre `true` du défaut en base au premier enregistrement).
      charger('diffusion_affichage', sanitizeStoredDiffusionAffichage(config.diffusion_affichage), versionLue(charge, 'diffusion_affichage'))
    }
    // Story `backlog-sommaire-14a` (AC1, AC4) : le monde de l'écran tel que la base le porte, assaini,
    // sous le jeton du MONDE. ⛔ Jamais `versionLue(charge, 'layout_config')` : un horodatage, que la
    // forme de jeton des portées refuse en 400.
    setLigneLayout(config.layout_config)
    setHistorique({ stats_config: config.stats_config, visu_config: config.visu_config })
    charger(LAYOUT_API_KEY, mondeStocke(monde, config.layout_config), versionLue(charge, cleVersionMonde(monde)))
    // Valeur STOCKÉE, via `sanitizeStoredKpiPlacement` : l'écran repart du dernier état persisté
    // (décision 7). Surtout pas `resolveKpiPlacement`, qui matérialiserait le défaut.
    charger('kpi_placement_surface', sanitizeStoredKpiPlacement(config.kpi_placement), versionLue(charge, 'kpi_placement'))
    // Une explication par graphique de la liste : `modifier` ignore une clé jamais chargée. La
    // route ne rend que les champs remplis, l'explication vide est `{}`.
    for (const item of items) charger(cleExplication(item.key), overrides?.[item.key] ?? {}, undefined)
  }, [data, isFiche, monde, charger])

  // Story `backlog-patrimoniale-definition-instance` (AC6) : la définition patrimoniale en vigueur
  // (ENREGISTRÉE, elle se règle sur la page Espèces), rappelée en lecture dans « Personnaliser ».
  // Territoire seul : c'est son cadre d'information qui la cite.
  const rappelsInfo = useMemo(() => {
    if (!data || isFiche) return undefined
    const { patrimoniale } = resolveStatutsConfig((data[0].config as { statuts_config?: unknown }).statuts_config)
    return { listePatrimoniale: <RappelDefinitionPatrimoniale definition={patrimoniale} /> }
  }, [data, isFiche])

  // Story `backlog-liste-patrimoniale-colonnes-lr` (AC9) : les colonnes de Listes rouges se
  // règlent dans le « Personnaliser » de la stat patrimoniale. La valeur vit dans l'item de
  // `stats_config` : brouillon, barre et lot comme l'icône et le titre.
  // Sans colonne réglée, la case de la Liste rouge privilégiée ENREGISTRÉE (elle se règle sur la
  // page Espèces) se montre cochée : c'est la colonne que le tableau rend par défaut.
  const reglagesItem = useMemo<Readonly<Record<string, ReglageItem>> | undefined>(() => {
    if (isFiche || !listesColonnesLr) return undefined
    const listePreferee = data
      ? gateListePreferee(resolveStatutsConfig((data[0].config as { statuts_config?: unknown }).statuts_config))
      : null
    return {
      [CLE_STAT_COLONNES_LR]: (item, modifierItem) => (
        <ReglageColonnesLr
          valeur={item.colonnes_lr}
          onChange={(colonnes) => modifierItem({ colonnes_lr: colonnes })}
          listes={listesColonnesLr}
          listePreferee={listePreferee}
        />
      ),
    }
  }, [data, isFiche, listesColonnesLr])

  const statsItems = draft.valeur<ItemGraphique[]>(configKey)
  const referenceLayout = draft.reference<unknown>(LAYOUT_API_KEY)
  const brouillonLayout = draft.valeur<unknown>(LAYOUT_API_KEY)

  /**
   * ─── Le rangement du monde (story `backlog-sommaire-14a`) ───
   * Lu : la référence résolue (marqueurs `origine` et `inconnus`). Affiché : le brouillon résolu,
   * recalculé à chaque geste. La liste plate suit son ordre ; elle ne réécrit l'arbre que s'il est
   * modifiable (ni illisible, ni à sections).
   *
   * ⚠️ Mémoïsé sur ses seules entrées : la page se rend à chaque dépliage et à chaque frappe, et
   * chaque lecture du monde est une résolution complète (mesuré : le fichier de tests du panneau
   * doublait de durée sans ce mémo).
   */
  const rangement = useMemo(() => {
    if (!historique) return null
    const lu = afficherMonde(monde, ligneLayout, referenceLayout, historique)
    const affiche = afficherMonde(monde, ligneLayout, brouillonLayout, historique)
    // Story `backlog-sommaire-14b` : les blocs de l'éditeur, ceux du brouillon tels quels, jamais
    // aplatis par la résolution (une section au titre effacé resterait sinon invisible pendant la frappe).
    const blocs: readonly Bloc[] = blocsEditeur(monde, ligneLayout, brouillonLayout, historique)
    const illisible = lu.origine === 'illisible'
    const layoutModifie = !egalProfond(referenceLayout, brouillonLayout)
    const autre: Monde = monde === 'espece' ? 'territoire' : 'espece'
    return {
      lu,
      // Story `backlog-sommaire-15` : la présentation affichée est celle du brouillon RÉSOLU ; les
      // réglages n'apparaissent que si le brouillon compte une section (AC2). Sections lues sur les
      // blocs de l'éditeur, jamais sur la résolution : celle-ci aplatit une section au titre vide ou
      // en double, et la carte se replierait pendant que l'admin retape le titre.
      presentation: affiche.presentation,
      avecSections: porteDesSections({ blocs }),
      sansDescription: sectionsSansDescription(blocs),
      // Story `backlog-bandeau-6` (D6-4) : les sections proposées comme section ouverte à l'arrivée,
      // et la valeur affichée, lues sur le brouillon brut (la résolution écarte un pointeur vers une
      // section au titre vidé pendant la frappe).
      sections: blocs.flatMap((b) => (b.type === 'section' ? [{ id: b.id, titre: b.titre }] : [])),
      sectionInitiale: sectionInitialeAffichee(brouillonLayout, blocs),
      blocs,
      ordre: aplatirMonde({ blocs }),
      modifiable: arbreModifiable(monde, ligneLayout, referenceLayout, brouillonLayout, historique),
      illisible,
      layoutModifie,
      retraitEnAttente: illisible && layoutModifie,
      autre,
      autreIllisible: afficherMonde(autre, ligneLayout, mondeStocke(autre, ligneLayout), historique).origine === 'illisible',
      // Le monde part-il au lot ? Par son geste, ou par le transfert d'un enregistrement d'attributs.
      parGeste: layoutModifie && ecritureMonde(monde, ligneLayout, referenceLayout, brouillonLayout, historique) !== null,
      parTransfert: !layoutModifie && ecritureMonde(monde, ligneLayout, referenceLayout, referenceLayout, historique) !== null,
    }
  }, [monde, ligneLayout, referenceLayout, brouillonLayout, historique])
  const itemsListe = useMemo(
    () => (statsItems && rangement ? itemsDansLOrdre(statsItems, rangement.ordre) : []),
    [statsItems, rangement],
  )
  const kpiPlacement = draft.valeur<KpiPlacementConfig>('kpi_placement_surface') ?? {}
  const showHeaderKpis = draft.valeur<AdminConfig['features']>('features_territoire')?.show_header_kpis !== false
  const diffusionAffichage = draft.valeur<DiffusionAffichageConfig>('diffusion_affichage') ?? {}

  /**
   * Story `backlog-sommaire-14b` (AC10) : côté Espèces, l'éditeur dit où chaque section s'affiche,
   * sur le BROUILLON des attributs (le `visu_config` que le lot posterait) et le placement résolu du
   * bandeau de chiffres clés.
   */
  const placementFiche = kpiPlacement.fiche
  const contexteDisponibilite = useMemo<ContexteDisponibilite | undefined>(
    () =>
      isFiche && statsItems
        ? { visuConfig: buildVisuPayload(statsItems, visuStocke.current), placementKpi: resolveKpiPlacement('fiche', { fiche: placementFiche }) }
        : undefined,
    [isFiche, statsItems, placementFiche],
  )

  /**
   * Stories `backlog-sensibilite-7` puis `-11` : même discipline que l'emplacement du KPI, signal
   * par signal. Une case qui revient à la valeur persistée RÉSOLUE ramène ce champ du brouillon à
   * la valeur persistée, absence comprise : le défaut n'est jamais matérialisé en base, et la barre
   * ne compte rien.
   */
  const handleDiffusionAffichageChange = (signal: SignalDiffusion, visible: boolean) => {
    const enregistre = draft.reference<DiffusionAffichageConfig>('diffusion_affichage') ?? {}
    modifier<DiffusionAffichageConfig>('diffusion_affichage', (brouillon) => {
      const suivant: DiffusionAffichageConfig = { ...(brouillon ?? {}) }
      if (visible !== resolveDiffusionAffichage(enregistre)[signal]) suivant[signal] = visible
      else if (signal in enregistre) suivant[signal] = enregistre[signal]
      else delete suivant[signal]
      return suivant
    })
  }

  /**
   * L'emplacement choisi part au brouillon, et RIEN quand il revient à la valeur persistée.
   *
   * ⚠️ **La comparaison est RÉSOLUE, la valeur écrite ne l'est jamais.** L'absence en base et le
   * choix explicite « Dans les statistiques » désignent le MÊME rendu : un admin d'un tenant vierge
   * qui clique « Sous le titre », se ravise et reclique « Dans les statistiques » n'a rien changé.
   * Son brouillon redevient la valeur persistée, absence comprise : la barre ne compte rien, et le
   * défaut n'est jamais matérialisé en base (décision 7, docs/admin-config/kpi-placement.md).
   */
  const handleKpiPlacementChange = (placement: KpiPlacement) => {
    const enregistre = draft.reference<KpiPlacementConfig>('kpi_placement_surface') ?? {}
    modifier<KpiPlacementConfig>('kpi_placement_surface', (prev) => {
      const suivant = { ...prev }
      if (placement !== (enregistre[surface] ?? DEFAULT_KPI_PLACEMENT)) suivant[surface] = placement
      else if (enregistre[surface] === undefined) delete suivant[surface]
      else suivant[surface] = enregistre[surface]
      return suivant
    })
  }

  if (loadError) return <ErreurChargementAdmin />

  // Pas de réglage cliquable avant que le brouillon soit chargé : `modifier` ignore une clé jamais
  // chargée, un clic serait perdu.
  if (loading || !statsItems || !historique || !rangement) return <ChargementAdmin hauteurs={['h-48']} />

  const { lu, modifiable, illisible, retraitEnAttente, autre, autreIllisible } = rangement

  /**
   * Story `backlog-sommaire-15` (AC7) : un réglage de présentation, posé dans la clé du brouillon du
   * layout (une seule clé, un seul adaptateur : celui de la 14a). L'écran affiche le résolu et
   * n'écrit que ce qui change ; un aller-retour rend l'enregistré, absence comprise.
   */
  const surPresentation = (champ: ChampPresentation, valeur: string | boolean | null) =>
    modifier<unknown>(LAYOUT_API_KEY, (b) => reglerPresentation(monde, referenceLayout, b, champ, valeur))

  /** La page qu'un lien « Voir l’effet… » vise, lue au clic (AC10). Toute lecture échouée replie sur l'accueil. */
  const pageDeLApercu = (cible: CibleApercu): Promise<string> => {
    if (cible === 'territoire') {
      if (!communeServie) return Promise.resolve(pageApercuTerritoire(null, false))
      lectureCommunes.current ??= loadCommunesStats().catch(() => {
        lectureCommunes.current = null
        return null
      })
      return lectureCommunes.current.then((communes) => pageApercuTerritoire(communes, true))
    }
    lectureCatalogue.current ??= loadCatalogueEspeces().catch(() => {
      lectureCatalogue.current = null
      return null
    })
    return lectureCatalogue.current.then((catalogue) => pagesApercuEspeces(catalogue)[cible])
  }

  /** Les attributs que la liste vient de rendre : un interrupteur, une personnalisation. L'ordre ne vient jamais d'ici. */
  const surAttributs = (items: SortableItem[]) => modifier<ItemGraphique[]>(configKey, (courants) => attributsDeLaListe(courants, items))
  /** Un geste de l'éditeur sur l'arbre (story 14b), appliqué au brouillon du monde. */
  const surGeste = (geste: (blocs: Bloc[]) => Bloc[]) =>
    modifier<unknown>(LAYOUT_API_KEY, (b) =>
      modifierBlocs(monde, ligneLayout, referenceLayout, b, historique, geste as (blocs: BlocDuMonde[]) => BlocDuMonde[]),
    )
  // AC7 : un titre vide ou en double bloque la barre ; le vide l'emporte.
  const bloque = raisonBlocageTitres(rangement.blocs)

  // AC13 : l'aperçu mentirait si le lot porte le monde et que le geste de retrait est au brouillon
  // (la fusion du bac à sable refuse une base illisible), ou que l'autre monde est illisible (la
  // ligne recomposée échoue au schéma et `layout_config` sortirait entière du lien).
  const layoutAuLot = rangement.parGeste || (rangement.parTransfert && draft.clesModifiees.includes(configKey))
  const raisonApercu = !layoutAuLot
    ? null
    : retraitEnAttente
      ? 'L’aperçu n’est pas disponible tant que le retrait des réglages inconnus n’est pas enregistré.'
      : autreIllisible
        ? `L’aperçu n’est pas disponible : les sections ${autre === 'espece' ? 'des fiches espèce et taxon' : 'des pages territoire'} contiennent des réglages que cette version de l’observatoire ne connaît pas.`
        : null

  /**
   * AC10, AC11, AC15 : le lien enregistre (donc capture) le brouillon en bac à sable seulement, et
   * jamais sur un monde illisible (le lot recevrait un 409 `layout_illisible` pour un geste présenté
   * comme un aperçu), ni quand l'aperçu mentirait (`raisonApercu`), ni quand la barre est bloquée
   * (`bloque`, titre de section vide ou en double : « Enregistrer » est désactivé, le lien ne le
   * contourne pas). Revue 15 : la raison est dite par la carte, l'onglet s'ouvre alors sans le brouillon.
   */
  const raisonSansCapture = bloque ?? raisonApercu ?? (illisible ? LIBELLES_AFFICHAGE_SECTIONS.aideLiens.illisible : null)
  const apercuEnregistre = previewDisponible && raisonSansCapture === null
  const ouvrirApercu = (cible: CibleApercu, onglet: Window) =>
    draft.apercu({ chemin: pageDeLApercu(cible), onglet }, apercuEnregistre)

  itemsAffiches.current = itemsListe
  const infoOverrides: Record<string, StatInfoOverride> = {}
  const infoEnregistrees: Record<string, StatInfoOverride> = {}
  for (const item of statsItems) {
    infoOverrides[item.key] = draft.valeur<StatInfoOverride>(cleExplication(item.key)) ?? {}
    infoEnregistrees[item.key] = draft.reference<StatInfoOverride>(cleExplication(item.key)) ?? {}
  }

  /**
   * Y a-t-il un doublon à SIGNALER (AC8) ? Trois conditions, et les trois comptent :
   * monde territoire (`show_header_kpis` est territoire-only — le dire sur la fiche
   * désignerait un réglage qui n'existe pas là-bas), flag ACTIF au sens du rendu (`!== false`,
   * donc le défaut du parc), et emplacement effectivement épinglé.
   */
  // ⛔ **`kpiActive` compte, et son oubli faisait mentir la note** (revue adverse 2026-09-03) :
  // le remplacement annoncé n'a lieu QUE si le bandeau est effectivement rendu. Stat désactivée,
  // le groupe radio est grisé mais conserve `'entete'` — l'écran promettait alors un
  // remplacement dans la configuration qui, avant le durcissement du gate, produisait zéro bloc
  // de chiffres. On ne signale un doublon que là où il y en a réellement un.
  const kpiActive = statsItems.find((i) => estLigneKpi(surface, i.key))?.enabled !== false
  const doublonEnTete =
    !isFiche &&
    showHeaderKpis &&
    kpiActive &&
    (kpiPlacement.territoire ?? DEFAULT_KPI_PLACEMENT) === 'entete'

  return (
    <>
      {/* Story `backlog-sommaire-15` (AC1) : au-dessus de la liste, sans « Modifié le » (R15-9). */}
      <AffichageSectionsCard
        monde={monde}
        presentation={rangement.presentation}
        avecSections={rangement.avecSections}
        sections={rangement.sections}
        sectionInitiale={rangement.sectionInitiale}
        sansDescription={rangement.sansDescription}
        lectureSeule={illisible}
        onChange={surPresentation}
        previewDisponible={previewDisponible}
        modificationsEnAttente={draft.nbModifications > 0}
        ouvrirApercu={ouvrirApercu}
        raisonSansModifications={previewDisponible && draft.nbModifications > 0 ? raisonSansCapture : null}
        enCours={draft.enCours}
      />
      <AdminCard
        titre={LIBELLES_EDITEUR.titreCarte[monde]}
        icone={TrendingUp}
        modifieLe={updatedAt}
        description={LIBELLES_EDITEUR.phraseContrat[monde]}
      >
        <div className="space-y-2">
          {/* AC8 / décision 5 — l'écran AVERTIT, il ne RÉPARE pas. Éteindre `show_header_kpis`
              à la place de l'admin serait une réparation à l'écriture, que la doctrine du
              projet interdit (`app_mode` / `default_world` / `statuts_config`), et le ferait
              depuis un écran qui ne montre même pas ce réglage. Précédent verbatim :
              `statuts_config` avertit que la pastille peut désigner une ligne que la fiche
              masque, sans corriger l'état.
              ⚠️ Ce que l'admin verrait SANS cette note : trois blocs de chiffres sur la même
              page (les 2 de l'en-tête, les 4 du bandeau remonté, puis les filtres) — ou,
              depuis le gate de la décision 4, une disparition qu'il n'a pas demandée et dont
              rien ne lui dit d'où elle vient. */}
          {/* Story backlog-admin-14a : le réglage que l'avertissement ci-dessous désigne vit ici, sous
              lui : l'admin le lit et le règle au même endroit. */}
          {!isFiche && (
            <div data-testid="kpi-entete-territoire">
              <AdminToggle
                libelle="KPI dans l’en-tête territoire"
                aide="Afficher le nombre d’observations et d’espèces dans la barre de titre de la page territoire (doublon des chiffres du bandeau des graphiques)."
                actif={showHeaderKpis}
                onChange={(actif) =>
                  modifier<AdminConfig['features']>('features_territoire', (f) => ({ ...f, show_header_kpis: actif }))
                }
              />
            </div>
          )}
          {doublonEnTete && (
            <AdminNotice ton="info">
              Placé sous le titre, le bandeau complet remplace les deux chiffres de l’en-tête (Observations, Espèces) : ceux-ci ne sont plus affichés. Le réglage « KPI dans l’en-tête territoire » n’est pas modifié.
            </AdminNotice>
          )}
          {/* Story backlog-admin-11 (AC7) : la légende rend les interrupteurs eux-mêmes, avec
              leurs couleurs réelles ; elle ne peut plus montrer une teinte que la piste n'a pas. */}
          {illisible && (
            <MondeIllisible
              monde={monde}
              inconnus={nommerInconnus(lu.inconnus, ligneLayout, (cle) => statsItems.find((i) => i.key === cle)?.label)}
              ligneIllisible={ligneIllisible(ligneLayout)}
              retraitEnAttente={retraitEnAttente}
              sansBlocsLisibles={!ligneIllisible(ligneLayout) && mondeSansInconnus(monde, ligneLayout).blocs === undefined}
              onRetirer={() => modifier<unknown>(LAYOUT_API_KEY, () => mondeSansInconnus(monde, ligneLayout))}
            />
          )}
          <LegendeInterrupteurs parDefaut />
        </div>
        {/* Story `backlog-sommaire-14b` : l'éditeur à sections remplace la liste plate de la 14a. */}
        <EditeurLayout
          monde={monde}
          blocs={rangement.blocs}
          items={itemsListe}
          onItemsChange={surAttributs}
          onGeste={surGeste}
          onAnnonce={setAnnonce}
          modifiable={modifiable}
          ajoutees={lu.ajoutees}
          disponibilite={contexteDisponibilite}
          showVisibleByDefault
          // Story 19-17 (AC5) : gate levé, l'accordéon d'édition info est disponible dans
          // les deux mondes (fiche = 2 champs Méthode/Intérêt via `world`, territoire complet).
          showAccordion
          showDisponibilite={isFiche}
          infoOverrides={infoOverrides}
          infoEnregistrees={infoEnregistrees}
          onInfoChange={(statKey, info) => modifier<StatInfoOverride>(cleExplication(statKey), () => info)}
          world={world}
          kpiPlacement={kpiPlacement[surface]}
          onKpiPlacementChange={handleKpiPlacementChange}
          rappelsInfo={rappelsInfo}
          reglagesItem={reglagesItem}
        />
      </AdminCard>

      {/* Stories `backlog-sensibilite-7` (Q3) puis `-11` (D11-14) : territoire seul, la fiche est hors clé. */}
      {!isFiche && (
        <AdminCard
          titre="Observations diffusées à une échelle plus large"
          icone={TrendingUp}
          description="Ce que vos visiteurs voient quand une observation n’est diffusée qu’à la commune, à la maille ou au département."
        >
          <ReglageDiffusionAffichage
            valeur={resolveDiffusionAffichage(diffusionAffichage)}
            onChange={handleDiffusionAffichageChange}
          />
        </AdminCard>
      )}

      {/* Story backlog-admin-13b (AC2) : la barre remplace le bouton, le bouton du panneau déplié et
          le toast de l'écran. */}
      <SaveBar draft={draft} previewDisponible={previewDisponible} previewIndisponible={raisonApercu} bloque={bloque} annonce={annonce} />
    </>
  )
}
