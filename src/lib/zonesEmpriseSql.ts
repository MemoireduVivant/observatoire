// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les requêtes de la route `/api/admin/zones-emprise`, hors du `route.ts` : Next refuse à la
 * compilation tout export d'une route autre que ses méthodes et sa configuration.
 */
import { diffusion, vm } from '@/lib/dbSchema'
import { MAX_NULLES_LISTEES } from '@/lib/seuilEmpriseApercu'

/**
 * Les zones du type que la liste de l'accueil propose, avec leur nombre d'observations. Jointure
 * INTERNE : l'accueil ne montre que les zones qui portent des données dans la VM du type (la liste
 * lit `territoire_stats_summary`, les contours testent la VM zonale), moins que les zones publiées
 * du contrat (sur herpéto : 30 230 communes contre 31 015, revue du 2026-10-15). Compter les
 * secondes annonçait 2 973 zones montrées pour 2 888 dessinées.
 */
const ZONES = `WITH z AS MATERIALIZED (
    SELECT z.code, z.libelle, z.part_emprise AS part, s.nb_obs
      FROM ${diffusion('zonage_zone')} z
      JOIN ${vm('territoire_stats_summary')} s ON s.area_type = $2 AND s.code = z.code
     WHERE z.code_source = $1)`

export const SQL_ZONES_EMPRISE = `${ZONES}
  SELECT 'bord'::text AS genre, code, libelle, part, nb_obs FROM z WHERE part > 0 AND part < 1
  UNION ALL
  SELECT 'nulle', code, libelle, part, nb_obs
    FROM (SELECT * FROM z WHERE part = 0 ORDER BY nb_obs DESC NULLS LAST, code LIMIT ${MAX_NULLES_LISTEES}) n
  UNION ALL
  SELECT 'exception', code, libelle, part, nb_obs FROM z WHERE code = ANY($3::text[])`

// ⛔ Le nombre de zones par genre, jamais une somme de `nb_obs` : une observation rattachée à
// plusieurs zones y compterait plusieurs fois (INV-013). L'écran n'en a pas besoin.
export const SQL_COMPTES_EMPRISE = `${ZONES}
  SELECT CASE WHEN part IS NULL THEN 'inconnue' WHEN part <= 0 THEN 'nulle' WHEN part >= 1 THEN 'contenue' ELSE 'bord' END AS genre,
         count(*)::int AS zones
    FROM z GROUP BY 1`
