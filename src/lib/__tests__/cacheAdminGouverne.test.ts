// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde statique — **le `max-age` navigateur ne s'aligne pas sur 24 h là où le contenu
 * change au clic d'un admin.**
 *
 * Origine : revue adverse de `backlog-fiches-cache-24h-dedup-catalogue` (2026-08-31). T1 a
 * porté `CACHE_AGGREGATES['Cache-Control']` de `max-age=3600` à `max-age=86400` sur la foi
 * d'un raisonnement exact — « ces données ne changent qu'au REFRESH MATERIALIZED VIEW » —
 * qui est **faux de deux des 42 routes** qui importent la constante :
 *
 *   · `/api/choropleth-ui` ne sert AUCUN agrégat : quatre valeurs d'`admin_config` résolues
 *     (composition du panneau « Couches », défaut choroplèthe, rampes, rangs autorisés) ;
 *   · `/api/especes/catalogue` applique `perimetre_regnes` **en sortie de cache serveur**,
 *     geste dont le commentaire du fichier dit explicitement qu'il existe pour « rendre le
 *     réglage immédiat », et se fait invalider par `revalidateTag(CATALOGUE_CACHE_TAG)`.
 *
 * À 24 h de cache navigateur, ces deux soins sont annulés côté client : l'admin enregistre,
 * le POST rend 200, la ligne est écrite en base, et le panneau (ou le règne décoché) ne bouge
 * pas d'une journée — chez le visiteur ET chez l'admin qui vient de cliquer. Rien ne casse,
 * rien ne rougit : c'est un **échec muet**, de la famille d'`APP_DEFAULT_WORLD` transformant
 * un réglage admin en no-op.
 *
 * ⚠️ Ce que cette garde attrape, et qu'un test de route ne peut pas voir : le geste
 * « harmoniser les constantes » d'un futur développeur qui lira deux `Cache-Control` divergents
 * dans `cacheHeaders.ts` et les alignera par réflexe de propreté. Le test de headers de
 * `choropleth-ui.test.ts` mord sur cette route-là ; celui-ci mord sur la **classe**, y compris
 * si une troisième route gouvernée par un réglage admin rejoint la liste ci-dessous.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { stripComments } from '@/test/stripComments'
import { CACHE_AGGREGATES, CACHE_AGGREGATES_ADMIN } from '@/lib/cacheHeaders'

/** Routes dont la réponse est gouvernée par un réglage `admin_config` appliqué EN AVAL du
 *  cache serveur. Y ajouter une ligne est le geste attendu quand une telle route apparaît. */
const ROUTES_GOUVERNEES_PAR_ADMIN = [
  'src/app/api/choropleth-ui/route.ts',
  'src/app/api/especes/catalogue/route.ts',
] as const

function lireSansCommentaires(rel: string): string {
  return stripComments(readFileSync(resolve(process.cwd(), rel), 'utf8'))
}

describe('Cache HTTP — routes gouvernées par un réglage admin', () => {
  it('les deux constantes NE SONT PAS alignées (86400 pour les agrégats, 3600 pour les réglages)', () => {
    expect(CACHE_AGGREGATES['Cache-Control']).toContain('max-age=86400')
    expect(CACHE_AGGREGATES_ADMIN['Cache-Control']).toContain('max-age=3600')
    // La divergence EST le contrat : si un jour ces deux valeurs redeviennent égales, ce n'est
    // pas une simplification, c'est le retour du bug.
    expect(CACHE_AGGREGATES_ADMIN['Cache-Control']).not.toEqual(CACHE_AGGREGATES['Cache-Control'])
  })

  it('`CACHE_AGGREGATES_ADMIN` hérite du reste de `CACHE_AGGREGATES` (netlify-vary compris)', () => {
    // Le spread est ce qui évite une seconde vérité sur la clé de cache CDN : seul le
    // `Cache-Control` diverge, jamais le `netlify-vary`.
    expect(CACHE_AGGREGATES_ADMIN['netlify-vary']).toBe(CACHE_AGGREGATES['netlify-vary'])
    expect(CACHE_AGGREGATES_ADMIN['Cache-Control']).toContain('s-maxage=86400')
    expect(CACHE_AGGREGATES_ADMIN['Cache-Control']).toContain('stale-while-revalidate=604800')
  })

  it.each(ROUTES_GOUVERNEES_PAR_ADMIN)(
    '%s sert `CACHE_AGGREGATES_ADMIN` et jamais `CACHE_AGGREGATES` nu',
    (rel) => {
      const src = lireSansCommentaires(rel)
      expect(src).toContain('CACHE_AGGREGATES_ADMIN')
      // `CACHE_AGGREGATES` non suivi de `_` : attrape l'import comme le call-site, et laisse
      // passer `CACHE_AGGREGATES_ADMIN` / `_GEO` / `_STATS`.
      expect(src).not.toMatch(/CACHE_AGGREGATES(?!_)/)
    },
  )

  it('contrôle anti-tautologie : le motif détecterait bien un retour à `CACHE_AGGREGATES` nu', () => {
    // Sans ce cas, la garde ci-dessus serait verte sur un motif qui ne matche jamais rien.
    expect("headers: CACHE_AGGREGATES }").toMatch(/CACHE_AGGREGATES(?!_)/)
    expect("headers: CACHE_AGGREGATES_ADMIN }").not.toMatch(/CACHE_AGGREGATES(?!_)/)
  })
})
