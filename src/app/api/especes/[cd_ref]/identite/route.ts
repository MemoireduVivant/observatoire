// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Route API — identité TaxRef + statuts BDC pour une espèce.
 *
 * Story 8-1 (architecture §4.3). Première route réelle de l'epic 8.
 * Renvoie tout ce dont la fiche espèce a besoin pour afficher l'en-tête
 * et la liste des statuts (LR + protections + ZNIEFF déterminantes…).
 *
 * SQL : 2 requêtes paramétrées sur `taxonomie.taxref` et `taxonomie.v_bdc_status`
 * (schéma source GeoNature, hardcodé légitime). Filtre `cd_nom = cd_ref` pour
 * imposer un taxon valide. La validation du path param est faite par
 * `parseCdRef` AVANT toute requête SQL (défense en profondeur).
 *
 * Catch pattern Story 7.10 AC2 : message générique `'Erreur serveur interne'`
 * pour ne pas fuiter de détails SQL en cas d'erreur DB.
 *
 * Story `backlog-sensibilite-5a` (B9) : l'existence se décide par la MÊME règle que la page
 * (`getEspeceIdentite` : TaxRef, périmètre de règnes, au moins une observation diffusée). Une
 * espèce entièrement `non_diffuse` rend donc le 404 `Espèce inconnue` d'un `cd_ref` inconnu ;
 * un écart entre cette route et la page révélerait l'existence que la page cache. La route lit
 * désormais le périmètre de règnes, prévisualisable : cache partagé coupé sous aperçu.
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { parseCdRef } from '@/lib/validateCdRef'
import { CACHE_AGGREGATES, entetesSelonPreview } from '@/lib/cacheHeaders'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import { ANCESTORS_SELECT, getEspeceIdentite, mapAncetres, type AncetresRow } from '@/lib/especeServerData'
import { requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { reponseCoucheIndisponible } from '@/lib/sensibilite/reponseCoucheIndisponible'
import { vm } from '@/lib/dbSchema'
import type { PerimetreEspeceIdentite } from '@/types/fiche-espece'
import { withSiteAccess, type DeclarationAcces } from '@/lib/siteAccess'

export const dynamic = 'force-dynamic'

// Barrière d'accès d'une instance privée (backlog-acces-instance-privee-1) : verdict AVANT le
// handler, et granularité déclarée pour la couche de diffusion (D13).
const ACCES: DeclarationAcces = { classe: 'gated', granularite: 'agregee' }

interface RouteContext {
  params: Promise<{ cd_ref: string }>
}

interface IdentiteRow extends AncetresRow {
  cd_ref: string
  lb_nom: string
  nom_complet: string
  nom_vern: string | null
  lb_auteur: string | null
  group1_inpn: string | null
  group2_inpn: string | null
  regne: string | null
  phylum: string | null
  classe: string | null
  ordre: string | null
  famille: string | null
  genre: string | null
  // Story 9-3 (additif) — cd_ref des rangs ancêtres (fil d'Ariane cliquable)
  // Story `backlog-fiche-espece-perimetre-sous-especes` (additif) : périmètre espèce (catalogue).
  pe_cd_ref_sp?: number | string | null
  pe_nb_sous_especes?: number | string | null
}

interface StatutRow {
  cd_type_statut: string
  code_statut: string
  label_statut: string
  cd_sig: string | null
  lb_type_statut: string
  regroupement_type: string | null
  // Story `backlog-statuts-s3` (additif) — colonnes du bloc statuts de la fiche.
  rq_statut: string | null
  cd_doc: string | null
  full_citation: string | null
  doc_url: string | null
  niveau_admin: string | null
  cd_iso3166_2: string | null
}

/**
 * Périmètre de la fiche ESPÈCE (story `backlog-fiche-espece-perimetre-sous-especes`, D9) : deux
 * sous-requêtes scalaires sur le catalogue, DANS la requête d'identité (aucun aller-retour de plus
 * sur le chemin de chaque fiche, pool à `max: 5`). `pe_cd_ref_sp` = espèce de rattachement du taxon
 * (lui-même pour une espèce, sa parente pour une sous-espèce, `NULL` hors catalogue) ;
 * `pe_nb_sous_especes` = sous-espèces OBSERVÉES sur le territoire entier.
 *
 * ⚠️ Pas de filtre de règnes ici : une sous-espèce est du même règne que son espèce, et l'espèce
 * elle-même est déjà dans le périmètre (garde d'identité SSR). La résolution du GROUPE par les routes
 * de données (`groupeEspece.ts`) applique, elle, le périmètre (règle 14).
 */
function sqlPerimetreEspece(): string {
  const catalogue = vm('observatoire_especes_catalogue')
  return `,
            (SELECT MAX(c.cd_ref_sp)::int FROM ${catalogue} c WHERE c.cd_ref = s.cd_ref)      AS pe_cd_ref_sp,
            (SELECT COUNT(*)::int FROM ${catalogue} c
              WHERE c.cd_ref_sp = s.cd_ref AND c.cd_ref <> s.cd_ref)                         AS pe_nb_sous_especes`
}

const sqlIdentite = (perimetre: string): string =>
  `WITH self AS (
           SELECT cd_ref, lb_nom, nom_complet, nom_vern, lb_auteur,
                  group1_inpn, group2_inpn, regne, phylum, classe, ordre, famille
             FROM taxonomie.taxref
            WHERE cd_nom = cd_ref AND cd_ref = $1
            LIMIT 1
         )
         SELECT
            s.cd_ref::text                                 AS cd_ref,
            s.lb_nom,
            s.nom_complet,
            s.nom_vern,
            s.lb_auteur,
            s.group1_inpn,
            s.group2_inpn,
            s.regne,
            s.phylum,
            s.classe,
            s.ordre,
            s.famille,
            NULLIF(TRIM(split_part(s.lb_nom, ' ', 1)), '') AS genre,
            ${ANCESTORS_SELECT}${perimetre}
           FROM self s`

/**
 * L'identité, enrichie du périmètre espèce, **puis repli sur la requête historique** si le catalogue
 * est absent (`42P01`, instance `mdv`) ou d'ancien schéma (`42703`) : la fiche ne dépend jamais d'un
 * choix facultatif. Repli ⇒ `perimetre_espece: null` (ni bloc ni choix côté client). Doctrine de
 * `queryStatuts` ci-dessous (INV-005).
 */
async function queryIdentite(cdRef: number): Promise<{ rows: IdentiteRow[]; avecPerimetre: boolean }> {
  try {
    const r = await pool.query<IdentiteRow>(sqlIdentite(sqlPerimetreEspece()), [cdRef])
    return { rows: r.rows, avecPerimetre: true }
  } catch (error) {
    const code = (error as { code?: string } | null)?.code
    if (!code || !PG_UNDEFINED.has(code)) throw error
    console.warn('especes/identite: catalogue absent ou ancien, identité sans périmètre espèce')
    const r = await pool.query<IdentiteRow>(sqlIdentite(''), [cdRef])
    return { rows: r.rows, avecPerimetre: false }
  }
}

/**
 * Traduit les deux colonnes en contrat public. `null` = inconnu (repli, ou colonnes absentes d'une
 * ligne servie par un cache d'avant la story) : le client n'affiche alors ni bloc ni choix.
 * ⛔ Jamais `pe_cd_ref_sp ?? cd_ref` (INV-004) : `NULL` dit « hors catalogue », pas « une espèce ».
 */
function mapPerimetreEspece(row: IdentiteRow, avecPerimetre: boolean): PerimetreEspeceIdentite | null {
  if (!avecPerimetre || row.pe_nb_sous_especes === undefined) return null
  const cdRef = Number(row.cd_ref)
  const cdRefSp = row.pe_cd_ref_sp === null || row.pe_cd_ref_sp === undefined ? null : Number(row.pe_cd_ref_sp)
  const estSousEspece = cdRefSp !== null && cdRefSp !== cdRef
  return {
    est_sous_espece: estSousEspece,
    cd_ref_sp: cdRefSp,
    // Une sous-espèce n'a pas de sous-espèces (D9) : 0 par construction, pas par lecture.
    nb_sous_especes: estSousEspece ? 0 : Number(row.pe_nb_sous_especes ?? 0),
  }
}

/** Les 6 colonnes que la route a toujours servies. Voir {@link queryStatuts}. */
const PROJECTION_HISTORIQUE = `COALESCE(cd_type_statut, '') AS cd_type_statut,
            COALESCE(code_statut,    '') AS code_statut,
            COALESCE(label_statut,   '') AS label_statut,
            cd_sig,
            COALESCE(lb_type_statut, '') AS lb_type_statut,
            regroupement_type`

/** Les 6 colonnes que `backlog-statuts-s3` a ajoutées au bloc « Détail des statuts ». */
const PROJECTION_S3 = `rq_statut,
            -- Cast en texte OBLIGATOIRE : cd_doc est un integer et sert de segment
            -- d'identité (S1). Sorti en nombre, il produirait une clé différente de
            -- celle des feeds qui le portent en texte : un statut compté deux fois,
            -- silencieusement. (Pas de backtick ici : on est dans un template literal.)
            cd_doc::text AS cd_doc,
            full_citation,
            doc_url,
            niveau_admin,
            cd_iso3166_2`

const sqlStatuts = (projection: string): string =>
  // ⚠️ **Le `DISTINCT` porte désormais sur 12 colonnes, donc il fusionne MOINS.**
  // C'est le comportement voulu : `cd_doc` fait partie de l'IDENTITÉ d'une ligne
  // (S1, `cleLigneStatut`) — deux évaluations de millésimes différents dans une même
  // portée sont deux vérités, et les fondre en une seule en masquait une. No-op sur
  // les badges : `classifyStatuts` retient le plus grave, que la ligne soit dupliquée
  // ou non. Les duplicatas STRICTS restent fusionnés (toutes colonnes égales).
  //
  // ⛔ PAS d'ORDER BY ICI, ET C'EST DÉLIBÉRÉ (INV-007).
  //
  // Le verdict de `classifyStatuts` dépendait de l'ordre d'arrivée des lignes à
  // égalité de portée ET de gravité — 38 fiches d'une base réelle nommaient leur Liste rouge au
  // hasard du plan d'exécution (mesuré, `scripts/golden_statuts_s3_distinct.ts`).
  // Trier ici aurait réglé le symptôme en faisant renaître un SECOND lieu de décision
  // de sélection dans le SQL : exactement ce que `backlog-statuts-c2` a supprimé après
  // avoir mesuré 111 espèces dont la pilule contredisait le badge de leur fiche.
  // Le remède vit dans `cleDepartage` (`src/lib/especeStatuts.ts`), l'unique
  // implémentation — donc il profite aussi à la carte et au catalogue.
  `SELECT DISTINCT
            ${projection}
           FROM taxonomie.v_bdc_status
          WHERE cd_ref = $1`

/**
 * Les statuts, projection élargie **puis repli sur l'historique**.
 *
 * ⚠️ **Sans ce repli, l'ajout de 6 colonnes rendait la route entière 500 sur tout tenant dont
 * `v_bdc_status` est plus ancienne ou custom** (mdv-pipeline, AuRA, base belge) : pas
 * seulement le bloc neuf, mais l'identité, le fil d'Ariane et les badges — c'est-à-dire la
 * fiche. `v_bdc_status` appartient à un référentiel EXTERNE (BDC-Statuts) dont le schéma n'est
 * pas sous notre contrôle, et la doctrine maison pour un objet absent est le repli gracieux
 * `PG_UNDEFINED` (INV-005), pas la propagation. Les six colonnes sont OPTIONNELLES côté type
 * (`EspeceStatutBdc`) précisément pour que le bloc puisse dégrader : il affiche moins, jamais
 * faux (voir `porteColonnesS3` dans `statutsBloc.ts`).
 *
 * ⚠️ Toute autre erreur SQL est relancée : un vrai bug ne doit jamais être masqué.
 */
async function queryStatuts(cdRef: number) {
  try {
    return await pool.query<StatutRow>(sqlStatuts(`${PROJECTION_HISTORIQUE},\n            ${PROJECTION_S3}`), [cdRef])
  } catch (error) {
    const code = (error as { code?: string } | null)?.code
    if (!code || !PG_UNDEFINED.has(code)) throw error
    console.warn('especes/identite: v_bdc_status sans les colonnes S3, repli sur la projection historique')
    return pool.query<StatutRow>(sqlStatuts(PROJECTION_HISTORIQUE), [cdRef])
  }
}

// perimetre-espece-exempt: identité TaxRef et statuts du cd_ref réel (INV-004) : l'identité d'une espèce ne change pas avec ses sous-espèces, et c'est elle qui DÉCLARE si le choix existe
// concordance-exempt: le seul agrégat servi (nombre de sous-espèces observées, story backlog-fiche-espece-perimetre-sous-especes) décide la PRÉSENCE du bloc « Observations », il n'est affiché nulle part comme chiffre
export const GET = withSiteAccess(async function GET(request: Request, { params }: RouteContext) {
  // backlog-admin-04b : l'existence lit le périmètre de règnes, prévisualisable ⇒ jamais de cache
  // partagé sous preview (`entetesSelonPreview`).
  const enPreview = await requetePorteUnPreview()
  const { cd_ref } = await params
  const cdRef = parseCdRef(cd_ref)
  if (cdRef === null) {
    return NextResponse.json({ error: 'cd_ref invalide' }, { status: 400 })
  }

  try {
    // B9 : la règle d'existence de la page, AVANT toute lecture (un inconnu ne lit pas les statuts).
    if ((await getEspeceIdentite(cdRef, request.headers)) === null) {
      return NextResponse.json({ error: 'Espèce inconnue' }, { status: 404 })
    }
    const [identiteResult, statutsResult] = await Promise.all([
      queryIdentite(cdRef),
      queryStatuts(cdRef),
    ])

    if (identiteResult.rows.length === 0) {
      return NextResponse.json({ error: 'Espèce inconnue' }, { status: 404 })
    }

    // Story 9-3 : on extrait les colonnes plates cd_ref_* dans un sous-objet
    // `cdRefAncetres` (additif — champs Epic 8 inchangés). `mapAncetres` est
    // partagé avec especeServerData (même mapping serveur).
    const {
      cd_ref_regne,
      cd_ref_phylum,
      cd_ref_classe,
      cd_ref_ordre,
      cd_ref_famille,
      // Colonnes du périmètre espèce : sorties de `identite` (elles vivent dans `perimetre_espece`).
      pe_cd_ref_sp: _peCdRefSp,
      pe_nb_sous_especes: _peNb,
      ...identiteBase
    } = identiteResult.rows[0]
    const perimetreEspece = mapPerimetreEspece(identiteResult.rows[0], identiteResult.avecPerimetre)

    return NextResponse.json(
      {
        identite: {
          ...identiteBase,
          cdRefAncetres: mapAncetres({
            cd_ref_regne,
            cd_ref_phylum,
            cd_ref_classe,
            cd_ref_ordre,
            cd_ref_famille,
          }),
        },
        statuts: statutsResult.rows,
        perimetre_espece: perimetreEspece,
      },
      // ⚠️ **Changer la PROJECTION d'une route cachée est visible en production.**
      // `CACHE_AGGREGATES` = `max-age=86400`, `s-maxage=86400`, `stale-while-revalidate=604800` :
      // après un déploiement qui élargit ce `SELECT`, les fiches déjà visitées continuent de
      // servir l'ANCIENNE forme jusqu'à 24 h de CDN et 7 jours de SWR. Constaté le 2026-08-05
      // sur `/espece/4117`. C'est acceptable — et volontairement NON invalidé — **parce que
      // les consommateurs dégradent** : les six colonnes sont optionnelles côté type, et
      // `statutsBloc.ts` rend `null` plutôt que d'affirmer quoi que ce soit quand elles
      // manquent (`porteColonnesS3`). Cette propriété est ce qui rend le cache inoffensif ;
      // la retirer transformerait chaque élargissement de projection en bug de production
      // d'une semaine. Un `Cache-Control` plus court ne réglerait rien : il déplacerait la
      // fenêtre sans supprimer la classe de défaut.
      { headers: entetesSelonPreview(CACHE_AGGREGATES, enPreview) }
    )
  } catch (error) {
    const indisponible = reponseCoucheIndisponible(error, 'especes/identite')
    if (indisponible) return indisponible
    console.error('Erreur API especes/identite:', error)
    return NextResponse.json({ error: 'Erreur serveur interne' }, { status: 500 })
  }
}, ACCES)
