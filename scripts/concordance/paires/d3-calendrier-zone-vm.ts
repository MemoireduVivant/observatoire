// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// Le calendrier d'une zone égale-t-il sa VM ?
/**
 * D3 (série diffusion, story `backlog-sensibilite-5b`, AC1, AC9) : le calendrier jour par jour de
 * la page commune, sommé par mois, contre `SUM(nb_obs)` de `observatoire_commune` pour la même
 * commune et le même mois. Les deux lisent la couche de diffusion aux mêmes règles (grain
 * `departement` écarté, mono-mois, statuts par code) : un écart dit que le calendrier compte
 * autre chose que la VM qui l'entoure (une observation non diffusée, une absence, un doublon).
 *
 * Côté A : `GET /api/territoires/calendar?type=com&code=…&metric=obs` (`days`), les jours sommés
 * par mois. Côté B : SQL direct sur la VM, au périmètre de règnes du tenant (le calendrier
 * l'applique, la VM porte tous les règnes).
 *
 * ÉTAGE CHER : la fixture F-diff prouve la RÈGLE (harnais des routes, AC1). Cette paire vérifie
 * la base réelle : la couche construite, la VM rafraîchie après elle, et leur accord.
 * Sans couche (instance non construite), NON APPLICABLE, jamais rouge.
 *
 * ÉCHANTILLON, calculé sur la base (aucun code en dur) : les deux communes les plus observées
 * sous la garde de volume du calendrier (au-delà, la route sert un dégradé honnête), et les deux
 * moins observées.
 */
import { vm } from '@/lib/dbSchema'
import { TERRITOIRE_POINTS_TOO_LARGE_THRESHOLD } from '@/lib/territoireVolumeCore'
import { champ } from '../lectures'
import { absente, serie, valeur, type Contexte, type Paire, type Point } from '../types'

const DIRECTE =
  'aucun cache serveur de résultat ; en-têtes CACHE_AGGREGATES sans effet sur un fetch Node à ' +
  'l’origine, qui ne tient pas de cache HTTP et n’envoie pas de If-None-Match'

/** `$1` : code INSEE, `$2` : règnes du périmètre (vide = tous). */
export const sqlVmParMois = () => `
  SELECT an_obs::int AS an, mois_obs::int AS mois, SUM(nb_obs)::bigint AS n
    FROM ${vm('observatoire_commune')}
   WHERE insee = $1
     AND (cardinality($2::text[]) = 0 OR regne = ANY($2::text[]))
   GROUP BY 1, 2
   ORDER BY 1, 2`

const D3: Paire = {
  id: 'D3',
  question: 'Le calendrier d’une zone égale-t-il sa VM ?',
  etageCher:
    'La fixture F-diff prouve la règle (harnais des routes, AC1) ; la paire vérifie que la couche réellement ' +
    'construite et la VM rafraîchie après elle s’accordent sur l’instance, avec leur volume et leurs dates, ' +
    'qu’il faudrait inventer pour la fixturer.',
  budgetLignes: 50_000,
  prerequis: {
    relations: ['diffusion.obs_zone_publique', 'observatoire_commune', 'territoire_stats_summary'],
    territoires: ['com'],
  },
  cotes: {
    A: {
      nature: 'route',
      surfaces: [
        {
          nom: 'calendrier de la page commune (GET /api/territoires/calendar?type=com&code=…&metric=obs, jours sommés par mois)',
          lecture: { mode: 'directe', pourquoi: DIRECTE },
        },
      ],
    },
    B: {
      nature: 'sql',
      surfaces: [
        {
          nom: 'VM zonale observatoire_commune : SUM(nb_obs) par (an, mois) de la commune',
          lecture: { mode: 'directe', pourquoi: 'lecture SQL de la VM, aucun cache' },
        },
      ],
    },
  },

  async mesurer(ctx) {
    const a: Point[] = []
    const b: Point[] = []
    for (const code of await echantillonCommunes(ctx)) {
      const r = await ctx.get(`/api/territoires/calendar?type=com&code=${encodeURIComponent(code)}&metric=obs`)
      const jours = champ(r.corps, 'days')
      const parMoisA = new Map<string, number>()
      if (r.statut === 200 && Array.isArray(jours) && champ(r.corps, 'degrade') === undefined) {
        ctx.compter(jours.length)
        for (const j of jours as { day?: string; value?: number }[]) {
          const cle = String(j.day ?? '').slice(0, 7)
          parMoisA.set(cle, (parMoisA.get(cle) ?? 0) + Number(j.value ?? 0))
        }
      }
      const lignes = await ctx.sql<{ an: number; mois: number; n: string | number }>(sqlVmParMois(), [code, [...ctx.perimetre.regnes]])
      ctx.compter(lignes.length)
      const parMoisB = new Map(lignes.map((l) => [`${l.an}-${String(l.mois).padStart(2, '0')}`, Number(l.n)]))
      const mois = [...new Set([...parMoisA.keys(), ...parMoisB.keys()])].sort()
      const servi = r.statut === 200 && Array.isArray(jours) && champ(r.corps, 'degrade') === undefined
      for (const m of mois) {
        const cle = `${code} · ${m}`
        a.push({ cle, v: servi ? valeur(parMoisA.get(m) ?? 0) : absente(r.statut === 200 ? 'calendrier dégradé' : `calendrier en ${r.statut}`) })
        b.push({ cle, v: valeur(parMoisB.get(m) ?? 0) })
      }
    }
    return { A: serie(a), B: serie(b) }
  },
}

/** Deux communes les plus observées sous la garde de volume, et deux moins observées. */
export async function echantillonCommunes(ctx: Contexte): Promise<string[]> {
  const lignes = await ctx.sql<{ code: string }>(
    // Sous un SELECT englobant : `exigerLecture` (infra.ts) refuse une requête qui commence par une
    // parenthèse (constaté sur la démo le 2026-10-12, D3 indéterminée).
    `SELECT code FROM (
       (SELECT code FROM ${vm('territoire_stats_summary')} WHERE area_type = 'com' AND nb_obs > 0 AND nb_obs <= $1 ORDER BY nb_obs DESC, code LIMIT 2)
       UNION
       (SELECT code FROM ${vm('territoire_stats_summary')} WHERE area_type = 'com' AND nb_obs > 0 ORDER BY nb_obs ASC, code LIMIT 2)
     ) echantillon`,
    [TERRITOIRE_POINTS_TOO_LARGE_THRESHOLD],
  )
  ctx.compter(lignes.length)
  return [...new Set(lignes.map((l) => String(l.code)))].sort()
}

export default D3
