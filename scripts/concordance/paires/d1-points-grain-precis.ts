// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// Les routes de points ne servent-elles que le grain précis ?
/**
 * D1 (série diffusion, story `backlog-sensibilite-5a`, AC6) : la carte de points de la fiche espèce
 * contre la couche de diffusion, pour les mêmes espèces. Identifiant `D1` et non `P4` : P4 à P9 sont
 * réservés au lot 3 de la concordance (`backlog-concordance-1-garde-ci.md`).
 *
 * Deux points par espèce :
 *   · « dessinés » : `features.length` de `/api/especes/{cd}/points/` contre le nombre
 *     d'observations `precis` à géométrie ponctuelle de la couche (même plafond de 25 000) ;
 *   · « non ponctuelles » : `meta.nb_non_ponctuelles` contre les observations diffusées hors de ce
 *     grain. Un point qui fuirait (un grain `commune` dessiné) fait diverger les deux à la fois.
 *
 * Côté B : SQL direct sur `diffusion.obs_diffusion`, écrit ici et NON pris à l'accesseur (comparer
 * l'accesseur à lui-même ne prouverait rien), même double jointure TaxRef, même périmètre de
 * règnes que le visiteur, même `date_min IS NOT NULL`.
 *
 * ÉTAGE CHER : la fixture F-diff prouve la RÈGLE (harnais des routes, AC3). Cette paire vérifie la
 * base réelle : la couche effectivement construite sur l'instance, ses sources déclarées, ses grains.
 * Sans couche (instance non construite), NON APPLICABLE, jamais rouge.
 *
 * ÉCHANTILLON, calculé sur le feed servi (aucun `cd_ref` en dur) : les espèces les plus observées
 * sous le plafond de points, et les moins observées (là où un grain sensible pèse le plus).
 */
import { champ, lireCatalogue, lireNombre, parVolume } from '../lectures'
import { absente, serie, valeur, type Paire, type Point } from '../types'
import type { EspeceCatalogue } from '@/types/espece-catalogue'

const MAX_POINTS = 25_000

const DIRECTE =
  'aucun cache serveur de résultat ; en-têtes CACHE_AGGREGATES_GEO sans effet sur un fetch Node à ' +
  'l’origine, qui ne tient pas de cache HTTP et n’envoie pas de If-None-Match'

/** Comptes de la couche pour une espèce seule (`sse` absent), au périmètre de règnes du tenant. */
const SQL_COUCHE = `
  SELECT count(*) FILTER (WHERE o.sensi_grain = 'precis' AND o.geom_point IS NOT NULL)::int     AS dessines,
         count(*) FILTER (WHERE NOT (o.sensi_grain = 'precis' AND o.geom_point IS NOT NULL))::int AS non_ponctuelles
    FROM diffusion.obs_diffusion o
    JOIN taxonomie.taxref t    ON t.cd_nom    = o.cd_nom
    JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
   WHERE tref.cd_ref = $1
     AND o.date_min IS NOT NULL
     AND (cardinality($2::text[]) = 0 OR tref.regne = ANY($2::text[]))`

const D1: Paire = {
  id: 'D1',
  question: 'Les routes de points ne servent-elles que le grain précis ?',
  etageCher:
    'La fixture F-diff prouve la règle (harnais des routes) ; la paire vérifie la couche réellement ' +
    'construite sur l’instance, avec ses sources déclarées et ses grains, qu’il faudrait inventer pour la fixturer.',
  // Le feed du catalogue (partagé avec P1) et, par espèce, au plus 25 000 points.
  budgetLignes: 200_000,
  prerequis: {
    // Sans couche, la route rend 503 `diffusion_indisponible` : rien à comparer.
    relations: ['diffusion.obs_diffusion', 'observatoire_especes_catalogue'],
  },
  cotes: {
    A: {
      nature: 'route',
      surfaces: [
        {
          nom: 'carte de points de la fiche espèce (GET /api/especes/[cd_ref]/points/, features et meta.nb_non_ponctuelles)',
          lecture: { mode: 'directe', pourquoi: DIRECTE },
        },
      ],
    },
    B: {
      nature: 'sql',
      surfaces: [
        {
          nom: 'couche de diffusion, diffusion.obs_diffusion : grain precis à point, et le reste du diffusé',
          lecture: { mode: 'directe', pourquoi: 'lecture SQL de la couche figée, aucun cache' },
        },
      ],
    },
  },

  async mesurer(ctx) {
    const echantillon = echantillonner(await lireCatalogue(ctx))
    const a: Point[] = []
    const b: Point[] = []
    for (const e of echantillon) {
      const cle = `${e.nom_valide ?? '(sans nom)'} (${e.cd_ref})`
      const r = await ctx.get(`/api/especes/${e.cd_ref}/points/`)
      const features = champ(r.corps, 'features')
      ctx.compter(Array.isArray(features) ? features.length : 1)
      if (r.statut === 200 && Array.isArray(features)) {
        a.push({ cle: `${cle} · dessinés`, v: valeur(features.length) })
        a.push({ cle: `${cle} · non ponctuelles`, v: lireNombre(champ(r.corps, 'meta', 'nb_non_ponctuelles'), 'meta.nb_non_ponctuelles') })
      } else {
        a.push({ cle: `${cle} · dessinés`, v: absente(`points en ${r.statut}`) })
        a.push({ cle: `${cle} · non ponctuelles`, v: absente(`points en ${r.statut}`) })
      }
      const [c] = await ctx.sql<{ dessines: number; non_ponctuelles: number }>(SQL_COUCHE, [e.cd_ref, [...ctx.perimetre.regnes]])
      ctx.compter(1)
      b.push({ cle: `${cle} · dessinés`, v: valeur(Math.min(c?.dessines ?? 0, MAX_POINTS)) })
      b.push({ cle: `${cle} · non ponctuelles`, v: valeur(c?.non_ponctuelles ?? 0) })
    }
    return { A: serie(a), B: serie(b) }
  },
}

/** Échantillon déterministe : espèces seules, trois plus observées sous le plafond, trois moins observées. */
export function echantillonner(feed: readonly EspeceCatalogue[]): EspeceCatalogue[] {
  const especes = feed
    .filter((e) => !('cd_ref_sp' in e) || e.cd_ref_sp === e.cd_ref)
    .filter((e) => (e.nb_obs ?? 0) > 0 && (e.nb_obs ?? 0) <= MAX_POINTS)
    .sort(parVolume)
  const choisis = new Map<number, EspeceCatalogue>()
  for (const e of [...especes.slice(0, 3), ...especes.slice(-3)]) choisis.set(e.cd_ref, e)
  return [...choisis.values()]
}

export default D1
