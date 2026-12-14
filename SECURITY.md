# Politique de sécurité

## Signaler une faille

Une faille de sécurité ne se signale jamais par un ticket public : elle serait lisible par tous avant d'être corrigée.

1. **Par le signalement privé de GitHub**, canal principal : onglet « Security » de ce dépôt, bouton « Report a vulnerability ». Le signalement n'est visible que du mainteneur.
2. **À défaut, par courriel** : `securite@memoireduvivant.com`.

Un bon signalement dit la version touchée (affichée dans l'admin, ou celle du lien « Code source » en pied de page), les étapes pour reproduire et ce qu'un attaquant peut obtenir. Une preuve de concept est bienvenue. Ne l'essayez pas sur une installation qui n'est pas la vôtre.

## Ce qui est promis

- Un accusé de réception **sous 7 jours**.
- Un premier diagnostic **sous 30 jours** : la faille est-elle confirmée, quelle gravité, quel calendrier de correction.
- Une confidentialité de **90 jours au plus** avant la publication de la faille.
- Une correction en version corrective, sans attendre le jalon suivant ([règle des versions](docs/conventions/release.md#correctif-de-sécurité)).
- **Aucune récompense** n'est offerte.

## Versions couvertes

| Version | Couverte |
|---|---|
| Dernière version publiée | oui |
| Toute version antérieure | non : mettre à jour vers la dernière version |

## Suivre les versions et les avis

- **Les versions** : chaque version est publiée dans l'onglet « Releases » de ce dépôt, avec ses notes ([`CHANGELOG.md`](CHANGELOG.md)). Pour être prévenu : bouton « Watch », puis « Custom » et « Releases ».
- **Les failles corrigées** : un avis de sécurité est publié dans l'onglet « Security », rubrique « Advisories », avec la version corrective qui la ferme ; il dit les versions touchées et quoi faire.

## Ce que cette politique couvre

Le code de ce dépôt. Une installation de l'observatoire tenue par un tiers relève de son exploitant : sa configuration, son hébergement, ses comptes, sa base et ce qu'elle choisit de montrer. Ce qui relève du gestionnaire de données est décrit dans [`docs/gestionnaire/ce-qui-releve-de-vous.md`](docs/gestionnaire/ce-qui-releve-de-vous.md). Pour une faille propre à une installation, écrivez à son exploitant.
