// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Région de référence du tenant — résolution serveur (story prep-postepic10-7).
 *
 * Lit `admin_config['region_ref'].cd_sig` (codes SINP/INSEE de
 * `taxonomie.v_bdc_status` comptés comme « régionaux courants » : LRR
 * `INSEER<code>`, ZDET `INSEED<code>`) et le normalise en MAJUSCULES pour un
 * matching insensible à la casse côté TS (`classifyStatuts`) et SQL
 * (`upper(cd_sig) = ANY($N)`).
 *
 * Défaut NEUTRE (`[]`) : instance sans `region_ref` configurée ⇒ aucune LRR/ZDET
 * priorisée comme régionale courante (jamais Picardie par défaut, AC3). Robuste à
 * une DB indisponible — `getAdminConfig` retourne déjà `DEFAULT_ADMIN_CONFIG`
 * (region_ref vide) en cas d'erreur.
 *
 * Module isolé (et non un helper d'`adminConfig.ts`) pour être mockable simplement
 * dans les tests des routes catalogue sans intercepter `pool.query`.
 */
import { cache } from 'react'
// Story BAS-1 (AC2, D4) — porte UNIQUE des surfaces publiques.
// ✅ **Effet EFFECTIF depuis BAS-2 (2026-09-04)** — la note « effet différé » est CADUQUE. Ce
// helper n'est appelé depuis aucune page, seulement depuis 5 routes API et un service ; ces
// routes sont désormais atteintes décorées (`avecPreviewFetch`), donc changer la région de
// référence rebat bien le classement des Listes rouges à l'écran.
// ⛔ Corollaire à NE PAS perdre : ces routes servent un cache PARTAGÉ. Toute route qui appelle
// ce helper doit poser `entetesSelonPreview(` — rideau `previewCacheCablage.test.ts` (AC7).
import { getAdminConfigForRequest, estSignalDeRenduDynamique } from './adminConfigEffective'

/**
 * La région de référence d'une configuration DÉJÀ LUE, normalisée (rognée, majuscules).
 *
 * ⚠️ **Une seule dérivation pour les routes et pour les pages** (story
 * `backlog-lr-territoire-verdict-partage`, AC5) : les pages territoire la passent au client, qui
 * choisit la Liste rouge de chaque espèce avec elle. Deux normalisations écrites à la main
 * divergeraient au premier ajustement, et la Liste rouge régionale du tenant se classerait dans
 * deux portées selon la surface : la divergence d'INV-007, par la région.
 */
export function regionRefDepuisConfig(regionRef: { cd_sig?: readonly string[] } | null | undefined): string[] {
  const brut: unknown = regionRef?.cd_sig
  // Clé d'admin malformée (chaîne, objet) : fail-open, jamais un 500 du Server Component.
  return (Array.isArray(brut) ? (brut as unknown[]) : [])
    .filter((c): c is string => typeof c === 'string')
    .map((c) => c.trim().toUpperCase())
    .filter((c) => c !== '')
}

/**
 * ⛔ **Le `cache()` est arrivé AVEC le câblage, et ce n'est pas cosmétique.** Cette fonction
 * était la seule des trois résolveurs voisins à n'en porter aucun, alors qu'elle est appelée
 * **deux fois dans la même route** (`api/taxons/[rang]/[cd_ref]/statuts`). Sur le chemin
 * preview, `getAdminConfigForRequest` lit la base en live : sans mémoïsation par requête, le
 * câblage ferait payer deux lectures de plus à la route la plus lourde de la fiche taxon.
 *
 * ⚠️ Mémoïsation **par requête** (React), pas un cache partagé : compatible avec le preview,
 * qui ne peut structurellement pas fuiter d'un visiteur à l'autre.
 */
export const getRegionRefCdSig = cache(async (): Promise<string[]> => {
  try {
    const config = await getAdminConfigForRequest()
    return regionRefDepuisConfig(config.region_ref)
  } catch (erreur) {
    // ⛔ Ce `catch` est un fail-open DB, et il ne doit RIEN être d'autre. Depuis que la porte
    // appelle `headers()`, il voyait aussi passer le `DynamicServerError` de Next — celui que
    // le framework attend de voir remonter pour marquer la route dynamique. Avalé, il rendait
    // `[]` (aucune région de référence ⇒ classement des Listes rouges rebattu) en se faisant
    // passer pour une panne base. Relevé en revue adverse le 2026-09-03.
    if (estSignalDeRenduDynamique(erreur)) throw erreur
    return []
  }
})
