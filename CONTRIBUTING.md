# Contribuer

Ce dépôt est tenu par un seul mainteneur. Cette page dit ce qui est accepté aujourd'hui et comment s'y prendre.

## Signaler un problème ou poser une question

Les tickets (« Issues ») sont ouverts : un problème constaté, une question sur le fonctionnement, une proposition d'évolution.

La procédure d'installation est en cours de validation et sera publiée en mars 2027 ([où en est-elle](docs/installation.md)) : d'ici là, aucune aide à l'installation n'est assurée par ticket.

Un ticket utile dit :

- la version (affichée dans l'admin, ou lisible dans le lien « Code source » en pied de page) ;
- ce que vous avez fait, ce que vous attendiez, ce que vous avez obtenu ;
- le message d'erreur ou une capture, s'il y en a.

N'y mettez aucune donnée d'observation sensible, aucun mot de passe, aucune adresse d'une installation privée : un ticket est public.

Une faille de sécurité ne passe jamais par un ticket : voir [`SECURITY.md`](SECURITY.md).

## Propositions de modification du code

Les propositions de modification venues de l'extérieur (« pull requests ») ne sont pas acceptées pour l'instant. Une proposition reçue est fermée, avec un renvoi vers un ticket où en discuter.

Si la contribution de code s'ouvre un jour, un accord de contribution sera proposé à ce moment-là.

## Feuille de route

La feuille de route se décide avec les structures qui financent le projet. Elle est publiée sur le site : <https://memoireduvivant.com/feuille-de-route/>. Un ticket peut la nourrir, il n'engage pas son calendrier.

## Si vous lisez le code

Pour comprendre une partie du code, ou rédiger un ticket précis, voici les règles qui le tiennent. Chacune renvoie à la documentation qui la détaille. La carte complète est dans [`docs/README.md`](docs/README.md).

- **Une table applicative se nomme par `vm()`**, jamais avec son schéma écrit en dur (`web.observatoire_commune`) : chaque installation a son schéma applicatif (`web` ou `mdv`). Voir [`src/lib/dbSchema.ts`](src/lib/dbSchema.ts) et sa garde, `dbSchema.noHardcodedSchema.test.ts`.
- **Les taxons se regroupent par `cd_ref`**, le taxon de référence, jamais par `cd_nom`, avec la double jointure sur TaxRef qui couvre les synonymes : [`docs/sql-geonature.md`](docs/sql-geonature.md#double-jointure-taxref-obligatoire).
- **Toute valeur passe en paramètre** (`$1`, `$2`…) dans une requête SQL, jamais par concaténation ; la vue d'un type de territoire se choisit dans une liste fixée côté serveur, jamais depuis le paramètre `?type=` : [`docs/sql-geonature.md`](docs/sql-geonature.md#résolution-de-vm-via-getterritoireconfig--règle-anti-injection).
- **Toute requête qui remonte des taxons applique le périmètre de règnes** de l'installation : [`docs/admin-config/perimetre-regnes.md`](docs/admin-config/perimetre-regnes.md) et [`docs/data-loading.md`](docs/data-loading.md#périmètre-de-règnes-perimetre_regnes).
- **Un commentaire dit le rôle, le contrat, le piège ou le pourquoi** : [`docs/conventions/commentaires.md`](docs/conventions/commentaires.md).

Les vérifications du code :

```bash
npm run typecheck    # typage du produit
npm run lint:style   # vérification du style
npm run test         # tests unitaires
```

## Identifiants dans les commentaires

Des commentaires du code et des documents portent des identifiants historiques de tâches internes (`backlog-…`, « Epic », « story »). Ils ne renvoient à rien de public et disparaîtront au fil des versions.

## Conduite et sécurité

- Les échanges sur ce dépôt suivent le [code de conduite](CODE_OF_CONDUCT.md).
- Les failles de sécurité se signalent selon la [politique de sécurité](SECURITY.md).
