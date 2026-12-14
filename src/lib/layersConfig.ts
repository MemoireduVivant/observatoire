// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Composition du panneau « Couches » — noyau PUR (stories
 * `backlog-rampes-librairie-et-selecteur` T5, puis `backlog-couches-composition-admin`).
 *
 * ⚠️ **Aucun `pool` ici**, comme `betaFlags.ts` / `shareConfig.ts` / `appModeCore.ts` : ce
 * module est consommé par des Client Components (la sidebar publique décide si elle rend le
 * sélecteur de rampes, et désormais quels blocs elle rend). Y importer `@/lib/db` tirerait
 * `pg` dans le bundle navigateur.
 *
 * ⚠️ **De quoi cette clé est-elle la réponse ?** — `layers_config` = **COMPOSITION** (« quels
 * blocs ce panneau expose »). Question ORTHOGONALE à `choropleth_ui` (policy de *données* :
 * quelles dimensions taxonomiques sont filtrables) et à `choropleth_default` (*état initial* :
 * quelle analyse s'ouvre au chargement). Même figure que `share_config` (composition) vs
 * `beta_features` (cycle de vie), et qu'`app_mode` (périmètre) vs `default_world`
 * (présentation) — trois fois le même arbitrage, trois fois on a séparé (ADR-01).
 * ⚠️ Et surtout **PAS dans `features`** : c'est déjà un sac fourre-tout, et on finirait avec
 * une clé dont personne ne peut énoncer le contrat en une phrase.
 *
 * ⚠️ **Fail-open ici = « ne throw jamais », repli sur le STATU QUO** — pas sur le permissif
 * (`getAppMode` ⇒ `'dual'`, `getPhotosNcAllowed` ⇒ `true`) ni sur OFF (`resolveBetaFeatures`).
 * Une valeur illisible en base rend EXACTEMENT le panneau d'avant la story (ADR-03).
 */
import { estChoixRelief, type ChoixRelief } from './terrainSource'

/**
 * Blocs composables du panneau, dans l'ordre du registre.
 *
 * ⚠️ **Ce registre porte l'ordre, PAS la clé stockée** (cf. `LayersConfig.blocks`) : le
 * rendu visiteur est un JSX à ordre FIXE, et `blocks` n'y est qu'un test d'appartenance.
 * ⚠️ Corollaire pour `terrain3d` (story `backlog-carte-terrain-3d`, D2) : sa position ici,
 * juste avant `buildings3d`, ne sert QUE l'ordre d'affichage de l'écran admin (qui, lui,
 * est dérivé de ce registre). L'exigence « le toggle Relief au-dessus de Bâtiments 3D »
 * côté VISITEUR se satisfait dans le JSX de `Sidebar.tsx`, nulle part ailleurs — ne pas
 * écrire de test sur `LAYER_BLOCK_IDS[1]`, il serait vert et inutile.
 *
 * ⚠️ Le toggle **« Communes »** n'est PAS dans cette liste, et ce n'est pas un oubli
 * (ADR-02) : c'est le contrôle de la couche de territoires elle-même, pas une option de
 * confort. Le masquer laisserait une carte dont on ne peut plus afficher les zones. Ne pas
 * « compléter » cette liste en revue.
 */
export const LAYER_BLOCK_IDS = [
  'basemaps',
  'terrain3d',
  'buildings3d',
  'choropleth',
  'opacity',
  'choropleth_filters',
] as const

export type LayerBlockId = (typeof LAYER_BLOCK_IDS)[number]

/**
 * Enfants du bloc `choropleth` (ADR-05). Le parent décoché **grise et neutralise** ses
 * enfants — un curseur d'opacité orphelin ne piloterait rien.
 *
 * ⚠️ Le gate est **AU RENDU**, jamais à l'écriture : les sous-valeurs ne sont pas effacées
 * quand le parent est décoché, elles dorment. Même figure que le gate à sens unique
 * `beta_features`/`share_config` — le parent n'allume jamais, il éteint.
 */
export const CHOROPLETH_CHILD_BLOCKS: readonly LayerBlockId[] = ['opacity', 'choropleth_filters']

/** Forme STOCKÉE de `admin_config['layers_config']`. Tous les champs optionnels. */
export type LayersConfig = {
  /** L'encart « Couches » lui-même. Absent ⇒ `true` (statu quo, ADR-03). */
  enabled?: boolean
  /**
   * Blocs exposés.
   *
   * ⚠️ **PRÉSENCE = autorisé, ABSENCE = interdit** — donc un TABLEAU, pas cinq booléens.
   * Même raison que `share_config.tabs`.
   * ⚠️ Corollaire ASSUMÉ du deep-merge : un tableau écrit **remplace** le défaut — c'est la
   * seule façon de pouvoir jamais retirer un bloc. Donc `blocks: []` rend **zéro bloc** et
   * n'est **jamais réparé** (AC6). L'écran admin doit le dire, pas le laisser découvrir en prod.
   *
   * ⚠️ **L'ORDRE STOCKÉ N'EST PAS L'ORDRE D'AFFICHAGE — contrairement à `share_config.tabs`.**
   * Le rendu visiteur est un JSX à ordre FIXE (`Sidebar.tsx`) où `blocks` ne sert qu'à un test
   * d'appartenance ; les deux enfants du choroplèthe vivent d'ailleurs DANS `ChoroplethControls`,
   * hors de portée d'un `blocks.map()` sans découper `Sidebar.tsx` (hors périmètre de la story).
   * L'ordre est conservé tel quel à la résolution — il n'est simplement **jamais lu**. Écrit
   * noir sur blanc parce qu'un contrat documenté et non honoré est le pire des deux mondes :
   * le prochain intervenant s'y fierait.
   */
  blocks?: string[]
  /**
   * États INITIAUX de contrôles du panneau.
   *
   * ⚠️ Objet à part, **PAS un bloc** (ADR-02) : « Bâtiments 3D visible dans le panneau » et
   * « Bâtiments 3D allumés au chargement » sont ORTHOGONAUX — on peut vouloir la 3D allumée
   * *et* le toggle masqué (l'utilisateur ne peut pas l'éteindre), ou le toggle visible et
   * éteint. Les fusionner en tri-state `true | false | 'hidden'` produirait une matrice
   * illisible dans l'éditeur.
   */
  defaults?: {
    /** Défaut **`false`** — vérifié `show3D: false` dans `mapSlice.ts` (ADR-03). */
    buildings3d?: boolean
    /**
     * Relief allumé au chargement ? Défaut **`false`** — vérifié `terrain3d: false` dans
     * `mapSlice.ts` (story `backlog-carte-terrain-3d`, D3).
     *
     * ⚠️ **2ᵉ clé de `defaults`, pas une clé `terrain_config` à part** (D1) : ce serait le
     * 4ᵉ endroit où chercher un réglage de carte, exactement ce contre quoi l'en-tête de ce
     * module met déjà en garde.
     * ⚠️ Le défaut `false` n'est pas une préférence UX : le DEM **s'ajoute** au vecteur
     * (≈ +2,3× le poids par tuile en montagne, +1,5× en plaine — mesures M4 du 2026-08-03),
     * et le quota MapTiler du plan n'est **pas** mesuré. C'est la seule position tenable.
     */
    terrain3d?: boolean
  }
  /**
   * Source d'altitude du relief 3D (story `backlog-fonds-libres-8-relief-sans-cle`). Le relief ne
   * dépend pas du fond de plan (D-F9) ; le choix vit ici parce que la carte « Panneau « Couches » »
   * porte le bloc « Relief 3D », et que les trois lecteurs de `isTerrainAvailable` lisent déjà cette
   * clé.
   *
   * ⚠️ **ABSENT n'est ni `'aucune'` ni `'maptiler'`** : c'est le défaut d'usine, qui dépend de la
   * clé MapTiler d'environnement (`sourceReliefResolue`, `terrainSource.ts`). Ni le résolveur ni
   * l'assainisseur ne le matérialisent : figé en base, il survivrait à la pose ou au retrait de la
   * clé. Ne pas lui copier l'idiome `=== true` des `defaults`.
   */
  relief?: ChoixRelief
  ramps?: {
    /**
     * Rampes proposées au visiteur, par `id` de `RAMP_LIBRARY`.
     *
     * ⚠️ **PRÉSENCE = autorisé, ABSENCE = interdit** — donc un TABLEAU, pas des booléens.
     * Absent ⇒ la sélection par défaut (ADR-05, 7 rampes) ; `[]` ⇒ AUCUN sélecteur, jamais
     * « réparé » vers le défaut (AC7). Même piège que `tabs: []` dans `share_config`.
     */
    allowed?: string[]
  }
}

export const DEFAULT_LAYERS_CONFIG: LayersConfig = {}

/** Valeur RÉSOLUE — c'est ELLE que consomment la route publique et l'UI, jamais la brute. */
export type ResolvedLayersConfig = {
  enabled: boolean
  /**
   * Ids CONNUS uniquement, dans l'ordre stocké (ou l'ordre du registre si non curé).
   * ⚠️ Ordre **conservé mais jamais lu** au rendu — cf. `LayersConfig.blocks`.
   */
  blocks: LayerBlockId[]
  defaults: { buildings3d: boolean; terrain3d: boolean }
  /**
   * Le choix STOCKÉ, ou `null` si rien n'est stocké (ou illisible). `null` n'est pas « aucun
   * relief » : seule `sourceReliefResolue` décide, avec la clé d'environnement.
   */
  relief: ChoixRelief | null
}

const isBlockId = (v: unknown): v is LayerBlockId =>
  typeof v === 'string' && (LAYER_BLOCK_IDS as readonly string[]).includes(v)

/**
 * Résout la composition stockée (ADR-03). Ne throw JAMAIS — patron
 * `resolveAllowedRanks`/`getShareConfig` : une valeur illisible en base dégrade vers le
 * STATU QUO, jamais vers un crash de la home publique ni vers un panneau vide.
 *
 * ⚠️ **`enabled` : idiome `=== false`** — l'absence vaut `true`. C'est la convention du
 * projet pour un toggle dont le défaut est ON (cf. `show_apropos_especes`).
 * ⚠️ **`defaults.buildings3d` ET `defaults.terrain3d` : idiome `=== true`, la convention
 * S'INVERSE sur ces deux clés précises** — leur défaut est `false`. Écrit noir sur blanc
 * parce que c'est exactement le genre de détail qui passe la revue et casse un tenant en
 * silence (T7). Pour `terrain3d`, l'erreur a une seconde conséquence : sur un tenant **sans
 * clé MapTiler**, un défaut ON donne une carte cassée au chargement — et l'erreur est
 * invisible en dev local, où l'on teste en cochant (D3).
 *
 * ⚠️ `blocks` : les ids INCONNUS sont écartés (une composition écrite par une version
 * ultérieure du code ne fait pas rendre un bloc fantôme), mais l'ORDRE stocké est conservé
 * et `[]` reste `[]` — jamais réparé vers le défaut.
 *
 * ⚠️ Entrée typée **`unknown`, jamais `LayersConfig`** : ce que reçoit cette fonction est du
 * JSONB arbitraire (base éditée à la main, seed, réponse d'un serveur antérieur). Une
 * signature typée aurait rendu les gardes ci-dessous « mortes » aux yeux du prochain lecteur,
 * qui les aurait retirées — et forçait les tests à écrire `as never` pour exercer le cas réel.
 */
export function resolveLayersConfig(stored?: unknown): ResolvedLayersConfig {
  const brut =
    stored && typeof stored === 'object' && !Array.isArray(stored)
      ? (stored as LayersConfig)
      : null
  const blocsBruts = brut?.blocks
  return {
    enabled: brut?.enabled !== false,
    blocks: Array.isArray(blocsBruts)
      ? blocsBruts.filter(isBlockId)
      : [...LAYER_BLOCK_IDS],
    defaults: {
      buildings3d: brut?.defaults?.buildings3d === true,
      terrain3d: brut?.defaults?.terrain3d === true,
    },
    relief: estChoixRelief(brut?.relief) ? (brut?.relief ?? null) : null,
  }
}

/**
 * Le relief doit-il être allumé au chargement, **pour de vrai** ? (story
 * `backlog-carte-terrain-3d`, D5.)
 *
 * ⚠️ **Normalisation à la LECTURE, jamais à l'écriture** — doctrine `gateChoroplethDefault` :
 * l'état `{ blocks: sans terrain3d, defaults: { terrain3d: true } }` est **légal en base et
 * n'est JAMAIS réparé** (la valeur stockée est une *intention*, la valeur résolue un *effet*).
 * Sans ce gate, l'admin qui coche « allumé par défaut » sans cocher « visible » sert au
 * visiteur une carte **inclinée en relief sans aucun interrupteur pour l'éteindre** — et le
 * pitch n'est pas restauré (D9), donc le cul-de-sac est complet. L'admin, lui, ne voit pas de
 * problème : il a deux cases cochées, ça lui semble cohérent (l'écran l'avertit).
 *
 * ⚠️ **Divergence ASSUMÉE avec `defaults.buildings3d`, qui n'est PAS gaté** (ADR-02 : « une
 * vitrine peut vouloir la 3D allumée et le toggle masqué »). La raison de l'asymétrie tient en
 * une phrase : les bâtiments n'empruntent pas la caméra du visiteur, le relief si. Ne pas
 * « harmoniser » les deux en revue — dans un sens on rouvre le cul-de-sac, dans l'autre on
 * retire au tenant vitrine un cas qu'il utilise déjà.
 *
 * ⚠️ **Le 2ᵉ paramètre est un BOOLÉEN, surtout pas `blocks`** : une signature
 * `(resolu, readonly string[])` accepterait `layers.blocks` sans broncher — c'est-à-dire
 * précisément la faute que cette fonction existe pour empêcher, `enabled: false` laissant
 * `blocks` à son défaut de 6 blocs. Même leçon que `gateChoroplethDefault`.
 */
export function gateTerrainDefault(
  resolved: ResolvedLayersConfig,
  terrainVisible: boolean,
): boolean {
  return terrainVisible && resolved.defaults.terrain3d
}

/**
 * Blocs qui rendent RÉELLEMENT quelque chose — `blocks` moins les enfants ORPHELINS, moins
 * les blocs que l'appelant sait déjà non rendables (`suppressed`).
 *
 * ⚠️ `opacity` et `choropleth_filters` vivent DANS `ChoroplethControls` (ADR-05) : sans le
 * parent `choropleth`, ils ne sont montés par personne. Un `blocks` qui n'en contient que
 * ceux-là est un tableau non vide qui n'affiche rien — et cet état est **atteignable en deux
 * clics** dans `/admin/carte` (décocher `basemaps`, `buildings3d`, `choropleth` : les enfants
 * sont grisés mais restent cochés). Sans ce filtre, `isCouchesPanelVisible` répondait `true`
 * et rendait la card à en-tête dépliable et à contenu vide qu'ADR-06 interdit.
 *
 * ⚠️ **`suppressed` ferme la SECONDE porte du même cul-de-sac** (revue adverse du 2026-07-30,
 * 2ᵉ tour) : l'orphelinat n'est pas la seule raison pour laquelle un bloc autorisé ne rend
 * rien. `basemaps` a une **seconde condition, EXTERNE** à cette clé — « au moins deux fonds
 * de plan activés » (AC11) — que ce noyau pur ne peut pas connaître. Un tenant à un seul
 * fond qui ne garde que `['basemaps']` obtenait donc la card à en-tête dépliable et à
 * contenu vide qu'ADR-06 interdit : même symptôme que l'orphelin, autre porte. L'appelant
 * qui connaît la condition externe la déclare ici plutôt que de ré-inliner un `&&` au rendu
 * — sinon la visibilité de l'encart et celle de son contenu deviennent deux vérités.
 */
export function renderableBlocks(
  resolved: ResolvedLayersConfig,
  suppressed: readonly LayerBlockId[] = [],
): LayerBlockId[] {
  const parent = resolved.blocks.includes('choropleth')
  return resolved.blocks.filter(
    (id) => !suppressed.includes(id) && (parent || !CHOROPLETH_CHILD_BLOCKS.includes(id)),
  )
}

/**
 * L'encart « Couches » a-t-il quelque chose à montrer ? (ADR-06)
 *
 * ⚠️ `enabled: true` + zéro bloc RENDABLE ⇒ **PAS d'encart du tout**, et surtout pas une card
 * à titre et à vide : un en-tête d'accordéon `aria-expanded` qui déplie un panneau vide est le
 * pire cas d'accessibilité de la série. **Présence = quelque chose à montrer.**
 *
 * ⚠️ Fonction PARTAGÉE, et pas une expression ré-inlinée au rendu : c'est elle qui rend la
 * valeur `'couches'` inatteignable côté `Sidebar` (ADR-07). Deux copies divergeraient, et la
 * divergence produirait exactement la sidebar morte que l'AC3 verrouille.
 */
export function isCouchesPanelVisible(
  resolved: ResolvedLayersConfig,
  suppressed: readonly LayerBlockId[] = [],
): boolean {
  return resolved.enabled && renderableBlocks(resolved, suppressed).length > 0
}

/**
 * Ce bloc est-il RÉELLEMENT exposé au visiteur ? — le seul prédicat à consulter hors du rendu.
 *
 * ⚠️ **`blocks.includes(id)` ne suffit JAMAIS**, et c'est le piège de la story : `enabled:
 * false` laisse `blocks` à son défaut (5 blocs), parce que l'admin n'a pas eu à vider le
 * tableau pour masquer l'encart. Un gate écrit sur `blocks` seul servait donc le défaut
 * choroplèthe **d'un tenant qui a masqué tout le panneau** ⇒ carte peinte, zéro affordance
 * pour la changer ou l'éteindre : le cul-de-sac exact qu'ADR-04 prétend fermer, atteint par
 * l'autre porte.
 */
export function isLayerBlockVisible(
  resolved: ResolvedLayersConfig,
  id: LayerBlockId,
  suppressed: readonly LayerBlockId[] = [],
): boolean {
  return (
    isCouchesPanelVisible(resolved, suppressed) && renderableBlocks(resolved, suppressed).includes(id)
  )
}

/**
 * Nettoie une valeur STOCKÉE pour la reposter telle quelle — l'usage est l'écran admin, qui
 * repart du dernier état persisté pour n'écraser que les champs de sa propre section.
 *
 * ⚠️ **Ce n'est PAS `resolveLayersConfig`, et la différence est le tout du contrat** : celui-là
 * MATÉRIALISE les défauts (il rend toujours `enabled`, 5 `blocks`, `defaults`) parce qu'il sert
 * un rendu ; celui-ci **préserve l'ABSENCE**. Reposter une valeur résolue figerait `blocks` en
 * base au premier enregistrement de n'importe quelle section — et un 6ᵉ bloc ajouté plus tard
 * serait invisible à vie pour tout tenant ayant enregistré une fois, silencieusement.
 *
 * ⚠️ Et ce n'est pas non plus un `?? {}` : la valeur reçue est du **JSONB arbitraire** (psql,
 * seed, version ultérieure du code). Spreader `"couches"` dans un payload produit
 * `{"0":"c","1":"o",…}`, que le schéma Zod `.strict()` rejette en 400 — l'écran s'affiche
 * normalement mais **plus aucun enregistrement ne passe**, sans cause lisible. Les clés
 * inconnues sont donc écartées ici, pas transportées.
 */
export function sanitizeStoredLayers(stored?: unknown): LayersConfig {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {}
  const s = stored as LayersConfig
  const out: LayersConfig = {}
  if (typeof s.enabled === 'boolean') out.enabled = s.enabled
  if (Array.isArray(s.blocks)) out.blocks = s.blocks.filter(isBlockId)
  // ⚠️ **Clé par clé, et surtout pas « si `buildings3d` est un booléen alors on écrit
  // `defaults` »** (story `backlog-carte-terrain-3d`, D1). La forme d'origine ne connaissait
  // qu'une clé, donc les deux tests se confondaient ; avec deux clés, elle aurait JETÉ un
  // `{ defaults: { terrain3d: true } }` seul — l'admin coche « Relief allumé au chargement »,
  // enregistre, obtient un toast VERT, et la case revient décochée au rechargement, sans la
  // moindre erreur nulle part. C'est le piège muet le plus coûteux du lot.
  // ⚠️ Et l'ABSENCE reste préservée : on n'écrit `defaults` que si au moins une clé est là, et
  // jamais la clé manquante. Matérialiser un défaut ici figerait la valeur en base au premier
  // enregistrement de n'importe quelle section — un 3ᵉ défaut futur serait alors invisible à
  // vie pour ce tenant, exactement le sort qu'on évite à `blocks`.
  const defs = s.defaults
  if (defs && typeof defs === 'object') {
    const out2: NonNullable<LayersConfig['defaults']> = {}
    if (typeof defs.buildings3d === 'boolean') out2.buildings3d = defs.buildings3d
    if (typeof defs.terrain3d === 'boolean') out2.terrain3d = defs.terrain3d
    if (Object.keys(out2).length > 0) out.defaults = out2
  }
  // Absence préservée, valeur inconnue écartée (le schéma `.strict()` la refuserait en 400).
  if (estChoixRelief(s.relief)) out.relief = s.relief
  const allowed = resolveAllowedRampIds(stored)
  if (allowed) out.ramps = { allowed }
  return out
}

/**
 * Ids de rampes curés par le tenant, ou `null` si le tenant n'a rien curé.
 *
 * ⚠️ Le `null` de retour n'est PAS « liste vide » : c'est « pas de curation », et c'est ce
 * que `resolveVisitorRamps` distingue pour rendre les 7 défauts au lieu de zéro rampe. Un
 * `?? []` ici couperait le sélecteur de toutes les instances vierges, silencieusement.
 *
 * ⚠️ Lecture TOLÉRANTE : une valeur écrite à la main en SQL (`ramps: "viridis"`, un objet,
 * un tableau de nombres) ne throw pas — elle est traitée comme absente. Le filtrage des ids
 * INCONNUS appartient à `resolveVisitorRamps`, pas ici : ce module ne connaît pas le catalogue.
 */
export function resolveAllowedRampIds(stored?: unknown): string[] | null {
  const brut = (stored as LayersConfig | null | undefined)?.ramps?.allowed
  if (!Array.isArray(brut)) return null
  return brut.filter((id): id is string => typeof id === 'string')
}
