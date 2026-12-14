# Commentaires de code

> Ce qu'un commentaire dit, ce qu'il ne dit jamais et le compteur qui empêche le stock de grossir.

## La règle

Un commentaire dit ce qui reste vrai tant que le code ne change pas. Il ne raconte pas comment on y est arrivé.

| Il dit | Il ne dit jamais |
|---|---|
| le **rôle** du fichier ou de la fonction | un identifiant de story, d'epic ou de ticket (`backlog-…`) |
| le **contrat** : ce que l'appelant peut tenir pour acquis | un critère d'acceptation ou une décision numérotés (`AC4`, `D-P3`) |
| le **piège** : ce qui casse sans bruit si on l'oublie | une date |
| le **pourquoi** d'un choix qui surprend | le nom d'une personne |
| | le récit d'une revue ou d'une réunion |
| | un pictogramme (⛔, ⚠️, ✅…) |

Trois règles de forme :

- **Six lignes de texte au plus par bloc.** Un pourquoi plus long va dans la doc de la couche et le commentaire y renvoie par un chemin.
- **Un piège se dit en mots** : « Piège : … », sans pictogramme.
- **Un titre de test dit un comportement**, pas l'identifiant du critère qu'il couvre.

L'histoire d'un changement (qui, quand, quelle demande) a sa place dans le message de l'enregistrement git, pas dans le code.

## Exemple

Avant :

```ts
/**
 * Noyau pur de la clé `zones_affichees` (story `backlog-zones-vides-1-reglage`).
 * Deux modes (décision du 2026-10-17) : …
 * ⛔ Cette clé ne borne pas le territoire. Le mode `departements` du cadrage est retiré : …
 */
```

Après :

```ts
/**
 * Noyau pur de la clé `zones_affichees` : l'accueil montre-t-il aussi les zones sans observation ?
 * Piège : cette clé ne borne pas le territoire, c'est le rôle de `seuil_emprise`.
 * Une ancienne valeur `departements` restée en base se lit comme `observees`.
 */
```

Le mode retiré survit comme un piège. La story, la date et le pictogramme partent.

## Ce qu'on ne touche pas

Certains commentaires sont lus par des outils. Ils gardent leur forme exacte :

- les ancres d'invariant `INV-xxx` et la marque `@invariant-unchanged` ([registre](../invariants/README.md)) ;
- les valves `xxx-exempt: <raison>` : le jeton reste, la raison s'écrit en clair ;
- les directives `eslint-disable…` et `@ts-expect-error` ;
- l'en-tête de licence de deux lignes, `SPDX-FileCopyrightText:` puis `SPDX-License-Identifier:`, suivi d'une ligne vide, en tête du fichier (après un `#!`).

Ces deux lignes d'en-tête ne comptent ni dans les six lignes d'un bloc, ni dans les motifs du cliquet (elles nomment le titulaire). Une autre ligne qui commence par `SPDX-` compte comme toute ligne.

## Le cliquet

`scripts/check-commentaires.ts` compte, dans trois zones, les lignes de commentaire qui enfreignent la règle :

| Zone | Périmètre |
|---|---|
| `produit` | `src/`, hors tests |
| `tests` | `__tests__/`, `*.test.*`, `*.spec.*`, `src/test/`, `e2e/` |
| `scripts` | `scripts/` (TypeScript, JavaScript, SQL, shell, Python) |

| Compteur | Ce qu'il compte |
|---|---|
| `TICKETS` | lignes qui citent une story, un epic ou un `backlog-…` |
| `CRITERES` | lignes qui citent un `AC`, une décision `D-…` ou une tâche numérotée |
| `DATES` | lignes qui portent une date `AAAA-MM-JJ` |
| `PERSONNES` | lignes qui nomment une personne |
| `RECIT` | lignes qui citent une revue ou une réunion |
| `PICTOGRAMMES` | lignes qui portent un pictogramme |
| `BLOCS_LONGS` | blocs de plus de six lignes de texte |

Chaque compte est comparé à une constante gelée sur la **valeur mesurée** (`GEL`, dans le script). C'est un cliquet, pas un mur :

- un compte qui **monte** fait échouer `npm run test` (et `npm run check:commentaires`) ;
- un compte qui stagne ou descend passe ;
- un changement qui fait **descendre** un compte rabaisse la constante dans le même enregistrement, sinon il offre une marge au suivant.

Le cliquet compte des tas, il ne juge aucune ligne : un faux positif présent au gel est absorbé par la constante.

### Quand il rougit

1. Lire le rapport : `npm run check:commentaires` nomme la zone et le compteur.
2. Réécrire le commentaire ajouté selon la règle.
3. Ne relever une constante que pour une raison écrite ici, sous « Relèvements ».

Après la fusion de deux branches, les comptes s'additionnent : on relance le rapport et on regèle à la valeur mesurée sur l'arbre fusionné.

### Relèvements

- Reprise du cliquet sur la branche de publication : le gel est pris sur la valeur mesurée de cette branche, dont onze comptes dépassaient ceux de la branche où le cliquet est né (produit : `DATES`, `BLOCS_LONGS` ; tests : `CRITERES`, `DATES`, `RECIT`, `BLOCS_LONGS` ; scripts : `TICKETS`, `CRITERES`, `PERSONNES`, `RECIT`, `BLOCS_LONGS`). Rien n'a été ajouté : les deux branches avaient divergé avant le gel. La fusion des deux regèle sur l'arbre fusionné.

## Faire baisser le stock

Le nettoyage du stock existant se fait par lots, avec une preuve : le JavaScript compilé sans commentaires doit être identique avant et après et les commentaires lus par les outils doivent garder le même compte. Un commentaire de piège ne se supprime pas : il se raccourcit, ou il déménage dans la doc de sa couche.
