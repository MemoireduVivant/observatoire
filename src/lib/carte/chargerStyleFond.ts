// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le SEUL chargement d'un fond de plan sur une carte MapLibre affichée (story
 * backlog-fonds-libres-4, AC5 et AC6) : `Map.tsx`, `ObsMap.tsx`, `EspeceMap.tsx`,
 * `ApercuFondCarte.tsx`. Garde de câblage : `fondsLibres.defautLibre.test.ts`.
 *
 * ## Pourquoi pas `new Map({ style })`
 *
 * `transformStyle` n'existe que dans les options de `setStyle` (maplibre-gl 5.24, vérifié le
 * 2026-10-12), pas dans celles du constructeur. Une carte est donc créée sur `styleEmbarque()`,
 * puis son fond est chargé ici. Ne pas `fetch` le style à la main : `sprite` et `glyphs` relatifs
 * seraient à réécrire.
 *
 * ## Ce que fait le chargement
 *
 * - Le style du fond est celui de `styleDuFond` (clé admin, puis clé d'environnement).
 * - `transformStyle` neutralise les attributions distantes et pose celle du formateur
 *   (`neutraliserAttributions`, D-F7). Il est appelé par MapLibre dans les deux chemins de
 *   `setStyle` (diff, et reconstruction), dès que le JSON du style est reçu.
 * - Pour un fond libre du catalogue, il retire aussi les couches `fill-extrusion` du style
 *   (`retirerExtrusions`, story backlog-fonds-libres-5, AC5) : la case « Bâtiments 3D » reste
 *   seule maîtresse. Les fonds MapTiler gardent les leurs (statu quo, story backlog-fonds-libres-1).
 * - Tant qu'il n'a pas été appelé, une erreur MapLibre qui n'est ni celle d'une tuile ni l'échec du
 *   worker signale un style distant illisible : la carte bascule sur `styleEmbarque()`, au lieu de
 *   rester blanche.
 * - `reporter` (story `backlog-contours-4`, D4-13) : les sources et couches nommées sont recopiées
 *   de l'ancien style à la fin du nouveau, dans leur ordre. Le diff de `setStyle` les garde alors
 *   telles quelles : la source n'est pas recréée, ses `feature-state` survivent, et aucune image ne
 *   part sans contours (spike `backlog-contours-2`, D1c et D1e). Seule la carte d'accueil en tuiles
 *   s'en sert.
 */
import type * as maplibregl from 'maplibre-gl'
import {
  PREDEFINED_BASEMAPS,
  fondDessine,
  neutraliserAttributions,
  retirerExtrusions,
  styleDuFond,
  styleEmbarque,
  type CustomBasemap,
} from '@/lib/basemapConfig'
import { creditsDuFond } from './creditsCarte'
import { estEchecDuWorker } from './echecDuWorker'

type CarteChargeable = Pick<maplibregl.Map, 'setStyle' | 'on' | 'off'>

/** Ce que le chargement lit de `admin_config['basemaps']` ; absent, aucun réglage. */
export interface ConfigFondsCarte {
  api_keys?: Record<string, string>
  custom?: readonly CustomBasemap[]
}

/** Marque posée sur l'événement `error` que le repli a pris en charge (`erreurDeFondReprise`). */
const REPRISE = '__fondRepli'

/** Le détacheur de l'écouteur du chargement en cours, par carte : un chargement remplace le précédent. */
const chargementsEnCours = new WeakMap<object, () => void>()

/** Une erreur de tuile porte la source en cause ; celle d'un style distant illisible, non. */
const erreurDeTuile = (e: object) => 'sourceId' in e || 'tile' in e

/**
 * L'erreur a-t-elle été reprise par le repli sur le style embarqué ? Un écouteur `error` de la carte
 * l'ignore alors : la carte s'affiche sur un fond uni, elle n'est pas « indisponible ».
 * ⚠️ Vrai seulement pour un écouteur posé APRÈS l'appel à `chargerStyleFond` (ordre d'enregistrement).
 */
export function erreurDeFondReprise(e: unknown): boolean {
  return !!e && typeof e === 'object' && (e as Record<string, unknown>)[REPRISE] === true
}

export function chargerStyleFond(
  carte: CarteChargeable,
  cle: string,
  config: ConfigFondsCarte | null | undefined,
  cleMaptilerEnv: string,
  options: { diff?: boolean; reporter?: { sources: readonly string[]; couches: readonly string[] } } = {},
): void {
  chargementsEnCours.get(carte)?.()

  const custom = Array.isArray(config?.custom) ? config.custom.filter(c => c && typeof c.key === 'string') : []
  const apiKeys = config?.api_keys && typeof config.api_keys === 'object' ? config.api_keys : {}
  const dessine = fondDessine(cle, custom)
  const credits = creditsDuFond(dessine, { custom })
  const sansExtrusions = !custom.some(c => c.key === dessine)
    && PREDEFINED_BASEMAPS.some(b => b.key === dessine && b.acces === 'libre')

  const detacher = () => {
    carte.off('error', surErreur)
    if (chargementsEnCours.get(carte) === detacher) chargementsEnCours.delete(carte)
  }
  function surErreur(e: maplibregl.ErrorEvent) {
    // Le style embarqué dépend lui aussi du worker : son échec reste à la carte, qui le dit.
    if (!e || typeof e !== 'object' || erreurDeTuile(e) || estEchecDuWorker(e)) return
    detacher()
    ;(e as unknown as Record<string, unknown>)[REPRISE] = true
    carte.setStyle(styleEmbarque() as maplibregl.StyleSpecification, { diff: false })
  }

  carte.on('error', surErreur)
  chargementsEnCours.set(carte, detacher)

  const style = styleDuFond(cle, apiKeys, custom, cleMaptilerEnv)
  carte.setStyle(style as maplibregl.StyleSpecification | string, {
    ...(options.diff === false ? { diff: false } : {}),
    transformStyle: (precedent, suivant) => {
      detacher()
      const style = neutraliserAttributions(suivant, credits)
      const fond = sansExtrusions ? retirerExtrusions(style) : style
      return options.reporter ? reporterDuStyle(precedent, fond, options.reporter) : fond
    },
  })
}

/**
 * Recopie de `precedent` vers `suivant` les sources et couches nommées qui y sont (D4-13). Une
 * source ou une couche déjà dans le fond n'est pas écrasée ; une couche n'est reportée que si sa
 * source l'est, ou existe dans le fond. Pure : `suivant` n'est pas muté.
 */
export function reporterDuStyle(
  precedent: maplibregl.StyleSpecification | undefined,
  suivant: maplibregl.StyleSpecification,
  reporter: { sources: readonly string[]; couches: readonly string[] },
): maplibregl.StyleSpecification {
  if (!precedent) return suivant
  const sources = { ...suivant.sources }
  let sourcesReportees = 0
  for (const id of reporter.sources) {
    if (precedent.sources?.[id] && !sources[id]) {
      sources[id] = precedent.sources[id]
      sourcesReportees++
    }
  }
  const presentes = new Set(suivant.layers.map((l) => l.id))
  const couches = precedent.layers.filter((l) =>
    reporter.couches.includes(l.id)
    && !presentes.has(l.id)
    && (!('source' in l) || typeof l.source !== 'string' || l.source in sources),
  )
  return couches.length === 0 && sourcesReportees === 0 ? suivant : { ...suivant, sources, layers: [...suivant.layers, ...couches] }
}
