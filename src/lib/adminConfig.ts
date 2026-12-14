// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { unstable_cache } from 'next/cache'
import { cache } from 'react'
import pool from '@/lib/db'
import { etatProcessus } from '@/lib/etatProcessus'
import type { PoolClient } from 'pg'
import { vm } from './dbSchema'
import { formaterModifieLe } from './formaterModifieLe'
// Plafond de poids des images d'une clé `admin_config` (story `backlog-images-admin-config`,
// D6). Noyau PUR (aucun `pool`) : la lecture de la valeur stockée reste ici, au point
// d'écriture, ce qui rend chaque règle du plafond testable sans base.
import { verifierImagesEntrantes } from './adminImageBudget'
import { regionsInconnues } from './regionRefInventaire'
import { lireRegistrePourEcriture } from './territoireConfigServeur'
import { refusTerritoriesConfig, type EntreeTerritoiresConfig } from './typesTerritoire'
import {
  ADMIN_SCHEMAS,
  ficheFeatureOverridesSchema,
  especesFeatureOverridesSchema,
  anneeDebutFeatureSchema,
  territoireFeatureOverridesSchema,
  layoutConfigFragmentSchema,
} from './adminSchemas'
import {
  DONNEES_TROP_VOLUMINEUSES_THRESHOLD,
  clampDonneesVolumineusesThreshold,
} from './ficheThresholds'
// Import TYPE-ONLY (érasé au runtime) : la forme `visu_config` est GELÉE dans le
// contrat partagé 15-4 — adminConfig n'en redéfinit pas la forme (Périmètre OUT 12-2).
import type { AdminVisuConfig } from '@/lib/visu/toggleableVisu'
// Import TYPE-ONLY — modèle pop'ups éditoriales multi-surface (story 12-5). Module
// pur (aucune dépendance DB) ; la résolution/migration vit dans editorialPopups.ts.
import type { EditorialPopup } from './editorialPopups'
// Import TYPE-ONLY (érasé au runtime) — surcharges fiche des toggles chart_* (story 19-1,
// ADR-19-05). La cascade `flagFiche` + `DEFAULT_FICHE` vivent dans ce module pur (transverse),
// importé ici pour typer `features.fiche?` sans introduire de cycle ni de dépendance React.
import type { FicheFeatureOverrides } from '@/lib/charts/ficheFlags'
// Import TYPE-ONLY — policy de filtre choroplèthe (story backlog-choropleth-b). `allowed_ranks`
// (nouveau format) + `max_filter_level` (legacy, jamais DROP — D1) résolus par `resolveAllowedRanks`.
import type { ChoroplethDim, ChoroplethMaxFilterLevel } from '@/lib/choroplethTaxo'
// Import TYPE-ONLY — défaut choroplèthe par tenant (story backlog-choropleth-d). Forme STOCKÉE ;
// la résolution (deep-merge + validation du filtre) vit dans le noyau pur `choroplethDefault.ts`.
import type { ChoroplethDefaultStored } from '@/lib/choroplethDefault'
// Import TYPE-ONLY : style de la carte choroplèthe (story backlog-admin-05). Forme STOCKÉE ;
// la résolution (et le shim de la table legacy) vit dans `choroplethStyle(Server).ts`.
import type { ChoroplethStyleStocke } from '@/lib/choroplethStyle'
// Story 14-4 — forme + défaut des flags beta. `betaFeatures.ts` est le helper UNIQUE de
// résolution (cascade env>DB>défaut) ; adminConfig n'en réutilise que la FORME et le
// DÉFAUT pour exposer l'état brut DB à l'écran admin (D13). Import de valeur assumé :
// les deux modules sont server-only (`pool`), et les Client Components n'importent
// d'ici que le TYPE `AdminConfig` (effacé au build).
import { DEFAULT_BETA_FEATURES, type ResolvedBetaFeatures } from '@/lib/betaFeatures'
// Story 14-5 — forme + défaut de la composition du menu de partage PAR SURFACE.
// `shareConfig.ts` est le noyau PUR (aucun `pool`) : c'est LUI qu'importent les Client
// Components. Import de valeur à sens unique (adminConfig → shareConfig) : le module
// importé ne référence `AdminConfig` qu'en type, le graphe runtime reste acyclique.
import { DEFAULT_SHARE_CONFIG, type ShareConfig } from '@/lib/shareConfig'
// Story analytics-1 — forme + défaut du on/off analytics. `analyticsConfig.ts` est le helper
// UNIQUE de résolution serveur (getAnalyticsEnabled) ; adminConfig n'en réutilise que la FORME
// et le DÉFAUT (noyau PUR `analyticsConfigCore`, sans `pool`) pour exposer l'état brut DB —
// la lecture publique sert le court-circuit client de `track.ts` (via PUBLIC_CONFIG_KEYS).
import { DEFAULT_ANALYTICS_CONFIG, type AnalyticsConfig } from '@/lib/analyticsConfigCore'
// Story 23-3 — catalogue PUR des représentations de l'arbre du vivant. `representationsCatalog.ts`
// est le noyau sans `pool` (résolveur `getRepresentationsConfig` consommé côté client + serveur) ;
// adminConfig n'en réutilise que la FORME et le DÉFAUT (même discipline que shareConfig/betaFlags).
import { DEFAULT_REPRESENTATIONS_CONFIG, type RepresentationsConfig } from '@/lib/representationsCatalog'
// Story backlog-rampes-librairie-et-selecteur — composition du panneau « Couches ».
// `layersConfig.ts` est le noyau PUR (sans `pool`, consommé côté client) ; adminConfig n'en
// réutilise que la FORME et le DÉFAUT (même discipline que shareConfig/betaFlags).
import { DEFAULT_LAYERS_CONFIG, type LayersConfig } from '@/lib/layersConfig'
// Story `backlog-statuts-s6` — ce que l'observatoire montre des statuts de conservation.
// `statutsConfig.ts` est le noyau PUR (sans `pool`, consommé côté client) ; adminConfig n'en
// réutilise que la FORME et le DÉFAUT (même discipline que shareConfig/layersConfig).
import { DEFAULT_STATUTS_CONFIG, type StatutsConfig } from '@/lib/statutsConfig'
// Story `backlog-admin-07-theme-anatomie` — `themeResolve.ts` est le noyau PUR de la clé `theme` ;
// adminConfig n'en réutilise que le DÉFAUT (même discipline que statutsConfig).
import { DEFAULT_THEME } from '@/lib/themeResolve'
import type { EtatOrbe, StyleChargement, TeinteChargement } from '@/lib/chargement/etatsOrbe'
import type { EpingleArbre, LargeurArbre, ModeArbre } from '@/lib/especes/reglagesArbre'
// Story `backlog-kpi-placement-1-cle-resolveur` — OÙ le bandeau de chiffres clés s'affiche.
// `kpiPlacement.ts` est le noyau PUR (sans `pool`, consommé par les surfaces publiques) ;
// adminConfig n'en réutilise que la FORME et le DÉFAUT (même discipline que
// shareConfig/layersConfig/statutsConfig).
import {
  DEFAULT_KPI_PLACEMENT_CONFIG,
  KPI_SURFACES,
  sanitizeStoredKpiPlacement,
  type KpiPlacementConfig,
} from '@/lib/kpiPlacement'
// Story `backlog-sommaire-4-contrat-layout-config` : l'ordre des graphiques et leurs sections. Le
// module FEUILLE `layoutMonde.ts` (aucun import à l'exécution) porte la forme et le défaut gelé.
// Story `backlog-sommaire-5` : l'écriture par monde lit aussi le noyau `layoutConfig.ts` (refus
// d'écraser, constantes des portées). Aucun module de plus : `adminSchemas.ts` l'importait déjà.
import { DEFAULT_LAYOUT_CONFIG, type LayoutStocke } from '@/lib/layoutMonde'
import {
  CHEMINS_LAYOUT_CONFIG_MONDE,
  FEUILLES_MONDE_LAYOUT,
  refusEcrasement,
  refusPointeurSection,
} from '@/lib/layoutConfig'
import { MONDES } from '@/lib/appModeCore'
// Story `backlog-sensibilite-7` — comment la page territoire signale les observations diffusées à
// une échelle plus large. Noyau PUR (`diffusionAffichageCore.ts`, sans `pool`) ; adminConfig n'en
// réutilise que la FORME et le défaut gelé.
import { DEFAULT_DIFFUSION_AFFICHAGE_CONFIG, type DiffusionAffichageConfig } from '@/lib/diffusionAffichageCore'
import type { ProvenanceStockee } from '@/lib/provenance'
import type { CustomBasemap } from '@/lib/basemapConfig'

// ─── Types ───────────────────────────────────────────────────────────────────

export type AdminConfigKey =
  | 'admin_auth'
  | 'theme'
  | 'stats_config'
  | 'territories_config'
  | 'basemaps'
  | 'features'
  | 'filters_config'
  // Filtres des surfaces ESPÈCES (story 12-2b) — clés PLATES par surface-qui-lit
  // (D-schema, conforme précédent stats_config/visu_config). `filters_config` (territoire)
  // reste STRICTEMENT inchangée. Lecture tolérante, défaut `[]` (INV-E). Clés PUBLIQUES :
  // lues côté admin (writer Fonctionnalités Espèces) ET injectées en SSR-hint aux surfaces
  // publiques (/especes arbre + fiches).
  | 'filters_config_arbre'
  | 'filters_config_fiche'
  | 'editorial'
  | 'logo'
  | 'favicon'
  | 'og_image'
  | 'seo'
  // Composition du menu de partage (story 14-5) — `{ territoire, fiche }`, chaque surface
  // portant `tabs` (tableau ORDONNÉ) + `options.partager`. Règle : PRÉSENCE = autorisé,
  // ABSENCE = interdit. Remplace `share_menu` (territoire-only, booléens, sans ordre), qui
  // reste néanmoins typée et lue par le shim de compat — voir `share_menu` ci-dessous.
  // Clé PUBLIQUE : lue côté admin (writer /admin/partage) ET injectée en SSR-hint aux deux
  // surfaces publiques. Résolution EXCLUSIVE via `getShareConfig(surface, …)` (src/lib/shareConfig.ts).
  | 'share_config'
  | 'share_menu'
  | 'choropleth_ui'
  // Défaut choroplèthe accueil par tenant (story backlog-choropleth-d) — `{ metric, filtre? }`.
  // Quelle ANALYSE la carte d'accueil ouvre par défaut (auto-activation vitrine). COMPOSITION,
  // pas cycle de vie (D1) : même patron que `share_config`. Clé PUBLIQUE : lue côté admin
  // (writer /admin/carte) ET exposée RÉSOLUE aux visiteurs via `/api/choropleth-ui`. Résolution
  // EXCLUSIVE via `resolveChoroplethDefault` (src/lib/choroplethDefault.ts) — jamais lue en
  // direct pour décider d'un rendu. ⚠️ NON pré-remplie dans `getAdminConfig` (delete au merge,
  // comme `share_config`) : l'ABSENCE de la clé distingue « vierge » (bootstrap no-op) de
  // « configuré obs/sans filtre » (auto-activation). Story E (`choropleth_default` ≠ style/rampe).
  | 'choropleth_default'
  // STYLE de la carte choroplèthe, par analyse (story `backlog-admin-05`) : rampe (identifiant
  // de bibliothèque OU couleurs), opacité, contours. Remplace la table `choropleth_config`, lue
  // en shim tant que la clé est absente. Clé PUBLIQUE, servie RÉSOLUE par `/api/choropleth-ui`.
  // ⚠️ `delete` au merge, comme `choropleth_default` : le shim a besoin de voir l'ABSENCE.
  | 'choropleth_style'
  // Composition du panneau « Couches » (story backlog-rampes-librairie-et-selecteur, T5 ;
  // clé complétée par la story sœur `backlog-couches-composition-admin`). Aujourd'hui un
  // seul champ : `ramps.allowed` — les rampes proposées au VISITEUR. Clé PUBLIQUE : servie
  // RÉSOLUE par /api/choropleth-ui, jamais lue brute côté client. INV-E : absente = la
  // sélection par défaut d'ADR-05 (7 rampes) ; `[]` = aucun sélecteur, jamais réparé.
  | 'layers_config'
  // Ce que l'observatoire montre des STATUTS DE CONSERVATION (story `backlog-statuts-s6`) —
  // `{ carte: { pilule, liste_preferee }, fiche: { listes_masquees, familles_masquees } }`.
  // ⚠️ **IDIOME INVERSÉ** vs `share_config.tabs` / `layers_config.blocks` : on stocke le
  // MASQUÉ, pas l'autorisé — les membres viennent d'un `SELECT DISTINCT` sur la base, donc
  // l'ensemble est OUVERT (une 9ᵉ famille serait invisible à vie pour tout tenant ayant
  // enregistré une fois). Clé PUBLIQUE : l'écran admin lit l'état brut DB pour peindre ses
  // cases. Résolution EXCLUSIVE via `getStatutsConfig()` (src/lib/statutsConfigServer.ts).
  // PAS une VM ⇒ jamais dans HEALTH_EXPECTED_VMS.
  | 'statuts_config'
  // OÙ le bandeau de chiffres clés s'affiche (story `backlog-kpi-placement-1-cle-resolveur`) —
  // `{ fiche?: 'flux'|'entete', territoire?: 'flux'|'entete' }`. Clé DÉDIÉE à DEUX champs
  // FIXES, surtout pas un `Record<clé, placement>` dans `visu_config` : un mécanisme
  // générique rouvrirait le moteur de mise en page que le PO a écarté (épingler n'importe
  // quelle visu au-dessus des filtres), sans écran pour le piloter mais atteignable par psql.
  // Clé PUBLIQUE : lue côté admin (writer story 3) ET par les surfaces publiques qui décident
  // où rendre leur bandeau. Résolution EXCLUSIVE via `resolveKpiPlacement(surface, …)`
  // (src/lib/kpiPlacement.ts) — jamais lue brute pour décider d'un rendu.
  // INV-E : absente = `'flux'` des deux côtés (statu quo strict, zéro migration).
  // PAS une VM ⇒ jamais dans HEALTH_EXPECTED_VMS.
  | 'kpi_placement'
  // L'ORDRE des graphiques et leur RANGEMENT EN SECTIONS, par monde (story
  // `backlog-sommaire-4-contrat-layout-config`, ADR-SOMMAIRE-01) : `{}` ou
  // `{ version: 1, mondes: { territoire?, espece? } }`, chaque monde portant `blocs` (stats et
  // sections, profondeur 1) et `presentation`. Résolution EXCLUSIVE via `resolveLayoutConfig(monde,
  // stored, historique)` (src/lib/layoutConfig.ts), jamais lue brute pour décider d'un rendu.
  // INV-E : absente = racine plate dérivée de `stats_config` / `visu_config`, aucune section.
  // ⛔ Un monde `illisible` (version, type de bloc, clé ou disposition inconnus) n'est JAMAIS
  // réécrit. Fermée en écriture, en lecture et en preview jusqu'à la story `backlog-sommaire-5`.
  // PAS une VM ⇒ jamais dans HEALTH_EXPECTED_VMS.
  | 'layout_config'
  // Ce que la page territoire MONTRE des observations diffusées à une échelle plus large (stories
  // `backlog-sensibilite-7` puis `-11`, D-R35) : `{ encart?, hachures?, pilules?, compteursCarte? }`,
  // quatre booléens. Clé PUBLIQUE : les pages territoire, comparaison et intégration la résolvent
  // côté serveur. Résolution EXCLUSIVE via `resolveDiffusionAffichage`
  // (src/lib/diffusionAffichageCore.ts). INV-E : absente = les quatre signaux, champ par champ.
  // Elle ne touche jamais la règle de diffusion. PAS une VM ⇒ jamais dans HEALTH_EXPECTED_VMS.
  | 'diffusion_affichage'
  | 'map_constraints'
  | 'site_access'
  | 'region_ref'
  // Mode d'application (story 12-1) — clé server-only, JAMAIS dans AdminConfig public
  // ni PUBLIC_CONFIG_KEYS : lue exclusivement via getAppMode() (src/lib/appMode.ts),
  // même discipline « helper unique » que enrichment_config/getPhotosNcAllowed.
  // Présente ici uniquement pour autoriser saveAdminSection (validation Zod via POST).
  | 'app_mode'
  // Monde servi par l'URL racine `/` (story backlog-monde-par-defaut-url-racine) —
  // `{ world: 'territoire' | 'espece' }`. Clé SÉPARÉE d'`app_mode` (D1) : celui-ci est le
  // *périmètre* (quels mondes sont publics), celle-ci la *présentation* (lequel s'ouvre en
  // premier). Questions orthogonales, comme `beta_features` vs `share_config`.
  // ⚠️ Server-only, JAMAIS dans PUBLIC_CONFIG_KEYS (D7) : lue exclusivement via
  // getDefaultWorld() / getDefaultWorldStored() (src/lib/appMode.ts), même discipline
  // « helper unique » qu'app_mode. Présente ici uniquement pour autoriser saveAdminSection.
  // ⚠️ La préférence ne l'emporte JAMAIS sur le périmètre : `landingFor` normalise à la
  // LECTURE (D4). L'état `{app_mode:'territoire', default_world:'espece'}` est donc LÉGAL
  // en base et n'est jamais « réparé » (D5 — la valeur stockée est une intention).
  // INV-E : absente = 'territoire' (statu quo, zéro migration).
  | 'default_world'
  // Périmètre taxonomique de l'instance (story `backlog-perimetre-regnes-admin`) —
  // `{ regnes: string[] }`, les RÈGNES que l'observatoire expose. Clé SÉPARÉE
  // d'`app_mode` (quels *mondes* sont publics) : celle-ci borne la *donnée* servie,
  // pas la navigation. Questions orthogonales, comme `beta_features` vs `share_config`.
  // ⚠️ Server-only, JAMAIS dans PUBLIC_CONFIG_KEYS : lue exclusivement via
  // getPerimetreRegnes() / getPerimetreRegnesStored() (src/lib/perimetreRegnes.ts),
  // même discipline « helper unique » qu'app_mode et default_world. Présente ici
  // pour autoriser saveAdminSection (validation Zod via POST). Prévisualisable depuis la
  // story backlog-admin-04b : la valeur du lien passe en argument à getPerimetreRegnes,
  // tirée de getPerimetrePrevisualise() (src/lib/adminConfigEffective.ts).
  // ⚠️ INV-E : absente = périmètre LIBRE (statu quo, zéro migration). Et `regnes: []`
  // vaut AUSSI « libre » — contrat inverse de `share_config.tabs`, cf. perimetreRegnesCore.ts.
  | 'perimetre_regnes'
  // Zones montrées autour du territoire de l'instance (story `backlog-territoires-6`) :
  // `{ seuil_pct, toujours, jamais }` : part minimale de la surface d'une zone dans l'emprise, et
  // exceptions zone par zone. ⚠️ Server-only, JAMAIS dans PUBLIC_CONFIG_KEYS : lue exclusivement
  // via getSeuilEmprise() / getSeuilEmpriseStored() (src/lib/seuilEmprise.ts), par la page
  // d'accueil et les routes de l'accueil appelées avec `?accueil=1`. Prévisualisable : la valeur
  // du lien passe en argument à getSeuilEmprise, tirée de getSeuilEmprisePrevisualise().
  // INV-E : absente = « dès qu'elle déborde », sans effet tant qu'aucune emprise n'est publiée.
  | 'seuil_emprise'
  // L'accueil montre-t-il aussi les zones sans observation (story `backlog-zones-vides-1-reglage`) :
  // `{ mode: 'observees' | 'referentiel' }`. ⚠️ Server-only, JAMAIS dans PUBLIC_CONFIG_KEYS : lue
  // exclusivement via getZonesAffichees() / getZonesAfficheesStored()
  // (src/lib/zonesAfficheesServeur.ts). Elle ne borne pas le territoire : c'est `seuil_emprise`.
  // Refusée au preview tant qu'aucune surface ne la lit. INV-E : absente = `observees` (statu quo).
  | 'zones_affichees'
  // Sites partenaires autorisés à afficher les graphiques (story `backlog-embed-sites-autorises`)
  // — `{ frame_ancestors: string[] }`, origines `https://` strictes. Server-only, JAMAIS dans
  // PUBLIC_CONFIG_KEYS : lue exclusivement via getEmbedConfig() / getEmbedConfigStored()
  // (src/lib/embed/embedConfig.ts), et par le middleware qui pose `frame-ancestors` sur
  // `/embed/*`. Refusée au preview (D5). INV-E : absente = aucun site tiers (`'self'` seul).
  | 'embed_config'
  // Pilotage des visualisations fiche+territoire (story 12-2, contrat gelé 15-4) —
  // forme `AdminVisuConfig` ({ hidden, order }). Clé PUBLIQUE : lue côté admin (writer
  // Statistiques Espèces) ET injectée en SSR-hint aux fiches publiques. INV-E : absente = {}.
  | 'visu_config'
  // Réglages fiche par tenant (story opt-in #2) — `{ donnees_volumineuses_threshold }`.
  // Pilote l'ABAISSEMENT par tenant du seuil de bascule « lecture seule volume » (défaut
  // 60 000, clampé `[PLANCHER, 60000]`). Clé PUBLIQUE (valeur non-sensible) lue côté admin
  // (writer Fonctionnalités Espèces) ; les routes `/stats` la résolvent fraîche + clampée via
  // getDonneesVolumineusesThreshold() pour dériver `donneesVolumineuses`. INV-E : absente = défaut.
  | 'fiche_config'
  // Features en beta (story 14-4) — `{ pdf, fiche_synthese, presentation }`, objet PLAT
  // de booléens. Gouverne le CYCLE DE VIE (« cette capacité est-elle mûre ? »), question
  // orthogonale à `share_menu` qui gouverne la COMPOSITION (« quels onglets cette surface
  // expose-t-elle ? »). Les deux clés sont séparées EXPRÈS (D1) : jamais de beta-ness dans
  // share_menu. Le gate est en aval et à sens unique (D4) : beta n'ALLUME jamais un onglet
  // que share_menu éteint. Clé PUBLIQUE : l'écran /admin/partage lit l'état BRUT DB pour
  // peindre ses toggles (D13). ⚠️ Les pages publiques servent la valeur RÉSOLUE (cascade
  // env>DB>défaut) via resolveBetaFeatures() (src/lib/betaFeatures.ts, helper unique) —
  // divergence assumée, effective seulement si un BETA_* est posé, donc jamais en prod (D8).
  // INV-E : absente = tous OFF (défaut fail-safe, à l'inverse des autres clés).
  | 'beta_features'
  // Composition des représentations de l'arbre du vivant `/especes` (story 23-3) —
  // `{ available[], default }`, valeur STOCKÉE brute (résolue au read via
  // `getRepresentationsConfig`, src/lib/representationsCatalog.ts, helper unique). COMPOSITION
  // (« quelles reprs cette instance expose, dans quel ordre »), pas cycle de vie : même patron
  // que `share_config`/`choropleth_default`. Clé PUBLIQUE (le menu client lit `available`).
  // ⚠️ NON pré-remplie dans `getAdminConfig` (delete au merge, comme `share_config`) : l'ABSENCE
  // distingue « vierge » (2 tuiles, INV-E) de « composé ». Gate au READ (drop des ids inconnus),
  // jamais réparé à l'écriture (l'état stocké est une intention). PAS une VM ⇒ jamais dans
  // HEALTH_EXPECTED_VMS (INV-003 non concerné : lue via getAdminConfig, déjà `vm('admin_config')`).
  | 'representations_config'
  // On/off de l'analytics maison cookieless (story analytics-1) — `{ enabled }`, objet PLAT.
  // Clé PUBLIQUE : l'écran /admin/statistiques (analytics-3) lit l'état brut DB pour peindre son
  // toggle, ET la valeur résolue sert le court-circuit CLIENT de `track.ts` (optimisation ; le
  // serveur reste l'autorité via getAnalyticsEnabled). Défaut OFF fail-safe (INV-E, comme
  // beta_features). PAS une VM ⇒ jamais dans HEALTH_EXPECTED_VMS. Clé de table admin, lue via
  // getAdminConfig (déjà `vm('admin_config')`) ⇒ INV-003 non concerné.
  | 'analytics_config'
  // Provenance des chiffres (story `backlog-instances-gbif-5a-bloc-provenance`, cadrage D10) —
  // `{ source, extraction_le, referentiel, perimetre, qualificatif_especes, taxons_non_apparies,
  // taxons_apparies }`, tous optionnels. Des FAITS D'IMPORT, pas des préférences : écrite par
  // l'opérateur en SQL au provisionnement (runbook 11), jamais par un écran admin (D-5a-4).
  // ⚠️ Clé PUBLIQUE en LECTURE (le RootLayout la résout pour la ligne de provenance) et ABSENTE
  // d'`ALLOWED_API_KEYS` : aucun écran ne l'écrit. ⛔ Non prévisualisable (refus, pas report) :
  // un `?preview=` ne doit pas pouvoir afficher une fausse provenance sur une instance réelle.
  // ⛔ AUCUN défaut : `resolveProvenance` rend `null` sans `source`, et la ligne n'existe pas.
  // PAS une VM ⇒ jamais dans HEALTH_EXPECTED_VMS.
  | 'provenance'

/**
 * Un item de `stats_config`. **Sans `order`** : l'ordre des graphiques vit dans `layout_config`,
 * lu par `resolveLayoutConfig` (ADR-SOMMAIRE-01). Un `order` encore présent en base n'est lu que
 * par la dérivation historique du résolveur, sur une valeur `unknown` ; l'écran ne l'écrit plus
 * (story `backlog-sommaire-14a`).
 */
export interface StatsConfigItem {
  key: string
  label: string
  enabled: boolean
  visible_by_default: boolean
  icone?: string
  titre_alt?: string
  colonnes_lr?: string[]
}

type Assert<T extends true> = T
/** Preuve de type : `TS2344` ici si `order` revient dans le type public. */
export type StatsConfigItemSansOrdre = Assert<'order' extends keyof StatsConfigItem ? false : true>

export interface AdminConfig {
  theme: {
    primary_ramp: string[]
    background_ramp?: string[]
    chart_ramp: string[]
    background_auto?: boolean
    // Couleur d'accentuation — séparée de la rampe primaire (boutons/sidebar).
    // Utilisée exclusivement dans les dégradés de titres (.text-gradient, .data-label-unified).
    // Valeur par défaut : #a76528 (brun doré assombri ratio ≥ 4.5:1 sur fond blanc, WCAG 2.1 AA).
    // Cf. story `backlog-a11y-quinn-trous-v010` (AC2 Option A) — pré-2026-05-04 : #cd853f (ratio 2.99:1, hors-AA).
    //
    // ⚠️ Multi-tenant Coolify : si une instance a sauvegardé `accent_color` en DB
    // (table `${DB_SCHEMA}.admin_config['theme']`) avec une valeur custom, ce DEFAULT
    // n'est pas appliqué. Vérifier en prod via :
    //   psql $DATABASE_URL -c "SELECT (config->'theme'->>'accent_color') AS accent
    //     FROM ${DB_SCHEMA}.admin_config WHERE key = 'theme';"
    // Si retour < 4.5:1 sur blanc → ouvrir /admin/couleurs et resauver pour adopter
    // le DEFAULT, ou patcher manuellement via SQL UPDATE conditionné sur la valeur attendue.
    accent_color?: string
    // Couleurs des contours de polygone — commutées automatiquement selon le ton du basemap actif.
    polygon_color_light?: string  // fond classique/clair  — défaut: #2d5016
    polygon_color_dark?: string   // fond satellite/sombre — défaut: #ffffff
    // Couleur des icônes UI et titres de cards (territoire, obs, espèces) — indépendante du dégradé de titre
    icon_color?: string           // défaut: #a76528 (brun doré assombri WCAG AA)
    // Fond des statistiques non affichées (story backlog-admin-20). Absent : le noyau n'émet rien
    // et le défaut de `@theme` (`--color-stat-inactive`, gris #6b7280) s'applique.
    stat_inactive_color?: string
    // Roues de chargement du site public (`<Spinner>`, story backlog-admin-18). Absent : le noyau
    // n'émet rien et le défaut de `@theme` (`--color-spinner`, `var(--color-amber-600)`) s'applique.
    spinner_color?: string
    // Forme, animation et couleurs des chargements (story backlog-chargement-orbes, D1). Absents :
    // la roue, l'animation « Respiration », la couleur de chargement partout (statu quo). Une valeur
    // hors liste écrite en SQL est servie comme le défaut (`resolveTheme`). Doc : theme.md.
    spinner_style?: StyleChargement
    spinner_orbe_etat?: EtatOrbe
    spinner_teinte?: TeinteChargement
    // Taille de l'orbe de l'écran d'attente des fiches, en px (64 à 240) ; absente : 160.
    spinner_orbe_taille_fiche?: number
    // Contour des champs de recherche, listes déroulantes et déclencheurs de filtres (story
    // backlog-admin-19), lu par l'utilitaire `border-field-border/NN`. Absent : le noyau n'émet
    // rien et le défaut de `@theme` (`--color-field-border`, `var(--color-amber-200)`) s'applique.
    field_border_color?: string
    // Texte secondaire du site public (phrases d'aide, sources, crédits des photos, compteurs
    // discrets ; story backlog-admin-34), lu par l'utilitaire `text-muted-text`. Absent : le noyau
    // n'émet rien et le défaut de `@theme` (`--color-muted-text`, `var(--color-gray-400)`) s'applique.
    muted_text_color?: string
    // Texte posé sur un aplat de la couleur d'accentuation (boutons « Infos », « Copier le lien »,
    // pastilles, « Enregistrer » de l'admin ; story backlog-admin-29), lu par `--color-on-accent`.
    // Absent ou `'auto'` : le plus lisible des deux (`#ffffff` ou `#1a1a1a`), le rendu d'avant la
    // story. `'white'` et `'dark'` forcent l'une des deux encres, même peu lisible (la page avertit).
    on_accent_text?: 'auto' | 'white' | 'dark'
    // Texte du sommaire (bouton flottant et panneau de `SectionTOC` ; story backlog-sommaire-3b).
    // Absent : le noyau n'émet rien et le défaut de `@theme` (`--color-toc-text`,
    // `var(--color-primary-ink-site)`) s'applique.
    toc_text_color?: string
    // Icônes, barre de la ligne courante, contours, filet, anneau de focus et fonds teintés du
    // sommaire (story backlog-sommaire-3b). Absent : le noyau n'émet rien et le défaut de `@theme`
    // (`--color-toc-accent`, `var(--color-accent-ink-site)`) s'applique.
    toc_accent_color?: string
    // Couleurs de l'arbre du vivant (story backlog-arbre-couleurs-3, D3-1) : comment la rampe des
    // graphiques s'applique aux représentations de l'accueil Espèce. Absents : une couleur par grand
    // groupe, la répartition d'origine, l'écart moyen (statu quo). Listes : `especes/reglagesArbre.ts`.
    arbre_mode?: ModeArbre
    // Entier de 0 à 99 ; 0 : la répartition d'origine.
    arbre_tirage?: number
    arbre_largeur?: LargeurArbre
    // Couleurs fixées de grands groupes (story backlog-arbre-couleurs-6) : `cd_ref` de l'ancre et
    // `#rrggbb` minuscule, au plus 12. Absent : aucune épingle. Une épingle orpheline est conservée.
    arbre_epingles?: EpingleArbre[]
  }
  // `colonnes_lr` : colonnes de Listes rouges du tableau patrimonial, item `listePatrimoniale`
  // seul (story backlog-liste-patrimoniale-colonnes-lr ; lecture par `resolveColonnesLr`).
  // Sans `order` : l'ordre se lit par `resolveLayoutConfig` (voir `StatsConfigItem`).
  stats_config: StatsConfigItem[]
  territories_config: { key: string; label: string; enabled: boolean; order: number }[]
  basemaps: {
    predefined: string[]
    dark_basemaps: string[]  // clés de basemaps considérés comme "sombres" (prédéfinis + custom)
    custom: CustomBasemap[]
    api_keys: Record<string, string>
    labels: Record<string, string>
    default: string
  }
  features: {
    share: boolean
    download: boolean
    comparison: boolean
    quick_copy?: boolean
    chart_info: boolean
    chart_fullscreen: boolean
    chart_table: boolean
    chart_data_export: boolean
    chart_png_export: boolean
    chart_embed: boolean
    // Surcharges PAR-SURFACE FICHE des 6 toggles chart_* (story 19-1, ADR-19-05) — toutes
    // optionnelles (clé absente ⇒ hérite du global via la cascade `flagFiche`). AUCUNE clé `csv`.
    // ⚠️ ÉCRITURE SQL : le merge JSONB `||` est SHALLOW — `value || '{"fiche":{…}}'` REMPLACE tout
    // le sous-objet. Modifier UNE clé sans perte ⇒ jsonb_set(value,'{fiche,chart_embed}','true').
    // La divergence `DEFAULT_FICHE` (fullscreen/table ON) vs les défauts territoire ci-dessous
    // (chart_fullscreen/chart_table = false) est DÉLIBÉRÉE (ADR-19-06) — voir src/lib/charts/ficheFlags.ts.
    fiche?: FicheFeatureOverrides
    show_incomplete_year: boolean
    default_year_start: number | null
    show_header_kpis: boolean
    // Surface `/especes` — panneau « À propos » de la colonne de droite (description
    // encyclopédique + période d'apparition + signature éditeur). Défaut `true` (statu quo) ;
    // décoché, la liste d'espèces occupe toute la colonne.
    show_apropos_especes?: boolean
  }
  // `section` optionnel (backlog-filtres-territoire-sections-avancees) : hiérarchie
  // éditoriale « Filtres par défaut » / « Filtres avancés » pour le visiteur territoire.
  // Absent ⇒ résolu en `'default'` (statu quo strict, zéro migration). Champ TERRITOIRE
  // uniquement — inerte en lecture pour `filters_config_arbre`/`filters_config_fiche`
  // (schéma Zod partagé, décision 9 de la story ; ne pas scinder le schéma pour ça).
  // `n` (backlog-filtres-especes-12) : le paramètre N d'un raccourci de l'accueil Espèce (« Non
  // revues depuis N ans », « Nouvelles »). Lu sur `filters_config_arbre` seulement, par
  // `resolveParametresRaccourcis` ; inerte ailleurs (même schéma partagé que `section`).
  filters_config: { key: string; label: string; enabled: boolean; order: number; section?: 'default' | 'avance'; n?: number }[]
  // Filtres surfaces ESPÈCES (story 12-2b) — même shape plate que `filters_config`.
  // `filters_config_arbre` : 6 chips taxo du catalogue `/especes`. `filters_config_fiche` :
  // 3 axes lieu/mois/année des fiches explorables. Défaut `[]` (INV-E : registre complet).
  filters_config_arbre: { key: string; label: string; enabled: boolean; order: number; n?: number }[]
  filters_config_fiche: { key: string; label: string; enabled: boolean; order: number }[]
  editorial: {
    footer: string
    legal: string
    welcome: string
    welcome_title?: string  // titre affiché en haut du popup d'accueil (style text-gradient)
    welcome_image?: string  // base64 data URL — image 16:9 affichée en haut du popup d'accueil
    // Story 12-5 — pop'ups éditoriales par surface (extension douce D-s1). Quand
    // absent, `resolveEditorialPopups` interprète les champs welcome* legacy comme
    // une entrée territoire (migration lazy D-s2, INV-E). Modèle/résolution dans
    // src/lib/editorialPopups.ts.
    popups?: EditorialPopup[]
  }
  logo: {
    data: string
    alt: string
    href: string
    // Facteurs d'échelle multiplicateurs appliqués à la hauteur de base de chaque rendu
    // du logo. `1` = taille par défaut. Les bases (px) sont définies dans LOGO_BASE_HEIGHTS
    // (src/lib/logoSizing.ts) — ne pas hardcoder ailleurs.
    scale_desktop?: number
    scale_mobile?: number
    /** Hérité, plus lu (backlog-admin-32, D6) : le logo flottant qui le lisait est supprimé. */
    scale_header?: number
    // Marge minimale (px) entre le logo et le bord de son cadre, par accueil (backlog-admin-32,
    // D1). Absente : `LOGO_MARGE_DEFAUT`. Bornes et résolution dans src/lib/logoSizing.ts.
    marge_min_desktop?: number
    marge_min_mobile?: number
  }
  favicon: { data: string }
  og_image: { data: string }
  seo: {
    title: string
    subtitle: string
    description: string
    /** Hérité, plus lu (backlog-admin-33, D3) : og:title vaut le titre de la page. */
    og_title?: string
    /** Hérité, plus lu (backlog-admin-33, D3) : og:description vaut la description de la page. */
    og_description?: string
    /** Hérité, plus lu (backlog-admin-33, D4) : aucune og:url n'est émise. */
    og_url?: string
    /** Hérité, plus lu (backlog-admin-33, D5) : `<html lang="fr">` est fixe. */
    lang?: string
    robots: string
    citation_author?: string  // Auteur pour les citations APA/BibTeX — ex: "Mon association / GeoNature"
    data_provider?: string    // Fournisseur de données pour les exports CSV/XLSX — ex: "GeoNature"
    // Story A3 (AC11) — source des CONTOURS (≠ data_provider, qui est celle des
    // observations). ⛔ Pas de défaut : une attribution inventée serait crue.
    geo_attribution?: string  // ex: "Contours : © les contributeurs OpenStreetMap — ODbL"
    // AD6/D9 : bloc espèce optionnel — fallback sur les champs territoire ci-dessus si absent.
    // Logique de fallback : seo.espece?.title ?? seo.title (implémentée en 10-3, pas ici).
    // DEFAULT absent intentionnellement : évite une divergence silencieuse DEFAULT territoire ≠ DEFAULT espèce.
    espece?: {
      title: string
      subtitle: string
      description?: string
      /** Hérité, plus lu (backlog-admin-33, D3). */
      og_title?: string
      /** Hérité, plus lu (backlog-admin-33, D3). */
      og_description?: string
    }
  }
  // Composition du menu de partage par surface (story 14-5) — forme + défaut dans le noyau
  // pur `src/lib/shareConfig.ts`. ⚠️ Ne JAMAIS lire cette clé en direct pour décider d'un
  // rendu : `getShareConfig(surface, { share_config, share_menu })` est le helper UNIQUE
  // (il résout la cascade share_config > shim share_menu > défauts). Même discipline
  // « helper unique » que resolveBetaFeatures/getAppMode.
  share_config: ShareConfig
  // ⚠️ LEGACY (≤ 14-4), territoire-only, READ-ONLY via le shim de `getShareConfig`.
  // Plus AUCUN writer ne l'écrit depuis 14-5 : le writer admin produit `share_config`, qui
  // prend la main dès sa première écriture. On laisse `share_menu` pourrir en base — JAMAIS
  // de DROP, ni ici, ni en DB (la table admin n'a pas de migrations : le deep-merge en
  // lecture EST la migration). C'est ce qui garantit qu'une instance en prod aujourd'hui
  // (qui n'a QUE `share_menu`) rende exactement ce qu'elle rendait avant.
  //
  // Rappels de sémantique legacy, conservés parce que le shim les traduit :
  // - 14-3 (D2) : `tabs.lien` ne gouverne PLUS un onglet (« Lien & Réseaux » a fusionné dans
  //   « Partager ») mais les Étages 1+2 → traduit en `options.partager: ['composition']`.
  // - `tabs.fiche` → `'fiche_synthese'` (renommage D7). `tabs.partage || tabs.lien` → `'partager'`.
  //
  // Les endpoints /api/territoires/badge et /api/territoires/og restent publics même si ces toggles sont off,
  // car ils servent aussi aux balises <meta og:image> et previews sociales. Pour un verrouillage serveur,
  // ouvrir une story dédiée (pas de scope creep ici — voir Story 5.13 AC8).
  share_menu: {
    tabs: {
      partage: boolean
      lien: boolean
      pdf: boolean
      fiche: boolean
      donnees: boolean
    }
    partage_options: {
      qrcode: boolean
      social: boolean
      fiche_officielle: boolean
      presenter: boolean
      integrer: boolean
    }
  }
  // Singleton policy choroplèthe (lue côté public via /api/choropleth-ui, RÉSOLUE en
  // `allowed_ranks` par `resolveAllowedRanks`). Deux clés — patron share_menu→share_config :
  //  - `allowed_ranks` (story backlog-choropleth-b) : dimensions filtrables autorisées (nouveau format) ;
  //  - `max_filter_level` : LEGACY, jamais DROP (D1), lu en shim quand `allowed_ranks` absent.
  // Les deux optionnelles : instance vierge (aucune des deux) ⇒ défaut permissif all-dims.
  choropleth_ui: {
    max_filter_level?: ChoroplethMaxFilterLevel
    allowed_ranks?: ChoroplethDim[]
  }
  // Défaut choroplèthe accueil par tenant (story backlog-choropleth-d) — forme STOCKÉE, résolue
  // par `resolveChoroplethDefault` (noyau pur). ⚠️ Ne JAMAIS lire cette clé en direct pour
  // décider d'un rendu : le bootstrap accueil passe par la valeur RÉSOLUE exposée par
  // `/api/choropleth-ui`. Optionnelle : une instance vierge n'a pas la clé (delete au merge) et
  // le bootstrap ne fait rien (comportement actuel, AC7).
  choropleth_default: ChoroplethDefaultStored
  // Style de la carte choroplèthe : forme STOCKÉE, résolue par `resolveChoroplethStyle` (noyau
  // pur `choroplethStyle.ts`). ⚠️ Ne JAMAIS la lire en direct pour décider d'un rendu : le
  // visiteur reçoit la valeur RÉSOLUE de `/api/choropleth-ui`, shim de la table compris
  // (`lireStyleStocke`, `choroplethStyleServer.ts`). Optionnelle : absente au merge.
  choropleth_style: ChoroplethStyleStocke
  // Composition du panneau « Couches » — forme STOCKÉE, résolue par `resolveAllowedRampIds`
  // (noyau pur `layersConfig.ts`, sans `pool`). ⚠️ Ne JAMAIS lire `ramps.allowed` en direct
  // pour décider d'un rendu : le sélecteur visiteur passe par la valeur RÉSOLUE exposée par
  // `/api/choropleth-ui`. Contrairement à `share_config`/`choropleth_default`, cette clé
  // n'est PAS `delete` au merge : la distinction vierge↔configuré vit un cran plus bas
  // (`ramps.allowed` présent ou non), qu'un défaut `{}` ne peut pas masquer.
  layers_config: LayersConfig
  // Ce que l'observatoire montre des statuts de conservation (story `backlog-statuts-s6`) —
  // forme STOCKÉE, résolue par `resolveStatutsConfig` (noyau pur `statutsConfig.ts`, sans
  // `pool`). ⚠️ Ne JAMAIS lire cette clé en direct pour décider d'un rendu : les surfaces
  // consomment la valeur RÉSOLUE servie par `getStatutsConfig()`. Comme `layers_config`,
  // cette clé n'est PAS `delete` au merge : l'idiome inversé rend la distinction
  // vierge ↔ configuré sans objet (aucun masque = toutes les cases cochées, même écran).
  statuts_config: StatutsConfig
  // Placement du bandeau de chiffres clés (story `backlog-kpi-placement-1-cle-resolveur`) —
  // forme STOCKÉE, résolue par `resolveKpiPlacement` (noyau pur `kpiPlacement.ts`, sans
  // `pool`). ⚠️ Ne JAMAIS lire cette clé en direct pour décider d'un rendu. Comme
  // `layers_config`/`statuts_config`, elle n'est PAS `delete` au merge : l'absence de chaque
  // CHAMP porte déjà la distinction vierge↔configuré, qu'un défaut `{}` ne masque pas.
  kpi_placement: KpiPlacementConfig
  // Ordre et sections des graphiques, par monde (story `backlog-sommaire-4-contrat-layout-config`) :
  // forme STOCKÉE, résolue par `resolveLayoutConfig` (noyau pur `layoutConfig.ts`). ⚠️ Ne JAMAIS
  // la lire en direct pour décider d'un rendu, ni reposter la sortie du résolveur (elle figerait la
  // dérivation) : l'écran re-poste `sanitizeStoredLayoutConfig`.
  layout_config: LayoutStocke
  // Signaux des observations diffusées à une échelle plus large (stories `backlog-sensibilite-7`
  // puis `-11`) : forme STOCKÉE, résolue par `resolveDiffusionAffichage` (noyau pur). ⚠️ Ne JAMAIS
  // la lire en direct pour décider d'un rendu. Pas `delete` au merge : l'absence de chaque champ
  // porte déjà la distinction vierge↔configuré.
  diffusion_affichage: DiffusionAffichageConfig
  // Contraintes de navigation cartographique (bounding box + zoom min/max).
  // max_bounds : [[lng_SW, lat_SW], [lng_NE, lat_NE]] — null = pas de limite.
  // min_zoom_accueil : zoom minimum sur la carte d'accueil.
  // max_zoom : zoom maximum commun aux deux cartes.
  // obs_dezoom_levels : nombre de niveaux de dézoom autorisés depuis le zoom fitBounds dans ObsMap.
  map_constraints: {
    max_bounds_enabled: boolean
    max_bounds: [[number, number], [number, number]]
    min_zoom_accueil: number
    max_zoom: number
    obs_dezoom_levels: number
  }
  // hash absent du type public — uniquement exposed via getSiteAccessConfig() (server-only)
  site_access: {
    enabled: boolean
    version: number
  }
  // Région de référence du tenant — pilote la priorité « Liste Rouge Régionale »
  // et « ZNIEFF déterminante » de la région courante dans la classification des
  // statuts (src/lib/especeStatuts.ts) + le catalogue SQL (story prep-postepic10-7).
  // `cd_sig` = liste des codes SINP/INSEE de taxonomie.v_bdc_status comptés comme
  // « régionaux courants » (LRR = code région `INSEER<code>` ; ZDET = codes
  // département `INSEED<code>`), insensibles à la casse. Ex. une base de Picardie :
  // ['INSEER22','INSEER32','INSEED02','INSEED60','INSEED80']. Défaut `[]` = NEUTRE
  // (aucune LRR/ZDET priorisée comme régionale — jamais Picardie par défaut).
  region_ref: {
    cd_sig: string[]
  }
  // Pilotage des visualisations (story 12-2, forme GELÉE 15-4). `hidden` Record PLAT
  // namespacé (`fiche.*` vs clés territoire nues — disjonction des espaces de clés, W-4) ;
  // `order` par contexte. Défaut `{}` (INV-E : config absente = tout visible, ordre du
  // registre). Isolation par surface (INV-C) garantie par le namespace des clés.
  visu_config: AdminVisuConfig
  // Réglages fiche par tenant (story opt-in #2/#3). `donnees_volumineuses_threshold` =
  // seuil `nb_obs` de bascule en « lecture seule volume », ABAISSABLE sous le défaut
  // 60 000 (clampé `[PLANCHER, 60000]` à l'écriture Zod ET à la lecture runtime). Défaut
  // = plafond (`DONNEES_TROP_VOLUMINEUSES_THRESHOLD`). `optin_interactivite_masque` (opt-in #3,
  // AC5) = `true` masque le bouton « Activer les filtres » sur les fiches volumineuses (vitrine en
  // lecture seule guidée) ; absent/`false` ⇒ bouton visible. Valeurs exposées publiquement (non
  // sensibles) pour l'affichage admin ; la décision de bascule reste 100 % serveur.
  fiche_config: { donnees_volumineuses_threshold: number; optin_interactivite_masque?: boolean }
  // Features en beta (story 14-4) — état BRUT DB, pour l'écran /admin/partage (D13).
  // ⚠️ Ne PAS consommer cette valeur pour décider d'un rendu public : la valeur qui fait
  // foi côté public est la valeur RÉSOLUE (resolveBetaFeatures(), qui applique en plus la
  // cascade env). Ici, `ResolvedBetaFeatures` sert de forme partagée (3 booléens).
  beta_features: ResolvedBetaFeatures
  // Composition des représentations `/especes` (story 23-3) — valeur STOCKÉE brute. Comme
  // `share_config`, cette clé se fait `delete` au merge de `getAdminConfig` : le résolveur pur
  // `getRepresentationsConfig` a besoin de voir l'ABSENCE (vierge) vs une valeur (composé).
  representations_config: RepresentationsConfig
  // On/off analytics maison (story analytics-1) — état brut DB `{ enabled }`. La décision de
  // mesure côté serveur reste 100 % dans getAnalyticsEnabled() (fail-safe OFF) ; ici la valeur
  // sert l'affichage admin et le court-circuit client (optimisation).
  analytics_config: AnalyticsConfig
  // Provenance des chiffres (story `backlog-instances-gbif-5a-bloc-provenance`) — forme STOCKÉE,
  // résolue par `resolveProvenance` (noyau pur `provenance.ts`, sans `pool`). ⚠️ Ne JAMAIS la lire
  // en direct pour décider d'un rendu : la valeur résolue descend du RootLayout par
  // `ProvenanceProvider`. Écrite en SQL par l'opérateur : aucun Zod ne la voit passer, le
  // résolveur est tolérant champ par champ.
  provenance: ProvenanceStockee
  // admin_auth est intentionnellement absent : ne jamais exposer côté client
}

// ─── DEFAULT_ADMIN_CONFIG ────────────────────────────────────────────────────

// Valeurs par défaut alignées sur l'état actuel du site
// admin_auth est inclus dans le type interne mais pas dans AdminConfig public
export const DEFAULT_ADMIN_CONFIG: AdminConfig & { admin_auth: unknown; site_access: { enabled: boolean; hash: string; version: number } } = {
  admin_auth: null,
  site_access: { enabled: false, hash: '', version: 0 },
  // Défaut déclaré UNE fois, dans le noyau pur (story backlog-admin-07) : même référence.
  theme: DEFAULT_THEME,
  stats_config: [],
  territories_config: [],
  // Défaut d'usine libre et sans clé (story backlog-fonds-libres-4, D-F1, D-F2) : MapTiler n'est
  // proposé que si l'admin le retient, et seulement avec une clé.
  basemaps: {
    predefined: ['positron'],
    dark_basemaps: ['satellite'],
    custom: [] as CustomBasemap[],
    api_keys: {},
    labels: {} as Record<string, string>,
    default: 'positron',
  },
  features: {
    share: false,
    download: false,
    comparison: false,
    quick_copy: false,
    chart_info: true,
    chart_fullscreen: false,
    chart_table: false,
    chart_data_export: false,
    chart_png_export: false,
    chart_embed: false,
    show_incomplete_year: false,
    default_year_start: null,
    show_header_kpis: true,
    // Défaut = comportement actuel : aucune instance existante ne change, aucune ligne
    // DB requise, zéro migration SQL. Le merge SHALLOW de `features` (ci-dessous) fait
    // hériter ce défaut aux lignes `features` antérieures à cette story.
    show_apropos_especes: true,
  },
  filters_config: [],
  // Défaut NEUTRE (INV-E, story 12-2b) : clé vide ⇒ tous les filtres de la surface
  // activés, dans l'ordre du registre. Aucune instance existante ne change de comportement.
  filters_config_arbre: [],
  filters_config_fiche: [],
  editorial: {
    footer: '',
    legal: '',
    welcome: '',
  },
  logo: {
    data: '/assets/logo/logo_nel.png',
    alt: 'Logo',
    // Vide : le logo des accueils n'est pas cliquable (backlog-admin-32, D7). L'ancien défaut
    // `/` n'a jamais été visible, il mènerait à la page elle-même.
    href: '',
    scale_desktop: 1,
    scale_mobile: 1,
    scale_header: 1,
  },
  favicon: { data: '' },
  og_image: { data: '' },
  seo: {
    title: 'Mon Observatoire',
    subtitle: 'Observatoire naturaliste',
    description: 'Observatoire naturaliste',
    // `og_title`, `og_description`, `og_url`, `lang` : plus lus, sans défaut (backlog-admin-33, D6).
    // Le défaut « Mon Observatoire » de `og_title` titrait tout lien partagé.
    robots: 'noindex',
    citation_author: '',
    data_provider: 'GeoNature',
  },
  // Défaut = tout-ON par surface, MOINS ce qui n'a pas de sens sur la fiche (D3/§4ter).
  // Source unique — `DEFAULT_SHARE_CONFIG` de shareConfig.ts, pour que le défaut de l'écran
  // admin, celui de la cascade et celui-ci ne puissent pas diverger. Divergence VOULUE avec
  // `beta_features` (tout-OFF juste en dessous) : composition fail-OPEN, cycle de vie fail-SAFE.
  share_config: DEFAULT_SHARE_CONFIG,
  // LEGACY — conservé à l'identique (jamais de DROP). Plus aucun writer ne l'écrit.
  share_menu: {
    tabs: {
      partage: true,
      lien: true,
      pdf: true,
      fiche: true,
      donnees: true,
    },
    partage_options: {
      qrcode: true,
      social: true,
      fiche_officielle: true,
      presenter: true,
      integrer: true,
    },
  },
  // Défaut = objet VIDE ⇒ `resolveAllowedRanks({})` renvoie TOUTES les dimensions
  // (instance vierge permissive, recherche pleinement utile). Un tenant abaisse la
  // policy en écrivant `allowed_ranks` ; une instance legacy garde son `max_filter_level`
  // (deep-merge par remplacement de la clé — jamais réintroduit par ce défaut vide).
  choropleth_ui: {},
  // Défaut = statu quo (`obs`, sans filtre). ⚠️ Comme `share_config`, cette clé se fait `delete`
  // au merge de `getAdminConfig` : ce défaut n'est là que pour la complétude de type. Sa présence
  // ici NE crée jamais de ligne DB — l'ABSENCE de la clé en base fait résoudre à `null` (vierge),
  // sa PRÉSENCE fait résoudre à une valeur (configuré). Ne PAS retirer le delete.
  choropleth_default: { metric: 'obs', filtre: null },
  // Défaut = objet VIDE ⇒ chaque analyse garde son style par défaut. ⚠️ `delete` au merge de
  // `getAdminConfig`, comme `choropleth_default` : ce défaut n'existe que pour la complétude de
  // type. L'ABSENCE de la clé fait lire la table legacy `choropleth_config` (shim, AC4) ; la
  // pré-remplir rendrait le shim mort et effacerait le style de toute instance non migrée.
  choropleth_style: {},
  // Défaut = objet VIDE ⇒ `resolveAllowedRampIds({})` renvoie `null` (aucune curation) et le
  // visiteur voit la sélection par défaut d'ADR-05 (7 rampes). ⚠️ Ce défaut N'EST PAS `delete`
  // au merge (contrairement à `share_config`/`choropleth_default`) : la distinction
  // vierge↔configuré vit dans `ramps.allowed`, un cran plus bas, qu'un `{}` ne masque pas.
  layers_config: DEFAULT_LAYERS_CONFIG,
  // Défaut = objet VIDE ⇒ `resolveStatutsConfig({})` rend le STATU QUO strict (pastille
  // allumée, aucune préférence, aucun masque). Aucune ligne DB requise au bootstrap d'un
  // tenant, zéro migration : le deep-merge en lecture EST la migration.
  statuts_config: DEFAULT_STATUTS_CONFIG,
  // Défaut = objet VIDE, surtout PAS `{fiche:'flux',territoire:'flux'}` : c'est ce qui permet
  // à `sanitizeStoredKpiPlacement` de préserver l'ABSENCE quand l'écran admin re-poste (une
  // 3ᵉ surface future resterait sinon invisible à vie pour tout tenant ayant enregistré une
  // fois). `resolveKpiPlacement(surface, {})` rend `'flux'` : statu quo strict, aucune ligne
  // DB requise au bootstrap d'un tenant — le deep-merge en lecture EST la migration.
  kpi_placement: DEFAULT_KPI_PLACEMENT_CONFIG,
  // Défaut = objet VIDE et GELÉ (référence partagée par la copie superficielle de `getAdminConfig`).
  // `resolveLayoutConfig(monde, {}, historique)` dérive l'ordre historique, aucune section : aucune
  // ligne DB requise au bootstrap d'un tenant, aucune migration (D-S4).
  layout_config: DEFAULT_LAYOUT_CONFIG,
  // Défaut = objet VIDE (gelé), surtout pas les quatre `true` : `sanitizeStoredDiffusionAffichage`
  // préserve l'absence au re-post. `resolveDiffusionAffichage({})` rend les quatre signaux, le défaut
  // de la clé : aucune ligne DB requise au bootstrap d'un tenant.
  diffusion_affichage: DEFAULT_DIFFUSION_AFFICHAGE_CONFIG,
  map_constraints: {
    max_bounds_enabled: true,
    max_bounds: [[-6.5, 40.5], [12.5, 52.0]], // France métro + Corse + marge
    min_zoom_accueil: 4,
    max_zoom: 18,
    obs_dezoom_levels: 2,
  },
  // Défaut NEUTRE : aucune région de référence → aucune LRR/ZDET priorisée comme
  // régionale courante (jamais Picardie par défaut, story prep-postepic10-7 AC3).
  region_ref: {
    cd_sig: [],
  },
  // Défaut NEUTRE (INV-E) : aucune visu masquée, aucun réordonnancement → tout visible
  // dans l'ordre du registre, sur les 2 surfaces. Aucune instance existante ne change.
  visu_config: {},
  // Défaut = plafond : aucune instance ne change de comportement tant qu'elle n'abaisse
  // pas explicitement le seuil (story opt-in #2). Clé absente ⇒ ce défaut (INV-E).
  fiche_config: { donnees_volumineuses_threshold: DONNEES_TROP_VOLUMINEUSES_THRESHOLD, optin_interactivite_masque: false },
  // Défaut OFF partout (story 14-4) : une capacité en test n'est jamais servie tant que
  // l'exploitant n'a rien dit. Source unique — `DEFAULT_BETA_FEATURES` de betaFeatures.ts,
  // pour que le défaut de l'écran admin et celui du résolveur ne puissent pas diverger.
  beta_features: { ...DEFAULT_BETA_FEATURES },
  // Défaut tout-ON-constructible (story 23-3) : 2 tuiles, ouverture sur l'arbre (statu quo).
  // ⚠️ Comme `share_config`/`choropleth_default`, cette clé se fait `delete` au merge de
  // `getAdminConfig` : ce défaut n'est là que pour la complétude de type. Sa présence ici NE
  // crée jamais de ligne DB — l'ABSENCE de la clé en base fait résoudre à la valeur pleine
  // (vierge, INV-E) via `getRepresentationsConfig(undefined)`. Ne PAS retirer le delete.
  representations_config: DEFAULT_REPRESENTATIONS_CONFIG,
  // Défaut OFF (story analytics-1) : une instance vierge ne mesure jamais tant que l'admin
  // n'a rien activé. Source unique — `DEFAULT_ANALYTICS_CONFIG` d'analyticsConfigCore, pour
  // que le défaut de l'écran admin et celui du résolveur serveur ne puissent pas diverger.
  analytics_config: { ...DEFAULT_ANALYTICS_CONFIG },
  // ⛔ Défaut = objet VIDE, et c'est la seule valeur honnête : `resolveProvenance({})` rend
  // `null`, donc aucune ligne ne s'affiche (AC1, statu quo). Surtout aucune `source` par défaut
  // (D-5a-2 : une provenance fausse est crue). Pas de `delete` au merge de `getAdminConfig`
  // (contrairement à `share_config`) : la cascade n'a besoin de distinguer aucun « vierge » d'un
  // « configuré », `{}` et « absent » rendent tous deux `null`, et `{}` reste valide au schéma.
  provenance: {},
}

// Clés publiques autorisées dans AdminConfig (hors admin_auth, hors clés internes)
// ⚠️ Whitelist désynchronisable de son pendant écriture ALLOWED_API_KEYS (lib/adminConfigEcriture.ts) :
// échec de LECTURE MUET (le POST réussit, updated_at avance, getAdminConfig() rend le défaut pour
// toujours). Divergent légitimement — ne pas tester leur égalité. Règle documentée dans
// docs/admin-config/share-config.md (retirée du registre d'invariants en 22-3 réouverture : hors barre d'admission).
const PUBLIC_CONFIG_KEYS = new Set<string>([
  'theme', 'stats_config', 'territories_config', 'basemaps',
  'features', 'filters_config', 'filters_config_arbre', 'filters_config_fiche',
  'editorial', 'logo', 'favicon', 'og_image', 'seo',
  // ⚠️ `share_config` DOIT être ici ET dans `ALLOWED_API_KEYS` (lib/adminConfigEcriture.ts) :
  // ce filtre-ci est celui de la LECTURE (`continue` ~40 lignes plus bas). L'oublier ferait un
  // échec MUET — le POST réussirait, `updated_at` avancerait, l'écran afficherait
  // « Modifications enregistrées », et `getAdminConfig()` rendrait le défaut pour toujours.
  'share_config', 'share_menu', 'choropleth_ui', 'map_constraints', 'site_access', 'region_ref',
  'visu_config', 'fiche_config', 'beta_features',
  // ⚠️ `analytics_config` DOIT être ici (LECTURE publique — le court-circuit client de
  // `track.ts` lit `analytics_config.enabled`) ET dans `ALLOWED_API_KEYS` (ÉCRITURE,
  // adminConfigEcriture.ts). L'oublier ICI est un échec MUET : le POST admin réussirait, `updated_at`
  // avancerait, et le client garderait le défaut. Le SERVEUR reste l'autorité (getAnalyticsEnabled)
  // ⇒ l'oubli ne casse pas la mesure, il neutralise juste l'optimisation client.
  'analytics_config',
  // ⚠️ `representations_config` DOIT être ici (LECTURE publique — le menu client `RepresentationSwitch`
  // lit `available`) ET dans `ALLOWED_API_KEYS` (ÉCRITURE, adminConfigEcriture.ts). L'oublier ICI est un
  // échec MUET : le POST admin réussirait, `updated_at` avancerait, et le menu montrerait le défaut
  // (2 tuiles) pour toujours — la composition tenant ne s'appliquerait jamais côté visiteur (story 23-3).
  'representations_config',
  // ⚠️ `choropleth_default` DOIT être ici (LECTURE publique — le bootstrap accueil sert la valeur
  // résolue aux visiteurs) ET dans `ALLOWED_API_KEYS` (ÉCRITURE, adminConfigEcriture.ts). L'oublier ici
  // serait un échec MUET : le POST admin réussirait, `updated_at` avancerait, et `getAdminConfig()`
  // rendrait le défaut pour toujours — le défaut tenant ne s'appliquerait jamais côté visiteur.
  'choropleth_default',
  // ⚠️ `choropleth_style` DOIT être ici (LECTURE : `/api/choropleth-ui` sert le style résolu au
  // visiteur, et `/admin/carte` peint ses éditeurs depuis la valeur stockée) ET dans
  // `ALLOWED_API_KEYS`. L'oublier ICI : le POST réussit, et la carte garde le style de la table.
  'choropleth_style',
  // ⚠️ `layers_config` DOIT être ici (LECTURE publique — `/api/choropleth-ui` sert la liste
  // RÉSOLUE des rampes proposées au visiteur) ET dans `ALLOWED_API_KEYS` (ÉCRITURE,
  // adminConfigEcriture.ts). L'oublier ICI est un échec MUET : le POST admin réussirait, l'écran
  // afficherait « Modifications enregistrées », et le visiteur garderait les 7 rampes par
  // défaut pour toujours — la curation tenant ne s'appliquerait jamais.
  'layers_config',
  // ⚠️ `statuts_config` DOIT être ici (LECTURE — l'écran admin peint ses cases depuis l'état
  // brut DB, et les surfaces publiques reçoivent la valeur résolue en SSR-hint) ET dans
  // `ALLOWED_API_KEYS` (ÉCRITURE, adminConfigEcriture.ts). L'oublier ICI est l'échec MUET que le
  // projet refait à chaque story admin : le POST réussit, `updated_at` avance, l'écran
  // affiche « Modifications enregistrées », et `getAdminConfig()` rend le défaut pour toujours.
  'statuts_config',
  // ⚠️ `kpi_placement` DOIT être ici (LECTURE publique — la fiche et la page territoire
  // décident où rendre leur bandeau) ET dans `ALLOWED_API_KEYS` (ÉCRITURE, adminConfigEcriture.ts).
  // L'oublier ICI est LE mode de panne à écarter en premier si le réglage semble inerte : le
  // POST réussit, le toast est vert, `updated_at` avance, et la surface publique sert `'flux'`
  // pour toujours. Rien ne rougit nulle part, et le symptôme rapporté sera « le réglage ne
  // marche pas », six semaines plus tard, loin d'ici.
  'kpi_placement',
  // ⚠️ `layout_config` (story `backlog-sommaire-5-ecriture-layout-par-monde`) DOIT être ici (LECTURE
  // publique : les pages la résolvent côté serveur) ET dans `ALLOWED_API_KEYS` (ÉCRITURE,
  // adminConfigEcriture.ts). L'oublier ICI est l'échec MUET : le POST réussit, le toast est vert, et
  // le visiteur garde la dérivation pour toujours. Il retirerait aussi du GET admin les jetons de
  // version par monde (`layout_config_monde.<monde>`), filtrés par `estClePubliqueAdmin`.
  'layout_config',
  // ⚠️ `diffusion_affichage` (story `backlog-sensibilite-7`) DOIT être ici (LECTURE : la page
  // territoire la résout) ET dans `ALLOWED_API_KEYS` (ÉCRITURE). L'oublier ICI est l'échec MUET :
  // le POST réussit, et la page sert le défaut pour toujours.
  'diffusion_affichage',
  // ⚠️ `provenance` DOIT être ici (LECTURE publique — le RootLayout résout la valeur et la publie
  // à la ligne de provenance des six surfaces de tête). Elle est, elle, ABSENTE d'`ALLOWED_API_KEYS`
  // (écrite en SQL par l'opérateur, D-5a-4). ⛔ L'oublier ICI est l'échec le plus MUET du dépôt,
  // parce qu'il n'y a même pas de POST pour le trahir : la ligne existe en base, `getAdminConfig()`
  // rend `{}`, et le bloc n'apparaît jamais. Seule la preuve de bout en bout (AC9,
  // `provenanceLecture.test.ts`) l'attrape.
  'provenance',
  // ⚠️ `app_mode` et `default_world` sont ABSENTS D'ICI **À DESSEIN** (D7) : clés server-only,
  // lues exclusivement par leurs helpers uniques (`getAppMode` / `getDefaultWorld`). Ne pas
  // les « réparer » en les ajoutant — le réflexe du projet (« l'oubli côté lecture est un
  // échec MUET ») ne s'applique qu'aux clés PUBLIQUES, celles que `getAdminConfig()` sert.
])

/**
 * Le MÊME filtre de lecture que celui appliqué aux valeurs, exposé pour les métadonnées.
 *
 * ⚠️ **Story BAS-3.** `GET /api/admin/config` rend `{ config, updatedAt }` : `config` est
 * filtré ici même (`if (!PUBLIC_CONFIG_KEYS.has(row.key)) continue`), mais `updatedAt` était
 * bâti à part, par un `SELECT key, updated_at` **non filtré** — il portait donc le nom de la
 * clé `admin_auth` et la DATE du dernier changement de mot de passe. Sans conséquence tant
 * que la route exigeait une session ; le bac à sable l'ouvre à un visiteur anonyme.
 *
 * ⛔ **Un seul filtre, pas deux.** La règle du dépôt est de ne jamais ajouter un second
 * filtre à `GET /api/admin/config` (une deuxième vérité divergerait au premier ajout de clé).
 * On EXPORTE donc le prédicat existant au lieu d'en recopier la liste : une clé server-only
 * ajoutée demain (`app_mode`, `default_world`, `perimetre_regnes`… tous absents de la
 * whitelist) reste couverte par les deux canaux d'un coup.
 */
export function estClePubliqueAdmin(key: string): boolean {
  return PUBLIC_CONFIG_KEYS.has(key)
}


/**
 * Le jeton de version d'UNE clé (story backlog-admin-10), pour un écran qui lit sa valeur côté
 * SERVEUR et l'enregistre par le brouillon (`/admin/analytics`). Même jeton que
 * `GET /api/admin/config` : le texte PostgreSQL d'`updated_at`, jamais un `Date` JS (milliseconde).
 *
 * `null` : la ligne n'existe pas encore. `undefined` : la base n'a pas répondu, rien à contrôler
 * (l'écriture, elle, rendra sa propre erreur).
 */
export async function getAdminConfigVersion(key: string): Promise<string | null | undefined> {
  try {
    // preview-cablage-exempt: lecture GÉNÉRIQUE du seul jeton de version (`updated_at`), jamais d'une valeur rendue
    const result = await pool.query(
      `SELECT updated_at::text AS version FROM ${vm('admin_config')} WHERE key = $1`,
      [key]
    )
    const version = result.rows[0]?.version
    return typeof version === 'string' ? version : null
  } catch {
    return undefined
  }
}

/** La version et l'horodatage d'une clé, lus ensemble (`getAdminConfigReperes`). */
export interface RepereAdminConfig {
  /** Le jeton de version, `null` quand la ligne n'existe pas encore. */
  version: string | null
  /** `updated_at`, `null` quand la ligne n'existe pas encore. */
  modifieA: Date | null
}

/**
 * Les réglages SERVER-ONLY (D7) qu'un écran de l'admin affiche, lus par leurs helpers uniques
 * (`getAppMode`, `getDefaultWorldStored`, `getPerimetreRegnesStored`) et rendus par la page
 * « Périmètre et accueil », plus `embed_config` (`getEmbedConfigStored`), rendue par la page
 * « Territoires › Boutons et filtres », et `seuil_emprise` (`getSeuilEmpriseStored`) et
 * `zones_affichees` (`getZonesAfficheesStored`), rendues par la page « Territoires › Carte
 * d'accueil ». Leur date n'en dit pas plus que leur valeur, déjà à l'écran.
 *
 * ⛔ Liste FERMÉE de réglages, jamais un secret : `admin_auth` (date du dernier changement de mot
 * de passe) et `login_attempts` (réécrit à chaque tentative ratée) n'y entrent jamais, ce serait
 * rouvrir l'oracle que la story BAS-3 a fermé sur `GET /api/admin/config`.
 */
export const CLES_REGLAGES_SERVEUR = ['app_mode', 'default_world', 'perimetre_regnes', 'embed_config', 'seuil_emprise', 'zones_affichees'] as const

/**
 * Les jetons de version et les dates de modification de quelques clés (story backlog-admin-13b),
 * pour un écran qui lit ses valeurs côté SERVEUR et s'enregistre par le brouillon (« Périmètre et
 * accueil »). Même jeton que `GET /api/admin/config` ; la date se formate par `formaterModifieLe`.
 *
 * ⛔ Seules sont lues les clés publiques (`estClePubliqueAdmin`, le filtre des valeurs) et les
 * réglages server-only affichés (`CLES_REGLAGES_SERVEUR`) : toute autre clé rend « aucune ligne ».
 *
 * `null` : la base n'a pas répondu. Rien à contrôler au lot, aucune date à afficher.
 */
export async function getAdminConfigReperes(
  cles: readonly string[]
): Promise<Record<string, RepereAdminConfig> | null> {
  const out: Record<string, RepereAdminConfig> = Object.fromEntries(
    cles.map((cle) => [cle, { version: null, modifieA: null }])
  )
  try {
    // preview-cablage-exempt: lecture GÉNÉRIQUE des seuls jetons de version et dates (`updated_at`), jamais d'une valeur rendue
    const result = await pool.query(
      `SELECT key, updated_at, updated_at::text AS version FROM ${vm('admin_config')} WHERE key = ANY($1::text[])`,
      [cles.filter((cle) => estClePubliqueAdmin(cle) || (CLES_REGLAGES_SERVEUR as readonly string[]).includes(cle))]
    )
    for (const row of result.rows as { key: string; updated_at: Date | null; version: unknown }[]) {
      if (!Object.hasOwn(out, row.key)) continue
      out[row.key] = {
        version: typeof row.version === 'string' ? row.version : null,
        modifieA: row.updated_at ?? null,
      }
    }
    return out
  } catch {
    return null
  }
}

// ─── getAdminConfig ──────────────────────────────────────────────────────────

/**
 * Charge la configuration admin depuis la DB et la merge avec DEFAULT_ADMIN_CONFIG.
 * Ne retourne JAMAIS admin_auth — cette clé est réservée au serveur d'auth.
 * Retourne DEFAULT_ADMIN_CONFIG si la DB est indisponible (build statique, etc.).
 */
export async function getAdminConfig(): Promise<AdminConfig> { // preview-cablage-exempt: foyer de la fonction, pas un call-site de surface
  try {
    const result = await pool.query(
      `SELECT key, value, updated_at FROM ${vm('admin_config')}`
    )

    const merged: Record<string, unknown> = { ...DEFAULT_ADMIN_CONFIG }

    // ⚠️ `share_config` (14-5) est le SEUL défaut qu'on ne pré-remplit PAS ici : sa résolution
    // (défaut vs shim `share_menu` legacy) appartient à la cascade `getShareConfig`, qui a besoin
    // de l'ABSENCE de la clé pour faire tomber une instance legacy — qui n'a que `share_menu` —
    // sur le shim de compat. Pré-remplir le défaut tout-ON ferait TOUJOURS gagner l'étape 1 de la
    // cascade (`share_config?.[surface]` truthy) : le shim serait mort, et TOUTE instance en prod
    // ayant customisé `share_menu` (ex. onglet Données coupé) verrait sa customisation ignorée
    // silencieusement (régression AC5 de 14-5). Le loop ci-dessous ne restaure `share_config` que
    // si une ligne DB existe (writer 14-5 déjà passé) ; sinon la clé reste absente et la cascade
    // applique elle-même le défaut (étape 3) ou le shim (étape 2). `getShareConfig` gère `undefined`.
    delete merged['share_config']

    // ⚠️ Même discipline que `share_config` : `choropleth_default` n'est PAS pré-rempli. La
    // boucle ci-dessous ne le restaure que si une ligne DB existe (tenant configuré) ; sinon la
    // clé reste ABSENTE et `resolveChoroplethDefault(undefined)` rend `null` (vierge ⇒ bootstrap
    // accueil no-op = comportement actuel, AC7). Pré-remplir le défaut ferait TOUJOURS auto-activer
    // le choroplèthe obs sur toute instance vierge — régression AC7.
    delete merged['choropleth_default']

    // ⚠️ Même discipline (story backlog-admin-05) : `choropleth_style` n'est PAS pré-rempli. Clé
    // absente ⇒ le shim serveur lit la table legacy `choropleth_config` (AC4). Pré-remplir le
    // défaut `{}` ferait toujours gagner la clé, et le style des instances non migrées
    // retomberait au défaut du produit sans un mot.
    delete merged['choropleth_style']

    // ⚠️ Même discipline que `share_config`/`choropleth_default` (story 23-3) : `representations_config`
    // n'est PAS pré-rempli. La boucle ci-dessous ne le restaure que si une ligne DB existe (tenant
    // qui a composé) ; sinon la clé reste ABSENTE et `getRepresentationsConfig(undefined)` rend la
    // valeur pleine (vierge = 2 tuiles, INV-E). Pré-remplir le défaut ferait TOUJOURS gagner
    // « configuré » sur « vierge » et le résolveur ne verrait jamais l'absence.
    delete merged['representations_config']

    for (const row of result.rows) {
      if (!PUBLIC_CONFIG_KEYS.has(row.key)) continue // Ignorer admin_auth et clés inconnues
      // Deep-merge features : les nouveaux flags ajoutés au code héritent de leur défaut
      // quand la DB contient une ancienne version sans ces clés.
      if (row.key === 'features') {
        // Merge SHALLOW volontaire (story 19-1, AC13) : DEFAULT_ADMIN_CONFIG.features n'a PAS
        // de clé `fiche` ⇒ un `features` en base SANS `fiche` n'introduit aucun `fiche` fantôme,
        // et un `features.fiche` PARTIEL en base est conservé tel quel (pas deep-mergé). C'est
        // VOULU : la cascade `flagFiche` (features.fiche?.[k] ?? features[k] ?? DEFAULT_FICHE[k])
        // gère l'absence clé par clé À LA LECTURE — deep-merger `fiche` ici serait redondant.
        merged[row.key] = { ...DEFAULT_ADMIN_CONFIG.features, ...(row.value as object) }
      } else if (row.key === 'fiche_config') {
        // Deep-merge (comme features) : un `fiche_config` partiel en base (ancienne
        // version sans `donnees_volumineuses_threshold`) hérite du défaut = plafond.
        merged[row.key] = { ...DEFAULT_ADMIN_CONFIG.fiche_config, ...(row.value as object) }
      } else if (row.key === 'beta_features') {
        // Deep-merge (comme fiche_config, story 14-4 AC4) : un `beta_features` en base
        // écrit par une version antérieure (ex. `{"pdf": true}`, sans les flags ajoutés
        // depuis) hérite du défaut OFF pour les flags absents — jamais `undefined`. C'est
        // ce qui rend une 4e feature beta gratuite : aucun re-seed DB.
        merged[row.key] = { ...DEFAULT_ADMIN_CONFIG.beta_features, ...(row.value as object) }
      } else if (row.key === 'analytics_config') {
        // Deep-merge (comme beta_features, story analytics-1) : un `analytics_config` partiel
        // en base (`{}` écrit par voie SQL directe) hérite du défaut OFF pour `enabled` absent
        // — jamais `undefined`. Défense en profondeur (le résolveur serveur coerce déjà).
        merged[row.key] = { ...DEFAULT_ADMIN_CONFIG.analytics_config, ...(row.value as object) }
      } else if (row.key === 'seo') {
        // Deep-merge : le runbook 11 §10.a pose `seo` en psql avec le seul `geo_attribution`.
        // Sans ce merge, l'écran Identité visuelle renvoie un `seo` sans `subtitle` et `seoSchema`
        // refuse l'enregistrement (constaté sur biodiv-pne). `espece` et `geo_attribution`,
        // absents du défaut, restent absents : leur absence a un sens (D-s1, attributionGeo.ts).
        merged[row.key] = { ...DEFAULT_ADMIN_CONFIG.seo, ...(row.value as object) }
      } else {
        merged[row.key] = row.value
      }
    }

    // Si la DB ne contient pas de logo.data (null/undefined) → revenir au défaut.
    // Une chaîne vide ('') est un choix explicite de l'admin (retrait du logo) — ne pas écraser.
    const logo = merged['logo'] as { data: string | null | undefined; alt: string; href: string } | undefined
    if (logo && logo.data == null) {
      logo.data = DEFAULT_ADMIN_CONFIG.logo.data
    }

    // Supprimer admin_auth de la réponse publique (sécurité défense en profondeur)
    delete merged['admin_auth']

    // Supprimer le hash de site_access : seul enabled + version sont publics.
    // ⛔ **COPIE, JAMAIS `delete` EN PLACE.** `merged` est une copie SHALLOW de
    // `DEFAULT_ADMIN_CONFIG` : quand la base ne porte aucune ligne `site_access` (instance
    // vierge, ou toute instance avant le premier réglage de mot de passe de site),
    // `merged['site_access']` EST la référence du défaut module-level. Un `delete` y retirait
    // `hash` **définitivement, pour tout le process** — et `getSiteAccessConfig()` rend
    // précisément cet objet en repli (0 ligne DB, ou DB indisponible). Le défaut cessait donc
    // de valider contre `siteAccessSchema` après le premier appel, ce qui rejette EN BLOC tout
    // `?preview=` le portant. Mesuré en revue adverse de BAS-5 (le symptôme : une charge
    // `{theme, site_access}` valide en isolation, rejetée dès qu'un autre test avait lu la
    // config). Même famille que la référence partagée `DEFAULT_ADMIN_CONFIG.kpi_placement`.
    const sa = merged['site_access'] as { enabled: boolean; hash?: string; version: number } | undefined
    if (sa) {
      const { hash: _hashPrive, ...siteAccessPublic } = sa
      merged['site_access'] = siteAccessPublic
    }

    return merged as unknown as AdminConfig
  } catch {
    // DB indisponible (build statique, connexion absente) → valeurs par défaut
    const fallback = { ...DEFAULT_ADMIN_CONFIG } as Record<string, unknown>
    delete fallback['admin_auth']
    // Symétrie avec le chemin nominal : ne pas pré-remplir `share_config` (cf. commentaire
    // ci-dessus). Sur erreur DB on n'a de toute façon ni `share_config` ni `share_menu` réels,
    // donc la cascade retombe sur les défauts (étape 3) — résultat identique, contrat cohérent.
    delete fallback['share_config']
    // Symétrie : sur erreur DB on n'a de toute façon aucun `choropleth_default` réel ⇒ la clé
    // reste absente et le bootstrap résout `null` (comportement actuel). Contrat cohérent.
    delete fallback['choropleth_default']
    // Symétrie (story backlog-admin-05) : sans base, ni clé ni table ⇒ le résolveur rend les
    // défauts. Clé absente, contrat cohérent avec le chemin nominal.
    delete fallback['choropleth_style']
    // Symétrie (story 23-3) : sur erreur DB on n'a aucun `representations_config` réel ⇒ la clé
    // reste absente et le résolveur rend la valeur pleine (vierge = 2 tuiles). Contrat cohérent.
    delete fallback['representations_config']
    // ⛔ Même raison que le chemin nominal, et elle mord ENCORE PLUS ici : ce repli est pris
    // quand la base est indisponible, donc `fallback['site_access']` est TOUJOURS la référence
    // du défaut module-level. Copier, jamais `delete` en place.
    const saFallback = fallback['site_access'] as { hash?: string } | undefined
    if (saFallback) {
      const { hash: _hashPriveFallback, ...siteAccessPublicFallback } = saFallback
      fallback['site_access'] = siteAccessPublicFallback
    }
    return fallback as unknown as AdminConfig
  }
}

// ─── Noyau d'écriture : préparer, puis écrire (story backlog-admin-06) ───────

/**
 * Ce qui exécute une requête : le pool (une écriture seule) ou le client d'une transaction (un
 * lot). ⛔ Les écritures d'un lot passent TOUTES par le même client, lecture d'antériorité des
 * images comprise : une requête partie sur le pool sortirait de la transaction, et ne verrait ni
 * ses verrous ni ses écritures.
 */
export type ExecuteurRequete = Pick<PoolClient, 'query'>

/**
 * Le refus d'une écriture, avant toute écriture. `error` garde le texte historique (les routes et
 * leurs tests le servent tel quel) ; `raison` et `champ` sont ce qu'un écran peut nommer à l'admin
 * (story backlog-admin-06, AC13).
 */
export interface RefusEcritureAdmin {
  success: false
  error: string
  raison: string
  champ?: string
  /**
   * Statut HTTP d'un refus de `verifier` ; absent : 422. Story `backlog-sommaire-5` : 409 pour un
   * réglage que l'écriture effacerait (`layout_illisible`), distinct de `conflit_version`, que
   * l'écran traduit par « rechargez la page » : recharger ne répare pas un monde illisible.
   */
  statut?: 409
  code?: 'layout_illisible'
  /** Les chemins que ce code ne sait pas lire, et que l'écriture effacerait (story 14a les affiche). */
  inconnus?: string[]
}

/** Une écriture validée, prête à partir sur un exécuteur. */
export interface EcritureAdminPreparee {
  /** La clé de TABLE écrite (`features` pour les clés logiques de `features`). */
  cleTable: AdminConfigKey
  /**
   * Le contrôle qui a besoin de la base. **Deux usages** : le droit d'antériorité des images, et
   * le refus d'écraser un monde illisible de `layout_config` (story `backlog-sommaire-5`, une
   * requête de plus pour cette clé seulement). Absent sur le chemin nominal des autres clés (zéro
   * requête de plus). Exécuté par l'appelant AVANT `ecrire`, sur le même exécuteur : dans un lot,
   * après le verrou de la ligne, donc sur la valeur même qu'on va remplacer.
   */
  verifier?: (exec: ExecuteurRequete) => Promise<RefusEcritureAdmin | null>
  /**
   * Les portées que l'écriture touche, pour une clé logique qui déclare des `chemins`
   * (`ECRITURES_LOGIQUES`, adminConfigEcriture.ts) : le lot y contrôle la version.
   */
  portees?: readonly string[]
  /**
   * L'UPSERT. Rend l'horodatage et son texte PostgreSQL complet (le jeton de version de la ligne),
   * et, pour une écriture à portées, le jeton de chaque portée écrite, calculé dans la base.
   */
  ecrire: (exec: ExecuteurRequete) => Promise<{ updated_at: Date; version: string | null; jetons?: Record<string, string | null> }>
}

export type PreparationEcritureAdmin = { success: true; ecriture: EcritureAdminPreparee } | RefusEcritureAdmin

/** Refus simple, sans champ : la raison est le texte lui-même. */
function refus(error: string): RefusEcritureAdmin {
  return { success: false, error, raison: error }
}

/**
 * Refus Zod. `error` garde sa forme historique (`Validation failed: …`) ; le premier problème
 * donne la raison et le champ, nommables à l'écran.
 */
function refusZod(issues: readonly { message: string; path: readonly PropertyKey[] }[]): RefusEcritureAdmin {
  const message = issues.map((i) => i.message).join('; ')
  const premier = issues[0]
  const out: RefusEcritureAdmin = { success: false, error: `Validation failed: ${message}`, raison: premier?.message ?? message }
  if (premier && premier.path.length > 0) out.champ = premier.path.map(String).join('.')
  return out
}

/**
 * L'UPSERT commun, et son retour : `updated_at` ET son texte PostgreSQL. ⛔ Le jeton de version
 * est ce texte (précision microseconde), jamais un `Date` JS, qui tronque à la milliseconde : deux
 * écritures dans la même milliseconde auraient le même jeton, et la seconde passerait le contrôle.
 */
async function upsert(
  exec: ExecuteurRequete,
  sql: string,
  params: unknown[]
): Promise<{ updated_at: Date; version: string | null }> {
  const result = await exec.query(sql, params)
  const row = result.rows[0] as { updated_at: Date; version?: string | null }
  return { updated_at: row.updated_at, version: row.version ?? null }
}

/** Un refus OU l'écriture faite : vérifie, puis écrit, sur le même exécuteur. */
export async function executerEcritureAdmin(
  prep: PreparationEcritureAdmin,
  exec: ExecuteurRequete
): Promise<RefusEcritureAdmin | { success: true; updated_at: Date; version: string | null; jetons?: Record<string, string | null> }> {
  if (!prep.success) return prep
  const refusBase = prep.ecriture.verifier ? await prep.ecriture.verifier(exec) : null
  if (refusBase) return refusBase
  const ecrit = await prep.ecriture.ecrire(exec)
  return { success: true, ...ecrit }
}

// ─── saveAdminSection ────────────────────────────────────────────────────────

/**
 * UPSERT une section de configuration dans la table admin_config (préfixée par DB_SCHEMA).
 * Valide les données via Zod avant toute écriture en base.
 * Retourne un discriminated union :
 *   { success: true, updated_at } ou { success: false, error }
 *
 * `exec` : le pool par défaut, le client de la transaction dans un lot (story backlog-admin-06).
 */
export async function saveAdminSection(
  key: AdminConfigKey,
  data: unknown,
  exec: ExecuteurRequete = pool
): Promise<{ success: true; updated_at: Date } | RefusEcritureAdmin> {
  return executerEcritureAdmin(preparerSection(key, data), exec)
}

/**
 * Story `backlog-lr-regionale-noms-de-lieux` (lot B, AC9) : une région de référence est une Liste
 * rouge régionale de la base, jamais un code saisi (D4). Aucune région (retour au défaut) : rien à
 * vérifier. ⚠️ Base illisible : REFUS, comme le droit d'antériorité des images.
 */
function verifierRegionRef(cdSig: readonly string[]): EcritureAdminPreparee['verifier'] {
  if (cdSig.length === 0) return undefined
  return async (exec) => {
    try {
      const inconnues = await regionsInconnues(exec, cdSig)
      if (inconnues.length === 0) return null
      return refus(`Région de référence absente des Listes rouges régionales de la base : ${inconnues.join(', ')}.`)
    } catch (e) {
      console.error('[saveAdminSection] vérification de la région de référence impossible:', e)
      return refus('Les Listes rouges régionales de la base n’ont pas pu être lues. Réessayez.')
    }
  }
}

/**
 * Story `backlog-territoires-5-registre-admin-chevron` (D5-5, AC3) : une clé de type inconnue, ou
 * un type générique allumé alors qu'il ne peut pas être proposé, est refusée (422, la clé nommée).
 * Ligne sans type générique : rien à lire, aucune requête (les 7 historiques passent toujours).
 */
function verifierTerritoriesConfig(valeur: readonly EntreeTerritoiresConfig[]): EcritureAdminPreparee['verifier'] {
  if (refusTerritoriesConfig(valeur, []) === null) return undefined
  return async (exec) => {
    const r = refusTerritoriesConfig(valeur, await lireRegistrePourEcriture(exec))
    return r ? { success: false, error: r.raison, raison: r.raison, champ: r.champ } : null
  }
}

/** Préparation PURE d'une section (Zod, plafond d'images sans antériorité) : aucune requête. */
export function preparerSection(key: AdminConfigKey, data: unknown): PreparationEcritureAdmin {
  const schema = ADMIN_SCHEMAS[key]
  if (!schema) {
    return refus('Unknown section key')
  }

  const parsed = schema.safeParse(data)
  if (!parsed.success) {
    return refusZod(parsed.error.issues)
  }

  // ── Plafond de poids des IMAGES (story `backlog-images-admin-config`, T7/AC7/AC8 · D6).
  //
  // Mesuré le 2026-09-12 sur `bas-biodivhdf` : `GET /api/admin/config/` servait 934 464 octets,
  // dont 922 052 caractères d'images en ligne. Rien dans le produit n'empêchait un tenant de
  // mettre 3,5 Mo de PNG dans une clé de configuration lue à chaque chargement d'écran admin,
  // sur une base partagée par TOUS les tenants de l'instance.
  //
  // ⛔ **Deux passages, et l'ordre n'est pas un détail.** Le premier est PUR (aucune requête) :
  //    sur le chemin nominal — toute écriture sous plafond, et les 9 écrans sans image — le
  //    coût est donc de ZÉRO requête supplémentaire. La valeur stockée n'est lue que sur le
  //    chemin du REFUS, pour accorder le **droit d'antériorité** : une image déjà en base,
  //    au caractère près, n'est pas « entrante » et ne peut donc pas bloquer l'écran.
  //
  // ⛔ **Sans ce droit d'antériorité, le plafond rejouerait un mode de panne DÉJÀ MESURÉ dans
  //    ce dépôt** : les écrans admin RE-POSTENT ce qu'ils ont chargé (`/admin/identite` renvoie
  //    `logo.data` entier dès qu'on change le texte alternatif) ⇒ « plus AUCUN enregistrement
  //    de l'écran ne passe, pour une valeur que l'admin n'a pas saisie, avec un toast rouge qui
  //    ne désigne aucun champ ». Les valeurs héritées sont traitées par la MIGRATION (D7).
  //
  // ⚠️ Le repli d'un hoquet DB sur la lecture d'antériorité est le **REFUS**, jamais
  //    l'acceptation : c'est une garde d'écriture, son `fail` est `loud`.
  //
  // ⚠️ Story backlog-admin-06 : le passage PUR reste dans la préparation (avant `BEGIN` dans un
  //    lot) ; la lecture d'antériorité devient `verifier`, exécutée sur l'exécuteur de l'écriture.
  const valeur = parsed.data
  const verdictSansAnteriorite = verifierImagesEntrantes(key, valeur, null)
  const verifier = key === 'region_ref'
    ? verifierRegionRef((valeur as { cd_sig: string[] }).cd_sig)
    : key === 'territories_config'
    ? verifierTerritoriesConfig(valeur as EntreeTerritoiresConfig[])
    : verdictSansAnteriorite.ok
    ? undefined
    : async (exec: ExecuteurRequete): Promise<RefusEcritureAdmin | null> => {
        let stockee: unknown = null
        try {
          // preview-cablage-exempt: lecture GENERIQUE du chemin d ECRITURE — la cle est une VARIABLE (celle qu on ecrit), pas une clé nommée : il n y a donc aucune clé à classer vis-a-vis du preview. Un `?preview=` n atteint jamais une ecriture, et le bac a sable les refuse toutes en 403 avant meme `req.json()`.
          const dejaEnBase = await exec.query(
            `SELECT value FROM ${vm('admin_config')} WHERE key = $1`,
            [key]
          )
          stockee = dejaEnBase.rows[0]?.value ?? null
        } catch (e) {
          console.error('[saveAdminSection] lecture du droit d’antériorité impossible:', e)
        }
        const verdict = verifierImagesEntrantes(key, valeur, stockee)
        return verdict.ok ? null : refus(verdict.erreur)
      }

  return {
    success: true,
    ecriture: {
      cleTable: key,
      verifier,
      ecrire: (exec) =>
        upsert(
          exec,
          `INSERT INTO ${vm('admin_config')} (key, value, updated_at)
     VALUES ($1, $2::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE
       SET value = $2::jsonb, updated_at = NOW()
     RETURNING updated_at, updated_at::text AS version`,
          [key, JSON.stringify(valeur)]
        ),
    },
  }
}

// ─── saveFicheFeatureFlags (story 19-12, ADR-19-05) ──────────────────────────

/**
 * Écrit les surcharges PAR-SURFACE FICHE des toggles `chart_*` (`features.fiche.<cap>`)
 * via `jsonb_set` **PATH-SCOPED**, sans jamais toucher les globaux territoire ni les
 * voisines `features.fiche.*` non concernées.
 *
 * ⚠️ POURQUOI PAS `saveAdminSection('features', …)` NI `||` (ADR-19-05) :
 *  - `saveAdminSection` fait `SET value = $2::jsonb` → remplace le `value` ENTIER de la
 *    clé `features` → écraserait les globaux territoire (read-modify-write applicatif +
 *    TOCTOU).
 *  - Le merge JSONB `||` est SHALLOW : `value || '{"fiche":{…}}'` REMPLACE tout le
 *    sous-objet `fiche` (perte des voisines) — et au niveau racine perdrait les globaux.
 *
 * La voie correcte = `jsonb_set` chaînés, UNE feuille par clé, sur le path `{fiche,<cap>}`
 * (la clé de table est déjà `'features'` → le `value` EST l'objet features ; le path interne
 * commence donc à `fiche`, pas `features`). `jsonb_set` ne crée pas d'objet intermédiaire
 * manquant → on garantit d'abord l'existence de `{fiche}` (set à lui-même via COALESCE, ou
 * `{}` s'il est absent) AVANT de poser les feuilles. Atomique côté DB (un seul UPSERT). La
 * ligne `features` absente est gérée par la branche INSERT (squelette `{fiche: …}`).
 *
 * Seul point d'écriture des surcharges `features.fiche.*` — aucun call-site ne doit
 * reproduire ce SQL inline (encapsulation, AC7). Multi-tenant : `vm('admin_config')`.
 */
export async function saveFicheFeatureFlags(
  overrides: unknown,
  exec: ExecuteurRequete = pool
): Promise<{ success: true; updated_at: Date } | RefusEcritureAdmin> {
  return executerEcritureAdmin(preparerFicheFeatureFlags(overrides), exec)
}

/** Préparation PURE de `saveFicheFeatureFlags` (clé logique `features_fiche`). */
export function preparerFicheFeatureFlags(overrides: unknown): PreparationEcritureAdmin {
  const parsed = ficheFeatureOverridesSchema.safeParse(overrides)
  if (!parsed.success) {
    return refusZod(parsed.error.issues)
  }

  const fiche = parsed.data
  const keys = Object.keys(fiche) as (keyof typeof fiche)[]
  if (keys.length === 0) {
    // Aucune surcharge à écrire — on REJETTE (success:false) sans toucher la base plutôt que
    // d'émettre un jsonb_set vide. Le caller ne doit appeler qu'avec ≥1 clé ; on est défensif :
    // un payload `{}` ne doit jamais déclencher d'UPSERT (donc jamais corrompre la config).
    return refus('Aucune surcharge fiche fournie')
  }

  const ac = vm('admin_config')
  // $1 = objet `fiche` complet (branche INSERT, ligne `features` absente).
  const params: string[] = [JSON.stringify(fiche)]
  // Branche UPDATE : on part de `value` (ou `{}`), on garantit `{fiche}`, puis on pose
  // chaque feuille. Les clés proviennent du sous-schéma STRICT (whitelist des 6 `chart_*`)
  // → interpolation sûre dans le path (jamais d'entrée utilisateur arbitraire). Chaque
  // valeur booléenne passe en paramètre positionnel `$N::jsonb`.
  let expr = `jsonb_set(COALESCE(${ac}.value, '{}'::jsonb), '{fiche}', COALESCE(${ac}.value->'fiche', '{}'::jsonb), true)`
  keys.forEach((k, i) => {
    params.push(JSON.stringify(fiche[k]))
    expr = `jsonb_set(${expr}, '{fiche,${k}}', $${i + 2}::jsonb, true)`
  })

  const sql = `INSERT INTO ${ac} (key, value, updated_at)
     VALUES ('features', jsonb_build_object('fiche', $1::jsonb), NOW())
     ON CONFLICT (key) DO UPDATE
       SET value = ${expr}, updated_at = NOW()
     RETURNING updated_at, updated_at::text AS version`
  return { success: true, ecriture: { cleTable: 'features', ecrire: (exec) => upsert(exec, sql, params) } }
}

// ─── saveEspecesFeatureFlags (backlog-apropos-especes-optionnel) ─────────────

/**
 * Écrit les toggles de COMPOSITION du monde Espèces (feuilles RACINE de `features`,
 * aujourd'hui `show_apropos_especes`) via `jsonb_set` **PATH-SCOPED**.
 *
 * ⚠️ POURQUOI PAS `saveAdminSection('features', …)` — la raison est la même qu'en ADR-19-05,
 * et elle est ici PLUS aiguë : l'onglet Espèces n'a jamais chargé l'état `features` global
 * (`FonctionnalitesPanel` ne fait `setFeatures` que dans la branche territoire). Un
 * `SET value = $2::jsonb` depuis cet écran remplacerait le `value` ENTIER de la clé
 * `features` par un objet qui ne contient pas les globaux territoire — il les
 * SUPPRIMERAIT, silencieusement, au premier « Enregistrer » d'un admin venu régler tout
 * autre chose. C'est exactement le risque qui avait fait poser ce toggle dans l'onglet
 * Territoires ; le path-scope est ce qui permet de le déplacer sans le courir.
 *
 * ⚠️ Ce n'est PAS une clé `admin_config` neuve : la clé de table reste `'features'`, déjà
 * whitelistée des deux côtés (`ALLOWED_API_KEYS` / `PUBLIC_CONFIG_KEYS`). `features_especes`
 * est une clé LOGIQUE d'API, interceptée avant la whitelist — même statut que `features_fiche`.
 * ADR-01 (« aucune clé neuve, aucune whitelist touchée ») tient donc toujours.
 *
 * Différence avec `saveFicheFeatureFlags` : le path est `{<clé>}` (racine) et non
 * `{fiche,<clé>}` — donc aucun objet intermédiaire à garantir avant de poser les feuilles.
 *
 * Seul point d'écriture de ces feuilles. Multi-tenant : `vm('admin_config')`.
 */
export async function saveEspecesFeatureFlags(
  overrides: unknown,
  exec: ExecuteurRequete = pool
): Promise<{ success: true; updated_at: Date } | RefusEcritureAdmin> {
  return executerEcritureAdmin(preparerEspecesFeatureFlags(overrides), exec)
}

/** Préparation PURE de `saveEspecesFeatureFlags` (clé logique `features_especes`). */
export function preparerEspecesFeatureFlags(overrides: unknown): PreparationEcritureAdmin {
  const parsed = especesFeatureOverridesSchema.safeParse(overrides)
  if (!parsed.success) {
    return refusZod(parsed.error.issues)
  }

  const flags = parsed.data
  const keys = Object.keys(flags) as (keyof typeof flags)[]
  if (keys.length === 0) {
    // Même défensive qu'en 19-12 : un payload `{}` ne doit jamais déclencher d'UPSERT.
    return refus('Aucune surcharge espèces fournie')
  }

  const ac = vm('admin_config')
  // $1 = objet complet (branche INSERT, ligne `features` absente en base).
  const params: string[] = [JSON.stringify(flags)]
  // Branche UPDATE : on part de `value` (ou `{}`) et on pose chaque feuille RACINE. Les
  // clés viennent du schéma STRICT (whitelist) → interpolation sûre dans le path ; chaque
  // valeur passe en paramètre positionnel `$N::jsonb`.
  let expr = `COALESCE(${ac}.value, '{}'::jsonb)`
  keys.forEach((k, i) => {
    params.push(JSON.stringify(flags[k]))
    expr = `jsonb_set(${expr}, '{${k}}', $${i + 2}::jsonb, true)`
  })

  const sql = `INSERT INTO ${ac} (key, value, updated_at)
     VALUES ('features', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE
       SET value = ${expr}, updated_at = NOW()
     RETURNING updated_at, updated_at::text AS version`
  return { success: true, ecriture: { cleTable: 'features', ecrire: (exec) => upsert(exec, sql, params) } }
}

// ─── saveAnneeDebutFeature / saveTerritoireFeatureFlags (backlog-admin-02-bas-features-chemin) ───

/**
 * Écrit des feuilles RACINE de `features` par `jsonb_set` **PATH-SCOPED**, à partir d'un schéma
 * strict : le socle commun des clés logiques `features_annee_debut` et `features_territoire`.
 *
 * ⛔ **Pourquoi ces deux clés existent** : l'Accueil et l'onglet Territoires postaient la clé
 * RÉELLE `features` en entier (`SET value = $2::jsonb`), à partir d'un état chargé à l'ouverture
 * de l'écran. Un réglage Espèces posé entre-temps (`fiche`, `show_apropos_especes`) était alors
 * écrasé, toast vert, `updated_at` qui avance. Écrire seulement ses propres feuilles rend
 * l'écrasement impossible par construction, jamais par discipline d'écran.
 *
 * ⚠️ **Pas une clé `admin_config` neuve** : la clé de table reste `'features'`. Les clés
 * logiques sont interceptées avant la whitelist, comme `features_fiche` / `features_especes`.
 *
 * ⚠️ `jsonb_typeof(...) = 'object'` et non un simple `COALESCE` : une `value` scalaire, tableau ou
 * `'null'::jsonb` (posée par psql ou un import) ferait lever `jsonb_set` indéfiniment, sans porte
 * de sortie depuis l'écran. Repartir de `'{}'` n'écrase jamais un objet valide.
 *
 * ⚠️ Branche INSERT (ligne absente) : le fragment seul est inséré. `getAdminConfig` fusionne
 * `features` sur `DEFAULT_ADMIN_CONFIG`, donc `share`, `download`, `comparison` ne manquent pas
 * à la lecture (prouvé par `adminConfig.featuresChemin.test.ts`).
 *
 * Les clés viennent du schéma STRICT (jamais d'une entrée arbitraire) : interpolation sûre dans
 * le path ; chaque valeur passe en paramètre positionnel `$N::jsonb`. Multi-tenant : `vm()`.
 */
function preparerFeuillesRacineFeatures(
  schema: { safeParse: (v: unknown) => { success: true; data: Record<string, unknown> } | { success: false; error: { issues: { message: string; path: PropertyKey[] }[] } } },
  fragment: unknown,
  erreurVide: string
): PreparationEcritureAdmin {
  const parsed = schema.safeParse(fragment)
  if (!parsed.success) {
    return refusZod(parsed.error.issues)
  }
  const flags = parsed.data
  // `undefined` ne se sérialise pas : une feuille absente du payload n'est jamais écrite.
  const keys = Object.keys(flags).filter((k) => flags[k] !== undefined)
  if (keys.length === 0) {
    // Un payload `{}` ne doit jamais déclencher d'UPSERT (comme `saveEspecesFeatureFlags`).
    return refus(erreurVide)
  }

  const ac = vm('admin_config')
  // $1 = objet complet (branche INSERT, ligne `features` absente en base).
  const params: string[] = [JSON.stringify(flags)]
  let expr = `CASE WHEN jsonb_typeof(${ac}.value) = 'object' THEN ${ac}.value ELSE '{}'::jsonb END`
  keys.forEach((k, i) => {
    params.push(JSON.stringify(flags[k]))
    expr = `jsonb_set(${expr}, '{${k}}', $${i + 2}::jsonb, true)`
  })

  const sql = `INSERT INTO ${ac} (key, value, updated_at)
     VALUES ('features', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE
       SET value = ${expr}, updated_at = NOW()
     RETURNING updated_at, updated_at::text AS version`
  return { success: true, ecriture: { cleTable: 'features', ecrire: (exec) => upsert(exec, sql, params) } }
}

/** Écrit `features.default_year_start` seul (clé logique `features_annee_debut`). */
export async function saveAnneeDebutFeature(
  fragment: unknown,
  exec: ExecuteurRequete = pool
): Promise<{ success: true; updated_at: Date } | RefusEcritureAdmin> {
  return executerEcritureAdmin(preparerAnneeDebutFeature(fragment), exec)
}

/** Préparation PURE de `saveAnneeDebutFeature` (clé logique `features_annee_debut`). */
export function preparerAnneeDebutFeature(fragment: unknown): PreparationEcritureAdmin {
  return preparerFeuillesRacineFeatures(anneeDebutFeatureSchema, fragment, 'Aucune année de début fournie')
}

/** Écrit les feuilles de l'onglet Territoires seules (clé logique `features_territoire`). */
export async function saveTerritoireFeatureFlags(
  fragment: unknown,
  exec: ExecuteurRequete = pool
): Promise<{ success: true; updated_at: Date } | RefusEcritureAdmin> {
  return executerEcritureAdmin(preparerTerritoireFeatureFlags(fragment), exec)
}

/** Préparation PURE de `saveTerritoireFeatureFlags` (clé logique `features_territoire`). */
export function preparerTerritoireFeatureFlags(fragment: unknown): PreparationEcritureAdmin {
  return preparerFeuillesRacineFeatures(territoireFeatureOverridesSchema, fragment, 'Aucune fonctionnalité territoire fournie')
}

// ─── saveKpiPlacementSurface (backlog-kpi-placement-3-admin-et-territoire) ───

/**
 * Écrit le placement du bandeau KPI d'UNE surface (`kpi_placement.<surface>`) via `jsonb_set`
 * **PATH-SCOPED**, sans jamais toucher l'autre surface.
 *
 * ⛔ **POURQUOI PAS `saveAdminSection('kpi_placement', …)` — piège n°1 de la série, écrit noir
 * sur blanc dans l'en-tête de `src/lib/kpiPlacement.ts`.** `saveAdminSection` fait
 * `SET value = $2::jsonb`, donc un remplacement INTÉGRAL de la clé. Or les deux champs relèvent
 * de DEUX écrans distincts (`/admin/statistiques` monde Espèces écrit `fiche` ; monde
 * Territoires écrit `territoire`). Le panneau Espèces qui poste `{fiche:'entete'}` **efface
 * `territoire`** — toast vert, `updated_at` qui avance, et un réglage perdu que personne ne
 * relie à l'écran qui l'a effacé. Le précédent `statuts_config` ne couvre PAS ce cas : son
 * commentaire dit littéralement « cet écran est le SEUL writer et il en écrit les QUATRE
 * champs ». Ici il y en a deux, et ils ne se voient pas.
 *
 * ⚠️ **`sanitizeStoredKpiPlacement` est le passage obligé du payload** (AC5, décision 7) : il
 * préserve l'ABSENCE (jamais `resolveKpiPlacement`, qui matérialiserait `'flux'` en base et
 * rendrait une TROISIÈME surface future invisible à vie pour ce tenant) et **écarte** l'illégal
 * au lieu de le clamper. Une valeur écartée fait échouer TOUT le payload, **bruyamment** (422) :
 * ni `jsonb_set` vide, ni écriture à moitié faite — une valeur qu'on n'a pas su lire ne doit pas
 * produire un enregistrement qui a l'air d'avoir marché.
 *
 * ⚠️ Ce n'est **PAS une clé `admin_config` neuve** : la clé de table reste `'kpi_placement'`,
 * déjà whitelistée des deux côtés (`ALLOWED_API_KEYS` / `PUBLIC_CONFIG_KEYS`).
 * `kpi_placement_surface` est une clé LOGIQUE d'API, interceptée AVANT la whitelist — même
 * statut que `features_fiche` / `features_especes`.
 *
 * Le path est `{<surface>}` (feuille RACINE, comme `saveEspecesFeatureFlags`) : aucun objet
 * intermédiaire à garantir. Les noms de surface viennent de `KPI_SURFACES` (constante du
 * noyau, jamais une entrée utilisateur) → interpolation sûre dans le path ; chaque valeur passe
 * en paramètre positionnel `$N::jsonb`. Multi-tenant : `vm('admin_config')`.
 */
export async function saveKpiPlacementSurface(
  patch: unknown,
  exec: ExecuteurRequete = pool
): Promise<{ success: true; updated_at: Date } | RefusEcritureAdmin> {
  return executerEcritureAdmin(preparerKpiPlacementSurface(patch), exec)
}

/** Préparation PURE de `saveKpiPlacementSurface` (clé logique `kpi_placement_surface`). */
export function preparerKpiPlacementSurface(patch: unknown): PreparationEcritureAdmin {
  const clean = sanitizeStoredKpiPlacement(patch)
  const surfaces = KPI_SURFACES.filter((s) => clean[s] !== undefined)

  // ⛔ **REJET TOTAL dès qu'UNE surface du payload est illisible** (revue adverse 2026-09-03).
  // `sanitizeStoredKpiPlacement` écarte champ par champ ; ne refuser que le cas « il ne reste
  // RIEN » laissait passer le payload MIXTE : `{fiche:'entete', territoire:'zzz'}` écrivait
  // `fiche`, ignorait `territoire`, et rendait **200 avec `updated_at`** — une écriture partielle
  // qui se présente comme un succès complet, c'est-à-dire la panne exacte que l'AC7 et le helper
  // `notify` existent pour interdire, rejouée un étage plus bas où aucun message ne peut la
  // rattraper. Même doctrine que `saveEspecesFeatureFlags`, qui rejette tout le payload sur un
  // schéma strict : ce qu'on n'a pas su lire ne produit jamais un enregistrement à moitié fait.
  const demandees = KPI_SURFACES.filter(
    (s) => (patch as Record<string, unknown> | null)?.[s] !== undefined
  )
  if (demandees.length !== surfaces.length) {
    return refus('Placement KPI illisible pour au moins une surface')
  }
  if (surfaces.length === 0) {
    return refus('Aucun placement KPI lisible fourni')
  }

  const ac = vm('admin_config')
  // $1 = objet complet (branche INSERT, ligne `kpi_placement` absente en base).
  const params: string[] = [JSON.stringify(clean)]
  // ⛔ **`jsonb_typeof(...) = 'object'`, pas un simple `COALESCE`** (revue adverse 2026-09-03).
  // `COALESCE` ne couvre que le NULL SQL. Si la ligne existe avec un `value` SCALAIRE, tableau ou
  // `'null'::jsonb` — posé par `psql`, un seed ou un import —, `jsonb_set` lève « cannot set path
  // in scalar » et la route répond 500 « Erreur de sauvegarde » **indéfiniment** : le writer étant
  // path-scopé, il ne peut plus jamais réécrire la clé entière, et l'admin n'a AUCUN chemin de
  // sortie depuis l'UI. Repartir de `'{}'` sur une valeur inexploitable est le seul repli qui
  // laisse l'écran réparable — et il n'écrase jamais un objet valide.
  let expr = `CASE WHEN jsonb_typeof(${ac}.value) = 'object' THEN ${ac}.value ELSE '{}'::jsonb END`
  surfaces.forEach((surface, i) => {
    params.push(JSON.stringify(clean[surface]))
    expr = `jsonb_set(${expr}, '{${surface}}', $${i + 2}::jsonb, true)`
  })

  const sql = `INSERT INTO ${ac} (key, value, updated_at)
     VALUES ('kpi_placement', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE
       SET value = ${expr}, updated_at = NOW()
     RETURNING updated_at, updated_at::text AS version`
  return { success: true, ecriture: { cleTable: 'kpi_placement', ecrire: (exec) => upsert(exec, sql, params) } }
}

// ─── saveLayoutConfigMonde (backlog-sommaire-5-ecriture-layout-par-monde) ───

/**
 * Écrit un ou deux mondes de `layout_config`, **feuille par feuille** (`mondes.<monde>.blocs`,
 * `mondes.<monde>.presentation`), sans jamais toucher l'autre monde ni l'autre feuille.
 *
 * ⛔ **POURQUOI PAS `saveAdminSection('layout_config', …)`** : `SET value = $2::jsonb` remplace la
 * ligne entière. Les deux mondes se règlent depuis deux pages distinctes : l'écran Espèces qui
 * posterait `{ mondes: { espece } }` effacerait `mondes.territoire`, toast vert. C'est le piège n°1
 * de `kpi_placement`, à l'identique.
 *
 * ⚠️ **Le fragment est REFUSÉ, jamais assaini** (fail-loud 422 qui nomme le champ) : c'est un arbre,
 * et l'assainir côté serveur écarterait en silence une section en rendant 200. L'écran passe sa
 * valeur par `sanitizeStoredLayoutConfig` avant de poster.
 *
 * ⛔ **Un monde illisible n'est jamais écrasé** (409 `layout_illisible`) : `verifier` relit la ligne
 * par l'exécuteur du lot, après le `FOR UPDATE`, et applique `refusEcrasement`. Seul
 * `ecraserIllisible` (geste « Retirer les réglages inconnus », story 14a) le lève : le monde écrit
 * repart alors de `{}`, pour qu'une clé inconnue à la racine du monde ne survive pas aux deux
 * feuilles posées. L'écriture ENTIÈRE (opérateur) et « Réinitialiser » restent les autres sorties.
 *
 * Les noms de monde et de feuille interpolés dans les chemins viennent de `MONDES` et de
 * `FEUILLES_MONDE_LAYOUT` (constantes du noyau, jamais le payload) ; chaque valeur passe en
 * paramètre positionnel `$N::jsonb`. Multi-tenant : `vm('admin_config')`.
 *
 * Doc : `docs/admin-config/layout-config.md`, section « Écriture ».
 */
export async function saveLayoutConfigMonde(
  fragment: unknown,
  exec: ExecuteurRequete = pool,
  options: { ecraserIllisible?: boolean } = {}
): Promise<{ success: true; updated_at: Date; version: string | null } | RefusEcritureAdmin> {
  return executerEcritureAdmin(preparerLayoutConfigMonde(fragment, options), exec)
}

/** Préparation PURE de `saveLayoutConfigMonde` (clé logique `layout_config_monde`). */
export function preparerLayoutConfigMonde(
  fragment: unknown,
  options: { ecraserIllisible?: boolean } = {}
): PreparationEcritureAdmin {
  const parsed = layoutConfigFragmentSchema.safeParse(fragment)
  if (!parsed.success) {
    // `.strict()` signale une clé en trop sur l'objet PARENT : on nomme la clé elle-même
    // (`mondes.espece.presentation.ordre`, D-S12), ce que l'écran doit désigner à l'admin.
    return refusZod(
      parsed.error.issues.map((i) =>
        i.code === 'unrecognized_keys' && i.keys.length > 0 ? { ...i, path: [...i.path, i.keys[0]] } : i
      )
    )
  }
  const mondes = parsed.data.mondes as Partial<Record<(typeof MONDES)[number], Record<string, unknown>>>
  const ecrits = MONDES.filter((m) => mondes[m] !== undefined)
  // ⛔ Pas d'UPSERT à blanc : un monde sans feuille créerait un objet vide et avancerait `updated_at`.
  if (ecrits.length === 0) return refus('Aucun monde fourni pour layout_config_monde')
  const sansFeuille = ecrits.find((m) => FEUILLES_MONDE_LAYOUT.every((f) => mondes[m]![f] === undefined))
  if (sansFeuille) return { ...refus(`Aucune feuille fournie pour le monde ${sansFeuille}`), champ: `mondes.${sansFeuille}` }

  // ⛔ Le geste « retirer les inconnus » repart de `{}` : il doit donc poster les DEUX feuilles,
  // sinon la feuille non postée serait effacée en silence.
  if (options.ecraserIllisible) {
    const partiel = ecrits.find((m) => FEUILLES_MONDE_LAYOUT.some((f) => mondes[m]![f] === undefined))
    if (partiel) return { ...refus(`Les deux feuilles du monde ${partiel} sont requises pour retirer les réglages inconnus`), champ: `mondes.${partiel}` }
  }

  const ac = vm('admin_config')
  const chemin = (c: readonly string[]) => `'{${c.join(',')}}'`
  // $1 = la ligne complète (branche INSERT, ligne absente en base).
  const params: string[] = [JSON.stringify({ version: 1, mondes })]
  // La base versionnée : une valeur non objet repart de `{"version":1}` (jamais bloquée à vie par
  // une écriture `psql`) ; `version` n'est posée que sur une base qui ne porte ni `version` ni
  // `mondes`. ⛔ Aucun `COALESCE` sur `version` : il tamponnerait en v1 une ligne qui porte `mondes`
  // sans `version` (R4-2), illisible, refusée par `verifier` et qui ne doit pas changer de sens si
  // elle naissait entre le verrou et l'UPSERT.
  let expr = `CASE WHEN jsonb_typeof(${ac}.value) IS DISTINCT FROM 'object' THEN '{"version":1}'::jsonb
                   WHEN ${ac}.value ? 'version' OR ${ac}.value ? 'mondes' THEN ${ac}.value
                   ELSE jsonb_set(${ac}.value, '{version}', '1'::jsonb, true) END`
  // `jsonb_set` ne crée pas d'objet intermédiaire : `mondes`, puis chaque monde écrit, repris s'il
  // est un objet, `{}` sinon. Sur une valeur scalaire, `->` et `#>` rendent NULL : branche `ELSE`.
  expr = `jsonb_set(${expr}, '{mondes}', CASE WHEN jsonb_typeof(${ac}.value->'mondes') = 'object' THEN ${ac}.value->'mondes' ELSE '{}'::jsonb END, true)`
  for (const m of ecrits) {
    const c = chemin(CHEMINS_LAYOUT_CONFIG_MONDE[m])
    const monde = options.ecraserIllisible
      ? `'{}'::jsonb`
      : `CASE WHEN jsonb_typeof(${ac}.value #> ${c}) = 'object' THEN ${ac}.value #> ${c} ELSE '{}'::jsonb END`
    expr = `jsonb_set(${expr}, ${c}, ${monde}, true)`
    for (const f of FEUILLES_MONDE_LAYOUT) {
      if (mondes[m]![f] === undefined) continue
      params.push(JSON.stringify(mondes[m]![f]))
      expr = `jsonb_set(${expr}, ${chemin([...CHEMINS_LAYOUT_CONFIG_MONDE[m], f])}, $${params.length}::jsonb, true)`
    }
  }
  // Le jeton de chaque monde ÉCRIT, et de lui seul, calculé dans la base (texte jsonb canonique).
  const jetons = ecrits.map((m) => `md5((value #> ${chemin(CHEMINS_LAYOUT_CONFIG_MONDE[m])})::text) AS jeton_${m}`)
  const sql = `INSERT INTO ${ac} (key, value, updated_at)
     VALUES ('layout_config', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE
       SET value = ${expr}, updated_at = NOW()
     RETURNING updated_at, updated_at::text AS version, ${jetons.join(', ')}`

  return {
    success: true,
    ecriture: {
      cleTable: 'layout_config',
      portees: ecrits,
      verifier: async (exec) => {
        let stocke: unknown = null
        try {
          // preview-cablage-exempt: relecture du chemin d ECRITURE, sous le verrou du lot ; un `?preview=` n atteint jamais une ecriture.
          const lu = await exec.query(`SELECT value FROM ${ac} WHERE key = $1`, ['layout_config'])
          stocke = lu.rows[0]?.value ?? null
        } catch (e) {
          // Garde d'écriture : un hoquet de lecture REFUSE, jamais n'accepte (patron des images).
          console.error('[saveLayoutConfigMonde] relecture de layout_config impossible:', e)
          return refus('Le réglage enregistré n’a pas pu être relu. Réessayez.')
        }
        const r = refusEcrasement(stocke, parsed.data, options)
        if (!r) {
          // Story `backlog-bandeau-1` : une présentation postée SEULE pointe-t-elle une section des
          // blocs stockés ? Après le refus d'écrasement, qui garde la priorité (409 avant 422).
          const pointeur = refusPointeurSection(stocke, parsed.data)
          return pointeur ? { ...refus(pointeur.raison), champ: pointeur.champ } : null
        }
        const out: RefusEcritureAdmin = {
          success: false,
          error: 'layout_illisible',
          raison: r.raison,
          statut: 409,
          code: 'layout_illisible',
          inconnus: r.inconnus,
        }
        if (r.champ) out.champ = r.champ
        return out
      },
      ecrire: async (exec) => {
        const row = (await exec.query(sql, params)).rows[0] as Record<string, unknown>
        return {
          updated_at: row.updated_at as Date,
          version: (row.version as string | null | undefined) ?? null,
          jetons: Object.fromEntries(ecrits.map((m) => [m, (row[`jeton_${m}`] as string | null | undefined) ?? null])),
        }
      },
    },
  }
}

// ─── getAdminAuthHash ────────────────────────────────────────────────────────

/**
 * Récupère le hash bcrypt admin depuis la DB (usage serveur uniquement).
 * Retourne null si aucun hash n'est encore enregistré (premier login).
 * `versionSessions` : numéro que portent les sessions admin en cours ; l'augmenter les révoque
 * toutes. Absent ou mal formé en base : 0.
 * `exec` et `verrou` : lecture dans la transaction d'une écriture, ligne verrouillée jusqu'à elle.
 */
export async function getAdminAuthHash(
  exec: ExecuteurRequete = pool,
  o: { verrou?: boolean } = {},
): Promise<{
  hash: string
  mustChangePassword: boolean
  versionSessions: number
} | null> {
  const result = await exec.query(
    `SELECT value FROM ${vm('admin_config')} WHERE key = $1${o.verrou ? ' FOR UPDATE' : ''}`,
    ['admin_auth']
  )
  if (result.rows.length === 0) return null
  const value = result.rows[0].value as { hash: string; mustChangePassword?: boolean; versionSessions?: unknown }
  const version = value.versionSessions
  return {
    hash: value.hash,
    mustChangePassword: value.mustChangePassword ?? false,
    versionSessions: typeof version === 'number' && Number.isInteger(version) && version >= 0 ? version : 0,
  }
}

// ─── getAdminAuthUpdatedAt, getSiteAccessUpdatedAt ───────────────────────────

/**
 * La date de dernière écriture d'une clé de la page Sécurité, formatée par le formateur unique
 * `formaterModifieLe` (story backlog-admin-13c, AC5 : fuseau `Europe/Paris` fixé, « JJ/MM/AAAA à
 * HH:MM »). ⛔ Les requêtes lisent `updated_at` SEUL, jamais `value` : ces clés portent des
 * empreintes de mot de passe. `null` sans ligne ou si la base ne répond pas.
 * ⚠️ Une requête par clé, la clé en LITTÉRAL : la garde du bac à sable (`previewCablage.test.ts`)
 * classe chaque lecture par la clé qu'elle extrait du SQL.
 */
async function modifieLeSecurite(lecture: Promise<{ rows: { updated_at: Date }[] }>): Promise<string | null> {
  try {
    const result = await lecture
    if (result.rows.length === 0) return null
    return formaterModifieLe(result.rows[0].updated_at)
  } catch {
    return null
  }
}

/**
 * Date de dernière modification du mot de passe admin. `null` si aucun enregistrement (premier
 * login non encore complété).
 */
export async function getAdminAuthUpdatedAt(): Promise<string | null> {
  return modifieLeSecurite(pool.query(`SELECT updated_at FROM ${vm('admin_config')} WHERE key = $1`, ['admin_auth']))
}

/** Date de dernière modification de l'accès protégé au site (story backlog-admin-13c). */
export async function getSiteAccessUpdatedAt(): Promise<string | null> {
  return modifieLeSecurite(pool.query(`SELECT updated_at FROM ${vm('admin_config')} WHERE key = $1`, ['site_access']))
}

// ─── Rate limiting (tentatives de connexion) ─────────────────────────────────

/**
 * Compteur de connexion par source (story `backlog-revue-demo`, AC3, constats B5-B-02 et B5-C-04).
 *
 * Jusqu'au 2026-10-20, une seule ligne comptait toutes les tentatives : quatre essais anonymes
 * suffisaient à refuser le bon mot de passe à l'exploitant, et une requête toutes les 14 minutes
 * tenait le verrou. La ligne `login_attempts` porte désormais une entrée par source (clé tirée de
 * l'adresse du proxy de confiance, `src/lib/adresseSource.ts`) et un fusible global :
 *
 * - par source, `MAX_LOGIN_ATTEMPTS` tentatives admises par fenêtre de 15 minutes ;
 * - toutes sources confondues, `MAX_TENTATIVES_GLOBALES` : borne la force brute distribuée. Ce
 *   fusible refuse tout le monde, et il faut `MAX_TENTATIVES_GLOBALES / MAX_LOGIN_ATTEMPTS` sources
 *   distinctes (un /64 compte pour une en IPv6) pour le faire sauter.
 *
 * ⚠️ Une tentative REFUSÉE ne compte pas et ne fait pas glisser la fenêtre : un verrou expire
 * 15 minutes après la dernière tentative admise, quoi que l'attaquant rejoue ensuite, et une source
 * verrouillée ne remplit pas le fusible global.
 *
 * Fenêtre évaluée côté base (aucune dérive d'horloge JS), entrées expirées purgées à chaque écriture.
 */
const MAX_LOGIN_ATTEMPTS = 3
const MAX_TENTATIVES_GLOBALES = 60

const T = () => vm('admin_config')
const FENETRE = "NOW() - interval '15 minutes'"
/** Vrai quand l'entrée (`{count, last}`) a une tentative dans la fenêtre. */
const vivante = (e: string) => `COALESCE((${e}->>'last')::timestamptz, 'epoch'::timestamptz) >= ${FENETRE}`
/** Tentatives de l'entrée dans la fenêtre, 0 si elle a expiré. */
const compte = (e: string) => `(CASE WHEN ${vivante(e)} THEN COALESCE((${e}->>'count')::int, 0) ELSE 0 END)`

function sqlTentative(): string {
  const source = `${T()}.value->'sources'->$1::text`
  const globale = `${T()}.value->'global'`
  const sources = `(CASE WHEN jsonb_typeof(${T()}.value->'sources') = 'object' THEN ${T()}.value->'sources' ELSE '{}'::jsonb END)`
  return `INSERT INTO ${T()} (key, value, updated_at)
       VALUES ($4::text, jsonb_build_object(
         'sources', jsonb_build_object($1::text, jsonb_build_object('count', 1, 'last', NOW()::text)),
         'global', jsonb_build_object('count', 1, 'last', NOW()::text),
         'admis', true), NOW())
       ON CONFLICT (key) DO UPDATE
         SET value = CASE
               WHEN ${compte(source)} >= $2 OR ${compte(globale)} >= $3
               THEN jsonb_build_object('sources', ${sources}, 'global', ${globale}, 'admis', false)
               ELSE jsonb_build_object(
                 'sources', COALESCE(
                   (SELECT jsonb_object_agg(s.key, s.value) FROM jsonb_each(${sources}) AS s
                     WHERE s.key <> $1::text AND ${vivante('s.value')}),
                   '{}'::jsonb
                 ) || jsonb_build_object($1::text, jsonb_build_object('count', ${compte(source)} + 1, 'last', NOW()::text)),
                 'global', jsonb_build_object('count', ${compte(globale)} + 1, 'last', NOW()::text),
                 'admis', true)
             END,
             updated_at = NOW()
       RETURNING (value->>'admis')::boolean AS admis,
                 COALESCE((value->'sources'->$1::text->>'count')::int, 0) AS count`
}

/**
 * Admet ou refuse une tentative de connexion pour `source` (clé de `cleDeSource`), et la compte si
 * elle est admise. Un seul UPSERT : la ligne est verrouillée le temps du calcul, deux tentatives
 * simultanées ne lisent jamais le même compte (P-5, anti-TOCTOU).
 *
 * Fail-closed : base indisponible, la tentative est refusée.
 */
export async function checkAndIncrementAttempt(source: string): Promise<{ blocked: boolean; count: number }> {
  return compterTentative('login_attempts', source, MAX_LOGIN_ATTEMPTS, MAX_TENTATIVES_GLOBALES)
}

/** Ligne de compteur : la connexion de l'admin, ou le mot de passe du site (`/acces`). */
type LigneCompteur = 'login_attempts' | 'acces_attempts'

async function compterTentative(
  ligne: LigneCompteur,
  source: string,
  maxParSource: number,
  maxGlobal: number,
): Promise<{ blocked: boolean; count: number }> {
  try {
    const result = await pool.query(sqlTentative(), [source, maxParSource, maxGlobal, ligne])
    const lue = result.rows[0] as { admis: boolean | null; count: number }
    return { blocked: lue.admis !== true, count: lue.count }
  } catch (e) {
    console.error(`[rate-limit] DB error (${ligne}):`, e)
    return { blocked: true, count: maxParSource } // fail-closed
  }
}

/** Essais du mot de passe du site admis par source et par fenêtre de 15 minutes. */
const MAX_ESSAIS_ACCES = 10
/** Plafond de `int4` : aucun fusible global sur cette ligne. */
const SANS_FUSIBLE_GLOBAL = 2_147_483_647

/**
 * Admet ou refuse un essai du mot de passe du site pour `source`, sur sa propre ligne de compteur.
 * Piège : pas de fusible global ici. Il refuserait tous les visiteurs sur les essais d'un seul,
 * ce qu'un anonyme obtiendrait à volonté. L'appelant ne compte pas une source inconnue, dont la
 * clé partagée serait ce même fusible. Base indisponible : essai refusé.
 */
export async function checkAndIncrementAccesAttempt(source: string): Promise<{ blocked: boolean }> {
  const { blocked } = await compterTentative('acces_attempts', source, MAX_ESSAIS_ACCES, SANS_FUSIBLE_GLOBAL)
  return { blocked }
}

/** Remet à zéro le compteur de `source` après un bon mot de passe du site. */
export async function resetAccesAttempts(source: string): Promise<void> {
  try {
    await pool.query(sqlRemiseSource(), [source, 'acces_attempts'])
  } catch {
    // Sans effet sur l'accès : le compteur expire de lui-même.
  }
}

function sqlRemiseSource(): string {
  return `UPDATE ${T()}
       SET value = CASE WHEN jsonb_typeof(value->'sources') = 'object'
                        THEN jsonb_set(value, '{sources}', (value->'sources') - $1::text)
                        ELSE value END,
           updated_at = NOW()
       WHERE key = $2`
}

/**
 * Remet à zéro le compteur de `source` après une connexion réussie ; sans source (changement de
 * mot de passe par l'administrateur connecté), tout le compteur. Le fusible global n'est pas
 * remis à zéro par une connexion : il expire de lui-même.
 */
export async function resetLoginAttempts(source?: string): Promise<void> {
  try {
    if (source === undefined) {
      await pool.query(
        `UPDATE ${T()}
         SET value = '{}'::jsonb, updated_at = NOW()
         WHERE key = 'login_attempts'`,
      )
      return
    }
    await pool.query(sqlRemiseSource(), [source, 'login_attempts'])
  } catch {
    // Fail silently
  }
}

export { MAX_LOGIN_ATTEMPTS, MAX_TENTATIVES_GLOBALES, MAX_ESSAIS_ACCES }

// ─── site_access — getter serveur-only + helpers cookie ──────────────────────

/**
 * Récupère la config complète site_access (enabled + hash + version) depuis la DB.
 * Usage serveur uniquement — le hash ne doit jamais être exposé côté client.
 */
export async function getSiteAccessConfig(): Promise<SiteAccessStocke> {
  return (await lireSiteAccessStocke()) ?? DEFAULT_ADMIN_CONFIG.site_access
}

type SiteAccessStocke = { enabled: boolean; hash: string; version: number }

/**
 * La ligne `site_access` telle qu'elle est stockée, pour qui va la réécrire. Aucune ligne : le
 * défaut. `null` : la base n'a pas répondu.
 * Piège : ne jamais écrire sur un `null` remplacé par le défaut. La version repartirait de zéro,
 * et des cookies révoqués redeviendraient valides.
 */
export async function lireSiteAccessStocke(): Promise<SiteAccessStocke | null> {
  try {
    const result = await pool.query(
      `SELECT value FROM ${vm('admin_config')} WHERE key = $1`,
      ['site_access']
    )
    if (result.rows.length === 0) return DEFAULT_ADMIN_CONFIG.site_access
    const v = result.rows[0].value as { enabled?: boolean; hash?: string; version?: number }
    return {
      enabled: v.enabled ?? false,
      hash: v.hash ?? '',
      version: v.version ?? 0,
    }
  } catch {
    return null
  }
}

// Cookie d'accès : fabrication et vérification dans `src/lib/siteAccessCore.ts`
// (backlog-acces-instance-privee-1, D9). Le format `HMAC(AUTH_SECRET, "obs:access:v<version>")`
// est retiré : valable sur deux instances qui partagent un `AUTH_SECRET`, et sans expiration.

// ─── enrichment_config — flag licence photos (story 13-3) ────────────────────

/**
 * Lit le flag tenant `photos_nc_allowed` depuis `admin_config['enrichment_config']`
 * (story 13-3, D3). Décide si les photos sous licence **non-commerciale** (NC) sont
 * exposées par les routes media (`/api/especes|taxons/.../media`).
 *
 * Défaut **`true`** (cible AuRA libre / mécénat) — appliqué quand la clé est
 * absente, la valeur `null`, ou la table admin indisponible (fallback gracieux,
 * pattern `getSiteAccessConfig`). Une future instance **payante** pose
 * explicitement `false` pour masquer le NC (la même base seedée sert les deux cas
 * sans re-seed). Lecture ciblée (`WHERE key = 'enrichment_config'`) — `enrichment_config`
 * n'est PAS exposé dans `AdminConfig` public (pas besoin côté client : le filtrage
 * est serveur-only via `filterByTenant`).
 *
 * Server-only — appelé depuis les Route Handlers `force-dynamic` (données fraîches).
 */
export async function getPhotosNcAllowed(): Promise<boolean> {
  try {
    const result = await pool.query(
      `SELECT value FROM ${vm('admin_config')} WHERE key = $1`,
      ['enrichment_config']
    )
    if (result.rows.length === 0) return true // clé absente → défaut permissif (AuRA)
    const v = result.rows[0].value as { photos_nc_allowed?: boolean | null } | null
    // Seul un `false` explicite masque le NC ; absent / null / non-booléen → true.
    return v?.photos_nc_allowed === false ? false : true
  } catch {
    // Table admin absente (instance non bootstrappée) ou DB indisponible → défaut AuRA.
    return true
  }
}

// ─── fiche_config — seuil « données volumineuses » par tenant (story opt-in #2) ──

/**
 * Résout le seuil tenant de bascule « lecture seule volume » des fiches taxon
 * (`nb_obs ≥ seuil ⇒ donneesVolumineuses`) depuis `admin_config['fiche_config']`
 * (story opt-in #2). Lecture ciblée (`WHERE key = 'fiche_config'`), clampée
 * `[PLANCHER, DONNEES_TROP_VOLUMINEUSES_THRESHOLD]` via `clampDonneesVolumineusesThreshold`.
 *
 * Fallback gracieux → **défaut 60 000** quand : clé absente, valeur `null`/non-numérique,
 * ou table admin indisponible (42P01 sur instance mdv non bootstrappée). Aucune route ne
 * casse sans la table. Le clamp est appliqué AUSSI ici (pas seulement à l'écriture Zod) :
 * défense en profondeur contre une valeur écrite hors borne par voie directe SQL.
 *
 * Server-only — appelé depuis les routes `/stats` (`force-dynamic`, données fraîches) et
 * le service de défense profonde `observationsFiltrablesService`. Même discipline « helper
 * unique » que getPhotosNcAllowed/getAppMode : le seuil brut ne pilote AUCUNE décision
 * client (le client ne reçoit que le booléen `donneesVolumineuses` déjà dérivé serveur).
 */

/**
 * TTL du cache module-level de `fiche_config` — aligné sur `APP_MODE_TTL_MS` et
 * `PERIMETRE_REGNES_TTL_MS`, dont ce résolveur reprend exactement le patron.
 */
const FICHE_CONFIG_TTL_MS = 30_000

/**
 * TTL d'un ÉCHEC de lecture — délibérément court, et **délibérément non nul**.
 *
 * Non nul : sans lui, une base indisponible est retapée par CHAQUE fiche, c'est-à-dire qu'on
 * martèle une base déjà en peine. Court : la valeur mise en cache sur échec est le DÉFAUT
 * (60 000), pas le réglage du tenant — la garder 30 s ferait durer l'incident dix fois plus
 * longtemps que l'incident lui-même.
 */
const FICHE_CONFIG_TTL_ECHEC_MS = 2_000

const memoire = etatProcessus('adminConfig.ficheConfig', () => ({
  ficheConfigCache: null as { value: unknown; expiry: number } | null,
  /**
   * ⛔ **La lecture EN VOL est mémoïsée, et ce n'est pas un raffinement — c'est la moitié du
   * remède.** Un cache qui ne retient que la valeur RÉSOLUE ne protège pas des appels
   * CONCURRENTS : cinq appelants qui partent dans le même tour de boucle lisent tous un cache
   * vide et émettent tous leur requête, avant qu'aucun n'ait écrit. Or c'est exactement la forme
   * du chemin qu'on répare — les routes `stats` des fiches émettent leurs lectures en `Promise.all`.
   * Mesuré par l'ancre-test d'AC3 : sans cette mémoïsation, cinq appels ⇒ **cinq** `pool.query`,
   * c'est-à-dire le cinquième client toujours là, avec un cache par-dessus qui donne l'illusion
   * du contraire.
   */
  ficheConfigEnVol: null as Promise<unknown> | null,
  /**
   * Génération du cache — incrémentée à chaque invalidation.
   *
   * ⚠️ Elle ferme une fenêtre étroite mais réelle : une lecture partie AVANT l'enregistrement de
   * l'admin résout APRÈS lui, et écrirait alors l'ANCIENNE valeur dans un cache tout juste vidé —
   * l'admin verrait son réglage ignoré pendant 30 s de plus, précisément parce qu'on a invalidé.
   */
  ficheConfigGeneration: 0,
}))

/**
 * Invalide le cache module-level. Appelé par le POST `/api/admin/config` quand `fiche_config`
 * est écrit, à côté des invalidations existantes.
 *
 * ⚠️ Portée **process-local**, même staleness bornée (≤ TTL) que `invalidateAppModeCache` sur un
 * déploiement multi-instances. Assumé : un seuil de volume se règle une fois.
 */
export function invalidateFicheConfigCache(): void {
  memoire.ficheConfigCache = null
  // ⛔ La lecture EN VOL est vidée elle aussi, et l'oublier rouvrait la moitié de la fenêtre que
  // `memoire.ficheConfigGeneration` prétend fermer. La génération protège l'ÉCRITURE du cache ; elle
  // n'empêche pas que la promesse partie AVANT l'enregistrement soit SERVIE aux appelants
  // d'APRÈS (`lireFicheConfigBrute` rend `memoire.ficheConfigEnVol` avant de regarder quoi que ce soit).
  // Fenêtre = la durée d'une requête, c'est-à-dire précisément l'instant où les appels se
  // pressent — c'est le but du dispositif. Relevé par les trois couches de revue A7.
  memoire.ficheConfigEnVol = null
  memoire.ficheConfigGeneration += 1
}

/** Lecture DB brute de `fiche_config`, cachée par TTL et dédupliquée en vol. Fail-open ⇒ `null`. */
async function lireFicheConfigBrute(): Promise<unknown> {
  const now = Date.now()
  if (memoire.ficheConfigCache && memoire.ficheConfigCache.expiry > now) return memoire.ficheConfigCache.value
  if (memoire.ficheConfigEnVol) return memoire.ficheConfigEnVol

  const generation = memoire.ficheConfigGeneration
  const enVol = (async (): Promise<unknown> => {
    let value: unknown = null
    let echec = false
    try {
      const result = await pool.query(
        `SELECT value FROM ${vm('admin_config')} WHERE key = $1`,
        ['fiche_config']
      )
      value = result.rows.length === 0 ? null : result.rows[0].value
    } catch {
      // Table admin absente (instance non bootstrappée) ou DB indisponible → défaut 60 000.
      echec = true
      value = null
    }
    // ⛔ N'écrit le cache que si personne n'a invalidé entre-temps (voir `memoire.ficheConfigGeneration`).
    // ⚠️ **Un ÉCHEC est caché BEAUCOUP plus court qu'un succès**, et les confondre prolongeait
    // l'incident bien au-delà de sa durée : un tenant réglé à 20 000 qui subit UNE seconde
    // d'indisponibilité servait le défaut 60 000 pendant les 30 s suivantes, donc des fiches qui
    // devaient basculer en mode dégradé ne basculaient plus — précisément sous la charge qui a
    // causé le hoquet. Le bénéfice anti-martèlement (ne pas retaper une base KO à chaque fiche)
    // est entièrement conservé par un TTL court.
    if (generation === memoire.ficheConfigGeneration) {
      const ttl = echec ? FICHE_CONFIG_TTL_ECHEC_MS : FICHE_CONFIG_TTL_MS
      memoire.ficheConfigCache = { value, expiry: Date.now() + ttl }
    }
    return value
  })()
  memoire.ficheConfigEnVol = enVol
  // L'IIFE ci-dessus ne rejette jamais (son `catch` couvre tout) : ce `finally` ne peut pas
  // produire de rejet non géré, il ne fait que rendre la place au prochain appelant.
  void enVol.finally(() => {
    if (memoire.ficheConfigEnVol === enVol) memoire.ficheConfigEnVol = null
  })
  return enVol
}

/**
 * ⚠️ **A7/D3 — ce résolveur est CACHÉ, et c'est le point de la story.**
 *
 * Il était le **cinquième client** des deux routes `stats` des fiches, sur un pool de **cinq** :
 * `pool.query` nu, sans `cache()` React, sans cache module, sur le chemin NOMINAL de toute
 * fiche ⇒ zéro connexion libre pendant leur exécution. Avec huit visiteurs simultanés, la
 * salve mesurée le 2026-09-13 rendait **2 × HTTP 500 à 5,45 s**, signature exacte de
 * `connectionTimeoutMillis: 5000` : une famine de pool, pas une requête lente.
 *
 * ⛔ **Le remède n'est PAS de border la concurrence à 4** — ce serait un aller-retour de plus
 * sur la surface prioritaire de la directive perf, soit un coût certain contre un bénéfice non
 * mesuré. `fiche_config` est une valeur de configuration tenant qui change une fois par an :
 * elle passe sous le même régime de cache que `getPerimetreRegnes` / `getAppMode`, et les deux
 * routes passent de 5 clients à 4 **sans un aller-retour de plus**.
 *
 * Deux couches, comme le patron : `cache()` React (dédup par requête) au-dessus d'un cache TTL
 * de process. L'écran admin invalide explicitement à l'écriture (`invalidateFicheConfigCache`).
 */
export const getDonneesVolumineusesThreshold = cache(async (): Promise<number> => {
  const brut = await lireFicheConfigBrute()
  if (brut === null || brut === undefined) return DONNEES_TROP_VOLUMINEUSES_THRESHOLD
  const v = brut as { donnees_volumineuses_threshold?: number | null } | null
  return clampDonneesVolumineusesThreshold(v?.donnees_volumineuses_threshold)
})

// ─── getAdminConfigCached ────────────────────────────────────────────────────

/**
 * Version cache cross-requête de getAdminConfig — utiliser dans les Server Components (layout.tsx).
 * Invalide via revalidateTag('admin-config') après chaque sauvegarde admin.
 * NE PAS utiliser dans les Route Handlers (toujours lire les données fraîches côté admin).
 */
export const getAdminConfigCached = unstable_cache(
  async () => getAdminConfig(), // preview-cablage-exempt: foyer de la fonction, pas un call-site de surface
  ['admin-config'],
  { tags: ['admin-config'] }
)
