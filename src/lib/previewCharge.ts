// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-4-partage` (BAS-4) — **le producteur de liens du bac à
 * sable**, noyau PUR et testable seul.
 *
 * ⛔ **MODULE PUR, SANS `pool`, SANS HOOK.** Il est consommé par un Client Component (le
 * bandeau du bac à sable) — même discipline que `betaFlags.ts` / `shareConfig.ts` /
 * `layersConfig.ts`. Les deux seuls imports non-type autorisés sont les deux listes de
 * périmètre, qui vivent dans des modules eux-mêmes purs.
 *
 * ## D1 — la charge est produite au POINT D'ÉCRITURE, jamais relue depuis la configuration
 *
 * C'est la décision qui porte tout le reste, et elle inverse le réflexe naturel. Le geste
 * évident serait « prendre la configuration courante, garder les clés prévisualisables,
 * sérialiser ». **Il est faux de quatre façons indépendantes, toutes mesurées** (revue de
 * BAS-5, 2026-09-04) :
 *
 * | Ce qu'on relirait | Ce que ça produit |
 * |---|---|
 * | `resolveStatutsConfig` / `resolveKpiPlacement` | forme **rejetée en bloc** (`listePreferee` camelCase contre `liste_preferee` ; une `string` là où un objet est attendu) ⇒ lien inerte |
 * | `resolveLayersConfig` / `getRepresentationsConfig` | forme **acceptée mais AMPUTÉE** (perte de `ramps.allowed`, `radial.default_depth`, des 5 `max_zoom`) ⇒ **lien valide qui démontre le contraire du réglage** |
 * | une valeur *légale en base* (rampe retirée, `max_zoom` hors bornes) | tolérée à la lecture, **refusée** par le schéma preview ⇒ le lien meurt en bloc |
 * | la configuration **servie** par `getAdminConfig()` | **quatre** clés en sont `delete` sur une instance vierge (`share_config`, `choropleth_default`, `representations_config`, `choropleth_style`) ⇒ absentes de la charge |
 *
 * La source correcte est le **payload que l'écran vient de POSTER** : `ADMIN_SCHEMAS[key]` et
 * `previewAdminConfigSchema.shape[key]` référencent le **même objet de schéma**, donc ce qu'un
 * écran poste est par construction ce qu'un `?preview=` peut porter — sections complètes
 * comprises, puisqu'un écran poste toujours sa section entière. Sans exception : celle de
 * `layout_config` (story `backlog-bandeau-1`) est retirée par `backlog-bandeau-5`.
 *
 * ⇒ **Ce module ne NETTOIE rien : ni `sanitizeStored*`, ni substitution de défaut.** Il
 * PARTITIONNE, puis ENCODE.
 *
 * ⛔ **Mais il VALIDE — et la phrase ci-dessus, prise à la lettre, a été FAUSSE jusqu'au
 * 2026-09-04.** « Le payload a déjà été accepté par `ADMIN_SCHEMAS[key]` » vaut sur une instance
 * normale et **jamais sur le bac à sable** : c'est le middleware qui rend le 403, avant
 * `req.json()`, donc avant tout Zod. La branche qui alimente l'accumulateur est exactement celle
 * où aucune validation n'a eu lieu. Voir `accepteeParLeSchema` ci-dessous : une section refusée
 * est **retirée et nommée**, jamais réparée, et surtout jamais laissée tuer le lien entier.
 *
 * ## D2 — seules les sections TOUCHÉES sont émises, et c'est pour cela qu'il n'y a pas de
 * compression
 *
 * Le merge de l'aiguillage est `{ ...configLive, ...overrides }` **sur l'instance elle-même** :
 * émettre uniquement ce que le visiteur a modifié rend donc **exactement** la même page
 * qu'émettre les 26 clés, pour une fraction du poids (mesuré : 1 236 caractères pour la
 * démonstration d'AC13, contre 5 264 pour les 26 clés à leur défaut). La compression annoncée
 * par BAS-0 répondait à l'hypothèse « sérialiser tout », que D1 écarte : elle est **sans objet**.
 */
import type { AdminConfigKey } from '@/lib/adminConfig'
// ⛔ **Import de TYPE, et le sens de la flèche est délibéré** (BAS-11). `sandboxNonPortable.ts`
// porte ZÉRO import parce qu'il est consommé par `src/lib/data/admin.ts`, dont un loader est
// appelé depuis l'accueil PUBLIC : l'import inverse ferait descendre `previewAdminConfigSchema`
// — donc tout Zod — dans le bundle de la page d'accueil d'un tenant payant. Un import de type
// ne survit pas à la compilation, donc celui-ci ne coûte rien dans aucun sens.
import type { MarqueurNonPortable } from '@/lib/sandboxNonPortable'
import { CLES_PREVISUALISABLES, previewAdminConfigSchema } from '@/lib/adminSchemas'
import { CLES_JAMAIS_PREVISUALISABLES } from '@/lib/previewClesInterdites'
import { PREVIEW_QUERY_PARAM } from '@/lib/previewTransport'
import { avecPreview } from '@/lib/previewLien'
// Story `backlog-sommaire-5` : le nom de la clé logique, jamais recopié en littéral. Noyau PUR, déjà
// dans le graphe de ce module par `adminSchemas.ts`.
import { LAYOUT_CONFIG_MONDE_API_KEY } from '@/lib/layoutConfig'
// Noyau PUR (aucun import serveur) : la liste des champs du thème, jamais recopiée.
import { CHAMPS_THEME } from '@/lib/themeResolve'

/**
 * **Budget de longueur du paramètre, en caractères percent-encodés** (D6).
 *
 * ⛔ **Ce n'est PAS `PREVIEW_MAX_LENGTH` (50 000), et il ne faut surtout pas baisser celle-là** :
 * cette constante-là gèle le comportement de deux call-sites historiques (AC8 de BAS-0). Le
 * vrai plafond est ailleurs, et il est plus bas de deux ordres de grandeur.
 *
 * Le calcul, pour ne pas le refaire à l'aveugle :
 *
 * 1. La ligne de requête entre dans le `maxHeaderSize` de Node — **16 384 octets**, partagés
 *    avec TOUS les en-têtes. Mesuré le 2026-09-03 : 16 000 caractères ⇒ 307 normal ;
 *    17 000 ⇒ **431 Request Header Fields Too Large**.
 * 2. Depuis BAS-2, la charge percent-encodée voyage **DEUX FOIS** par appel décoré : dans la
 *    ligne de requête *et* dans le `Referer` que le navigateur y attache. Une fiche taxon en
 *    émet ~115.
 * 3. Les autres en-têtes d'un navigateur réel derrière un proxy (UA, `Accept*`, `sec-ch-ua*`,
 *    `sec-fetch-*`, cookies, `x-forwarded-*`, `x-pathname`) : compter 3 000 octets.
 *
 * ⇒ `(16 384 − 3 000) / 2 = 6 692`, arrondi prudemment à **6 000**.
 *
 * ⚠️ **Le symptôme du dépassement est indiagnosticable** : la page se rend prévisualisée et
 * **aucun graphique ne charge** (431/414 sur les appels de données). Personne ne rattachera
 * cela à la longueur d'une URL. C'est pourquoi le refus est ici, au seul endroit où la longueur
 * est connue au moment où le lien est fabriqué — et pourquoi il est **honnête** : un lien
 * tronqué serait pire que pas de lien, il s'afficherait et il serait faux.
 */
export const BUDGET_PARAM_URL = 6_000

/**
 * **La cible de la boucle de retrait par poids — 85 % du budget** (story BAS-9, D4).
 *
 * ⛔ **Ce n'est PAS le budget, et viser le budget serait une faute mesurée.** Sur l'instance de
 * démonstration, la charge complète moins `editorial` mesurait **5 984 sur 6 000** le
 * 2026-09-12 : ce chiffre ne dit pas « ça passe », il dit « on ne sait pas si ça passe ». Trois
 * raisons, aucune théorique :
 *
 * 1. Le rendement de `deflate-raw` dépend du CONTENU. La marge de 16 caractères est une
 *    propriété de cette configuration-là, à cette date-là — pas du dispositif. Un tenant aux
 *    libellés longs ou aux noms de territoires variés compresse moins bien.
 * 2. Une 26ᵉ clé prévisualisable coûte en moyenne 240 caractères, soit **15 fois la marge**.
 * 3. Rien ne rougirait : le symptôme d'un dépassement est une page qui se rend et **aucun
 *    graphique qui charge** (431 sur les appels de données), rattachable à rien.
 *
 * ⚠️ **La marge borne la BOUCLE, jamais le REFUS.** Une charge de 5 500 caractères qui n'a rien
 * à retirer est **produite** (la jauge dit alors 92 %) : on ne refuse rien qui tienne dans le
 * budget réel, et on ne retire rien tant qu'on n'a pas dépassé.
 */
export const CIBLE_RETRAIT_PARAM_URL = Math.floor(0.85 * BUDGET_PARAM_URL)

/**
 * **Le seuil au-delà duquel le bandeau NOMME la section la plus lourde** (story BAS-9, D6).
 *
 * ⚠️ La vraie fonction de la jauge n'est pas d'avertir, c'est de rendre lisible **quelle clé
 * coûte cher** : une jauge globale n'aurait rien appris dans le cas qui a motivé la story, c'est
 * la mesure **par clé** qui a désigné `editorial` (988 576 caractères contre 2 104 pour la
 * suivante).
 *
 * ⛔ **Et c'est pourquoi ce seuil existe plutôt qu'un affichage permanent du détail** : nommer la
 * plus lourde exige de peser **chaque section seule**, donc autant de compressions que de clés,
 * à chaque enregistrement, sur le thread principal. Sous le seuil, l'information ne sert à
 * personne et le calcul n'est pas fait.
 */
export const SEUIL_ALERTE_PARAM_URL = Math.floor(0.75 * BUDGET_PARAM_URL)

/**
 * Les **clés d'API LOGIQUES** que les écrans postent et qui ne sont PAS des sections de
 * configuration (F5). Elles sont interceptées avant la whitelist par `POST /api/admin/config`
 * et traduites en écritures `jsonb_set` path-scopées.
 *
 * ⛔ **Les accepter dans la charge est la panne la plus discrète de la story**, et elle a deux
 * formes, toutes deux muettes :
 *
 * 1. `features_fiche` / `features_especes` ne sont pas des clés d'`AdminConfig` ⇒
 *    `previewAdminConfigSchema` est `.strict()` et **rejette le lien ENTIER**, y compris la
 *    couleur réglée trois écrans plus tôt.
 * 2. `kpi_placement_surface` poste `{ fiche: 'entete' }` **seul**, parce que l'écriture réelle
 *    est path-scopée. Le merge du preview, lui, est **shallow au niveau de la clé** : il
 *    remplacerait `kpi_placement` en entier et **effacerait `territoire`**. Lien valide,
 *    démonstration fausse — le piège n°1 de `backlog-kpi-placement` rejoué un cran plus loin.
 *
 * ⚠️ Cette liste ne sert PAS à décider : la décision est « absente de `CLES_PREVISUALISABLES`
 * ⇒ retirée », et ces clés-là en sont absentes, donc elles tombent d'elles-mêmes. Elle sert à
 * les **classer** (garde de T7c) et à les **nommer** dans l'aveu. Une nouvelle clé logique
 * ajoutée demain sans être classée fait rougir la garde.
 */
export const CLES_LOGIQUES_API = [
  'features_fiche',
  'features_especes',
  'kpi_placement_surface',
  // Story `backlog-admin-02-bas-features-chemin` : les deux dernières écritures de `features`
  // limitées à leur chemin (l'année de début, et les actions de l'onglet Territoires).
  'features_annee_debut',
  'features_territoire',
  // Story `backlog-sommaire-5-ecriture-layout-par-monde` : un monde de `layout_config`.
  LAYOUT_CONFIG_MONDE_API_KEY,
] as const

/**
 * Comment un FRAGMENT posté se fond dans la section COMPLÈTE qu'il modifie (BAS-10, D2).
 *
 * @param base      La section complète sur laquelle empiler : ce que l'accumulateur porte déjà
 *                  sous la clé réelle, ou à défaut l'état de l'écran (jamais un résolveur, D1).
 * @param fragment  Ce que l'écran vient de POSTER — un sous-objet, une feuille, un champ.
 *
 * ⛔ **Aucune normalisation, aucune réparation.** Une `base` qui n'est pas une section (la sortie
 * d'un résolveur, par exemple : `resolveKpiPlacement` rend la chaîne `'flux'`) doit produire une
 * valeur que le schéma REFUSE, pas une valeur plausible. Normaliser en silence rendrait AC6
 * invérifiable et rouvrirait la classe de panne de BAS-5 : lien valide, démonstration fausse.
 */
export type FusionCleLogique = (base: unknown, fragment: unknown) => unknown

/** La clé réelle sous laquelle une clé logique voyage, et la façon dont son fragment s'y fond. */
export interface TraductionCleLogique {
  cle: AdminConfigKey
  fusion: FusionCleLogique
}

/**
 * **Ce qu'une clé d'API LOGIQUE devient dans la charge** — story BAS-10 (D1, D2, D6).
 *
 * ## ⛔ Le piège, et il produit un lien VALIDE et FAUX
 *
 * Le payload d'une clé logique est un **fragment**, jamais la clé : l'écriture réelle est un
 * `jsonb_set` PATH-SCOPÉ côté serveur (c'est ce qui empêche le panneau Espèces d'effacer le
 * réglage territoire). Le merge du preview, lui, est **shallow au niveau de la clé**. Injecter
 * le fragment tel quel sous la vraie clé — le geste « naturel » — donne donc :
 *
 *   `{ features: { fiche: … } }`        ⇒ efface le partage, le téléchargement, la comparaison
 *   `{ kpi_placement: { fiche: … } }`   ⇒ efface `kpi_placement.territoire`
 *
 * Schéma satisfait, aucune erreur, aucun log, et une démonstration qui montre **l'inverse** du
 * réglage. C'est exactement le mode de panne que la décision 1 de BAS-4 existe pour empêcher.
 *
 * ## ⚠️ DEUX formes de fusion, pas une — et c'est la deuxième qu'on rate
 *
 * `features_fiche` poste le contenu du sous-objet `fiche`. Un spread naïf
 * `{ ...base, fiche: fragment }` serait juste **par accident** aujourd'hui (l'écran poste
 * `ficheFeatures.fiche` en ENTIER) et faux le jour où ce payload deviendra un delta : les
 * surcharges déjà en base que l'écran n'a pas touchées seraient perdues. La fusion est donc
 * PROFONDE sur ce champ, même quand elle paraît redondante.
 *
 * ## ⚠️ La valeur `null` est la VALVE de D6
 *
 * Une clé logique qui ne DOIT pas voyager se déclare `null` **avec** un commentaire
 * `cle-logique-non-portable-exempt: <raison>` sur sa ligne. Le `Record` est exhaustif sur
 * `CLES_LOGIQUES_API` : une nouvelle clé logique ajoutée demain ne compile pas tant que
 * personne ne s'est prononcé — et si elle se prononce par `null`, la garde statique
 * (`previewChargeClesLogiquesCablage.bas10.test.ts`) exige la raison. Sans ce couple, elle
 * serait silencieusement écartée de la charge, exactement comme ces trois-là pendant six
 * stories.
 */
export const TRADUCTION_CLE_LOGIQUE: Record<
  (typeof CLES_LOGIQUES_API)[number],
  TraductionCleLogique | null
> = {
  features_fiche: {
    cle: 'features',
    // ⛔ Fusion PROFONDE sur `fiche` — voir la JSDoc ci-dessus. Le spread nu (sans normalisation)
    // est délibéré : une `base` qui n'est pas un objet produit une valeur que le schéma refuse.
    fusion: (base, fragment) => ({
      ...(base as Record<string, unknown>),
      fiche: {
        ...((base as { fiche?: Record<string, unknown> })?.fiche),
        ...(fragment as Record<string, unknown>),
      },
    }),
  },
  features_especes: {
    cle: 'features',
    // Le fragment est une FEUILLE RACINE de `features` (`show_apropos_especes`).
    fusion: (base, fragment) => ({
      ...(base as Record<string, unknown>),
      ...(fragment as Record<string, unknown>),
    }),
  },
  // Story `backlog-admin-02-bas-features-chemin` : fragments de FEUILLES RACINE de `features`,
  // fusionnés par un spread de surface (jamais profond : aucun sous-objet n'est porté). Ils
  // s'empilent sur ce que l'accumulateur porte déjà, dans les deux ordres, contrairement à la
  // clé RÉELLE `features` que plus aucun écran ne poste et qui, elle, remplace l'entrée.
  features_annee_debut: {
    cle: 'features',
    fusion: (base, fragment) => ({
      ...(base as Record<string, unknown>),
      ...(fragment as Record<string, unknown>),
    }),
  },
  features_territoire: {
    cle: 'features',
    fusion: (base, fragment) => ({
      ...(base as Record<string, unknown>),
      ...(fragment as Record<string, unknown>),
    }),
  },
  kpi_placement_surface: {
    cle: 'kpi_placement',
    // Le fragment est UN CHAMP SUR DEUX (`{ [surface]: valeur }`).
    fusion: (base, fragment) => ({
      ...(base as Record<string, unknown>),
      ...(fragment as Record<string, unknown>),
    }),
  },
  // Story `backlog-sommaire-5-ecriture-layout-par-monde` (AC7) : le fragment porte un ou deux mondes,
  // chacun une ou deux feuilles. ⛔ Fusion à DEUX niveaux : un spread de surface remplacerait
  // `mondes` (l'autre monde perd ses sections), un spread à un niveau remplacerait le monde (la
  // présentation seule effacerait les blocs). `version` gardée, jamais forcée à 1 : une base de
  // version inconnue produit une valeur que le schéma refuse, retirée et nommée dans l'aveu.
  [LAYOUT_CONFIG_MONDE_API_KEY]: {
    cle: 'layout_config',
    fusion: (base, fragment) => {
      // Une base qui n'est pas un objet (scalaire `psql`) repart de vide : jamais de clés indexées.
      const b = (base !== null && typeof base === 'object' && !Array.isArray(base) ? base : {}) as {
        version?: unknown
        mondes?: Record<string, unknown>
      }
      const mondes: Record<string, unknown> = { ...b.mondes }
      const postes = (fragment as { mondes?: Record<string, Record<string, unknown>> })?.mondes ?? {}
      for (const [monde, feuilles] of Object.entries(postes)) {
        const stocke = mondes[monde]
        mondes[monde] = {
          ...(stocke !== null && typeof stocke === 'object' && !Array.isArray(stocke) ? stocke : {}),
          ...feuilles,
        }
      }
      // ⛔ `mondes` sans `version` reste sans `version` (R4-2) : l'écriture le refuse, l'aperçu aussi.
      return { ...b, ...('mondes' in b && !('version' in b) ? {} : { version: b.version ?? 1 }), mondes }
    },
  },
}

/**
 * **Une copie qui ne lève jamais** — figeage défensif d'une valeur venue de l'état d'un écran.
 *
 * ⚠️ `structuredClone` lève sur ce qu'il ne sait pas cloner (fonction, `Symbol`). Un payload
 * d'écran admin n'en porte jamais, mais un crash du layout admin coûterait plus cher que
 * l'aliasing qu'on évite : on replie sur la référence, en sachant que le repli ré-ouvre la fuite
 * qu'on ferme dans le cas nominal. Même arbitrage — et même commentaire — que
 * `SandboxChargeProvider.enregistrer`, dont c'est le pendant côté traduction.
 */
export function copieSure<T>(valeur: T): T {
  try {
    return structuredClone(valeur)
  } catch {
    return valeur
  }
}

/**
 * **Traduit une clé d'API logique en (clé réelle, fusion à appliquer)** — fonction PURE, appelée
 * depuis le point d'accrochage UNIQUE (`useAdminConfig.save`, sur la branche du refus 403).
 *
 * ⛔ **Les écrans ne l'appellent jamais eux-mêmes** : ce serait le premier pas vers le fork
 * d'écran admin que la décision 5 de BAS-0 interdit, et le rideau D de
 * `previewChargeCablage.test.ts` le refuse déjà.
 *
 * ⚠️ **`complet` est l'ÉTAT DE L'ÉCRAN, jamais la sortie d'un résolveur ni la configuration
 * relue** (D1). La distinction n'est pas cosmétique : `resolveStatutsConfig` et
 * `resolveKpiPlacement` produisent une forme que le schéma **rejette en bloc**,
 * `resolveLayersConfig` et `getRepresentationsConfig` une forme **acceptée mais AMPUTÉE** —
 * lien valide, démonstration fausse. Les résolveurs sont des juges de LECTURE ; ils n'ont
 * jamais eu à être ré-écrivables. L'écran, lui, porte déjà la valeur complète dans son
 * `useState`, sinon il ne rendrait rien.
 *
 * ⚠️ **`fusionner` prend la valeur DÉJÀ ACCUMULÉE en argument, et empile dessus** (AC11). Sans
 * cela, deux écritures de `features` dans la même session — l'onglet Territoires puis l'onglet
 * Espèces, ou les deux clés logiques du même clic « Enregistrer » — se remplaceraient l'une
 * l'autre, dernière écriture gagnante, et le prospect perdrait le premier réglage sans un mot.
 * ⛔ Ce n'est PAS une relecture de configuration : l'accumulateur ne contient que ce que le
 * visiteur a posté dans CETTE session.
 *
 * @returns `null` quand la clé n'est pas logique, quand elle porte la valve de D6, ou quand
 *          l'écran n'a pas fourni de valeur complète — **repli sûr** : la clé logique entre
 *          alors telle quelle dans l'accumulateur, où le producteur la retire et la NOMME,
 *          exactement comme avant cette story.
 */
export function traduireCleLogique(
  cleLogique: string,
  fragment: unknown,
  complet: unknown
): { cle: AdminConfigKey; fusionner: (base: unknown) => unknown } | null {
  // `Object.hasOwn`, jamais un `in` ni un accès nu : la clé vient d'un appelant non validé et un
  // accès nu traverse la CHAÎNE DE PROTOTYPE (même raison que `libelleDe`).
  if (!Object.hasOwn(TRADUCTION_CLE_LOGIQUE, cleLogique)) return null
  const traduction = (TRADUCTION_CLE_LOGIQUE as Record<string, TraductionCleLogique | null>)[cleLogique]
  if (!traduction) return null
  // ⛔ Sans valeur complète, on ne FABRIQUE pas de section : on ne répare rien, on ne substitue
  // aucun défaut (doctrine D1). La clé logique retombe sur le comportement d'avant BAS-10.
  //
  // ⚠️ **Une garde de FORME, jamais `=== undefined`** (revue adverse du 2026-09-12). Les trois
  // fusions sont des spreads NUS, et c'est délibéré (voir la JSDoc de `FusionCleLogique`) : or
  // `{ ...null }` ne lève pas, il rend `{}`. Un `complet` nul, scalaire ou tableau produirait
  // donc le **fragment nu** sous la vraie clé — c'est-à-dire exactement l'injection naïve que
  // cette table existe pour empêcher, et dans sa variante **MUETTE** : `{ fiche: 'entete' }`
  // seul est ACCEPTÉ par le schéma, retenu, zéro retrait, et `kpi_placement.territoire` a
  // disparu du lien. Les trois call-sites d'aujourd'hui passent un objet non nullable ; la
  // garde tient par le CODE et non par la convention de typage, parce que le quatrième
  // call-site, lui, n'a encore promis rien à personne.
  if (typeof complet !== 'object' || complet === null || Array.isArray(complet)) return null
  // ⛔ **Les deux valeurs sont FIGÉES ICI, au point d'appel et synchroniquement**, jamais
  // laissées à la copie du provider (revue adverse du 2026-09-12). Celle-ci s'exécute dans le
  // setter fonctionnel de React, c'est-à-dire au rendu SUIVANT : entre le `await save(...)` et
  // ce rendu, la continuation de l'écran s'exécute — et un écran qui mute son objet de state en
  // place y ferait entrer dans le lien une valeur que le POST n'a jamais portée. C'est
  // précisément la fuite que la copie défensive de BAS-4 fermait quand elle était synchrone.
  const fragmentFige = copieSure(fragment)
  const completFige = copieSure(complet)
  return {
    cle: traduction.cle,
    fusionner: (base) => traduction.fusion(base ?? completFige, fragmentFige),
  }
}

/**
 * **Le nom PRODUIT de chaque section**, pour l'aveu du bandeau (D4).
 *
 * ⛔ Un visiteur qui règle les fiches, copie le lien et n'observe aucun changement conclut que
 * le produit ne marche pas — et il a raison de le conclure, puisque rien ne le lui a dit. Le
 * silence est ici le mensonge exact que tout le lot existe pour tuer. On nomme donc « les
 * réglages avancés des fiches », jamais `fiche_config`. (L'exemple d'origine était le décochage
 * d'un règne : il voyage depuis la story backlog-admin-04b, son libellé reste pour les autres
 * causes de retrait, schéma ou poids.)
 *
 * ⚠️ **Un `Record` EXHAUSTIF, pas une liste de cas particuliers.** Le `satisfies` ci-dessous
 * rend impossible l'ajout d'une clé au type sans lui donner un nom ; un test de complétude
 * runtime le double sur les clés réellement connues (`DEFAULT_ADMIN_CONFIG` ∪ `ADMIN_SCHEMAS`),
 * parce qu'un aveu qui ne sait pas nommer ce qu'il retire est un aveu qui ne sert à rien.
 *
 * ## ⚠️ Depuis BAS-9, cette table indexe aussi des CHAMPS (`editorial.welcome_image`)
 *
 * L'amputation (D3) retire un **champ** d'une section, pas la section : il faut donc pouvoir le
 * nommer. ⛔ **Jamais par concaténation** (« les textes › welcome_image ») : le visiteur n'a pas
 * à connaître la structure du schéma, et un libellé fabriqué finit toujours par exposer
 * l'identifiant technique. Une entrée de plus dans la table, comme pour une clé.
 *
 * Le `satisfies` reste **exhaustif sur les clés** et devient **permissif sur les chemins** (la
 * signature d'index de motif `${string}.${string}`) : le type ne peut pas énumérer les champs de
 * 32 sections, mais un test de complétude runtime exige un libellé pour tout champ que
 * l'amputation peut atteindre.
 */
export const LIBELLE_SECTION = {
  admin_auth: 'le mot de passe d’administration',
  theme: 'les couleurs',
  stats_config: 'les graphiques affichés',
  territories_config: 'les types de territoires',
  basemaps: 'les fonds de carte',
  features: 'les fonctionnalités',
  filters_config: 'les filtres des pages territoire',
  filters_config_arbre: 'les filtres de l’arbre du vivant',
  filters_config_fiche: 'les filtres des fiches',
  editorial: 'les textes',
  logo: 'le logo',
  favicon: 'l’icône d’onglet',
  og_image: 'l’image de partage',
  seo: 'le titre et les métadonnées',
  share_config: 'la composition du menu de partage',
  share_menu: 'le menu de partage',
  choropleth_ui: 'les réglages de la carte',
  choropleth_default: 'l’analyse ouverte par défaut sur la carte',
  // Libellé tranché le 2026-10-02 (story backlog-admin-05).
  choropleth_style: 'les couleurs de la carte',
  layers_config: 'le panneau « Couches »',
  statuts_config: 'les statuts de conservation',
  kpi_placement: 'la place du bandeau de chiffres clés',
  // Prévisualisable depuis la story `backlog-sommaire-5`. Langage produit, jamais `layout_config`.
  layout_config: 'l’ordre et les sections des graphiques',
  diffusion_affichage: 'le signal des observations diffusées à une échelle plus large',
  map_constraints: 'le cadrage de la carte',
  site_access: 'l’accès protégé par mot de passe',
  region_ref: 'la région de référence',
  app_mode: 'les mondes publiés',
  default_world: 'le monde d’accueil',
  perimetre_regnes: 'le périmètre taxonomique',
  seuil_emprise: 'les zones montrées autour du territoire',
  // Clé NON prévisualisable (D5) : ce libellé ne sert qu'à nommer son retrait si un lien la portait.
  embed_config: 'les sites autorisés à afficher vos graphiques',
  // Clé NON prévisualisable (story `backlog-zones-vides-1-reglage`) : ce libellé ne sert qu'à nommer
  // son retrait si un lien la portait.
  zones_affichees: 'les zones sans observation',
  visu_config: 'les visualisations activées',
  fiche_config: 'les réglages avancés des fiches',
  beta_features: 'les fonctionnalités en test',
  representations_config: 'les représentations de l’arbre du vivant',
  analytics_config: 'la mesure d’audience',
  // Story A5a — clé NON prévisualisable (refus) : ce libellé ne sert qu'à nommer son retrait si
  // un lien tiers la portait. Langage produit, jamais `provenance`.
  provenance: 'la provenance des données',
  features_fiche: 'les fonctionnalités des fiches',
  features_especes: 'les fonctionnalités du monde Espèces',
  kpi_placement_surface: 'la place du bandeau de chiffres clés',
  features_annee_debut: 'l’année de début par défaut',
  features_territoire: 'les fonctionnalités des pages territoire',
  // Story `backlog-sommaire-5` : le même texte que la clé réelle, qu'elle voyage sous ce nom.
  [LAYOUT_CONFIG_MONDE_API_KEY]: 'l’ordre et les sections des graphiques',

  // ── Les CHAMPS que l'amputation peut retirer (BAS-9, D3/D5) ───────────────────────────────
  // ⚠️ Les deux portent la MÊME image sur l'instance de démonstration (sha256 identique) :
  // `welcome_image` est l'héritage, `popups` la forme actuelle, et l'écran éditorial poste les
  // deux. C'est pourquoi amputer une seule des deux ne fait rien gagner — 459 621 caractères
  // restaient (mesuré le 2026-09-12).
  // ⛔ `popups` emporte aussi le TEXTE des pop'ups, pas seulement leur image : le libellé le dit
  // donc en entier, sinon l'aveu minore ce que le visiteur perd.
  'editorial.welcome_image': 'l’image du message d’accueil',
  'editorial.popups': 'les pop’ups d’accueil',

  // ── Les MARQUEURS d'un geste dont une écriture ne voyage pas (BAS-11, D4) ──────────────────
  // ⛔ **Ce ne sont pas des clés de configuration mais des NOMS DE TABLE**, et ils sont nommés
  // ici parce que c'est la table unique de nommage du bandeau : leur donner la leur aurait fait
  // deux endroits où chercher le libellé d'un réglage retiré.
  // ⚠️ `choropleth_config` (« les palettes de couleurs de la carte ») a quitté cette table avec
  // son marqueur (story backlog-admin-05) : le style de la carte est la clé `choropleth_style`,
  // qui voyage, et que le bandeau compte comme un réglage (« les couleurs de la carte »).
  stat_info_overrides: 'les textes d’information des statistiques',
} as const satisfies Record<
  AdminConfigKey | (typeof CLES_LOGIQUES_API)[number] | MarqueurNonPortable,
  string
> &
  Record<`${string}.${string}`, string>

/**
 * Pourquoi une section ne voyage pas. ⚠️ **TROIS causes DISTINCTES, trois phrases distinctes** :
 * « ce réglage ne voyage jamais » (limite assumée), « ce réglage a été refusé » (refus du schéma
 * sur une valeur particulière) et « ce réglage est trop lourd » (BAS-9) n'appellent pas le même
 * geste du visiteur, et les confondre lui ferait chercher un bug là où il y a une limite
 * assumée — ou l'inverse.
 *
 * ⛔ **Ne PAS réutiliser « ne voyage pas » pour le retrait par poids** (D5) : le visiteur
 * concluerait à une limite définitive du produit, alors qu'une image plus légère passerait.
 * ⛔ Et **pas de quatrième cause** pour distinguer « champ amputé » de « clé retirée » : la cause
 * est la même (le poids), et le visiteur n'a pas à connaître la structure du schéma.
 */
/**
 * ⚠️ **Une constante RUNTIME, dont le type est dérivé — et non l'inverse** (revue adverse du
 * 2026-09-12). Un type-union pur n'existe pas à l'exécution : le contrôle d'exhaustivité du
 * bandeau (`SandboxBanner.causesRetrait.bas10.test.ts`) comparait donc deux tables locales
 * écrites à la main dans le même fichier, et une quatrième cause ajoutée ici l'aurait laissé
 * **vert**, avec un message que rien ne garde — la panne exacte que ce test existe pour empêcher.
 * Déclarée ainsi, elle est énumérable, et la garde ne peut plus se mentir à elle-même.
 */
export const RAISONS_RETRAIT = ['hors-perimetre', 'refusee-par-le-schema', 'trop-lourde'] as const

export type RaisonRetrait = (typeof RAISONS_RETRAIT)[number]

/**
 * Une section — ou, depuis BAS-9, un **champ** de section (`editorial.welcome_image`) — que le
 * lien ne peut pas porter, et le nom qu'on en donne au visiteur.
 */
export interface SectionRetiree {
  cle: string
  libelle: string
  raison: RaisonRetrait
}

export interface ChargePreview {
  /** Le base64 à poser dans `?preview=`, ou `null` (rien à emporter, ou budget dépassé). */
  param: string | null
  /** L'URL complète à ouvrir ou copier, ou `null` — jamais une URL tronquée. */
  url: string | null
  /** Les sections effectivement emportées, dans l'ordre d'écriture du visiteur. */
  retenues: string[]
  /** Ce que le visiteur a réglé et que le lien ne peut pas porter (D4 : retiré ET avoué). */
  retirees: SectionRetiree[]
  /** Longueur percent-encodée du paramètre — ce qui entre RÉELLEMENT dans la ligne de requête. */
  longueur: number
  /**
   * Non `null` quand le budget est dépassé : la section la plus lourde, nommée (D6).
   *
   * ⚠️ Ce n'est PAS une `SectionRetiree` : elle n'est pas retirée de la charge, c'est la charge
   * ENTIÈRE qui n'est pas émise. La confondre avec un retrait produirait l'aveu contradictoire
   * « ce lien emporte 2 réglages » sous un bouton désactivé.
   */
  tropLourde: { cle: string; libelle: string; longueur: number } | null
  /**
   * La section la plus lourde de la charge **effectivement émise**, au-delà de
   * `SEUIL_ALERTE_PARAM_URL` — `null` en dessous, où le calcul n'est pas fait (D6).
   *
   * ⚠️ **À ne PAS confondre avec `tropLourde`, qui est un REFUS.** Celle-ci décrit un lien qui
   * existe et qui marche : elle répond à « lequel de mes réglages remplit la jauge ? », la
   * question que la mesure du 2026-09-12 a dû poser à la main pour trouver `editorial`.
   */
  sectionLaPlusLourde: { cle: string; libelle: string; longueur: number } | null
  /**
   * `true` quand le jeton d'annulation a mordu : le résultat est **sans valeur** et ne doit
   * jamais être affiché (D7). ⛔ Ce n'est pas un état d'erreur, c'est un calcul périmé.
   */
  annulee: boolean
}

/**
 * Le nom produit d'une clé, ou la clé elle-même en dernier recours (jamais rien).
 *
 * ⚠️ `Object.hasOwn`, jamais `[cle] ?? cle` : l'accumulateur est une `Map<string, unknown>` non
 * validée, et un `in` (ou un accès nu) traverse la CHAÎNE DE PROTOTYPE. Une clé nommée
 * `constructor` ou `toString` rendrait alors la FONCTION native, que le bandeau `join(', ')`
 * afficherait telle quelle au visiteur. Relevé en revue adverse le 2026-09-04.
 */
function libelleDe(cle: string): string {
  const table = LIBELLE_SECTION as Record<string, string>
  if (Object.hasOwn(LIBELLE_SECTION, cle)) return table[cle]
  // ⛔ **Un CHEMIN sans libellé retombe sur le nom de sa SECTION, jamais sur l'identifiant
  // technique** (revue adverse du 2026-09-12). L'amputation porte sur la VALEUR : tout champ
  // optionnel qui *contient* une data-URL est amputable, y compris un champ de texte où le
  // visiteur aurait collé une image — soit **62 chemins atteignables** sur le schéma actuel,
  // contre 2 nommés. Une table de libellés ne peut pas les précéder, et un test de complétude
  // sur 62 entrées serait une liste en dur déguisée. Le remède est le repli : le bandeau dit
  // « les textes », ce qui est vrai, plutôt que « editorial.legal », que D5 interdit nommément.
  const point = cle.indexOf('.')
  if (point > 0) {
    const section = cle.slice(0, point)
    if (Object.hasOwn(LIBELLE_SECTION, section)) return table[section]
  }
  return cle
}

/**
 * Les noms produit d'une liste de clés, sans doublon, dans l'ordre reçu : les clés en conflit d'un
 * 409 (story backlog-admin-14b, AC9b), nommées par la même table que le bandeau du bac à sable.
 * `kpi_placement` et `kpi_placement_surface` portent le même nom : il n'est dit qu'une fois.
 */
export function libellesSections(cles: readonly string[]): string[] {
  return [...new Set(cles.map(libelleDe))]
}

/**
 * **Marqueur de format, premier octet du binaire** — story BAS-6 (D1).
 *
 * ⛔ **Un OCTET, jamais un préfixe textuel.** Un `"v1:"` sortirait de l'alphabet base64 que
 * `sanitizePreviewParam` impose — et cette garde tourne en **edge**, avant tout décodage, donc le
 * lien serait refusé au transport. Il coûterait en plus des caractères sur la ressource même que
 * cette story existe pour économiser.
 *
 * ⚠️ **La discrimination est SÛRE, et voici pourquoi** : le format historique est du texte
 * percent-encodé dont le premier octet est toujours `%` (`0x25`), puisque le JSON commence par `{`
 * et qu'`encodeURIComponent` le rend `%7B`. Aucun format historique ne peut donc commencer par
 * `0x01`, qui n'est pas un caractère imprimable. Et une charge **aléatoire** (`?preview=AAAA` ⇒
 * octets `00 00 00`) tombe sur la branche historique, échoue au `JSON.parse` et rend `null` —
 * exactement comme avant cette story.
 */
export const MARQUEUR_CHARGE_COMPRESSEE = 0x01

/** Base64 d'un binaire, sans passer par `Buffer` (ce module vit aussi dans le navigateur). */
function base64DeOctets(octets: Uint8Array): string {
  let binaire = ''
  for (const o of octets) binaire += String.fromCharCode(o)
  return btoa(binaire)
}

/**
 * ⛔ **Le format HISTORIQUE : `base64( encodeURIComponent( JSON ) )`** — conservé tel quel (BAS-6,
 * D2), parce qu'il gèle deux call-sites et tous les liens déjà partagés.
 *
 * `parsePreviewParam` fait `decodeURIComponent(…)` sur le JSON **déjà décodé** : sans
 * `encodeURIComponent` à l'émission, tout texte éditorial portant un `%` littéral (« 50 % des
 * espèces », phrase parfaitement légitime de `/admin/editorial`) lève `URIError`, tombe dans le
 * `catch`, et **replie silencieusement sur la configuration de la base**.
 *
 * ⚠️ **Son prix, mesuré le 2026-09-04 et jamais écrit avant** : un JSON est saturé de `"`, `{`,
 * `:`, `,`, qu'`encodeURIComponent` transforme **chacun** en trois caractères. Avec le ×1,33 du
 * base64, ce format coûte **×2,08** — 4 524 caractères de JSON en donnent 9 432 dans l'URL. C'est
 * la moitié du problème que BAS-6 résout ; l'autre moitié est la répétition.
 */
function encoderHistorique(charge: Record<string, unknown>): string {
  return btoa(encodeURIComponent(JSON.stringify(charge)))
}

/**
 * **L'encodage COMPRESSÉ** : `base64( [0x01] ++ deflateRaw( utf8( JSON ) ) )` — story BAS-6.
 *
 * ⛔ **Origine : un retour terrain, pas une optimisation spéculative.** `stats_config` seul pèse
 * **9 432 caractères** d'URL sur une instance vierge (12 756 chez l'utilisateur qui l'a signalé),
 * pour un budget de 6 000 : l'écran le plus démonstratif du back-office ne produisait **aucun
 * lien**. 83 % de ce poids est de la répétition — 35 objets de forme identique.
 *
 * ⚠️ **`deflate-raw`, pas `gzip`** : l'en-tête gzip coûte 18 octets pour rien ici, et
 * `zlib.inflateRawSync` est son pendant exact côté lecture.
 *
 * ⛔ **Repli GRACIEUX, jamais une erreur** (D4) : sans `CompressionStream` (navigateur ancien,
 * contexte non sécurisé), on rend le format historique. Le lien est alors plus lourd et peut être
 * refusé par le budget — c'est le comportement d'avant cette story, donc une dégradation, jamais
 * une régression.
 */
async function encoder(charge: Record<string, unknown>): Promise<string> {
  const json = JSON.stringify(charge)
  if (typeof CompressionStream !== 'function') return encoderHistorique(charge)
  try {
    const flux = new CompressionStream('deflate-raw')
    const ecrivain = flux.writable.getWriter()
    void ecrivain.write(new TextEncoder().encode(json))
    void ecrivain.close()
    const comprime = new Uint8Array(await new Response(flux.readable).arrayBuffer())
    const avecMarqueur = new Uint8Array(comprime.length + 1)
    avecMarqueur[0] = MARQUEUR_CHARGE_COMPRESSEE
    avecMarqueur.set(comprime, 1)
    return base64DeOctets(avecMarqueur)
  } catch {
    return encoderHistorique(charge)
  }
}

/** La longueur RÉELLE dans l'URL : le base64 y est percent-encodé (son alphabet contient `+`). */
function longueurDansUrl(param: string): number {
  return encodeURIComponent(param).length
}

/**
 * ⛔ **La section est-elle acceptable par le schéma du preview ?** — correctif de revue adverse
 * du 2026-09-04, et c'est le défaut le plus grave que la revue de BAS-4 a trouvé.
 *
 * ## Pourquoi ce contrôle est NÉCESSAIRE, alors que D1 affirmait le contraire
 *
 * D1 se fondait sur une phrase qui est vraie sur une instance normale et **FAUSSE sur la seule
 * instance où ce code s'exécute** : « le payload capturé a déjà été accepté par
 * `ADMIN_SCHEMAS[key]` ». Sur le bac à sable, **le refus 403 part du MIDDLEWARE** — avant
 * `req.json()`, donc avant tout Zod (`src/proxy.ts`, branche `isSandboxAdminEnabled()`) —
 * et la seconde porte (`refusEcritureSandbox()` dans la route) rend elle aussi son 403 **avant**
 * `saveAdminSection`, seul appelant de `schema.safeParse`. La branche qui alimente
 * l'accumulateur est donc, par construction, **exactement celle où aucune validation n'a eu
 * lieu**.
 *
 * ⚠️ Le cas n'est pas théorique, il est déjà **mesuré et écrit** (BAS-5, travail différé) : une
 * valeur *légale en base* — `layers_config.ramps.allowed` portant une rampe retirée depuis de
 * `RAMP_LIBRARY`, un `max_zoom` hors bornes, un `og_url` mal formé — est tolérée à la lecture,
 * re-postée telle quelle par l'écran, et **refusée par `previewAdminConfigSchema`**. Or celui-ci
 * est `.strict()` : il ne perd pas la clé fautive, il **rejette le lien ENTIER**, y compris la
 * couleur réglée trois écrans plus tôt. Symptôme pour le prospect : il clique « Voir le
 * résultat » et l'observatoire est **inchangé**, sans un mot.
 *
 * ⇒ On valide **section par section** (`shape[cle]`), et une section refusée est traitée comme
 * n'importe quelle autre section non portable : **retirée ET nommée** (D4). Le lien survit.
 *
 * ⛔ **Ce n'est PAS un `sanitizeStored*` et cela ne viole donc pas D1** : on ne répare rien, on
 * ne substitue aucun défaut, on ne relit aucune configuration. On refuse, et on le dit. Même
 * geste que `seedFromRaw` (`arbreComposerReducers`), qui « ne seede que ce que la lecture
 * honore ».
 */
function accepteeParLeSchema(cle: string, valeur: unknown): boolean {
  const forme = (previewAdminConfigSchema.shape as Record<string, { safeParse: (v: unknown) => { success: boolean } } | undefined>)[cle]
  // Une clé portable sans forme dans le schéma est impossible (`CLES_PREVISUALISABLES` en est
  // DÉRIVÉE), mais on ne fabrique pas de lien sur une impossibilité : on retire et on nomme.
  if (!forme) return false
  // ⛔ **`undefined` n'est PAS une section portable**, et la confusion vient du schéma lui-même :
  // `previewAdminConfigSchema.shape[cle]` est `.optional()` (les sections le sont toutes), donc
  // `safeParse(undefined)` **réussit**. Une entrée `Map { 'theme' => undefined }` était donc
  // retenue, comptée, et produisait un `param` décodant `{}` : le bandeau annonçait « Ce lien
  // emporte 1 réglage · 10 / 6 000 caractères » pour un lien qui ne porte rien (`JSON.stringify`
  // omet `undefined`). L'optionalité de la CLÉ dans le schéma et la portabilité d'une SECTION ne
  // sont pas la même question. Relevé en revue adverse le 2026-09-12.
  if (valeur === undefined) return false
  return forme.safeParse(valeur).success
}

/**
 * La section `theme` capturée est le thème COMPLET posté par l'écran Couleurs (`themeAPoster`) : un
 * champ absent y est un champ RETIRÉ (« Automatique », « Rétablir… »). Le lien le dit par `null`
 * (story `backlog-bac-a-sable-admin-13`, D-D), sans quoi la fusion champ par champ de la porte
 * laisserait survivre la valeur stockée.
 *
 * ⚠️ Seulement pour un champ que la BASE stocke (`themeStocke`) : un champ absent des deux côtés
 * n'a rien à retirer, et un `null` par champ absent coûtait ~190 caractères au fixture réel, au-delà
 * du plafond du cliquet de BAS-12. Le diff se fait contre la
 * base, jamais contre la référence du brouillon : celle-ci avance à chaque capture et perdrait un
 * retrait capturé à l'enregistrement précédent ; la base, en bac à sable, ne bouge jamais.
 * ⛔ La sentinelle naît ICI, jamais dans la capture : l'accumulateur reste le reflet exact du POST.
 */
function themeAvecRetraits(valeur: unknown, themeStocke: unknown): unknown {
  if (typeof valeur !== 'object' || valeur === null || Array.isArray(valeur)) return valeur
  if (typeof themeStocke !== 'object' || themeStocke === null) return valeur
  const stocke = themeStocke as Record<string, unknown>
  const theme: Record<string, unknown> = { ...valeur }
  for (const champ of Object.keys(CHAMPS_THEME)) {
    if (theme[champ] === undefined && stocke[champ] !== undefined) theme[champ] = null
  }
  return theme
}

/**
 * **« Cette section peut-elle voyager dans un lien ? »** — le prédicat PARTAGÉ (story BAS-7).
 *
 * ⛔ **Exporté pour qu'il n'en existe qu'un.** Le producteur s'en sert pour partitionner la charge
 * (retenues / retirées), et le bandeau du bac à sable NOMME ce qu'il a écarté à partir de cette
 * seule partition. Deux réponses différentes à la même question, ce serait un aveu qui rassure sur
 * un réglage jeté, ou qui alarme sur un réglage qui marche — muet dans les deux sens.
 *
 * ⚠️ **Son second consommateur historique — l'avertissement `ReglageNonPortable` affiché À CÔTÉ du
 * réglage sur les écrans admin (BAS-7) — a été SUPPRIMÉ par BAS-8**, sur retour terrain : un aveu
 * servi AVANT que le visiteur ait rencontré le mécanisme ne se lit pas comme de l'honnêteté, il se
 * lit comme de l'anxiété. Le prédicat reste exporté parce que le producteur en est le premier
 * consommateur — l'extraction n'avait jamais été motivée par l'affichage.
 *
 * ⚠️ Deux conditions, deux périmètres : la clé doit être **acceptée par le schéma**
 * (`CLES_PREVISUALISABLES`, dérivée de `previewAdminConfigSchema`) **et** ne pas être retirée à
 * l'aiguillage (`CLES_JAMAIS_PREVISUALISABLES` — `site_access`, qui ouvrirait un site protégé par
 * mot de passe). Passer l'une des deux suffit à mentir.
 */
export function estSectionPortable(cle: string): boolean {
  return (
    (CLES_PREVISUALISABLES as readonly string[]).includes(cle) &&
    !(CLES_JAMAIS_PREVISUALISABLES as readonly string[]).includes(cle)
  )
}

/**
 * **Le motif d'une image EN LIGNE** — la seule forme de valeur d'image qui pèse (story BAS-9).
 *
 * ⚠️ `IMAGE_VALUE_RE` (`adminSchemas.ts`) accepte trois formes : une data-URL, une URL `http(s)`
 * et un chemin relatif. **Seule la première est lourde** : un logo servi par URL pèse soixante
 * caractères et voyage très bien. C'est pourquoi le prédicat porte sur la VALEUR et non sur le
 * type du champ — retirer un logo qui tient dans le budget serait retirer le réglage le plus
 * démonstratif d'une vente en marque blanche pour rien (D2).
 */
const MOTIF_IMAGE_EN_LIGNE = 'data:image/'

/**
 * Cette valeur porte-t-elle une image en ligne, à n'importe quelle profondeur ?
 *
 * ⚠️ **À n'importe quelle profondeur, et c'est nécessaire** : `editorial.popups` est un TABLEAU
 * d'objets dont chacun porte un champ `image`. Un prédicat qui ne regarderait que les chaînes de
 * premier niveau laisserait passer les 460 203 caractères qui ont motivé la story.
 */
function porteUneImageEnLigne(valeur: unknown): boolean {
  if (typeof valeur === 'string') return valeur.includes(MOTIF_IMAGE_EN_LIGNE)
  if (valeur === null || typeof valeur !== 'object') return false
  try {
    return (JSON.stringify(valeur) ?? '').includes(MOTIF_IMAGE_EN_LIGNE)
  } catch {
    // Une valeur circulaire ne vient pas d'un payload JSON d'écran admin, mais on ne fabrique
    // pas de lien sur une impossibilité : on ne l'ampute pas, et le budget tranchera.
    return false
  }
}

/**
 * Une forme Zod, vue par ce module : juste ce qu'il en lit, jamais `_def`.
 *
 * ⚠️ **`data` en fait partie, et ce n'est pas un confort** : savoir qu'un schéma *accepte*
 * l'absence d'un champ ne dit pas qu'il ne la *remplit* pas — voir `champsImageAmputables`.
 */
type FormeZod = { safeParse: (v: unknown) => { success: boolean; data?: unknown } }

/**
 * La `shape` d'un objet Zod, en déballant les enveloppes (`.optional()` du schéma preview).
 *
 * ⚠️ **`unwrap()`, jamais `_def.innerType`** : l'un est l'API publique de Zod (v3 comme v4),
 * l'autre est un détail d'implémentation qui a déjà changé de forme entre deux majeures — et le
 * symptôme d'une rupture ici serait **muet** (plus aucun champ dérivé ⇒ plus aucune amputation
 * ⇒ retour au refus total, sans une ligne rouge).
 */
function formeObjet(forme: unknown): Record<string, FormeZod> | null {
  let courant = forme
  for (let profondeur = 0; profondeur < 4 && courant; profondeur += 1) {
    const shape = (courant as { shape?: unknown }).shape
    if (shape && typeof shape === 'object') return shape as Record<string, FormeZod>
    const deballer = (courant as { unwrap?: () => unknown }).unwrap
    if (typeof deballer !== 'function') return null
    courant = deballer.call(courant)
  }
  return null
}

/**
 * ⛔ **Les champs qu'on peut amputer d'une section, DÉRIVÉS DU SCHÉMA** (BAS-9, D3, AC11).
 *
 * Deux conditions, et il faut les deux :
 *
 * 1. **Le schéma autorise l'absence du champ.** Sondé par `safeParse(undefined)`, pas par
 *    l'introspection d'un `_def` : c'est la question qu'on pose réellement (« ce JSON reste-t-il
 *    valide sans ce champ ? »), et elle se pose de la même façon à toutes les majeures de Zod.
 * 2. **Le champ est PRÉSENT et porte une image en ligne.** Sans ce second test on avouerait
 *    retirer ce qui n'était pas là — `favicon: { data: '' }` est l'état réel de l'instance de
 *    démonstration, il pèse 38 caractères, et « l'icône d'onglet : trop lourd pour le lien »
 *    serait un aveu faux sur la cause, c'est-à-dire exactement la classe de mensonge que tout le
 *    lot existe pour tuer.
 *
 * ⛔ **Aucune liste en dur.** Ce serait la quatrième liste du dépôt sur ce sujet et la première à
 * diverger — le raisonnement même qui a produit `CLES_PREVISUALISABLES`. La fonction prend la
 * **forme** en argument (et non une clé) pour que sa dérivation soit prouvable sur un schéma
 * fabriqué par le test : rendre un champ image REQUIS doit suffire à le retirer du résultat.
 *
 * ⚠️ Ce que la dérivation produit **aujourd'hui**, sur `previewAdminConfigSchema` (vérifié le
 * 2026-09-12) : `editorial.welcome_image` et `editorial.popups` (optionnels ⇒ amputables),
 * `favicon.data` et `og_image.data` (optionnels, mais seuls champs de leur section ⇒ la section
 * devient vide et c'est la CLÉ qui part), `logo.data` (`imageValue` **requis** ⇒ non amputable,
 * la clé entière part). C'est, au champ près, la table de D3 — obtenue sans l'écrire.
 */
export function champsImageAmputables(forme: unknown, valeur: unknown): string[] {
  if (valeur === null || typeof valeur !== 'object' || Array.isArray(valeur)) return []
  const shape = formeObjet(forme)
  if (!shape) return []
  const objet = valeur as Record<string, unknown>
  return Object.keys(shape).filter((champ) => {
    if (!Object.hasOwn(objet, champ) || !porteUneImageEnLigne(objet[champ])) return false
    const sonde = shape[champ]
    if (typeof sonde?.safeParse !== 'function') return false
    const absence = sonde.safeParse(undefined)
    // ⛔ **`success` ne suffit PAS, et l'oubli transforme l'amputation en SUBSTITUTION** —
    // relevé par trois couches de la revue adverse du 2026-09-12. `z.string().default('…')`,
    // `.catch('…')`, `z.any()` et `z.unknown()` acceptent tous `undefined` **et PRODUISENT une
    // valeur** : `parsePreviewParam` rend la sortie *parsée*, donc Zod réinjecterait le défaut à
    // la lecture. Le visiteur ouvrirait son lien et verrait une image qu'il n'a jamais choisie,
    // pendant que le bandeau lui avoue l'avoir retirée. C'est la doctrine D1 de BAS-4 (« on ne
    // répare rien, on ne substitue aucun défaut ») retournée par l'outil censé la tenir.
    // ⚠️ **Le défaut est LATENT** : aucun `.default()` n'existe dans `previewAdminConfigSchema`
    // aujourd'hui, donc rien n'aurait rougi le jour où on en ajoute un. C'est pourquoi la garde
    // est ici, dans la dérivation, et pas dans un test de l'état présent du schéma.
    return absence.success && absence.data === undefined
  })
}

/**
 * Traduit ce que le visiteur a réglé dans le bac à sable en un lien partageable.
 *
 * @param entrees  Les sections postées par les écrans, dernière écriture gagnante par clé —
 *                 c'est-à-dire l'accumulateur du layout admin, **jamais** une configuration
 *                 relue (D1).
 * @param origine  `window.location.origin`. ⛔ **JAMAIS `NEXT_PUBLIC_BASE_URL`**, qui n'est pas
 *                 forcément posé et dont le repli est l'URL générique du produit
 *                 (`GENERIC_PRODUCT_URL`), jamais l'instance courante : le prospect ne verrait
 *                 jamais ce qu'il vient de régler.
 *
 * @param options.annule Jeton d'annulation (D7 de BAS-9). ⛔ **Sans lui, le bandeau affiche la
 *                 construction qui FINIT en dernier, pas la plus RÉCENTE** : la cascade de
 *                 retrait ajoute des tours de compression, donc élargit la fenêtre du défaut à
 *                 chaque section retirée. Le prospect copierait alors l'avant-dernier état,
 *                 l'ouvrirait, et verrait *presque* ce qu'il a réglé — le pire mode d'échec de
 *                 la série, parce qu'il ne ressemble pas à une panne.
 *
 * La cible est la **racine `/`**, rien d'autre : elle redirige en 307 vers le monde
 * d'atterrissage **en préservant la query string** (idiome conservé depuis 10-3). Une seule
 * cible, aucun choix à offrir au visiteur, et le lien reste juste si le tenant change de monde
 * par défaut.
 *
 * ## ⚠️ BAS-9 — au-dessus du budget, le refus est PARTIEL, plus jamais total
 *
 * Changement de contrat assumé. Jusqu'au 2026-09-12, un dépassement rendait `param: null` en
 * nommant la section la plus lourde : c'est le pire comportement possible en démonstration, où
 * le prospect a investi dix minutes et repart avec **rien**. Un seul champ de `/admin/editorial`
 * suffisait à le déclencher, y compris pour la couleur réglée trois écrans plus tôt (mesuré :
 * 988 576 caractères pour cette seule clé, 165 fois le budget, parce que l'instance porte deux
 * fois la même image de 336,6 Ko en base).
 *
 * ⛔ **Le motif du refus total reste vrai, et il borne ce qui suit : on ne TRONQUE jamais la
 * chaîne.** Un lien tronqué s'afficherait et serait faux, et son symptôme — la page se rend,
 * aucun graphique ne charge — n'est rattachable à rien. On retire des **sections entières** ou
 * des **champs image** d'une section ; le résultat reste un encodage complet et valide d'une
 * charge plus petite. La distinction est celle entre un JSON amputé et un JSON plus court.
 *
 * L'ordre du retrait est **fixé** (D2), et ⛔ **ce n'est PAS le poids décroissant seul** : sur le
 * scénario réaliste mesuré (5 128 caractères, 85 % du budget), la section la plus lourde restante
 * est le `logo` — une boucle qui viserait le budget en retirant les plus lourdes commencerait
 * donc par retirer le réglage le plus démonstratif d'une vente en marque blanche.
 *
 * 1. **Amputer** les sections de leurs champs image, quand le schéma l'autorise.
 * 2. **Retirer** les clés dont la valeur EST une image (non amputables : leur champ est requis,
 *    ou c'est leur seul champ).
 * 3. Si l'on dépasse **encore**, retirer par **poids décroissant** jusqu'à `CIBLE_RETRAIT`.
 * 4. **Branche terminale conservée** : si une seule section restante dépasse à elle seule, aucun
 *    lien, et elle est nommée.
 *
 * `options.themeStocke` (story `backlog-bac-a-sable-admin-13`, partie D) : le thème que la base
 * stocke, pour dire `null` des champs que la capture a retirés (`themeAvecRetraits`). Absent, aucun
 * retrait ne voyage : le comportement d'avant la story.
 *
 * `options.chemin` (story `backlog-sommaire-15-reglages-affichage-admin`, AC10) : la page du monde
 * que le lien vise, la racine par défaut (le bandeau et « Prévisualiser » gardent leur lien à
 * l'octet près). Le lien est posé par `avecPreview`, donc sous ses refus : un chemin vers `/admin`,
 * absolu, en fragment pur, ou qui porte déjà un `preview`, retombe sur la racine. ⛔ Jamais l'URL
 * produite ici repassée par `avecPreview` : le doublon de `preview` tue la prévisualisation.
 */
export async function construireChargePreview(
  entrees: ReadonlyMap<string, unknown>,
  origine: string,
  options: { annule?: () => boolean; chemin?: string; themeStocke?: unknown } = {}
): Promise<ChargePreview> {
  const annule = options.annule ?? (() => false)
  const retenues: string[] = []
  const retirees: SectionRetiree[] = []
  const charge: Record<string, unknown> = {}

  for (const [cle, capturee] of entrees) {
    const valeur = cle === 'theme' ? themeAvecRetraits(capturee, options.themeStocke) : capturee
    // ⚠️ **C'est ici que les MARQUEURS de BAS-11 sortent, et ils en sortent PAR CONSTRUCTION**
    // (D5). `stat_info_overrides` est un nom de TABLE (comme l'était `choropleth_config` jusqu'à
    // la story backlog-admin-05) : il ne peut pas entrer dans `CLES_PREVISUALISABLES`, qui est
    // DÉRIVÉE de `previewAdminConfigSchema`.
    // Aucune branche ne leur est donc consacrée — ⛔ et il ne faut pas leur en écrire une : « ne
    // voyage pas dans le lien » est **exactement** leur cause, et une quatrième catégorie de
    // message serait une phrase de plus pour une raison déjà dite (BAS-9 en a ajouté la
    // troisième pour le poids, qui appelle un geste DIFFÉRENT du visiteur — celle-ci non).
    // ⛔ Conséquence à ne jamais casser : un marqueur n'entre pas dans `retenues`, donc le
    // décompte « Ce lien emporte N réglages » **n'augmente pas** d'un aveu (AC3), et `charge`
    // ne le porte jamais, donc il est absent du lien encodé (AC4).
    if (!estSectionPortable(cle)) {
      retirees.push({ cle, libelle: libelleDe(cle), raison: 'hors-perimetre' })
      continue
    }
    if (!accepteeParLeSchema(cle, valeur)) {
      retirees.push({ cle, libelle: libelleDe(cle), raison: 'refusee-par-le-schema' })
      continue
    }
    retenues.push(cle)
    // ⚠️ La COPIE défensive est faite au POINT D'ENTRÉE (`SandboxChargeProvider.enregistrer`),
    // pas ici : ce module encode immédiatement, il n'a rien à protéger dans la durée.
    charge[cle] = valeur
  }

  /**
   * Rien à emporter : aucun lien — mais l'aveu, lui, est déjà constitué.
   *
   * ⚠️ **`longueur` est un PARAMÈTRE, et l'oubli faisait mentir le bandeau** (revue adverse du
   * 2026-09-12, relevé par deux couches). Rendre `0` en dur dans la branche « tout est parti
   * pour cause de poids » faisait afficher « Aucun réglage à emporter pour l'instant » à un
   * visiteur qui venait de régler un logo de 336 Ko — juste au-dessus de « Trop lourd pour le
   * lien : le logo ». Les deux phrases se contredisaient, et la première se trompait de cause.
   * Le troisième état (« j'ai réglé quelque chose, mais rien ne voyage ») n'existait que dans le
   * `title` du bouton.
   */
  const sansLien = (longueur = 0): ChargePreview => ({
    param: null,
    url: null,
    retenues,
    retirees,
    longueur,
    tropLourde: null,
    sectionLaPlusLourde: null,
    annulee: false,
  })

  /**
   * ⛔ **Un résultat périmé est VIDE, jamais « presque bon »** : on ne rend ni `retenues` ni
   * `retirees`, pour qu'un appelant qui oublierait de tester `annulee` n'affiche pas l'aveu d'un
   * état que le visiteur a déjà quitté.
   */
  const commeAnnulee = (): ChargePreview => ({
    param: null,
    url: null,
    retenues: [],
    retirees: [],
    longueur: 0,
    tropLourde: null,
    sectionLaPlusLourde: null,
    annulee: true,
  })

  if (retenues.length === 0) return sansLien()

  /**
   * Retire une clé de la charge ET l'avoue — les deux ensemble, jamais l'un sans l'autre.
   *
   * ⚠️ **Les aveux de CHAMP de cette clé sont retirés avec elle** : une section dont l'étape 1
   * a amputé les images, puis que l'étape 3 retire en entier, produisait sinon « Trop lourd pour
   * le lien : l'image du message d'accueil, les pop'ups d'accueil, **les textes** » — les deux
   * premiers décrivant des pertes déjà contenues dans le troisième. Le visiteur compte trois
   * pertes là où il y en a une.
   */
  const retirer = (cle: string, raison: RaisonRetrait) => {
    const rang = retenues.indexOf(cle)
    if (rang >= 0) retenues.splice(rang, 1)
    delete charge[cle]
    const prefixe = `${cle}.`
    for (let i = retirees.length - 1; i >= 0; i -= 1) {
      if (retirees[i].cle.startsWith(prefixe)) retirees.splice(i, 1)
    }
    retirees.push({ cle, libelle: libelleDe(cle), raison })
  }

  /**
   * Pèse chaque section **seule** et rend la plus lourde.
   *
   * ⚠️ **Mesurée UNE FOIS COMPRESSÉE** (BAS-6, D6), et l'ordre s'en trouve inversé dans le cas
   * qui compte : `stats_config` est gros mais fond de 83 %, une image en ligne est plus petite en
   * JSON et **incompressible**. Mesurer avant compression accuserait `stats_config`, c'est-à-dire
   * la section que le visiteur peut le moins retirer — un mauvais conseil, pire qu'un silence.
   *
   * ⛔ **Le retour DISTINGUE « le jeton a mordu » de « il n'y a rien à peser »** (revue adverse
   * du 2026-09-12). Un `null` unique pour les deux faisait traduire le second en `commeAnnulee()`
   * par les trois appelants, c'est-à-dire en `annulee: true` avec `retenues`/`retirees` **vidés**
   * — un bandeau **gelé définitivement** (aucun recalcul n'est déclenché sans changement
   * d'`entrees`), et sans une ligne rouge. Inatteignable aujourd'hui ; c'est justement ce qui en
   * fait un piège pour le prochain retrait qui touchera la dernière clé.
   */
  type Pesee =
    | { annulee: true }
    | { annulee: false; plus: { cle: string; longueur: number } | null }
  const peserLaPlusLourde = async (): Promise<Pesee> => {
    let plus: { cle: string; longueur: number } | null = null
    for (const cle of retenues) {
      if (annule()) return { annulee: true }
      const taille = longueurDansUrl(await encoder({ [cle]: charge[cle] }))
      if (!plus || taille > plus.longueur) plus = { cle, longueur: taille }
    }
    return { annulee: false, plus }
  }

  // ⛔ Le jeton est consulté AVANT le premier encodage, qui est le plus coûteux de tous (il
  // compresse la charge entière — jusqu'à 690 Ko sur la configuration mesurée, 35 ms des 47 ms
  // du calcul complet). La docstring du jeton promet de ne pas « occuper le thread principal à
  // fabriquer un lien que personne n'affichera » : sans ce contrôle, elle ne le tenait qu'à
  // partir du deuxième tour.
  if (annule()) return commeAnnulee()

  let param = await encoder(charge)
  let longueur = longueurDansUrl(param)
  if (annule()) return commeAnnulee()

  if (longueur > BUDGET_PARAM_URL) {
    // ── ÉTAPE 1 — amputer les champs image, quand le SCHÉMA l'autorise (D3) ──────────────────
    // ⛔ Ce n'est pas une substitution : on ne remplace jamais un champ par un défaut, on
    // l'OMET. La doctrine D1 de BAS-4 (« on ne répare rien ») tient, et le résultat est
    // revalidé comme n'importe quelle section.
    for (const cle of [...retenues]) {
      const forme = (previewAdminConfigSchema.shape as Record<string, unknown>)[cle]
      const champs = champsImageAmputables(forme, charge[cle])
      if (champs.length === 0) continue
      const ampute = { ...(charge[cle] as Record<string, unknown>) }
      for (const champ of champs) delete ampute[champ]
      // Une section dont l'image était le SEUL champ n'a plus rien à démontrer (`favicon`,
      // `og_image`) — et une section amputée que le schéma refuse ne doit pas être émise, sous
      // peine d'être rejetée EN BLOC à la lecture (`.strict()`). Dans les deux cas c'est la CLÉ
      // qui part, et c'est elle qu'on nomme : le visiteur n'a pas à connaître le champ.
      if (Object.keys(ampute).length === 0 || !accepteeParLeSchema(cle, ampute)) {
        retirer(cle, 'trop-lourde')
        continue
      }
      charge[cle] = ampute
      for (const champ of champs) {
        const chemin = `${cle}.${champ}`
        retirees.push({ cle: chemin, libelle: libelleDe(chemin), raison: 'trop-lourde' })
      }
    }

    // ── ENTRE 1 ET 2 — REMESURER. ⛔ C'est le correctif le plus important de la revue ──────────
    // Livrée sans ce réencodage, l'étape 2 retirait **toute** clé porteuse d'image dès qu'un seul
    // dépassement avait eu lieu, **quel que soit le poids restant après l'amputation**. Les trois
    // couches de la revue adverse du 2026-09-12 ont mesuré la même faute, indépendamment :
    //
    //   `editorial` (2 images de 336 Ko, amputables) + un logo de 300 caractères
    //     ⇒ lien final de **92 caractères sur 6 000**, logo jeté,
    //        bandeau : « Trop lourd pour le lien : le logo. »
    //
    // L'aveu est alors **FAUX SUR LA CAUSE**, et c'est exactement l'argument que
    // `champsImageAmputables` oppose aux clés image VIDES dix lignes plus haut — donc la classe
    // de mensonge que tout le lot existe pour tuer. La docstring de `MOTIF_IMAGE_EN_LIGNE` le
    // disait déjà (« retirer un logo qui tient dans le budget serait retirer le réglage le plus
    // démonstratif d'une vente en marque blanche pour rien ») : le code ne l'honorait que sur la
    // charge qui n'avait **jamais** dépassé, pas sur celle que l'amputation venait de sauver.
    if (retenues.length === 0) return sansLien(longueur)
    param = await encoder(charge)
    longueur = longueurDansUrl(param)
    if (annule()) return commeAnnulee()

    // ── ÉTAPE 2 — les clés qui portent ENCORE une image, UNE À UNE, LA PLUS LOURDE D'ABORD,
    //              et l'on S'ARRÊTE dès que le budget est tenu ───────────────────────────────
    // ⚠️ C'est l'étape que l'utilisateur a lui-même formulée : « à part les images à uploader, je
    // voudrais que TOUS les paramètres soient modifiables d'un coup ». Ce n'est pas un
    // renoncement, c'est le périmètre demandé — mais il n'a jamais demandé de perdre une image
    // qui tenait.
    // ⛔ **La plus lourde d'abord, jamais l'ordre d'écriture** : un tenant qui a réglé son logo
    // avant sa photo d'accueil perdrait sinon le logo, et garderait la photo.
    while (longueur > BUDGET_PARAM_URL) {
      const porteuses = retenues.filter((cle) => porteUneImageEnLigne(charge[cle]))
      if (porteuses.length === 0) break
      let pire: { cle: string; longueur: number } | null = null
      for (const cle of porteuses) {
        if (annule()) return commeAnnulee()
        const taille = longueurDansUrl(await encoder({ [cle]: charge[cle] }))
        if (!pire || taille > pire.longueur) pire = { cle, longueur: taille }
      }
      retirer(pire!.cle, 'trop-lourde')
      if (retenues.length === 0) return sansLien(longueur)
      param = await encoder(charge)
      longueur = longueurDansUrl(param)
      if (annule()) return commeAnnulee()
    }

    // ── ÉTAPE 3 — poids décroissant, et seulement si l'on dépasse ENCORE (D2/D4) ─────────────
    if (longueur > BUDGET_PARAM_URL) {
      while (longueur > CIBLE_RETRAIT_PARAM_URL && retenues.length > 1) {
        const pesee = await peserLaPlusLourde()
        if (pesee.annulee) return commeAnnulee()
        if (!pesee.plus) break
        retirer(pesee.plus.cle, 'trop-lourde')
        param = await encoder(charge)
        longueur = longueurDansUrl(param)
        if (annule()) return commeAnnulee()
      }
    }
  }

  // ── ÉTAPE 4 — la branche terminale du refus, CONSERVÉE (AC7) ──────────────────────────────
  // Atteinte quand une seule section restante dépasse à elle seule : un texte d'accueil de
  // 500 Ko, par exemple, dont aucun champ n'est amputable puisqu'il est requis.
  if (longueur > BUDGET_PARAM_URL) {
    const pesee = await peserLaPlusLourde()
    if (pesee.annulee) return commeAnnulee()
    if (!pesee.plus) return sansLien(longueur)
    return {
      param: null,
      url: null,
      retenues,
      // ⛔ **Les retraits pour POIDS sont retirés de l'aveu : il n'y a aucun lien d'où ils
      // auraient été retirés** (revue adverse du 2026-09-12). Le bandeau rendait sinon, ensemble,
      // « Trop lourd pour le lien : le logo. », « Aucun lien pour l'instant : 20 300 caractères
      // sur 6 000 » et « Lien trop long… commencez par retirer les textes. » : le visiteur
      // apprenait que son logo avait été retiré **d'un lien qui n'existe pas**. C'est l'aveu
      // contradictoire exact que la revue de BAS-4 avait supprimé pour `retenues`, revenu par une
      // autre porte. Les deux autres causes, elles, restent vraies sans lien : « ne voyage pas »
      // et « n'a pas pu être emporté » décrivent le périmètre et le schéma, pas ce voyage-ci.
      retirees: retirees.filter((r) => r.raison !== 'trop-lourde'),
      longueur,
      tropLourde: { ...pesee.plus, libelle: libelleDe(pesee.plus.cle) },
      sectionLaPlusLourde: null,
      annulee: false,
    }
  }

  // ⛔ La jauge détaillée n'est calculée qu'au-delà du seuil d'alerte : la peser sous le seuil
  // coûterait autant de compressions que de clés pour une information que personne ne lit.
  let sectionLaPlusLourde: ChargePreview['sectionLaPlusLourde'] = null
  if (longueur > SEUIL_ALERTE_PARAM_URL) {
    const pesee = await peserLaPlusLourde()
    if (pesee.annulee) return commeAnnulee()
    if (pesee.plus) sectionLaPlusLourde = { ...pesee.plus, libelle: libelleDe(pesee.plus.cle) }
  }

  return {
    param,
    // ⚠️ `encodeURIComponent` une SECONDE fois, sur le base64 — exactement ce que fait déjà
    // `avecPreview` (BAS-1bis, D4) : l'alphabet base64 contient `+`, qui vaut **espace** dans
    // une query string lue en `application/x-www-form-urlencoded`.
    url: `${origine}${lienVers(options.chemin, param)}`,
    retenues,
    retirees,
    longueur,
    tropLourde: null,
    sectionLaPlusLourde,
    annulee: false,
  }
}

/**
 * Le chemin cible d'un lien d'aperçu, ou la racine (story `backlog-sommaire-15-reglages-affichage-admin`,
 * AC10) : un chemin interne, à barre initiale, qu'`avecPreview` accepte de décorer. Ses refus valent
 * mot pour mot (ni `/admin`, ni absolu ou protocole-relatif, ni fragment pur, ni `preview` déjà là) :
 * aucune règle n'est réécrite ici. Sert le lien porteur de la charge ET la page nue.
 */
export function cheminApercu(chemin: string | undefined): string {
  if (!chemin || !chemin.startsWith('/')) return '/'
  return avecPreview(chemin, 'x') === chemin ? '/' : chemin
}

/**
 * Le chemin et la requête du lien. La racine garde la forme d'avant la story, `/?preview=…`, octet
 * pour octet.
 */
function lienVers(chemin: string | undefined, param: string): string {
  const cible = cheminApercu(chemin)
  return cible === '/' ? `/?${PREVIEW_QUERY_PARAM}=${encodeURIComponent(param)}` : avecPreview(cible, param)
}
