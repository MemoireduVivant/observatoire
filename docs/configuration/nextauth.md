# NextAuth v5 beta : ce que le gel coûte

> **Note NextAuth v5 beta** : le projet est figé **volontairement** sur `5.0.0-beta.32` tant qu'aucune version `5.x.y` stable n'est publiée (vérifier `npm view next-auth dist-tags`) : dette acceptée, à reprendre dès une v5 stable. Une bêta plus récente ne se prend pas « pour faire propre » : seulement pour fermer un avis de sécurité, comme pour la montée de `5.0.0-beta.30` vers `5.0.0-beta.32`.

## État des avis au 2026-11-24

`next-auth@5.0.0-beta.32` embarque `@auth/core@0.41.3` (`next-auth` est épinglé en version exacte dans `package.json` et déclare lui-même `@auth/core` en version exacte, résolue dans `package-lock.json`). Après la montée, `npm audit --omit=dev` ne signale plus rien sur l'un ni sur l'autre. Revérifié le 2026-11-24 par `backlog-publication-1-securite` : `5.0.0-beta.32` reste la dernière bêta publiée (`npm view next-auth dist-tags`) et aucun nouvel avis ne touche ces deux paquets.

| Avis | Gravité | Versions touchées | Corrigé en | Exposition du dépôt avant la montée |
|---|---|---|---|---|
| [GHSA-8fpg-xm3f-6cx3](https://github.com/advisories/GHSA-8fpg-xm3f-6cx3) | *critical* | `next-auth` ≤ `5.0.0-beta.31` | `5.0.0-beta.32` | **réelle, sous condition** : voir plus bas |
| [GHSA-7rqj-j65f-68wh](https://github.com/advisories/GHSA-7rqj-j65f-68wh) | *critical* | `@auth/core` < `0.41.3` | `0.41.3` | nulle : aucun provider Email |
| [GHSA-xmf8-cvqr-rfgj](https://github.com/advisories/GHSA-xmf8-cvqr-rfgj) | *high*, CVSS 7.5 | `@auth/core` < `0.41.3` | `0.41.3` | nulle : aucun appel `getToken()` |
| [GHSA-x445-f3h2-j279](https://github.com/advisories/GHSA-x445-f3h2-j279) | *moderate* | `@auth/core` < `0.41.3` | `0.41.3` | nulle : aucun provider OAuth |

Les trois avis de `@auth/core` sont fermés. GHSA-xmf8 : `getToken()` jetait un `URIError` non capté sur un en-tête `Authorization: Bearer %` (déni de service). GHSA-7rqj : un homoglyphe de `@` contournait le normalisateur d'e-mail. GHSA-x445 : les cookies `state`, `nonce` et PKCE n'étaient pas liés au provider émetteur.

Les trois conditions qui rouvraient leur exposition (un appel `getToken()`, un provider Email, un provider OAuth) ne rouvrent plus aucun avis connu. Elles restent les trois gestes qui renvoient à cette page : les relire avant de les faire et réévaluer à chaque nouvel avis sur `next-auth` ou `@auth/core`.

Une garde de l'atteignabilité nulle de ces trois avis n'a donc plus d'objet : aucune n'est à écrire.

## GHSA-8fpg-xm3f-6cx3 : le dépôt utilisait le motif vulnérable

Jusqu'en `5.0.0-beta.31`, quand la configuration d'Auth.js produit une erreur serveur, `auth()` rend l'objet d'erreur (`{ message: "There was a problem with the server configuration…" }`) au lieu de `null`. Un test d'existence le prend pour une session, pour toutes les requêtes.

Le dépôt fait ce test d'existence à deux portes :

- **Le proxy** (`src/proxy.ts`, le middleware d'avant Next 16) : `if (!req.auth)` décide la redirection des pages `/admin` vers la connexion et le 401 de `/api/admin/*`. Le callback `authorized` de `src/auth.config.ts` teste bien `auth?.user`, mais il ne protège rien ici : quand `auth()` reçoit un handler, `handleAuth` n'honore que la `Response` que rend `authorized` et ignore un `false` (lu dans `node_modules/next-auth/lib/index.js`).
- **Les Server Components et les routes qui écrivent** : `const session = await auth()` puis `if (!session)`.

Exposition : nulle tant que la configuration est valide, ouverte à tous dès qu'elle casse au déploiement. `AUTH_SECRET` absent en production ne l'ouvre pas : `src/auth.config.ts` lève au chargement du module.

Depuis `5.0.0-beta.32`, `parseSessionResponse` rend `null` sur toute réponse non OK de `getSession()` : les deux portes refusent. Aucune ligne du dépôt n'a changé pour cela.

Depuis décembre 2026, le dépôt ne fait plus ce test d'existence : les deux portes exigent `user` et une session qui vaut encore (section suivante). Une bêta qui rendrait de nouveau un objet sans `user` serait refusée.

## Sessions de l'admin : durée, révocation, déconnexion

Une session de l'admin est un jeton signé, gardé dans un cookie : NextAuth ne tient aucune liste de sessions côté serveur. Sans ce qui suit, un jeton émis resterait valable jusqu'à son expiration, quoi qu'il arrive au mot de passe.

- **Durée : douze heures depuis la connexion, même pour une session active.** NextAuth réémet le jeton avec une échéance repoussée à chaque lecture de session et le proxy en lit une à chaque requête de l'admin : `session.maxAge` (`src/auth.config.ts`) ne borne donc que l'inactivité. Le plafond est l'heure de connexion (`connecteA`, en secondes), posée par le rappel `jwt` à la connexion et jamais rafraîchie, que le noyau refuse au-delà de `DUREE_SESSION_ADMIN_S` (une minute d'avance d'horloge tolérée).
- **Le jeton porte la marque de l'identifiant qui l'a émis** : pour l'admin, le numéro de version des sessions de la ligne `admin_auth` (`versionSessions`, absent : 0) ; pour l'opérateur, une empreinte courte de `OPERATOR_PASSWORD_HASH`. `src/auth.config.ts` ne fait que porter la marque, sans import Node.
- **La validité se juge à chaque requête**, par un noyau pur (`sessionAdminValide`, `src/lib/sessionAdminCore.ts`) contre l'état lu en base (`src/lib/sessionAdminEtat.ts`). Deux portes : le proxy (`src/proxy.ts`, une seconde d'attente au plus), puis `sessionAdmin()` (`src/lib/sessionAdmin.ts`) dans les routes `/api/admin/*`, les actions serveur et les pages. `sessionAdmin()` est le seul appelant de `auth()` hors de `src/auth.ts` (garde `sessionAdminCablage.test.ts`) : lire la session autrement laisserait passer un jeton révoqué.
- **Ce qui révoque** : un changement du mot de passe admin, par l'une de ses trois portes (écran Sécurité, rotation obligatoire, remise par l'opérateur), qui passent toutes par `src/lib/sessionAdminEcriture.ts` ; le bouton « Déconnecter toutes les sessions » de l'écran Sécurité, qui augmente la version sans changer le mot de passe ; un changement d'`OPERATOR_PASSWORD_HASH`, pour les sessions opérateur, au redémarrage de l'application.
- **L'auteur d'un changement de mot de passe se reconnecte.** Le jeton n'est pas réémis (l'API `unstable_update` de la bêta est écartée). L'opérateur qui remet un mot de passe garde sa session : elle ne dépend pas de la version des sessions admin.
- **Dans le doute, refus.** Base illisible, ou muette plus d'une seconde dans le proxy : la session ne vaut pas. Aucune ligne `admin_auth` n'est pas « illisible » : c'est l'état d'une instance neuve, la version vaut 0 et la première connexion passe.
- **Un jeton sans marque, ou sans heure de connexion, est refusé.** Au déploiement de cette règle, toute session ouverte avant est fermée une fois : on se reconnecte.
- **Le bac à sable ne change pas** : son passant anonyme lit sans session (`estSandboxAnonyme`) et rien ne fabrique de session pour lui. Une session révoquée y est traitée comme un passant.

L'écran Sécurité demande le mot de passe actuel pour en poser un nouveau, sauf à l'opérateur, dont c'est le rôle de le remettre quand il est perdu. Chaque preuve compte au limiteur de la connexion (`checkAndIncrementAttempt`, même source) : une session volée ne devine pas l'actuel sans borne.

**Mot de passe à changer.** Sans ligne `admin_auth` (première connexion par `ADMIN_INITIAL_PASSWORD`), ou après une remise par l'opérateur (`mustChangePassword`), le proxy n'ouvre à l'admin que `/admin/change-password` : les autres pages et les actions serveur sont renvoyées vers elle, les routes `/api/admin/*` refusent en 403. L'état est lu en base avec la version des sessions (`rotationExigee`), jamais dans le jeton. L'opérateur n'y est pas soumis. La mise en page de l'admin garde son propre renvoi.

## Ce que la montée beta.30 vers beta.32 change

Relevé le 2026-10-31 par `npm pack` des deux versions de chaque paquet, puis `diff -r` hors `*.map` et `*.d.ts` :

- **`next-auth`** : `lib/index.js` est le seul fichier de code modifié, par `parseSessionResponse` aux cinq endroits où la session se lit. `providers/oauth-types.js` disparaît : le dépôt ne l'importe pas.
- **`@auth/core` `0.41.0` vers `0.41.3`** : `jwt.js` (`getToken()` sur un Bearer malformé), `lib/actions/callback/oauth/checks.js` (cookies liés au provider), `lib/actions/signin/send-token.js` (normaliseur d'e-mail NFKC), `providers/github.js`. Rien que traversent le provider `Credentials`, la session JWT ou ses cookies.
- **Dépendances** : identiques, sauf le pair `nodemailer` (`^7.0.7 || ^8.0.5`), que le dépôt n'installe pas.

Pour rejouer à la prochaine montée : dans un dossier vide, `npm pack next-auth@<avant> next-auth@<après>`, extraire les deux archives, `diff -r` en excluant `*.map` et `*.d.ts`. Même geste pour `@auth/core`.
