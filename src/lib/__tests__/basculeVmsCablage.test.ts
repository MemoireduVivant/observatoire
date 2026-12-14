// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GARDE DE LA BASCULE DES VMs (story `backlog-sensibilite-4`, arbitrage A1, AC5).
 *
 * `scripts/refresh_all_web_mv.sql` est le seul point d'entrée du rafraîchissement : il construit
 * chaque VM en `_new` depuis son script de création, la sonde, puis bascule tout en un `RENAME`.
 * Le bloc qui construit les `_new` est GÉNÉRÉ (`scripts/vms/bascule.ts`) : s'il dérivait d'un
 * script de création, la bascule servirait une VM que plus personne ne relit. Son comportement
 * contre un vrai PostgreSQL (refus, passage, VMs intactes) est prouvé par
 * `scripts/sensibilite/harnais_vms.ts` ; cette garde tient le câblage sans base.
 */
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import { TERRITOIRE_CONFIG, TERRITOIRE_ORDER } from '@/lib/territoireConfig'
import {
  ENSEMBLE_BASCULE,
  FICHIER_REFRESH,
  MARQUEUR_DEBUT,
  MARQUEUR_FIN,
  VMS_BASCULEES,
  blocDuFichier,
  genererBlocBascule,
  versionNew,
} from '../../../scripts/vms/bascule'

const refresh = fs.readFileSync(FICHIER_REFRESH, 'utf8')
const executable = refresh
  .split('\n')
  .filter((l) => !/^\s*\\/.test(l))
  .map((l) => l.replace(/--.*$/, ''))
  .join('\n')

describe('le bloc généré', () => {
  it('le fichier porte exactement le bloc que génèrent les scripts de création', () => {
    expect(blocDuFichier(refresh), 'npx tsx scripts/vms/bascule.ts --ecrire').toBe(genererBlocBascule())
  })

  it('un seul couple de marqueurs', () => {
    expect(refresh.split(MARQUEUR_DEBUT).length).toBe(2)
    expect(refresh.split(MARQUEUR_FIN).length).toBe(2)
  })

  it('chaque VM est construite une fois, en `_new`, et aucune VM servie n’est touchée dans le bloc', () => {
    const bloc = blocDuFichier(refresh)!
    for (const vm of VMS_BASCULEES) {
      expect(bloc.split(`CREATE MATERIALIZED VIEW web.${vm}_new AS`).length - 1, vm).toBe(1)
      // Une référence à la VM servie, dans le bloc, la lirait pendant sa propre bascule.
      expect(bloc, vm).not.toMatch(new RegExp(`\\bweb\\.${vm}(?![A-Za-z0-9_])`))
    }
  })

  it('l’ordre suit les dépendances : une `_new` ne lit que des `_new` construites avant elle', () => {
    const bloc = blocDuFichier(refresh)!
    const position = (vm: string) => bloc.indexOf(`CREATE MATERIALIZED VIEW web.${vm}_new AS`)
    for (const vm of VMS_BASCULEES) {
      const debut = position(vm)
      const fin = bloc.indexOf(';', debut)
      for (const lue of [...bloc.slice(debut, fin).matchAll(/\bweb\.(\w+)_new\b/g)].map((m) => m[1])) {
        if (lue === vm) continue
        expect(position(lue), `${vm} lit ${lue}_new`).toBeLessThan(debut)
      }
    }
  })

  it('aucun REFRESH : toute VM est reconstruite, jamais rafraîchie en place', () => {
    expect(executable).not.toMatch(/REFRESH MATERIALIZED VIEW/)
  })
})

describe('versionNew étendue à l’ensemble', () => {
  it('les sources de l’ensemble deviennent `_new`, la VM servie n’est plus lue', () => {
    const e = ENSEMBLE_BASCULE.find((x) => x.vms.includes('observatoire_especes_catalogue'))!
    const sql = fs.readFileSync(path.join(path.dirname(FICHIER_REFRESH), e.script), 'utf8')
    const { sql: n } = versionNew(sql, 'observatoire_especes_catalogue', VMS_BASCULEES.filter((v) => v !== 'observatoire_especes_catalogue'))
    expect(n).toMatch(/web\.observatoire_commune_new\b/)
    expect(n).toMatch(/web\.observatoire_espece_temporel_new\b/)
    expect(n).not.toMatch(/\bweb\.observatoire_commune(?![A-Za-z0-9_])/)
  })

  it('sans `autres` (migration du lot comptage), les sources restent les VMs servies', () => {
    const { sql } = versionNew('SELECT 1 FROM web.observatoire_commune; CREATE MATERIALIZED VIEW web.x AS SELECT 1;', 'x')
    expect(sql).toContain('web.observatoire_commune;')
    expect(sql).toContain('web.x_new')
  })

  it('retire le REFRESH redondant, avec ou sans CONCURRENTLY', () => {
    const { sql } = versionNew('CREATE MATERIALIZED VIEW web.x AS SELECT 1;\nREFRESH MATERIALIZED VIEW CONCURRENTLY web.x;\n', 'x')
    expect(sql).not.toMatch(/REFRESH/)
  })
})

describe('un script à deux VMs', () => {
  it('ne suffixe jamais un index deux fois', () => {
    expect(refresh).not.toMatch(/_new_new/)
  })
})

describe('la sonde, puis le renommage', () => {
  // Les scripts de création portent leurs propres `DO $assertion$` : les étapes du fichier se
  // cherchent hors du bloc généré, avant sa ligne de début ou après sa ligne de fin.
  const debutBloc = refresh.search(new RegExp(`^${MARQUEUR_DEBUT}$`, 'm'))
  const finBloc = refresh.search(new RegExp(`^${MARQUEUR_FIN}$`, 'm'))
  const avantLeBloc = (motif: string) => refresh.slice(0, debutBloc).indexOf(motif)
  const apresLeBloc = (motif: string) => {
    const i = refresh.indexOf(motif, finBloc)
    return i < 0 ? -1 : i
  }
  const pos = (motif: string) => (avantLeBloc(motif) >= 0 ? avantLeBloc(motif) : apresLeBloc(motif))

  it('dans l’ordre : couche, journal, ouverture, construction, sonde, arrêt, génération, arrêt, renommage, anciennes, assertion, droits', () => {
    const avant = ['DO $couche$', 'CREATE TABLE IF NOT EXISTS web.journal_bascule_vms', 'DO $ouverture$']
    const apres = ['DO $sonde$', 'DO $generation$', 'DO $renommage$', 'DO $anciennes$', 'DO $assertion$', 'DO $droits_app$']
    const positions = [...avant.map(avantLeBloc), debutBloc, finBloc, ...apres.map(apresLeBloc)]
    const noms = [...avant, 'bascule:debut', 'bascule:fin', ...apres]
    for (const [i, p] of positions.entries()) expect(p, noms[i]).toBeGreaterThan(-1)
    expect([...positions].sort((a, b) => a - b)).toEqual(positions)
    // L'arrêt est une instruction À PART après la sonde et après la relecture de la génération :
    // le verdict écrit au journal survit à l'erreur qui suit.
    expect(refresh.slice(apresLeBloc('$sonde$;'), apresLeBloc('DO $generation$'))).toContain('SELECT pg_temp.arreter_si_refusee();')
    expect(refresh.slice(apresLeBloc('$generation$;'), apresLeBloc('DO $renommage$'))).toContain('SELECT pg_temp.arreter_si_refusee();')
  })

  it('le renommage est une seule transaction, bornée par lock_timeout, avec reprises', () => {
    const bloc = refresh.slice(pos('DO $renommage$'), pos('$renommage$;'))
    expect(bloc).toContain("set_config('lock_timeout', '5s', true)")
    expect(bloc).toMatch(/FOR v_essai IN 1\.\.3 LOOP/)
    expect(bloc).toContain('EXCEPTION WHEN lock_not_available')
  })

  it('les listes de la sonde nomment chaque type de territoire, sa VM et sa colonne de code', () => {
    const sonde = refresh.slice(pos('DO $sonde$'), pos('$sonde$;'))
    for (const type of TERRITOIRE_ORDER) {
      const c = TERRITOIRE_CONFIG[type]!
      const vm = c.vm.replace(/^\w+\./, '')
      expect(sonde, type).toContain(`('${vm}', '${c.codeCol}'`)
      expect(sonde, type).toMatch(new RegExp(`\\('${c.areaTypeCode}', '${vm}', '${type}'`))
    }
  })

  it('la sonde lit le verrou des données (A5), l’option opérateur (A6) et les dépendances par pg_depend (AC1)', () => {
    expect(executable).toContain('SELECT pg_advisory_lock(7202609290);')
    expect(refresh).toMatch(/^\\if :\{\?accepter_defaut_sources\}$/m)
    expect(executable).toContain("current_setting('bascule.accepter_defaut_sources', true)")
    const sonde = refresh.slice(pos('DO $sonde$'), pos('$sonde$;'))
    expect(sonde).toContain('pg_depend')
    expect(sonde).toContain("x.sch IN ('gn_synthese', 'ref_nomenclatures', 'sensi')")
    expect(sonde).toContain("x.rel NOT IN ('obs_diffusion', 'obs_zone_publique')")
  })

  it('VM générique (story backlog-territoires-4, AC4) : structure, réconciliation, génération du zonage', () => {
    const sonde = refresh.slice(pos('DO $sonde$'), pos('$sonde$;'))
    expect(sonde).toContain("('observatoire_zonage', 'code_zone', 'type_zone')")
    expect(sonde).toMatch(/FROM web\.observatoire_zonage_new WHERE type_zone = v_t\.id_type/)
    expect(sonde).toMatch(/FROM web\.home_global_stats_new h WHERE h\.area_type = v_t\.id_type/)
    expect(sonde).toContain("jsonb_build_object('zonage_generation'")
    // L'ordre : la VM générique avant les contours et l'accueil, qui la lisent.
    const ordre = ENSEMBLE_BASCULE.map((e) => e.script)
    expect(ordre.indexOf('create_web_mv_zonage.sql')).toBe(ordre.indexOf('create_web_mv_mailles.sql') + 1)
    expect(ordre.indexOf('create_web_mv_zonage.sql')).toBe(ordre.indexOf('create_web_mv_geom_simplified.sql') - 1)
  })

  it('dépendances : le zonage publié ouvert table par table, jamais le schéma', () => {
    const sonde = refresh.slice(pos('DO $sonde$'), pos('$sonde$;'))
    const debut = sonde.indexOf("x.sch IN ('gn_synthese', 'ref_nomenclatures', 'sensi')")
    const clause = sonde.slice(debut, sonde.indexOf(';', debut))
    const ouvertes = [...clause.matchAll(/x\.rel NOT IN \(([^)]*)\)/g)].flatMap((m) => [...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1]))
    expect(ouvertes.sort()).toEqual(['obs_diffusion', 'obs_zone_publique', 'zonage_couverture', 'zonage_type', 'zonage_zone'])
    expect(clause).not.toMatch(/x\.sch\s*<>\s*'diffusion'|x\.rel LIKE/)
  })

  it('une couche sans zonage publié refuse le passage avant toute construction, en le nommant', () => {
    const couche = refresh.slice(avantLeBloc('DO $couche$'), avantLeBloc('$couche$;'))
    for (const t of ['zonage_type', 'zonage_zone', 'zonage_couverture']) expect(couche).toContain(`to_regclass('diffusion.${t}') IS NULL`)
  })

  it('le harnais repère le point d’injection avant le renommage', () => {
    expect(refresh.split('-- bascule:generation-avant-renommage').length).toBe(2)
    expect(refresh.indexOf('-- bascule:generation-avant-renommage')).toBeLessThan(refresh.indexOf('DO $generation$'))
  })
})
