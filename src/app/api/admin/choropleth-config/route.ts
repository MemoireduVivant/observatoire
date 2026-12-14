// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// site-access-exempt: gardé par NextAuth dans src/proxy.ts, 401 sans session ; l'anonyme du bac à sable reçoit le verdict de la barrière par refusLectureAdmin (backlog-revue-demo, AC4).
// Barrière d'accès d'une instance privée : liste figée dans siteAccessCablage.test.ts.
import { sessionAdmin } from '@/lib/sessionAdmin'
import pool from '@/lib/db'
import { vm, DB_SCHEMA } from '@/lib/dbSchema'
import { messageTableAbsente } from '@/lib/adminMessagesEcriture'
import { requireCsrfHeader } from '@/lib/csrf'
import { refusEcritureSandbox, refusLectureAdmin } from '@/lib/sandboxAdminGuards'
import { DEFAULT_CHOROPLETH_CONFIG, deriveEndpoints } from '@/lib/choroplethColors'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

// ⚠️ **ROUTE SANS APPELANT depuis la story `backlog-admin-05`, GARDÉE avec sa raison (AC9, AC10).**
// Le style de la carte est la clé `admin_config['choropleth_style']` : `/admin/carte` l'écrit par
// `useAdminConfig.save`, l'accueil le reçoit résolu par `/api/choropleth-ui`, et la table
// `choropleth_config` n'est plus que LUE par le shim serveur (`lireStyleStocke`) tant que la clé
// est absente. Aucun écran, aucun loader n'appelle plus cette route.
// Pourquoi elle reste : elle disparaît AVEC sa table, instance par instance d'après
// `docs/instances/parc.yaml`, une fois la clé présente et vérifiée sur chaque instance (condition
// écrite dans `docs/admin-config/choropleth-style.md`). Retirer la route sans la table, puis la
// table sans la route, ferait deux chantiers de nettoyage au lieu d'un, sur chaque instance.
// ⛔ Ne pas la rebrancher sur un écran : une écriture ici est MASQUÉE par la clé dès qu'elle
// existe (le shim ne lit que l'absence). L'admin verrait « enregistré », la carte resterait.
// Ses gardes du bac à sable restent en place tant qu'elle vit (classement
// `sandboxRoutesAdmin.bas3.test.ts`, contrat AC-BAS-2).

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/
// Contour nullable (E5) : `null` sur les deux tons ⇒ repli sur le contour global
// theme.polygon_color_{ton}. Un hex cassé passé à MapLibre fait disparaître la couche
// EN SILENCE — c'est exactement ce que Zod intercepte (AC6, 400 bruyant).
const outlineColor = z.string().regex(HEX_COLOR, 'Couleur hexadécimale invalide').nullable()

// Story backlog-choropleth-e — `ramp` (multi-stop) est la SOURCE DE VÉRITÉ (E2).
// `color_start`/`color_end` NE sont PAS acceptés du client : ils sont recalculés
// serveur depuis ramp[0]/ramp[last] (jamais confiance au client pour les tenir synchro).
const putSchema = z.object({
  metric: z.enum(['obs', 'species']),
  ramp: z.array(z.string().regex(HEX_COLOR, 'Couleur hexadécimale invalide')).min(2, 'La rampe doit compter au moins 2 couleurs'),
  fill_opacity: z.number().min(0).max(1),
  outline_color_light: outlineColor,
  outline_color_dark: outlineColor,
})

export async function GET(req: Request) {
  const session = await sessionAdmin()
  // Story BAS-3 (AC2) — LECTURE ouverte au bac à sable : `/admin/carte` chargeait
  // `loadAdminConfig` PUIS celle-ci, en séquence (jusqu'à la story backlog-admin-05). Ouverture
  // conservée tant que la route vit : elle ne sert que des couleurs, que `/api/choropleth-ui`
  // sert de toute façon résolues à tout visiteur depuis cette même story.
  const refusLecture = await refusLectureAdmin(session, req)
  if (refusLecture) return refusLecture

  try {
    // ⚠️ AC7 : la SELECT lit les colonnes de style enrichies. Une colonne ABSENTE
    // (instance non migrée) lève un 42703 — PAS de fallback gracieux (≠ VM/42P01) :
    // la migration est un AC de déploiement DUR. Seul le 42P01 (table entière absente)
    // retombe sur les défauts.
    const { rows } = await pool.query(
      `SELECT metric, color_start, color_end, ramp, fill_opacity, outline_color_light, outline_color_dark
       FROM ${vm('choropleth_config')} ORDER BY metric`
    )
    return Response.json(rows)
  } catch (e) {
    if ((e as { code?: string }).code === '42P01') {
      return Response.json(DEFAULT_CHOROPLETH_CONFIG)
    }
    console.error('[admin/choropleth-config GET] error:', e)
    return Response.json({ error: 'Erreur de chargement' }, { status: 500 })
  }
}

export async function PUT(req: Request) {
  const csrfError = requireCsrfHeader(req)
  if (csrfError) return csrfError

  const session = await sessionAdmin()
  if (!session) {
    // Story BAS-3 (D3, AC3) — ordre canonique : CSRF, puis `auth()`, puis le refus du bac à
    // sable, puis le 401 habituel. ⛔ Écrire le refus AVANT `auth()` fermerait l'écriture à
    // l'exploitant lui-même, sur sa propre instance de démonstration, sans message
    // compréhensible (AC6). Le prédicat est « PAS de session ET sandbox », jamais « sandbox ».
    const refus = refusEcritureSandbox()
    if (refus) return refus
    return Response.json({ error: 'Non autorisé' }, { status: 401 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'JSON invalide' }, { status: 400 })
  }

  const parsed = putSchema.safeParse(body)
  if (!parsed.success) {
    return Response.json({ error: parsed.error.flatten() }, { status: 400 })
  }

  const { metric, ramp, fill_opacity, outline_color_light, outline_color_dark } = parsed.data
  // E2 : color_start/end sont des dérivés legacy, recalculés SERVEUR depuis la rampe.
  const { color_start, color_end } = deriveEndpoints(ramp)

  try {
    await pool.query(
      `INSERT INTO ${vm('choropleth_config')}
         (metric, color_start, color_end, ramp, fill_opacity, outline_color_light, outline_color_dark, updated_at)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, NOW())
       ON CONFLICT (metric) DO UPDATE SET
         color_start         = EXCLUDED.color_start,
         color_end           = EXCLUDED.color_end,
         ramp                = EXCLUDED.ramp,
         fill_opacity        = EXCLUDED.fill_opacity,
         outline_color_light = EXCLUDED.outline_color_light,
         outline_color_dark  = EXCLUDED.outline_color_dark,
         updated_at          = NOW()`,
      [metric, color_start, color_end, JSON.stringify(ramp), fill_opacity, outline_color_light, outline_color_dark]
    )
    return Response.json({ ok: true })
  } catch (e) {
    console.error('[admin/choropleth-config PUT] error:', e)
    // Story backlog-admin-06 (AC13, reprise des AC1 et AC2 de `backlog-admin-messages-erreur-cause`,
    // la route étant gardée par la story 05). La table absente est la seule cause que cette route
    // sait isoler : elle se NOMME (table, schéma du tenant, script à rejouer). ⛔ Statut 500
    // INCHANGÉ : écrire dans une table absente n'a pas de repli honnête, on change ce que le message
    // dit, pas ce que la route fait. ⛔ Jamais le texte brut de l'exception PostgreSQL. Toute autre
    // cause garde le message générique (D7 : pas de phrase précise sur une détection approximative).
    if ((e as { code?: string }).code === '42P01') {
      return Response.json(
        { error: messageTableAbsente('choropleth_config', DB_SCHEMA, 'scripts/create_web_choropleth_config.sql') },
        { status: 500 }
      )
    }
    return Response.json({ error: 'Erreur de sauvegarde' }, { status: 500 })
  }
}
