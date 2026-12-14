// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'
import { autreOrigine, corpsDeclareJson, plafondAtteint, verifierImage } from '@/lib/shareImageCharge'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Route ouverte aux anonymes, comme le partage d'image : chaque garde borne ce qu'un inconnu peut
// faire grossir dans `share_images` (story backlog-revue-demo, AC1, constat B2-A-04). Corps JSON
// déclaré (un `text/plain` est une requête « simple », envoyée d'un autre site sans preflight),
// même origine, vraie image du format déclaré, puis plafond global.
// concordance-exempt: le COUNT du plafond décide d'un 429 et n'est jamais servi ; la réponse ne porte qu'un identifiant
export const POST = withSiteAccess(async function POST(req: Request) {
  if (!corpsDeclareJson(req.headers)) {
    return NextResponse.json({ error: 'Corps JSON attendu' }, { status: 415 })
  }
  if (autreOrigine(req)) {
    return NextResponse.json({ error: 'Origine refusée' }, { status: 403 })
  }

  let data: unknown
  try {
    const body = await req.json()
    data = body?.data
  } catch {
    return NextResponse.json({ error: 'JSON invalide' }, { status: 400 })
  }

  const verdict = verifierImage(data)
  if (!verdict.ok) return NextResponse.json({ error: verdict.error }, { status: verdict.status })

  const id = crypto.randomUUID()

  try {
    // Lecture du plafond juste avant l'écriture. Deux requêtes simultanées peuvent le dépasser
    // d'une image chacune : la borne vise un remplissage en boucle, pas l'octet près.
    // `octet_length` sur un texte TOASTé lit l'en-tête, sans décompresser la valeur.
    const quota = await pool.query(
      `SELECT COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '1 hour')::int AS recentes,
              COALESCE(SUM(octet_length(data)), 0)::bigint AS octets
       FROM ${vm('share_images')}
       WHERE created_at > NOW() - INTERVAL '30 days'`,
    )
    if (plafondAtteint(quota.rows[0] ?? { recentes: 0, octets: 0 })) {
      return NextResponse.json({ error: 'Trop d’images partagées, réessayer plus tard' }, { status: 429 })
    }
    await pool.query(
      `INSERT INTO ${vm('share_images')} (id, data) VALUES ($1, $2)`,
      [id, data]
    )
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('[share/image POST]', msg)
    if (msg.includes('does not exist') || msg.includes('relation')) {
      return NextResponse.json(
        { error: 'Table share_images manquante — exécuter scripts/create_web_share_images.sql sur la base' },
        { status: 503 }
      )
    }
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }

  // Nettoyage des images expirées (TTL 30 jours) — piggyback sur l'INSERT.
  // Best-effort silencieux côté utilisateur : si la purge échoue (lock, timeout, etc.) l'INSERT
  // reste valide et la prochaine requête retentera. Log ops pour visibilité si la purge échoue en boucle.
  pool.query(`DELETE FROM ${vm('share_images')} WHERE created_at < NOW() - INTERVAL '30 days'`)
    .catch((err) => console.error('[share/image] purge failed:', err))

  return NextResponse.json({ id })
}, ACCES)

// concordance-exempt: rend l'image stockée sous un identifiant, aucun chiffre
export const GET = withSiteAccess(async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get('id')

  if (!id || !UUID_RE.test(id)) {
    return NextResponse.json({ error: 'ID invalide' }, { status: 400 })
  }

  try {
    const result = await pool.query(
      `SELECT data FROM ${vm('share_images')} WHERE id = $1 AND created_at > NOW() - INTERVAL '30 days'`,
      [id]
    )
    if (result.rows.length === 0) {
      return NextResponse.json({ error: 'Image introuvable ou expirée' }, { status: 404 })
    }
    return NextResponse.json({ data: result.rows[0].data })
  } catch (err: unknown) {
    console.error('[share/image GET]', err instanceof Error ? err.message : err)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
