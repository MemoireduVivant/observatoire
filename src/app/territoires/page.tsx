// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { getTypesTerritoire } from '@/lib/territoireConfigServeur'
import { getAdminConfigForRequest, getMondesPrevisualises, getSeuilEmprisePrevisualise } from '@/lib/adminConfigEffective'
import { attributionGeo } from '@/lib/attributionGeo'
import { getAppMode, assertMondeActif } from '@/lib/appMode'
import { lireCadrageEmprise } from '@/lib/zonage/cadrageEmprise'
import { empreinteAccueil } from '@/lib/seuilEmprise'
import { zonesVidesPretes } from '@/lib/zonesAfficheesServeur'
import { signalerSansContours, versionTuiles } from '@/lib/tuilesContours'
import { versionTuilesE2E } from '@/lib/e2eBypass'
import { headers } from 'next/headers'
import HomePageClient from '../HomePageClient'

// AD1 (Story 10-3) : home territoire canonique. Reprend EXACTEMENT la logique
// de l'ancien `app/page.tsx` (résolution config + mode `?preview=` admin + props).
// Story 12-1 : `/` redirige désormais en 307 vers ici (ou `/especes` en mode
// espèce) via `src/app/page.tsx` — le redirect statique 308 a été retiré de
// next.config.js. Le client `HomePageClient` est réutilisé tel quel.

export default async function TerritoiresPage() {
  // Story 12-1 (AC3) — garde du monde Territoires.
  // Story backlog-admin-04a (AC5) — le mode prévisualisé passe EN ARGUMENT (jamais lu dans appMode.ts).
  const { appMode: apercuMode } = await getMondesPrevisualises()
  await assertMondeActif('territoire', apercuMode)
  // Story 12-1 (AC6) — masque le toggle d'axe en mono-monde (nav publique).
  const appMode = await getAppMode(apercuMode)

  // Story BAS-1 (AC3) — MIGRATION du call-site historique vers la porte unique.
  //
  // Cette page lisait `searchParams.preview` elle-même et mergeait sur
  // `DEFAULT_ADMIN_CONFIG`. Deux choses changent, toutes deux voulues :
  //
  // 1. **La source** est désormais le header `x-preview-config` posé par le middleware —
  //    donc le preview passe par le gate `SANDBOX_ADMIN_ENABLED` (AC4). Sans le flag, un
  //    `?preview=` est INERTE ici comme partout ailleurs. C'est un retrait de fonctionnalité
  //    assumé (AC14) : aucun code ne produit ces liens, et personne ne les écrit à la main.
  // 2. **Le socle du merge** est la configuration LIVE, plus les défauts d'usine. Un lien
  //    qui ne porte qu'un thème n'efface donc plus le logo, le territoire et les textes de
  //    l'instance : il montre l'instance telle qu'elle est, avec la seule couleur changée.
  //    C'est exactement ce qu'une démonstration doit prouver.
  const adminConfig = await getAdminConfigForRequest()
  // Story backlog-territoires-5 (D5-1, D5-11) : la liste des types, résolue ici, avec la valeur prévisualisée.
  const typesTerritoire = await getTypesTerritoire(adminConfig.territories_config)
  // Story backlog-territoires-3 (D3-7) : la carte se cadre sur l'emprise de l'instance quand la
  // fabrication en a publié une ; `null` sinon (et sur toute erreur), cadrage d'avant la story.
  const cadrageEmprise = await lireCadrageEmprise()
  // Story backlog-territoires-6 (D6-4, D6-7) : l'empreinte du réglage des zones montrées, passée à
  // la carte et à la liste, qui la portent dans leurs URLs ; `null` sans emprise publiée (aucun
  // paramètre ajouté). La valeur prévisualisée passe en argument, jamais lue sous le cache.
  const empreinteZonesAccueil = await empreinteAccueil(await getSeuilEmprisePrevisualise())
  // Story `backlog-zones-vides-2-communes` : l'accueil montre-t-il aussi les zones sans
  // observation (`zones_affichees = referentiel`, objets précalculés présents) ? Les loaders le
  // portent dans leurs URLs (`&zv=1`) ; faux, aucun paramètre ajouté.
  const zonesVidesAccueil = await zonesVidesPretes()
  // Story `backlog-contours-4` (D4-1) : la version des contours en tuiles, ou `null` (VM absente,
  // ou toute erreur, comme le cadrage). Depuis `backlog-contours-7-retrait` (D7-4), `null` veut dire
  // une carte sans contours, sans requête de plus et sans bruit dans le navigateur : le serveur le dit.
  // En E2E sans base, le cookie signé du bypass fournit la version (inerte sans le secret).
  const versionContours = versionTuilesE2E(await headers()) ?? (await lireVersionTuiles())

  return (
    <HomePageClient
      basemapsConfig={adminConfig.basemaps}
      featuresConfig={adminConfig.features}
      typesTerritoire={typesTerritoire}
      editorialConfig={adminConfig.editorial}
      seoConfig={adminConfig.seo}
      // Story A3 (AC11) — valeur RÉSOLUE côté serveur (patron `kpiEpingle`) : une chaîne
      // vide ou blanche ne doit pas entrer dans le store, sinon MapLibre afficherait une
      // puce de séparation suivie de rien.
      attributionGeo={attributionGeo(adminConfig.seo)}
      logoConfig={adminConfig.logo}
      themeConfig={adminConfig.theme}
      shareConfig={adminConfig.share_config}
      shareMenuConfig={adminConfig.share_menu}
      mapConstraintsConfig={adminConfig.map_constraints}
      cadrageEmprise={cadrageEmprise}
      empreinteZonesAccueil={empreinteZonesAccueil}
      zonesVidesAccueil={zonesVidesAccueil}
      versionTuiles={versionContours}
      appMode={appMode}
    />
  )
}

/**
 * `versionTuiles()` sans jamais lever : une version illisible vaut une instance sans tuiles. Sans
 * version, la carte d'accueil n'a pas de contours (story `backlog-contours-7-retrait`, D7-4) : le
 * serveur le journalise, au plus une fois par fenêtre de mémoïsation de la version, jamais le
 * navigateur (une visite par message ne dirait rien de plus au visiteur).
 */
async function lireVersionTuiles(): Promise<string | null> {
  try {
    const version = await versionTuiles()
    if (version === null) signalerSansContours()
    return version
  } catch (error) {
    console.error('Version des contours en tuiles illisible, carte d\'accueil sans contours:', error)
    return null
  }
}
