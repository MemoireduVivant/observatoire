// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Loaders pour les endpoints export/partage.
 * Pattern silent-null sur !ok pour préserver le comportement existant des composants
 * qui ne veulent pas planter sur 401/404 (popup welcome best-effort, site-info indisponible).
 */

import { fetchSilent } from './_fetchApi'
import { avecPreviewFetch } from '@/lib/previewFetch'

export type SiteInfo = {
  accentColor?: string
  siteTitle?: string
  siteSubtitle?: string
  citationAuthor?: string
  /** Fournisseur de données du tenant (exports) — fallback neutre `GeoNature` (story prep-postepic10-6). */
  dataProvider?: string
  logo?: { data?: string }
}

export type ShareImagePayload = { data?: string }

export async function loadSiteInfo(signal?: AbortSignal): Promise<SiteInfo | null> {
  // Story backlog-loaders-hardening (code review patch P1, 2026-05-02) : même correctif que
  // loadShareImage pour l'asymétrie silent/throw ; sans lui, le contrat fichier
  // « silent-null sur !ok » n'était pas tenu sur fetch reject.
  let res: Response
  try {
    res = await fetchSilent('/api/site-info/', signal)
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err
    return null
  }
  if (!res.ok) return null
  try {
    return await res.json()
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err
    return null
  }
}

export async function loadShareImage(
  id: string,
  signal?: AbortSignal,
): Promise<ShareImagePayload | null> {
  // Story backlog-loaders-hardening AC2 — try/catch silent fallback null
  // sur tous les rejects fetch non-AbortError (network error, AbortError unmount).
  // AbortError ré-émis sans wrap (préserve contrat consumer popup welcome).
  const url = `/api/share/image/?id=${encodeURIComponent(id)}`
  let res: Response
  try {
    res = await fetchSilent(url, signal)
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err
    return null
  }
  if (!res.ok) return null
  try {
    return await res.json()
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err
    return null
  }
}

export async function loadTerritoireGpkg(
  type: string,
  code: string,
  signal?: AbortSignal,
): Promise<Response> {
  // Story backlog-loaders-hardening AC3 — try/catch + Response synthétique 503
  // sur rejects fetch non-AbortError. Le caller DonneesTab consomme `res.ok` /
  // `res.status` ; un null casserait son contrat. AbortError ré-émis sans wrap.
  // Story 14-1 (AC2) — le 503 synthétique porte `X-Synthetic: 1` (distingue panne
  // RÉSEAU d'un vrai statut serveur amont — absorbe dette W3) + `content-type`
  // application/octet-stream (absorbe dette W6). Le pass-through des Response
  // serveur réelles (200/4xx/5xx) reste byte-inchangé : aucun header ajouté.
  const url = `/api/territoires/gpkg/?type=${encodeURIComponent(type)}&code=${encodeURIComponent(code)}`
  try {
    return await fetchSilent(url, signal)
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err
    return new Response(null, {
      status: 503,
      statusText: 'Network Unavailable',
      headers: { 'X-Synthetic': '1', 'content-type': 'application/octet-stream' },
    })
  }
}

/**
 * Story 14-7 — export GPKG des mailles d'une **espèce**. Miroir verbatim de
 * `loadTerritoireGpkg` : pass-through de la `Response` serveur ; sur reject fetch
 * non-Abort → Response synthétique 503 marquée `X-Synthetic: 1` (distingue panne
 * réseau d'un vrai statut amont) ; `AbortError` ré-émis sans wrap. Consomme
 * `describeGpkgError` (déjà exporté ici) — pas de duplication du message.
 */
export async function loadEspeceGpkg(
  cdRef: string | number,
  signal?: AbortSignal,
): Promise<Response> {
  const url = `/api/especes/${encodeURIComponent(String(cdRef))}/gpkg/`
  try {
    return await fetchSilent(url, signal)
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err
    return new Response(null, {
      status: 503,
      statusText: 'Network Unavailable',
      headers: { 'X-Synthetic': '1', 'content-type': 'application/octet-stream' },
    })
  }
}

/**
 * Story 14-7 — export GPKG des mailles d'un **taxon supra**. Miroir de
 * `loadEspeceGpkg` (même stratégie 503 synthétique / re-throw AbortError).
 */
export async function loadTaxonGpkg(
  rang: string,
  cdRef: string | number,
  signal?: AbortSignal,
): Promise<Response> {
  const url = `/api/taxons/${encodeURIComponent(rang)}/${encodeURIComponent(String(cdRef))}/gpkg/`
  try {
    return await fetchSilent(url, signal)
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err
    return new Response(null, {
      status: 503,
      statusText: 'Network Unavailable',
      headers: { 'X-Synthetic': '1', 'content-type': 'application/octet-stream' },
    })
  }
}

/**
 * Story 14-1 (AC1) — message d'erreur GPKG honnête. Distingue une panne RÉSEAU
 * (Response synthétique marquée `X-Synthetic: 1` par `loadTerritoireGpkg`) d'une
 * panne SERVEUR (vrai statut amont non-2xx, corps `{error}` lu défensivement).
 * Helper pur — relocalisé depuis `DonneesTab.tsx` (story 14-1b) pour être
 * co-localisé avec `loadTerritoireGpkg` et réutilisable côté util (`zipExport.ts`)
 * sans importer un module `'use client'`.
 */
export async function describeGpkgError(res: Response): Promise<string> {
  if (res.headers.get('X-Synthetic') === '1') {
    return 'Impossible de joindre le serveur. Vérifiez votre connexion et réessayez.'
  }
  const body = (await res.json().catch(() => ({}))) as { error?: string; reason?: string }
  // Story 14-11 (AC3) — indisponibilité du module natif GPKG (503 + reason classé) :
  // message HUMAIN, SANS code HTTP. La cause est technique et transitoire, pas liée à
  // la sélection de l'utilisateur — on ne lui montre ni « 503 » ni « 500 ».
  if (res.status === 503 && body.reason === 'native-unavailable') {
    return "L'export GPKG est momentanément indisponible. Un problème technique empêche la génération du fichier SIG — ce n'est pas lié à votre sélection."
  }
  const detail = body.error ? ` — ${body.error}` : ''
  return `Export GPKG indisponible (${res.status})${detail}.`
}

export async function uploadShareImage(
  dataUrl: string,
): Promise<{ id: string }> {
  // ⚠️ `POST` décoré comme un `GET` (BAS-2, D12). La route ne lit pas la config : no-op
  // aujourd'hui, et c'est la raison de le faire quand même (D4 — une liste de call-sites vieillit).
  const res = await fetch(avecPreviewFetch('/api/share/image/'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: dataUrl }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as { error?: string }).error ?? 'Erreur lors de l\'envoi de l\'image')
  }
  return res.json()
}
