// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Brouillon de relecture des noms français (story `backlog-noms-fr-1`, T5). LECTURE SEULE.
 *
 *   npx tsx scripts/noms-fr/brouillon.ts [sortie.csv]
 *
 * Lit la base de `.env.local` et écrit (défaut : `sorties/noms-fr/relecture-<base>.csv`) un CSV
 * que le relecteur tranche ligne à ligne (garder, corriger, rejeter) selon les règles du guide
 * `docs/conventions/noms-francais.md`. Les lignes validées entrent dans
 * `src/lib/nomsFr/noms-fr.tsv` avec leur `source`.
 *
 * Colonnes : celles du TSV (`cd_ref`, `rang`, `lb_nom`, `nom_fr`, `source`), puis
 * `brouillon_taxref`, `nb_obs`, `statut`, `relecteur`, `note` (format de l'atelier, D-N15).
 * Séparateur `;`, UTF-8 avec BOM : un tableur français l'ouvre tel quel.
 *
 * Trois blocs, dans l'ordre où relire :
 *  1. `manquant` : valeurs supra des données absentes du fichier, par rang puis observations ;
 *     `brouillon_taxref` = `nom_vern` TaxRef du taxon de référence, jamais recopié d'office.
 *  2. `espece` : noms principaux qui gardent une parenthèse, et multi-noms du top 100 ;
 *     `note` = le titre actuel et les autres noms.
 *  3. `existant` : entrées du fichier présentes dans les données, nom actuel prérempli (Q-N1).
 */
import fs from 'fs'
import path from 'path'
import { NOMS_FR_SUPRA } from '../../src/lib/nomsFr/nomsFr.genere'
import { nomVernaculairePrincipal, nomsVernaculairesSecondaires } from '../../src/lib/nomVernaculaire'
import { relectureParDefaut } from './enrichir-inat'

const RANGS = ['regne', 'phylum', 'classe', 'ordre', 'famille'] as const
type Rang = (typeof RANGS)[number]
const RANG_ID: Record<Rang, string> = { regne: 'KD', phylum: 'PH', classe: 'CL', ordre: 'OR', famille: 'FM' }
const TOP_ESPECES = 100

export interface ValeurSupra {
  rang: Rang
  lbNom: string
  nbObs: number
  /** `cd_ref` TaxRef quand UN SEUL taxon valide porte ce nom à ce rang ; sinon `null`, jamais deviné. */
  cdRef: number | null
  nomVernTaxref: string | null
}

export interface EspeceLue {
  cdRef: number
  lbNom: string
  nomVern: string | null
  nbObs: number
}

export interface LigneRelecture {
  cd_ref: string
  rang: string
  lb_nom: string
  nom_fr: string
  source: string
  brouillon_taxref: string
  nb_obs: string
  statut: 'manquant' | 'espece' | 'existant'
  relecteur: string
  note: string
}

export const COLONNES_RELECTURE: (keyof LigneRelecture)[] = [
  'cd_ref', 'rang', 'lb_nom', 'nom_fr', 'source', 'brouillon_taxref', 'nb_obs', 'statut', 'relecteur', 'note',
]

const vide = { relecteur: '', note: '' }

export function construireRelecture(
  supra: readonly ValeurSupra[],
  especes: readonly EspeceLue[],
  noms: Record<Rang, Record<string, string>> = NOMS_FR_SUPRA,
): LigneRelecture[] {
  const parRangPuisObs = (a: ValeurSupra, b: ValeurSupra) =>
    RANGS.indexOf(a.rang) - RANGS.indexOf(b.rang) || b.nbObs - a.nbObs || (a.lbNom < b.lbNom ? -1 : 1)
  const connu = (v: ValeurSupra) => Object.hasOwn(noms[v.rang], v.lbNom)
  const ligneSupra = (v: ValeurSupra, statut: 'manquant' | 'existant'): LigneRelecture => ({
    cd_ref: v.cdRef === null ? '' : String(v.cdRef),
    rang: v.rang,
    lb_nom: v.lbNom,
    nom_fr: statut === 'existant' ? noms[v.rang][v.lbNom] : '',
    source: statut === 'existant' ? 'seed-2026-06-23' : '',
    brouillon_taxref: v.nomVernTaxref ?? '',
    nb_obs: String(v.nbObs),
    statut,
    ...vide,
    note: v.cdRef === null ? 'cd_ref introuvable ou ambigu dans TaxRef à ce rang' : '',
  })

  const manquants = supra.filter((v) => !connu(v)).sort(parRangPuisObs).map((v) => ligneSupra(v, 'manquant'))
  const existants = supra.filter(connu).sort(parRangPuisObs).map((v) => ligneSupra(v, 'existant'))

  const top = new Set([...especes].sort((a, b) => b.nbObs - a.nbObs).slice(0, TOP_ESPECES).map((e) => e.cdRef))
  const aRelire = especes
    .filter((e) => (nomVernaculairePrincipal(e.nomVern) ?? '').includes('(') ||
      (top.has(e.cdRef) && nomsVernaculairesSecondaires(e.nomVern).length > 0))
    .sort((a, b) => b.nbObs - a.nbObs)
    .map((e): LigneRelecture => ({
      cd_ref: String(e.cdRef),
      rang: 'espece',
      lb_nom: e.lbNom,
      nom_fr: '',
      source: '',
      brouillon_taxref: e.nomVern ?? '',
      nb_obs: String(e.nbObs),
      statut: 'espece',
      ...vide,
      note: `titre actuel : ${nomVernaculairePrincipal(e.nomVern) ?? e.lbNom}` +
        (nomsVernaculairesSecondaires(e.nomVern).length ? ` ; aussi : ${nomsVernaculairesSecondaires(e.nomVern).join(', ')}` : ''),
    }))

  return [...manquants, ...aRelire, ...existants]
}

const champCsv = (v: string) => (/[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

export function versCsv(lignes: readonly LigneRelecture[]): string {
  const corps = [COLONNES_RELECTURE.join(';'), ...lignes.map((l) => COLONNES_RELECTURE.map((c) => champCsv(l[c])).join(';'))]
  return '﻿' + corps.join('\r\n') + '\r\n'
}

function loadEnvLocal(): void {
  const envPath = path.join(__dirname, '..', '..', '.env.local')
  if (!fs.existsSync(envPath)) return
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const i = t.indexOf('=')
    if (i === -1) continue
    const k = t.slice(0, i).trim()
    const v = t.slice(i + 1).trim().replace(/^["']|["']$/g, '')
    if (k && !(k in process.env)) process.env[k] = v
  }
}

async function main(): Promise<void> {
  loadEnvLocal()
  // Imports différés : `dbSchema.ts` fige `DB_SCHEMA` à l'évaluation du module.
  const { vm } = await import('../../src/lib/dbSchema')
  const { Client } = await import('pg')
  const client = new Client({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 5432),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
  })
  await client.connect()
  try {
    await client.query('SET default_transaction_read_only = on')
    await client.query('SET jit = off')
    const catalogue = vm('observatoire_especes_catalogue')

    const supra: ValeurSupra[] = []
    for (const rang of RANGS) {
      // `rang` vient de la constante RANGS (whitelist), jamais d'une entrée : interpolable.
      const { rows } = await client.query<{ nom: string; obs: string; cd_ref: string | null; nom_vern: string | null }>(
        `WITH v AS (SELECT ${rang} AS nom, SUM(nb_obs) AS obs FROM ${catalogue}
                     WHERE ${rang} IS NOT NULL AND ${rang} <> '' GROUP BY 1),
              t AS (SELECT lb_nom, MIN(cd_ref) AS cd_ref, MIN(nom_vern) AS nom_vern, COUNT(*) AS n
                      FROM taxonomie.taxref WHERE id_rang = $1 AND cd_nom = cd_ref GROUP BY lb_nom)
         SELECT v.nom, v.obs, CASE WHEN t.n = 1 THEN t.cd_ref END AS cd_ref,
                CASE WHEN t.n = 1 THEN t.nom_vern END AS nom_vern
           FROM v LEFT JOIN t ON t.lb_nom = v.nom`,
        [RANG_ID[rang]],
      )
      for (const r of rows) {
        supra.push({ rang, lbNom: r.nom, nbObs: Number(r.obs), cdRef: r.cd_ref === null ? null : Number(r.cd_ref), nomVernTaxref: r.nom_vern })
      }
    }

    const { rows: esp } = await client.query<{ cd_ref: string; lb_nom: string; nom_vern: string | null; obs: string }>(
      `SELECT cd_ref_sp AS cd_ref,
              (array_agg(nom_valide ORDER BY (cd_ref = cd_ref_sp) DESC, cd_ref))[1] AS lb_nom,
              (array_agg(nom_vern   ORDER BY (cd_ref = cd_ref_sp) DESC, cd_ref))[1] AS nom_vern,
              SUM(nb_obs) AS obs
         FROM ${catalogue} WHERE cd_ref_sp IS NOT NULL GROUP BY cd_ref_sp`,
    )
    const especes = esp.map((r) => ({ cdRef: Number(r.cd_ref), lbNom: r.lb_nom, nomVern: r.nom_vern, nbObs: Number(r.obs) }))

    const lignes = construireRelecture(supra, especes)
    const sortie = process.argv[2] ?? relectureParDefaut()
    fs.mkdirSync(path.dirname(sortie), { recursive: true })
    fs.writeFileSync(sortie, versCsv(lignes))
    const compte = (s: string) => lignes.filter((l) => l.statut === s).length
    console.log(`${path.relative(process.cwd(), sortie)} : ${compte('manquant')} valeurs supra manquantes, ` +
      `${compte('espece')} espèces à relire, ${compte('existant')} entrées existantes (Q-N1).`)
  } finally {
    await client.end()
  }
}

if (process.argv[1] && /noms-fr[\\/]brouillon\.ts$/.test(process.argv[1])) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
