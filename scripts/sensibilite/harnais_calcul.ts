// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Harnais de la fixture F-calc (story `backlog-sensibilite-0`, AC1).
 *
 *   npx tsx scripts/sensibilite/harnais_calcul.ts [--nettoyer-restes]
 *
 * Mêmes options de connexion que le harnais F-diff (`--connexion`, `--base`, `--env`), même base
 * `sensi_fixture`, même rôle `sensi_harnais`.
 *
 * Un passage :
 *   1. crée les schémas GeoNature de la fixture (`fixture-calc/schema_calc.sql`, `donnees.sql`) ;
 *   2. vérifie que l'année courante est dans la fenêtre des attendus (`fixture.parametres`) : le
 *      moteur lit `CURRENT_TIMESTAMP`, on ne peut pas figer sa date ;
 *   3. vérifie que l'installation REFUSE un `gn_sensitivity` qu'elle n'a pas posé (module natif),
 *      puis un référentiel que le moteur laisserait inerte (règle à cheval sur le 31 décembre,
 *      critère hors moteur) ;
 *   4. installe le moteur avec le VRAI code d'installation (`installer_moteur.ts`), depuis le
 *      référentiel portable `referentiel.json` : les identifiants adverses de la fixture
 *      éprouvent la résolution par clés portables ;
 *   5. calcule avec le VRAI SQL (`calculNiveau.ts`) et compare chaque observation aux attendus ;
 *   6. réinstalle et recalcule : l'installation est rejouable, le résultat ne bouge pas ;
 *   7. lot B, de bout en bout : définit la couche de diffusion (`couche_diffusion.sql`, story 3),
 *      écrit le niveau avec le VRAI script (`ecrire_niveau.ts`) en répétition puis pour de bon,
 *      le rejoue, construit la couche et compare chaque observation à son grain, son origine et
 *      son escalade attendus ;
 *   8. supprime tout dans `finally`.
 *
 * ⚠️ La base `sensi_fixture` est partagée avec les harnais F-diff et des rôles. Ce harnais refuse
 *    de démarrer si des schémas de fixture existent déjà (un autre passage peut être en cours) ;
 *    `--nettoyer-restes` les supprime s'ils portent le marqueur de la fixture.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { Client } from 'pg'
import { FICHIER_COUCHE, FICHIERS_ADAPTATEUR, SCHEMAS_FIXTURE, definirCouche, connecterHarnais, nettoyer, verifierTerrainVierge } from './harnais_fixture'
import { ecrireNiveau } from './moteur/ecrire_niveau'
import { Refus, installer } from './moteur/installer_moteur'
import { sqlCalculNiveau, type LigneCalcul } from './moteur/calculNiveau'
import { FICHIER_MOTEUR } from './moteur/moteurVersion'
import type { ReferentielPortable } from './moteur/referentielPortable'

const RACINE = path.resolve(__dirname, '..', '..')
const DOSSIER = path.join(RACINE, 'scripts', 'sensibilite', 'fixture-calc')
const SCHEMAS = [...SCHEMAS_FIXTURE, 'gn_sensitivity']

interface Attendu {
  cas: string
  id_synthese: number
  cd_ref: number | null
  niveau_strict: string | null
  niveau_prudent: string | null
  niveau: string | null
  origine: string
  motif: string
  couche: { grain: string; origine: string; escalade: boolean; motif: string } | null
}

/** Date de référence passée à la construction de la couche (la couche ne lit jamais l'horloge). */
const DATE_REFERENCE = '2026-10-07'
const SOURCE = 9001

const lire = (f: string) => readFileSync(path.join(DOSSIER, f), 'utf8')

async function jouer(c: Client, f: string): Promise<void> {
  await c.query(lire(f))
  console.log(`✓ ${path.relative(RACINE, path.join(DOSSIER, f))} joué`)
}

async function toutSupprimer(c: Client): Promise<void> {
  await c.query('DROP SCHEMA IF EXISTS gn_sensitivity CASCADE')
  await nettoyer(c)
}

/** La définition de la vue telle qu'écrite dans le fichier du moteur, comparée à celle installée. */
function vueDuFichier(): string {
  const m = readFileSync(FICHIER_MOTEUR, 'utf8').match(/CREATE MATERIALIZED VIEW \S+ AS\n([\s\S]*?)\nWITH NO DATA;/)
  if (!m) throw new Error('gn_sensitivity.sql : définition de la vue introuvable.')
  return m[1]
}

function comparer(lignes: LigneCalcul[], attendus: Attendu[]): number {
  const parId = new Map(lignes.map((l) => [l.id_synthese, l]))
  let echecs = 0
  for (const a of attendus) {
    const l = parId.get(a.id_synthese)
    const obtenu = l
      ? { cd_ref: l.cd_ref, niveau_strict: l.niveau_strict, niveau_prudent: l.niveau_prudent, niveau: l.niveau, origine: l.origine }
      : null
    const attendu = { cd_ref: a.cd_ref, niveau_strict: a.niveau_strict, niveau_prudent: a.niveau_prudent, niveau: a.niveau, origine: a.origine }
    const ok = JSON.stringify(obtenu) === JSON.stringify(attendu)
    if (!ok) echecs++
    console.log(
      `${ok ? '✓' : '✗'} ${a.cas} obs ${a.id_synthese} : ${a.niveau ?? 'aucun'} (${a.origine})${ok ? '' : `\n    attendu ${JSON.stringify(attendu)}\n    obtenu  ${JSON.stringify(obtenu)}`}`,
    )
  }
  if (lignes.length !== attendus.length) {
    echecs++
    console.log(`✗ ${lignes.length} lignes calculées pour ${attendus.length} attendues`)
  }
  return echecs
}

/** Lot B : écriture du niveau, déclaration, construction de la couche, comparaison. */
async function phaseCouche(c: Client, attendus: Attendu[]): Promise<number> {
  let echecs = 0
  const verifier = (ok: boolean, texte: string) => {
    if (!ok) echecs++
    console.log(`${ok ? '✓' : '✗'} ${texte}`)
  }
  const silencieux = () => {}
  console.log('\nLot B, de bout en bout :')
  await definirCouche(c, 'web')
  console.log(`✓ ${path.relative(RACINE, FICHIER_COUCHE)} et ${path.relative(RACINE, FICHIERS_ADAPTATEUR.web)} joués`)

  const lireNiveaux = async () =>
    (await c.query('SELECT unique_id_sinp::text AS u, cd_nomenclature AS code, origine FROM sensi.niveau_calcule ORDER BY 1')).rows
  const lireDeclaration = async () =>
    (await c.query('SELECT traitement FROM sensi.declaration_source WHERE id_source = $1', [SOURCE])).rows[0]?.traitement ?? null

  const repetition = await ecrireNiveau(c, { idSource: SOURCE, declarePar: 'harnais F-calc', appliquer: false, journal: silencieux })
  verifier(
    repetition.ecrits === attendus.length && (await lireNiveaux()).length === 0 && (await lireDeclaration()) === null,
    `répétition : ${repetition.ecrits} niveaux écrits puis annulés, table vide, source non déclarée`,
  )

  const ecriture = await ecrireNiveau(c, { idSource: SOURCE, declarePar: 'harnais F-calc', appliquer: true, journal: silencieux })
  const niveaux = await lireNiveaux()
  const parUuid = new Map(niveaux.map((n) => [n.u, n]))
  const uuid = (id: number) => `00000000-0000-0000-0000-${String(id).padStart(12, '0')}`
  const ecartsNiveau = attendus.filter((a) => {
    const n = parUuid.get(uuid(a.id_synthese))
    return !n || n.code !== a.niveau || n.origine !== a.origine
  })
  verifier(
    ecriture.ecrits === attendus.length && niveaux.length === attendus.length && ecartsNiveau.length === 0,
    `écriture : ${niveaux.length} niveaux en table, conformes aux attendus du calcul${ecartsNiveau.length ? ` (écarts : ${ecartsNiveau.map((a) => a.cas).join(', ')})` : ''}`,
  )
  verifier((await lireDeclaration()) === 'niveau_calcule', `source ${SOURCE} déclarée niveau_calcule`)

  await ecrireNiveau(c, { idSource: SOURCE, declarePar: 'harnais F-calc', appliquer: true, journal: silencieux })
  verifier(JSON.stringify(await lireNiveaux()) === JSON.stringify(niveaux), 'écriture rejouée : mêmes niveaux, mêmes origines, aucune ligne de plus')
  verifier(
    (await c.query("SELECT to_regclass('sensi.niveau_calcule_prepare') IS NULL AS ok")).rows[0].ok === true,
    'table de préparation supprimée',
  )

  const resume = (await c.query('SELECT sensi.construire_couche($1::date) AS r', [DATE_REFERENCE])).rows[0].r
  console.log(`✓ couche construite (date de référence ${DATE_REFERENCE})`)
  const obs = new Map(
    (await c.query('SELECT id_synthese, sensi_grain, sensi_origine, escalade FROM sensi.obs_sensibilite')).rows.map((r) => [Number(r.id_synthese), r]),
  )
  console.log('\nCouche, observation par observation :')
  for (const a of attendus) {
    const o = obs.get(a.id_synthese)
    const obtenu = o ? { grain: o.sensi_grain, origine: o.sensi_origine, escalade: o.escalade } : null
    const attendu = a.couche ? { grain: a.couche.grain, origine: a.couche.origine, escalade: a.couche.escalade } : null
    const ok = JSON.stringify(obtenu) === JSON.stringify(attendu)
    if (!ok) echecs++
    console.log(
      `${ok ? '✓' : '✗'} ${a.cas} obs ${a.id_synthese} : ${attendu ? `${attendu.grain} (${attendu.origine}${attendu.escalade ? ', escalade' : ''})` : 'absente de la couche'}${ok ? '' : `\n    obtenu ${JSON.stringify(obtenu)}`}`,
    )
  }
  const attendusSensibles = attendus.filter((a) => a.couche).length
  verifier(obs.size === attendusSensibles, `${obs.size} observations dans la couche, ${attendusSensibles} attendues`)
  verifier(resume?.declarations?.[String(SOURCE)] === 'niveau_calcule', 'trace : resume_couche porte la déclaration niveau_calcule')
  const prudents = attendus.filter((a) => a.couche?.origine === 'referentiel_prudent').length
  verifier(Number(resume?.par_origine?.referentiel_prudent) === prudents, `trace : resume_couche compte ${prudents} referentiel_prudent`)
  return echecs
}

async function calculer(c: Client): Promise<LigneCalcul[]> {
  const { sql, params } = sqlCalculNiveau({ tout: true })
  const r = await c.query(`${sql} ORDER BY id_synthese`, params)
  return r.rows.map((x) => ({ ...x, cd_ref: x.cd_ref === null ? null : Number(x.cd_ref) }))
}

async function principal(): Promise<number> {
  const { client: c, base } = await connecterHarnais()
  let terrainAuHarnais = false
  let echecs = 0
  try {
    await c.query('SET jit = off')
    const ctx = (await c.query('SELECT current_database() AS b, current_user AS u, postgis_lib_version() AS p, extract(year FROM now())::int AS an')).rows[0]
    if (ctx.b !== base) throw new Error(`Connecté à ${ctx.b}, pas à ${base}.`)
    console.log(`Base ${ctx.b}, rôle ${ctx.u}, PostGIS ${ctx.p}, jit = off\n`)

    const presents = (await c.query('SELECT nspname FROM pg_namespace WHERE nspname = ANY($1)', [SCHEMAS])).rows.map((r) => r.nspname)
    if (presents.length) {
      if (!process.argv.includes('--nettoyer-restes')) {
        throw new Error(`Schémas déjà présents (${presents.join(', ')}) : un autre passage est peut-être en cours. Relancer avec --nettoyer-restes s'ils sont des restes.`)
      }
      await c.query('DROP SCHEMA IF EXISTS gn_sensitivity CASCADE')
      await verifierTerrainVierge(c)
    }
    terrainAuHarnais = true

    await jouer(c, 'schema_calc.sql')
    await jouer(c, 'donnees.sql')

    const fenetre = (await c.query('SELECT annee_min, annee_max FROM fixture.parametres')).rows[0]
    if (ctx.an < fenetre.annee_min || ctx.an > fenetre.annee_max) {
      throw new Error(`Année ${ctx.an} hors de la fenêtre des attendus (${fenetre.annee_min}–${fenetre.annee_max}) : fixture à redater.`)
    }
    console.log(`✓ année ${ctx.an} dans la fenêtre des attendus (${fenetre.annee_min}–${fenetre.annee_max})`)

    const ref: ReferentielPortable = JSON.parse(lire('referentiel.json'))
    const source = { ref, vue: vueDuFichier() }

    await c.query('CREATE SCHEMA gn_sensitivity')
    try {
      await installer(c, source, true)
      echecs++
      console.log('✗ un gn_sensitivity natif n’a pas été refusé')
    } catch (e) {
      const ok = e instanceof Refus && /module natif/.test((e as Error).message)
      if (!ok) echecs++
      console.log(`${ok ? '✓' : '✗'} gn_sensitivity natif refusé : ${(e as Error).message}`)
    }
    await c.query('DROP SCHEMA gn_sensitivity CASCADE')

    // Le référentiel jouet porte CAS-03 scindé ; on rejoue la règle d'un seul tenant, puis un critère que le moteur ne lit pas.
    // En répétition : si le refus régressait, rien ne resterait installé.
    if (!ref.regles.some((r) => r.id_sensitivity === 102 && r.date_min === '1900-11-01')) {
      throw new Error('Règle 102 (CAS-03, novembre-décembre) introuvable : le contrôle du refus « à cheval » ne viserait rien.')
    }
    const inertes: [string, ReferentielPortable, RegExp][] = [
      [
        'règle à cheval sur le 31 décembre',
        { ...ref, regles: ref.regles.map((r) => (r.id_sensitivity === 102 ? { ...r, date_max: '1900-02-28' } : r)) },
        /cheval sur le 31 décembre/,
      ],
      [
        'critère hors moteur',
        { ...ref, criteres: [...ref.criteres, { id_sensitivity: 101, type: 'ETA_BIO', cd_nomenclature: '2' }] },
        /hors .*ETA_BIO/,
      ],
    ]
    for (const [quoi, refInerte, motif] of inertes) {
      try {
        await installer(c, { ref: refInerte, vue: source.vue }, false)
        echecs++
        console.log(`✗ référentiel inerte (${quoi}) non refusé`)
      } catch (e) {
        const ok = e instanceof Refus && motif.test((e as Error).message)
        if (!ok) echecs++
        console.log(`${ok ? '✓' : '✗'} référentiel inerte (${quoi}) refusé : ${(e as Error).message}`)
      }
    }

    const inst = await installer(c, source, true)
    console.log(`✓ moteur installé depuis le référentiel portable : ${JSON.stringify(inst.charge)}, vue ${inst.lignes_vue_cd_ref} lignes`)

    const attendus: Attendu[] = JSON.parse(lire('attendus.json')).observations
    console.log('\nCalcul, observation par observation :')
    const premier = await calculer(c)
    echecs += comparer(premier, attendus)

    const reinst = await installer(c, source, true)
    const second = await calculer(c)
    const stable = JSON.stringify(second) === JSON.stringify(premier) && reinst.precedente !== null
    if (!stable) echecs++
    console.log(`\n${stable ? '✓' : '✗'} installation rejouée (précédente tracée), calcul identique`)

    echecs += await phaseCouche(c, attendus)

    console.log(`\n${echecs === 0 ? '✓ tout est conforme' : `✗ ${echecs} échec(s)`} (${attendus.length} observations, calcul puis couche).`)
  } finally {
    try {
      if (terrainAuHarnais) {
        await toutSupprimer(c)
        console.log('Schémas de la fixture supprimés.')
      }
    } finally {
      await c.end()
    }
  }
  return echecs === 0 ? 0 : 1
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  principal()
    .then((code) => process.exit(code))
    .catch((e: Error) => {
      console.error(`✗ ${e.message}`)
      process.exit(2)
    })
}
