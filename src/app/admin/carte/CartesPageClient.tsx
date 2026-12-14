// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Écran admin « Cartes » (groupe Général) : ce qui vaut pour TOUTES les cartes de l'observatoire,
 * accueil, territoires et fiches. Fonds de plan, panneau « Couches », contraintes de navigation.
 *
 * Story backlog-admin-14a (AC9) : le style de la carte choroplèthe et son analyse par défaut sont
 * partis sur « Territoires › Carte d'accueil » (`/admin/territoires/carte-accueil`). `layers_config`
 * est désormais écrit par DEUX pages : celle-ci n'en écrit que la composition du panneau, l'autre
 * que les rampes, chacune à partir du dernier état PERSISTÉ.
 *
 * Story backlog-admin-13c : un brouillon pour les trois clés (`basemaps`, `layers_config`,
 * `map_constraints`), une barre d'enregistrement, un lot. Chaque carte porte la date de la clé
 * qu'elle écrit : l'ancien « Modifié le » d'en-tête ne suivait que `basemaps`.
 */

import { useState, useEffect, useMemo } from 'react'
import dynamic from 'next/dynamic'
// preview-lien-exempt: lien de NAVIGATION ADMIN vers « Carte d'accueil » — l'écran admin lit la
// configuration RÉELLE, jamais un preview (BAS-0, décision 5 ; `avecPreview` refuse `/admin*`).
import Link from 'next/link'
import { Layers, Home, Grid2X2, PanelLeft, Navigation2 } from 'lucide-react'
import type { ResultatLot } from '@/hooks/useAdminConfig'
import { useAdminDraft, type VersLot } from '@/hooks/useAdminDraft'
import { useAbortableLoad } from '@/hooks/useAbortableLoad'
import { SaveBar } from '@/components/admin/SaveBar'
import { AdminNotice } from '@/components/admin/AdminNotice'
import { AdminCard, AdminToggle, ChargementAdmin, ErreurChargementAdmin } from '@/components/admin/kit'
import {
  FONDS_RETIRES,
  PREDEFINED_BASEMAPS,
  clesFondRetirees,
  cleMaptilerSaisie,
  fondServable,
  normaliserCleFond,
  sanitizeStoredBasemaps,
  type CustomBasemap,
} from '@/lib/basemapConfig'
import { MAX_CREDITS_FOND, LONGUEUR_MAX_LIBELLE_CREDIT, hrefCreditValide } from '@/lib/carte/creditsCarte'
import { type LigneCredit, blocageCreditsFonds, creditsAjoutables, fondSansCredit } from '@/lib/carte/creditsSaisie'
import {
  CHOROPLETH_CHILD_BLOCKS,
  LAYER_BLOCK_IDS,
  isCouchesPanelVisible,
  isLayerBlockVisible,
  resolveLayersConfig,
  sanitizeStoredLayers,
  type LayerBlockId,
  type LayersConfig,
} from '@/lib/layersConfig'
import { CHOIX_RELIEF, type ChoixRelief } from '@/lib/terrainSource'
import { MAPTILER_CONFIG } from '@/config/maptiler'
import type { AdminConfig } from '@/lib/adminConfig'
import { egalProfond, versionLue } from '@/lib/adminDraft'
import { formaterModifieLe } from '@/lib/formaterModifieLe'
import { loadAdminConfig } from '@/lib/data/admin'
import { CLASSE_CHAMP, FondsPredefinis } from './FondsPredefinis'

type BasemapsState = AdminConfig['basemaps']
type MapConstraintsState = AdminConfig['map_constraints']

/**
 * Blocs composables du panneau « Couches » (story backlog-couches-composition-admin, T7).
 *
 * ⚠️ Ordre d'AFFICHAGE de cet écran = ordre du registre `LAYER_BLOCK_IDS`. Les deux enfants
 * (`opacity`, `choropleth_filters`) sont indentés SOUS `choropleth` par
 * `CHOROPLETH_CHILD_BLOCKS` — la hiérarchie n'est pas recopiée ici, elle est LUE du noyau
 * pur (ADR-05).
 *
 * ⚠️ Les IDS ne sont plus recopiés (2ᵉ revue adverse) : la liste est DÉRIVÉE de
 * `LAYER_BLOCK_IDS`, et seuls les textes vivent ici, dans une table `satisfies Record<...>`.
 * Un 6ᵉ bloc ajouté au registre et oublié ici ne compile donc PLUS. C'était auparavant une
 * dérive muette de bout en bout — le bloc était coché par le prefill, invisible dans cet
 * écran, non débrayable, et reposté à chaque enregistrement — gardée par une regex sur le
 * source, là où le compilateur pouvait l'interdire.
 */
const LAYER_BLOCK_TEXTS = {
  basemaps: { label: 'Fonds de plan', hint: 'Masqué de toute façon si un seul fond est activé.' },
  terrain3d: { label: 'Relief', hint: 'Dépend de la source du relief réglée plus bas, pas du fond de plan. Masqué sans source. Les sources 3D alourdissent les tuiles (× 1,5 à × 2,3).' },
  buildings3d: { label: 'Bâtiments 3D', hint: 'L\'interrupteur, pas son état initial (réglé plus bas).' },
  choropleth: { label: 'Choroplèthe', hint: 'Le choix de l\'analyse cartographiée, et sa palette.' },
  opacity: { label: 'Opacité', hint: 'Curseur de lisibilité, sous l\'analyse active.' },
  choropleth_filters: { label: 'Filtre taxonomique', hint: 'Recherche d\'un taxon pour restreindre l\'analyse.' },
} as const satisfies Record<LayerBlockId, { label: string; hint: string }>

const LAYER_BLOCK_OPTIONS: { value: LayerBlockId; label: string; hint: string }[] =
  LAYER_BLOCK_IDS.map((value) => ({ value, ...LAYER_BLOCK_TEXTS[value] }))

// Story backlog-carte-credits-2 (AC9) : MapLibre touche `window`, l'aperçu ne se rend qu'au client.
const ApercuFondCarte = dynamic(() => import('@/components/admin/ApercuFondCarte'), { ssr: false })

const DEFAULT_MAP_CONSTRAINTS: MapConstraintsState = {
  max_bounds_enabled: true,
  max_bounds: [[-6.5, 40.5], [12.5, 52.0]],
  min_zoom_accueil: 4,
  max_zoom: 18,
  obs_dezoom_levels: 2,
}

// Même défaut d'usine que `DEFAULT_ADMIN_CONFIG.basemaps` (story backlog-fonds-libres-4).
const DEFAULT_BASEMAPS: BasemapsState = {
  predefined: ['positron'],
  dark_basemaps: ['satellite'],
  custom: [],
  api_keys: {},
  labels: {},
  default: 'positron',
}

/**
 * Les mentions d'un fond custom (story backlog-carte-credits-2, AC6) : une ligne « Mention » et
 * « Lien (facultatif) », puis « + Ajouter une mention » jusqu'à trois. Sert au formulaire d'ajout
 * comme à chaque fond existant. Un lien saisi qui ne commence pas par https:// est signalé sous la
 * ligne ; le blocage de l'enregistrement est décidé ailleurs (`blocageCreditsFonds`).
 */
function ChampsCredits({
  lignes,
  onChange,
  fond,
}: {
  lignes: readonly LigneCredit[]
  onChange: (lignes: LigneCredit[]) => void
  /** Le nom du fond, pour les libellés accessibles. */
  fond: string
}) {
  const affichees = lignes.length > 0 ? lignes : [{ label: '' }]
  const poser = (i: number, ligne: LigneCredit) => onChange(affichees.map((l, j) => (j === i ? ligne : l)))
  return (
    <div className="space-y-2">
      {affichees.map((l, i) => {
        const lienInvalide = (l.href ?? '') !== '' && !hrefCreditValide(l.href)
        return (
          <div key={i} className="space-y-1">
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Mention (ex : © OpenStreetMap contributors)"
                aria-label={`Mention ${i + 1} du fond ${fond}`}
                maxLength={LONGUEUR_MAX_LIBELLE_CREDIT}
                value={l.label}
                onChange={(e) => poser(i, { ...l, label: e.target.value })}
                className={CLASSE_CHAMP}
              />
              <input
                type="url"
                placeholder="Lien (facultatif)"
                aria-label={`Lien de la mention ${i + 1} du fond ${fond}`}
                aria-invalid={lienInvalide || undefined}
                value={l.href ?? ''}
                onChange={(e) => {
                  const href = e.target.value.trim()
                  poser(i, href ? { label: l.label, href } : { label: l.label })
                }}
                className={CLASSE_CHAMP}
              />
              {affichees.length > 1 && (
                <button
                  type="button"
                  onClick={() => onChange(affichees.filter((_, j) => j !== i))}
                  aria-label={`Retirer la mention ${i + 1} du fond ${fond}`}
                  className="shrink-0 text-xs text-(--admin-danger) hover:underline"
                >
                  Retirer
                </button>
              )}
            </div>
            {lienInvalide && <p className="text-xs text-(--admin-danger)">Le lien doit commencer par https://.</p>}
          </div>
        )
      })}
      {affichees.length < MAX_CREDITS_FOND && (
        <button
          type="button"
          onClick={() => onChange([...affichees, { label: '' }])}
          className="text-xs text-(--admin-text) hover:underline"
        >
          + Ajouter une mention
        </button>
      )}
    </div>
  )
}

/** La composition du panneau « Couches », telle que l'écran l'affiche (valeur RÉSOLUE). */
interface Composition {
  enabled: boolean
  blocks: LayerBlockId[]
  defaults: { buildings3d: boolean; terrain3d: boolean }
}

/**
 * Les textes du choix de la source d'altitude (story backlog-fonds-libres-8, AC6). L'ordre est celui
 * de `CHOIX_RELIEF` ; un choix ajouté au catalogue et oublié ici ne compile pas.
 */
const TEXTES_RELIEF = {
  aucune: { label: 'Aucune', aide: () => 'Pas de relief sur la carte.' },
  mapterhorn: { label: 'Mapterhorn', aide: () => 'Libre, sans compte. Service bénévole, sans garantie de disponibilité.' },
  // Story backlog-fonds-libres-9 : une image d'ombrage de l'IGN, à plat ; « France seule » (D-F3).
  'ign-estompage': { label: 'Estompage IGN', aide: () => 'Relief ombré à plat, sans incliner la vue. France seule. Libre, sans compte.' },
  maptiler: {
    label: 'MapTiler',
    aide: (cle: boolean) => (cle ? 'Service commercial, avec votre clé MapTiler.' : 'Clé MapTiler requise.'),
  },
} as const satisfies Record<ChoixRelief, { label: string; aide: (cle: boolean) => string }>

/** « A », « A et B », « A, B et C ». */
const enumerer = (noms: readonly string[]) =>
  noms.length <= 1 ? (noms[0] ?? '') : `${noms.slice(0, -1).join(', ')} et ${noms[noms.length - 1]}`

/**
 * Ce que cette page édite dans `layers_config` : la composition résolue, et le choix STOCKÉ de la
 * source d'altitude (`null` : rien de stocké). La comparaison à la référence porte sur les deux,
 * sinon un aller-retour sur la composition effacerait en silence un changement de source.
 */
const editee = (stocke: LayersConfig) => ({ ...composition(stocke), relief: stocke.relief ?? null })

const composition = (stocke: LayersConfig): Composition => {
  const r = resolveLayersConfig(stocke)
  return { enabled: r.enabled, blocks: r.blocks, defaults: { buildings3d: r.defaults.buildings3d, terrain3d: r.defaults.terrain3d } }
}

/**
 * Comment les clés du brouillon partent dans le lot (story backlog-admin-13c).
 *
 * ⚠️ `layers_config` est écrit par deux pages, et le POST **remplace la clé entière**. Le
 * brouillon part donc du dernier état PERSISTÉ (assaini), et cette page n'y écrase QUE ses champs
 * (story backlog-admin-14a, AC9) : un payload partiel effacerait les rampes de « Carte d'accueil ».
 * ⚠️ **Les champs de la composition partent RÉSOLUS et tous ensemble**, comme l'ancien bouton
 * « Enregistrer le panneau » : `enabled`, `blocks` et **les DEUX défauts** (story
 * `backlog-carte-terrain-3d`, le patch écrase `defaults` en entier ; n'en écrire qu'un effacerait
 * l'autre). Le brouillon, lui, ne garde que les champs touchés : un geste compte pour un.
 */
const VERS_LOT: Readonly<Record<string, VersLot>> = {
  layers_config: (_reference, brouillon) => {
    const stocke = brouillon as LayersConfig
    return [{ key: 'layers_config', data: { ...stocke, ...composition(stocke) } }]
  },
}

export function CartesPageClient({ previewDisponible = false }: { previewDisponible?: boolean }) {
  const [dates, setDates] = useState<Record<string, string | null>>({})

  const draft = useAdminDraft({
    versLot: VERS_LOT,
    apresSucces: (res: ResultatLot, envoyes) => {
      // Les fonds retirés sont écartés dès que `basemaps` part : l'avertissement n'a plus d'objet.
      if ('basemaps' in envoyes) setFondsRetires([])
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
  const { charger, modifier } = draft
  // Story backlog-carte-credits-1 (AC3) : les fonds retirés du catalogue que la config stockée
  // porte encore. Signalés, et écartés au prochain enregistrement.
  const [fondsRetires, setFondsRetires] = useState<string[]>([])

  // Formulaire d'ajout de fond personnalisé : une saisie, pas un réglage (rien au brouillon avant « Ajouter »).
  const [newCustomName, setNewCustomName] = useState('')
  const [newCustomUrl, setNewCustomUrl] = useState('')
  const [newCustomDark, setNewCustomDark] = useState(false)
  const [newCustomCredits, setNewCustomCredits] = useState<LigneCredit[]>([{ label: '' }])
  // Story backlog-carte-credits-2 (AC6) : sans au moins une mention valide, « Ajouter » reste inactif.
  const creditsNouveauFond = useMemo(() => creditsAjoutables(newCustomCredits), [newCustomCredits])

  const { data, isLoading: loading, error } = useAbortableLoad((signal) => loadAdminConfig(signal), [])
  const loadError = error !== null

  useEffect(() => {
    if (!data) return
    const { config, updatedAt: ua } = data
    charger('basemaps', { ...DEFAULT_BASEMAPS, ...config.basemaps }, versionLue(data, 'basemaps'))
    // Story backlog-carte-credits-1 (AC3) : une clé retirée du catalogue reste LÉGALE en base
    // (résolue à la lecture, `normaliserBasemapsConfig`). L'écran l'écarte du BROUILLON, pas de la
    // référence : la modification est en attente, le prochain enregistrement la retire. Le
    // brouillon est assaini tel quel (`sanitizeStoredBasemaps` préserve l'absence), ce qui garde
    // une saisie en cours retrouvée par le magasin de brouillons.
    const retires = clesFondRetirees(config.basemaps)
    setFondsRetires(retires)
    // Story backlog-carte-credits-2 (AC2) : des crédits stockés abîmés (psql, seed) sont écartés du
    // brouillon de la même façon, sinon le prochain enregistrement serait refusé par le schéma.
    const creditsAbimes = !egalProfond(sanitizeStoredBasemaps(config.basemaps).custom, config.basemaps?.custom)
    if (retires.length > 0 || creditsAbimes) {
      modifier<BasemapsState>('basemaps', (b) => ({ ...b, ...sanitizeStoredBasemaps(b) }))
    }
    // ⚠️ `sanitizeStoredLayers` et NON un `?? {}` (2ᵉ revue adverse) : cette valeur est RE-POSTÉE
    // par les deux pages qui écrivent la clé, et ce qu'on lit est du JSONB arbitraire (psql, seed,
    // version ultérieure du code). Spreader `"couches"` produisait `{"0":"c","1":"o",…}` que le
    // schéma `.strict()` rejette en 400. ⚠️ Et surtout PAS `resolveLayersConfig` ici : il
    // matérialise les défauts. L'écran AFFICHE la valeur résolue (une instance vierge voit le
    // statu quo, tout coché, 3D éteinte), le brouillon garde la valeur stockée.
    charger('layers_config', sanitizeStoredLayers(config.layers_config), versionLue(data, 'layers_config'))
    charger(
      'map_constraints',
      config.map_constraints ? { ...DEFAULT_MAP_CONSTRAINTS, ...config.map_constraints } : DEFAULT_MAP_CONSTRAINTS,
      versionLue(data, 'map_constraints'),
    )
    setDates({
      basemaps: ua['basemaps'] ?? null,
      layers_config: ua['layers_config'] ?? null,
      map_constraints: ua['map_constraints'] ?? null,
    })
  }, [data, charger, modifier])

  const basemaps = draft.valeur<BasemapsState>('basemaps')
  const layersStockes = draft.valeur<LayersConfig>('layers_config')
  const mapConstraints = draft.valeur<MapConstraintsState>('map_constraints')

  if (loading || (data && basemaps === undefined)) return <ChargementAdmin hauteurs={['h-64', 'h-32']} />

  if (loadError || !basemaps || !layersStockes || !mapConstraints) return <ErreurChargementAdmin />

  const modifierBasemaps = (f: (prev: BasemapsState) => BasemapsState) => draft.modifier<BasemapsState>('basemaps', f)
  const modifierContraintes = (f: (prev: MapConstraintsState) => MapConstraintsState) =>
    draft.modifier<MapConstraintsState>('map_constraints', f)

  const toggleCustomDark = (key: string) => {
    modifierBasemaps((prev) => {
      const darkKeys = prev.dark_basemaps ?? []
      const custom = prev.custom.find((c) => c.key === key)
      const willBeDark = !custom?.dark
      return {
        ...prev,
        custom: prev.custom.map((c) => (c.key === key ? { ...c, dark: !c.dark } : c)),
        dark_basemaps: willBeDark ? [...darkKeys, key] : darkKeys.filter((k) => k !== key),
      }
    })
  }

  const setCustomName = (key: string, value: string) =>
    modifierBasemaps((prev) => ({
      ...prev,
      custom: prev.custom.map((c) => (c.key === key ? { ...c, name: value } : c)),
    }))

  const setCustomUrl = (key: string, value: string) =>
    modifierBasemaps((prev) => ({
      ...prev,
      custom: prev.custom.map((c) => (c.key === key ? { ...c, url: value } : c)),
    }))

  /**
   * Les mentions d'un fond existant. Toutes les lignes vides : le champ `credits` est retiré, pour
   * qu'un aller-retour sur un fond stocké sans crédit ne compte aucune modification.
   */
  const setCustomCredits = (key: string, lignes: LigneCredit[]) =>
    modifierBasemaps((prev) => ({
      ...prev,
      custom: prev.custom.map((c) => {
        if (c.key !== key) return c
        const vides = lignes.every((l) => l.label.trim() === '' && (l.href ?? '') === '')
        if (!vides) return { ...c, credits: lignes }
        const reste = { ...c }
        delete reste.credits
        return reste
      }),
    }))

  const setDefault = (key: string) => modifierBasemaps((prev) => ({ ...prev, default: key }))

  const addCustom = () => {
    const name = newCustomName.trim()
    const url = newCustomUrl.trim()
    if (!name || !url || !creditsNouveauFond) return
    const key = `custom-${Date.now()}`
    const newEntry: CustomBasemap = { key, name, url, dark: newCustomDark, credits: creditsNouveauFond }
    modifierBasemaps((prev) => ({
      ...prev,
      custom: [...prev.custom, newEntry],
      dark_basemaps: newCustomDark ? [...(prev.dark_basemaps ?? []), key] : (prev.dark_basemaps ?? []),
    }))
    setNewCustomName('')
    setNewCustomUrl('')
    setNewCustomDark(false)
    setNewCustomCredits([{ label: '' }])
  }

  const removeCustom = (key: string) =>
    modifierBasemaps((prev) => ({
      ...prev,
      custom: prev.custom.filter((c) => c.key !== key),
      default: prev.default === key ? (prev.predefined[0] ?? '') : prev.default,
    }))

  const setBound = (corner: 0 | 1, axis: 0 | 1, raw: string) => {
    const v = parseFloat(raw)
    if (isNaN(v)) return
    modifierContraintes((prev) => {
      const next: [[number, number], [number, number]] = [
        [...prev.max_bounds[0]] as [number, number],
        [...prev.max_bounds[1]] as [number, number],
      ]
      next[corner][axis] = v
      return { ...prev, max_bounds: next }
    })
  }

  /**
   * Un geste sur la composition du panneau : appliqué à la valeur RÉSOLUE, posé sur la valeur
   * stockée. Une composition revenue à celle de la référence rend la référence exacte (story
   * backlog-admin-13b) : un aller-retour ne compte aucune modification.
   */
  const modifierComposition = (f: (c: Composition) => Partial<Composition>) => {
    const reference = draft.reference<LayersConfig>('layers_config') ?? {}
    draft.modifier<LayersConfig>('layers_config', (prev) => {
      const suivant: LayersConfig = { ...prev, ...f(composition(prev)) }
      return egalProfond(editee(suivant), editee(reference)) ? reference : suivant
    })
  }

  /**
   * Choix de la source d'altitude (story backlog-fonds-libres-8, AC6). Le choix part STOCKÉ, hors de
   * `composition()` : la composition est postée résolue, et un `relief: null` résolu serait refusé
   * en 400 par le schéma. Sans geste, `relief` reste absent en base (défaut d'usine).
   */
  const modifierRelief = (relief: ChoixRelief) => {
    const reference = draft.reference<LayersConfig>('layers_config') ?? {}
    draft.modifier<LayersConfig>('layers_config', (prev) => {
      const suivant: LayersConfig = { ...prev, relief }
      return egalProfond(editee(suivant), editee(reference)) ? reference : suivant
    })
  }

  /**
   * Bascule d'un bloc.
   *
   * ⚠️ AUCUNE cascade sur les enfants (ADR-05) : décocher `choropleth` ne RETIRE pas
   * `opacity`/`choropleth_filters` de la liste, il les grise. Les sous-valeurs **dorment**,
   * et le gate est AU RENDU — le parent n'allume jamais, il éteint. Les effacer ici ferait
   * perdre le réglage de l'admin dès qu'il décoche le parent une seconde, sans un mot.
   *
   * ⚠️ Le réordonnancement sur `LAYER_BLOCK_IDS` est **cosmétique** : l'ordre stocké n'est
   * PAS l'ordre d'affichage visiteur (cf. `LayersConfig.blocks`), le rendu de la sidebar est
   * un JSX à ordre fixe. Ne pas réintroduire ici l'idée inverse.
   */
  const toggleBlock = (id: LayerBlockId) =>
    modifierComposition((c) => ({
      blocks: c.blocks.includes(id) ? c.blocks.filter((b) => b !== id) : LAYER_BLOCK_IDS.filter((b) => b === id || c.blocks.includes(b)),
    }))

  const { enabled: layersEnabled, blocks: layersBlocks, defaults } = composition(layersStockes)

  // La source d'altitude : le choix stocké, ou celui du défaut d'usine quand rien n'est stocké.
  const cleMaptilerPosee = MAPTILER_CONFIG.apiKey.length > 0
  const reliefAffiche: ChoixRelief = layersStockes.relief ?? (cleMaptilerPosee ? 'maptiler' : 'aucune')
  // `'maptiler'` retenu sans clé : normalisé à la lecture en « aucun relief » (`sourceReliefResolue`).
  const reliefSansSource = layersStockes.relief === 'maptiler' && !cleMaptilerPosee
  // Story backlog-fonds-libres-10 (AC8, D10-4) : sans clé d'environnement, le choix MapTiler n'est
  // pas proposé du tout ; il reste affiché, désactivé, s'il est le choix stocké, pour qu'on le voie.
  const choixRelief = CHOIX_RELIEF.filter((c) => c !== 'maptiler' || cleMaptilerPosee || layersStockes.relief === 'maptiler')
  // Les fonds qui dessinent les bâtiments 3D, dans l'aide de leur bloc (AC5). Un fond MapTiler n'y
  // est nommé que si une clé lui est disponible (saisie pour les fonds, ou d'environnement).
  const cleFondsMaptiler = cleMaptilerSaisie(basemaps.api_keys) !== '' || cleMaptilerPosee
  const fondsBatiments = PREDEFINED_BASEMAPS.filter((b) => b.batiments3d && (b.acces === 'libre' || cleFondsMaptiler)).map((b) => b.name)
  const aideBatiments = `Seulement sur ${enumerer(fondsBatiments)}. `
  const etatEdite = resolveLayersConfig({ enabled: layersEnabled, blocks: layersBlocks })

  /**
   * Le filtre taxonomique est-il RÉELLEMENT exposé au visiteur, dans l'état d'édition courant ?
   *
   * ⚠️ Prédicat du noyau, et pas `layersBlocks.includes('choropleth_filters')` : la façon la
   * plus courante de masquer le filtre est de décocher son PARENT `choropleth`, ce qui laisse
   * l'enfant coché (ADR-05 — le gate est au rendu, les valeurs dorment). C'est la règle écrite
   * dans `docs/admin-config/layers-config.md` (« le prédicat de gate est `isLayerBlockVisible`, JAMAIS
   * `blocks.includes(...)` »), et elle valait ici comme ailleurs.
   *
   * ⚠️ Gouverne l'avertissement ci-dessous ; la page « Carte d'accueil » grise, elle, la section
   * « Niveaux de filtre autorisés » sur la composition PERSISTÉE (ADR-04).
   */
  const filtreTaxoExpose = isLayerBlockVisible(etatEdite, 'choropleth_filters')

  /**
   * Le bloc « Relief 3D » est-il RÉELLEMENT exposé au visiteur ? (story
   * `backlog-carte-terrain-3d`, D5.)
   *
   * ⚠️ Même prédicat du noyau que ci-dessus, jamais `layersBlocks.includes('terrain3d')` :
   * `enabled: false` masque tout l'encart en laissant le tableau à son défaut de 6 blocs.
   *
   * ⚠️ Gouverne un AVERTISSEMENT, jamais un blocage ni une réparation : l'état
   * « allumé par défaut, bloc masqué » reste LÉGAL en base et n'est pas corrigé — il est
   * neutralisé à la lecture (`gateTerrainDefault`). L'admin doit l'apprendre ici plutôt que
   * de le découvrir en prod.
   */
  const reliefExpose = isLayerBlockVisible(etatEdite, 'terrain3d')

  // Story backlog-fonds-libres-10 (AC8) : la liste ne propose que les fonds que la carte peut
  // dessiner. Un fond à clé sans clé n'y figure pas ; s'il est le défaut enregistré, l'écran le dit
  // sans le nommer, et nomme le fond sur lequel la carte s'ouvre vraiment.
  const enabledBasemaps = [
    ...PREDEFINED_BASEMAPS.filter((b) => basemaps.predefined.includes(b.key)),
    ...basemaps.custom,
  ].filter((b) => fondServable(b.key, basemaps.api_keys, MAPTILER_CONFIG.apiKey))
  const defautServi = normaliserCleFond(basemaps.default, basemaps, MAPTILER_CONFIG.apiKey)
  const defautSansCle = !fondServable(basemaps.default, basemaps.api_keys, MAPTILER_CONFIG.apiKey)
  const nomDuFond = (cle: string) =>
    basemaps.labels[cle] || [...PREDEFINED_BASEMAPS, ...basemaps.custom].find((b) => b.key === cle)?.name || cle

  // Story backlog-carte-credits-2 (AC6) : un fond neuf, ou dont l'URL a changé, sans mention ne part
  // pas. La référence est la dernière valeur lue ou enregistrée.
  const blocage = blocageCreditsFonds(draft.reference<BasemapsState>('basemaps')?.custom, basemaps.custom)
  const urlApercu = newCustomUrl.trim()
  const apercuPossible = /^https?:\/\//.test(urlApercu)

  return (
    <>
      {/* Story backlog-admin-13c (S3-D4) : une colonne de cartes ; les trois cartes des fonds de
          plan écrivent `basemaps`, chacune en porte la date. */}
      <AdminCard
        titre="Fonds de plan prédéfinis"
        icone={Layers}
        modifieLe={dates.basemaps}
        description="Activer les fonds disponibles pour les utilisateurs."
      >
        {fondsRetires.length > 0 && (
          <div className="mb-4 space-y-2">
            {fondsRetires.map((cle) => (
              <AdminNotice key={cle} ton="avertissement">
                <strong>{FONDS_RETIRES[cle] ?? cle}</strong>. Ce fond n&apos;est plus proposé&nbsp;: il
                a été retiré du catalogue.
              </AdminNotice>
            ))}
          </div>
        )}
        {/* Story backlog-fonds-libres-10 : les fonds rangés par usage, MapTiler replié à part. */}
        <FondsPredefinis basemaps={basemaps} modifier={modifierBasemaps} cleMaptilerEnv={MAPTILER_CONFIG.apiKey} />
      </AdminCard>

      <AdminCard
        titre="Fond par défaut"
        icone={Home}
        modifieLe={dates.basemaps}
        description="Fond de carte affiché à l’ouverture de l’application."
      >
        {enabledBasemaps.length === 0 ? (
          <p className="text-xs text-(--admin-text-muted)">Aucun fond activé</p>
        ) : (
          <select
            value={basemaps.default}
            aria-label="Fond par défaut"
            onChange={(e) => setDefault(e.target.value)}
            className="w-full rounded-lg border border-white/20 bg-white/5 px-3 py-2 text-sm text-gray-200 focus:outline-hidden focus:ring-1 focus:ring-white/30"
          >
            {enabledBasemaps.map((b) => (
              <option key={b.key} value={b.key} style={{ background: '#1a2a1a', color: '#e5e7eb' }}>
                {b.name}
              </option>
            ))}
          </select>
        )}
        {defautSansCle && (
          <AdminNotice ton="avertissement">
            Le fond par défaut enregistré demande une clé d&apos;API absente&nbsp;: la carte s&apos;ouvre
            sur {nomDuFond(defautServi)}.
          </AdminNotice>
        )}
      </AdminCard>

      <AdminCard
        titre="Fonds personnalisés"
        icone={Grid2X2}
        modifieLe={dates.basemaps}
        description={<>Ajouter vos propres fonds de plan via une URL XYZ (ex : https://…/{'{z}'}/{'{x}'}/{'{y}'}.png).</>}
      >
        {/* Liste des fonds existants */}
        {basemaps.custom.length > 0 && (
          <div className="space-y-4">
            {basemaps.custom.map((c) => (
              <div key={c.key} className="space-y-2">
                <div className="flex items-center gap-3 text-sm">
                  <span className="flex-1 truncate text-(--admin-text-muted) text-xs">{c.url}</span>
                  <button
                    type="button"
                    onClick={() => removeCustom(c.key)}
                    className="shrink-0 text-(--admin-danger) hover:underline text-xs"
                  >
                    Supprimer
                  </button>
                </div>
                <input
                  type="text"
                  placeholder="Libellé affiché"
                  aria-label={`Libellé affiché du fond ${c.url}`}
                  value={c.name}
                  onChange={(e) => setCustomName(c.key, e.target.value)}
                  className={CLASSE_CHAMP}
                />
                <input
                  type="url"
                  placeholder="URL XYZ"
                  aria-label={`URL XYZ du fond ${c.name}`}
                  value={c.url}
                  onChange={(e) => setCustomUrl(c.key, e.target.value)}
                  className={CLASSE_CHAMP}
                />
                {fondSansCredit(c) && (
                  <AdminNotice ton="avertissement">
                    Ce fond ne crédite personne. Indiquez la mention exigée par son fournisseur&nbsp;:
                    elle s&apos;affichera dans le «&nbsp;i&nbsp;» de la carte.
                  </AdminNotice>
                )}
                <ChampsCredits lignes={c.credits ?? []} onChange={(l) => setCustomCredits(c.key, l)} fond={c.name} />
                <AdminToggle libelle={`Fond sombre : ${c.name}`} actif={c.dark === true} onChange={() => toggleCustomDark(c.key)} />
              </div>
            ))}
          </div>
        )}

        {/* Formulaire d'ajout : « Ajouter » pose le fond au brouillon, « Enregistrer » l'écrit. */}
        <div className="space-y-2">
          <h3 className="text-sm font-medium text-(--admin-text)">Ajouter un fond</h3>
          <input
            type="text"
            placeholder="Nom du fond (ex : Mon serveur WMS)"
            aria-label="Nom du fond à ajouter"
            value={newCustomName}
            onChange={(e) => setNewCustomName(e.target.value)}
            className={CLASSE_CHAMP}
          />
          <input
            type="text"
            placeholder="URL XYZ (ex : https://tile.example.com/{z}/{x}/{y}.png)"
            aria-label="URL XYZ du fond à ajouter"
            value={newCustomUrl}
            onChange={(e) => setNewCustomUrl(e.target.value)}
            className={CLASSE_CHAMP}
          />
          {/* Story backlog-carte-credits-2 (AC6) : au moins une mention, sinon « Ajouter » reste inactif. */}
          <p className="text-xs text-(--admin-text-muted)">
            Indiquez les mentions qu&apos;exige le fournisseur des tuiles&nbsp;: elles s&apos;affichent dans
            le «&nbsp;i&nbsp;» de la carte quand ce fond est choisi. Par exemple, des tuiles dessinées
            d&apos;après OpenStreetMap demandent «&nbsp;© OpenStreetMap contributors&nbsp;».
          </p>
          <ChampsCredits lignes={newCustomCredits} onChange={setNewCustomCredits} fond="à ajouter" />
          <AdminToggle libelle="Fond sombre" actif={newCustomDark} onChange={() => setNewCustomDark((v) => !v)} />
          {/* Story backlog-carte-credits-2 (AC9) : le fond saisi, son « i » ouvert sur les mentions. */}
          {apercuPossible ? (
            <ApercuFondCarte url={urlApercu} credits={newCustomCredits} />
          ) : (
            <p className="text-xs text-(--admin-text-muted)">Saisissez l&apos;URL XYZ pour voir un aperçu du fond.</p>
          )}
          <button
            type="button"
            onClick={addCustom}
            disabled={!newCustomName.trim() || !newCustomUrl.trim() || !creditsNouveauFond}
            className="py-1.5 px-4 rounded-lg text-(--color-on-accent) text-sm font-medium transition-shadow enabled:hover:shadow-md disabled:opacity-40"
            style={{ background: 'var(--color-accent)' }}
          >
            Ajouter
          </button>
        </div>
      </AdminCard>

      {/* Section — Panneau « Couches » (story backlog-couches-composition-admin, T7).
          ⚠️ C'est elle qui décide si le style et l'analyse par défaut de la carte d'accueil
          (page « Carte d'accueil ») ont encore une surface où s'appliquer. */}
      <AdminCard
        titre="Panneau « Couches »"
        icone={PanelLeft}
        modifieLe={dates.layers_config}
        description="L’encart de réglages d’affichage de la carte d’accueil, dans la colonne de gauche. Masquez-le entièrement, ou n’en gardez que les blocs qui servent à votre territoire."
      >
        {/* Switcher MAÎTRE */}
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={layersEnabled}
            onChange={() => modifierComposition((c) => ({ enabled: !c.enabled }))}
            className="w-4 h-4 mt-0.5 shrink-0"
          />
          <span>
            <span className="text-sm text-(--admin-text)">Afficher le panneau « Couches »</span>
            <span className="block text-xs text-(--admin-text-muted) mt-0.5">
              Décoché, la carte « Territoires » occupe toute la hauteur de la colonne.
            </span>
          </span>
        </label>

        {/* Blocs — hiérarchie parent/enfants (ADR-05).
            ⚠️ `aria-disabled` + `disabled` sur les enfants quand `choropleth` est décoché :
            un curseur d'opacité orphelin ne piloterait rien. Leurs valeurs ne sont PAS
            effacées pour autant — elles dorment, et le gate est au rendu (AC7). */}
        <fieldset
          disabled={!layersEnabled}
          className={`rounded-xl bg-white/5 p-4 border border-white/10 space-y-3 ${layersEnabled ? '' : 'opacity-40'}`}
        >
          <legend className="sr-only">Blocs exposés par le panneau « Couches »</legend>
          <div>
            <h3 className="text-sm font-semibold text-(--admin-text)">Blocs exposés</h3>
            <p className="text-xs text-(--admin-text-muted) mt-0.5">
              Le toggle de la couche de territoires (communes, EPCI…) n&apos;est pas
              débrayable&nbsp;: sans lui, plus rien ne permettrait d&apos;afficher les zones.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            {LAYER_BLOCK_OPTIONS.map((opt) => {
              const checked = layersBlocks.includes(opt.value)
              const estEnfant = CHOROPLETH_CHILD_BLOCKS.includes(opt.value)
              const parentCoupe = estEnfant && !layersBlocks.includes('choropleth')
              return (
                <label
                  key={opt.value}
                  className={`flex items-start gap-2.5 ${estEnfant ? 'ml-6' : ''} ${
                    parentCoupe ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={parentCoupe}
                    onChange={() => toggleBlock(opt.value)}
                    className="w-4 h-4 mt-0.5 shrink-0"
                  />
                  <span>
                    <span className="text-sm text-(--admin-text)">{opt.label}</span>
                    <span className="block text-xs text-(--admin-text-muted) mt-0.5">
                      {opt.value === 'buildings3d' && aideBatiments}
                      {opt.hint}
                    </span>
                  </span>
                </label>
              )
            })}
          </div>

          {/* ⚠️ ADR-06 dit noir sur blanc : zéro bloc RENDABLE ⇒ AUCUN encart, et ce n'est
              JAMAIS « réparé ». On le dit ICI plutôt que de le laisser découvrir en prod.
              ⚠️ Le prédicat est `isCouchesPanelVisible`, PAS `blocks.length === 0`
              (2ᵉ revue adverse) : décocher `choropleth` LAISSE ses deux enfants dans le
              tableau (ils sont grisés, pas retirés — ADR-05), donc `['opacity',
              'choropleth_filters']` est un tableau de longueur 2 qui ne rend RIEN. État
              atteignable en deux clics, panneau disparu côté visiteur, et l'avertissement
              restait muet : l'admin voyait deux cases cochées et concluait à deux blocs
              exposés. Le noyau pur sait déjà répondre — le ré-inliner était la faute. */}
          {layersEnabled && !isCouchesPanelVisible(etatEdite) && (
            <AdminNotice ton="avertissement">
              {layersBlocks.length === 0
                ? 'Aucun bloc retenu : '
                : 'Les seuls blocs retenus dépendent du choroplèthe, qui est décoché : '}
              le panneau ne sera pas affiché du tout, pas même son titre. C&apos;est un
              réglage valide, et il n&apos;est pas corrigé automatiquement.
            </AdminNotice>
          )}

          {/* ADR-04 (sans normalisation) : la policy `allowed_ranks` devient sans objet
              quand le filtre n'est pas exposé au visiteur. Elle ne casse rien — on le
              SIGNALE, et on GRISE la section sur la page « Carte d'accueil » (ADR-04, verbatim),
              pour qu'un admin ne règle pas une policy invisible en croyant agir.
              ⚠️ Le prédicat est `isLayerBlockVisible`, JAMAIS `blocks.includes(...)` : le
              second manquait la façon la PLUS COURANTE de masquer le filtre (décocher son
              parent `choropleth` en un clic, ce qui laisse l'enfant coché) et se déclenchait
              à tort quand tout l'encart est masqué. */}
          {layersEnabled && !filtreTaxoExpose && (
            <p className="text-xs text-(--admin-text-muted)">
              Le filtre taxonomique étant masqué, les «&nbsp;niveaux de filtre autorisés&nbsp;»
              réglés sur la page{' '}
              <Link href="/admin/territoires/carte-accueil" className="font-medium underline">
                Carte d&apos;accueil
              </Link>{' '}
              ne s&apos;appliquent à aucune surface visible.
            </p>
          )}
        </fieldset>

        {/* Source d'altitude du relief 3D (story backlog-fonds-libres-8, AC6).
            ⚠️ Hors du fieldset des blocs, donc jamais grisé par `enabled` : c'est un choix de
            données, pas de composition. Le relief ne dépend pas du fond de plan (D-F9). */}
        <fieldset className="rounded-xl bg-white/5 p-4 border border-white/10 space-y-3">
          <legend className="sr-only">Source du relief</legend>
          <div>
            <h3 className="text-sm font-semibold text-(--admin-text)">Source du relief</h3>
            <p className="text-xs text-(--admin-text-muted) mt-0.5">
              Le relief vient d&apos;une source indépendante du fond de plan.{' '}
              {cleMaptilerPosee ? 'Mapterhorn et MapTiler inclinent' : 'Mapterhorn incline'} la vue en 3D,
              l&apos;estompage IGN ombre la carte à plat. Sans source, le bloc «&nbsp;Relief&nbsp;»
              n&apos;est pas proposé au visiteur.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            {choixRelief.map((choix) => {
              const indisponible = choix === 'maptiler' && !cleMaptilerPosee
              return (
                <label
                  key={choix}
                  className={`flex items-start gap-2.5 ${indisponible ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  <input
                    type="radio"
                    name="source-relief"
                    value={choix}
                    checked={reliefAffiche === choix}
                    disabled={indisponible}
                    onChange={() => modifierRelief(choix)}
                    className="w-4 h-4 mt-0.5 shrink-0"
                  />
                  <span>
                    <span className="text-sm text-(--admin-text)">{TEXTES_RELIEF[choix].label}</span>
                    <span className="block text-xs text-(--admin-text-muted) mt-0.5">
                      {TEXTES_RELIEF[choix].aide(cleMaptilerPosee)}
                    </span>
                  </span>
                </label>
              )
            })}
          </div>
          {reliefSansSource && (
            <AdminNotice ton="avertissement">
              MapTiler est retenu, mais aucune clé MapTiler n&apos;est posée sur cette instance&nbsp;:
              la carte s&apos;ouvre sans relief. Choisissez une autre source, ou posez la clé.
            </AdminNotice>
          )}
        </fieldset>

        {/* Défauts — objet à part, PAS un bloc (ADR-02).
            ⚠️ JAMAIS grisé par `enabled` ni par le bloc `buildings3d`, et c'est tout
            l'objet de la séparation : « la 3D est allumée au chargement » et « le visiteur
            voit l'interrupteur » sont ORTHOGONAUX. Une vitrine peut vouloir la 3D allumée
            et le panneau entièrement masqué. Les coupler ici rendrait ce cas inexprimable. */}
        <fieldset className="rounded-xl bg-white/5 p-4 border border-white/10 space-y-3">
          <legend className="sr-only">États initiaux</legend>
          <div>
            <h3 className="text-sm font-semibold text-(--admin-text)">État au chargement</h3>
            <p className="text-xs text-(--admin-text-muted) mt-0.5">
              Ce que le visiteur voit à son arrivée, avant toute interaction. Indépendant de
              la visibilité du toggle&nbsp;: vous pouvez allumer les bâtiments 3D et masquer
              son interrupteur.
            </p>
          </div>
          {/* ⚠️ IDIOME `checked={buildings3d}` sur un défaut `false` — la convention
              habituelle du projet (« absence ⇒ true », donc test `=== false ») S'INVERSE
              sur cette clé précise, parce que `show3D` vaut `false` aujourd'hui. Copier
              l'idiome du voisin ici allumerait la 3D sur toute instance vierge. */}
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={defaults.buildings3d}
              onChange={() => modifierComposition((c) => ({ defaults: { ...c.defaults, buildings3d: !c.defaults.buildings3d } }))}
              className="w-4 h-4 mt-0.5 shrink-0"
            />
            <span>
              <span className="text-sm text-(--admin-text)">Bâtiments 3D allumés au chargement</span>
              <span className="block text-xs text-(--admin-text-muted) mt-0.5">
                Par défaut éteints. Une fois que le visiteur y a touché, son choix prime pour
                le reste de sa visite.
              </span>
            </span>
          </label>

          {/* Relief 3D (story `backlog-carte-terrain-3d`).
              ⚠️ Même idiome inversé que son voisin (`checked={terrain3d}` sur un défaut
              `false`), et une raison de plus de ne pas l'inverser : sur un tenant sans clé
              MapTiler, un défaut allumé donne une carte cassée au chargement — invisible en
              recette, où l'on teste toujours avec une clé.
              ⚠️ ASYMÉTRIE ASSUMÉE avec les bâtiments juste au-dessus : ce réglage-ci, LUI, est
              neutralisé quand le bloc n'est pas exposé (D5), parce que le relief impose le
              pitch et ne le restaure jamais — un visiteur sans interrupteur resterait coincé
              dans une vue inclinée. Les bâtiments n'empruntent pas la caméra ; leur cas
              « allumés + toggle masqué » reste légitime et n'est pas gaté. Ne pas « harmoniser »
              les deux : dans un sens on rouvre le cul-de-sac, dans l'autre on retire un cas
              vitrine réel. */}
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={defaults.terrain3d}
              onChange={() => modifierComposition((c) => ({ defaults: { ...c.defaults, terrain3d: !c.defaults.terrain3d } }))}
              className="w-4 h-4 mt-0.5 shrink-0"
            />
            <span>
              <span className="text-sm text-(--admin-text)">Relief allumé au chargement</span>
              <span className="block text-xs text-(--admin-text-muted) mt-0.5">
                Par défaut éteint. Avec une source 3D, la vue bascule alors en perspective dès
                l&apos;arrivée, et chaque tuile pèse 1,5 à 2,3 fois plus lourd : mesuré, le pire
                cas étant les régions de relief.
              </span>
            </span>
          </label>

          {/* ⚠️ L'avertissement dit ce que le code FAIT, pas ce qu'on aurait aimé qu'il fasse.
              Le cadrage proposait « Le visiteur ne pourra pas désactiver le relief. » — cette
              phrase décrit l'absence de gate, et elle serait FAUSSE ici : le défaut est
              neutralisé à la lecture (D5), donc le relief ne s'allume tout simplement pas. Un
              contrat documenté et non honoré est le pire des deux mondes. */}
          {defaults.terrain3d && !reliefExpose && (
            <AdminNotice ton="avertissement">
              Le bloc «&nbsp;Relief&nbsp;» n&apos;étant pas exposé au visiteur, ce réglage
              restera sans effet&nbsp;: la carte s&apos;ouvrira sans relief. C&apos;est voulu : un
              relief allumé sans interrupteur ne pourrait pas être éteint, et une source 3D
              enfermerait le visiteur dans une vue inclinée.
              Le réglage est conservé tel quel et se réappliquera si vous réexposez le bloc.
            </AdminNotice>
          )}
        </fieldset>
      </AdminCard>

      {/* Section — Contraintes de navigation. L'interrupteur qui borne la navigation vit ici, pas
          dans une carte à lui (règle de grille S3-D4, point 4). */}
      <AdminCard
        titre="Contraintes de navigation"
        icone={Navigation2}
        modifieLe={dates.map_constraints}
        description="Limites géographiques et niveaux de zoom pour les deux cartes."
      >
        <AdminToggle
          libelle="Limiter la zone de navigation"
          aide="Empêche de naviguer hors de la zone configurée."
          actif={mapConstraints.max_bounds_enabled}
          onChange={() => modifierContraintes((prev) => ({ ...prev, max_bounds_enabled: !prev.max_bounds_enabled }))}
        />

        {/* Bounding box */}
        {mapConstraints.max_bounds_enabled && (
          <div className="space-y-3 rounded-xl bg-white/5 p-4 border border-white/10">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-(--admin-text)">Zone géographique</h3>
              <button
                type="button"
                onClick={() => modifierContraintes((prev) => ({ ...prev, max_bounds: [[-6.5, 40.5], [12.5, 52.0]] }))}
                className="text-xs text-(--admin-text-muted) underline hover:text-(--admin-text)"
              >
                Preset France métropolitaine
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {(
                [
                  ['Longitude SW', 0, 0, '-180', '180'],
                  ['Latitude SW', 0, 1, '-90', '90'],
                  ['Longitude NE', 1, 0, '-180', '180'],
                  ['Latitude NE', 1, 1, '-90', '90'],
                ] as const
              ).map(([libelle, coin, axe, min, max]) => (
                <label key={libelle} className="block">
                  <span className="block text-xs text-(--admin-text-muted) mb-1">{libelle}</span>
                  <input
                    type="number"
                    step="0.1"
                    min={min}
                    max={max}
                    value={mapConstraints.max_bounds[coin][axe]}
                    onChange={(e) => setBound(coin, axe, e.target.value)}
                    className="w-full rounded-lg border border-white/20 bg-white/5 px-3 py-1.5 text-sm text-gray-200 font-mono focus:outline-hidden focus:ring-1 focus:ring-white/30"
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Niveaux de zoom */}
        <div className="space-y-4 rounded-xl bg-white/5 p-4 border border-white/10">
          <h3 className="text-sm font-semibold text-(--admin-text)">Niveaux de zoom</h3>
          {(
            [
              ['min_zoom_accueil', 'Zoom minimum, carte d’accueil', 0, 10],
              ['max_zoom', 'Zoom maximum, toutes cartes', 10, 22],
              ['obs_dezoom_levels', 'Dézoom max depuis le territoire, carte obs', 0, 6],
            ] as const
          ).map(([cle, libelle, min, max]) => (
            <div key={cle}>
              <label className="flex items-center justify-between mb-1.5">
                <span className="text-xs text-(--admin-text-muted)">{libelle}</span>
                <span className="text-xs font-mono text-(--admin-text)">
                  {cle === 'obs_dezoom_levels'
                    ? `${mapConstraints.obs_dezoom_levels} cran${mapConstraints.obs_dezoom_levels !== 1 ? 's' : ''}`
                    : mapConstraints[cle]}
                </span>
              </label>
              <input
                type="range"
                min={min}
                max={max}
                step="1"
                aria-label={libelle}
                value={mapConstraints[cle]}
                onChange={(e) => modifierContraintes((prev) => ({ ...prev, [cle]: parseInt(e.target.value) }))}
                className="w-full"
              />
              <div className="flex justify-between text-xs text-(--admin-text-muted) mt-0.5">
                <span>{min}</span>
                <span>{max}</span>
              </div>
            </div>
          ))}
        </div>
      </AdminCard>

      {/* Story backlog-admin-13c : la barre remplace les trois boutons et les trois toasts. */}
      <SaveBar draft={draft} previewDisponible={previewDisponible} bloque={blocage} />
    </>
  )
}
