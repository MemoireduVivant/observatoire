// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Résolution de la marque tenant (`orgName`) du footer d'export — extraite d'`exportCardCapture.ts`
 * (Epic 19, story 19-10) : depuis le défork, `orgName` est porté par `ChartExportCardMeta.footerLabel`
 * (assemblé par le host), donc résolu AU CALL-SITE (territoire = `ZoneDashboards`/`TerritoirePageClient`/
 * batch `exportUtils` ; fiche = identité d'export). L'util de capture n'en a plus connaissance.
 *
 * `/api/site-info` est lu UNE fois (cache module + promesse partagée anti-rafale). Fallback
 * `'Mon Observatoire'` (jamais le nom d'un tenant en dur — règle multi-tenant).
 *
 * Story backlog-admin-16 (AC7) : la même lecture sert aussi la source des observations
 * (`resolveDataProvider`, export CSV d'un graphique). Un seul appel par onglet pour les deux.
 */
import { useEffect, useState } from 'react'
import { avecPreviewFetch, previewCourant } from '@/lib/previewFetch'
import { GENERIC_DATA_PROVIDER } from '@/lib/productIdentity'

/** Ce que les exports lisent de `/api/site-info`, replis compris. */
interface InfosSite {
  siteTitle: string
  dataProvider: string
}

let _cachedInfos: InfosSite | null = null
let _pendingInfosFetch: Promise<InfosSite> | null = null

const DEFAULT_ORG_NAME = 'Mon Observatoire'

function lireInfos(data: { siteTitle?: string; dataProvider?: string } | null): InfosSite {
  return {
    siteTitle: data?.siteTitle?.trim() || DEFAULT_ORG_NAME,
    dataProvider: data?.dataProvider?.trim() || GENERIC_DATA_PROVIDER,
  }
}

async function resolveInfosSite(): Promise<InfosSite> {

  // ⛔ **Sous preview, le cache module est CONTOURNÉ, jamais keyé** — story BAS-2, décision D7.
  //
  // C'est le plus exposé des trois caches module du dépôt : `_cachedOrgName` est résolu **une
  // seule fois** par onglet et n'est **jamais invalidé**. Le cas qui rend le contournement non
  // théorique n'est pas la première visite (le provider publie avant le premier `fetch`, D3),
  // c'est le **changement de preview au sein d'un même onglet** — que le producteur de liens de
  // BAS-4 rendra ordinaire. Sans lui, le prospect renomme son observatoire et le nom d'avant
  // reste peint dans tous les exports de la session.
  //
  // ⚠️ Le chemin sans preview est laissé **strictement intact** (AC10) : mêmes deux variables,
  // même promesse partagée anti-rafale.
  if (previewCourant() !== null) {
    return fetch(avecPreviewFetch('/api/site-info/'))
      .then((r) => (r.ok ? r.json() : null))
      .then(lireInfos)
      .catch(() => lireInfos(null))
  }

  if (_cachedInfos !== null) return _cachedInfos
  if (!_pendingInfosFetch) {
    _pendingInfosFetch = fetch(avecPreviewFetch('/api/site-info/'))
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        _cachedInfos = lireInfos(data)
        return _cachedInfos
      })
      .catch(() => {
        _cachedInfos = lireInfos(null)
        return _cachedInfos
      })
  }
  return _pendingInfosFetch
}

export async function resolveOrgName(explicit?: string): Promise<string> {
  if (explicit) return explicit
  return (await resolveInfosSite()).siteTitle
}

/**
 * La source des observations du tenant (`seo.data_provider`), repliée sur `GENERIC_DATA_PROVIDER`
 * comme dans les autres exports. Ne rejette jamais : une lecture impossible rend le défaut.
 */
export async function resolveDataProvider(): Promise<string> {
  return (await resolveInfosSite()).dataProvider
}

/**
 * Hook React : retourne `orgName` résolu (cache partagé). Valeur immédiate `'Mon Observatoire'`
 * (ou cache déjà chaud), mise à jour après le fetch `/api/site-info`. La capture survient au clic
 * utilisateur, bien après la résolution — le host reçoit le nom définitif.
 */
export function useOrgName(): string {
  const [name, setName] = useState<string>(_cachedInfos?.siteTitle ?? DEFAULT_ORG_NAME)
  useEffect(() => {
    let mounted = true
    resolveOrgName().then((n) => {
      if (mounted) setName(n)
    })
    return () => {
      mounted = false
    }
  }, [])
  return name
}
