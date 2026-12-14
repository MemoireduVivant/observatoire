// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// site-access-exempt: gardé par NextAuth dans src/proxy.ts, 401 sans session ; l'anonyme du bac à sable reçoit le verdict de la barrière par refusLectureAdmin (backlog-revue-demo, AC4).
// Barrière d'accès d'une instance privée : liste figée dans siteAccessCablage.test.ts.
import { sessionAdmin } from '@/lib/sessionAdmin'
import { getAdminConfig, estClePubliqueAdmin } from '@/lib/adminConfig'
import { ecrireUneCleAdmin, requeteVersionsAdmin } from '@/lib/adminConfigEcriture'
import { formaterModifieLe } from '@/lib/formaterModifieLe'
import pool from '@/lib/db'
import { requireCsrfHeader } from '@/lib/csrf'
import { refusEcritureSandbox, refusLectureAdmin } from '@/lib/sandboxAdminGuards'

// ⚠️ La whitelist d'écriture `ALLOWED_API_KEYS`, les clés logiques et les invalidations par clé
// vivent dans `@/lib/adminConfigEcriture` (story backlog-admin-06) : cette route et la route par
// lot `./batch` les lisent au même endroit. Une route Next 15 ne peut pas exporter de constante.

export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const session = await sessionAdmin()
  // Story BAS-3 (AC2) — LECTURE ouverte au bac à sable : c'est la source de TOUS les écrans
  // admin. ⚠️ Aucun secret ne sort par ici, et ce n'est pas une promesse : `getAdminConfig()`
  // retire `admin_auth` et `site_access.hash` par whitelist (`PUBLIC_CONFIG_KEYS`) ET par
  // `delete` explicite, sur le chemin normal comme sur le chemin de repli (G3). ⛔ Ne PAS
  // ajouter de second filtre ici : il existe, il est commenté, et une deuxième vérité serait
  // désynchronisable au premier ajout de clé.
  const refusLecture = await refusLectureAdmin(session, req)
  if (refusLecture) return refusLecture

  const config = await getAdminConfig() // preview-cablage-exempt: l'ecran admin lit la config REELLE de la base, jamais un preview (BAS-0, decision 5)
  // `version` : le texte PostgreSQL d'`updated_at`, précision microseconde (story backlog-admin-06,
  // AC4). ⛔ Jamais dérivé d'un `Date` JS, qui tronque à la milliseconde : deux écritures dans la
  // même milliseconde auraient le même jeton, et la seconde passerait le contrôle de version.
  //
  // Story `backlog-sommaire-5` (AC4 ter) : une clé logique à PORTÉES (`layout_config_monde`) se
  // contrôle sur le jeton de chaque portée, `md5` du sous-objet CALCULÉ DANS LA BASE (texte jsonb
  // canonique ; jamais en JS, dont `JSON.stringify` n'a pas la même forme). Colonne `jetons`, un
  // objet par ligne qui en porte ; une ligne absente n'en sert aucun.
  const requete = requeteVersionsAdmin()
  const updatedAtResult = await pool.query(requete.sql, requete.params)
  const updatedAt: Record<string, string | null> = {}
  // Jeton opaque de version par clé de TABLE : une clé logique (`features_fiche`…) se contrôle sur
  // la version de sa clé de table (`features`, `kpi_placement`), sauf une clé à portées.
  const versions: Record<string, string | null> = {}
  for (const row of updatedAtResult.rows) {
    // ⚠️ Story BAS-3 (AC2) — MÊME filtre de lecture que celui des valeurs, appliqué ici aussi.
    // `config` était filtré par `PUBLIC_CONFIG_KEYS` ; `updatedAt` ne l'était pas, et portait
    // donc le nom de la clé `admin_auth` avec la DATE du dernier changement de mot de passe.
    // Inoffensif tant que la route exigeait une session — publié au monde dès que le bac à
    // sable l'ouvre. ⛔ Ce n'est PAS un second filtre : c'est le prédicat existant, exporté.
    if (!estClePubliqueAdmin(row.key as string)) continue
    // Story backlog-admin-13a (AC5) : le formateur unique, fuseau `Europe/Paris` fixé.
    updatedAt[row.key as string] = formaterModifieLe(row.updated_at as Date | null)
    versions[row.key as string] = typeof row.version === 'string' ? row.version : null
    if (row.jetons && typeof row.jetons === 'object') {
      for (const [nom, jeton] of Object.entries(row.jetons as Record<string, unknown>)) {
        versions[nom] = typeof jeton === 'string' ? jeton : null
      }
    }
  }

  // Une portée sans jeton (ligne absente) se sert `null` explicite : `undefined` voudrait dire
  // « aucun contrôle » côté lot, et deux premiers réglages concurrents s'écraseraient.
  for (const m of ['territoire', 'espece']) versions[`layout_config_monde.${m}`] ??= null

  return Response.json({ config, updatedAt, versions })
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

  let body: { key: string; data: unknown }
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const { key, data } = body
  if (!key || data === undefined) {
    return Response.json({ error: 'Missing key or data' }, { status: 400 })
  }

  // Story backlog-admin-06 (AC7) : la route unitaire DÉLÈGUE au noyau partagé avec la route par
  // lot (clés logiques interceptées avant la whitelist, validation, écriture, invalidations). Les
  // clés LOGIQUES (`features_fiche`, `features_especes`, `features_annee_debut`,
  // `features_territoire`, `kpi_placement_surface`) écrivent leur seul chemin par `jsonb_set` :
  // JAMAIS `saveAdminSection('features', …)`, qui remplacerait le `value` entier.
  const { statut, corps } = await ecrireUneCleAdmin(String(key), data)
  return Response.json(corps, { status: statut })
}
