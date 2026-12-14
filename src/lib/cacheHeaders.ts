// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/** Paramètres de la clé CDN des agrégats (`CACHE_AGGREGATES`, `CACHE_AGGREGATES_LIMITE`). */
const VARY_AGREGATS = 'type|code|group2|ordre|famille|cd_ref|metric|level|rang|valeur|sse|accueil|se'

/**
 * Headers HTTP de cache pour les routes API servant des données agrégées issues
 * des vues matérialisées. Ces données changent uniquement lors du REFRESH MATERIALIZED
 * VIEW (typiquement quotidien ou hebdomadaire), donc un cache aggressif est sûr.
 *
 * - max-age=86400                   : cache navigateur 24 h
 * - s-maxage=86400                  : cache CDN (Netlify edge) 24 h
 * - stale-while-revalidate=604800   : servir stale pendant 7 j pendant la revalidation
 *
 * `public` : data publique (pas de PII), partageable sur le CDN — légitime depuis
 * que les agrégats sont précalculés via VMs `home_global_stats` /
 * `territoire_stats_summary` rafraîchies en nocturne (story
 * backlog-perf-home-precompute-aggregates 2026-05-07). Avant cette story, le
 * header était `private, max-age=300` car les agrégats étaient calculés à la
 * volée sur la VM grain fin → cache CDN inutile.
 *
 * ⚠️ `max-age` aligné sur `s-maxage` depuis la story
 * backlog-fiches-cache-24h-dedup-catalogue (2026-08-27) : un `max-age=3600` (1 h)
 * navigateur contre un `s-maxage=86400` (24 h) CDN forçait toute réouverture
 * d'une fiche taxon/espèce après plus d'1 h à retélécharger l'intégralité des
 * ~48 endpoints agrégés — mesuré en trace DevTools réelle (5,1 Mo/fiche) sur
 * une instance Coolify en service, qui n'a pas de CDN Netlify
 * (donc pas de `s-maxage` opérant, seul `max-age` navigateur comptait). Le
 * `stale-while-revalidate=604800` tolérait déjà 7 j de staleness ; passer le
 * navigateur à 24 h n'est donc pas un changement de contrat de fraîcheur, juste
 * de fréquence de re-fetch.
 *
 * ⚠️ **EXCEPTION — `CACHE_AGGREGATES_ADMIN` ci-dessous garde `max-age=3600`.** Le
 * raisonnement « ces données ne changent qu'au REFRESH » est vrai des agrégats de VM et
 * faux des routes qui servent un réglage `admin_config` : celles-là changent au clic d'un
 * admin. Ne pas « harmoniser » les deux constantes.
 *
 * `netlify-vary` : indique au CDN Netlify d'inclure ces paramètres dans la clé
 * de cache. Sans cela, Netlify sert la même entrée CDN pour ?type=com et ?type=znieff
 * (bug prod : toutes les pages territoire affichaient des données communes).
 */
export const CACHE_AGGREGATES: Record<string, string> = {
  'Cache-Control': 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800',
  // ⚠️ `rang|valeur` = contrat 1D du choroplèthe (story backlog-choropleth-b). Leur ABSENCE
  // ici a produit, sur le tenant INTERREG (Netlify), une carte filtrée peinte avec les
  // chiffres d'un AUTRE filtre pendant 24 h : mesuré le 2026-09-14, `?rang=classe&valeur=
  // Amphibia` renvoyait 776 obs/91 esp sur `59004` là où l'origine en rend 13/6. Le
  // quadruplet legacy (`group2|ordre|famille|cd_ref`) était listé, le contrat qui l'a
  // remplacé ne l'a jamais été : un `netlify-vary` ne suit pas un changement de contrat
  // tout seul. Garde : `src/lib/__tests__/cacheVaryCablage.test.ts`.
  // ⚠️ `sse` = périmètre de la fiche espèce (story `backlog-fiche-espece-perimetre-sous-especes`) :
  // `territoires`, `journalier`, `observations` et `obs-distinctes` servent le GROUPE espèce +
  // sous-espèces sous `sse=1`. Absent de la clé, le CDN servirait la variante de l'autre périmètre.
  // ⚠️ `accueil|se` = zones montrées par l'accueil (story `backlog-territoires-6`, D6-7) : la liste
  // de l'accueil passe `?accueil=1&se=<empreinte du réglage>` ; sans eux dans la clé, la liste
  // filtrée et la liste entière (choroplèthe, fiche, comparaison) partageraient une entrée, et un
  // seuil enregistré n'atteindrait l'accueil qu'au bout de 24 h.
  // ⚠️ `limit` n'y est plus (story backlog-revue-demo, AC6, constat B2-A-03) : listé sans être lu
  // par les routes territoire, il fabriquait une clé CDN par valeur arbitraire. La seule route qui
  // le lit porte `CACHE_AGGREGATES_LIMITE`.
  'netlify-vary': `query=${VARY_AGREGATS}`,
}

/**
 * `CACHE_AGGREGATES` plus `limit`, pour la seule route qui le lit (observations brutes d'une
 * espèce, `/api/especes/[cd_ref]/observations`) : sans lui dans la clé, deux `limit` partageraient
 * une entrée CDN.
 */
export const CACHE_AGGREGATES_LIMITE: Record<string, string> = {
  ...CACHE_AGGREGATES,
  'netlify-vary': `query=${VARY_AGREGATS}|limit`,
}

/**
 * Headers pour données géométriques : la boîte et le point d'une zone (`/api/territoires/bbox/`).
 * Les géométries sont quasi statiques, elles changent seulement si un découpage administratif
 * évolue. `type|code` : les seuls paramètres que la route lit. `detail`, `accueil` et `se`, lus par
 * les routes GeoJSON des contours, sont partis avec elles (story `backlog-contours-7-retrait`, D7-8).
 */
export const CACHE_GEOMETRIES: Record<string, string> = {
  'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
  'netlify-vary': 'query=type|code',
}

/**
 * Headers des tuiles de contours et de leur table (story `backlog-contours-3-route-tuiles`, D3-6) :
 * `/api/territoires/tuiles/{z}/{x}/{y}/` et `/api/territoires/tuiles/table/`.
 *
 * ⛔ **`immutable` un an : un engagement que seule la version `v` rend tenable.** `v` décrit la VM
 * servie (bascule servie + `oid` de `contours_paliers`, `versionTuiles()`). Une réponse dont le
 * contenu n'est pas exactement décrit par son URL (`v` absent ou périmé, aperçu, empreinte `se` en
 * retard, `zv` en désaccord) sort par `entetesSelonPreview(CACHE_TUILES, true)`, jamais sous cette
 * constante : sinon une carte fausse est figée un an dans le navigateur et sur le CDN.
 *
 * ⚠️ `accueil|se|zv` sont lus par les helpers de filtre (`filtreAccueilDeRequete`,
 * `zonesVidesDeRequete`) par `params.get(…)`, invisible à `cacheVaryCablage.test.ts` : la garde ne
 * les ajouterait pas, ils sont écrits ici à la main. C'est ce trou qui laissait `zv` hors de
 * `CACHE_GEOMETRIES` (constat du cadrage §6, clos par le retrait des routes GeoJSON, story
 * `backlog-contours-7-retrait`). z, x, y sont dans le chemin.
 */
export const CACHE_TUILES: Record<string, string> = {
  'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable',
  'netlify-vary': 'query=type|v|accueil|se|zv',
}

/**
 * Headers de la table des zones des tuiles (`/api/territoires/tuiles/table/`) : ceux de
 * `CACHE_TUILES`, plus `code` (story `backlog-contours-5-autres-surfaces`, D5-2). La table rend une
 * seule zone sous `?code=` (la page territoire, l'image d'export) : sans `code` dans la clé, le CDN
 * servirait la table complète à une page, ou la zone d'une page à la carte d'accueil.
 * ⚠️ `CACHE_TUILES` ne le porte pas : la tuile ne lit pas `code`, et `netlify-vary` ne liste que des
 * paramètres lus.
 */
export const CACHE_TABLE_CONTOURS: Record<string, string> = {
  ...CACHE_TUILES,
  // En littéral : la garde `cacheVaryCablage.test.ts` ne lit que la forme `'query=…'`.
  'netlify-vary': 'query=type|v|accueil|se|zv|code',
}

/**
 * ⛔ **Le vocabulaire UNIQUE des axes de filtre d'une fiche**, partagé par les deux régimes
 * de cache fiche (`_GEO` et `_STATS`). Toute URL de route fiche se distingue par ces
 * paramètres et par eux seuls : ils sont donc, ensemble, la clé de cache CDN.
 *
 * ⚠️ **Pourquoi UNE liste et non deux.** `_GEO` (17-6) et `_STATS` (17-7) portaient chacune
 * la leur, chacune juste le jour de son écriture. `serializeStatsFilters` émet pourtant
 * **cinq axes de plus** que le temporel (`liste_rouge`, `statut_regl`, `taxo`, `taxo_col`,
 * `groupe`) et les routes `stats`/`statuts` les **honorent** — `resolveStatutFilterCdRefs`,
 * et l'ETag les intègre déjà. Seule la clé CDN les ignorait : deux filtres Liste rouge
 * différents collapsaient sur une entrée servie 24 h, et le CDN répondait sans jamais
 * consulter cet ETag pourtant correct. Deux listes qui doivent dire la même chose finissent
 * par diverger, et la divergence est MUETTE (mesurée le 2026-09-14 sur le tenant INTERREG).
 *
 * ⚠️ **Y figurent aussi des axes que certaines routes parsent sans les honorer** (les mailles
 * appliquent l'intersection LR/statut côté client depuis 18-37, via `cd_refs`). C'est
 * délibéré et **gratuit** : un paramètre que le client n'émet pas vers une route n'y crée
 * aucune clé. Le jour où l'axe repasse serveur, la clé est déjà juste. L'inverse — un axe
 * honoré absent de la liste — sert une donnée FAUSSE.
 *
 * ⛔ Un axe ajouté à `geoFilterParams.ts` doit être ajouté ICI. C'est vérifié, pas espéré :
 * `src/lib/__tests__/cacheVaryCablage.test.ts` compare cette liste aux paramètres réellement
 * lus par chaque route, **helpers compris**.
 */
// ⚠️ `sse` (story `backlog-fiche-espece-perimetre-sous-especes`) : périmètre de la fiche espèce,
// émis par `serializeGeoFilters` donc par la carte, les stats et le lien de partage.
const VARY_FILTRES_FICHE =
  'mois|annee_min|annee_max|annees|lieu|type_lieu|liste_rouge|statut_regl|taxo|taxo_col|groupe|cd_refs|sse'

/**
 * Headers pour les routes GeoJSON fiche filtrables par re-fetch serveur (story 17-6 :
 * mailles + points, espèce + taxon supra). Mêmes durées de cache que `CACHE_AGGREGATES`,
 * mais le `netlify-vary` **doit** lister tous les axes de filtre — sans eux, Netlify
 * collapse `?mois=5` et `?mois=6` (et l'URL nue) sur la MÊME entrée CDN et sert des données
 * filtrées erronées. C'est exactement le bug prod documenté sur `CACHE_AGGREGATES`
 * (`?type=com` vs `?type=znieff`) : la clé CDN doit inclure ce qui fait varier la réponse.
 * ⚠️ Depuis le 2026-09-14 la liste est `VARY_FILTRES_FICHE` (ci-dessus), commune aux deux
 * régimes fiche : `cd_refs` (18-37) y manquait, donc deux sélections croisées différentes
 * collapsaient sur une même carte de mailles.
 */
export const CACHE_AGGREGATES_GEO: Record<string, string> = {
  ...CACHE_AGGREGATES,
  'netlify-vary': `query=${VARY_FILTRES_FICHE}`,
}

/**
 * Headers pour les routes GeoJSON **du monde TERRITOIRE filtrables par re-fetch serveur**
 * (story `backlog-perf-carte-mailles-territoire`, B12b : `/api/territoires/mailles`).
 *
 * ⛔ **C'est une constante NOUVELLE, et reprendre `CACHE_AGGREGATES_GEO` aurait été un bug de
 * production.** Le `netlify-vary` de `_GEO` est celui de la **fiche** : il nomme les axes de
 * filtre et **ne contient ni `type` ni `code`** — parce qu'une route de fiche porte son
 * identifiant dans le CHEMIN (`/api/especes/{cd_ref}/mailles`), jamais dans la query. Une route
 * territoire, elle, porte `?type=pnr&code=FR8000057` : servie sous `_GEO`, **toutes les zones
 * collapseraient sur une seule entrée CDN**, et le CDN rendrait la carte d'un parc pour un
 * autre, pendant 24 h. C'est la même famille de faute que les trois occurrences déjà
 * documentées plus haut, avec le même symptôme — une donnée fausse présentée comme vraie.
 *
 * ⛔ **Et reprendre `CACHE_AGGREGATES` aurait été l'erreur SYMÉTRIQUE** : elle porte `type|code`
 * mais aucun axe de filtre, donc `?mois=5` et l'URL nue collapseraient. La route lit les deux
 * familles ; sa clé de cache doit donc les réunir, et c'est tout ce que fait cette constante.
 *
 * ⚠️ Elle réutilise `VARY_FILTRES_FICHE` plutôt que d'en recopier les axes : c'est le même
 * vocabulaire de filtre, servi par le même parseur (`parseGeoFilterParams`) et le même canal
 * `cd_refs` (18-37). Deux listes qui doivent dire la même chose finissent par diverger, et la
 * divergence est **muette**. Le juge automatique reste `cacheVaryCablage.test.ts`, qui compare
 * cette liste aux paramètres **réellement lus** par la route, helpers compris.
 */
export const CACHE_TERRITOIRE_GEO: Record<string, string> = {
  ...CACHE_AGGREGATES,
  // ⚠️ `dates` est l'axe PROPRE au territoire (paires `YYYY-MM` du filtre calendrier) : il
  // n'existe pas côté fiche, donc il s'ajoute ici et non dans `VARY_FILTRES_FICHE`. Oublié, il
  // ferait collapser deux sélections de calendrier différentes sur une seule entrée CDN.
  'netlify-vary': `query=type|code|dates|${VARY_FILTRES_FICHE}`,
}

/**
 * Headers pour les routes **stats** fiche filtrables par re-fetch serveur (story 17-7 :
 * `/stats` espèce + taxon, `/statuts` taxon). Le re-fetch stats honore l'axe LIEU (gratuit
 * en stats, D-STATS.1) **et** les cinq axes statut/taxonomie de `serializeStatsFilters` —
 * sans ces dimensions de clé CDN, Netlify collapserait `?lieu=80021&type_lieu=com` (ou
 * `?liste_rouge=CR`) et l'URL nue sur la MÊME entrée : données filtrées erronées, bug prod
 * documenté sur `CACHE_AGGREGATES`.
 *
 * ⚠️ **Même `netlify-vary` que `_GEO` depuis le 2026-09-14** (`VARY_FILTRES_FICHE`). Les deux
 * constantes restent distinctes parce que leurs call-sites le sont, mais leur clé de cache
 * ne se décide plus à deux endroits : c'est l'écart entre les deux listes qui était le bug.
 */
export const CACHE_AGGREGATES_STATS: Record<string, string> = {
  ...CACHE_AGGREGATES,
  'netlify-vary': `query=${VARY_FILTRES_FICHE}`,
}

/**
 * Headers du **champ de suggestions taxonomiques** du choroplèthe
 * (`/api/choropleth/suggestions`). Régime `CACHE_AGGREGATES` (les suggestions dérivent d'une
 * VM, elles ne bougent qu'au REFRESH), mais une clé de cache **à elle** : `type|q|parent`.
 *
 * ⛔ **Sans `q` ni `parent` dans la clé, la route entière est inerte derrière un CDN.** Ses
 * trois modes partagent une seule URL de base : découverte (`type` seul, tirée au FOCUS, donc
 * la PREMIÈRE mise en cache), recherche (`q`) et descente (`parent`). Tous trois collapsaient
 * sur l'entrée de la découverte, servie 24 h — mesuré en production le 2026-09-14 sur le
 * tenant INTERREG : `?type=com&q=lari` renvoyait la liste des GROUPES
 * (`cache-status: "Netlify Durable"; hit; ttl=86083`) et `?parent=classe:Aves` aussi. Le champ
 * paraissait cassé, la base et le code étaient sains, et l'instance Coolify de développement
 * (`netlify-vary` inerte, clé = query entière) fonctionnait parfaitement.
 *
 * ⚠️ **`q` est une chaîne libre, donc une clé de cardinalité ouverte.** C'est assumé et borné
 * en pratique : le champ n'interroge qu'à partir de 2 caractères, la réponse pèse ~1 Ko, et
 * l'alternative (ne pas cacher la recherche) ferait toucher l'origine à chaque frappe sur un
 * pool à `max: 5`. ⛔ Ce raisonnement ne se transpose PAS à `preview` (charge base64 jusqu'à
 * 6 000 caractères, une clé par lien partagé) : voir `CACHE_PREVIEW_PRIVE`.
 */
export const CACHE_SUGGESTIONS: Record<string, string> = {
  ...CACHE_AGGREGATES,
  'netlify-vary': 'query=type|q|parent',
}

/**
 * Headers pour les routes dont la réponse est **gouvernée par un réglage `admin_config`
 * appliqué EN AVAL du cache serveur** — la composition du panneau « Couches »
 * (`/api/choropleth-ui`) et le catalogue `/especes`, filtré par `perimetre_regnes` après
 * `unstable_cache` et invalidé par `revalidateTag(CATALOGUE_CACHE_TAG)`.
 *
 * ⚠️ **`max-age` DÉLIBÉRÉMENT LAISSÉ À 1 h ICI** — c'est la seule différence avec
 * `CACHE_AGGREGATES`, et elle n'est pas un oubli d'alignement. La story
 * `backlog-fiches-cache-24h-dedup-catalogue` a porté le `max-age` navigateur à 24 h sur la
 * foi d'un raisonnement vrai des **agrégats de VM** (« ne changent qu'au REFRESH ») et
 * FAUX de ces deux routes-ci : leur contenu change **au clic d'un admin**. Le porter à 24 h
 * ici transforme le réglage en no-op visible nulle part — POST 200, toast vert, ligne
 * écrite en base, et le visiteur (l'admin le premier) continue de voir l'état d'avant
 * pendant une journée. Échec **muet** de bout en bout, même famille qu'`APP_DEFAULT_WORLD`.
 *
 * ⛔ Le coût du 24 h n'est pas non plus payé par un gain : `/api/choropleth-ui` pèse ~1 Ko
 * et n'apparaît dans aucune des traces DevTools qui ont motivé la story (5,1 Mo portés par
 * les fiches taxon), et le sur-fetch du catalogue est traité par le dédoublonnage
 * module-level de `useCatalogueEspeces`, pas par la durée de cache.
 *
 * ⚠️ Ce que ce header ne prétend PAS résoudre : `s-maxage=86400` (hérité) reste opérant sur
 * un tenant derrière CDN Netlify, que `revalidateTag` ne purge pas — angle mort ANTÉRIEUR à
 * cette constante, consigné au travail différé. Ne pas lire ce commentaire comme « le
 * réglage admin est immédiat partout ».
 */
export const CACHE_AGGREGATES_ADMIN: Record<string, string> = {
  ...CACHE_AGGREGATES,
  'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
}

/**
 * ETag déterministe pour les datasets issus des vues matérialisées (story 17-2,
 * route `observations-filtrables`).
 *
 * Les matviews n'ayant **pas de timestamp de refresh natif** requêtable simplement
 * (et `pg_stat_user_tables.last_refresh` n'est pas fiable cross-instance), on
 * dérive un **proxy déterministe** : un hash court des parties identifiant le
 * périmètre + des agrégats qui **bougent au REFRESH** (`nb_obs`, `an_min`,
 * `an_max`) et **restent stables entre** deux refresh. Calculable depuis la garde
 * `nb_obs` déjà requêtée → un `If-None-Match` correspondant permet de répondre
 * **304** sans matérialiser le gros dataset. Boring technology : pas de Redis,
 * pas de dépendance à `pg_stat_*`.
 *
 * FNV-1a 32 bits → base36 (court, stable, sans dépendance crypto). ETag **faible**
 * (`W/"…"`) : le contenu est sémantiquement équivalent tant que le proxy ne change
 * pas, mais l'octet-à-octet n'est pas garanti (ordre de lignes, espaces JSON).
 */
export function buildAggregateETag(parts: ReadonlyArray<string | number | null>): string {
  const input = parts.map((p) => (p === null ? '∅' : String(p))).join('|')
  let hash = 0x811c9dc5 // offset basis FNV-1a 32 bits
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    // multiplication FNV prime (16777619) en arithmétique 32 bits non signée
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return `W/"${hash.toString(36)}"`
}

/**
 * ⛔ **Le seul régime de cache admissible sur une réponse PRÉVISUALISÉE** — story
 * `backlog-bac-a-sable-admin-1-surfaces` (BAS-1), correctif de revue adverse du 2026-09-03.
 *
 * Le raisonnement de l'AC8 (« pas de `Vary`, la seule clé qui discrimine c'est l'URL, et elle
 * diffère déjà ») est vrai du navigateur et **faux du CDN Netlify** : toutes les constantes
 * ci-dessus portent `netlify-vary: query=type|code|…`, une liste **fermée** où `preview`
 * n'apparaît pas. Netlify ne garde donc dans sa clé que les paramètres listés, et
 * `/api/choropleth-ui` et `/api/choropleth-ui?preview=<b64>` **collapsent sur la même entrée**.
 * Avec `s-maxage=86400`, la configuration d'un visiteur est servie à tous les autres pendant
 * 24 h — sans erreur, sans trace, et avec les trois gardes de BAS-1 au vert.
 *
 * ⚠️ **Ajouter `preview` au `netlify-vary` serait le geste réflexe et il est PIRE** : il rend
 * la fuite impossible, mais au prix d'une clé de cache par lien partagé — la cardinalité non
 * bornée que l'aiguillage (`adminConfigEffective.ts`) écarte explicitement. Une réponse
 * prévisualisée est servie à UN visiteur : elle n'a rien à faire dans un cache partagé,
 * quelle que soit sa clé.
 */
export const CACHE_PREVIEW_PRIVE: Record<string, string> = {
  'Cache-Control': 'private, no-store, max-age=0, must-revalidate',
}

/**
 * Choisit le régime de cache d'une route selon que la requête porte un preview.
 *
 * ⚠️ **Une fonction, pas un `...spread` conditionnel recopié route par route** : cinq
 * call-sites qui écrivent chacun leur ternaire divergent en silence, et l'oubli du cinquième
 * ne casse rien de visible — il rouvre juste la fuite sur une route. Le prédicat est
 * `requetePorteUnPreview()` (`@/lib/adminConfigEffective`), jamais une relecture du header.
 */
export function entetesSelonPreview(
  base: Record<string, string>,
  enPreview: boolean
): Record<string, string> {
  return enPreview ? { ...CACHE_PREVIEW_PRIVE } : base
}
