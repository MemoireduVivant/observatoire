# Concordance : comparer deux surfaces qui répondent à la même question

> Chantier C, lot 0 : story `backlog-concordance-0-harnais`, cadrage `backlog-comptage-especes-2026-cadrage`.

## Pourquoi ce dispositif existe

Les gardes statiques testent du câblage, les tests de rendu testent des composants, l'E2E tourne sans base. **Aucun test de la suite ne regarde un nombre produit par la donnée réelle** : elle peut être entièrement verte pendant que chaque chiffre affiché est faux. Elle l'a été.

Les défauts qui ont fondé le chantier avaient tous la même forme : **deux surfaces répondent à la même question avec deux nombres différents et rien ne les compare.** `/especes` disait 6 359 597 observations quand `/territoires` disait 5 040 485. La page rendait 11 340 cards sous un compteur de 9 555 espèces (sur une instance en service). Le seul détecteur qui ait fonctionné en quatre mois était un humain qui comptait des cards dans un navigateur.

Une **paire** pose une question en français à deux surfaces du produit et compare leurs réponses sur la base réelle.

## Ce que la sonde garde, et ce qu'elle ne garde pas

| Garde | Ne garde pas |
|---|---|
| La concordance, sur la donnée réelle d'une instance, de deux surfaces qui répondent à la même question | Le code : c'est la CI qui le garde (`npm run test`, gardes statiques) |
| Des chiffres servis par le **code livré** (routes HTTP du serveur visé) | La justesse absolue d'un chiffre : deux surfaces fausses de la même façon concordent |
| La fin d'un refresh et une démonstration | Un déploiement de code : elle ne tourne pas en CI, faute de base |

> **La CI garde le code, la sonde garde la donnée.**

⛔ La sonde n'entre **jamais** dans `/api/health` : Coolify redémarre le conteneur quand le health-check échoue. Une paire rouge veut dire « un chiffre est faux », pas « le service est mort ».

## Lancer la sonde

```bash
npm run concordance                                  # serveur http://localhost:3000, base de .env.local
npm run concordance -- --base-url https://…          # un autre serveur (le code qu'on vérifie)
npm run concordance -- --cache-revalide              # atteste que le cache du catalogue a été revalidé
npm run concordance -- --json <répertoire>           # archive le rapport en JSON horodaté
npm run concordance -- --rejeu <releve.json>         # rejoue les paires sur un relevé archivé
```

- La base est lue par un **pool dédié** (`max: 2`, `jit=off`, `statement_timeout` de 30 s, transactions en lecture seule), réglé par le paquet de démarrage libpq. Le pool applicatif (`src/lib/db.ts`, `max: 5`) n'est jamais importé.
- Les routes sont lues **à l'origine** : viser le serveur Next lui-même (local via le tunnel, ou l'application de l'instance), pas un CDN.
- **Code de sortie** : `0` tout vert (ou non applicable), `1` au moins un ROUGE, `2` aucun rouge mais au moins un INDÉTERMINÉ (rien n'est prouvé, relancer), `3` arrêt avant tout verdict (registre invalide ou vide, argument inconnu ou sans valeur, relevé illisible, exception imprévue). ⛔ Une panne n'est **jamais** un `1` : la connexion qui tient le verrou porte son propre écouteur d'erreur et un verrou perdu en cours de mesure rend toutes les paires INDÉTERMINÉES.
- ⚠️ **La base de `.env.local` et le serveur de `--base-url` doivent être la même instance.** Le verrou et l'applicabilité se lisent sur la base, les chiffres sur le serveur ; rien ne vérifie encore qu'ils se correspondent.

### Le cache du catalogue

La card de `/especes` est servie derrière un `unstable_cache` de 24 h (tag `especes-catalogue`). Sa clé est faite des arguments de la fonction mise en cache : **un `?t=…` dans l'URL ne contourne rien**. Une paire qui compare la card à une surface directe mesurerait l'âge du cache.

Règle : sans `--cache-revalide`, une divergence entre un côté lu à travers un cache et un côté direct est **INDÉTERMINÉE**, avec l'écart cité. Pour qu'elle puisse être ROUGE :

- sur une instance : `POST /api/admin/revalidate-catalogue` (session admin), puis `--cache-revalide` ;
- en local : vider `.next/cache/fetch-cache`, redémarrer le serveur, puis `--cache-revalide` ;
- ⛔ sur l'instance de démonstration en bac à sable (`SANDBOX_ADMIN_ENABLED`), l'invalidation est impossible (`403 sandbox_lecture_seule` au middleware) : y attendre la fenêtre de 24 h après le refresh.

Deux côtés lus dans le **même** instantané du feed (compteur de l'arbre et nombre de cards) ne sont pas concernés : l'âge du cache ne peut pas les séparer.

## Les quatre états

| État | Quand | Ce qu'il fait |
|---|---|---|
| **VERT** | les deux côtés concordent, point par point | rien |
| **ROUGE** | ils divergent | signale et nomme le premier point divergent (numéro, clé, valeur A, valeur B) |
| **NON APPLICABLE** | précondition absente, raison nommée : relation absente, type de territoire inconnu | rapporte, n'alerte pas |
| **INDÉTERMINÉ** | verrou non obtenu ou perdu, délai dépassé, route en 5xx ou en 4xx autre que 404, vue créée mais jamais peuplée, budget de lignes dépassé, lecture cachée non attestée, aucun point mesuré | rapporte, n'alerte pas |

⛔ **Un indéterminé classé rouge apprend à ne plus croire le rouge.** Le dispositif tolère les faux négatifs et refuse les faux positifs : dans le doute, INDÉTERMINÉ.

⚠️ NON APPLICABLE est une propriété **stable** de l'instance. INDÉTERMINÉ est une propriété de l'**instant**. Une paire qui bascule trois fois de suite de VERT à INDÉTERMINÉ est un signal. Une vue **jamais peuplée** est INDÉTERMINÉE, pas NON APPLICABLE : c'est l'état exact d'un refresh qui a échoué après son `DROP + CREATE` et un code `0` le déclarerait terminé. ⚠️ Après un refresh, une paire VERTE la veille et NON APPLICABLE aujourd'hui veut dire qu'une relation a **disparu** : le code `0` ne le dit pas, le rapport si.

L'applicabilité est **calculée** à chaque run (présence réelle des relations dans `pg_class`, `getTerritoireConfig`, périmètre de règnes du tenant) : aucune liste d'instances, ajouter une instance coûte zéro configuration.

## Le verrou consultatif

La sonde prend `pg_try_advisory_lock` avant toute mesure, sur la clé `CLE_VERROU_DONNEES`, définie une fois dans le module du verrou de la sonde. `refresh_all_web_mv.sql` et `add_indexes.sql` prennent la même clé en `pg_advisory_lock` (ils attendent). Verrou non obtenu : toutes les paires sont INDÉTERMINÉES, jamais une attente, jamais un rouge.

⚠️ **Le verrou ne couvre que ces deux scripts.** Un refresh d'une seule VM, un `create_web_mv_*.sql` ou un refresh de `mdv-pipeline` ne le prennent pas : lancer la sonde pendant l'un d'eux peut rendre un rouge transitoire. La sonde le tient pendant toute sa mesure, soit quelques minutes au plus sur un serveur lent (délai HTTP de 60 s par appel) : le refresh attend d'autant.

⚠️ Les deux scripts SQL portent une **copie** littérale de la clé : sur les instances ils sont passés par l'entrée standard (guide d'installation) et un `\ir` vers un fichier commun s'y résoudrait par rapport au répertoire courant. La copie est tenue égale à la source par `scripts/concordance/__tests__/verrou.test.ts`.

## Les paires

| | Question | Côté A | Côté B |
|---|---|---|---|
| **P1** | Combien d'observations pour cette espèce ? | card de `/especes` (`/api/especes/catalogue/`, lecture cachée) | KPI de la fiche espèce (`/api/especes/[cd_ref]/stats/`) |
| **P2** | Combien d'espèces sur cette commune ? | carte d'accueil (`/api/communes/stats/`) | liste des communes (`/api/territoires/stats/?type=com`) |
| **P3** | Combien d'espèces sous ce taxon ? | compteur de la fiche taxon et compteur du nœud de l'arbre de `/especes` (`deriveTaxonKpi`) | liste de la fiche taxon comptée par `cleEspece` et nombre de cards sous le nœud (`facetCatalogue` puis `filterAndSortCatalogue`) |

P3 porte **deux surfaces** (décision du projet du 2026-09-29) : sur l'arbre, le compteur est déjà `cleEspece` sur les lignes du feed, donc compter les cards par espèce recalculerait le compteur. C'est le nombre de cards que le visiteur voit. ⛔ Les cards se comptent par la **chaîne d'affichage livrée**, jamais par les lignes du feed : le chantier B garde les non-espèces dans le feed et les retire de la liste. Le cas `classe = ''` est **toujours** échantillonné, là où il vit : depuis la compaction des rangs (`175bf8bc`), l'arbre ne rend plus de nœud « Classe non renseignée » et accroche ces espèces au rang renseigné le plus proche. P3 mesure ce nœud-là.

Les échantillons sont calculés sur le feed servi (les plus fournis, les sous-espèces avec leur espèce parente, un taxon qui n'est pas une espèce), jamais sur des `cd_ref` écrits en dur.

## Admettre une nouvelle paire

Dans cet ordre :

1. **Une fixture prouve-t-elle la paire ?** Si oui, elle descend dans vitest, tourne en CI, bloque un déploiement et la question est close. Elle n'entre pas ici.
2. Sinon, elle entre dans `scripts/concordance/paires/`. **Le registre est le répertoire** : un fichier par paire, export par défaut, aucune liste à mettre à jour.

Le fichier de paire porte et le lanceur refuse au démarrage une paire qui ne les porte pas :

- **la question en français, en première ligne du fichier** (`// Combien de … ?`) et dans `question` ;
- **le critère de l'étage cher**, cité : *la paire dépend d'une propriété de la distribution réelle qu'il faudrait inventer pour la fixturer et l'inventer est exactement le bug* ;
- **au moins un côté `route`** : deux côtés SQL prouvent la VM deux fois (refusé à la compilation et au démarrage) ;
- **le mode de lecture de chaque surface** : directe (et pourquoi), ou cachée (âge maximal, construction de la clé vérifiée dans le code, méthode d'invalidation) ;
- **un budget de lignes** ; au-delà, INDÉTERMINÉ ;
- les **relations prérequises**, dont l'absence rend NON APPLICABLE.

Une mesure est une `Valeur` : présente (un nombre) ou **absente (une raison)**. Jamais un `number` nu : comparer 0 à 0 serait vert sur la branche où le produit ment. Une série se compare **point par point**. Ne jamais comparer un seul total.

Un écart connu et assumé s'écrit en `Declaration` : écart exact `B − A`, motif et **date d'expiration obligatoire**. Un écart déclaré qui ne se retrouve pas à l'identique (plus grand, plus petit, disparu) est ROUGE. Une déclaration expirée ne couvre plus rien.

**Plafond : 30 paires.** Un plafond n'est pas une cible.

## Anneau 1 : la garde de complétude, en CI

> Lot 1 : story `backlog-concordance-1-garde-ci`. Garde : [`src/lib/__tests__/concordanceCablage.test.ts`](../../src/lib/__tests__/concordanceCablage.test.ts), qui s'appuie sur le module de l'anneau 1 de la sonde (il lit les fichiers, sans base : quelle route sert un chiffre et quelle paire, valve ou entrée d'inventaire lui répond).

Une table de paires sans anneau est un instantané : les routes s'ajoutent, la couverture décroît et rien ne le dit. Le défaut du 2026-08-04 a vécu sept semaines parce qu'une route servait un chiffre et que **rien n'avait demandé à quoi ce chiffre devait s'accorder**. L'anneau 1 pose cette question à chaque push, sans base.

**Ce qu'il garde.** Toute route de `src/app/api/**` qui sert un chiffre a une réponse et une seule :

| Réponse | Où | Ce qu'elle dit |
|---|---|---|
| une **paire** | `scripts/concordance/paires/`, une surface qui nomme la route `(GET /api/…)` | ce chiffre a un contradicteur et on le mesure |
| une **valve** | `// concordance-exempt: <raison>` (ou bloc `/** … */`) juste au-dessus du handler (`export async function GET`), **une par handler** : une valve sur un `PUT` n'exempte pas le `GET` du même fichier | ce chiffre n'a pas de contradicteur dans le produit et voici pourquoi |
| une **entrée d'inventaire** | `scripts/concordance/routesNonCouvertes.ts` | ce chiffre a un contradicteur, sa paire reste à écrire (le lot 3 draine cette liste) |

**La valve est la réponse normale**, pas un aveu. Le dépôt compte près de 70 routes pour un plafond de 30 paires : ces deux nombres ne se contredisent pas, ils disent que la plupart des routes porteront une valve ou une entrée. Une garde dont l'échappatoire passe pour une faute produit des paires inutiles ou un contournement.

**Ce qui la fait rougir.** Une route qui sert un chiffre sans réponse. Une entrée d'inventaire dont la route a disparu, ou ne sert plus de chiffre, ou est désormais nommée par une paire. Une valve égarée (pas au-dessus d'un handler), sans raison (au moins quatre mots distincts : « RAS », « x y z » ou « pas de contradicteur » ne passent pas), qui ne couvre pas tous les handlers d'une route qui compte, sur une route qui ne compte plus, ou contredite par une paire. Un côté `route` de paire qui ne nomme aucune route existante. ⛔ L'inventaire est un **ensemble nommé**, jamais un compteur : une route neuve ajoutée le jour où une ancienne disparaît laisserait un compteur stable et la neuve servirait son chiffre sans contradicteur.

**« Servir un chiffre », sans liste écrite à la main.** Le code atteint par la route, de symbole en symbole jusque dans `src/lib`, porte l'un de trois signes : une colonne de comptage des vues, **dérivée** des scripts `scripts/create_web_mv*.sql` (toute colonne dont l'expression est un agrégat). Un agrégat de comptage dans un littéral SQL, sous n'importe quel alias (c'est ce qui voit `total_historique`, qu'aucune vue ne porte). Ou un appel aux points de passage `especeComptable.ts` / `comptageObsDistinctes.ts`. Le rideau couvre aussi `hll_cardinality` et `approx_count_distinct`, qu'aucune route n'emploie : il ne mord sur rien aujourd'hui, c'est sa fonction.

**Ce que son vert ne prouve pas.** ⛔ Que les compteurs concordent. Il dit que quelqu'un s'est prononcé, route par route. La justesse est l'affaire de la sonde. Et ses angles morts sont connus :

- un chiffre calculé en JavaScript (`rows.length`, `Set.size`) sans clé de vue ni agrégat SQL n'est pas vu ;
- une colonne de comptage d'une TABLE d'enrichissement (`nb_occ` de `taxon_repartition`, GBIF) n'est pas dans la famille, qui ne lit que les DDL des vues : `/api/especes/[cd_ref]/repartition` n'est donc pas vue, alors que sa jumelle `taxons/…/repartition` l'est par son `SUM(r.nb_occ)` ;
- une colonne choisie par une table de correspondance JS (`{ obs: 'nb_obs' }` interpolé dans le SQL) n'est pas vue : le littéral `'nb_obs'` seul n'est pas du SQL ;
- une clé citée seulement dans un libellé ou un nom de colonne affiché n'est pas une lecture et n'est pas vue (voulu : c'est ce qui épargne les routes de configuration) ;
- une structure de données (`const X = [ … ]`) est lue, mais on ne suit pas les fonctions qu'elle range : une route qui appellerait une fonction de registre ne serait vue que par son SQL ;
- ce n'est pas un parseur TypeScript : le découpage repose sur la mise en forme Prettier (une déclaration de premier niveau commence en colonne 0).

**Bloquant, sur mesure.** Taux de déclenchement mesuré avant branchement : 1 commit sur 60 non-merge de `main` (à rejouer par `npx tsx scripts/concordance/mesurer-taux-anneau1.ts --n 60 --ref main`). Étape dédiée du flux de vérification des invariants, job sans base.

## Ce qui reste à faire (lots suivants)

- Lot 2 : verdict et anti-accoutumance (rouge collant, quarantaine, mois à blanc), route admin, affichage, déclenchement par le refresh.
- Lot 3 : paires P4 à P9, absorption et suppression des goldens existants.
- Lot 4 : le renommage `nb_obs` vers `nb_obs_zone`, la table servant de filet.

## Relevés

- Rejeu du relevé de référence d'avant le chantier B, puis premier passage sur une instance en service : le 2026-09-29.
