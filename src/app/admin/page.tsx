// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Page d'accueil admin (story 12-1, D-s4 / AC4). `/admin` ne redirige plus vers
 * `/admin/identite` : c'est désormais la vraie page d'accueil. La garde `auth()`
 * existante est conservée telle quelle (le layout admin gère déjà la session).
 *
 * Server Component léger : lit le mode + les configs (dérive l'état des lieux) et les passe à
 * `AdminHomeClient`. Story backlog-admin-14a : ses réglages sont partis sur « Périmètre et
 * accueil » (`/admin/perimetre`) et « Présentation des fiches » (`/admin/fiches`). Story
 * backlog-admin-15 : l'Accueil est un tableau de bord, « État des lieux » puis « Reste à faire ».
 */
import { sessionAdmin } from '@/lib/sessionAdmin'
import { estSandboxAnonyme } from '@/lib/sandboxAdminGuards'
import { redirect } from 'next/navigation'
import { getAppMode, getDefaultWorld, getDefaultWorldStored, defaultWorldVerrouilleParEnv } from '@/lib/appMode'
import { getAdminConfigCached, estClePubliqueAdmin } from '@/lib/adminConfig'
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { AdminHomeClient } from '@/components/admin/AdminHomeClient'
import { nbTypesTerritoireProposes } from '@/lib/typesTerritoire'
import { getTypesTerritoire } from '@/lib/territoireConfigServeur'
import { formaterModifieLe } from '@/lib/formaterModifieLe'
import { resteAFaire } from '@/lib/resteAFaire'

export const dynamic = 'force-dynamic'

/**
 * Les lignes PUBLIQUES de `admin_config`, valeurs STOCKÉES (sans les défauts de `getAdminConfig`),
 * et la date de modification de l'observatoire = max(updated_at) sur ces mêmes lignes, affichée
 * « Modifié le » sur la carte « État des lieux ». `null` quand la base n'a pas répondu.
 *
 * ⛔ **Revue adverse BAS-3, 2026-09-03 — le `MAX(updated_at)` portait sur TOUTES les clés.**
 * C'est exactement la fuite que la story a fermée sur l'autre canal (`GET /api/admin/config`,
 * champ `updatedAt`), laissée ouverte sur la page que la même story vient d'ouvrir aux
 * anonymes. `admin_config` porte `admin_auth` (dont l'`updated_at` est la DATE DU DERNIER
 * CHANGEMENT DU MOT DE PASSE ADMIN) et `login_attempts` (que `checkAndIncrementAttempt`
 * réécrit à `NOW()` à CHAQUE tentative ratée) : sur l'instance de démonstration, la phrase
 * « Dernière modification le … » devenait un oracle en temps réel sur les tentatives de
 * connexion d'un attaquant, et lui disait quand le mot de passe avait tourné.
 *
 * ⛔ **Le prédicat est le MÊME que celui des valeurs, jamais une seconde liste** : c'est la
 * règle du dépôt sur cette clé (une deuxième vérité divergerait au premier ajout). On lit
 * donc les lignes et on filtre par `estClePubliqueAdmin`, plutôt qu'un `MAX` en SQL sur une
 * liste recopiée dans la requête. Story backlog-admin-15 : le « Reste à faire » lit les valeurs
 * de ces mêmes lignes, filtrées une seule fois ici (et de nouveau par `resteAFaire`, AC10).
 */
async function lireClesPubliques(): Promise<{ stocke: Record<string, unknown>; derniereModif: string | null } | null> {
  try {
    // AC-BAS-6 (backlog-admin-15) : la configuration RÉELLE de la base, jamais la charge d'un preview.
    const r = await pool.query(`SELECT key, value, updated_at FROM ${vm('admin_config')}`)
    const stocke: Record<string, unknown> = {}
    let d: Date | null = null
    for (const row of r.rows as { key: string; value: unknown; updated_at: Date | null }[]) {
      if (!estClePubliqueAdmin(row.key)) continue
      stocke[row.key] = row.value
      if (row.updated_at && (d === null || row.updated_at > d)) d = row.updated_at
    }
    // Story backlog-admin-13b (AC5) : le formateur unique, fuseau `Europe/Paris` fixé. L'ancien
    // `Intl.DateTimeFormat` local suivait le fuseau du conteneur et taisait l'heure.
    return { stocke, derniereModif: formaterModifieLe(d) }
  } catch {
    return null
  }
}

export default async function AdminPage() {
  const session = await sessionAdmin()
  // Story BAS-3 (AC1, T5) — l'accueil est la SEULE des quatre pages à garde propre qui
  // s'ouvre au bac à sable, et c'est la porte d'entrée de la démonstration : sans elle,
  // `/admin` redirigerait toujours vers `/admin/login` alors que les neuf autres écrans
  // s'affichent — une panne qui ressemble à un succès (D1).
  //
  // ⛔ Les trois autres (`securite`, `analytics`, `operator/reset-password`) gardent leur
  // `redirect('/admin/login')` NU, exprès (D5). Un futur lecteur y verra une redondance du
  // middleware : ce n'en est pas une, c'est la porte n°2. Le classement des quatre est
  // verrouillé par une garde statique (AC7, `sandboxPagesAdmin.bas3.test.ts`).
  if (!session && !estSandboxAnonyme(session)) redirect('/admin/login')

  // `getDefaultWorldStored()` (valeur STOCKÉE brute, `Monde | null`) : l'état des lieux dérive le
  // monde d'arrivée par `landingFor`, qui sait ce que vaut une préférence jamais choisie.
  const [appMode, defaultWorldStored, config, lues] = await Promise.all([
    getAppMode(),
    getDefaultWorldStored(),
    getAdminConfigCached(), // preview-cablage-exempt: l'ecran admin lit la config REELLE de la base, jamais un preview (BAS-0, decision 5)
    lireClesPubliques(),
  ])

  // Story backlog-admin-04a (AC9) — `APP_DEFAULT_WORLD` l'emporte sur la valeur stockée.
  // `getDefaultWorld()` sans argument rend la variable en premier : appelé seulement sous verrou,
  // il ne lit jamais la base.
  const mondeImposeParEnv = defaultWorldVerrouilleParEnv() ? await getDefaultWorld() : null
  // Story backlog-territoires-5 (D5-1) : compté sur la liste résolue, types de la base compris.
  const nbTerritoires = nbTypesTerritoireProposes(await getTypesTerritoire(config.territories_config))

  return (
    <AdminHomeClient
      mode={appMode}
      defaultWorld={defaultWorldStored}
      mondeImposeParEnv={mondeImposeParEnv}
      nbTerritoires={nbTerritoires}
      nbVisus={config.stats_config.filter((s) => s.enabled).length}
      derniereModif={lues?.derniereModif ?? null}
      // Base muette : `null`, pas `[]` (une lecture ratée n'est pas une instance sans reste à faire).
      resteAFaire={lues ? resteAFaire(lues.stocke, { mode: appMode, nbTypesTerritoire: nbTerritoires }) : null}
    />
  )
}
