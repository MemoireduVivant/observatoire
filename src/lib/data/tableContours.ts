// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { fetchSilent } from './_fetchApi'
import { previewCourant } from '@/lib/previewFetch'
import { gabaritTuiles } from '@/lib/carte/contoursTuiles'
import { RAISON_CONTOURS_ABSENTS, type TableContours } from '@/lib/tuilesContoursContrat'

/**
 * La table des zones des contours en tuiles d'un type (story `backlog-contours-4`, D4-1, D4-3) :
 * `/api/territoires/tuiles/table/?type=&v=`, chargée une fois par type et par version.
 *
 * - `null` : le `404` nommé `contours-absents` (VM absente, ou type qu'elle ne sert pas). Depuis le
 *   retrait du chemin GeoJSON (story `backlog-contours-7-retrait`, D7-4), la carte n'a alors pas de
 *   contours pour ce type, en silence : le serveur de la page l'a déjà dit.
 * - toute autre erreur (réseau, `503`, corps illisible) : **un seul nouvel essai** après
 *   `DELAI_NOUVEL_ESSAI_TABLE_MS`, puis la levée. Le `503` d'un pool saturé (5 connexions) est le
 *   mode d'échec connu ; le repli GeoJSON l'absorbait, le nouvel essai le remplace. Jamais pour le
 *   `404` nommé, jamais après une annulation.
 *
 * Cache en mémoire par `aperçu|type|v` (patron `useZonesLieu`) : au retour de navigation, la table
 * revient de la mémoire ; une réponse prévisualisée ne sert jamais une page qui ne l'est pas. Un
 * échec n'y entre pas : le prochain changement de type, ou le prochain montage, redemande.
 */
const cache = new Map<string, TableContours>()

/** Le délai avant le nouvel essai d'une table en échec (D7-4). */
export const DELAI_NOUVEL_ESSAI_TABLE_MS = 1000

/** Pour les tests. */
export function viderCacheTableContours(): void {
  cache.clear()
}

export async function chargerTableContours(type: string, v: string, signal?: AbortSignal): Promise<TableContours | null> {
  const cle = `${previewCourant() ?? ''}|${type}|${v}`
  const enCache = cache.get(cle)
  if (enCache) return enCache
  try {
    return await lireTable(type, v, cle, signal)
  } catch (error) {
    if (estAnnulation(error, signal)) throw error
    await attendre(DELAI_NOUVEL_ESSAI_TABLE_MS, signal)
    return lireTable(type, v, cle, signal)
  }
}

async function lireTable(type: string, v: string, cle: string, signal?: AbortSignal): Promise<TableContours | null> {
  const reponse = await fetchSilent(
    `/api/territoires/tuiles/table/?type=${encodeURIComponent(type)}&v=${encodeURIComponent(v)}`,
    signal,
  )
  if (reponse.status === 404) {
    const corps = await reponse.json().catch(() => null) as { reason?: string } | null
    if (corps?.reason === RAISON_CONTOURS_ABSENTS) return null
  }
  if (!reponse.ok) throw new Error(`Table des contours (${type}) : HTTP ${reponse.status}`)
  const table = await reponse.json() as TableContours
  if (!estTableLisible(table)) throw new Error(`Table des contours (${type}) : réponse illisible`)
  cache.set(cle, table)
  return table
}

const estAnnulation = (error: unknown, signal?: AbortSignal) => (error as Error)?.name === 'AbortError' || Boolean(signal?.aborted)

/** Une attente annulable : l'annulation la rompt par une `AbortError`, comme un `fetch`. */
function attendre(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resoudre, rejeter) => {
    const annulee = () => {
      clearTimeout(minuterie)
      rejeter(new DOMException('Attente annulée', 'AbortError'))
    }
    const minuterie = setTimeout(() => {
      signal?.removeEventListener('abort', annulee)
      resoudre()
    }, ms)
    if (signal?.aborted) annulee()
    else signal?.addEventListener('abort', annulee, { once: true })
  })
}

/**
 * Le contour d'UNE zone en tuiles (story `backlog-contours-5-autres-surfaces`, D5-2 à D5-6) : ce que
 * la page territoire (`ObsMap`) et l'image d'export (`mapCapture`) en savent avant de poser leur
 * source. `null` : la zone n'a pas de contour (story `backlog-contours-7-retrait`, D7-4) ; la page
 * ne cadre que sur ses points, l'image part sans couches de zone.
 */
export interface ContourZone {
  id: number
  paliers: TableContours['paliers']
  gabarit: string
}

/**
 * La table réduite à une zone (`?code=`), demandée SANS version (D5-3) : la réponse, `no-store` et
 * petite, porte la version courante, sous laquelle le gabarit des tuiles est construit (cache
 * `immutable` partagé par toutes les pages et toutes les images du type). Aucune prop de version à
 * faire traverser la page, et `mapCapture` n'a pas de serveur.
 *
 * Les tuiles se demandent SANS `accueil` (D5-4) : les zones qui portent des données publiques. La
 * zone se désigne par son identifiant entier.
 *
 * ⛔ Ne lève jamais (D5-6) : `null` sur le 404 `contours-absents`, EN SILENCE (une instance sans VM :
 * le serveur de l'accueil le journalise) ; `null` et un `console.error` sur toute autre erreur, une
 * forme inattendue ; `zones: []` et une zone `sans_obs` rendent `null` en silence (la tuile sans
 * `accueil` ne porte pas une zone sans donnée publique). Une demande annulée rend `null` sans bruit.
 */
export async function chargerContourZone(type: string, code: string, signal?: AbortSignal): Promise<ContourZone | null> {
  try {
    const reponse = await fetchSilent(
      `/api/territoires/tuiles/table/?type=${encodeURIComponent(type)}&code=${encodeURIComponent(code)}`,
      signal,
    )
    if (reponse.status === 404) {
      const corps = await reponse.json().catch(() => null) as { reason?: string } | null
      if (corps?.reason === RAISON_CONTOURS_ABSENTS) return null
    }
    if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`)
    const table = await reponse.json() as TableContours
    if (!estTableLisible(table)) throw new Error('réponse illisible')
    const zone = table.zones[0]
    // Absente de la VM, ou sans donnée publique (`sans_obs`) : les tuiles de la page ne la portent pas
    // (D5-4). Un cas normal, sans bruit.
    if (!zone || zone.sans_obs) return null
    if (!Number.isInteger(zone.id)) throw new Error('identifiant illisible')
    const gabarit = gabaritTuiles({ type, v: table.v, empreinte: null, avecVides: false, origine: window.location.origin })
    return { id: zone.id, paliers: table.paliers, gabarit }
  } catch (error) {
    if (estAnnulation(error, signal)) return null
    console.error(`❌ Contour en tuiles indisponible pour ${type}/${code}, page sans contour :`, error)
    return null
  }
}

/** Le minimum dont la carte a besoin : une version, des paliers entiers, une liste de zones. */
function estTableLisible(t: Partial<TableContours> | null): t is TableContours {
  return !!t
    && typeof t.v === 'string'
    && Number.isInteger(t.paliers?.min)
    && Number.isInteger(t.paliers?.max)
    && Array.isArray(t.zones)
}
