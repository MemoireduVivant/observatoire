// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-zones-vides-2-communes` (AC8) : la page d'une zone, ouverte par son URL, sur une
 * zone que l'accueil montre « 0 obs. » (`zones_affichees = referentiel`). Elle dit « Aucune
 * observation à Warluzel dans cette base » au lieu de « Zone non trouvée ».
 *
 * Lu par la page serveur `/territoire/[type]/[code]`, qui passe le libellé au client. Server-only.
 *
 * La zone est retenue si l'accueil la montrerait vide : réglage et objets prêts
 * (`zonesVidesPretes`), type que l'accueil sait montrer vide, zone du référentiel absente de la
 * vue des stats, et, avec une emprise publiée, montrée par le filtre des zones vides. Un code hors
 * de ce périmètre garde « Zone non trouvée » : `null`.
 *
 * Story `backlog-zones-vides-3-autres-types` : tous les types historiques, une fois leurs contours
 * dans `zones_referentiel` ; une maille vide qui ne touche aucune commune n'est pas montrée par
 * l'accueil, elle garde donc « Zone non trouvée ». La phrase est celle du type
 * (`phraseZoneSansObservation`).
 */
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { getSeuilEmprisePrevisualise } from '@/lib/adminConfigEffective'
import { nommerZone, type LigneFaitsLibelle } from '@/lib/libelleZoneServeur'
import { sqlMailleVideToucheUneCommune } from '@/lib/contoursZones'
import { filtreAccueilCourant, sqlFiltreEmpriseAvecVides } from '@/lib/seuilEmprise'
import { resolveTerritoireConfig } from '@/lib/territoireConfigServeur'
import { typeAvecZonesVides } from '@/lib/zonesAffichees'
import { contoursDuTypePrets, zonesVidesPretes } from '@/lib/zonesAfficheesServeur'

/** Au-delà, ce n'est pas un code de zone : rien n'est lu. */
const LONGUEUR_CODE_MAX = 64

/** Le libellé de la zone sans observation, ou `null` (zone observée, hors périmètre, réglage absent). */
export async function lireZoneSansObservation(type: string, code: string): Promise<string | null> {
  if (!typeAvecZonesVides(type) || !code || code.length > LONGUEUR_CODE_MAX) return null
  try {
    if (!(await zonesVidesPretes()) || !(await contoursDuTypePrets(type))) return null
    const config = await resolveTerritoireConfig(type)
    if (!config) return null
    const filtre = await filtreAccueilCourant(await getSeuilEmprisePrevisualise())
    const emprise = sqlFiltreEmpriseAvecVides(filtre, 'zr.code', 4, type, config.areaTypeCode)
    const { rows } = await pool.query<{ code: string; nom: string | null } & LigneFaitsLibelle>(
      `SELECT zr.code, zr.nom, zr.dep_nom, zr.nom_ambigu, zr.dep_ambigu FROM ${vm('zones_referentiel')} zr` +
        ` WHERE zr.area_type = $1 AND zr.code = $2` +
        ` AND NOT EXISTS (SELECT 1 FROM ${vm('territoire_stats_summary')} s WHERE s.area_type = $3 AND s.code = zr.code)` +
        `${sqlMailleVideToucheUneCommune(config, 'zr')}${emprise.clause} LIMIT 1`,
      [config.areaTypeCode, code, type, ...emprise.params],
    )
    return rows[0] ? nommerZone(rows[0]) : null
  } catch (error) {
    // Table absente ou base indisponible : la page suit son chemin d'avant la story.
    console.error('Zone sans observation illisible, page d’avant la story :', error)
    return null
  }
}
