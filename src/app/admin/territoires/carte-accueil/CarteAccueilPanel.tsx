// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Panneau « Carte d'accueil » (story backlog-admin-14a, groupe Territoires) : l'apparence et
 * l'analyse de la carte choroplèthe de l'accueil Territoires.
 *
 * Extrait TEL QUEL de l'ancienne page « Carte » (sections « Style de la carte » et « Choroplèthe par
 * défaut ») : `choropleth_style`, `choropleth_ui` (niveaux de filtre autorisés), les rampes
 * proposées au visiteur (`layers_config.ramps`) et `choropleth_default`. La page « Cartes » (groupe
 * Général) garde les fonds de plan, le panneau « Couches » et les contraintes de navigation.
 *
 * ⛔ **`layers_config` est écrit par DEUX pages** (AC9) : « Cartes » n'en écrit que la composition du
 * panneau « Couches », celle-ci que les rampes. Le POST remplace la clé ENTIÈRE : chaque page a sa
 * propre entrée de brouillon, partie du dernier état PERSISTÉ, et n'y écrase que ses champs.
 * L'annonce d'un 409 (« annoncé, jamais écrasé ») est l'AC9b de la story 14b.
 *
 * Story backlog-admin-13c : un brouillon pour les quatre clés, une barre, un lot. L'ancienne carte
 * « Style de la carte » écrivait trois clés : elle devient trois cartes, une clé et une date chacune.
 *
 * Story `backlog-territoires-6` : une cinquième clé, `seuil_emprise` (les zones montrées autour du
 * territoire), server-only. Elle n'est pas dans `GET /api/admin/config` : la page serveur la lit,
 * avec son jeton de version et sa date, et la passe ici (patron `embed_config` de « Boutons et
 * filtres »).
 *
 * Story `backlog-zones-vides-1-reglage` : une sixième clé, `zones_affichees` (les zones sans
 * observation), server-only elle aussi, lue et passée de la même façon.
 */

import { useState, useEffect } from 'react'
// preview-lien-exempt: lien de NAVIGATION ADMIN vers « Cartes » — l'écran admin lit la configuration
// RÉELLE, jamais un preview (BAS-0, décision 5 ; `avecPreview` refuse `/admin*`).
import Link from 'next/link'
import { Filter, Palette, Sparkles, SwatchBook } from 'lucide-react'
import { useAdminConfig, type ResultatLot } from '@/hooks/useAdminConfig'
import { useAdminDraft, type VersLot } from '@/hooks/useAdminDraft'
import { useAbortableLoad } from '@/hooks/useAbortableLoad'
import { SaveBar } from '@/components/admin/SaveBar'
import { AdminNotice } from '@/components/admin/AdminNotice'
import { AdminCard, ChargementAdmin, ErreurChargementAdmin } from '@/components/admin/kit'
import ChoroplethTaxoSearch from '@/components/ChoroplethTaxoSearch'
import type { ChoroplethMetric } from '@/lib/choroplethColors'
import { compacterStyle, resolveChoroplethStyle, resolveOutlineWidthFactor } from '@/lib/choroplethStyle'
import { couleursContourTheme, type FacteurContour } from '@/lib/polygonOutline'
import { CHOROPLETH_ANALYSES, analysesTriees, getAnalyse } from '@/lib/choropleth/analyses'
import ChoroplethStyleEditor, { type ChoroplethStyleDraft } from '@/components/admin/ChoroplethStyleEditor'
import EpaisseurContourControl from '@/components/admin/EpaisseurContourControl'
import RampCurationEditor from '@/components/admin/RampCurationEditor'
import {
  isLayerBlockVisible,
  resolveAllowedRampIds,
  resolveLayersConfig,
  sanitizeStoredLayers,
  type LayersConfig,
} from '@/lib/layersConfig'
import { CHOROPLETH_DIMS, resolveAllowedRanks, type ChoroplethDim, type ChoroplethFiltre } from '@/lib/choroplethTaxo'
import { resolveChoroplethDefault } from '@/lib/choroplethDefault'
import { nomAffichableFiltreChoroplethe } from '@/lib/choroplethNoms'
import NomTaxonAdmin from '@/components/admin/NomTaxonAdmin'
import { egalProfond, versionLue } from '@/lib/adminDraft'
import { formaterModifieLe } from '@/lib/formaterModifieLe'
import { loadAdminConfig, loadStyleCartePublie } from '@/lib/data/admin'
import { SEUIL_EMPRISE_DEFAUT, sanitizeStoredSeuilEmprise, type SeuilEmprise } from '@/lib/seuilEmpriseCore'
import { ZonesMontreesCard, type TypeZones } from './ZonesMontreesCard'
import { ZONES_AFFICHEES_DEFAUT, sanitizeStoredZonesAffichees, type ZonesAffichees } from '@/lib/zonesAffichees'
import { ZonesSansObservationCard } from './ZonesSansObservationCard'

// Story backlog-choropleth-e — la row porte le STYLE complet. `ramp` = source de vérité ;
// color_start/end en sont dérivés (legacy, gardés pour les swatches du bloc « défaut »).
// Story backlog-admin-05 : la row est éditée ici, puis COMPACTÉE (`compacterStyle`) dans la clé
// `choropleth_style` : une rampe de bibliothèque y redevient son identifiant.
type ChoroplethRow = {
  metric: string
  color_start: string
  color_end: string
  ramp: string[]
  fill_opacity: number
  outline_color_light: string | null
  outline_color_dark: string | null
}

/**
 * Les éditeurs de l'écran, un par analyse du REGISTRE, depuis un style stocké quelconque (ou
 * `undefined` : les défauts). Le résolveur rend des objets neufs : la mutation locale (setState)
 * ne partage jamais la référence figée de `DEFAULT_CHOROPLETH_CONFIG`.
 */
const rowsDepuisStyle = (stocke: unknown): ChoroplethRow[] => {
  const style = resolveChoroplethStyle(stocke)
  return CHOROPLETH_ANALYSES.map((a) => ({ metric: a.id, ...style[a.id] }))
}
const CHOROPLETH_DEFAULTS: ChoroplethRow[] = rowsDepuisStyle(undefined)

/**
 * Le brouillon de `choropleth_style` : les lignes par analyse ET l'épaisseur des contours (story
 * backlog-admin-26), un champ racine de la même clé. Changer le seul facteur est donc une
 * modification du style (règle de la story 13c), et le remettre à « Normal » rend l'état lu.
 */
type BrouillonStyle = { lignes: ChoroplethRow[]; facteur: FacteurContour }
const brouillonDepuisStyle = (stocke: unknown): BrouillonStyle => ({
  lignes: rowsDepuisStyle(stocke),
  facteur: resolveOutlineWidthFactor(stocke),
})

/**
 * Libellé court d'une analyse pour cet écran — lu dans le REGISTRE (story
 * backlog-choroplethe-analyses-generiques), plus dans une table locale.
 *
 * ⚠️ Repli sur l'ID BRUT et non sur la première analyse : une analyse sans libellé doit
 * s'afficher sous son vrai nom technique. La faire passer pour « Observations »
 * donnerait à l'admin deux éditeurs d'apparence identique — et un réglage perdu.
 * (Depuis `backlog-admin-05`, les éditeurs suivent le registre : une ligne orpheline de la
 * table legacy n'en produit plus, le schéma `.strict()` de la clé la refuserait.)
 */
const labelAnalyse = (metric: string) =>
  CHOROPLETH_ANALYSES.find((a) => a.id === metric)?.legendTitle ?? metric

// Story backlog-choropleth-b (AC14) — la policy « profondeur max » (radio scalaire)
// devient un ENSEMBLE de dimensions autorisées (cases à cocher). Ordre = du plus
// général au plus fin (CHOROPLETH_DIMS). Le shim traduit toute valeur legacy en lecture.
const ALLOWED_RANK_OPTIONS: { value: ChoroplethDim; label: string }[] = [
  { value: 'groupe',  label: "Groupe d'espèces" },
  { value: 'regne',   label: 'Règne' },
  { value: 'phylum',  label: 'Embranchement' },
  { value: 'classe',  label: 'Classe' },
  { value: 'ordre',   label: 'Ordre' },
  { value: 'famille', label: 'Famille' },
  { value: 'espece',  label: 'Espèce' },
]
/** `choropleth_ui` tel que l'écran l'écrit (le shim `max_filter_level` reste en lecture seule). */
interface ReglageNiveaux {
  allowed_ranks: ChoroplethDim[]
}

/**
 * Le défaut de la carte d'accueil tel que l'écran le manipule (filtre complet, avec son `id`).
 *
 * ⛔ `null` = clé ABSENTE, et ce n'est PAS `{ metric: 'obs', filtre: null }` : absente, la carte
 * de l'accueil s'ouvre sans couleur (instance vierge, AC7 de la story choropleth-d) ; présente, elle
 * se colore dès l'arrivée (auto-activation). L'ancien bouton « Enregistrer le défaut » écrivait la
 * seconde sans geste ; avec la barre, c'est le choix d'une analyse qui l'écrit (précédent :
 * `default_world` de la story backlog-admin-13b).
 */
interface ReglageDefaut {
  metric: ChoroplethMetric
  filtre: ChoroplethFiltre | null
}

/** La curation des palettes : `null` = aucune curation (défaut ADR-05), `[]` = aucun sélecteur. */
const rampesDe = (stocke: LayersConfig): string[] | null => resolveAllowedRampIds(stocke)
const rampesStockees = (rampes: string[] | null): LayersConfig['ramps'] => (rampes === null ? {} : { allowed: rampes })

/**
 * Comment les clés du brouillon partent dans le lot (story backlog-admin-13c), aux valeurs que les
 * deux anciens boutons écrivaient (AC9).
 */
const VERS_LOT: Readonly<Record<string, VersLot>> = {
  // ⚠️ COMPACTÉ, jamais la sortie du résolveur telle quelle (méta-patron 6) : une rampe de
  // bibliothèque voyage par son identifiant, ce qui tient le lien du bac à sable sous son budget
  // (AC3 de 05), et une ligne orpheline est écartée au lieu de faire rejeter le POST.
  // ⚠️ Le facteur passe par `compacterStyle`, qui l'omet à 1 : une instance qui n'y touche pas
  // garde une ligne identique.
  choropleth_style: (_reference, brouillon) => {
    const { lignes, facteur } = brouillon as BrouillonStyle
    return [
      {
        key: 'choropleth_style',
        data: compacterStyle(Object.fromEntries(lignes.map((r) => [r.metric, r])), facteur),
      },
    ]
  },
  // ⚠️ La clé ENTIÈRE (le POST la remplace), bâtie sur le dernier état PERSISTÉ : cette page n'écrit
  // que `ramps`, jamais la composition du panneau « Couches » (page « Cartes »). `null` ⇒ `{}` :
  // « aucune curation », pas « zéro palette ».
  layers_config: (_reference, brouillon) => {
    const stocke = brouillon as LayersConfig
    return [{ key: 'layers_config', data: { ...stocke, ramps: rampesStockees(rampesDe(stocke)) } }]
  },
  // Le filtre stocké est un IDENTIFIANT (D6) : `{rang, valeur, label}` où valeur = `String(id)`.
  choropleth_default: (_reference, brouillon) => {
    const { metric, filtre } = brouillon as ReglageDefaut
    return [
      {
        key: 'choropleth_default',
        data: { metric, filtre: filtre ? { rang: filtre.rang, valeur: String(filtre.id), label: filtre.label } : null },
      },
    ]
  },
  // Story `backlog-territoires-6` : la valeur entière (le schéma exige les trois champs).
  seuil_emprise: (_reference, brouillon) => [{ key: 'seuil_emprise', data: brouillon as SeuilEmprise }],
  // Story `backlog-zones-vides-1-reglage` : la valeur entière (le schéma exige `mode`).
  zones_affichees: (_reference, brouillon) => [{ key: 'zones_affichees', data: brouillon as ZonesAffichees }],
}

/** Ce que la page serveur lit pour la carte « Zones montrées autour du territoire ». */
export interface ReglageZonesMontrees {
  /** Valeur STOCKÉE brute, `null` si la clé n'a jamais été écrite. */
  stocke: unknown
  /** Jeton de version ; `undefined` quand la base n'a pas répondu (rien à contrôler au lot). */
  version: string | null | undefined
  modifieLe: string | null
  emprise: { publiee: boolean; partsCalculees: boolean }
  types: TypeZones[]
}

/** Ce que la page serveur lit pour la carte « Zones sans observation ». */
export interface ReglageZonesSansObservation {
  /** Valeur STOCKÉE brute, `null` si la clé n'a jamais été écrite. */
  stocke: unknown
  /** Jeton de version ; `undefined` quand la base n'a pas répondu (rien à contrôler au lot). */
  version: string | null | undefined
  modifieLe: string | null
  emprisePubliee: boolean
  sansEffet: boolean
}

/** Le brouillon depuis la valeur stockée : l'assainisseur, jamais le résolveur (méta-patron 6). */
const brouillonZonesSansObservation = (stocke: unknown): ZonesAffichees => ({ ...ZONES_AFFICHEES_DEFAUT, ...sanitizeStoredZonesAffichees(stocke) })

/** Le brouillon depuis la valeur stockée : l'assainisseur, jamais le résolveur (méta-patron 6). */
const brouillonZonesMontrees = (stocke: unknown): SeuilEmprise => ({ ...SEUIL_EMPRISE_DEFAUT, ...sanitizeStoredSeuilEmprise(stocke) })

export function CarteAccueilPanel({
  previewDisponible = false,
  zonesMontrees = null,
  zonesSansObservation = null,
}: {
  previewDisponible?: boolean
  zonesMontrees?: ReglageZonesMontrees | null
  zonesSansObservation?: ReglageZonesSansObservation | null
}) {
  const { sandbox } = useAdminConfig()
  const [dates, setDates] = useState<Record<string, string | null>>({})

  const draft = useAdminDraft({
    versLot: VERS_LOT,
    apresSucces: (res: ResultatLot, envoyes) => {
      setDates((prev) => {
        const suivant = { ...prev }
        for (const cle of Object.keys(envoyes)) {
          const ecrit = formaterModifieLe(res.updated_at?.[cle])
          if (ecrit) suivant[cle] = ecrit
        }
        return suivant
      })
    },
  })
  const { charger } = draft

  const { data, isLoading: loading, error } = useAbortableLoad(
    async (signal) => {
      const adminConfig = await loadAdminConfig(signal)
      // Story backlog-admin-05 (AC6) : la valeur STOCKÉE de `choropleth_style` fait foi. Clé
      // ABSENTE (instance non migrée) ⇒ on affiche le style que le visiteur reçoit, c'est-à-dire
      // la table legacy traduite par le shim SERVEUR, servie par `/api/choropleth-ui` et lue NON
      // décorée (rideau R4). ⛔ Pas de seconde traduction côté client : le shim vit derrière le
      // résolveur, une seule fois.
      // ⚠️ Afficher les défauts ici serait le piège : l'admin d'un tenant au style réglé verrait
      // les couleurs du produit, et son premier « Enregistrer » les publierait à la place des
      // siennes.
      let styleStocke: unknown = adminConfig.config.choropleth_style
      let styleIllisible = false
      if (styleStocke === undefined) {
        try {
          styleStocke = await loadStyleCartePublie(signal)
        } catch (e) {
          if (e instanceof Error && e.name === 'AbortError') throw e
          // Repli d'AFFICHAGE sur les défauts, écran intact. ⛔ Mais un style modifié ne peut pas
          // être enregistré : il publierait ces défauts par-dessus le style du tenant, et la clé
          // créée tuerait le shim pour de bon.
          styleIllisible = true
        }
      }
      return { adminConfig, styleStocke, styleIllisible }
    },
    [],
  )
  const loadError = error !== null
  // ⚠️ Hors bac à sable seulement : là-bas aucune écriture n'atteint la base (tout part dans le
  // lien), donc rien ne peut masquer le style du tenant, et l'instance de démonstration tourne
  // parfois sans table lisible. Y bloquer la barre couperait le geste sans rien protéger.
  const styleIllisible = !sandbox && (data?.styleIllisible ?? false)

  useEffect(() => {
    if (!data) return
    const { adminConfig } = data
    const { config } = adminConfig
    // Style COMPLET par analyse, par le résolveur unique (repli champ par champ sur le défaut) :
    // l'éditeur reçoit toujours une rampe éditable, jamais du `[]` ni du null.
    // Clé absente : le style publié (shim) ne porte aucune épaisseur, le résolveur rend 1.
    charger('choropleth_style', brouillonDepuisStyle(data.styleStocke), versionLue(adminConfig, 'choropleth_style'))
    // Policy singleton via `admin_config['choropleth_ui']`. On affiche la valeur RÉSOLUE
    // (allowed_ranks | shim max_filter_level legacy | défaut all-dims) : un tenant legacy voit ses
    // cases pré-cochées par le shim, sans migration DB (D1).
    charger(
      'choropleth_ui',
      { allowed_ranks: resolveAllowedRanks(config.choropleth_ui) } satisfies ReglageNiveaux,
      versionLue(adminConfig, 'choropleth_ui'),
    )
    // ⚠️ Dernière valeur PERSISTÉE de `layers_config`, brute (`sanitizeStoredLayers`, jamais le
    // résolveur, qui figerait `blocks` en base au premier enregistrement).
    charger('layers_config', sanitizeStoredLayers(config.layers_config), versionLue(adminConfig, 'layers_config'))
    // Défaut choroplèthe accueil (story -d) — résolu (deep-merge + filtre validé). Absent (vierge)
    // ⇒ null ⇒ prefill statu quo (obs, sans filtre).
    const def = resolveChoroplethDefault(config.choropleth_default)
    charger(
      'choropleth_default',
      def === null ? null : ({ metric: def.metric, filtre: def.filtre } satisfies ReglageDefaut),
      versionLue(adminConfig, 'choropleth_default'),
    )
    setDates({
      choropleth_style: adminConfig.updatedAt['choropleth_style'] ?? null,
      choropleth_ui: adminConfig.updatedAt['choropleth_ui'] ?? null,
      layers_config: adminConfig.updatedAt['layers_config'] ?? null,
      choropleth_default: adminConfig.updatedAt['choropleth_default'] ?? null,
    })
  }, [data, charger])

  // Story `backlog-territoires-6` : clé server-only, lue par la page serveur.
  useEffect(() => {
    if (!zonesMontrees) return
    charger('seuil_emprise', brouillonZonesMontrees(zonesMontrees.stocke), zonesMontrees.version)
    setDates((prev) => ({ ...prev, seuil_emprise: zonesMontrees.modifieLe }))
  }, [charger, zonesMontrees])

  // Story `backlog-zones-vides-1-reglage` : clé server-only, lue par la page serveur.
  useEffect(() => {
    if (!zonesSansObservation) return
    charger('zones_affichees', brouillonZonesSansObservation(zonesSansObservation.stocke), zonesSansObservation.version)
    setDates((prev) => ({ ...prev, zones_affichees: zonesSansObservation.modifieLe }))
  }, [charger, zonesSansObservation])

  const brouillonStyle = draft.valeur<BrouillonStyle>('choropleth_style')
  // Story backlog-admin-28 (AC5) : quand un contour « suit le thème », l'aperçu trace la couleur du
  // thème DU TENANT, lue dans la config chargée, pas le vert du produit.
  const couleursTheme = couleursContourTheme(data?.adminConfig.config.theme)
  const choroplethRows = brouillonStyle?.lignes
  const niveaux = draft.valeur<ReglageNiveaux>('choropleth_ui')
  const layersStockes = draft.valeur<LayersConfig>('layers_config')
  const layersReference = draft.reference<LayersConfig>('layers_config')
  const defaut = draft.valeur<ReglageDefaut | null>('choropleth_default')
  const seuilEmprise = draft.valeur<SeuilEmprise>('seuil_emprise')
  const zonesAffichees = draft.valeur<ZonesAffichees>('zones_affichees')

  if (loading || (data && choroplethRows === undefined)) return <ChargementAdmin hauteurs={['h-64', 'h-32']} />

  if (loadError || !brouillonStyle || !choroplethRows || !niveaux || !layersStockes || defaut === undefined) return <ErreurChargementAdmin />

  const allowedRanks = niveaux.allowed_ranks
  const rampsAllowed = rampesDe(layersStockes)
  /**
   * Le filtre taxonomique est-il RÉELLEMENT exposé au visiteur ? Lu sur la composition PERSISTÉE du
   * panneau « Couches » (la référence) : elle se règle sur la page « Cartes », cet écran ne la voit
   * que publiée.
   *
   * ⚠️ Prédicat du noyau (`isLayerBlockVisible`), jamais `blocks.includes('choropleth_filters')` :
   * la façon la plus courante de masquer le filtre est de décocher son PARENT `choropleth`, ce qui
   * laisse l'enfant coché (ADR-05 — le gate est au rendu). Gouverne l'avertissement ET le grisage de
   * « Niveaux de filtre autorisés » (ADR-04). Grisée ≠ effacée : les valeurs restent postées.
   */
  const filtreTaxoExpose = isLayerBlockVisible(resolveLayersConfig(layersReference ?? {}), 'choropleth_filters')

  // Patch le STYLE d'une analyse depuis l'éditeur (E2) : merge le draft ET re-dérive
  // color_start/end de la rampe (legacy synchro — jamais laissés diverger, cf. les swatches
  // du bloc « défaut »). Le recalcul FAIT FOI côté serveur aussi (route Zod), ici c'est pour
  // l'affichage immédiat.
  const updateChoroplethStyle = (metric: string, styleDraft: ChoroplethStyleDraft) => {
    draft.modifier<BrouillonStyle>('choropleth_style', (prev) => ({
      ...prev,
      lignes: prev.lignes.map((r) =>
        r.metric === metric
          ? { ...r, ...styleDraft, color_start: styleDraft.ramp[0], color_end: styleDraft.ramp[styleDraft.ramp.length - 1] }
          : r,
      ),
    }))
  }

  /** L'épaisseur des contours, commune à toutes les analyses (story backlog-admin-26). */
  const modifierEpaisseur = (facteur: FacteurContour) =>
    draft.modifier<BrouillonStyle>('choropleth_style', (prev) => ({ ...prev, facteur }))

  /** La curation des palettes : une valeur revenue à celle de la référence rend la référence exacte. */
  const modifierRampes = (rampes: string[] | null) => {
    draft.modifier<LayersConfig>('layers_config', (prev) => {
      const reference = layersReference ?? {}
      if (egalProfond(rampes, rampesDe(reference))) return reference
      return { ...prev, ramps: rampesStockees(rampes) }
    })
  }

  /** Choisir une analyse ou un filtre CONFIGURE le défaut : depuis l'absence, on part d'`obs` sans filtre. */
  const poserDefaut = (patch: Partial<ReglageDefaut>) =>
    draft.modifier<ReglageDefaut | null>('choropleth_default', (prev) => ({
      ...(prev ?? { metric: 'obs', filtre: null }),
      ...patch,
    }))

  // AC6 (D7) — garde-fou de cohérence : un défaut plus PROFOND que la policy `allowed_ranks`
  // (typiquement : filtre à l'espèce alors que la policy s'arrête à l'ordre) ne doit jamais être
  // un état incohérent silencieux — les visiteurs ne pourraient pas le reproduire. Avertissement
  // explicite, jamais un blocage (l'admin peut vouloir régler l'un puis l'autre).
  const defaultMetric = defaut?.metric ?? null
  const defaultFiltre = defaut?.filtre ?? null
  const defaultExceedsPolicy = defaultFiltre !== null && !allowedRanks.includes(defaultFiltre.rang)

  const rampeDe = (metric: string) =>
    choroplethRows.find((r) => r.metric === metric) ??
    CHOROPLETH_DEFAULTS.find((r) => r.metric === metric) ??
    CHOROPLETH_DEFAULTS[0]

  return (
    <>
      {/* Section — Style de la carte (story backlog-choropleth-e, AC1) */}
      <AdminCard
        titre="Style de la carte"
        icone={Palette}
        modifieLe={dates.choropleth_style}
        description="Épaisseur des contours, valable pour toutes les cartes de l’observatoire (pages territoire, images exportées et fiches comprises), puis rampe de couleurs, opacité et couleur du contour pour chacune de vos analyses : la carte d’accueil porte l’identité visuelle de votre territoire."
      >
        {styleIllisible && (
          <AdminNotice ton="erreur" annonce>
            Le style publié de votre carte n&apos;a pas pu être lu : les couleurs ci-dessous sont
            celles du produit. Rechargez la page avant d&apos;enregistrer le style.
          </AdminNotice>
        )}

        {/* Story backlog-admin-26 (AC8) : l'épaisseur des contours, UN réglage pour toute la carte,
            pleine largeur, au-dessus des éditeurs par analyse. */}
        <div className="mb-4">
          <EpaisseurContourControl value={brouillonStyle.facteur} onChange={modifierEpaisseur} />
        </div>

        {/* Un éditeur par analyse (E3+E4+E5+E7) — un composant, deux blocs jumeaux.
            admin-ui-exempt: grille INTERNE à une carte (deux éditeurs de rampe), pas une grille de page. */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {choroplethRows.map((row) => (
            <ChoroplethStyleEditor
              key={row.metric}
              label={labelAnalyse(row.metric)}
              value={{
                ramp: row.ramp,
                fill_opacity: row.fill_opacity,
                outline_color_light: row.outline_color_light,
                outline_color_dark: row.outline_color_dark,
              }}
              outlineWidthFactor={brouillonStyle.facteur}
              couleursTheme={couleursTheme}
              onChange={(d) => updateChoroplethStyle(row.metric, d)}
            />
          ))}
        </div>
      </AdminCard>

      {/* Niveaux de filtre taxonomique autorisés (cases à cocher, story backlog-choropleth-b AC14)
          ⚠️ GRISÉ quand le filtre n'est pas exposé au visiteur — ADR-04 le demande verbatim
          (« l'écran admin grise simplement cette section, sinon on règle une policy
          invisible »). Le prédicat lit la composition PERSISTÉE du panneau « Couches », réglée
          sur la page « Cartes ». Grisée ≠ effacée : les valeurs restent cochées et sont
          encore postées, exactement comme les blocs enfants (ADR-05). */}
      <AdminCard
        titre="Niveaux de filtre taxonomique"
        icone={Filter}
        modifieLe={dates.choropleth_ui}
        description="Dimensions par lesquelles le visiteur peut filtrer le choroplèthe, en parcours (groupes du vivant) comme en recherche. Décocher un niveau le retire des deux."
      >
        {!filtreTaxoExpose && (
          <AdminNotice ton="avertissement">
            Le bloc «&nbsp;Filtre taxonomique&nbsp;» n&apos;est pas exposé par le panneau
            «&nbsp;Couches&nbsp;»&nbsp;: ces niveaux ne s&apos;appliquent à aucune surface
            visible. Vos valeurs sont conservées. Le panneau se règle sur la page{' '}
            <Link href="/admin/carte" className="font-medium underline">Cartes</Link>.
          </AdminNotice>
        )}
        <fieldset disabled={!filtreTaxoExpose} className={`space-y-2 ${filtreTaxoExpose ? '' : 'opacity-40'}`}>
          {/* Nom accessible du groupe : celui de la carte. */}
          <legend className="sr-only">Niveaux de filtre taxonomique autorisés</legend>
          <div className="flex flex-col gap-2">
            {ALLOWED_RANK_OPTIONS.map((opt) => {
              const checked = allowedRanks.includes(opt.value)
              return (
                <label key={opt.value} className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    value={opt.value}
                    checked={checked}
                    onChange={() =>
                      draft.modifier<ReglageNiveaux>('choropleth_ui', (prev) => ({
                        allowed_ranks: checked
                          ? prev.allowed_ranks.filter((r) => r !== opt.value)
                          : // Réordonne selon CHOROPLETH_DIMS pour un affichage stable.
                            CHOROPLETH_DIMS.filter((d) => d === opt.value || prev.allowed_ranks.includes(d)),
                      }))
                    }
                    className="w-4 h-4"
                  />
                  <span className="text-sm text-(--admin-text)">{opt.label}</span>
                </label>
              )
            })}
          </div>
        </fieldset>
      </AdminCard>

      {/* Palettes proposées au visiteur (T5 / ADR-04) — avertissement sans blocage. La carte écrit
          `layers_config`, dont elle ne change que `ramps`. */}
      <AdminCard
        titre="Palettes proposées au visiteur"
        icone={SwatchBook}
        modifieLe={dates.layers_config}
        // ⚠️ Ne PAS réintroduire « ni l'opacité » dans cette phrase (revue de code) : le curseur
        // d'opacité EST rendu au visiteur, juste sous cette galerie (`ChoroplethControls`).
        description="Le visiteur peut changer la palette de la carte pour l’adapter à sa vision (daltonisme, impression, confort). Il ne peut modifier ni les contours, ni le nombre de classes, cela reste vos réglages."
      >
        <RampCurationEditor value={rampsAllowed} onChange={modifierRampes} />
      </AdminCard>

      {/* Section — Choroplèthe par défaut (story backlog-choropleth-d) */}
      <AdminCard
        titre="Choroplèthe par défaut"
        icone={Sparkles}
        modifieLe={dates.choropleth_default}
        description="Quelle analyse la carte d’accueil ouvre par défaut, pour les visiteurs. La carte se colore dès l’arrivée sur cette métrique et ce filtre, le visiteur revient à « tout » d’un clic."
      >
        {/* Métrique (obs / espèces) — swatch de rampe pour repère visuel */}
        <div className="grid grid-cols-2 gap-3">
          {/* ⚠️ Itère le REGISTRE des analyses (story backlog-choroplethe-analyses-generiques),
              plus un tuple `['obs','species']` avec icône et libellé codés en dur : une
              troisième analyse s'affichait ici sous l'icône ET le nom de la deuxième —
              l'admin aurait réglé le défaut d'une analyse en croyant régler l'autre. */}
          {analysesTriees().map((analyse) => {
            const metric = analyse.id
            const selected = defaultMetric === metric
            const ramp = rampeDe(metric)
            const Icon = analyse.icon
            return (
              <button
                key={metric}
                type="button"
                onClick={() => poserDefaut({ metric })}
                aria-pressed={selected}
                className={`rounded-xl p-3 text-left transition-colors border ${
                  selected ? 'voile-accent border-transparent' : 'border-white/10 bg-white/5 hover:bg-white/10'
                }`}
                // Carte cochée : contour à l'encre d'accent et voile d'accent (`.voile-accent`), comme
                // tous les contrôles actifs de l'admin.
                style={selected ? { boxShadow: 'inset 0 0 0 2px var(--color-accent-ink)' } : undefined}
              >
                <div className="flex items-center gap-2 mb-2">
                  {/* `color` et non `style` : le registre type ses icônes sur le contrat
                      MINIMAL `{size, color}` (c'est ce qui le rend injectable en test). */}
                  <Icon size={15} color="var(--color-accent-ink)" />
                  <span className="text-sm text-(--admin-text)">{analyse.label}</span>
                </div>
                <div className="h-3 rounded-full" style={{ background: `linear-gradient(to right, ${ramp.color_start}, ${ramp.color_end})` }} />
              </button>
            )
          })}
        </div>

        {/* Filtre taxonomique optionnel — le MÊME sélecteur que le front (story B), en mode
            contrôlé (AC1). Scope de découverte : communes (`com`). `allowedRanks` = la policy
            réglée plus haut (les deux vivent dans cet écran). */}
        <div className="rounded-xl bg-white/5 p-4 border border-white/10">
          <ChoroplethTaxoSearch
            value={defaultFiltre}
            onChange={(filtre) => poserDefaut({ filtre })}
            allowedRanks={allowedRanks}
            territoireType="com"
          />
        </div>

        {/* AC6 (D7) — avertissement de cohérence : défaut plus profond que la policy */}
        {defaultExceedsPolicy && (
          <AdminNotice ton="avertissement" annonce>
            Le filtre par défaut ({defaultFiltre && <NomTaxonAdmin nom={nomAffichableFiltreChoroplethe(defaultFiltre)} />}) porte sur un niveau qui n&apos;est PAS
            dans les «&nbsp;Niveaux de filtre autorisés&nbsp;» ci-dessus : les visiteurs ne
            pourront pas le reproduire ni l&apos;affiner. Autorisez ce niveau, ou choisissez un
            filtre par défaut moins profond.
          </AdminNotice>
        )}

        {/* AC5 — Aperçu : se repeint pendant le réglage (métrique + filtre), l'admin ne devine pas */}
        <div className="rounded-xl bg-white/5 p-4 border border-white/10 space-y-2">
          <h3 className="text-xs font-semibold text-(--admin-text) uppercase tracking-wide">Aperçu visiteur</h3>
          {defaultMetric === null ? (
            <p className="text-sm text-(--admin-text)">
              Aucune analyse n&apos;est ouverte par défaut : la carte de l&apos;accueil s&apos;ouvre
              sans couleur. Choisissez une analyse pour qu&apos;elle se colore dès l&apos;arrivée.
            </p>
          ) : (
            <>
              <p className="text-sm text-(--admin-text)">
                À l&apos;ouverture, la carte se colore sur{' '}
                <span className="font-semibold">{`le ${getAnalyse(defaultMetric).label.toLowerCase()}`}</span>
                {defaultFiltre ? (
                  <>
                    {' '}filtré sur{' '}
                    <span
                      className="inline-flex items-center gap-1 text-xs rounded-full px-2 py-0.5 text-(--color-on-accent) align-middle"
                      style={{ background: 'var(--color-accent)' }}
                    >
                      {/* « Oiseaux (Aves) », recalculé depuis l'id (backlog-noms-fr-4, D-N13). */}
                      <NomTaxonAdmin nom={nomAffichableFiltreChoroplethe(defaultFiltre)} />
                    </span>
                  </>
                ) : (
                  <>, <span className="font-semibold">tous les groupes</span></>
                )}
                .
              </p>
              {/* Légende de rampe (repeinte live) : clair = faible, foncé = élevé */}
              <div
                className="h-4 rounded-full"
                style={{ background: `linear-gradient(to right, ${rampeDe(defaultMetric).color_start}, ${rampeDe(defaultMetric).color_end})` }}
              />
              <div className="flex justify-between text-[10px] text-(--admin-text-muted)">
                <span>faible</span>
                <span>élevé</span>
              </div>
            </>
          )}
        </div>
      </AdminCard>

      {/* Story `backlog-territoires-6` (AC8, AC9) : quelles zones l'accueil montre autour du territoire. */}
      {zonesMontrees && seuilEmprise && (
        <ZonesMontreesCard
          valeur={seuilEmprise}
          modifier={(suivant) => draft.modifier<SeuilEmprise>('seuil_emprise', suivant)}
          emprise={zonesMontrees.emprise}
          types={zonesMontrees.types}
          modifieLe={dates.seuil_emprise}
          modifiee={draft.clesModifiees.includes('seuil_emprise')}
        />
      )}

      {/* Story `backlog-zones-vides-1-reglage` (AC4) : l'accueil montre-t-il aussi les zones sans observation. */}
      {zonesSansObservation && zonesAffichees && (
        <ZonesSansObservationCard
          valeur={zonesAffichees}
          modifier={(suivant) => draft.modifier<ZonesAffichees>('zones_affichees', suivant)}
          emprisePubliee={zonesSansObservation.emprisePubliee}
          sansEffet={zonesSansObservation.sansEffet}
          modifieLe={dates.zones_affichees}
          modifiee={draft.clesModifiees.includes('zones_affichees')}
        />
      )}

      {/* Story backlog-admin-13c : la barre remplace « Enregistrer les rampes », « Enregistrer le
          défaut » et leurs toasts. ⚠️ Un style MODIFIÉ alors que le style publié est illisible
          bloque la barre (story backlog-admin-05) : il publierait les couleurs du produit. */}
      <SaveBar
        draft={draft}
        previewDisponible={previewDisponible}
        bloque={
          styleIllisible && draft.clesModifiees.includes('choropleth_style')
            ? 'Le style publié de votre carte n’a pas pu être lu : rechargez la page avant d’enregistrer le style.'
            : null
        }
      />
    </>
  )
}
