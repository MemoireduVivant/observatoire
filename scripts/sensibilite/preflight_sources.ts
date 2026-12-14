// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Pré-vol des sources (story `backlog-sensibilite-8`, AC3 et AC4).
 *
 *   npx tsx scripts/sensibilite/preflight_sources.ts [--cible-env .env.local] [--inventaire-mdv] [--sortie <dossier>]
 *
 * À jouer AVANT de construire la couche, après le cœur et l'adaptateur (`couche_diffusion.sql`
 * puis `adaptateur_web.sql` ou `adaptateur_mdv.sql`). Lit les vues de contrat, donc vaut pour une
 * base `web` comme pour une base `mdv`, et liste :
 *   - les sources sans déclaration, avec leur nombre d'observations (rien d'elles ne sera diffusé) ;
 *   - les observations d'une source non inscrite (`id_source` NULL : rejouer l'adaptateur `mdv`) ;
 *   - les déclarations `niveau_calcule` dont des observations n'ont pas d'identifiant SINP (D8-7) ;
 *   - les lignes de `sensi.grain_declare_source` sans observation (un réimport `mdv` vide la table
 *     des observations et change leurs identifiants).
 * `--inventaire-mdv` relève en plus ce que contient une base `mdv` (référentiels, grilles, sources,
 * `is_sensitive`, `gbif_id` vides, SRID) et le confronte au relevé statique du DDL de `mdv-pipeline`.
 *
 * Rien ne bloque : le code de retour est 0 même avec des sources non déclarées (D-R3). Lecture
 * seule : chaque instruction passe par `instructionPermise()` (`preflight_couche.ts`).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { Client } from 'pg'
import { argument, connecter, lireBase } from './moteur/connexion'
import { instructionPermise } from './preflight_couche'
import {
  confronterInventaire,
  rapportSources,
  type BilanInventaire,
  type InventaireMdv,
  type LigneSource,
  type RapportSources,
} from './rapportSources'

const RACINE = path.resolve(__dirname, '..', '..')

async function lire<T>(c: Client, sql: string, params: unknown[] = []): Promise<T[]> {
  if (!instructionPermise(sql)) throw new Error('Instruction refusée par le garde-fou de lecture.')
  return (await c.query(sql, params)).rows as T[]
}

/** Les sources vues par les vues de contrat, et les floutages déclarés sans observation. */
export async function sonderSources(c: Client): Promise<RapportSources> {
  const presentes = (await lire<{ ok: boolean }>(c, `SELECT to_regclass('sensi.source_obs') IS NOT NULL
      AND to_regclass('sensi.declaration_source') IS NOT NULL AS ok`))[0].ok
  if (!presentes) throw new Error('Vues de contrat absentes : jouer couche_diffusion.sql puis son adaptateur (docs/installation.md, étape 13).')
  const lignes = await lire<LigneSource>(c, `SELECT s.id_source, count(*)::int AS observations,
         count(s.unique_id_sinp)::int AS avec_sinp, d.traitement
    FROM sensi.source_obs s
    LEFT JOIN sensi.declaration_source d ON d.id_source = s.id_source
   GROUP BY s.id_source, d.traitement`)
  const [{ n }] = await lire<{ n: number }>(c, `SELECT count(*)::int AS n FROM sensi.grain_declare_source g
     WHERE NOT EXISTS (SELECT 1 FROM sensi.source_obs s WHERE s.id_synthese = g.id_synthese)`)
  return rapportSources(lignes, n)
}

const enObjet = (rows: Array<{ k: string; n: number }>) => Object.fromEntries(rows.map((r) => [r.k, r.n]))

/** Ce que contient une base `mdv`, par le catalogue puis par des comptes (AC4). */
export async function inventaireMdv(c: Client): Promise<InventaireMdv> {
  const noms = ['mdv.observation', 'mdv.ref_geo', 'mdv.cor_obs_areas', 'mdv.taxref', 'gn_synthese.synthese',
    'ref_nomenclatures.t_nomenclatures', 'taxonomie.taxref', 'sensi.source_mdv']
  const relations = Object.fromEntries(
    (await lire<{ k: string; ok: boolean }>(c, 'SELECT k, to_regclass(k) IS NOT NULL AS ok FROM unnest($1::text[]) AS k', [noms])).map((r) => [r.k, r.ok]),
  )
  const vide: InventaireMdv = { relations, ref_geo: {}, rattachements: {}, sources: {}, observations: 0, is_sensitive_vrai: 0, gbif_id_vide: 0, srid: {} }
  if (!relations['mdv.observation'] || !relations['mdv.ref_geo']) return vide
  const ref_geo = enObjet(await lire(c, 'SELECT type_code AS k, count(*)::int AS n FROM mdv.ref_geo GROUP BY 1 ORDER BY 1'))
  const rattachements = relations['mdv.cor_obs_areas']
    ? enObjet(await lire(c, `SELECT a.type_code AS k, count(*)::int AS n FROM mdv.cor_obs_areas c
        JOIN mdv.ref_geo a ON a.id_area = c.area_id GROUP BY 1 ORDER BY 1`))
    : {}
  const sources = enObjet(await lire(c, 'SELECT source AS k, count(*)::int AS n FROM mdv.observation GROUP BY 1 ORDER BY 1'))
  const [obs] = await lire<{ n: number; sensibles: number; sans_gbif: number }>(c, `SELECT count(*)::int AS n,
      count(*) FILTER (WHERE is_sensitive)::int AS sensibles, count(*) FILTER (WHERE gbif_id IS NULL)::int AS sans_gbif
    FROM mdv.observation`)
  const srid = Object.fromEntries(
    (await lire<{ k: string; s: number }>(c, `SELECT f_table_schema || '.' || f_table_name || '.' || f_geometry_column AS k, srid AS s
       FROM geometry_columns WHERE f_table_schema = 'mdv'`)).map((r) => [r.k, r.s]),
  )
  return { relations, ref_geo, rattachements, sources, observations: obs.n, is_sensitive_vrai: obs.sensibles, gbif_id_vide: obs.sans_gbif, srid }
}

export function afficherRapport(r: RapportSources): void {
  console.log('Sources vues par les vues de contrat :')
  for (const s of r.sources) {
    console.log(`  ${s.id_source === null ? 'non inscrite' : `n° ${s.id_source}`} : ${s.observations} observation(s), ${s.traitement ?? 'non déclarée'}`)
  }
  if (r.avertissements.length === 0) console.log('✓ chaque source est déclarée, rien à signaler')
  for (const a of r.avertissements) console.log(`⚠️  ${a}`)
}

export function afficherInventaire(inv: InventaireMdv, bilan: BilanInventaire): void {
  console.log(`\nInventaire mdv : ${inv.observations} observation(s), ref_geo ${JSON.stringify(inv.ref_geo)}`)
  for (const c of bilan.confrontations) console.log(`  ${c.concorde ? '=' : '≠'} ${c.quoi} : relevé ${c.statique}, mesuré ${c.mesure}`)
  for (const m of bilan.manques) console.log(`  · ${m}`)
}

async function principal(): Promise<void> {
  const fichierEnv = argument('--cible-env', path.join(RACINE, '.env.local'))!
  const sortie = argument('--sortie')
  const base = lireBase(fichierEnv)
  const c = await connecter(base)
  try {
    const ctx = (await lire<{ b: string; u: string }>(c, 'SELECT current_database() AS b, current_user AS u'))[0]
    console.log(`Base ${ctx.b} (${base.host}:${base.port}), rôle ${ctx.u}\n`)
    const rapport: Record<string, unknown> = { base: `${base.host}:${base.port}/${ctx.b}`, le: new Date().toISOString() }
    rapport.sources = await sonderSources(c)
    afficherRapport(rapport.sources as RapportSources)
    if (process.argv.includes('--inventaire-mdv')) {
      const inv = await inventaireMdv(c)
      const bilan = confronterInventaire(inv)
      afficherInventaire(inv, bilan)
      rapport.inventaire_mdv = { ...inv, ...bilan }
    }
    if (sortie) {
      mkdirSync(sortie, { recursive: true })
      const fichier = path.join(sortie, `preflight-sources-${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
      writeFileSync(fichier, JSON.stringify(rapport, null, 2) + '\n')
      console.log(`\nRapport : ${path.relative(RACINE, fichier)}`)
    }
  } finally {
    await c.end()
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  principal().catch((e: Error) => {
    console.error(`✗ ${e.message}`)
    process.exit(1)
  })
}
