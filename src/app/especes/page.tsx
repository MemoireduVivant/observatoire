// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route Next.js — home espèce `/especes`. Server Component léger (Story 10-3).
 *
 * AD1 : nouvelle racine miroir de `/territoires`. Pattern Next 15 (NFR5) :
 *   page.tsx (Server) → EspecesPageClientLoader ('use client' + dynamic ssr:false)
 *   → EspecesPageClient (coquille 6 zones).
 *
 * C6 — `generateMetadata` per-route appartient à CETTE story (10-2 n'a livré que
 * le schéma `seo.espece?`). Lecture SSR avec fallback champ par champ sur `seo`
 * (jamais de titre vide). `layout.tsx generateMetadata` (défaut territoire) reste
 * inchangé ; cet override page-level ne s'applique qu'à `/especes`.
 */
import type { Metadata } from 'next'
import { headers } from 'next/headers'
// Story BAS-1 (AC2) — porte UNIQUE des surfaces publiques (`getAdminConfigCached` un
// pour un). Sans preview : chemin et cache d'aujourd'hui, à l'identique.
import { getAdminConfigForRequest, getMondesPrevisualises } from '@/lib/adminConfigEffective'
import { getAppMode, assertMondeActif } from '@/lib/appMode'
import { popupForSurface } from '@/lib/editorialPopups'
import { resolveArbreFilterKeys } from '@/lib/filterConfig'
import { resolveParametresRaccourcis, type ParametresRaccourcis } from '@/lib/especes/raccourcisParametres'
import { getRepresentationsConfig, resolveReprFromParams } from '@/lib/representationsCatalog'
import { getRadialDepth } from '@/lib/especes/radialTreeDepth'
import { readStoredMaxZooms, readStoredMinZoom } from '@/lib/especes/zoomLimits'
import { readStoredFiltrage } from '@/lib/especes/arbreFiltre'
import { resolveTitleForAxe, resolveSubtitleForAxe } from '@/lib/seoEspece'
import { GENERIC_PRODUCT_NAME } from '@/lib/productIdentity'
import { gateListePreferee, resolveStatutsConfig } from '@/lib/statutsConfig'
import { porteeDeCleListeLr } from '@/lib/statutsNomenclature'
import { typesLieuProposes } from '@/lib/especes/filtresObservationAccueil'
import type { StatutsCarte } from '@/lib/statutsCarte'
import EspecesPageClientLoader from './EspecesPageClientLoader'
import { lireEtatSiteAccess } from '@/lib/siteAccessEtat'
import { barriereActive } from '@/lib/siteAccessCore'
import { urlImagePartage } from '@/lib/ogImage'

const FALLBACK_ICON =
  "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🗺️</text></svg>"

export async function generateMetadata(): Promise<Metadata> {
  const config = await getAdminConfigForRequest()
  const { seo } = config
  const espece = seo.espece

  // AC4 — fallback champ par champ sur le bloc territoire (titre jamais vide).
  // Story backlog-toggle-monde-titre (AC6, F-dette-1) : la cascade est déléguée
  // aux helpers de `seoEspece.ts` — la réimplémenter inline la faisait diverger
  // (`??` conservait la chaîne vide d'un champ vidé par l'admin, là où `||`
  // retombe sur le jeu partagé). Fallback ultime = constante UNIQUE.
  const baseTitle = resolveTitleForAxe(seo, 'espece') || GENERIC_PRODUCT_NAME
  const subtitle = resolveSubtitleForAxe(seo, 'espece')
  const description = espece?.description || seo.description || 'Observatoire naturaliste'

  // Dériver l'URL de base absolue pour les crawlers sociaux (idiome layout.tsx).
  // T2 (backlog-hardening-preview-param-base-url) : quand ni `NEXT_PUBLIC_BASE_URL`
  // ni le header `host` (strippé par un CDN) ne sont disponibles, retourner
  // `undefined` plutôt que `"https://"` (URL OG invalide).
  const headersList = await headers()
  const host = headersList.get('host') || ''
  const proto = headersList.get('x-forwarded-proto') || 'https'
  const derivedBaseUrl = process.env.NEXT_PUBLIC_BASE_URL || (host ? `${proto}://${host}` : undefined)

  // Story backlog-admin-33 (AC1) : même helper que le layout. D11 (backlog-acces-instance-privee-1) :
  // barrière activée, aucune image du tenant.
  const ogImageUrl = urlImagePartage({
    valeur: config.og_image?.data,
    baseUrl: derivedBaseUrl,
    autorisee: !barriereActive(await lireEtatSiteAccess()),
  })

  return {
    title: subtitle ? `${baseTitle} : ${subtitle}` : baseTitle,
    description,
    // robots : hérité du défaut territoire (pas de surcharge espèce).
    robots:
      seo.robots === 'index'
        ? { index: true, follow: true }
        : { index: false, follow: false },
    openGraph: {
      type: 'website',
      // Story backlog-admin-33 (D3, D4) : le titre et la description de la page, par la cascade
      // de `seoEspece.ts` (F-dette-1), et pas d'og:url.
      title: baseTitle,
      description,
      images: ogImageUrl ? [{ url: ogImageUrl }] : [],
    },
    icons: config.favicon?.data
      ? { icon: config.favicon.data }
      : { icon: FALLBACK_ICON },
  }
}

interface EspecesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function EspecesPage({ searchParams }: EspecesPageProps) {
  // Story 12-1 (AC3) — garde du monde Espèces.
  // Story backlog-admin-04a (AC5) — le mode prévisualisé passe EN ARGUMENT (jamais lu dans appMode.ts).
  const { appMode: apercuMode } = await getMondesPrevisualises()
  await assertMondeActif('espece', apercuMode)
  const sp = await searchParams
  const config = await getAdminConfigForRequest()
  const { seo, logo, editorial } = config
  // Story 12-1 (AC6) — masque le toggle d'axe en mono-monde (nav publique).
  const appMode = await getAppMode(apercuMode)
  // Story 12-2b — SSR-hint filtres arbre activés/ordonnés par l'admin. Défaut (clé vide) =
  // les 6 filtres taxo dans l'ordre du registre (INV-E, comportement actuel).
  const arbreFilterKeys = resolveArbreFilterKeys(config.filters_config_arbre)

  // AC5 — seoConfigEspece (fallback territoire) affiché en zone 1 (coquille).
  // Story backlog-toggle-monde-titre (AC6, F-dette-1) : plus de cascade inline
  // `??` ici — un titre espèce vidé par l'admin rendait un `<h1>` VIDE sur
  // `/especes` alors que `/espece/[cd_ref]` retombait sur le jeu partagé.
  // `otherTitle` (AC12) = titre du monde d'en face, libellé du lien de bascule.
  const seoConfigEspece = {
    title: resolveTitleForAxe(seo, 'espece') || GENERIC_PRODUCT_NAME,
    subtitle: resolveSubtitleForAxe(seo, 'espece'),
    otherTitle: resolveTitleForAxe(seo, 'territoire') || GENERIC_PRODUCT_NAME,
  }

  // Story 12-5 (AC5) — pop'up éditoriale de la surface espèce, résolue côté serveur
  // (migration douce comprise) ; `null` si aucune pop'up ne cible /especes.
  const especePopup = popupForSurface(editorial, 'espece')

  // Story 23-3 — représentation résolue SERVEUR (seul rempart anti-FOUC). La clé
  // `representations_config` est deleted au merge de `getAdminConfig` (comme `share_config`) :
  // absente ⇒ `getRepresentationsConfig(undefined)` rend la valeur pleine (2 tuiles, INV-E).
  // `?repr` est gaté à SENS UNIQUE contre `available` (précédence `?repr∈available > default`).
  // Injecté en props initiales SSR (jamais relu client au montage — patron identité fiche).
  const reprConfig = getRepresentationsConfig(config.representations_config)
  const reprInitial = resolveReprFromParams(sp.repr, reprConfig)
  // Story 26-11 (D4) — rang SOUHAITÉ du squelette de la Couronne, résolu SERVEUR depuis la MÊME
  // clé (`representations_config.radial.default_depth`). Résolveur SÉPARÉ de la composition : deux
  // questions orthogonales (quelles vues existent / ce que l'une d'elles montre au premier écran),
  // même figure que `beta_features` vs `share_config`. Le CLAMP par le budget se fait à la lecture,
  // dans la représentation — seul le rendu connaît la taille réelle du catalogue de l'instance.
  const radialDepth = getRadialDepth(config.representations_config)
  // Story 26-15 — plafonds de zoom TENANT, lus SERVEUR depuis la MÊME clé
  // (`representations_config.{repr}.max_zoom`). Troisième résolveur sur cette clé, toujours
  // séparé : composition (quelles vues) / densité du premier écran (26-11) / profondeur
  // d'exploration (26-15) sont trois questions orthogonales, même figure que `beta_features` vs
  // `share_config`. ⚠️ On passe la valeur STOCKÉE, pas résolue : le repli sur le défaut de chaque
  // représentation appartient à `resolveMaxZoom`, appelé au plus près du rendu (un seul juge).
  const maxZooms = readStoredMaxZooms(config.representations_config)
  // Story `backlog-arbre-vivant-plancher-dezoom-admin` : recul maximal TENANT, un seul pour les
  // cinq représentations (`representations_config.min_zoom`, à la racine). Même règle que le
  // plafond : valeur STOCKÉE, jugée par `resolveMinZoom` au plus près du rendu (`useMinZoom`).
  const minZoom = readStoredMinZoom(config.representations_config)
  // Story `backlog-filtres-especes-10` (AC4) : mode de l'arbre filtré FORCÉ par l'admin
  // (`representations_config.filtrage`, à la racine). Valeur STOCKÉE, jugée par `resolveFiltrage`
  // côté page (un seul juge) ; absente ou hors liste ⇒ automatique.
  const filtrage = readStoredFiltrage(config.representations_config)
  // Story `backlog-statuts-s6` — ce que la pastille des cards montre (réglage (a)) et la
  // portée de la Liste rouge PRÉFÉRÉE du tenant (b), résolus SERVEUR.
  // ⚠️ `gateListePreferee` et non `carte.listePreferee` brut : une liste que l'admin a
  // masquée sur la fiche ne doit pas être celle que la phrase d'en-tête annonce (AC8/D4).
  // ⚠️ La portée est calculée AVEC la région de référence du tenant : sans elle, la Liste
  // rouge régionale du tenant lui-même s'annoncerait « Régionale (autre région) » — une
  // affirmation fausse produite par une absence (S1, `libellePorteeNeutre`).
  const statutsResolus = resolveStatutsConfig(config.statuts_config)
  // Story `backlog-filtres-especes-12` (AC6) : les N des raccourcis, sur `filters_config_arbre`.
  // Story `backlog-patrimoniale-definition-instance` (AC4) : la définition patrimoniale RÉSOLUE de
  // l'instance voyage avec eux, jusqu'au raccourci « Patrimoniales » et à la liste du cadre taxon.
  const parametresRaccourcis: ParametresRaccourcis = {
    ...resolveParametresRaccourcis(config.filters_config_arbre),
    patrimoniale: statutsResolus.patrimoniale,
  }
  // ⚠️ **UNE seule dérivation de la région de référence, consommée par les DEUX surfaces**
  // (correctif de revue adverse) : la story l'avait écrite deux fois — une pour `statutsCarte`,
  // une pour le cadre. Deux sites qui portent la même règle métier divergent au premier
  // ajustement (une normalisation ajoutée d'un côté), et cette divergence-là est de la famille
  // de l'INV-007 : la pastille des cards et le bloc du cadre classeraient la même Liste rouge
  // régionale dans deux portées différentes, sans qu'aucun test ne rougisse.
  const regionRefCadre = config.region_ref?.cd_sig ?? []
  const statutsCarte: StatutsCarte = {
    pilule: statutsResolus.carte.pilule,
    porteePreferee: porteeDeCleListeLr(gateListePreferee(statutsResolus), regionRefCadre),
  }
  // Story `backlog-cadre-statuts-b` (T4) — la composition RÉSOLUE et la région de référence,
  // pour le bloc « Détail des statuts » monté dans le cadre 2 de `/especes?repr=table`.
  //
  // ⚠️ **Le DÉRIVÉ `statutsCarte` ne suffit pas, et c'est une fuite multi-tenant MUETTE.** Il ne
  // porte que `{pilule, porteePreferee}` ; `BlocStatutsEspece`, lui, lit les MASQUES (réglages
  // (c) et (d) de S6) et son absence vaut « tout est visible ». Un tenant qui masque une famille
  // de statuts depuis `/admin` la verrait donc disparaître de la fiche et **rester dans le
  // cadre** — sans erreur, sans avertissement, sans qu'aucun test existant ne rougisse.
  // ⚠️ Même figure pour `regionRef` : sans lui, la Liste rouge régionale du tenant se classe
  // comme celle d'une AUTRE région (`libellePorteeNeutre`, S1) — une affirmation fausse
  // produite par une absence. Chaîne verrouillée par `cadreStatutsCablage.test.ts`.
  // (`regionRefCadre` est dérivé plus haut — une seule fois, cf. le commentaire qui l'accompagne.)

  // Story `backlog-filtres-especes-9` (AC3) : le filtre lieu ne propose que les types que l'instance
  // active (`territories_config`, même source que l'accueil territoire), moins les mailles (aucun
  // annuaire de zones). Résolu SERVEUR, comme les entrées du panneau.
  // territories-config-exempt: le filtre de lieu de l'accueil Espèce ne propose que les 7 types historiques (story backlog-territoires-5, D5-10)
  const typesLieu = typesLieuProposes(config.territories_config)

  return (
    <EspecesPageClientLoader
      seoConfigEspece={seoConfigEspece}
      logoConfig={logo}
      featuresConfig={config.features}
      appMode={appMode}
      especePopup={especePopup}
      arbreFilterKeys={arbreFilterKeys}
      reprInitial={reprInitial}
      reprConfig={reprConfig}
      radialDepth={radialDepth}
      maxZooms={maxZooms}
      minZoom={minZoom}
      filtrage={filtrage}
      statutsCarte={statutsCarte}
      statutsConfig={statutsResolus}
      regionRef={regionRefCadre}
      typesLieu={typesLieu}
      parametresRaccourcis={parametresRaccourcis}
    />
  )
}
