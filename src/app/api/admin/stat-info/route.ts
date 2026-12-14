// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// site-access-exempt: gardé par NextAuth dans src/proxy.ts, 401 sans session ; l'anonyme du bac à sable reçoit le verdict de la barrière par refusLectureAdmin (backlog-revue-demo, AC4).
// Barrière d'accès d'une instance privée : liste figée dans siteAccessCablage.test.ts.
import { sessionAdmin } from '@/lib/sessionAdmin'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { requireCsrfHeader } from '@/lib/csrf'
import { refusEcritureSandbox, refusLectureAdmin } from '@/lib/sandboxAdminGuards'
import { statInfoRequestSchema, type StatInfoOverride, type StatInfoWorld } from '@/lib/statInfoTypes'

export const dynamic = 'force-dynamic'

// Param REQUIS `req: Request` (ni optionnel `req?`, ni à valeur par défaut) : Next.js
// type-check les route handlers en exigeant `Request | NextRequest` pour le 1ᵉʳ argument
// et rejette toute forme optionnelle (`Request | undefined`). Les appels de test qui
// veulent le comportement « sans ?world= » passent une Request minimale sans query.
export async function GET(req: Request) {
  const session = await sessionAdmin()
  // Story BAS-3 (AC2) — LECTURE ouverte au bac à sable : `/admin/statistiques` la charge en
  // `Promise.all` avec `loadAdminConfig`. Les deux doivent être ouvertes ENSEMBLE, sinon
  // l'écran part à mi-chargement (G4).
  const refusLecture = await refusLectureAdmin(session, req)
  if (refusLecture) return refusLecture

  // story 19-17 — GET world-aware : l'écran admin `?monde=especes` charge le slice
  // `fiche`, l'écran territoire le slice `territoire` (défaut). Filtre explicite sur
  // `world` pour ne jamais mélanger les deux textes d'une clé promue sous la même `stat_key`.
  // story 19-18 (réparation) — validé par le MÊME schéma Zod que POST (`z.enum(...).default(...)`)
  // au lieu d'un ternaire ad-hoc qui coerçait silencieusement toute valeur invalide vers
  // 'territoire' : une valeur hors whitelist est désormais rejetée en 400 plutôt qu'absorbée.
  const worldParam = new URL(req.url).searchParams.get('world') ?? undefined
  const worldParsed = statInfoRequestSchema.shape.world.safeParse(worldParam)
  if (!worldParsed.success) {
    return Response.json({ error: 'Paramètre world invalide' }, { status: 400 })
  }
  const world: StatInfoWorld = worldParsed.data

  try {
    const { rows } = await pool.query(
      `SELECT stat_key, abscisse, ordonnee, methode, interet FROM ${vm('stat_info_overrides')} WHERE world = $1`,
      [world]
    )
    const result: Record<string, StatInfoOverride> = {}
    for (const row of rows) {
      const override: StatInfoOverride = {}
      if (row.abscisse) override.abscisse = row.abscisse
      if (row.ordonnee) override.ordonnee = row.ordonnee
      if (row.methode)  override.methode  = row.methode
      if (row.interet)  override.interet  = row.interet
      if (Object.keys(override).length > 0) {
        result[row.stat_key as string] = override
      }
    }
    return Response.json(result)
  } catch (e) {
    // Table absente (déploiement sans migration) → fallback silencieux
    if ((e as { code?: string }).code === '42P01') {
      return Response.json({}, { status: 200 })
    }
    console.error('[admin/stat-info GET] error:', e)
    return Response.json({ error: 'Erreur de chargement' }, { status: 500 })
  }
}

export async function POST(req: Request) {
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
    return Response.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const parsed = statInfoRequestSchema.safeParse(body)
  if (!parsed.success) {
    return Response.json({ error: parsed.error.flatten() }, { status: 400 })
  }

  const { world, stat_key, data } = parsed.data
  const abscisse = data.abscisse?.trim() || null
  const ordonnee = data.ordonnee?.trim() || null
  const methode  = data.methode?.trim()  || null
  const interet  = data.interet?.trim()  || null

  try {
    // story 19-15 — upsert sur la PK composite `(world, stat_key)`. Paramètres positionnels
    // désormais dans le MÊME ordre que les colonnes (story 19-18, réparation) — l'ancien
    // `world` en `$6` en tête de `VALUES` était un piège de maintenance (tout ajout/retrait
    // de colonne futur risquait un décalage silencieux).
    const { rows } = await pool.query<{ updated_at: Date }>(
      `INSERT INTO ${vm('stat_info_overrides')} (world, stat_key, abscisse, ordonnee, methode, interet, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (world, stat_key) DO UPDATE SET
         abscisse   = EXCLUDED.abscisse,
         ordonnee   = EXCLUDED.ordonnee,
         methode    = EXCLUDED.methode,
         interet    = EXCLUDED.interet,
         updated_at = NOW()
       RETURNING updated_at`,
      [world, stat_key, abscisse, ordonnee, methode, interet]
    )
    return Response.json({ updated_at: rows[0].updated_at })
  } catch (e) {
    console.error('[admin/stat-info POST] error:', e)
    return Response.json({ error: 'Erreur de sauvegarde' }, { status: 500 })
  }
}
