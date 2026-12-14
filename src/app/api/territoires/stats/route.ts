// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { NextResponse } from 'next/server'
// B11 — triage des coupures d'infrastructure, extrait une fois pour les 17 routes du répertoire.
import { reponseCoupure } from '@/lib/reponseCoupure'
import pool from '@/lib/db'
import { resolveTerritoireConfig } from '@/lib/territoireConfigServeur'
import { CACHE_AGGREGATES, entetesSelonPreview } from '@/lib/cacheHeaders'
import { vm } from '@/lib/dbSchema'
import { sqlMailleVideToucheUneCommune } from '@/lib/contoursZones'
import { filtreAccueilDeRequete, sqlFiltreEmprise, sqlFiltreEmpriseAvecVides } from '@/lib/seuilEmprise'
import { zonesVidesDeRequete } from '@/lib/zonesAfficheesServeur'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'
import { SQL_COLONNES_LIBELLE, estTableAbsente, nommerZone, type LigneFaitsLibelle } from '@/lib/libelleZoneServeur'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

type ConfigType = NonNullable<Awaited<ReturnType<typeof resolveTerritoireConfig>>>

/**
 * Taxons distincts (`cd_ref`) de chaque zone demandée, lus sur la VM du type (story
 * `backlog-zones-taxons-sans-espece`). `config.vm`, `config.codeCol` et `config.typeCol` sont des
 * constantes serveur (whitelist) ; les codes et `typeVal` sont des DONNÉES, en `$N` (règle 12).
 *
 * ⛔ PAS de périmètre de règnes ici, délibérément : `nb_obs` et `nb_esp` de la même ligne viennent
 * de `territoire_stats_summary`, qui ne l'applique pas (en-tête de
 * `scripts/create_web_mv_home_aggregates.sql`). Filtrer le seul `nb_taxons` pourrait afficher
 * « 2 obs. · 0 taxon ».
 */
async function taxonsDesZones(config: ConfigType, codes: string[]): Promise<Map<string, number>> {
  const avecType = Boolean(config.typeCol && config.typeVal)
  const sql =
    `SELECT ${config.codeCol} AS code, COUNT(DISTINCT cd_ref)::int AS nb_taxons` +
    ` FROM ${config.vm}` +
    ` WHERE ${config.codeCol} = ANY($1::text[])${avecType ? ` AND ${config.typeCol} = $2` : ''}` +
    ` GROUP BY ${config.codeCol}`
  const params: unknown[] = avecType ? [codes, config.typeVal] : [codes]
  const { rows } = await pool.query<{ code: string; nb_taxons: number | string }>(sql, params)
  return new Map(rows.map((r) => [String(r.code), Number(r.nb_taxons)]))
}

export const GET = withSiteAccess(async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type')?.toLowerCase() ?? 'com'

  // Whitelist défensive : la VM `territoire_stats_summary` filtre déjà via WHERE area_type = $1,
  // mais on garde la validation pour rejeter en 400 toute valeur non listée dans TERRITOIRE_CONFIG.
  const config = await resolveTerritoireConfig(type)
  if (!config) {
    return NextResponse.json({ error: 'Type non supporté' }, { status: 400 })
  }

  // Story `backlog-territoires-6` (D6-4, D6-7) : la liste et la recherche de l'accueil passent
  // `?accueil=1` ; le choroplèthe, le nom de la fiche, la comparaison et le filtre par lieu de
  // l'accueil Espèce ne le passent pas et reçoivent la liste entière. Le code de la zone est
  // QUALIFIÉ (`s.code`) : dans le sous-SELECT du filtre, un `code` nu désignerait la zone publiée.
  const { filtre, horsCachePartage } = await filtreAccueilDeRequete(searchParams)
  // Story `backlog-communes-homonymes-departement` (AC4) : la liste sert le libellé désambiguïsé,
  // « Abancourt (Nord) » et « Abancourt (Oise) », et toutes les surfaces qui lisent le nom par
  // cette route l'affichent sans code de plus. Les faits sont joints ici, la mise en forme est celle
  // de `libelleZone`. Tri par nom, puis par code (AC6). Le code `ref_geo` du type est `$2` ; sans la
  // jointure (repli AC5), le filtre d'emprise reprend la numérotation à `$2`.
  const requete = (avecLibelle: boolean) => {
    const emprise = sqlFiltreEmprise(filtre, 's.code', avecLibelle ? 3 : 2, type, config.areaTypeCode)
    const sql =
      `SELECT s.code, s.nom, s.nb_obs, s.nb_esp${avecLibelle ? `, ${SQL_COLONNES_LIBELLE}` : ''}` +
      ` FROM ${vm('territoire_stats_summary')} s` +
      (avecLibelle
        ? ` LEFT JOIN ${vm('zones_referentiel')} zr ON zr.area_type = $2 AND zr.code = s.code AND zr.nom_ambigu`
        : '') +
      ` WHERE s.area_type = $1${emprise.clause} ORDER BY s.nom, s.code`
    return { sql, params: avecLibelle ? [type, config.areaTypeCode, ...emprise.params] : [type, ...emprise.params] }
  }

  // Story `backlog-zones-vides-2-communes` (AC3) : la liste de l'accueil reçoit aussi les zones du
  // référentiel sans observation, à `nb_obs = 0` et `nb_esp = 0`, quand `?accueil=1` et
  // `zones_affichees = referentiel`. Les quatre autres lecteurs de la route ne passent pas
  // `?accueil=1` et ne reçoivent jamais de ligne à 0. « Sans observation » = absente de la vue des
  // stats, lu ici (jamais une colonne précalculée, qui vieillirait avec les observations). Le même
  // filtre d'emprise s'applique aux deux branches, aux mêmes `$N`. Tri par nom, puis par code.
  // Story `backlog-zones-vides-3-autres-types` : tous les types historiques. PNR et RNN se distinguent
  // par leur code `ref_geo` (`$2`), jamais par leur VM commune ; une maille vide qui ne touche aucune
  // commune n'est pas servie (AC3).
  const vides = await zonesVidesDeRequete(searchParams, type, filtre)
  const requeteAvecVides = () => {
    const filtreObs = sqlFiltreEmprise(filtre, 's.code', 3, type, config.areaTypeCode)
    const filtreVides = sqlFiltreEmpriseAvecVides(filtre, 'zr.code', 3, type, config.areaTypeCode)
    const sql =
      `SELECT s.code, s.nom, s.nb_obs, s.nb_esp, ${SQL_COLONNES_LIBELLE}` +
      ` FROM ${vm('territoire_stats_summary')} s` +
      ` LEFT JOIN ${vm('zones_referentiel')} zr ON zr.area_type = $2 AND zr.code = s.code AND zr.nom_ambigu` +
      ` WHERE s.area_type = $1${filtreObs.clause}` +
      ` UNION ALL SELECT zr.code, zr.nom, 0, 0, ${SQL_COLONNES_LIBELLE}` +
      ` FROM ${vm('zones_referentiel')} zr` +
      ` WHERE zr.area_type = $2` +
      ` AND NOT EXISTS (SELECT 1 FROM ${vm('territoire_stats_summary')} sv WHERE sv.area_type = $1 AND sv.code = zr.code)` +
      `${sqlMailleVideToucheUneCommune(config, 'zr')}${filtreVides.clause} ORDER BY 2, 1`
    return { sql, params: [type, config.areaTypeCode, ...filtreObs.params] }
  }

  try {
    // Lecture VM précalculée (1 ligne par zone, mailles comprises) — cf. scripts/create_web_mv_home_aggregates.sql.
    // ⛔ La choroplèthe sans filtre lit cette route pour TOUT type, mailles comprises : une vue
    //    sans ligne `mailles` rend `[]` et laisse la carte vide en silence
    //    (story backlog-choropleth-mailles-sans-filtre).
    type Ligne = { code: string; nom: string; nb_obs: number; nb_esp: number } & LigneFaitsLibelle
    let rows: Ligne[] | null = null
    let horsCacheVides = vides.horsCachePartage
    if (vides.actif) {
      try {
        const { sql, params } = requeteAvecVides()
        rows = (await pool.query<Ligne>(sql, params)).rows
      } catch (error) {
        // Table ou colonne disparue depuis la lecture de l'état : la liste d'avant la story, hors du
        // cache partagé (l'URL porte `zv=1`).
        if (!estTableAbsente(error)) throw error
        horsCacheVides = true
      }
    }
    if (!rows) {
      try {
        const { sql, params } = requete(true)
        rows = (await pool.query<Ligne>(sql, params)).rows
      } catch (error) {
        // AC5 : `zones_referentiel` absente (instance non provisionnée) ⇒ le nom nu, jamais un 500.
        // ⚠️ Si c'est `territoire_stats_summary` qui manque, la seconde lecture lève le même code et
        // la route garde son 500 : c'est un prérequis de déploiement (INV-005, réouverture 22-3).
        if (!estTableAbsente(error)) throw error
        const { sql, params } = requete(false)
        rows = (await pool.query<Ligne>(sql, params)).rows
      }
    }

    const zones: Array<{ code: string; nom: string; nb_obs: number; nb_esp: number; nb_taxons?: number }> =
      rows.map((r) => ({ code: r.code, nom: nommerZone(r), nb_obs: r.nb_obs, nb_esp: r.nb_esp }))

    // Story `backlog-zones-taxons-sans-espece` : une zone observée dont aucun taxon n'est une
    // espèce (genre, famille…) reçoit son nombre de taxons distincts, pour que la liste affiche
    // « 1 taxon » et non « 0 esp. » (`libelleCompteEspeces`). La requête ne part QUE s'il existe
    // une telle zone : pour une liste ordinaire, le SQL de la route est celui d'avant, à
    // l'identique. `Number(...)` : le pilote peut rendre les comptes en chaîne.
    const sansEspece = zones.filter((z) => Number(z.nb_obs) > 0 && Number(z.nb_esp) === 0).map((z) => String(z.code))
    let complementEnEchec = false
    if (sansEspece.length > 0) {
      try {
        const parCode = await taxonsDesZones(config, sansEspece)
        // Seules les zones demandées sont dans la carte : `nb_taxons` n'apparaît que sur elles.
        for (const z of zones) {
          const n = parCode.get(String(z.code))
          if (n !== undefined) z.nb_taxons = n
        }
      } catch (error) {
        // Fail-open : un complément d'affichage ne coûte jamais la liste. Sans `nb_taxons`, la
        // zone affiche « 0 esp. » comme avant la story. ⚠️ Cette liste incomplète part HORS du
        // cache partagé : sous `CACHE_AGGREGATES`, un seul échec passager serait resservi 24 h.
        console.error('Erreur API territoires/stats (nb_taxons):', error)
        complementEnEchec = true
      }
    }

    return NextResponse.json(zones, {
      headers: entetesSelonPreview(CACHE_AGGREGATES, horsCachePartage || horsCacheVides || complementEnEchec),
    })
  } catch (error) {
    // ⛔ **B11 — TRIAGE DE LA COUPURE AVANT LE 500.** Une panne d'infrastructure transitoire
    // (plus aucune connexion disponible, requête annulée, socket morte) sort en `503` NOMMÉ et
    // réessayable, jamais en « Erreur serveur » anonyme : « il était trop long » et « il n'y
    // avait plus de connexion » appellent des remèdes OPPOSÉS, et les confondre a déjà coûté
    // une story. ⛔ Tout le reste garde son `500`, à commencer par le `42P01` d'INV-005, dont
    // le repli gracieux ne doit JAMAIS être remplacé par une panne d'infrastructure.
    const coupure = reponseCoupure(error, { route: 'territoires/stats', type })
    if (coupure) return coupure
    console.error('Erreur API territoires/stats:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}, ACCES)
