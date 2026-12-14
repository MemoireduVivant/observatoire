// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// Story 14-5 — composition du menu de partage, PAR SURFACE.
//
// ⚠️ Ce module est le NOYAU PUR de `share_config` : il n'importe JAMAIS `pool`. Il est
// consommé par des Client Components (`ShareContext`, `FicheShareContext`, l'écran admin) —
// même discipline que `betaFlags.ts` (noyau) vs `betaFeatures.ts` (résolveur DB).
//
// ⚠️ `AdminConfig` est importé en TYPE-ONLY (effacé au runtime) : `adminConfig.ts` importe
// `pool`, un import de VALEUR tirerait la DB dans le bundle client. Précédent exact :
// `shareExportHelpers.ts` (« `AdminConfig` reste TYPE-ONLY »). Le sens inverse (adminConfig →
// shareConfig) est un import de valeur assumé (`DEFAULT_SHARE_CONFIG`) : le graphe runtime
// reste donc acyclique, seul le type remonte.
import type { AdminConfig } from '@/lib/adminConfig'

// ─── Vocabulaire ─────────────────────────────────────────────────────────────

/** Les deux surfaces qui exposent une modale de partage. */
export type ShareSurface = 'territoire' | 'fiche'

/** Onglets composables. Aligné sur le vocabulaire du type `Tab` (D7). */
export type ShareTabId = 'partager' | 'pdf' | 'fiche_synthese' | 'donnees'

/** Options de l'onglet « Partager » (Étages 1+2 inclus via `composition`). */
export type ShareOptionId =
  | 'qrcode'
  | 'social'
  | 'fiche_officielle'
  | 'integrer'
  | 'presenter'
  | 'composition'

/**
 * Énumérations RUNTIME — indispensables, pas décoratives.
 *
 * La règle du schéma est « présence = autorisé, absence = interdit ». Résoudre « absent ⇒
 * false » exige de connaître l'univers des ids : `gateOptions` énumère `SHARE_OPTION_IDS`
 * (et non le tableau reçu) pour que chaque clé du Record existe avec un booléen explicite.
 */
export const SHARE_TAB_IDS: readonly ShareTabId[] = ['partager', 'pdf', 'fiche_synthese', 'donnees']
export const SHARE_OPTION_IDS: readonly ShareOptionId[] = [
  'qrcode',
  'social',
  'fiche_officielle',
  'integrer',
  'presenter',
  'composition',
]

/**
 * Boutons de l'en-tête des fiches espèce et taxon (story `backlog-fiche-actions-tete-reglables`).
 * Un bouton n'est pas un onglet : masquer « Partager » ne retire rien de la fenêtre de partage.
 *
 * `as const` : `z.enum` du schéma d'écriture exige un tuple littéral. L'ordre de ce tuple est
 * l'ordre d'affichage (fixe) et l'ordre d'écriture de l'admin ; le tableau stocké n'en porte aucun.
 */
export const FICHE_BOUTON_IDS = ['telecharger', 'partager', 'lien'] as const
export type FicheBoutonId = (typeof FICHE_BOUTON_IDS)[number]

// ─── Schéma stocké (admin_config['share_config']) ────────────────────────────

export interface ShareSurfaceConfig {
  /** ORDONNÉ — porte l'ordre d'affichage des onglets (AC7). */
  tabs: ShareTabId[]
  /** Présence = autorisé. */
  options: { partager: ShareOptionId[] }
}

/**
 * Surface fiche : la composition commune, plus les boutons de l'en-tête. Présence = affiché ;
 * champ ABSENT = les trois (statu quo des instances qui ont écrit `share_config` avant ce champ) ;
 * `[]` = aucun, jamais « réparé ». Seul lecteur : `getBoutonsTeteFiche` (`ficheShareWorld.ts`).
 * Le territoire n'a pas ce champ : ses boutons se règlent dans `features`.
 */
export interface FicheShareSurfaceConfig extends ShareSurfaceConfig {
  boutons?: FicheBoutonId[]
}

export interface ShareConfig {
  territoire: ShareSurfaceConfig
  fiche: FicheShareSurfaceConfig
}

/**
 * Défauts — appliqués quand aucune des deux clés n'est en base (instance vierge :
 * AuRA…). Aucune écriture DB au bootstrap : c'est l'étape 3 de la cascade.
 *
 * ⚠️ `fiche.tabs` contient `pdf`/`fiche_synthese` **bien qu'ils soient invisibles au repos**
 * (gate beta OFF par défaut). C'est délibéré (D3) : un tableau écrit REMPLACE le défaut, donc
 * un tenant dont `fiche.tabs` n'aurait jamais contenu `'pdf'` ne le verrait pas apparaître le
 * jour où `pdf` sort de beta. `donnees` est présent depuis 14-8 (export CSV agrégé fiche livré,
 * `DonneesTab` rendu fiche-aware) : sa présence dans les défauts ALLUME mécaniquement le bouton
 * « Télécharger » de 14-6 (`ficheDonneesTabEnabled` → `true`). Un tenant peut le retirer via `share_config`.
 *
 * ⚠️ `fiche_officielle` / `integrer` / `presenter` / `composition` sont territoire-only :
 * les exposer côté fiche serait un « faux choix » (§4ter) — un toggle sans effet.
 *
 * ⚠️ GELÉ (`deepFreeze`) : l'étape 3 de la cascade rend CET objet, partagé par tous les
 * appelants. Un consommateur qui muterait la policy reçue (`policy.tabs.push(…)`) corromprait
 * le défaut de tout le process — et silencieusement. Le gel transforme cette corruption en
 * TypeError immédiate (les modules ES sont en mode strict). Les consommateurs légitimes
 * produisent tous des valeurs neuves (`gateTabs` filtre, `gateOptions` construit un Record).
 */
function deepFreeze<T>(o: T): T {
  for (const v of Object.values(o as Record<string, unknown>)) {
    if (v && typeof v === 'object') deepFreeze(v)
  }
  return Object.freeze(o)
}

export const DEFAULT_SHARE_CONFIG: ShareConfig = deepFreeze({
  territoire: {
    tabs: ['partager', 'pdf', 'fiche_synthese', 'donnees'],
    options: { partager: ['qrcode', 'social', 'fiche_officielle', 'integrer', 'presenter', 'composition'] },
  },
  fiche: {
    tabs: ['partager', 'pdf', 'fiche_synthese', 'donnees'],
    options: { partager: ['qrcode', 'social'] },
    // Pas de `boutons` : absent = les trois (`getBoutonsTeteFiche`). L'écrire ici alourdirait chaque
    // lien `?preview=` pour un rendu identique (cliquet BAS-12, `previewChargeBudget.bas12.test.ts`).
  },
})

// ─── Cascade de résolution ───────────────────────────────────────────────────

/** Forme LEGACY, territoire-only (≤ 14-4). Seul le shim ci-dessous la connaît encore. */
type LegacyShareMenu = AdminConfig['share_menu']

/**
 * Traduit la clé legacy `share_menu` en `ShareSurfaceConfig` — **la SEULE traduction du
 * projet, et elle ne vit qu'ici**.
 *
 * C'est la branche qui protège 100 % des instances actuellement en prod (elles n'ont que
 * `share_menu`). ⚠️ Aucun E2E ne l'exerce — le serveur E2E tourne sans DB et tombe donc
 * toujours sur les défauts. Sa seule preuve est unitaire (`shareConfig.test.ts`).
 *
 * Trois traductions non triviales :
 * - `tabs.partage || tabs.lien` → `'partager'` : **absorbe le fail-open** qui vivait dans
 *   `ShareExportModal` (14-3, D2 — « Lien & Réseaux » a fusionné dans « Partager », un tenant
 *   qui n'avait coupé QUE `partage` doit continuer de voir l'onglet fusionné). Il descend ici,
 *   au seul endroit où il a du sens : une règle de traduction d'un schéma mort.
 * - `tabs.lien` → `options.partager: 'composition'` (D2) : la clé legacy gouverne les Étages
 *   1+2 (« Soigner l'aperçu » / « Options avancées »), pas un onglet. L'omettre rallumerait
 *   l'éditeur enrichi chez un tenant qui l'avait coupé — régression SILENCIEUSE.
 * - `tabs.fiche` → `'fiche_synthese'` (renommage D7).
 *
 * L'ordre produit est celui de `DEFAULT_SHARE_CONFIG.territoire.tabs` : un objet de booléens
 * ne porte aucun ordre, il n'y a donc rien à préserver — seulement un ordre à choisir.
 */
function shimLegacyShareMenu(menu: LegacyShareMenu): ShareSurfaceConfig {
  const tabAllowed: Record<ShareTabId, boolean> = {
    partager: menu.tabs.partage || menu.tabs.lien,
    pdf: menu.tabs.pdf,
    fiche_synthese: menu.tabs.fiche,
    donnees: menu.tabs.donnees,
  }
  const optionAllowed: Record<ShareOptionId, boolean> = {
    qrcode: menu.partage_options.qrcode,
    social: menu.partage_options.social,
    fiche_officielle: menu.partage_options.fiche_officielle,
    integrer: menu.partage_options.integrer,
    presenter: menu.partage_options.presenter,
    composition: menu.tabs.lien,
  }
  return {
    tabs: DEFAULT_SHARE_CONFIG.territoire.tabs.filter((t) => tabAllowed[t]),
    options: {
      partager: DEFAULT_SHARE_CONFIG.territoire.options.partager.filter((o) => optionAllowed[o]),
    },
  }
}

/**
 * Résout la composition d'une surface — **helper UNIQUE, fonction PURE** (AC4).
 *
 * C'est le seul module qui connaît `share_menu` après 14-5 : aucun autre call-site ne doit
 * lire cette clé (même discipline « helper unique » que `resolveBetaFeatures`/`getAppMode`).
 *
 * Cascade, dans cet ordre strict :
 *  1. `share_config[surface]` présent → la cible, telle quelle.
 *  2. sinon, **et seulement pour `territoire`** → shim de `share_menu` (compat prod).
 *  3. sinon → `DEFAULT_SHARE_CONFIG[surface]` (instance vierge : AuRA…).
 *
 * ⚠️ Le cas « `share_config` présent mais sans la clé `fiche` » tombe en (3), **jamais** en (2) :
 * `share_menu` est territoire-only, le traduire pour une fiche lui donnerait des options
 * territoire (« Intégrer », « Fiche officielle »…) que la fiche n'a jamais eues.
 *
 * ⚠️ Ce qui sort d'ici n'est PAS gaté beta. Le gate est en aval et à sens unique
 * (`gateTabs`/`gateOptions`) : composition et cycle de vie sont deux questions orthogonales.
 */
// INV-002 (énoncé canonique: docs/invariants/README.md)
// @invariant:INV-002
// @invariant-unchanged:INV-002 : les surcharges ne typent que le retour fiche (`boutons`), la
// cascade et le gate à sens unique sont intacts ; `boutons` ne passe par aucun gate beta.
type RawShareKeys = { share_config?: ShareConfig | null; share_menu?: LegacyShareMenu | null }
export function getShareConfig(surface: 'fiche', raw: RawShareKeys): FicheShareSurfaceConfig
export function getShareConfig(surface: ShareSurface, raw: RawShareKeys): ShareSurfaceConfig
export function getShareConfig(surface: ShareSurface, raw: RawShareKeys): ShareSurfaceConfig {
  // 1 — la cible. Défensif sur la surface : une valeur écrite par voie SQL directe (hors Zod)
  // peut être PARTIELLE, alors que le type `ShareConfig` la promet complète. Une surface sans
  // `tabs`/`options.partager` ferait planter les gates en aval (`tabs.filter`, `options.partager`
  // énuméré) et abattrait toute la modale — on la traite comme absente et on descend dans la
  // cascade (shim/défauts) plutôt que de crasher.
  const target = raw.share_config?.[surface]
  if (isCompleteSurfaceConfig(target)) return target

  // 2 — compat legacy, TERRITOIRE UNIQUEMENT. Même prudence : un `share_menu` legacy partiel
  // (SQL brut) est ignoré au profit des défauts plutôt que de faire déréférencer `undefined`.
  if (surface === 'territoire' && isCompleteLegacyShareMenu(raw.share_menu)) {
    return shimLegacyShareMenu(raw.share_menu)
  }

  // 3 — défauts.
  return DEFAULT_SHARE_CONFIG[surface]
}

/** Garde structurelle : une surface écrite en SQL brut peut manquer `tabs`/`options` (§1). */
function isCompleteSurfaceConfig(v: ShareSurfaceConfig | null | undefined): v is ShareSurfaceConfig {
  return !!v && Array.isArray(v.tabs) && Array.isArray(v.options?.partager)
}

/** Garde structurelle sur le legacy `share_menu` avant le shim (§2). */
function isCompleteLegacyShareMenu(v: LegacyShareMenu | null | undefined): v is LegacyShareMenu {
  return !!v && !!v.tabs && !!v.partage_options
}
