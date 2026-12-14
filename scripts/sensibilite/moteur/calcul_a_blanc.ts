// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Calcul à blanc du niveau de sensibilité d'une source (story `backlog-sensibilite-0`, AC2 ;
 * runbook 11, étape « lot arrivé sans sensibilité »).
 *
 *   npx tsx scripts/sensibilite/moteur/calcul_a_blanc.ts --source 9001 \
 *     [--cible-env .env.local] [--cible-prefixe DB_] [--paralleles 4] [--tranche 25000] \
 *     [--echantillon-fidelite 20] [--sortie dossier]
 *
 * LECTURE SEULE : chaque tranche tourne dans une transaction `READ ONLY` ; la comparaison avec la
 * quarantaine crée une table temporaire puis annule sa transaction. Rien n'est écrit en base.
 *
 * Exige le moteur installé par `installer_moteur.ts` (version relue dans
 * `gn_sensitivity.mdv_installation`, empreinte du corps revérifiée).
 *
 * Produit, dans `--sortie` :
 *   - `rapport.json` : versions, répartition par niveau et par origine, détail par taxon,
 *     comparaison avec la quarantaine, contrôle de fidélité ;
 *   - la synthèse lisible s'écrit à la main dans le LISEZMOI du dossier de mesure.
 *
 * Contrôle de fidélité : sur un échantillon des AUTRES sources (celles que le moteur de la base
 * d'origine a calculées), le niveau strict recalculé est comparé au niveau stocké. Un écart
 * massif voudrait dire que l'installation ne reproduit pas le moteur d'origine.
 *
 * ⚠️ `jit = off` (bitcode PostGIS de la base de démo). Tranches courtes : un tube SSH coupe les
 *    requêtes longues.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { Client } from 'pg'
import { sqlSelection } from '../../sensibilite_quarantaine'
import { argument, connecter, lireBase, type Base } from './connexion'
import { sqlCalculNiveau, type FiltreCalcul } from './calculNiveau'
import { corpsInstalle } from './installer_moteur'
import { MOTEUR_PROSRC_SHA256, sha256 } from './moteurVersion'
import { comparerQuarantaine, decouperTranches, fusionner, repartir, type Agregat } from './syntheseCalcul'

interface Tache<T> {
  nom: string
  executer: (c: Client) => Promise<T>
}

/** Exécute les tâches sur `n` connexions, chacune dans une transaction en lecture seule. */
async function enParallele<T>(base: Base, n: number, taches: Tache<T>[]): Promise<T[]> {
  const resultats: T[] = new Array(taches.length)
  let suivante = 0
  let finies = 0
  const debut = Date.now()
  const ouvrier = async () => {
    const c = await connecter(base)
    try {
      while (suivante < taches.length) {
        const i = suivante++
        await c.query('BEGIN READ ONLY')
        try {
          resultats[i] = await taches[i].executer(c)
        } finally {
          await c.query('ROLLBACK')
        }
        finies++
        const s = Math.round((Date.now() - debut) / 1000)
        console.log(`  ${finies}/${taches.length} ${taches[i].nom} (${s} s)`)
      }
    } finally {
      await c.end()
    }
  }
  await Promise.all(Array.from({ length: Math.min(n, taches.length) }, ouvrier))
  return resultats
}

async function agreger(c: Client, filtre: FiltreCalcul): Promise<Agregat[]> {
  const { sql, params } = sqlCalculNiveau(filtre)
  const r = await c.query(
    `SELECT cd_ref, niveau_strict, niveau_prudent, niveau, origine, count(*)::int AS n
       FROM (${sql}) x GROUP BY 1, 2, 3, 4, 5`,
    params,
  )
  return r.rows.map((x) => ({ ...x, cd_ref: x.cd_ref === null ? null : Number(x.cd_ref) }))
}

interface LigneFidelite {
  stocke: string | null
  recalcule: string | null
  annee: number
  n: number
}

async function fidelite(c: Client, filtre: FiltreCalcul): Promise<LigneFidelite[]> {
  const { sql, params } = sqlCalculNiveau(filtre)
  const r = await c.query(
    `SELECT n.cd_nomenclature AS stocke, x.niveau_strict AS recalcule,
            extract(year FROM s.date_min)::int AS annee, count(*)::int AS n
       FROM (${sql}) x
       JOIN gn_synthese.synthese s ON s.id_synthese = x.id_synthese
       LEFT JOIN (SELECT n.id_nomenclature, n.cd_nomenclature
                    FROM ref_nomenclatures.t_nomenclatures n
                    JOIN ref_nomenclatures.bib_nomenclatures_types b
                      ON b.id_type = n.id_type AND b.mnemonique = 'SENSIBILITE') n
         ON n.id_nomenclature = s.id_nomenclature_sensitivity
      GROUP BY 1, 2, 3`,
    params,
  )
  return r.rows
}

async function principal(): Promise<number> {
  const idSource = Number(argument('--source'))
  if (!Number.isInteger(idSource)) throw new Error('--source <id_source> obligatoire.')
  const paralleles = Number(argument('--paralleles', '4'))
  const taille = Number(argument('--tranche', '25000'))
  const echantillon = Number(argument('--echantillon-fidelite', '20'))
  const sortie = argument('--sortie')
  const base = lireBase(argument('--cible-env', '.env.local')!, argument('--cible-prefixe', 'DB_'))
  const debut = new Date()

  const c = await connecter(base)
  let contexte
  try {
    await c.query('BEGIN READ ONLY')
    const corps = await corpsInstalle(c)
    if (corps === null || sha256(corps) !== MOTEUR_PROSRC_SHA256) {
      throw new Error('Moteur absent ou d’une autre version : lancer installer_moteur.ts.')
    }
    const installation = (await c.query('SELECT * FROM gn_sensitivity.mdv_installation ORDER BY installe_le DESC LIMIT 1')).rows[0]
    const src = (
      await c.query(
        'SELECT count(*)::int AS n, min(id_synthese) AS min, max(id_synthese) AS max FROM gn_synthese.synthese WHERE id_source = $1',
        [idSource],
      )
    ).rows[0]
    const tout = (await c.query('SELECT min(id_synthese) AS min, max(id_synthese) AS max FROM gn_synthese.synthese')).rows[0]
    const ctx = (await c.query('SELECT current_database() AS b, version() AS v, extract(year FROM now())::int AS an')).rows[0]
    await c.query('ROLLBACK')
    if (src.n === 0) throw new Error(`Aucune observation pour id_source = ${idSource}.`)
    contexte = { installation, src, tout, ctx }
  } finally {
    await c.end()
  }
  const { installation, src, tout, ctx } = contexte
  console.log(`Base ${ctx.b}, source ${idSource} : ${src.n} observations ; moteur ${installation.moteur_version}`)

  console.log(`\nCalcul de la source, tranches de ${taille} identifiants, ${paralleles} connexions :`)
  const tranches = decouperTranches(Number(src.min), Number(src.max), taille)
  const lots = await enParallele(
    base,
    paralleles,
    tranches.map(([a, b]) => ({ nom: `source ${a}..${b}`, executer: (cx: Client) => agreger(cx, { idSource, plage: [a, b] }) })),
  )
  const agregats = fusionner(lots)
  const repartition = repartir(agregats)
  if (repartition.total !== src.n) throw new Error(`${repartition.total} observations calculées pour ${src.n} dans la source.`)

  console.log('\nQuarantaine du 2026-10-06 (sélection de la story 1, transaction annulée) :')
  const q = await connecter(base)
  let quarantaine: Map<number, string>
  const verificationParTaxon: { cd_ref: number; en_quarantaine: number; dans_la_source: number }[] = []
  try {
    await q.query('BEGIN')
    const existe = (await q.query("SELECT to_regclass('quarantaine_sensibilite.motif') IS NOT NULL AS e")).rows[0].e as boolean
    await q.query(sqlSelection(existe))
    const r = await q.query(
      'SELECT cd_ref, motif, count(*)::int AS n FROM sel WHERE id_source = $1 GROUP BY 1, 2',
      [idSource],
    )
    await q.query('ROLLBACK')
    quarantaine = new Map(r.rows.map((x) => [Number(x.cd_ref), x.motif as string]))
    if (quarantaine.size !== r.rows.length) throw new Error('Un taxon de la source porte deux motifs de quarantaine : la comparaison par taxon ne tient pas.')
    const parTaxon = new Map<number, number>()
    for (const a of agregats) if (a.cd_ref !== null) parTaxon.set(a.cd_ref, (parTaxon.get(a.cd_ref) ?? 0) + a.n)
    for (const x of r.rows) {
      const dans = parTaxon.get(Number(x.cd_ref)) ?? 0
      if (dans !== x.n) verificationParTaxon.push({ cd_ref: Number(x.cd_ref), en_quarantaine: x.n, dans_la_source: dans })
    }
  } finally {
    await q.end()
  }
  if (verificationParTaxon.length) {
    throw new Error(`La quarantaine ne prend pas tout le taxon pour ${verificationParTaxon.length} taxon(s) : ${JSON.stringify(verificationParTaxon.slice(0, 5))}`)
  }
  console.log(`  ${quarantaine.size} taxons de la source en quarantaine, chacun en entier.`)
  const comparaison = comparerQuarantaine(agregats, quarantaine)

  console.log(`\nContrôle de fidélité : autres sources, taxons à règle, une observation sur ${echantillon} :`)
  const lotsFidelite = await enParallele(
    base,
    paralleles,
    decouperTranches(Number(tout.min), Number(tout.max), taille * 8).map(([a, b]) => ({
      nom: `fidélité ${a}..${b}`,
      executer: (cx: Client) => fidelite(cx, { exclureSource: idSource, taxonsARegleSeuls: true, echantillon, plage: [a, b] }),
    })),
  )
  const matrice: Record<string, number> = {}
  const ecartsParAnnee: Record<string, number> = {}
  let nFidelite = 0
  let accords = 0
  for (const l of lotsFidelite.flat()) {
    nFidelite += l.n
    const k = `${l.stocke ?? 'NULL'} → ${l.recalcule ?? 'NULL'}`
    matrice[k] = (matrice[k] ?? 0) + l.n
    if (l.stocke === l.recalcule) accords += l.n
    else ecartsParAnnee[l.annee] = (ecartsParAnnee[l.annee] ?? 0) + l.n
  }

  const noms = new Map<number, { lb_nom: string; nom_vern: string | null }>()
  const n2 = await connecter(base)
  try {
    const ids = [...new Set(agregats.map((a) => a.cd_ref).filter((x): x is number => x !== null))]
    const r = await n2.query('SELECT cd_nom, lb_nom, nom_vern FROM taxonomie.taxref WHERE cd_nom = ANY($1::int[])', [ids])
    for (const x of r.rows) noms.set(Number(x.cd_nom), { lb_nom: x.lb_nom, nom_vern: x.nom_vern })
  } finally {
    await n2.end()
  }
  const nommer = (cd_ref: number) => ({ cd_ref, ...(noms.get(cd_ref) ?? { lb_nom: '?', nom_vern: null }) })

  const parTaxon = new Map<number, Record<string, number>>()
  for (const a of agregats) {
    if (a.cd_ref === null || a.origine === 'non_sensible') continue
    const t = parTaxon.get(a.cd_ref) ?? {}
    t[`${a.niveau ?? 'aucun'} · ${a.origine}`] = (t[`${a.niveau ?? 'aucun'} · ${a.origine}`] ?? 0) + a.n
    parTaxon.set(a.cd_ref, t)
  }
  const taxonsSensibles = [...parTaxon]
    .map(([cd_ref, detail]) => ({ ...nommer(cd_ref), total: Object.values(detail).reduce((s, n) => s + n, 0), detail }))
    .sort((x, y) => y.total - x.total)

  const rapport = {
    script: 'scripts/sensibilite/moteur/calcul_a_blanc.ts',
    debut: debut.toISOString(),
    duree_s: Math.round((Date.now() - debut.getTime()) / 1000),
    ecriture: 'aucune (transactions READ ONLY ; quarantaine en table temporaire, transaction annulée)',
    base: ctx.b,
    serveur: ctx.v,
    annee_de_calcul: ctx.an,
    moteur_version: installation.moteur_version,
    ref_version: installation.ref_version,
    ref_empreinte: installation.ref_empreinte,
    moteur_installe_le: installation.installe_le,
    source: { id_source: idSource, observations: src.n },
    repartition,
    taxons_sensibles: taxonsSensibles,
    quarantaine: {
      taxons_en_quarantaine: quarantaine.size,
      restent: comparaison.restent,
      sortent: comparaison.sortent,
      entrent: comparaison.entrent,
      libres_hors_quarantaine: comparaison.libresHorsQuarantaine,
      defaut: comparaison.defaut,
      taxons_entrants: comparaison.taxonsEntrants.map((t) => ({ ...nommer(t.cd_ref), n: t.n })),
      taxons_sortants: comparaison.taxonsSortants.map((t) => ({ ...nommer(t.cd_ref), n: t.n, motif: t.motif })),
    },
    fidelite: {
      echantillon: `1 sur ${echantillon}, autres sources que ${idSource}, taxons à règle`,
      observations: nFidelite,
      accords,
      taux_accord: nFidelite ? Number((accords / nFidelite).toFixed(4)) : null,
      matrice_stocke_vers_recalcule: matrice,
      ecarts_par_annee_obs: ecartsParAnnee,
    },
  }
  const json = JSON.stringify(rapport, null, 2)
  if (sortie) {
    mkdirSync(sortie, { recursive: true })
    writeFileSync(path.join(sortie, 'rapport.json'), json + '\n')
  }
  console.log(`\nRépartition : ${JSON.stringify(repartition.parNiveauEtOrigine)}`)
  console.log(`Quarantaine : restent ${comparaison.restent}, sortent ${comparaison.sortent}, entrent ${comparaison.entrent}`)
  console.log(`Fidélité : ${accords}/${nFidelite} (${rapport.fidelite.taux_accord})`)
  console.log(`Durée : ${rapport.duree_s} s${sortie ? `, rapport dans ${sortie}` : ''}`)
  return 0
}

if (process.argv[1] && /calcul_a_blanc\.ts$/.test(process.argv[1])) {
  principal()
    .then((code) => process.exit(code))
    .catch((e: Error) => {
      console.error(`✗ ${e.message}`)
      process.exit(1)
    })
}
