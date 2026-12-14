// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — **surcouche des comptes de l'accueil Espèce** (`POST /api/especes/surcouche`).
 *
 * Story `backlog-filtres-especes-7-surcouche-observations`. Le catalogue (`/api/especes/catalogue`)
 * n'a ni temps ni lieu ; sous un filtre d'années, de mois ou de lieux, ses comptes seraient des
 * totaux toutes périodes présentés comme filtrés. Cette route rend les comptes de l'état demandé ;
 * le client les substitue à ceux du catalogue (`appliquerSurcouche`).
 *
 * Corps : `{ annee_min?, annee_max?, mois?[], type_lieu?, lieux?[] }`, validé par
 * `analyserCorpsSurcouche` (400 hors domaine, 400 sans aucun axe : AC3). `type_lieu` est résolu par
 * la whitelist `getTerritoireConfig` (`config.vm`, `config.codeCol`), `typeVal` en paramètre
 * positionnel ; ⛔ jamais une valeur du corps interpolée dans le SQL.
 *
 * Réponse compacte : `{ lignes: [[cd_ref, cd_ref_sp, nb_obs, nb_communes]], groupes:
 * [[cd_ref_sp, nb_communes]], somme_lieux }`. La forme du compte (distinct sans lieu, somme de zone
 * avec) est écrite au point de passage du comptage (`comptageObsDistinctes.ts`, INV-009).
 *
 * ⛔ **Pas de repli live** sur une VM absente (`42P01`/`42703`) ni sur un délai dépassé, et c'est
 * délibéré : les deux replis possibles mentent ou ne tiennent pas (lire `observatoire_commune` sans
 * lieu gonfle de 24 % en 1,2 à 7,9 s ; dédoublonner depuis les observations brutes coûtait 44 à 92 s
 * sur deux EPCI, story 0). La route rend un **503 nommé** (`indisponible`, `delai`) et le client
 * signale le filtre comme NON APPLIQUÉ (AC8) : jamais un 500, jamais les comptes du catalogue
 * présentés comme filtrés.
 *
 * Plafond `statement_timeout` de 5 s (`OPTIN_REFETCH_STATEMENT_TIMEOUT_MS`) : la story 0 a mesuré
 * 8 à 92 ms ; une requête qui dépasse ce plafond est pathologique et ne doit pas tenir un client du
 * pool (5 connexions).
 *
 * Cache : `private, no-store`. La réponse dépend du corps, aucun cache partagé ne doit la garder.
 */
import { NextResponse } from 'next/server'
import { queryWithTimeout, motifCoupure, OPTIN_REFETCH_STATEMENT_TIMEOUT_MS } from '@/lib/db'
import { getTerritoireConfig } from '@/lib/territoireConfig'
import { getPerimetreRegnes } from '@/lib/perimetreRegnes'
import { getPerimetrePrevisualise } from '@/lib/adminConfigEffective'
import { CACHE_PREVIEW_PRIVE } from '@/lib/cacheHeaders'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import {
  buildSurcoucheLieuxSql,
  buildSurcoucheSansLieuSql,
  mesureServieSurcouche,
  type LigneSqlSurcouche,
} from '@/lib/fiches/comptageObsDistinctes'
import {
  analyserCorpsSurcouche,
  type GroupeSurcouche,
  type LigneSurcouche,
  type ReponseSurcouche,
} from '@/lib/especes/surcoucheObservations'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'fine' }
// diffusion-exempt: lit des VMs zonales et temporelles, corrigées par backlog-sensibilite-4 ; aucune observation individuelle ne la traverse (garde diffusionCablage.test.ts, story backlog-sensibilite-5a, B1)

/** Au-delà, le corps n'est pas lu : 50 codes de lieu et 12 mois tiennent dans moins de 2 Ko. */
const TAILLE_MAX_CORPS = 8_192

function erreur(status: number, message: string) {
  return NextResponse.json({ erreur: message }, { status, headers: CACHE_PREVIEW_PRIVE })
}

function entier(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined) return null
  const n = typeof v === 'string' ? Number(v) : v
  return Number.isFinite(n) ? n : null
}

/**
 * Lignes SQL en réponse compacte. ⛔ Une ligne sans mesure est ÉCARTÉE, jamais servie à 0 : un
 * `SUM` sur des lignes existantes ne rend pas NULL, donc ce cas est une anomalie, et une espèce
 * absente de la surcouche disparaît de la liste (AC5).
 */
function versReponse(rows: readonly LigneSqlSurcouche[], communes: boolean, sommeLieux: boolean): ReponseSurcouche {
  const lignes: LigneSurcouche[] = []
  const groupes: GroupeSurcouche[] = []
  for (const r of rows) {
    if (r.par_groupe === 1) {
      // Ligne de groupe (`GROUPING SETS`) : seules les espèces ont un groupe.
      const n = entier(r.nb_communes)
      if (r.cd_ref_sp !== null && n !== null) groupes.push([r.cd_ref_sp, n])
      continue
    }
    const cdRef = entier(r.cd_ref)
    const nbObs = mesureServieSurcouche(r)
    if (cdRef === null || nbObs === null) continue
    lignes.push([cdRef, r.cd_ref_sp, nbObs, communes ? entier(r.nb_communes) : null])
  }
  return { lignes, groupes, somme_lieux: sommeLieux }
}

export const POST = withSiteAccess(async function POST(request: Request) {
  let brut: unknown
  try {
    const texte = await request.text()
    if (texte.length > TAILLE_MAX_CORPS) return erreur(413, 'corps trop volumineux')
    brut = JSON.parse(texte)
  } catch {
    return erreur(400, 'corps de requête invalide')
  }
  const analyse = analyserCorpsSurcouche(brut)
  if (!analyse.ok) return erreur(400, analyse.erreur)
  const { anneeMin, anneeMax, mois, lieu } = analyse.requete

  // Whitelist serveur : `vm`, `codeCol`, `typeCol` et `typeVal` ne viennent QUE d'ici.
  const config = lieu ? getTerritoireConfig(lieu.type) : null
  if (lieu && !config) return erreur(400, 'type_lieu hors liste')

  try {
    const perimetre = await getPerimetreRegnes(await getPerimetrePrevisualise())
    const temps = { anneeMin, anneeMax, mois }
    const communes = lieu?.type === 'com'
    const q =
      lieu && config
        ? buildSurcoucheLieuxSql(
            { vm: config.vm, codeCol: config.codeCol, typeCol: config.typeCol, typeVal: config.typeVal },
            lieu.codes,
            temps,
            perimetre,
            communes
          )
        : buildSurcoucheSansLieuSql(temps, perimetre)
    const { rows } = await queryWithTimeout<LigneSqlSurcouche & Record<string, unknown>>(q.sql, q.params, OPTIN_REFETCH_STATEMENT_TIMEOUT_MS)
    const sommeLieux = (lieu?.codes.length ?? 0) > 1
    return NextResponse.json(versReponse(rows, communes, sommeLieux), { headers: CACHE_PREVIEW_PRIVE })
  } catch (error) {
    const code = (error as { code?: string } | null)?.code
    if (code && PG_UNDEFINED.has(code)) {
      // VM absente ou d'ancien schéma (instance non provisionnée) : nommé, jamais un 500 (INV-005).
      console.error(`surcouche: VM indisponible (${code}) — filtre d'observation non appliqué`)
      return erreur(503, 'indisponible')
    }
    if (motifCoupure(error) !== null) return erreur(503, 'delai')
    console.error('Erreur API especes/surcouche:', error)
    return erreur(500, 'Erreur serveur interne')
  }
}, ACCES)
