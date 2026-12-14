# Ce qui relève de vous

Cette page s'adresse au gestionnaire de données d'une instance de l'observatoire : la personne ou la structure qui décide de ce que l'instance montre, à qui et à partir de quand.

L'observatoire vous donne des moyens : une barrière d'accès et une couche de diffusion qui applique les règles de sensibilité (construite en base. Toutes les pages de l'observatoire la lisent : statistiques, listes d'espèces, totaux, cartes, calendriers et listes d'observations). Il ne décide jamais à votre place. Rendre une instance publique, la garder privée, choisir ce qu'elle affiche : ces décisions vous appartiennent et le logiciel n'en empêche aucune, quel que soit le contenu de la base.

Chaque entrée suit le même gabarit : ce que vous décidez, ce que le logiciel fait pour vous, ce qu'il ne fait pas, où c'est tracé, la commande pour le vérifier.

## La barrière d'accès

**Ce que vous décidez.** Si l'instance est privée (protégée par un mot de passe) ou publique et à partir de quand. Qui reçoit le mot de passe et quand le changer.

**Ce que le logiciel fait pour vous.** Mot de passe activé, aucune donnée ne sort de l'instance sans lui : ni les pages, ni les données qu'elles chargent, ni les graphiques intégrés sur d'autres sites, ni l'image d'aperçu des réseaux sociaux. Changer le mot de passe déconnecte tous les visiteurs. Les outils automatiques de l'instance (préchauffage, contrôles) continuent de fonctionner avec leur propre badge.

**Ce qu'il ne fait pas.**

- Il ne floute rien. Derrière le mot de passe, chaque observation est servie telle qu'elle est en base, localisation précise comprise. Toute personne qui a le mot de passe voit tout.
- Il ne vous empêche pas de retirer le mot de passe. Une instance qui sert des espèces sensibles devient publique dès que vous décochez la case.
- Il ne protège pas les fichiers statiques du logiciel (polices, fonds de carte, logos par défaut), servis sans mot de passe sur toute instance. Aucun ne porte vos données.
- Sur une instance hébergée derrière un CDN (Netlify), il ne retire pas ce que le CDN a déjà en cache : la purge à l'activation est un geste à faire (voir la doc technique ci-dessous).

**Où c'est tracé.** La ligne `site_access` de la table `admin_config` de l'instance : son état (`enabled`), la version du mot de passe et la date de dernière modification, affichée sur l'écran Sécurité de l'admin.

**La commande pour le vérifier.** Sans mot de passe, une route de données doit répondre 401 :

```bash
curl -sI https://<votre-instance>/api/especes/<cd_ref>/points/ | head -1
```

Résultat attendu : une ligne qui finit par `401` (`HTTP/2 401`). Un `200` veut dire que la barrière n'est pas activée.

Détail technique (cookie, badge des robots, cache, changement de mot de passe) : [le mot de passe du site](../admin-config/site-access.md).

## Le compte de connexion de l'observatoire

**Ce que vous décidez.** Si l'observatoire se connecte à votre base avec un compte qui peut lire les observations brutes (localisations précises comprises), ou avec un compte séparé qui ne voit que les données préparées pour la diffusion. Sur les bases que Mémoire du Vivant héberge, le compte séparé est la règle. Sur une base que vous gérez, il est recommandé et c'est vous qui le créez ou le faites créer.

**Ce que le logiciel fait pour vous.** Il fournit la liste exacte des droits du compte séparé, le script qui le crée et une sonde qui vérifie, table par table et par de vraies requêtes, que ce compte ne lit pas les observations brutes. Il affiche l'état sur l'écran Sécurité de l'admin et dans la sonde de santé de l'instance : « observations brutes protégées » ou « lisibles par l'observatoire ». À chaque démarrage, si son compte peut lire les observations brutes, il l'écrit dans son journal, sur une ligne qui commence par `[barriere-source]` et qui nomme la base et le compte. L'observatoire lui-même ne lit plus jamais les observations brutes : le compte séparé ne lui retire rien.

**Ce qu'il ne fait pas.**

- Il ne crée pas le compte à votre place : il faut un administrateur de la base (superutilisateur PostgreSQL).
- Il ne bloque rien quand le compte lit les observations brutes : l'avertissement est informatif, l'instance continue de fonctionner. Avec un seul compte, la protection des localisations repose sur le code de l'observatoire, sans filet dans la base.
- Il ne protège pas les autres logiciels qui se connectent à votre base avec leurs propres comptes.

**Où c'est tracé.** Les droits attendus : `scripts/roles/matrice_privileges.json`. L'état courant : champ `barriere_source` de `/api/health`, carte « Accès de l'observatoire aux observations brutes » de l'écran Sécurité.

**La commande pour le vérifier.**

```bash
curl -s https://<votre-instance>/api/health/ | jq .barriere_source
```

`"ok"` : le compte de l'observatoire ne lit pas les observations brutes. `"rompue"` : il les lit. `"sans_objet"` : votre base n'a pas de table d'observations GeoNature. Vérification complète, table par table : `npx tsx scripts/sonde_privileges.ts`.

Procédure technique (création du compte, droits, restriction de connexion) : [guide d'installation, étape 12](../installation.md#12-créer-le-compte-de-lapplication).

## Les sources dont les observations n'ont pas de niveau de sensibilité

**Ce que vous décidez.** Pour chaque source de votre base (chaque `id_source`), comment traiter une observation dont le niveau de sensibilité est vide. Quatre réponses possibles : ne pas la diffuser. La diffuser au point précis. La diffuser telle quelle parce que la source a déjà généralisé ses données (un export GBIF, par exemple). Lire le niveau calculé pour elle par le moteur de sensibilité. Vous décidez aussi quand déclarer une source et quand changer sa déclaration. Les niveaux et les listes d'espèces sensibles viennent du SINP : son guide technique et sa liste nationale sont sur la [documentation du groupe Sensibilité du SINP](https://sinp.naturefrance.fr/documentation-sensibilite/).

**Ce que le logiciel fait pour vous.** La couche de diffusion applique votre déclaration à chaque construction. Une observation qui porte un niveau suit ce niveau, quelle que soit la déclaration. Une source que vous n'avez pas déclarée n'est pas diffusée du tout, même ses observations non sensibles : rien ne sort d'une source sur laquelle personne ne s'est prononcé. Chaque construction compte, par source, les observations non diffusées faute de déclaration. Les statistiques de l'instance (tableaux de bord, listes d'espèces, totaux de l'accueil, catalogue) ne comptent que ce que la couche diffuse, à partir de la reconstruction des vues qui suit la construction : une observation diffusée à la maille compte dans chaque commune de sa maille.

Sur une base alimentée par `mdv-pipeline` (GBIF, OpenObs), il fait aussi ceci :

- une source s'y nomme par un texte (`GBIF`) ; l'observatoire lui donne un numéro dans un registre (`sensi.source_mdv`) et c'est ce numéro que vous déclarez. Le numéro d'une source ne change jamais ;
- une observation que le pipeline marque `is_sensitive` n'est jamais diffusée, quelle que soit la déclaration de sa source.

**Ce qu'il ne fait pas.**

- Il ne publie pas une construction qui porte des observations dont le niveau n'a pas pu être calculé (origine `defaut`) : la reconstruction des vues est refusée et les statistiques précédentes restent en place, sauf si l'opérateur accepte, source par source, que ces observations ne soient pas diffusées. Le refus et l'acceptation sont tracés (`web.journal_bascule_vms`).
- Il ne déclare rien à votre place et ne choisit aucune valeur par défaut qui diffuserait.
- Il ne vérifie pas qu'une source déclarée « déjà généralisée » l'est vraiment : une source déclarée ainsi est diffusée avec la géométrie qu'elle porte.
- Il ne reprend pas tout seul une observation importée après la dernière construction : elle reste absente jusqu'à la suivante.
- Sur une base `mdv-pipeline`, il n'inscrit pas tout seul une source arrivée par un import récent : elle n'est pas diffusée et le résumé la compte sous `non_inscrite`. Après chaque import, la personne qui administre la base rejoue l'adaptateur de la couche (`scripts/sensibilite/adaptateur_mdv.sql`), puis vous déclarez la source.
- Sur une base `mdv-pipeline`, il ne lit aucun niveau calculé : ces bases n'ont pas d'identifiant SINP, une source déclarée `niveau_calcule` ne diffuserait rien. Pour une source GBIF déjà généralisée par son producteur, la déclaration attendue est `publique_deja_diffusable`.

**Où c'est tracé.** La table `sensi.declaration_source` (source, traitement, date, auteur). Le résumé de chaque construction, déclarations et comptes compris : `diffusion.resume_couche`, que l'écran Sécurité de l'administration affiche (carte « Diffusion de chaque source de données »).

**La commande pour le vérifier.** Avant de construire, le pré-vol des sources liste ce qui ne sera pas diffusé et pourquoi (lecture seule) :

```bash
npx tsx scripts/sensibilite/preflight_sources.ts --cible-env <fichier .env de la base>
```

Résultat attendu : aucune ligne « Source n° … : aucune déclaration », sauf pour une source que vous avez choisi de ne pas diffuser en ne la déclarant pas et aucune ligne « source non inscrite ».

Après la construction :

```sql
SELECT resume -> 'declarations' AS declarations, resume -> 'sources_non_declarees' AS non_declarees
  FROM diffusion.resume_couche ORDER BY calcule_le DESC LIMIT 1;
```

Résultat attendu : `declarations` porte une entrée par source que vous avez déclarée. `non_declarees` ne cite que des sources que vous avez choisi de ne pas diffuser.

Règles complètes et sens de chaque origine : [la couche de diffusion](../diffusion/couche.md). Commandes : [guide d'installation, étapes 13 et 14](../installation.md#14-fabriquer-la-couche-de-diffusion).
