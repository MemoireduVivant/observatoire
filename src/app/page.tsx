// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Racine `/` — Server Component léger (story 12-1, D-s2).
 *
 * Remplace l'ancien redirect statique 308 `/` → `/territoires` (retiré de
 * `next.config.js`). Redirige désormais en **307** (`redirect()` sur GET) vers la
 * cible d'atterrissage résolue par `landingFor(mode, preferred)` :
 *   - `territoire` → `/territoires/` · `espece` → `/especes/` (le périmètre tranche)
 *   - `dual`       → le monde choisi par le tenant (`admin_config['default_world']`),
 *                    `/territoires/` par défaut (statu quo, aucune migration).
 *
 * 307 (et non 308) car la config peut changer (D4/D8 : jamais de permanent pour un
 * comportement piloté par l'admin). Fail-open ⇒ `/territoires/` si la DB est
 * indisponible (aucune page cassée).
 *
 * ⚠️ **Seul call-site de `landingFor` qui ÉMET la redirection** (l'autre importeur
 * whitelisté, `AdminHomeClient`, ne fait que l'afficher). La garde de périmètre
 * (`assertMondeActif`) utilise `homeFor`, qui ne connaît pas la préférence tenant.
 * Tenu par un test d'import-site dans `src/lib/__tests__/appMode.test.ts`.
 *
 * La query string est préservée (mode preview admin `/?preview=<base64>` → suit
 * vers `/territoires/?preview=…`, idiome conservé depuis 10-3).
 *
 * Depuis la story `backlog-admin-04a`, la cible lit AUSSI le mode et le monde prévisualisés :
 * `/?preview=<charge portant default_world: espece>` part vers `/especes/?preview=…`. Les deux
 * valeurs viennent de la porte et passent EN ARGUMENT aux résolveurs (environnement d'abord).
 */
import { redirect } from 'next/navigation'
import { getAppMode, getDefaultWorld, landingFor } from '@/lib/appMode'
import { getMondesPrevisualises } from '@/lib/adminConfigEffective'

export const dynamic = 'force-dynamic'

interface RootPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

/** Sérialise les searchParams en query string (préserve `?preview=`, etc.). */
function buildQueryString(params: Record<string, string | string[] | undefined>): string {
  const sp = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue
    if (Array.isArray(value)) value.forEach((v) => sp.append(key, v))
    else sp.append(key, value)
  }
  const qs = sp.toString()
  return qs ? `?${qs}` : ''
}

export default async function RootPage({ searchParams }: RootPageProps) {
  // L'aperçu ne lit qu'un header (aucune requête base) : l'attendre d'abord ne coûte rien.
  const apercu = await getMondesPrevisualises()
  // ⚠️ Les trois lectures dans le MÊME Promise.all : enchaîner `getDefaultWorld()` après
  // `getAppMode()` ajouterait un aller-retour DB séquentiel sur le chemin le plus chaud du
  // site (l'atterrissage sur l'adresse nue).
  const [mode, preferred, params] = await Promise.all([
    getAppMode(apercu.appMode),
    getDefaultWorld(apercu.defaultWorld),
    searchParams,
  ])
  // preview-lien-exempt: `buildQueryString(params)` REPORTE la query string entière (idiome 10-3) — c'est le seul geste de préservation qui préexistait à BAS-1bis (G5), et le doubler TUERAIT le preview (`getAll().length !== 1`).
  redirect(`${landingFor(mode, preferred)}${buildQueryString(params)}`)
}
