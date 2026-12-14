// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// Implémenté en API Route serverless (pas Edge Function) — compatibilité WASM Netlify garantie.
// Migration vers Edge Function possible ultérieurement si perf nécessaire.

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

import { NextResponse } from 'next/server'
import pool from '@/lib/db'
// B11 — triage des coupures d'infrastructure, extrait une fois pour les 17 routes du répertoire.
import { reponseCoupure } from '@/lib/reponseCoupure'
import { libelleTypeServeur, resolveTerritoireConfig } from '@/lib/territoireConfigServeur'
// Story BAS-1 (AC2, G5) — porte UNIQUE des surfaces publiques. ⚠️ Cette route lisait
// `getAdminConfig()` en LIVE : le câblage ne change donc RIEN à son coût (l'aiguillage
// fait exactement le même appel sur le chemin preview).
// ⚠️ Effet DIFFÉRÉ : cette route est atteinte par un LIEN, qui ne porte pas encore le
// paramètre — c'est BAS-1bis. Le câblage n'est pas raté, il attend son émetteur.
// ⚠️ Variante FRAÎCHE de la porte (correctif de revue adverse du 2026-09-03) : cette route
// lisait `getAdminConfig()` en LIVE, et `getAdminConfigCached` interdit lui-même son usage
// dans un Route Handler. La porte standard l'y aurait fait basculer, avec une staleness
// NON BORNÉE sur un déploiement multi-conteneurs (`revalidateTag` est process-local).
import { getAdminConfigForRequestFrais, requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { entetesSelonPreview } from '@/lib/cacheHeaders'
import { loadFont } from '@/lib/fontCache'
import { octetsDeReponse } from '@/lib/octetsDeReponse'
import { resolveTheme, resolveThemeVars } from '@/lib/themeResolve'
import satori from 'satori'
import { Resvg } from '@resvg/resvg-js'
import React from 'react'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'
import { lireHomonymes, libelleDepuisHomonymes, type FaitsHomonyme } from '@/lib/libelleZoneServeur'

const FILTER_SUMMARY_MAX_CHARS = 50
const FILTER_PARAM_MAX_CHARS = 200

function formatNumber(n: number): string {
  return n.toLocaleString('fr-FR')
}

function truncate(s: string, max: number): string {
  if (s.length <= max) return s
  return s.slice(0, Math.max(0, max - 1)).trimEnd() + '…'
}

function hexToRgba(hex: string, alpha: number): string {
  const h = (hex || '').replace('#', '')
  if (h.length !== 6) return `rgba(0, 0, 0, ${alpha})`
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function buildSiteLabel(seo: { title?: string }): string {
  return (seo.title ?? '').trim() || 'Mon Observatoire'
}

// Lucide Leaf — viewBox 0 0 24 24, stroke 2px round
function LeafIcon({ size, color }: { size: number; color: string }) {
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: color,
      strokeWidth: 2,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    },
    React.createElement('path', {
      d: 'M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z',
    }),
    React.createElement('path', { d: 'M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12' })
  )
}

// Lucide Eye — viewBox 0 0 24 24, stroke 2px round
function EyeIcon({ size, color }: { size: number; color: string }) {
  return React.createElement(
    'svg',
    {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: color,
      strokeWidth: 2,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
    },
    React.createElement('path', {
      d: 'M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0',
    }),
    React.createElement('circle', { cx: '12', cy: '12', r: '3' })
  )
}

function BadgeLayout({
  nomZone,
  typeLabel,
  nbEspeces,
  totalObs,
  bgStart,
  bgEnd,
  accent,
  onAccent,
  icon,
  siteLabel,
  filterSummary,
}: {
  nomZone: string
  typeLabel: string
  nbEspeces: number
  totalObs: number
  bgStart: string
  bgEnd: string
  accent: string
  /** Texte de la pastille « Filtré », posé sur l'accent (`--color-on-accent`, story backlog-admin-29). */
  onAccent: string
  icon: string
  siteLabel: string
  filterSummary?: string
}) {
  // Fond inspiré du dashboard : 2 taches radiales (warm bgStart + cool bgEnd) sur base claire
  const blob1 = hexToRgba(bgStart, 0.55)
  const blob2 = hexToRgba(bgEnd, 0.55)
  const isFiltered = Boolean(filterSummary)
  const filterTrunc = filterSummary ? truncate(filterSummary, FILTER_SUMMARY_MAX_CHARS) : ''

  // En-tête haut : type + pastille Filtré (si applicable)
  const headerTopChildren: React.ReactNode[] = [
    React.createElement(
      'span',
      {
        key: 'type',
        style: {
          fontSize: 9,
          color: accent,
          letterSpacing: 0.6,
          textTransform: 'uppercase',
          fontWeight: 700,
        },
      },
      typeLabel
    ),
  ]
  if (isFiltered) {
    headerTopChildren.push(
      React.createElement(
        'span',
        {
          key: 'pill',
          style: {
            fontSize: 8,
            color: onAccent,
            backgroundColor: accent,
            borderRadius: 999,
            padding: '1px 6px',
            letterSpacing: 0.32,
            textTransform: 'uppercase',
            fontWeight: 700,
            whiteSpace: 'nowrap',
          },
        },
        'Filtré'
      )
    )
  }

  const headerBlock = React.createElement(
    'div',
    { style: { display: 'flex', flexDirection: 'column', gap: 1 } },
    React.createElement(
      'div',
      {
        style: {
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
        },
      },
      ...headerTopChildren
    ),
    React.createElement(
      'span',
      {
        style: {
          fontSize: 16,
          fontWeight: 700,
          color: '#1f2937',
          lineHeight: 1.2,
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          textOverflow: 'ellipsis',
          maxWidth: 268,
        },
      },
      nomZone
    )
  )

  const separator = React.createElement('div', {
    style: {
      display: 'flex',
      height: 1,
      backgroundColor: 'rgba(31, 41, 55, 0.10)',
      width: '100%',
    },
  })

  const statsBlock = React.createElement(
    'div',
    {
      style: {
        display: 'flex',
        flexDirection: 'row',
        gap: 14,
        alignItems: 'center',
      },
    },
    React.createElement(
      'div',
      { style: { display: 'flex', alignItems: 'center', gap: 5 } },
      LeafIcon({ size: 13, color: icon }),
      React.createElement(
        'span',
        { style: { fontSize: 12, color: '#374151', fontWeight: 600 } },
        `${formatNumber(nbEspeces)} espèce${nbEspeces !== 1 ? 's' : ''}`
      )
    ),
    React.createElement(
      'div',
      { style: { display: 'flex', alignItems: 'center', gap: 5 } },
      EyeIcon({ size: 13, color: icon }),
      React.createElement(
        'span',
        { style: { fontSize: 12, color: '#374151', fontWeight: 600 } },
        `${formatNumber(totalObs)} obs.`
      )
    )
  )

  const filterLine = isFiltered
    ? React.createElement(
        'span',
        {
          style: {
            fontSize: 9,
            color: '#4b5563',
            lineHeight: 1.2,
            overflow: 'hidden',
            whiteSpace: 'nowrap',
            textOverflow: 'ellipsis',
            maxWidth: 268,
            fontStyle: 'italic',
          },
        },
        filterTrunc
      )
    : null

  const footer = React.createElement(
    'span',
    {
      style: {
        fontSize: 8,
        color: '#6b7280',
        letterSpacing: 0.3,
        overflow: 'hidden',
        whiteSpace: 'nowrap',
        textOverflow: 'ellipsis',
        maxWidth: 268,
      },
    },
    siteLabel
  )

  const glassChildren: React.ReactNode[] = [headerBlock, separator, statsBlock]
  if (filterLine) glassChildren.push(filterLine)
  glassChildren.push(footer)

  return React.createElement(
    'div',
    {
      style: {
        display: 'flex',
        width: 300,
        height: 120,
        backgroundColor: '#f3f4f6',
        backgroundImage: `radial-gradient(circle at 0% 0%, ${blob1} 0%, transparent 60%), radial-gradient(circle at 100% 100%, ${blob2} 0%, transparent 65%)`,
        borderRadius: 12,
        padding: 8,
        boxSizing: 'border-box',
        fontFamily: 'Inter',
      },
    },
    React.createElement(
      'div',
      {
        style: {
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          backgroundColor: 'rgba(255, 255, 255, 0.82)',
          borderRadius: 8,
          padding: '10px 14px',
          justifyContent: 'space-between',
        },
      },
      ...glassChildren
    )
  )
}

export const GET = withSiteAccess(async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type')
  const code = searchParams.get('code')
  const filtersRaw = searchParams.get('filters')

  if (!type) {
    return NextResponse.json({ error: 'type invalide' }, { status: 400 })
  }

  if (!code) {
    return NextResponse.json({ error: 'code manquant' }, { status: 400 })
  }

  // Borner le code pour éviter des requêtes DoS avec des codes de 10 000 caractères
  if (!/^[A-Za-z0-9_\-]{1,32}$/.test(code)) {
    return NextResponse.json({ error: 'code invalide' }, { status: 400 })
  }

  // Borner le résumé filtres (anti-DoS) — ignoré silencieusement si trop long
  let filterSummary: string | undefined
  if (filtersRaw && filtersRaw.length <= FILTER_PARAM_MAX_CHARS) {
    const trimmed = filtersRaw.trim()
    if (trimmed.length > 0) filterSummary = trimmed
  }

  const config = await resolveTerritoireConfig(type)
  if (!config) {
    return NextResponse.json({ error: 'type invalide' }, { status: 400 })
  }

  // Story backlog-territoires-5 (D5-8) : le libellé du registre pour un type générique.
  const typeLabel = await libelleTypeServeur(type, 'singulier')

  // Charger les couleurs du thème (fallback DEFAULT_ADMIN_CONFIG en cas d'erreur DB)
  const adminConfig = await getAdminConfigForRequestFrais()
  // Couleurs du thème : le noyau `themeResolve.ts` (story backlog-admin-07), celui qui pose les
  // variables de `layout.tsx`. ⛔ Plus de copie locale de l'algorithme (garde `themeReplisCablage`).
  const themeVars = resolveThemeVars(resolveTheme(adminConfig.theme))
  const bgStart = themeVars['--color-bg-gradient-start']
  const bgEnd = themeVars['--color-bg-gradient-end']
  const accent = themeVars['--color-accent']
  const onAccent = themeVars['--color-on-accent']
  const icon = themeVars['--color-icon']
  const siteLabel = buildSiteLabel(adminConfig.seo)

  // Requête SQL — config.vm, config.codeCol, config.nomCol sont des constantes statiques (interpolation sûre)
  let sql: string
  let params: string[]

  if (config.typeVal && config.typeCol) {
    sql = `
      SELECT
        MAX(${config.nomCol}) AS nom_zone,
        SUM(nb_obs)           AS total_obs,
        COUNT(DISTINCT cd_ref_sp) AS nb_especes  -- [20-2] repli sous-espèce → espèce parente
      FROM ${config.vm}
      WHERE ${config.codeCol} = $1
        AND ${config.typeCol} = $2
    `
    params = [code, config.typeVal]
  } else {
    sql = `
      SELECT
        MAX(${config.nomCol}) AS nom_zone,
        SUM(nb_obs)           AS total_obs,
        COUNT(DISTINCT cd_ref_sp) AS nb_especes  -- [20-2] repli sous-espèce → espèce parente
      FROM ${config.vm}
      WHERE ${config.codeCol} = $1
    `
    params = [code]
  }

  let result
  // Story `backlog-communes-homonymes-departement` (AC4) : le badge nomme la zone comme la liste,
  // « Abancourt (Nord) ». Table absente : le nom nu.
  let homonymes: Map<string, FaitsHomonyme>
  try {
    ;[result, homonymes] = await Promise.all([pool.query(sql, params), lireHomonymes(config.areaTypeCode, [code])])
  } catch (error) {
    // ⛔ **B11 — ce `catch` s'écrivait `catch {`, SANS lier l'erreur.** Elle n'était donc même
    // pas DISPONIBLE pour être triée : une famine du pool sortait en « Erreur serveur » nu, sur
    // la seule route du répertoire qu'un tiers peut intégrer dans sa page.
    //
    // ⚠️ La réponse d'erreur reste du **JSON** alors que la route rend d'ordinaire un PNG :
    // c'est la forme qu'elle avait déjà, elle n'est pas changée ici (D5).
    const coupure = reponseCoupure(error, { route: 'territoires/badge', type, code })
    if (coupure) return coupure
    console.error('Erreur API territoires/badge:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
  const row = result.rows[0]

  const nomZone: string = row?.nom_zone ? libelleDepuisHomonymes({ code, nom: row.nom_zone }, homonymes) : code
  const totalObs: number = Number(row?.total_obs ?? 0)
  const nbEspeces: number = Number(row?.nb_especes ?? 0)

  // Chargement de la police locale (cache module-level — cf. src/lib/fontCache.ts)
  let fontData: Buffer
  try {
    fontData = loadFont('Inter-Regular.ttf')
  } catch (err) {
    console.error('[badge] loadFont failed:', err)
    // coupure-exempt: chargement de police locale (fontCache) — aucune requête de base, une police manquante n'est pas une panne d'infrastructure réessayable (B11/D5)
    return NextResponse.json({ error: 'Impossible de charger la police' }, { status: 500 })
  }

  // Génération SVG avec satori
  let svg: string
  try {
    svg = await satori(
      BadgeLayout({
        nomZone,
        typeLabel,
        nbEspeces,
        totalObs,
        bgStart,
        bgEnd,
        accent,
        onAccent,
        icon,
        siteLabel,
        filterSummary,
      }) as React.ReactNode,
      {
        width: 300,
        height: 120,
        fonts: [
          {
            name: 'Inter',
            data: fontData,
            weight: 400,
            style: 'normal',
          },
        ],
      }
    )
  } catch {
    // coupure-exempt: rendu SVG par satori — aucune requête de base (B11/D5)
    return NextResponse.json({ error: 'Erreur génération SVG' }, { status: 500 })
  }

  // Conversion SVG → PNG
  let pngBuffer: Uint8Array
  try {
    const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: 300 } })
    pngBuffer = resvg.render().asPng()
  } catch {
    // coupure-exempt: rasterisation PNG par resvg — aucune requête de base (B11/D5)
    return NextResponse.json({ error: 'Erreur rendu PNG' }, { status: 500 })
  }

  // Badge quasi-statique : cache long côté CDN/Edge, stale-while-revalidate pour fraîcheur transparente
  //
  // ⛔ **FUITE FRANCHE FERMÉE PAR BAS-2 (D6/AC8), et elle n'attendait AUCUN `fetch`.** Cette
  // route lit `getAdminConfigForRequestFrais()` et en tire les couleurs du thème (`resolveThemeVars(resolveTheme(adminConfig.theme))`)
  // et `buildSiteLabel(adminConfig.seo)` — deux clés **prévisualisables depuis BAS-0**, toutes
  // deux PEINTES dans le PNG rendu ci-dessus. Elle écrit par ailleurs son `s-maxage` **en
  // littéral** (pas de constante `CACHE_*`, pas de `netlify-vary` du tout), ce qui la rendait
  // invisible à toute recherche par constante.
  //
  // ⚠️ **Sa fuite N'EST PAS celle des autres routes, et la nuance décide du remède** (précision
  // de revue adverse, 2026-09-04 — la version d'origine de ce commentaire disait « servie à tous
  // les autres », ce qui est faux ici). Les 8 autres routes fuient par un `netlify-vary` **fermé**
  // qui fait COLLAPSER l'URL nue et l'URL prévisualisée sur la même entrée CDN. Celle-ci n'a
  // aucun `netlify-vary` : le CDN varie donc sur la query string entière, et l'URL nue garde son
  // image propre. Ce qu'elle dépose dans le cache PARTAGÉ, c'est l'image prévisualisée servie
  // 24 h à **tout porteur du même lien** — un lien que BAS-4 est précisément fait pour partager.
  //
  // ⇒ Moins grave d'un cran, indésirable pareil : une réponse prévisualisée est servie à UN
  // visiteur, elle n'a rien à faire dans un cache partagé, quelle que soit sa clé. Elle n'a par
  // ailleurs aucun appelant client dans `src/**` (le snippet d'intégration l'atteint par une URL
  // externe) : aucun inventaire de `fetch` ne pouvait la trouver, c'est le rideau AC7 qui la
  // désigne.
  //
  // ⚠️ `entetesSelonPreview` **remplace** le régime, elle ne le neutralise pas — et elle ne
  // connaît rien au 304. Ici il n'y a pas d'ETag, donc la poser suffit.
  const enPreview = await requetePorteUnPreview()
  // Depuis TypeScript 5.9, un `Uint8Array` dont le tampon peut être partagé n'est plus un
  // `BodyInit` (notes de version de 5.9) : `octetsDeReponse` le type après vérification, sans copie.
  return new Response(octetsDeReponse(pngBuffer), {
    headers: {
      'Content-Type': 'image/png',
      ...entetesSelonPreview(
        { 'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400' },
        enPreview
      ),
    },
  })
}, ACCES)
