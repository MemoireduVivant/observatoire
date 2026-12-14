// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GOLDEN `backlog-statuts-s1` (AC7) — la garde **auto-découvrante** des familles de statut.
 *
 * ⚠️ **C'est le seul des deux versants de la garde qui puisse réellement découvrir quoi que ce
 * soit.** Le versant unitaire (`src/lib/__tests__/statutsNomenclature.test.ts`) vérifie la
 * cohérence interne du module — que l'ordre couvre les familles déclarées, qu'une inconnue est
 * signalée. Il ne voit pas la base, et ne verra donc **jamais** la 9ᵉ famille arriver. C'est
 * ici que ça se joue, et nulle part ailleurs : `SELECT DISTINCT regroupement_type` sur le
 * tenant, confronté à `FAMILLES_STATUT`.
 *
 * Le but n'est pas de **bloquer** une famille nouvelle — elle s'affichera de toute façon, en
 * fin de liste et normalisée. Le but est qu'un humain la regarde **une fois**, pour décider de
 * sa place et de son appartenance au bloc conservation. Sans ça, elle sort en brut sur une base
 * étrangère, en silence.
 *
 * Quatre sections, dont **deux bloquantes** (§1 et §4) et deux informatives (§2 et §3) :
 *   1. ⛔ toute valeur de `regroupement_type` de la base est connue de `FAMILLES_STATUT` ;
 *   2. ℹ️ réciproquement, quelles familles déclarées n'ont aucune ligne ici — **non bloquant** :
 *      un tenant flore n'a pas les familles d'un tenant faune ;
 *   3. ℹ️ `libelleFamille` rend chaque valeur réelle sans la mutiler — ce qu'il en fait est
 *      IMPRIMÉ, pour relecture humaine (une règle verte sur un libellé absurde reste absurde) ;
 *   4. ⛔ la **condition de retrait** de chaque exception d'accentuation — et elle est
 *      « une forme ACCENTUÉE est apparue », **pas** « la forme brute a disparu » (cf. §4).
 *
 * ⚠️ NON DESTRUCTIF : `SELECT` seuls, aucun DDL, aucun REFRESH.
 *
 * ⚠️ **Ce script ne lit AUCUNE table applicative** : `taxonomie.v_bdc_status` est un schéma
 * **source GeoNature**, hardcodé par convention (comme `gn_synthese` / `ref_geo`), et non un
 * `${DB_SCHEMA}.*` résolu par `vm()`. `DB_SCHEMA` n'est ici qu'une **étiquette de journal** :
 * ne pas lire l'en-tête comme la promesse d'un mécanisme de résolution qui n'existe pas, c'est
 * exactement le genre d'affirmation qu'un relecteur pressé croirait sur parole en ajoutant une
 * seconde requête. Rejouable tel quel sur une instance `mdv`, où l'on ATTEND des familles
 * différentes de celles de la base dont `FAMILLES_STATUT` est tiré : un rouge y est une
 * invitation à regarder, pas un bug.
 *
 *   npx tsx scripts/golden_statuts_s1_familles.ts        # depuis la racine du projet
 *
 * ⚠️ N'utilise PAS `scripts/db.sh` (cf. spike_statuts_inventaire.ts) : parser .env maison.
 */
import { readFileSync } from 'node:fs'
import { Client } from 'pg'
import {
  FAMILLES_STATUT,
  EXCEPTIONS_ACCENTUATION_FAMILLE,
  estFamilleConnue,
  estFamilleConservation,
  libelleFamille,
  ordreFamille,
  sansAccents,
} from '../src/lib/statutsNomenclature'

function loadEnv(path: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const raw of readFileSync(path, 'utf8').split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    let val = line.slice(eq + 1).trim()
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1)
    }
    out[key] = val
  }
  return out
}

interface LigneFamille {
  regroupement_type: string | null
  nb_lignes: string
  nb_types: string
  types: string
}

let echecs = 0
const fail = (msg: string) => {
  echecs++
  console.log(`  ✗ ${msg}`)
}
const ok = (msg: string) => console.log(`  ✓ ${msg}`)

async function main() {
  // ⚠️ DANS `main`, pas au niveau module : un `.env.local` absent sortait en `ENOENT` brut,
  // hors de portée du `.catch` de fin de fichier, au lieu du `FATAL :` prévu.
  const env = loadEnv('.env.local')
  const client = new Client({
    host: env.DB_HOST,
    port: Number(env.DB_PORT || 5432),
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    connectionTimeoutMillis: 15_000,
  })
  await client.connect()
  console.log(`Base ${env.DB_NAME} — schéma applicatif « ${env.DB_SCHEMA || 'web'} »\n`)

  const { rows } = await client.query<LigneFamille>(`
    SELECT regroupement_type,
           COUNT(*)                                            AS nb_lignes,
           COUNT(DISTINCT cd_type_statut)                      AS nb_types,
           string_agg(DISTINCT cd_type_statut, ', ' ORDER BY cd_type_statut) AS types
      FROM taxonomie.v_bdc_status
     GROUP BY 1
     ORDER BY COUNT(*) DESC`)

  const enBase = rows.map((r) => (r.regroupement_type ?? '').trim()).filter((v) => v !== '')

  // --- 1. Toute famille de la base est-elle connue ? -------------------------
  console.log(`1. Familles présentes en base (${rows.length}) vs FAMILLES_STATUT (${FAMILLES_STATUT.length})`)
  for (const r of rows) {
    const brut = (r.regroupement_type ?? '').trim()
    if (brut === '') {
      fail(`une ligne porte un \`regroupement_type\` VIDE ou NULL (${r.nb_lignes} lignes) — à trancher`)
      continue
    }
    if (estFamilleConnue(brut)) {
      ok(`« ${brut} » connue · rang ${ordreFamille(brut)} · ${r.nb_lignes} lignes · ${r.types}`)
    } else {
      fail(
        `« ${brut} » INCONNUE (${r.nb_lignes} lignes · ${r.types}) — rendue « ${libelleFamille(brut)} » ` +
          `en fin de liste, et ${estFamilleConservation(brut) ? 'DANS' : 'hors'} le bloc conservation. ` +
          `Décider sa place dans FAMILLES_STATUT (src/lib/statutsNomenclature.ts).`
      )
    }
  }

  // --- 2. Toute famille déclarée existe-t-elle encore ? ----------------------
  console.log(`\n2. Familles déclarées mais ABSENTES de cette base`)
  const absentes = FAMILLES_STATUT.filter((f) => !enBase.includes(f))
  if (absentes.length === 0) {
    ok('aucune — l’ordre d’affichage décrit bien ce tenant')
  } else {
    // Non bloquant en soi : un tenant flore n'a pas les familles d'un tenant faune.
    console.log(
      `  ⚠ ${absentes.length} déclarée(s) sans ligne ici : ${absentes.join(', ')}\n` +
        `    (attendu sur un tenant au périmètre différent ; à vérifier sur la base dont FAMILLES_STATUT est tiré)`
    )
  }

  // --- 3. Rendu de chaque valeur réelle, pour relecture HUMAINE --------------
  console.log(`\n3. Rendu de chaque valeur réelle (relecture humaine — une règle verte peut être absurde)`)
  console.table(
    enBase.map((brut) => ({
      brut,
      rendu: libelleFamille(brut),
      conservation: estFamilleConservation(brut) ? 'oui' : 'non (bloc séparé)',
    }))
  )

  // --- 4. Condition de retrait des exceptions d'accentuation -----------------
  console.log(`4. Exceptions d’accentuation : encore nécessaires ?`)
  const exceptions = Object.keys(EXCEPTIONS_ACCENTUATION_FAMILLE)
  if (exceptions.length === 0) {
    ok('aucune exception déclarée')
  }
  for (const brut of exceptions) {
    if (enBase.includes(brut)) {
      ok(`« ${brut} » toujours livrée telle quelle par l’amont — exception encore utile`)
      continue
    }
    // ⚠️ « absente » ≠ « corrigée ». La première forme de ce §4 confondait les deux et
    // rougissait sur TOUT tenant n'ayant simplement pas cette famille (une instance `mdv`, que
    // l'en-tête déclare pourtant comme cible de rejeu), avec un ordre d'action dont
    // l'exécution aurait cassé le rendu de la base qui livre la forme brute. Le §2 fait l'inférence
    // correcte sur le cas symétrique et reste non bloquant. La condition de retrait réelle est
    // « une forme ACCENTUÉE de cette famille est apparue », pas « la forme brute a disparu ».
    const corrigee = enBase.find(
      (v) => v !== brut && sansAccents(v).toUpperCase() === sansAccents(brut).toUpperCase()
    )
    if (corrigee !== undefined) {
      fail(
        `« ${brut} » a été CORRIGÉ en amont (la base livre désormais « ${corrigee} ») : ` +
          `l’exception d’accentuation est devenue un no-op. Condition de retrait atteinte — ` +
          `la supprimer de EXCEPTIONS_ACCENTUATION_FAMILLE.`
      )
    } else {
      console.log(
        `  ⚠ « ${brut} » absente de cette base — ni corrigée, ni présente.\n` +
          `    (attendu sur un tenant au périmètre différent ; NE PAS supprimer l’exception : ` +
          `un autre tenant en dépend)`
      )
    }
  }

  await client.end()

  console.log(`\n${'='.repeat(70)}`)
  if (echecs === 0) {
    console.log('GOLDEN VERT — aucune famille inconnue, aucune exception périmée.')
    console.log('⚠️ Vert = « rien de neuf », pas « les libellés sont bons ». Relire le tableau du §3.')
  } else {
    console.log(`GOLDEN ROUGE — ${echecs} point(s) à regarder (voir ✗ ci-dessus).`)
    console.log('Ce n’est pas forcément un bug : c’est une décision humaine qui n’a pas encore été prise.')
    process.exitCode = 1
  }
}

main().catch((e) => {
  console.error('FATAL :', (e as Error).message)
  process.exit(1)
})
