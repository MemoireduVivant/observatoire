// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Placement du bandeau de chiffres clés — noyau PUR (story
 * `backlog-kpi-placement-1-cle-resolveur`).
 *
 * ⚠️ **Aucun `pool` ici**, comme `layersConfig.ts` / `statutsConfig.ts` / `shareConfig.ts` /
 * `betaFlags.ts` / `appModeCore.ts` : ce module est consommé par des Client Components (la
 * fiche et la page territoire décident où rendre leur bandeau). Y importer `@/lib/db`
 * tirerait `pg` dans le bundle navigateur.
 *
 * ⚠️ **De quoi cette clé est-elle la réponse ?** — `kpi_placement` répond à « OÙ le bandeau
 * de chiffres clés s'affiche », et à rien d'autre. Deux surfaces, deux champs FIXES, aucun
 * identifiant de visualisation nulle part.
 *
 * ⛔ **NE PAS transformer ça en `Record<clé, placement>`, et surtout pas l'écrire dans
 * `visu_config`.** C'est le geste « naturel » (`visu_config` porte déjà `hidden`, `order`,
 * `visible_by_default`, `disponibilite`, `icone`, `titre_alt` — un 7ᵉ champ `placement` y
 * aurait l'air chez lui), et c'est exactement l'erreur. Un `Record` générique rendrait
 * *techniquement possible* d'épingler n'importe quelle visualisation au-dessus des filtres,
 * c'est-à-dire le moteur de mise en page que le PO a **explicitement écarté** au tour 5 du
 * cadrage : sans écran pour le piloter, mais présent dans le schéma, donc atteignable par
 * `psql` et par le prochain développeur qui trouvera le champ « déjà là ». La clé à deux
 * champs fixes n'est pas moins élégante, elle est **plus honnête** : elle dit dans son type
 * ce que le produit promet. On ne peut pas épingler autre chose que le KPI parce que le
 * schéma n'a pas de place où l'écrire.
 *
 * ⚠️ **Fail-open ici = « ne throw jamais », repli sur le STATU QUO `'flux'`** — pas sur le
 * permissif (`getAppMode` ⇒ `'dual'`, `getPhotosNcAllowed` ⇒ `true`) ni sur OFF
 * (`resolveBetaFeatures`). Copier le réflexe du voisin ferait basculer la mise en page
 * publique d'un tenant sur un hoquet de base de données. Mécanique identique, valeur de
 * repli inversée (décision 4).
 *
 * ⚠️ **Aucune réparation à l'écriture** (décision 5) : la valeur stockée est une *intention*,
 * la valeur résolue un *effet*. Un état incohérent (`{ fiche: 'entete' }` sur un tenant qui a
 * par ailleurs masqué la stat KPI) est **légal en base et n'est jamais réparé** — doctrine
 * `app_mode` / `default_world` / `statuts_config`. Un gate d'écriture ne protégerait ni de
 * l'ORDRE des changements, ni des écritures hors UI (psql, seed).
 *
 * ⚠️ Clé de **table admin, PAS une VM** ⇒ jamais dans `HEALTH_EXPECTED_VMS`, jamais dans
 * `refresh_all_web_mv.sql` (l'y ajouter ferait boucler Coolify en restart — INV-005).
 *
 * ⛔ **DEUX PIÈGES LÉGUÉS AUX STORIES 2 ET 3 — relevés en revue adverse le 2026-09-02, tous
 * deux SILENCIEUX. Les lire avant d'écrire le writer ou le transport.**
 *
 * 1. **Écriture partielle destructrice.** `saveAdminSection` fait `SET value = $2::jsonb`,
 *    donc un **remplacement intégral** de la clé. Or les deux champs relèvent de DEUX écrans
 *    distincts (`fiche` → monde Espèces, `territoire` → monde Territoires) : le panneau
 *    Espèces qui poste `{fiche:'entete'}` **efface `territoire`**, toast vert et `updated_at`
 *    qui avance. Le précédent `statuts_config` ne couvre PAS ce cas — son commentaire dit
 *    littéralement « cet écran est le SEUL writer et il en écrit les QUATRE champs ». Le
 *    patron applicable est celui de `saveFicheFeatureFlags` / `saveEspecesFeatureFlags` :
 *    `jsonb_set` path-scopé (`{fiche}` / `{territoire}`). Un seul écran écrivant les deux
 *    champs est l'autre issue, mais elle réintroduit un read-modify-write TOCTOU.
 * 2. **Transport vers le client.** Les deux surfaces sont des Client Components montés en
 *    `dynamic({ ssr: false })` : elles ne peuvent pas appeler `getAdminConfigCached`, donc la
 *    valeur passera par une route HTTP dont l'en-tête `Cache-Control` n'est **pas** couvert
 *    par `revalidateTag('admin-config')`. Précédent frais et coûteux : `/api/choropleth-ui`
 *    servait une config admin résolue avec `max-age=86400` et rendait les réglages muets 24 h
 *    (commit `f8826629`, garde anti-régression dans `choropleth-ui.test.ts`). Le commentaire
 *    « pas d'`invalidate…Cache()`, le résolveur est pur » de `config/route.ts` est vrai pour
 *    la lecture SERVEUR et ne dit rien de ce transport-là.
 */

/**
 * Les deux positions possibles du bandeau.
 *
 * ⚠️ **Deux valeurs NOMMÉES, jamais un booléen** (décision 2). Un `kpi_en_tete: true|false`
 * aurait le même pouvoir aujourd'hui, mais il nomme UNE des deux positions et fait de l'autre
 * un « non-quelque-chose ». Une troisième position s'ajoute à un enum sans migration ; elle
 * casse un booléen.
 *
 * - `'flux'`   : statu quo — le KPI reste dans le flux des statistiques, à sa place actuelle.
 * - `'entete'` : épinglé sous la carte de titre, AVANT les cadres Filtres et Statistiques.
 */
export const KPI_PLACEMENTS = ['flux', 'entete'] as const

export type KpiPlacement = (typeof KPI_PLACEMENTS)[number]

/**
 * Les surfaces réglables. `'fiche'` couvre les DEUX fiches (espèce + taxon supra), qui
 * partagent leur composition ; `'territoire'` couvre la page territoire.
 */
export const KPI_SURFACES = ['fiche', 'territoire'] as const

export type KpiSurface = (typeof KPI_SURFACES)[number]

/**
 * Forme **STOCKÉE** de `admin_config['kpi_placement']`. Les deux champs sont optionnels :
 * une instance vierge n'a aucune ligne en base et se comporte exactement comme avant la
 * story (décision 3 — le deep-merge en lecture EST la migration, zéro SQL au bootstrap).
 */
export interface KpiPlacementConfig {
  /** Surfaces espèce + taxon supra. Absent ⇒ `DEFAULT_KPI_PLACEMENT`. */
  fiche?: KpiPlacement
  /** Surface territoire. Absent ⇒ `DEFAULT_KPI_PLACEMENT`. */
  territoire?: KpiPlacement
}

/** Statu quo STRICT : le comportement d'avant la story (décision 3). */
export const DEFAULT_KPI_PLACEMENT: KpiPlacement = 'flux'

/**
 * Défaut de la clé admin : objet VIDE, surtout pas `{fiche:'flux',territoire:'flux'}`.
 *
 * ⚠️ **GELÉ, et ce n'est pas de la cosmétique** : `DEFAULT_ADMIN_CONFIG.kpi_placement` en
 * détient LA MÊME RÉFÉRENCE, et `getAdminConfig()` n'en fait qu'une copie *shallow*
 * (`{ ...DEFAULT_ADMIN_CONFIG }`). Sur une instance vierge, `config.kpi_placement` **est**
 * cet objet. Une mutation en place par un consommateur (`config.kpi_placement.fiche = …`,
 * geste banal dans un écran admin) empoisonnerait le défaut pour toute la durée de vie du
 * process : tous les tenants suivants, tous les visiteurs, sans une ligne en base et sans
 * rien de reproductible en test. Le patron de mutation existe déjà à quelques lignes de là
 * dans `adminConfig.ts` (`delete sa.hash` sur le `site_access` partagé).
 */
export const DEFAULT_KPI_PLACEMENT_CONFIG: KpiPlacementConfig = Object.freeze({})

const estPlacement = (v: unknown): v is KpiPlacement =>
  typeof v === 'string' && (KPI_PLACEMENTS as readonly string[]).includes(v)

/**
 * Résout le placement d'une surface. **Ne throw JAMAIS** : DB muette, JSON illisible, valeur
 * hors enum, `null`, nombre, tableau, casse différente (`'ENTETE'`) ⇒ tout rend `'flux'`.
 *
 * ⚠️ Les deux surfaces sont **INDÉPENDANTES** : un réglage sur l'une ne fuit jamais sur
 * l'autre (AC4). C'est ce qui permet d'épingler le KPI des fiches sans toucher au territoire,
 * dont l'articulation avec `show_header_kpis` est un sujet distinct (story 3).
 *
 * ⚠️ Entrée typée **`unknown`, jamais `KpiPlacementConfig`** : ce que reçoit cette fonction
 * est du JSONB arbitraire (base éditée à la main, seed, version ultérieure du code). Une
 * signature typée aurait rendu les gardes ci-dessous « mortes » aux yeux du prochain lecteur,
 * qui les aurait retirées — et forçait les tests à écrire `as never` pour exercer le cas réel.
 *
 * ⛔ **Le second argument est REQUIS, jamais optionnel** (revue adverse 2026-09-02), et c'est
 * la seule protection que le compilateur peut encore offrir ici : avec `stored?: unknown`,
 * `resolveKpiPlacement('fiche')` compilait et rendait `'flux'`, c'est-à-dire le statu quo —
 * un câblage oublié en story 2 ou 3 n'aurait rougi NULLE PART (ni au build, ni aux tests, ni
 * à l'écran), et le symptôme rapporté six semaines plus tard aurait été « le réglage ne
 * marche pas ». Passer `undefined` explicitement reste légal ; l'OUBLIER ne l'est plus.
 */
export function resolveKpiPlacement(surface: KpiSurface, stored: unknown): KpiPlacement {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return DEFAULT_KPI_PLACEMENT
  const v = (stored as Record<string, unknown>)[surface]
  return estPlacement(v) ? v : DEFAULT_KPI_PLACEMENT
}

/**
 * Nettoie une valeur STOCKÉE pour la reposter telle quelle — l'usage est l'écran admin, qui
 * repart du dernier état persisté pour n'écraser que les champs de sa propre section.
 *
 * ⚠️ **Ce n'est PAS `resolveKpiPlacement`, et la différence est le tout du contrat**
 * (décision 6, piège n°1 de la série — il a déjà mordu sur `representations_config`) : le
 * résolveur MATÉRIALISE le défaut parce qu'il sert un rendu ; celui-ci **préserve
 * l'ABSENCE**. Reposter une valeur résolue figerait `{fiche:'flux',territoire:'flux'}` en
 * base au premier enregistrement — inoffensif aujourd'hui, fatal le jour où une TROISIÈME
 * surface arrive : elle serait invisible à vie pour ce tenant, silencieusement.
 *
 * ⚠️ Et ce n'est pas non plus un `?? {}` : la valeur reçue est du **JSONB arbitraire**.
 * Spreader `"entete"` dans un payload produit `{"0":"e","1":"n",…}`, que le schéma Zod
 * `.strict()` rejette en 422 — l'écran s'affiche normalement mais **plus aucun
 * enregistrement ne passe**, sans cause lisible. Les clés inconnues sont donc écartées ici,
 * pas transportées.
 *
 * ⛔ **Une valeur hors enum est ÉCARTÉE, jamais remplacée par la borne** : ce n'est pas un
 * clamp. Un `{ fiche: 'nimporte_quoi' }` posé en `psql` que l'écran re-posterait tel quel
 * serait rejeté en 422 par Zod ⇒ plus AUCUN enregistrement de la page ne passerait, pour une
 * valeur que l'admin n'a jamais saisie, avec un toast rouge ne désignant aucun champ. Écartée,
 * l'écran affiche « Dans les statistiques » (le défaut), ce que le visiteur voit déjà.
 *
 * ⛔ **Argument REQUIS, jamais optionnel** (revue adverse 2026-09-02) : avec `stored?:`,
 * `sanitizeStoredKpiPlacement()` compilait et rendait `{}` — un écran admin qui oublie de
 * lui passer l'état persisté re-poste alors un objet vide, le POST répond 200, le toast est
 * vert, et **le réglage du tenant est effacé en silence**. Le compilateur est ici le seul
 * gardien possible : aucun test ne peut voir un argument qu'un futur call-site n'écrit pas.
 */
export function sanitizeStoredKpiPlacement(stored: unknown): KpiPlacementConfig {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {}
  const s = stored as Record<string, unknown>
  const out: KpiPlacementConfig = {}
  for (const surface of KPI_SURFACES) {
    const v = s[surface]
    if (estPlacement(v)) out[surface] = v
  }
  return out
}

/**
 * Clé de la LIGNE d'écran admin qui porte le réglage d'emplacement, par surface (story 3,
 * décision 1). C'est la SEULE ligne des deux panneaux `/admin/statistiques` à recevoir le
 * groupe radio « Emplacement » ; les ~30 autres n'en ont pas, et ce n'est pas une omission à
 * « harmoniser » plus tard — rendre le contrôle partout recréerait le moteur de mise en page
 * écarté au cadrage.
 *
 * ⚠️ **`fiche` est la SOURCE de `FICHE_KPI_KEY`, pas une copie de plus** : `ficheVisibility.ts`
 * la ré-exporte depuis ici. Deux littéraux `'fiche.kpi'` auraient dérivé en silence — le
 * groupe radio aurait simplement cessé d'apparaître sur sa ligne, sans erreur, sans test
 * rouge, et le réglage serait devenu inatteignable depuis l'écran.
 *
 * ⚠️ **`territoire` est une clé de `STATS_REGISTRY`** (l'entrée `kpiCards`, `component: null`,
 * rendu externalisé) : la garde d'accord vit dans `kpiPlacementAdmin.test.ts`, parce qu'ici on
 * ne peut pas importer le registre (ce module doit rester PUR et sans dépendance — il est
 * consommé par des Client Components).
 */
export const KPI_ROW_KEY = {
  fiche: 'fiche.kpi',
  territoire: 'kpiCards',
} as const satisfies Record<KpiSurface, string>

/**
 * Cette ligne d'écran est-elle CELLE du bandeau KPI de la surface courante ? (AC1-AC3)
 *
 * ⚠️ La surface est un PARAMÈTRE, jamais déduite de la clé : le même écran
 * (`StatistiquesPanel`) sert les deux mondes, et un prédicat qui accepterait n'importe laquelle
 * des deux clés rendrait le contrôle du territoire sur la ligne de la fiche — un radio qui
 * règle la MAUVAISE surface, sans que rien ne le dise (AC3).
 */
/**
 * Clé **LOGIQUE d'API** de l'écriture path-scopée du placement (story 3).
 *
 * ⛔ **Une constante, jamais deux littéraux.** Elle est lue par l'écran admin (qui la poste) et
 * par `POST /api/admin/config` (qui l'intercepte AVANT la whitelist, patron
 * `features_fiche` / `features_especes`). Ce n'est PAS une clé de table : la clé écrite reste
 * `kpi_placement`. Deux littéraux recopiés divergeraient au premier renommage, et la divergence
 * est MUETTE côté produit : la route répond « Clé invalide » (400), `save()` traduit en `null`,
 * et l'écran affiche un toast rouge qui ne désigne aucun champ — un réglage devenu inatteignable
 * pour une faute de frappe que le compilateur ne peut pas voir (le call-site doit caster vers
 * `AdminConfigKey`, ce qui désactive le seul contrôle de type disponible).
 */
export const KPI_PLACEMENT_SURFACE_API_KEY = 'kpi_placement_surface'

export function estLigneKpi(surface: KpiSurface, key: string): boolean {
  return KPI_ROW_KEY[surface] === key
}

/**
 * Prédicat UNIQUE de la surface territoire (AC9/AC10, décision 4).
 *
 * ⛔ **Un seul prédicat décide de TOUT** : la remontée du bandeau au-dessus de `<FilterBar>`,
 * son retrait de `ZoneDashboards`, ET la neutralisation du doublon `show_header_kpis`. Deux
 * conditions écrites séparément divergeraient, et leur divergence ne rend pas « presque bien » :
 * elle rend soit TROIS blocs de chiffres sur la même page (le doublon + le bandeau remonté + le
 * bandeau en flux), soit AUCUN. C'est la même doctrine que le prédicat unique de la fiche
 * (`ficheKpiEpingle`, story 2, décision 3).
 *
 * ⚠️ **Aucun gate de visibilité ici, et c'est voulu** : côté territoire la présence du bandeau
 * reste gouvernée par `visibleStats.kpiCards` (store, alimenté par `stats_config` + le chipset
 * visiteur) DANS LES DEUX MODES (AC13). Le pendant fiche, lui, porte deux gates supplémentaires
 * (`isVisibleByAdmin`, `passesRangThresholdGate`) parce que le KPI épinglé y SORT du chipset —
 * la fiche n'aurait alors plus aucun autre garde-fou. Ne pas « harmoniser » les deux signatures :
 * elles répondent à des questions différentes sur des surfaces différentes.
 */
export function territoireKpiEpingle(placement: KpiPlacement): boolean {
  return placement === 'entete'
}
