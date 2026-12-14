// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Bascule atomique des VMs d'une instance `web` (story `backlog-sensibilite-4`, arbitrage A1).
 *
 * `scripts/refresh_all_web_mv.sql` est le seul point d'entrée du rafraîchissement. Il construit
 * chaque VM en `<vm>_new` depuis son script de création, la sonde, puis bascule toutes les VMs
 * en une transaction de `RENAME`. Le bloc qui construit les `_new` n'est pas écrit à la main : ce
 * module le génère depuis les `create_web_mv*.sql`, qui restent la seule définition de chaque VM,
 * et la garde `src/lib/__tests__/basculeVmsCablage.test.ts` exige que le fichier porte exactement
 * ce bloc.
 *
 *   npx tsx scripts/vms/bascule.ts            # vérifie que le bloc du fichier est à jour
 *   npx tsx scripts/vms/bascule.ts --ecrire   # le réécrit entre les marqueurs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

export const DOSSIER_SCRIPTS = path.resolve(__dirname, '..')
export const FICHIER_REFRESH = path.join(DOSSIER_SCRIPTS, 'refresh_all_web_mv.sql')
export const MARQUEUR_DEBUT = '-- bascule:debut'
export const MARQUEUR_FIN = '-- bascule:fin'

export interface EtapeBascule {
  script: string
  vms: readonly string[]
}

/**
 * Les VMs de l'instance, dans l'ordre de leurs dépendances : chaque script ne lit que des VMs
 * construites avant lui (les `_new` de ses sources). Ordre du refresh d'avant la story, qui le
 * tenait déjà : repli espèce, six zonales, VM générique, contours, accueil, VMs temporelles, puis les VMs qui
 * les lisent (`taxon_rangs`, `taxon_especes`, catalogue).
 */
export const ENSEMBLE_BASCULE: readonly EtapeBascule[] = [
  { script: 'create_web_taxref_species_map.sql', vms: ['taxref_species_map'] },
  { script: 'create_web_mv.sql', vms: ['observatoire_commune'] },
  { script: 'create_web_mv_znieff.sql', vms: ['observatoire_znieff'] },
  { script: 'create_web_mv_ens.sql', vms: ['observatoire_ens'] },
  { script: 'create_web_mv_protection.sql', vms: ['observatoire_protection'] },
  { script: 'create_web_mv_epci.sql', vms: ['observatoire_epci'] },
  { script: 'create_web_mv_mailles.sql', vms: ['observatoire_mailles'] },
  // La VM générique des types nouveaux (story backlog-territoires-4) : après les zonales, avant les
  // contours et l'accueil, qui la lisent.
  { script: 'create_web_mv_zonage.sql', vms: ['observatoire_zonage'] },
  { script: 'create_web_mv_geom_simplified.sql', vms: ['geom_simplified'] },
  // Les contours par palier de zoom (story backlog-contours-1) : le choix des types lit les VMs
  // zonales et la VM générique, construites avant.
  { script: 'create_web_mv_contours_paliers.sql', vms: ['contours_paliers'] },
  { script: 'create_web_mv_home_aggregates.sql', vms: ['home_global_stats', 'territoire_stats_summary', 'home_emprise'] },
  { script: 'create_web_mv_home_commune_stats.sql', vms: ['home_commune_stats'] },
  { script: 'create_web_mv_espece_temporel.sql', vms: ['observatoire_espece_temporel'] },
  { script: 'create_web_mv_taxon_temporel_distinct.sql', vms: ['observatoire_taxon_temporel_distinct'] },
  { script: 'create_web_mv_taxon_rangs.sql', vms: ['observatoire_taxon_rangs'] },
  { script: 'create_web_mv_taxon_especes.sql', vms: ['observatoire_taxon_especes'] },
  { script: 'create_web_mv_calendrier_densite.sql', vms: ['observatoire_calendrier_densite'] },
  { script: 'create_web_mv_especes_catalogue.sql', vms: ['observatoire_especes_catalogue'] },
]

export const VMS_BASCULEES: readonly string[] = ENSEMBLE_BASCULE.flatMap((e) => e.vms)

/**
 * Réécrit un script de création pour qu'il construise `<vm>_new` : la cible et ses index sont
 * suffixés, les méta-commandes `psql` retirées, le `REFRESH` redondant retiré (`CREATE … AS`
 * peuple déjà la VM). L'assertion de build du script, qui lit la cible, lit donc `_new` : elle
 * échoue AVANT le `RENAME`, l'ancienne VM reste servie.
 *
 * `autres` : les autres VMs de l'ensemble basculé. Leurs références deviennent elles aussi
 * `_new` : une VM construite pendant la bascule lit les `_new` de ses sources, jamais les VMs
 * servies. Sans `autres` (bascule d'une VM seule, `scripts/migrate_2026-09_comptage.ts`), les
 * sources ne sont jamais renommées.
 */
export function versionNew(sql: string, vm: string, autres: readonly string[] = []): { sql: string; index: string[] } {
  // Un script à deux VMs passe ici deux fois : les index déjà suffixés au premier passage ne le sont pas de nouveau.
  const index = [...sql.matchAll(/CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?(\w+)/gi)].map((m) => m[1]).filter((i) => !i.endsWith('_new'))
  let out = sql
  for (const v of [vm, ...autres]) {
    out = out.replace(new RegExp(`\\bweb\\.${v}(?![A-Za-z0-9_])`, 'g'), `web.${v}_new`)
    out = out.replace(new RegExp(`^\\s*REFRESH MATERIALIZED VIEW (?:CONCURRENTLY )?web\\.${v}_new;\\s*$`, 'gm'), '')
  }
  for (const i of index) out = out.replace(new RegExp(`\\b${i}\\b`, 'g'), `${i}_new`)
  out = out.replace(/^\s*\\(set|if|else|endif|echo)\b.*$/gm, '')
  return { sql: out, index }
}

/** Retire les lignes de commentaire seules et les lignes vides en série : le bloc reste lisible. */
function compacter(sql: string): string {
  return sql
    .split('\n')
    .filter((l) => !/^\s*--/.test(l))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * La table temporaire des VMs basculées, dans l'ordre de leurs dépendances. Première instruction du
 * bloc généré ; le harnais des rôles la joue aussi, avant le bloc `$droits_app$` qui la lit.
 */
export function sqlListeBascule(): string {
  const liste = VMS_BASCULEES.map((v, i) => `  (${i + 1}, '${v}')`).join(',\n')
  return [
    'CREATE TEMP TABLE bascule_vms (ordre integer PRIMARY KEY, vm text NOT NULL UNIQUE);',
    `INSERT INTO pg_temp.bascule_vms (ordre, vm) VALUES\n${liste};`,
  ].join('\n')
}

/**
 * Le bloc de construction des `_new`, tel qu'il doit figurer entre les marqueurs de
 * `refresh_all_web_mv.sql`. Une section par script, dans l'ordre de `ENSEMBLE_BASCULE`.
 */
export function genererBlocBascule(lire: (script: string) => string = (s) => readFileSync(path.join(DOSSIER_SCRIPTS, s), 'utf8')): string {
  const sections = ENSEMBLE_BASCULE.map((e) => {
    let sql = lire(e.script)
    for (const vm of e.vms) sql = versionNew(sql, vm, VMS_BASCULEES.filter((v) => v !== vm)).sql
    return [
      `-- ── ${e.vms.map((v) => `${v}_new`).join(', ')} ← scripts/${e.script}`,
      compacter(sql),
    ].join('\n')
  })
  return [
    MARQUEUR_DEBUT,
    '-- ⛔ BLOC GÉNÉRÉ : ne pas éditer à la main. Source : les scripts de création cités en tête de',
    '-- chaque section ; générateur : `npx tsx scripts/vms/bascule.ts --ecrire` ; garde :',
    '-- src/lib/__tests__/basculeVmsCablage.test.ts. Commentaires retirés : ils vivent dans les scripts.',
    '',
    '-- Les VMs basculées, dans l\'ordre de leurs dépendances (`ENSEMBLE_BASCULE`). Lue par la sonde,',
    '-- le renommage, la suppression des anciennes et le contrôle des droits.',
    sqlListeBascule(),
    '',
    '-- Restes d\'un passage interrompu : `_new` jamais basculées, `_old` jamais supprimées. Dépendantes',
    '-- d\'abord ; une VM servie n\'est jamais touchée ici.',
    'DO $restes$',
    'DECLARE',
    '  v_vm text;',
    'BEGIN',
    '  FOR v_vm IN SELECT vm FROM pg_temp.bascule_vms ORDER BY ordre DESC LOOP',
    "    EXECUTE format('DROP MATERIALIZED VIEW IF EXISTS web.%I', v_vm || '_new');",
    "    EXECUTE format('DROP MATERIALIZED VIEW IF EXISTS web.%I', v_vm || '_old');",
    '  END LOOP;',
    'END',
    '$restes$;',
    '',
    sections.join('\n\n'),
    '',
    MARQUEUR_FIN,
  ].join('\n')
}

/**
 * Le bloc présent dans un texte de `refresh_all_web_mv.sql`, marqueurs compris. Un marqueur n'est
 * reconnu que sur une ligne entière : cité dans un commentaire, il serait pris pour le vrai, et le
 * bloc s'écrirait au milieu de l'en-tête.
 */
export function blocDuFichier(contenu: string): string | null {
  const debut = new RegExp(`^${MARQUEUR_DEBUT}$`, 'm').exec(contenu)
  const fin = new RegExp(`^${MARQUEUR_FIN}$`, 'm').exec(contenu)
  if (!debut || !fin || fin.index < debut.index) return null
  return contenu.slice(debut.index, fin.index + MARQUEUR_FIN.length)
}

function principal(): void {
  const contenu = readFileSync(FICHIER_REFRESH, 'utf8')
  const actuel = blocDuFichier(contenu)
  if (actuel === null) throw new Error(`Marqueurs ${MARQUEUR_DEBUT} / ${MARQUEUR_FIN} absents de ${FICHIER_REFRESH}.`)
  const attendu = genererBlocBascule()
  if (process.argv.includes('--ecrire')) {
    // Fonction de remplacement : une chaîne interpréterait les `$$` des blocs DO comme motifs.
    writeFileSync(FICHIER_REFRESH, contenu.replace(actuel, () => attendu))
    process.stdout.write(`Bloc de bascule réécrit (${attendu.split('\n').length} lignes).\n`)
    return
  }
  if (actuel !== attendu) {
    process.stderr.write('Bloc de bascule périmé : `npx tsx scripts/vms/bascule.ts --ecrire`.\n')
    process.exit(1)
  }
  process.stdout.write('Bloc de bascule à jour.\n')
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) principal()
