<p align="center">
  <img src="docs/images/logo-memoire-du-vivant.png" alt="Mémoire du Vivant" width="420">
</p>

# Observatoire Mémoire du Vivant

Un observatoire en ligne dédié aux données naturalistes : il présente les observations d'une base de biodiversité en cartes, pages de territoire, fiches espèces et graphiques. Il s'adresse aux structures qui gèrent une base naturaliste : associations, parcs, réserves, collectivités, projets scientifiques.

*English summary: see [In English](#in-english) at the bottom of this page.*

## Présentation

L'observatoire Mémoire du Vivant présente les observations d'une base naturaliste sur un territoire : une carte d'accueil, une page par territoire (commune, intercommunalité, espace protégé ou maille, selon l'installation), une fiche par espèce et par groupe d'espèces, des graphiques qui se filtrent les uns les autres, des exports et des graphiques à intégrer dans un autre site.

Il lit les observations par une couche de diffusion construite en base : les règles de sensibilité choisies par le gestionnaire de données s'y appliquent avant tout affichage. Chaque installation a sa base et ses options réglées depuis une interface d'administration et, si son gestionnaire le décide, un mot de passe. GeoNature est la première source prise en charge mais l'observatoire peut se connecter à n'importe quelle source de données.

Trois règles tiennent l'ensemble :

- l'observatoire lit la base : il n'y modifie aucune observation ;
- les règles de sensibilité s'appliquent dans la couche de diffusion, avant tout calcul ;
- l'application ne lit que cette couche et des vues précalculées, jamais les observations brutes.

Le trajet complet, de la base au navigateur, en un schéma qui se construit étape par étape : [ce que l'observatoire demande à une base GeoNature](https://memoireduvivant.com/schemas/architecture/).

Pour tester : [deux observatoires d'exemple et une administration sans compte](https://memoireduvivant.com/essayer/).

## État du projet

- **Décembre 2026** : le code est publié sous licence AGPLv3.
- **Février 2027** : Picardie Nature réalise, seule, la première installation hors de Mémoire du Vivant. La procédure d'installation est reprise d'après ce test.
- **Mars 2027** : la procédure d'installation est publiée dans ce dépôt. Tout gestionnaire de base naturaliste peut alors installer l'observatoire, sur GeoNature ou à partir d'autres sources.

D'ici mars, la procédure d'installation n'est pas publiée et aucune aide à l'installation n'est assurée : [où en est l'installation](docs/installation.md).

## Financement

Picardie Nature finance l'ouverture du code en logiciel libre, de sa publication à la sortie publique.

Financé par :

<p>
  <img src="docs/images/financeurs.webp" alt="Préfet de la région Hauts-de-France, Direction régionale de l'environnement, de l'aménagement et du logement. Région Hauts-de-France. L'Aisne, le Département. Oise, le Département. Service civique. Les actions menées par Picardie Nature sont permises par le soutien et la participation des adhérents, des donateurs et des bénévoles ainsi que par la collaboration et l'aide de différents partenaires." width="820">
</p>

La feuille de route se décide avec les structures qui financent le projet : <https://memoireduvivant.com/feuille-de-route/>.

## Documentation

- Toute la documentation, rangée par lecteur : [`docs/README.md`](docs/README.md).
- Les variables d'environnement, une par une : [`docs/configuration/env.md`](docs/configuration/env.md).
- Ce qui change d'une version à l'autre et ce qu'il faut faire à la mise à jour : [`CHANGELOG.md`](CHANGELOG.md).
- Navigateurs pris en charge : ceux de Next.js 16 (Chrome et Edge 111, Firefox 111, Safari 16.4 et suivants).

## Signaler, demander, proposer

- Un problème, une question, une proposition : ouvrez un ticket, selon [`CONTRIBUTING.md`](CONTRIBUTING.md).
- Une faille de sécurité : c'est la seule exception. Elle se signale en privé, selon [`SECURITY.md`](SECURITY.md), pour être corrigée avant d'être connue de tous.
- Les échanges suivent le [code de conduite](CODE_OF_CONDUCT.md).

## Droit d'auteur, licence et code source

Copyright (C) 2026 Mathias Broutin (NatureEnLigne)

Ce programme est un logiciel libre : vous pouvez le redistribuer et le modifier selon les termes de la GNU Affero General Public License, version 3, telle que publiée par la Free Software Foundation.

Ce programme est distribué dans l'espoir qu'il sera utile, mais SANS AUCUNE GARANTIE, sans même la garantie implicite de QUALITÉ MARCHANDE ou d'ADÉQUATION À UN USAGE PARTICULIER. Voir la GNU Affero General Public License pour plus de détails.

Vous devriez avoir reçu une copie de la GNU Affero General Public License avec ce programme, dans le fichier [`LICENSE`](LICENSE), dont le texte anglais seul fait foi. Sinon, voir <https://www.gnu.org/licenses/>.

Chaque page d'une installation porte un lien « Code source » qui mène, par défaut, à ce dépôt, à l'étiquette de la version servie. Une installation qui modifie le code doit offrir à ses utilisateurs le code de la version qu'elle sert (article 13 de l'AGPLv3) : elle pose la variable `APP_SOURCE_CODE_URL` vers son propre code publié ([détail](docs/configuration/env.md#app_source_code_url)). Aucun verrou logiciel ne le vérifie : c'est à la charge de l'exploitant.

## Marque

Le nom « Mémoire du Vivant » et son logo, affiché en tête de cette page (`docs/images/logo-memoire-du-vivant.png`), ne sont pas couverts par la licence : elle porte sur le code, pas sur le nom.
Le logo livré par défaut, celui de NatureEnLigne (`public/assets/logo/logo_nel.png`), ne l'est pas non plus : chaque installation le remplace par le sien depuis l'admin.
Les logos des financeurs (`docs/images/financeurs.webp`) appartiennent à leurs titulaires et ne sont pas couverts par la licence.
Une version modifiée de ce logiciel, distribuée ou mise en ligne par un tiers, porte un autre nom et un autre logo.
Pour toute question sur l'usage du nom : <https://memoireduvivant.com/contact/>.

## Le site

Le site du projet présente l'observatoire et répond aux questions qui ne relèvent pas du code : <https://memoireduvivant.com/>, avec ses [questions fréquentes](https://memoireduvivant.com/faq/), sa [feuille de route](https://memoireduvivant.com/feuille-de-route/) et sa [page de contact](https://memoireduvivant.com/contact/).

## In English

Mémoire du Vivant ("memory of the living") is a web observatory for naturalist data. It turns the observations of a biodiversity database into maps, territory pages, species pages and statistics that visitors can explore, filter, export or embed in another website.

It is meant for the organisations that manage a naturalist database (nature conservation associations, natural parks, reserves, local authorities, scientific projects) and want to show their data to the public, to their partners or to their funders. GeoNature, the French national information system for naturalist data, is the first supported source, but the observatory can connect to any data source.

Observations are read through a dissemination layer built in the database, which applies the data manager's sensitivity rules before anything is displayed. Each installation has its own database, its own settings (managed from an administration interface) and, if its manager wants it, a password.

- Status: the code is published (December 2026). The installation procedure is being validated by a first third-party installation (February 2027) and will be published in this repository in March 2027.
- Funding: Picardie Nature funds the release of the code as free software.
- License: GNU Affero General Public License, version 3 only (`AGPL-3.0-only`). See [`LICENSE`](LICENSE).
- Copyright (C) 2026 Mathias Broutin (NatureEnLigne).
- Language: the documentation is in French. The interface is in French; a multilingual interface is on the roadmap.
- Security issues: see [`SECURITY.md`](SECURITY.md). Please do not open a public issue.
- Contact: <https://memoireduvivant.com/contact/>
