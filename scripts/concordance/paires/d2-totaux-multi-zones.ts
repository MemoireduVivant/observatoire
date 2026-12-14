// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// Les totaux multi-zones comptent-ils une observation une fois ?
/**
 * D2 (série diffusion, story `backlog-sensibilite-5b`, AC9, INV-013) : le grand compteur de
 * l'accueil et le KPI « Observations » de pages EPCI, contre le nombre d'observations DISTINCTES
 * de la couche de diffusion, aux mêmes filtres. Une observation diluée apparaît dans toutes les
 * communes qui partagent une surface avec son unité : une somme de communes la compterait autant
 * de fois, le compte distinct une seule.
 *
 * Côté A : `GET /api/data/global-stats?type=com` (`totalObs`), et pour chaque EPCI de
 * l'échantillon les lignes de `GET /api/territoires/synthese?type=epci&code=…` sommées comme le
 * client les somme (une seule zone, donc exact).
 * Côté B : SQL direct sur `diffusion.obs_zone_publique`, écrit ici et NON pris aux scripts des VMs
 * (comparer une VM à son propre SQL ne prouverait rien) : `COUNT(DISTINCT id_synthese)`, grain
 * `departement` écarté, mono-mois, statuts lus par code, double jointure TaxRef interne. Aucun
 * périmètre de règnes : ni l'accueil ni la page territoire n'en appliquent.
 *
 * ÉTAGE CHER : la fixture F-diff prouve la RÈGLE (harnais des routes, AC2). Cette paire vérifie la
 * base réelle : ses dilutions, ses EPCI, sa géométrie de collecte.
 * Sans couche (instance non construite), NON APPLICABLE, jamais rouge.
 *
 * ÉCHANTILLON, calculé sur la base (aucun code en dur) : l'EPCI le plus observé et le moins
 * observé de `territoire_stats_summary`.
 */
import { vm } from '@/lib/dbSchema'
import { champ, lireNombre } from '../lectures'
import { absente, serie, valeur, type Paire, type Point } from '../types'

const DIRECTE =
  'aucun cache serveur de résultat ; en-têtes de cache sans effet sur un fetch Node à l’origine, ' +
  'qui ne tient pas de cache HTTP et n’envoie pas de If-None-Match'

/** Les filtres des VMs zonales et de l'accueil, sur l'alias `z`. */
const FILTRES = `z.sensi_grain <> 'departement'
     AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)
     AND (z.statut_observation IS NULL OR z.statut_observation <> 'No')
     AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))`

export const SQL_ACCUEIL_COUCHE = `
  SELECT COUNT(DISTINCT z.id_synthese)::bigint AS n
    FROM diffusion.obs_zone_publique z
    JOIN taxonomie.taxref t    ON t.cd_nom    = z.cd_nom
    JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
   WHERE z.zone_type_code = 'COM'
     AND ${FILTRES}`

/** `$1` : code de l'EPCI. Zone résolue par `ref_geo` (index de la couche sur `zone_id_area`). */
export const SQL_EPCI_COUCHE = `
  SELECT COUNT(DISTINCT z.id_synthese)::bigint AS n
    FROM diffusion.obs_zone_publique z
    JOIN taxonomie.taxref t    ON t.cd_nom    = z.cd_nom
    JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
   WHERE z.zone_id_area = ANY(ARRAY(
           SELECT a.id_area FROM ref_geo.l_areas a
             JOIN ref_geo.bib_areas_types b ON b.id_type = a.id_type
            WHERE b.type_code = 'EPCI' AND a.area_code = $1))
     AND ${FILTRES}`

const D2: Paire = {
  id: 'D2',
  question: 'Les totaux multi-zones comptent-ils une observation une fois ?',
  etageCher:
    'La fixture F-diff prouve la règle (harnais des routes, AC2) ; la paire vérifie la couche réellement ' +
    'construite, avec ses dilutions et sa géométrie de collecte, qu’il faudrait inventer pour la fixturer.',
  budgetLignes: 50_000,
  prerequis: {
    relations: ['diffusion.obs_zone_publique', 'home_global_stats', 'territoire_stats_summary', 'observatoire_epci'],
    territoires: ['epci'],
  },
  cotes: {
    A: {
      nature: 'route',
      surfaces: [
        { nom: 'grand compteur de l’accueil (GET /api/data/global-stats?type=com, totalObs)', lecture: { mode: 'directe', pourquoi: DIRECTE } },
        {
          nom: 'KPI « Observations » de la page EPCI (GET /api/territoires/synthese?type=epci&code=…, lignes sommées)',
          lecture: { mode: 'directe', pourquoi: DIRECTE },
        },
      ],
    },
    B: {
      nature: 'sql',
      surfaces: [
        {
          nom: 'couche de diffusion, diffusion.obs_zone_publique : observations distinctes aux filtres des VMs',
          lecture: { mode: 'directe', pourquoi: 'lecture SQL de la couche figée, aucun cache' },
        },
      ],
    },
  },

  async mesurer(ctx) {
    const a: Point[] = []
    const b: Point[] = []

    const gs = await ctx.get('/api/data/global-stats?type=com')
    ctx.compter(1)
    a.push({ cle: 'accueil (communes)', v: gs.statut === 200 ? lireNombre(champ(gs.corps, 'totalObs'), 'totalObs') : absente(`global-stats en ${gs.statut}`) })
    const [acc] = await ctx.sql<{ n: string | number }>(SQL_ACCUEIL_COUCHE)
    ctx.compter(1)
    b.push({ cle: 'accueil (communes)', v: valeur(Number(acc?.n ?? 0)) })

    for (const code of await echantillonEpci(ctx)) {
      const cle = `EPCI ${code}`
      const r = await ctx.get(`/api/territoires/synthese?type=epci&code=${encodeURIComponent(code)}`)
      if (r.statut === 200 && Array.isArray(r.corps)) {
        ctx.compter(r.corps.length)
        a.push({ cle, v: valeur((r.corps as Record<string, unknown>[]).reduce((s, l) => s + Number(l['Nb Obs'] ?? 0), 0)) })
      } else {
        a.push({ cle, v: absente(`synthese en ${r.statut}`) })
      }
      const [e] = await ctx.sql<{ n: string | number }>(SQL_EPCI_COUCHE, [code])
      ctx.compter(1)
      b.push({ cle, v: valeur(Number(e?.n ?? 0)) })
    }
    return { A: serie(a), B: serie(b) }
  },
}

/** L'EPCI le plus observé et le moins observé (`nb_obs` > 0), départagés par leur code. */
async function echantillonEpci(ctx: Parameters<Paire['mesurer']>[0]): Promise<string[]> {
  const lignes = await ctx.sql<{ code: string }>(
    // Sous un SELECT englobant : `exigerLecture` refuse une requête qui commence par une parenthèse.
    `SELECT code FROM (
       (SELECT code FROM ${vm('territoire_stats_summary')} WHERE area_type = 'epci' AND nb_obs > 0 ORDER BY nb_obs DESC, code LIMIT 1)
       UNION
       (SELECT code FROM ${vm('territoire_stats_summary')} WHERE area_type = 'epci' AND nb_obs > 0 ORDER BY nb_obs ASC, code LIMIT 1)
     ) echantillon`,
  )
  ctx.compter(lignes.length)
  return [...new Set(lignes.map((l) => String(l.code)))].sort()
}

export default D2
