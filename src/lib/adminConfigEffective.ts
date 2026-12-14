// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { cache } from 'react'
import { headers } from 'next/headers'
import { getAdminConfig, getAdminConfigCached, type AdminConfig } from './adminConfig'
import { parsePreviewParam } from './parsePreviewParam'
import { previewDeLaRequete } from './previewRequete'
import { CLES_JAMAIS_PREVISUALISABLES } from './previewClesInterdites'
import type { PreviewAdminConfig } from './adminSchemas'
import { isAppMode, isMonde, type AppMode, type Monde } from './appModeCore'
import type { PerimetreRegnes } from './perimetreRegnesCore'

/**
 * Aiguillage de résolution de la configuration admin — story
 * `backlog-bac-a-sable-admin-0-transport` (BAS-0, AC2/AC3).
 *
 * Prend la valeur BRUTE du header `x-preview-config` (posé par `src/proxy.ts` à
 * partir de `?preview=`, cf. `previewTransport.ts`) et rend la configuration à servir.
 *
 * ```
 * header absent ou invalide  ⇒ getAdminConfigCached()   ← chemin ACTUEL, cache partagé
 * header valide              ⇒ getAdminConfig() + merge ← chemin DÉMO, live, HORS cache
 * ```
 *
 * ⛔ **LE PREVIEW N'ENTRE JAMAIS DANS `unstable_cache`, NI COMME CLÉ, NI COMME ARGUMENT.**
 * C'est la faute que toute cette story existe pour empêcher, et elle est **muette** :
 * `getAdminConfigCached` est un cache **cross-requête, partagé par TOUS les visiteurs**
 * (`src/lib/adminConfig.ts`, invalidé par `revalidateTag('admin-config')`). Y faire entrer
 * la configuration d'un visiteur la sert à tout le monde — rien ne casse à la première
 * requête, ça casse pour **le visiteur suivant**, sans message d'erreur.
 *
 * La variante « clé de cache incluant le preview » marche techniquement et est pire : elle
 * remplit le cache d'entrées à **cardinalité non bornée**, une par lien partagé, pour un
 * usage à un seul visiteur. C'est un cache empoisonné avec une étape de plus.
 *
 * ⚠️ Le projet a **déjà payé** cette classe de bug : la désynchronisation entre `RootLayout`
 * (via `getAdminConfigCached`) et une lecture live est la cause n°3 de la boucle de
 * redirection documentée dans `backlog-bugfix-acces-redirect-loop`. Deux vérités, l'une
 * cachée, l'autre live, sur le même écran. (La barrière d'accès, elle, ne lit plus du tout
 * `getAdminConfigCached` : `siteAccessEtat.ts`, story backlog-acces-instance-privee-1.)
 * L'aiguillage ci-dessous ferme cette classe au passage : un même appelant n'a plus qu'UNE
 * porte, et elle choisit.
 *
 * ⚠️ **Le merge est SHALLOW, sur la config LIVE**, pas sur `DEFAULT_ADMIN_CONFIG`. C'est
 * délibéré et ça diverge des deux call-sites historiques (`/territoires`,
 * `/territoire/[type]/[code]`, qui mergent sur les défauts) : un visiteur du bac à sable
 * doit voir **l'instance de démonstration telle qu'elle est**, avec ses seuls réglages à lui
 * par-dessus — sinon changer une couleur ferait disparaître le logo, le territoire et les
 * textes de la démo, et la démonstration ne prouverait plus rien. La migration de ces deux
 * call-sites est **BAS-1** ; cette story n'y touche pas (AC8).
 *
 * **Coût de performance** : une requête base par navigation, **uniquement** pour le visiteur
 * en mode démo, **uniquement** sur l'instance de démonstration. Si cela devenait visible, la
 * réponse est `cache()` de React (mémoïsation **par requête**), ⛔ **jamais** `unstable_cache`.
 *
 * Server-only (chaîne transitive vers `pool`). Ne pas importer depuis un Client Component.
 */
// ⚠️ Story BAS-4 — la liste a déménagé dans un module **sans aucun import**
// (`previewClesInterdites.ts`) et n'est que ré-exportée ici : le producteur de liens du bac à
// sable en a besoin dans un Client Component, et l'importer d'ICI aurait fait entrer `pool`
// dans le bundle navigateur. Une seconde déclaration aurait divergé en silence.
// ⇒ Aucun call-site existant ne bouge : l'export garde son nom et sa maison d'origine.
export { CLES_JAMAIS_PREVISUALISABLES }

/**
 * ⛔ **Le seul `catch` légitime autour de la porte : celui qui RELAISSE PASSER le signal de
 * rendu dynamique.** Relevé en revue adverse le 2026-09-03, par deux couches indépendantes.
 *
 * La docstring de `getAdminConfigForRequest` interdit le `catch` nu **dans** la porte, et la
 * porte est propre. Mais le câblage de T7 l'a glissée **à l'intérieur de deux `try/catch` nus
 * préexistants** (`getRegionRefCdSig`, `getStatutsConfig`), qui n'enveloppaient jusque-là
 * qu'un `getAdminConfigCached()` — lequel ne lève jamais. L'interdiction se contourne donc
 * d'un cran au-dessus, sans qu'une ligne de la porte ait bougé.
 *
 * Ce que ça coûte : `headers()` appelé hors contexte de requête lève un `DynamicServerError`
 * que **Next attend de voir remonter** pour marquer la route dynamique. Avalé, la route est
 * rendue statiquement — thème du premier visiteur figé dedans, servi à tous les autres — et le
 * helper rend son repli (`[]`, statu quo) **indiscernable d'un vrai fail-open DB**. Muet de
 * bout en bout.
 *
 * ⚠️ **Détection par `digest`, jamais par import profond.** `isDynamicServerError` vit dans
 * `next/dist/client/components/hooks-server-context`, un chemin interne qui casse au bump.
 * Le `digest` `'DYNAMIC_SERVER_USAGE'` est la marque que Next pose sur l'erreur et lit
 * lui-même ; c'est le contrat le plus stable accessible d'ici.
 *
 * Gardé par `previewCablage.test.ts` (AC1) : aucun `catch` nu ne peut envelopper la porte.
 */
export function estSignalDeRenduDynamique(erreur: unknown): boolean {
  return (
    typeof erreur === 'object' &&
    erreur !== null &&
    (erreur as { digest?: unknown }).digest === 'DYNAMIC_SERVER_USAGE'
  )
}

export async function getEffectiveAdminConfig(
  headerValue: string | null | undefined
): Promise<AdminConfig> {
  const preview = parsePreviewParam(headerValue)
  // ⛔ **Le test de vacuité se fait APRÈS le filtrage, jamais avant.** Relevé en revue adverse
  // le 2026-09-03. `{}` est une charge VALIDE (`?preview=e30=` passe Zod `.strict()`) et
  // TRUTHY — mais ce n'est pas le seul cas qui se réduit à rien : un lien ne portant QUE des
  // clés interdites (`?preview=<b64 de {"site_access":{…}}>`, accepté par le schéma) survivait
  // au test d'origine, prenait la branche DÉMO, et payait une lecture base **non cachée** pour
  // un résultat strictement identique à la version cachée. Comme la porte est appelée par
  // `RootLayout`, c'était sur **chaque page** de l'instance, sur un pool `max: 5`.
  const overrides = preview ? retirerClesInterdites(preview) : {}
  // Chemin ACTUEL, strictement inchangé : cache partagé, zéro régression, zéro requête de plus.
  if (Object.keys(overrides).length === 0) return getAdminConfigCached() // preview-cablage-exempt: l'aiguillage lui-meme, la porte que la garde protege
  // Chemin DÉMO : lecture live de la base, merge, hors cache.
  return fusionnerPreview(await getAdminConfig(), overrides) // preview-cablage-exempt: l'aiguillage lui-meme, la porte que la garde protege
}

/**
 * Fusion du preview sur la config LIVE : **shallow par section**, sauf `theme`, fusionné CHAMP PAR
 * CHAMP (story `backlog-admin-07`, AC9 ; seule exception au contrat « sections complètes » de
 * `previewAdminConfigSchema`). Ordre retenu : défaut ← base ← preview, le noyau `resolveTheme`
 * complétant par le défaut à la lecture. Les deux portes (cachée et fraîche) passent par ici :
 * deux fusions écrites à la main finiraient par diverger.
 *
 * Un champ du thème preview à `null` est RETIRÉ (story `backlog-bac-a-sable-admin-13`, D-D) :
 * « Automatique » ou « Rétablir… » sur une instance qui stocke une valeur. Aucun lecteur aval ne
 * voit de `null`.
 */
function fusionnerPreview(live: AdminConfig, overrides: Partial<AdminConfig>): AdminConfig {
  const fusion: AdminConfig = { ...live, ...overrides }
  if (overrides.theme) {
    const theme: Record<string, unknown> = { ...live.theme, ...overrides.theme }
    for (const [champ, valeur] of Object.entries(overrides.theme)) if (valeur === null) delete theme[champ]
    fusion.theme = theme as AdminConfig['theme']
  }
  return fusion
}

/**
 * ⛔ **Certaines clés du schéma preview ne doivent JAMAIS traverser CET aiguillage-ci.**
 *
 * `site_access` est la gate mot de passe du site entier, lue par `RootLayout`
 * (`config.site_access?.enabled`, `src/app/layout.tsx`). Elle figure dans
 * `previewAdminConfigSchema` depuis une époque où le preview ne servait que deux **pages
 * territoire** qui ne portent aucune gate. Or le premier consommateur prévu de cette
 * fonction est précisément `layout.tsx` (BAS-1, priorité 1) : sans ce filtre, un simple
 * `?preview=<base64 de {"site_access":{"enabled":false,…}}>` **ouvrirait à quiconque un
 * observatoire protégé par mot de passe**, sur toute instance, pas seulement celle de
 * démonstration. Relevé en revue adverse le 2026-09-03.
 *
 * ⚠️ Le filtre vit **ICI et pas dans le schéma** : retirer la clé de
 * `previewAdminConfigSchema` (qui est `.strict()`) ferait rejeter EN BLOC tout lien la
 * portant, y compris ceux des deux call-sites historiques, que l'AC8 gèle. Deux portes,
 * deux périmètres — celle-ci est la porte publique, elle est plus étroite.
 */
function retirerClesInterdites(preview: Partial<AdminConfig>): Partial<AdminConfig> {
  const filtre: Partial<AdminConfig> = { ...preview }
  for (const cle of CLES_JAMAIS_PREVISUALISABLES) delete filtre[cle]
  return filtre
}

/**
 * **LA PORTE UNIQUE des surfaces publiques** — story `backlog-bac-a-sable-admin-1-surfaces`
 * (BAS-1, AC1). Remplace `getAdminConfigCached()` **un pour un**, sans argument.
 *
 * ⛔ **Le mode d'échec que cette porte existe pour fermer est MUET.** Une surface publique
 * ajoutée demain qui appelle `getAdminConfigCached()` ne casse rien : la page s'affiche, les
 * tests passent, le lint passe, le build passe. Elle sert simplement la configuration de la
 * base à un visiteur qui en demandait une autre, et le curseur est mort dans la démonstration
 * commerciale. TypeScript ne peut rien voir — les deux fonctions ont la même signature et le
 * même type de retour. C'est pour cela qu'une garde statique
 * (`src/lib/__tests__/previewCablage.test.ts`) monte la garde à sa place.
 *
 * ⛔ **Le `cache()` de React n'est PAS un confort.** Il restaure un contrat que
 * `getAdminConfigCached` (un `unstable_cache`) tenait déjà : appelé plusieurs fois dans la
 * même requête, il ne fait **qu'un** aller-retour base. Sur le chemin preview,
 * `getEffectiveAdminConfig` appelle `getAdminConfig()` **live et non mémoïsé** : sans ce
 * `cache()`, une fiche espèce prévisualisée fait **4** `SELECT … FROM admin_config` par rendu
 * (`layout.generateMetadata`, `RootLayout`, `page.generateMetadata`, `EspecePage`) sur un pool
 * à `max: 5`. Et ce n'est pas qu'un coût : ce sont **quatre instantanés distincts** de la
 * base. Dans le bac à sable, le visiteur EST l'administrateur qui écrit — un enregistrement
 * qui atterrit entre deux lectures donne un titre d'une version et un thème d'une autre.
 *
 * ⛔ Ne pas retirer ce `cache()` en lisant « cache » : la mémoïsation de React est **par
 * requête**. Elle ne peut structurellement pas fuiter d'un visiteur à l'autre, contrairement
 * à `unstable_cache`, dans lequel le preview n'entre jamais (voir l'aiguillage ci-dessus).
 *
 * ⛔ **AUCUN `try/catch` autour de `headers()`, contrairement au réflexe**, et pour deux
 * raisons mesurées :
 *
 * 1. **Il ne protégerait de rien.** `getAdminConfig()` porte déjà son propre `try/catch` et
 *    rend `DEFAULT_ADMIN_CONFIG` sur erreur base ; `parsePreviewParam` rend `null` au lieu de
 *    lever. Il n'existe aucune erreur base à rattraper sur ce chemin.
 * 2. **Il désarmerait le seul signal qui rend la garde du rendu dynamique bruyante.**
 *    `headers()` appelé pendant une génération statique lève un `DynamicServerError` que Next
 *    **attend de voir remonter** pour marquer la route dynamique. L'attraper est un contresens
 *    documenté du framework : la route serait alors rendue statiquement, avec le thème du
 *    premier visiteur figé dedans, servi à tous les autres, sans un mot.
 *
 * Si un repli s'avérait un jour nécessaire, ne rattraper que ce qui n'est **pas** un
 * `DynamicServerError`, et l'écrire avec cette raison. Jamais un `catch` nu ici.
 */
export const getAdminConfigForRequest = cache(async (): Promise<AdminConfig> => {
  const enTetes = await headers()
  return getEffectiveAdminConfig(previewDeLaRequete(enTetes))
})

/**
 * **La porte des Route Handlers qui doivent lire FRAIS** — story BAS-1, correctif de revue
 * adverse du 2026-09-03.
 *
 * ⛔ **`getAdminConfigForRequest` n'était pas un remplacement « un pour un » pour tout le
 * monde.** Cinq routes (`territoires/badge`, `territoires/geodata`, et les trois `gpkg`)
 * lisaient `getAdminConfig()` **en live**, délibérément : `getAdminConfigCached` porte dans sa
 * propre docstring « **NE PAS utiliser dans les Route Handlers (toujours lire les données
 * fraîches côté admin)** ». Les brancher sur la porte les a fait basculer, sur le chemin sans
 * preview, vers ce cache-là — un `unstable_cache` **sans `revalidate`**, donc à durée de vie
 * infinie, purgé par un `revalidateTag('admin-config')` qui est **process-local**.
 *
 * Ce que ça coûtait, en silence : sur un déploiement multi-conteneurs (Coolify > 1, lambdas
 * Netlify), un conteneur qui n'a pas traité le POST admin continue de sceller l'ANCIEN
 * `seo.data_provider` dans les GeoPackage exportés et l'ancien thème dans les badges OG,
 * **indéfiniment**, jusqu'au redéploiement. Le commentaire posé sur ces routes par la story
 * (« le câblage ne change donc RIEN à son coût ») raisonne sur le coût, jamais sur la
 * fraîcheur — et il a raison sur le coût.
 *
 * ⇒ Cette porte-ci fait le même aiguillage preview, mais lit **live sur les deux branches**.
 * Le `cache()` de React garde la mémoïsation par requête (ces routes appellent une fois, mais
 * la propriété doit tenir si elles appellent deux fois).
 */
export const getAdminConfigForRequestFrais = cache(async (): Promise<AdminConfig> => {
  const enTetes = await headers()
  const preview = parsePreviewParam(previewDeLaRequete(enTetes))
  const live = await getAdminConfig() // preview-cablage-exempt: l'aiguillage lui-meme, en variante LIVE pour les Route Handlers
  return preview ? fusionnerPreview(live, retirerClesInterdites(preview)) : live
})

/**
 * **« Cette requête porte-t-elle un preview ? »** — le prédicat que doit consulter TOUT
 * chemin dont la portée dépasse la requête. Relevé en revue adverse le 2026-09-03 : la porte
 * seule ne suffisait pas, et deux fuites réelles le prouvaient.
 *
 * ⛔ **La faute que ce prédicat existe pour fermer est À CHEVAL SUR DEUX MODULES, et c'est
 * pour cela qu'aucune des trois gardes ne la voyait.** Elle a deux formes, toutes deux
 * mesurées dans le dépôt :
 *
 * 1. **Le preview devient une CLÉ d'`unstable_cache`.** `region_ref` est prévisualisable
 *    (`adminSchemas.ts`) ; `getRegionRefCdSig()` lit la porte ; son résultat était passé en
 *    **argument** à `getCatalogueCached` (`api/especes/catalogue`), dont la clé inclut ses
 *    arguments, avec `revalidate` 24 h. C'est mot pour mot la variante que l'aiguillage
 *    ci-dessus qualifie de « pire » : un cache à cardinalité non bornée, une entrée par lien.
 *    La garde AC3 de BAS-0 ne pouvait pas le voir — elle cherche le mot « preview » **dans**
 *    l'appel `unstable_cache(…)`, et ici la valeur arrive par un helper, trois modules plus
 *    loin.
 * 2. **Le preview sort dans une réponse à CACHE PARTAGÉ.** Les routes agrégats servent
 *    `Cache-Control: s-maxage=86400` **et** `netlify-vary: query=type|code|…` — une liste qui
 *    ne contient PAS `preview`. Le CDN Netlify ne garde donc dans sa clé que les paramètres
 *    listés : `/api/choropleth-ui` et `/api/choropleth-ui?preview=…` **collapsent sur la même
 *    entrée**, et la configuration d'un visiteur est servie à tous les autres pendant 24 h.
 *    ⚠️ Cela invalide l'argument littéral de l'AC8 (« la seule clé qui discrimine, c'est
 *    l'URL, et elle diffère déjà ») : elle diffère pour le navigateur, pas pour ce CDN-là.
 *
 * ⚠️ **Ce prédicat dit « il y a un preview », PAS « le preview change quelque chose ».** Il
 * est délibérément grossier : un chemin partagé qui hésite doit s'écarter, pas raisonner.
 *
 * `cache()` React ⇒ mémoïsé par requête, jamais partagé. Aucun `catch` autour de `headers()`,
 * même raison que la porte (voir `estSignalDeRenduDynamique`).
 */
export const requetePorteUnPreview = cache(async (): Promise<boolean> => {
  const enTetes = await headers()
  const preview = parsePreviewParam(previewDeLaRequete(enTetes))
  return preview !== null && Object.keys(retirerClesInterdites(preview)).length > 0
})

/**
 * **« Cette requête portait un preview, et il a été REJETÉ ? »** — story BAS-4 (D7, AC8).
 *
 * ⛔ **Le signal est le REJET CONSTATÉ, jamais un numéro de version dans la charge.** Le
 * cadrage de BAS-0 annonçait « version dans la charge utile » ; c'est amendé, pour trois
 * raisons dans l'ordre de force :
 *
 * 1. **La rédaction actée affirmait, à l'indicatif, une cause que le code ne peut pas
 *    connaître** (« ce lien a été créé avec une version antérieure du back-office »). Dans le
 *    cas de loin le plus fréquent — une URL tronquée par un copier-coller, un `%` littéral —
 *    cette phrase est **fausse**, et un aveu qui se trompe de cause coûte un diagnostic. Le
 *    bandeau livré propose deux hypothèses au conditionnel et n'en tranche aucune.
 * 2. **Ce signal-ci est strictement plus large** : il couvre TOUS les modes d'échec muets
 *    consignés par le lot (clé inconnue ⇒ `.strict()` rejette EN BLOC, section incomplète,
 *    `%` littéral, base64 tronqué). Le numéro de version n'en couvre qu'un, et moins bien.
 * 3. **La version coûterait un champ `_v` dans un schéma `.strict()`**, dont
 *    `CLES_PREVISUALISABLES` est DÉRIVÉE — le producteur se mettrait donc à émettre `_v` comme
 *    s'il s'agissait d'une section. Une exception à écrire, à tester, à ne pas oublier.
 *
 * ⚠️ **Ce prédicat ferme un défaut réel et vivant** : aujourd'hui `/territoires?preview=AAAA`
 * rend un site **visuellement normal**, décore chaque lien, **coupe le préchargement pour toute
 * la session** (BAS-1bis, D10), et ne dit **rien**.
 *
 * ⚠️ **Inerte par CONSTRUCTION, pas par condition** : sans `SANDBOX_ADMIN_ENABLED`, le
 * middleware ne pose pas le header ⇒ ce prédicat est faux ⇒ le bandeau ne s'affiche jamais. Il
 * n'est donc volontairement **pas gaté** sur le flag côté rendu — c'est précisément sur une
 * instance de démonstration qu'un lien mort doit s'expliquer, et le gate vit déjà en amont.
 *
 * `cache()` React ⇒ mémoïsé par requête. ⛔ **Aucun `try/catch` autour de `headers()`**, même
 * raison que ses deux voisins : le `DynamicServerError` est un signal que Next attend de voir
 * remonter (cf. `estSignalDeRenduDynamique`).
 */
export const previewCourantRejete = cache(async (): Promise<boolean> => {
  const enTetes = await headers()
  const brut = previewDeLaRequete(enTetes)
  // Pas de preview du tout ⇒ rien à avouer. C'est le cas de 100 % des visiteurs de tous les
  // tenants, et il doit sortir avant toute autre considération.
  if (typeof brut !== 'string' || brut.length === 0) return false
  const preview = parsePreviewParam(brut)
  if (preview === null) return true
  // ⛔ **Le REJET ne se limite pas à l'échec de `parsePreviewParam`** (correctif de revue
  // adverse, 2026-09-04). Une charge peut être parfaitement parsable, passer `.strict()`, et
  // n'avoir AUCUN effet parce que l'aiguillage la vide ensuite (`retirerClesInterdites`) : c'est
  // le cas d'un `?preview=` ne portant que `site_access`, que le schéma accepte délibérément et
  // que la porte retire toujours. Le visiteur voyait alors un site normal, ses liens décorés,
  // son préchargement coupé pour toute la session — et rien ne lui était dit. C'est exactement
  // le mode d'échec muet que ce prédicat existe pour fermer, arrivé par l'autre porte.
  // ⚠️ Le prédicat de la ligne suivante est celui de `requetePorteUnPreview` ci-dessus, à
  // dessein : deux prédicats voisins qui ne s'accordent pas sur « ce preview a-t-il un effet ? »
  // sont la divergence la moins visible qui soit.
  const clesEmises = Object.keys(preview).length
  // ⚠️ Une charge VIDE (`{}`) n'est pas un rejet, c'est un no-op : le visiteur n'a rien demandé,
  // et le producteur n'émet jamais cette forme (`retenues.length === 0` ⇒ aucun lien). L'avouer
  // ferait rougir un bandeau devant un lien qui ne prétendait rien.
  if (clesEmises === 0) return false
  return Object.keys(retirerClesInterdites(preview)).length === 0
})

/**
 * **Les mondes prévisualisés par la requête** — story `backlog-admin-04a` (AC2).
 *
 * `app_mode` et `default_world` ne sont pas dans `PUBLIC_CONFIG_KEYS` : la configuration de la
 * porte ne les porte donc jamais depuis la base, et un appelant qui les y chercherait mêlerait deux
 * questions. Cet accesseur ne répond qu'à « que prévisualise ce lien ? » ; la résolution complète
 * (environnement > preview > base > défaut) appartient à `getAppMode` / `getDefaultWorld`, qui
 * reçoivent ces valeurs EN ARGUMENT.
 *
 * ⛔ Pourquoi un accesseur ici et pas une lecture du header dans `appMode.ts` : ce module-là porte
 * deux caches de MODULE, partagés par tous les visiteurs du process (garde AC5ter de
 * `previewCablage.test.ts`). Ce module-ci n'en porte aucun, et `cache()` de React est par requête.
 *
 * Même aiguillage que la porte : `parsePreviewParam` (rejet en bloc ⇒ rien), puis
 * `retirerClesInterdites`. Aucune lecture base. Aucun `try/catch` autour de `headers()`, même
 * raison que ses voisins (cf. `estSignalDeRenduDynamique`).
 */
export const getMondesPrevisualises = cache(
  async (): Promise<{ appMode: AppMode | null; defaultWorld: Monde | null }> => {
    const enTetes = await headers()
    const brut = parsePreviewParam(previewDeLaRequete(enTetes))
    if (brut === null) return { appMode: null, defaultWorld: null }
    // `parsePreviewParam` est typé sur `AdminConfig`, qui ne déclare pas ces deux clés server-only ;
    // la valeur, elle, sort de `previewAdminConfigSchema` et porte bien leur forme validée.
    const preview = retirerClesInterdites(brut) as PreviewAdminConfig
    const mode = preview.app_mode?.mode
    const monde = preview.default_world?.world
    return {
      appMode: isAppMode(mode) ? mode : null,
      defaultWorld: isMonde(monde) ? monde : null,
    }
  }
)

/**
 * **Le périmètre de règnes prévisualisé par la requête** — story `backlog-admin-04b` (AC2, AC6).
 *
 * `perimetre_regnes` n'est pas dans `PUBLIC_CONFIG_KEYS` : la porte ne la porte jamais depuis la
 * base. Cet accesseur ne répond qu'à « que prévisualise ce lien ? » ; la résolution (preview >
 * base > défaut) appartient à `getPerimetreRegnes`, qui reçoit la valeur EN ARGUMENT. Même raison
 * que `getMondesPrevisualises` : `perimetreRegnes.ts` porte un cache de MODULE, celui-ci aucun.
 *
 * Rend `null` quand le lien ne porte pas la clé (ou qu'il est rejeté en bloc), la valeur validée
 * sinon, `{ regnes: [] }` compris (le prospect a demandé la base entière). Aucune lecture base.
 * Aucun `try/catch` autour de `headers()` (cf. `estSignalDeRenduDynamique`).
 *
 * ⚠️ Appelé par chaque route et chaque service qui filtre par règne : une route qui le lit sert
 * aussi `private, no-store` sous preview (`entetesSelonPreview`, garde `previewCacheCablage`).
 */
export const getPerimetrePrevisualise = cache(async (): Promise<PerimetreRegnes | null> => {
  const enTetes = await headers()
  const brut = parsePreviewParam(previewDeLaRequete(enTetes))
  if (brut === null) return null
  // Même raison que `getMondesPrevisualises` : `AdminConfig` ne déclare pas cette clé server-only,
  // la valeur sort de `previewAdminConfigSchema` et porte bien sa forme validée.
  const preview = retirerClesInterdites(brut) as PreviewAdminConfig
  return preview.perimetre_regnes ?? null
})

/**
 * **Les zones montrées autour du territoire prévisualisées par la requête**, story
 * `backlog-territoires-6` (D6-5). Même porte que `getPerimetrePrevisualise` : `seuil_emprise` est
 * server-only, la résolution (preview > base > défaut) appartient à `getSeuilEmprise`, qui reçoit
 * la valeur EN ARGUMENT, jamais par une lecture de l'en-tête sous son cache de module.
 *
 * ⚠️ Appelé par la page d'accueil et les routes de l'accueil : une route qui le lit sert aussi
 * `private, no-store` sous preview (`entetesSelonPreview`, garde `previewCacheCablage`).
 */
export const getSeuilEmprisePrevisualise = cache(async (): Promise<PreviewAdminConfig['seuil_emprise'] | null> => {
  const enTetes = await headers()
  const brut = parsePreviewParam(previewDeLaRequete(enTetes))
  if (brut === null) return null
  const preview = retirerClesInterdites(brut) as PreviewAdminConfig
  return preview.seuil_emprise ?? null
})
