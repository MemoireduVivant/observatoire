# Documentation de l'observatoire

La documentation est rangée par lecteur. Chaque ligne dit quand lire le document. Les règles elles-mêmes vivent dans les documents, jamais ici. La présentation du projet, la licence et les règles du dépôt sont à la racine : [`README.md`](../README.md).

## Vous installez ou mettez à jour une installation

| Si vous voulez… | Lisez |
|---|---|
| savoir où en est la procédure d'installation, en cours de validation et publiée en mars 2027 | [installation.md](installation.md) |
| comprendre une variable d'environnement, ou savoir laquelle poser | [configuration/env.md](configuration/env.md) |
| savoir ce qui change d'une version à l'autre et quoi faire à la mise à jour | [CHANGELOG.md](../CHANGELOG.md) |
| savoir comment les versions sont numérotées et étiquetées | [conventions/release.md](conventions/release.md) |
| connaître l'état de la bibliothèque d'authentification, figée sur une version bêta et ce que ce gel coûte | [configuration/nextauth.md](configuration/nextauth.md) |
| vérifier la licence d'une dépendance qui sort de l'ordinaire | [licences-tierces.md](licences-tierces.md) |

## Vous gérez les données d'une installation

| Si vous voulez… | Lisez |
|---|---|
| savoir ce que vous décidez, ce que le logiciel fait pour vous et ce qu'il ne fait pas (barrière d'accès, compte de connexion, sources sans niveau de sensibilité) | [gestionnaire/ce-qui-releve-de-vous.md](gestionnaire/ce-qui-releve-de-vous.md) |
| comprendre comment les règles de sensibilité s'appliquent avant tout affichage | [diffusion/couche.md](diffusion/couche.md) |
| savoir à quel grain un niveau de sensibilité du SINP est diffusé | [diffusion/correspondance-sinp.md](diffusion/correspondance-sinp.md) |
| protéger l'installation par un mot de passe, ou le changer | [admin-config/site-access.md](admin-config/site-access.md) |
| choisir comment la page d'un territoire signale au visiteur les observations diffusées à une zone plus large | [admin-config/diffusion-affichage.md](admin-config/diffusion-affichage.md) |
| comprendre comment les observations sont rattachées aux territoires et l'emprise de l'installation | [zonage/contrat.md](zonage/contrat.md) |
| afficher la provenance des chiffres sous chaque bandeau | [admin-config/provenance.md](admin-config/provenance.md) |
| restreindre l'installation à certains règnes | [admin-config/perimetre-regnes.md](admin-config/perimetre-regnes.md) |
| choisir la région de référence des Listes rouges régionales | [admin-config/region-ref.md](admin-config/region-ref.md) |
| relire ou corriger les noms français des taxons | [conventions/noms-francais.md](conventions/noms-francais.md) |

## Vous réglez une installation depuis l'admin

Chaque réglage de l'admin est une clé, documentée à part. Ce que toutes les clés partagent (lecture, repli, aperçu) : [admin-config/README.md](admin-config/README.md).

| Si vous voulez… | Lisez |
|---|---|
| choisir les couleurs de l'installation (interface, graphiques, contours, chargement) | [admin-config/theme.md](admin-config/theme.md) |
| choisir les fonds de carte et comprendre leurs crédits | [admin-config/basemaps.md](admin-config/basemaps.md) |
| composer le panneau « Couches » de la carte d'accueil et l'état initial de ses contrôles | [admin-config/layers-config.md](admin-config/layers-config.md) |
| régler les couleurs des cartes de chaleur (choroplèthes) | [admin-config/choropleth-style.md](admin-config/choropleth-style.md) |
| choisir les types de territoire servis | [admin-config/territories-config.md](admin-config/territories-config.md) |
| choisir les zones montrées sur la carte d'accueil | [admin-config/zones-affichees.md](admin-config/zones-affichees.md) et [admin-config/seuil-emprise.md](admin-config/seuil-emprise.md) |
| choisir le monde d'ouverture, territoire ou espèce | [admin-config/default-world.md](admin-config/default-world.md) |
| ordonner et regrouper les graphiques des pages | [admin-config/layout-config.md](admin-config/layout-config.md) |
| choisir où s'affiche le bandeau de chiffres clés, page par page | [admin-config/kpi-placement.md](admin-config/kpi-placement.md) |
| régler les représentations de l'arbre du vivant de l'accueil Espèce | [admin-config/representations-config.md](admin-config/representations-config.md) |
| choisir les Listes rouges et les statuts affichés et ce que l'installation appelle une espèce patrimoniale | [admin-config/statuts-config.md](admin-config/statuts-config.md) |
| choisir les filtres taxonomiques de l'accueil Espèce | [admin-config/filters-config-arbre.md](admin-config/filters-config-arbre.md) |
| choisir les onglets et les options de la fenêtre Partager | [admin-config/share-config.md](admin-config/share-config.md) |
| autoriser des sites partenaires à intégrer les graphiques | [admin-config/embed-config.md](admin-config/embed-config.md) |
| allumer une fonctionnalité en test | [admin-config/beta-features.md](admin-config/beta-features.md) |
| ouvrir un bac à sable de démonstration, ou prévisualiser un réglage | [admin-config/bac-a-sable-et-preview.md](admin-config/bac-a-sable-et-preview.md) |
| écrire une visite guidée | [visites/README.md](visites/README.md) |
| rédiger les capsules « Le saviez-vous » des fiches | [charte-capsules-savoir.md](charte-capsules-savoir.md) |

## Vous lisez ou corrigez le code

Les règles de code les plus importantes sont résumées dans [`CONTRIBUTING.md`](../CONTRIBUTING.md).

| Si vous voulez… | Lisez |
|---|---|
| savoir d'où vient chaque donnée affichée (route, chargeur, hook) | [data-loading.md](data-loading.md) |
| écrire une requête SQL sur les tables GeoNature ou les vues de l'observatoire | [sql-geonature.md](sql-geonature.md) |
| comprendre les types de territoire et leur configuration | [territoire-config.md](territoire-config.md) |
| toucher au store (état global, filtres) | [store-reference.md](store-reference.md) |
| créer ou modifier un graphique | [nivo-patterns.md](nivo-patterns.md) |
| ajouter une visualisation | [checklists/add-visualization.md](checklists/add-visualization.md) et [tables/contrat-vue-tableau.md](tables/contrat-vue-tableau.md) |
| porter un graphique du territoire vers une fiche espèce ou taxon | [checklists/port-territoire-chart-to-fiche.md](checklists/port-territoire-chart-to-fiche.md) |
| ajouter un type de territoire | [checklists/add-territoire-type.md](checklists/add-territoire-type.md) |
| comprendre le routage des fiches espèce et taxon | [routing-fiches.md](routing-fiches.md) |
| construire un composant accessible (fenêtre modale, liste déroulante, tableau triable) | [accessibility.md](accessibility.md) |
| construire une page de l'admin, ou en écrire les libellés | [admin/kit-ui.md](admin/kit-ui.md) et [conventions/guide-de-redaction-admin.md](conventions/guide-de-redaction-admin.md) |
| savoir ce qui peut varier selon la taille de l'écran | [conventions/variation-par-gabarit.md](conventions/variation-par-gabarit.md) |
| nommer un fichier, écrire un commentaire | [conventions/nommage.md](conventions/nommage.md) et [conventions/commentaires.md](conventions/commentaires.md) |
| écrire ou lancer un test | [tests.md](tests.md) |
| comprendre les invariants, ces règles dont la violation ne fait aucun bruit et leurs gardes | [invariants/README.md](invariants/README.md), [invariants/INV-004-comptage-especes.md](invariants/INV-004-comptage-especes.md), [invariants/INV-005-fallback-vm-aggregates.md](invariants/INV-005-fallback-vm-aggregates.md) et [invariants-metriques.md](invariants-metriques.md) |
| vérifier ce qui prouve chaque critère négatif de la diffusion | [invariants/couverture-criteres-diffusion.md](invariants/couverture-criteres-diffusion.md) et [diffusion/harnais-fixture.md](diffusion/harnais-fixture.md) |
| comparer deux surfaces qui répondent à la même question | [concordance/README.md](concordance/README.md) |
| vérifier où un taxon est nommé et par quel nom | [noms-fr-inventaire.md](noms-fr-inventaire.md) |
| comprendre pourquoi les sections des pages sont une donnée de l'installation | [adr/sommaire-layout-config-sections.md](adr/sommaire-layout-config-sections.md) |
| retrouver ce que faisait le groupement par appareil, une clé retirée et ce que le code en garde | [admin-config/sections-config.md](admin-config/sections-config.md) |
