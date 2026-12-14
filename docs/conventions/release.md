# Convention : versions, tags et CHANGELOG

Règle de version de l'observatoire : qui monte la version, quand, comment on la tague, ce que le CHANGELOG en dit et comment une version arrive sur une instance.

Une release n'est pas un déploiement, mais une instance ouverte au public sert toujours une **étiquette publiée** : jamais un code qui n'est pas encore dans le dépôt public, sauf, pour quelques heures, un correctif de sécurité (plus bas). Une seule instance de répétition, derrière un mot de passe, suit la branche de développement (`main`) et reçoit chaque changement en premier (« Du code à l'instance », plus bas). Le SHA affiché en pied de menu de l'admin dit toujours le code exact qui tourne ([`src/lib/buildInfoCore.ts`](../../src/lib/buildInfoCore.ts)). La version sert aussi à l'archive de release et au support : c'est ce qu'affiche une installation sans `.git` ni `APP_COMMIT_SHA` (étape 3 de la chaîne de résolution décrite dans `buildInfoCore.ts`).

---

## Qui monte la version, et quand

Décision du 2026-10-02 : le mainteneur monte la version, à chaque jalon.

- **Qui** : le mainteneur, à la main. Aucun outil ni workflow CI ne monte la version ni ne pose l'étiquette dans le dépôt de travail (l'export publié ne fait que recopier, dans la copie destinée au dépôt public, l'étiquette déjà posée).
- **Quand** : à un jalon et seulement à un jalon. Les jalons sont :
  - une démo (ex. Journées GeoNature) ;
  - la fin d'un lot ou d'un Epic ;
  - la sortie open source ;
  - un correctif de sécurité, qui n'attend pas le jalon suivant (« Correctif de sécurité », plus bas).
- **Entre deux jalons**, la version ne bouge pas et le CHANGELOG s'écrit sous `## [Unreleased]`. Le SHA seul dit le code exact.
- **La sortie open source de décembre 2026 est `0.2.0`.** La démo des Journées GeoNature (4 et 5 novembre 2026) ne donne pas lieu à une release : `0.1.0` reste la version jusqu'à décembre (décision du 2026-10-05).

Aucune contribution ne monte la version de sa propre initiative, ni ne pose ou ne pousse un tag sans demande explicite du mainteneur (geste difficile à défaire).

---

## Règle SemVer du projet

Le projet suit [SemVer 2.0](https://semver.org/lang/fr/). Tant qu'il est en `0.y.z`, SemVer n'impose rien. La règle du projet est la suivante.

| Ce qui change depuis la dernière release | Monte | Exemple |
|---|---|---|
| Un jalon (démo, fin de lot, sortie open source) | le **mineur** : `0.1.0` → `0.2.0` | sortie de décembre |
| Une correction publiée sur une archive déjà sortie, sans attendre le jalon suivant | le **correctif** : `0.2.0` → `0.2.1` | bug bloquant chez un tenant installé depuis l'archive |
| Un correctif de sécurité | le **correctif** : `0.2.0` → `0.2.1` | voir « Correctif de sécurité » |
| Rien d'autre | rien | un merge sur `main`, un redéploiement |

- Un changement qui demande un geste à l'exploitant (script SQL à rejouer, VM à recréer, variable d'environnement renommée ou ajoutée obligatoire, clé `admin_config` qui change de forme) **ne monte jamais seulement le correctif** : il attend le mineur et le CHANGELOG le signale sous une ligne « À faire à la mise à jour ». Seule exception : un correctif de sécurité sort quand même en version corrective, avec son geste écrit sous la même ligne.
- Une pré-version (`0.2.0-rc.1`) est permise si le mainteneur la demande ; `src/lib/buildInfoCore.ts` l'accepte. Elle n'avance jamais `production` et son étiquette est retirée du dépôt public dès que la version qu'elle prépare y est publiée : `git tag` la range après cette version.
- Le passage en `1.0.0` est une décision à part, hors de cette convention.

---

## Tags

- **Format** : `vX.Y.Z`, avec le `v` (`v0.2.0`). Le `package.json` porte la version sans le `v`.
- **Toujours annotés** : `git tag -a v0.2.0 -m "…"`, posé sur le commit de release.
- **Un tag léger n'est pas une release.** Un tag léger (`git tag nom`, sans `-a`) peut marquer un point de reprise (`pre-merge-lot-b`) ; il ne porte jamais un nom en `vX.Y.Z` et ne compte pas comme release.
- **`git describe` sans `--tags` ne voit que les tags annotés.** Mesuré le 2026-10-05 sur `c5cda68e` : `git describe` donne `v0.1.0-1073-gc5cda68e`, alors que `git describe --tags` donne `pre-merge-lot-b-218-gc5cda68e`, parce qu'il compte aussi les tags légers et retient le plus proche. Pour dire « quelle release précède ce code », utiliser `git describe` sans `--tags`.
- Pousser un tag : `git push origin v0.2.0`, un tag nommé, jamais `git push --tags` (qui pousserait aussi les tags légers locaux).

---

## CHANGELOG

[`CHANGELOG.md`](../../CHANGELOG.md) suit [Keep a Changelog 1.1.0](https://keepachangelog.com/fr/1.1.0/).

- Une section `## [Unreleased]` reste toujours en tête. On y ajoute au fil de l'eau, sous les rubriques de Keep a Changelog (`Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, `Security`), ce qu'un exploitant ou un utilisateur doit savoir. Un refactor invisible n'y entre pas.
- Les entrées s'écrivent pour l'exploitant, pas pour le dépôt : ce qui change pour lui et le geste éventuel à faire.
- Le pied de fichier porte les liens de comparaison : `[Unreleased]` compare le dernier tag à `HEAD`, chaque version compare au tag précédent.

---

## Faire une release (mainteneur)

1. Relire `## [Unreleased]` ; le renommer en `## [X.Y.Z] - AAAA-MM-JJ` et rouvrir un `## [Unreleased]` vide au-dessus.
2. Mettre à jour les liens de comparaison du pied de fichier.
3. Monter la version sans tag : `npm version X.Y.Z --no-git-tag-version` (met à jour `package.json` et `package-lock.json`).
4. Un seul commit pour les trois fichiers : `release(vX.Y.Z): <jalon>`, comme `release(v0.1.0)` dans le `git log`.
5. Poser le tag annoté sur ce commit : `git tag -a vX.Y.Z -m "<jalon>"`.
6. Pousser le commit au dépôt de travail, puis le tag seul : `git push origin vX.Y.Z`. Rien n'est encore public.
7. Vérifier la version d'une archive : `git archive vX.Y.Z | tar -x -C <dossier>`, avec un dossier **hors de tout dépôt git** (sinon `build:prod` lit le SHA du dépôt parent), puis dans ce dossier `npm ci`, `npm run build:prod` et `npm start`, sans `APP_COMMIT_SHA` posée. Le pied de menu de l'admin doit afficher `Version X.Y.Z`.
8. Publier, puis faire passer les instances à la version : « Du code à l'instance », étapes 2 à 4.

---

## Du code à l'instance

Le dépôt public est un instantané du dépôt de travail, pris à chaque version. Une version arrive sur une instance dans cet ordre. Seul un correctif de sécurité suit l'ordre inverse (plus bas) :

1. **La version et son étiquette annotée** sont posées dans le dépôt de travail (« Faire une release », étapes 1 à 7).
2. **L'instantané publié** est pris sur l'enregistrement de l'étiquette, jamais sur une copie de travail : seuls les fichiers d'une liste blanche le composent, après une porte de contrôle automatique (secrets, motifs interdits, en-têtes de licence, puis typage, style et tests sur l'arbre exporté). L'outillage de publication reste hors du dépôt public.
3. **L'envoi au dépôt public** : l'enregistrement de la version d'abord, puis l'étiquette du même nom.
4. **Les instances du mainteneur passent à cette étiquette**, par une branche `production` qui n'avance que sur une étiquette déjà publiée, en avance rapide seulement : jamais d'envoi forcé, jamais de recul. Chaque instance est reconstruite à son tour, une à la fois. L'instance de répétition, qui suit la branche de développement, a reçu ce code avant elles.

Un exploitant fait de même avec le dépôt public : il installe et met à jour sur une étiquette, jamais sur une branche ([guide d'installation](../installation.md)).

**Retour arrière** : tant que l'image précédente d'une instance est gardée, elle y revient sans reconstruire. Un défaut de code se corrige en avant, dans la version suivante (une faille, par un correctif de sécurité), jamais en faisant reculer `production`.

---

## Correctif de sécurité

Un correctif de sécurité est un jalon à lui seul : version corrective (`0.2.0` → `0.2.1`), étiquette annotée, entrée sous la rubrique `Security` du CHANGELOG. Il part de l'étiquette en service, jamais de la branche de développement : il ne porte que la correction, puis sa branche est fusionnée dans la branche de développement. Il sort même s'il demande un geste à l'exploitant : le geste s'écrit sous « À faire à la mise à jour », la sécurité n'attend pas le mineur.

Son ordre est **inverse** : il passe d'abord sur les instances du mainteneur, puis il est publié **le même jour**. Publier d'abord montrerait la faille dans le code pendant que ces instances tournent encore sans le correctif.

Ce qui est promis à qui signale une faille, dont le délai avant sa publication, est écrit dans [`SECURITY.md`](../../SECURITY.md). Ce correctif est publié dans ce délai.
