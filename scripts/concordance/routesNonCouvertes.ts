// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Concordance, anneau 1 : L'INVENTAIRE ÉPINGLÉ des routes qui servent un chiffre AYANT UN
 * CONTRADICTEUR dans le produit, et dont la paire reste à écrire (story
 * `backlog-concordance-1-garde-ci`, D-C1-2). Le lot 3 (P4 à P9) le draine, au fil de l'eau.
 *
 * ⛔ C'EST UN ENSEMBLE NOMMÉ, JAMAIS UN COMPTEUR. Un cliquet numérique serait muet sur le cas le
 * plus probable : une route neuve ajoutée le jour où une ancienne disparaît. La garde
 * (`src/lib/__tests__/concordanceCablage.test.ts`) rougit si une entrée désigne une route qui
 * n'existe plus, qui ne sert plus de chiffre, qu'une paire nomme désormais, ou qui porte aussi
 * une valve.
 *
 * ⚠️ Inventaire ≠ valve. Une entrée ici dit « ce chiffre a un contradicteur, et on ne le mesure
 * pas encore » : la raison nomme le contradicteur. Une valve `concordance-exempt:` sur le handler
 * dit « ce chiffre n'en a pas » (audience, tri, donnée externe, route sans appelant).
 *
 * Établi le 2026-09-29 en lisant chaque route (champs renvoyés, appelant, surface visible), au
 * SHA `d4c0725e`. Les raisons sont à relire par un humain : elles décrivent le produit à cette
 * date, pas une vérité durable.
 */
export const ROUTES_NON_COUVERTES: Readonly<Record<string, string>> = {
  '/api/especes/[cd_ref]/journalier':
    'calendrier jour par jour de la fiche espèce ; contradicteur : la phénologie mensuelle de la même fiche, la somme des jours d’un mois contre la barre du mois',
  '/api/especes/[cd_ref]/mailles':
    'observations par maille de la carte de la fiche espèce ; contradicteur : la même fiche filtrée par Lieu sur cette maille (especes/territoires, type mailles)',
  '/api/especes/[cd_ref]/observations':
    'liste « données limitées » de la fiche espèce ; contradicteur : le KPI nb_obs affiché dans le même encart, contre le nombre de lignes listées',
  '/api/especes/[cd_ref]/sous-especes':
    'bloc « Sous-espèces observées » de la fiche espèce (nb_obs par sous-espèce, total du groupe) ; contradicteur : la card de /especes, qui affiche ce total, et le KPI de la fiche de chaque sous-espèce (especes/stats)',
  '/api/especes/surcouche':
    'comptes des cards et du KPI d’en-tête de /especes sous un filtre d’années, de mois ou de lieux (story backlog-filtres-especes-7, POST) ; contradicteur : la fiche de la même espèce sous le même filtre (especes/stats sans lieu, especes/territoires sous un lieu), au groupe espèce + sous-espèces près',
  '/api/especes/[cd_ref]/territoires':
    'KPI de la fiche espèce filtrée, re-dérivé des lignes par zone ; contradicteur : le KPI non filtré de especes/stats (Σ communes = kpi.nb_obs) et la card de /especes',
  '/api/taxons/[rang]/[cd_ref]/enfants-media':
    '« N espèces illustrées sur M » du carrousel ; contradicteur : M contre le KPI nb_especes de taxons/stats et la liste taxons/especes',
  '/api/taxons/[rang]/[cd_ref]/enfants':
    '« X obs · Y esp. » de chaque sous-groupe de la fiche taxon ; contradicteur : le KPI de la fiche de ce sous-groupe (taxons/stats de l’enfant)',
  '/api/taxons/[rang]/[cd_ref]/journalier':
    'calendrier jour par jour de la fiche taxon ; contradicteur : la phénologie mensuelle de la même fiche, la somme des jours d’un mois contre la barre du mois',
  '/api/taxons/[rang]/[cd_ref]/mailles':
    'observations par maille de la carte de la fiche taxon ; contradicteur : la même fiche filtrée par Lieu sur cette maille (observations-filtrables, type mailles)',
  '/api/taxons/[rang]/[cd_ref]/observations-filtrables':
    'KPI filtré de la fiche taxon (observations, espèces, zones) ; contradicteur : le KPI non filtré de taxons/stats, à filtre vide',
  '/api/taxons/[rang]/[cd_ref]/statuts':
    'nombre d’espèces par catégorie de Liste rouge et de statut réglementaire ; contradicteur : les badges de la liste taxons/especes (statutsAgreges)',
  '/api/taxons/[rang]/[cd_ref]/structure':
    'top espèces et richesse de la fiche taxon ; contradicteur : nb_obs de la même espèce dans taxons/especes, la card de /especes et especes/stats',
  '/api/taxons/[rang]/[cd_ref]/territoires':
    'phénologie et séries annuelles de la fiche taxon sous un Lieu ; contradicteur : taxons/observations-filtrables, même matière zone × an × mois',
  '/api/territoires/badge':
    'image publique « X espèces / Y obs. » d’un territoire ; contradicteur : les KPI de la page territoire et sa ligne dans territoires/stats',
  '/api/territoires/choropleth':
    'valeur de chaque zone de la carte filtrée par taxon ; contradicteur : communes/stats et territoires/stats sans filtre, la fiche espèce filtrée sur la zone',
  '/api/territoires/geodata':
    'GeoJSON public portant observations et espèces d’une zone ; contradicteur : les KPI de la page territoire et territoires/stats',
  '/api/territoires/gpkg':
    'export GeoPackage téléchargé depuis la page territoire (totaux et nb_obs par espèce) ; contradicteur : les KPI et la liste d’espèces de la même page',
  '/api/territoires/pheno':
    'graphiques phénologiques du territoire (nb_obs par mois) ; contradicteur : territoires/synthese sur la même page, le total d’un mois doit coïncider',
  '/api/territoires/points':
    'badge « N observations » de la carte des points, et le bandeau dégradé ; contradicteur : le KPI « Observations » de la même page (territoires/synthese)',
}
