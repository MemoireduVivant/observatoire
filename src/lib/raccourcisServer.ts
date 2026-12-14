// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-12-raccourcis-admin` (AC3) : **la base de ce tenant porte-t-elle
 * des espèces exotiques envahissantes ?** Si non, le raccourci « Exotiques envahissantes » n'est
 * pas proposé à l'admin (`/admin/fonctionnalites`, onglet Espèces).
 *
 * ⚠️ **Server-only** : importe `pool`. La définition, elle, est celle du visiteur
 * (`estStatutEee`, module pur) : le SQL ne fait qu'énumérer les candidats (`CD_TYPES_EEE`), le
 * TypeScript tranche. Deux définitions qui divergeraient proposeraient à l'admin un raccourci que
 * le visiteur ne verrait jamais, ou l'inverse.
 *
 * Périmètre : celui du CATALOGUE (espèces observées), règnes du tenant compris, comme le
 * catalogue que lit le visiteur. Repli sur `observatoire_commune` si la VM catalogue est absente
 * ou vide (patron `getInventaireStatuts`).
 */
import pool from '@/lib/db'
import { vm } from '@/lib/dbSchema'
import { getPerimetreRegnes, sqlFiltreRegne } from '@/lib/perimetreRegnes'
import { CD_TYPES_EEE, estStatutEee } from '@/lib/especes/raccourcisAccueil'

/**
 * `true` : au moins une espèce porte un statut d'exotique envahissante. `false` : aucune, sur une
 * source peuplée. `null` : non déterminable (sources absentes, vides ou en erreur) ⇒ l'écran
 * propose le raccourci, il n'invente pas une absence ; le visiteur, lui, ne le verra que si des
 * espèces le portent (AC4).
 */
export async function getRaccourciEeeDisponible(): Promise<boolean | null> {
  let perimetre
  try {
    // perimetre-apercu-exempt: lu par le seul écran admin (`/admin/especes`), où le middleware efface le header de preview ; l'écran montre la base réelle (BAS-0, décision 5)
    perimetre = await getPerimetreRegnes()
  } catch {
    return null
  }
  const sources = [vm('observatoire_especes_catalogue'), `(SELECT DISTINCT cd_ref, regne FROM ${vm('observatoire_commune')})`]
  for (const source of sources) {
    try {
      const regne = sqlFiltreRegne('c', 2, perimetre)
      const peuplee = await pool.query(`SELECT 1 FROM ${source} c LIMIT 1`)
      if (peuplee.rows.length === 0) continue
      const r = await pool.query<{ cd_type_statut: string | null; label_statut: string | null }>(
        `SELECT DISTINCT v.cd_type_statut, v.label_statut
           FROM taxonomie.v_bdc_status v
           JOIN ${source} c ON c.cd_ref = v.cd_ref
          WHERE v.cd_type_statut = ANY($1::text[])${regne.clause}`,
        [[...CD_TYPES_EEE], ...regne.params]
      )
      return r.rows.some((row) =>
        estStatutEee({ cd_type_statut: (row.cd_type_statut ?? '').trim(), label: (row.label_statut ?? '').trim() })
      )
    } catch (err) {
      // VM absente / colonne manquante → source suivante. Toute autre erreur (délai dépassé, pool
      // saturé) arrête là : le repli sur `observatoire_commune` est la requête la plus lourde, et
      // la page admin l'attendrait pour rendre le même « non déterminable ».
      const code = (err as { code?: string } | null)?.code
      if (code !== '42P01' && code !== '42703') {
        console.error('[raccourcisServer] détection des exotiques envahissantes interrompue', err)
        return null
      }
    }
  }
  return null
}
