// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import pool from './db'
import { etatProcessus } from '@/lib/etatProcessus'
import { diffusion, vm } from './dbSchema'
import { getTerritoireConfig, TERRITOIRE_CONFIG, TERRITOIRE_ORDER, type TerritoireConfig } from './territoireConfig'
import {
  libelleType,
  resolveTypesTerritoire,
  type AccueilType,
  type EntreeTerritoiresConfig,
  type LigneRegistreType,
  type TypeTerritoireResolu,
} from './typesTerritoire'

/**
 * Résolution serveur d'un type de territoire (story `backlog-territoires-4-vm-generique`, D4-5).
 *
 * Les 7 types historiques se résolvent sans requête, par `getTerritoireConfig` : leur config est
 * celle d'avant la story, à l'identique. Un type nouveau, servi par la VM générique
 * (`observatoire_zonage`, `scripts/create_web_mv_zonage.sql`), se résout par le registre publié
 * joint à l'accueil, gardé 60 s en mémoire et partagé avec la liste des types de l'admin et du
 * menu (`getTypesTerritoire`, story `backlog-territoires-5`).
 *
 * Module SERVEUR : il importe `pool`. `territoireConfig.ts` reste importable par le client
 * (`Map.tsx`, `Sidebar.tsx`), inchangé.
 *
 * ⛔ Le type HTTP n'entre jamais dans le SQL des routes. `vm`, `codeCol`, `nomCol` et `typeCol`
 * restent des constantes serveur ; `typeVal` (l'`id_type`) et `areaTypeCode` (le code source)
 * d'un type générique viennent de la base : ce sont des DONNÉES, toujours passées en `$N` par les
 * routes, jamais interpolées, même validées (D4-6, `docs/sql-geonature.md`).
 */

/** Forme d'un `id_type` (contrainte de `zonage.type`, bornée à 32 caractères) : sinon `null` sans requête. */
export const FORME_ID_TYPE = /^[a-z][a-z0-9_]{0,31}$/

/** Durée de la carte des types construits : un type s'ajoute à la bascule suivante, pas à la seconde. */
export const TYPES_GENERIQUES_TTL_MS = 60_000

/**
 * Durée d'un échec de lecture : court, pour qu'une coupure ne retire pas les types génériques une
 * minute entière ; non nul, pour ne pas retaper une base en peine à chaque requête (patron de
 * `fiche_config`, `adminConfig.ts`). Journalisé une fois par expiration.
 */
export const TYPES_GENERIQUES_TTL_ECHEC_MS = 5_000

/**
 * Le registre publié (story `backlog-territoires-5`, D5-1) : UNE lecture partagée par
 * `resolveTerritoireConfig` (les routes), la vérification d'écriture et `getTypesTerritoire` (l'admin,
 * le menu, les pages), pour que ce que propose le menu ne diverge pas de ce que servent les routes.
 * Les 7 historiques y figurent (bloc du registre) ; un type est construit quand `home_global_stats`
 * a sa ligne ; la famille `instance` (l'emprise de l'instance, D3-1) n'est jamais un type.
 *
 * ⛔ Aucun compte ici : cette lecture est sur le chemin des routes, et la garde de concordance
 * (anneau 1, `scripts/concordance/anneau1.ts`) y verrait un chiffre servi. L'état d'un type (vide,
 * une seule zone) est lu à part, par `sqlEtatsTypes`, que seules les pages serveur atteignent.
 */
export function sqlRegistreTypes(): string {
  // comptage-zone-exempt: seule l'existence d'une ligne par type est lue, aucun compte (garde comptageAccueilCablage)
  const accueil = vm('home_global_stats')
  return `SELECT t.id_type, t.code_source, t.libelle, t.libelle_singulier, t.famille,
                 EXISTS (SELECT 1 FROM ${accueil} h WHERE h.area_type = t.id_type) AS construit
            FROM ${diffusion('zonage_type')} t
           WHERE t.famille <> 'instance'`
}

/**
 * L'état des types (D5-3) : une observation au moins, et le nombre de zones de la VM (D-T10). Lu
 * par `getTypesTerritoire` SEULEMENT, jamais sur le chemin d'une route (voir `sqlRegistreTypes`).
 * Couvre aussi une instance sans zonage : l'état des 7 historiques.
 */
export function sqlEtatsTypes(): string {
  // comptage-zone-exempt: le compte d'observations n'est lu que comparé à 0 (l'état d'un type), jamais servi (garde comptageAccueilCablage)
  const accueil = vm('home_global_stats')
  return `SELECT area_type, (total_obs > 0) AS a_des_observations, nb_zones AS zones_servies FROM ${accueil}`
}

/**
 * Story `backlog-territoires-8` (D8T-3) : pour chaque type, les zones de la liste de l'accueil
 * (`territoire_stats_summary`) que le visiteur verrait avec l'emprise, le seuil et les exceptions
 * de l'instance. Même règle que `sqlFiltreEmprise` (D6-2) : une zone sans ligne publiée, ou sans
 * part, reste montrée ; la zone se joint par son code source et son code. Lu par
 * `getTypesTerritoire` SEULEMENT, et seulement avec une emprise publiée avec ses parts ; un nombre
 * de zones comparé à 1, jamais affiché ni servi.
 *
 * $1 : zones « jamais » (`type:code`) ; $2 : zones « toujours » ; $3 : seuil en pourcents.
 */
export function sqlZonesMontreesTypes(): string {
  // comptage-zone-exempt: un nombre de zones comparé à 1 (la proposabilité d'un type), aucun compte d'observations (garde comptageAccueilCablage)
  const liste = vm('territoire_stats_summary')
  return `SELECT s.area_type, count(*)::int AS zones_montrees
            FROM ${liste} s
            JOIN ${diffusion('zonage_type')} t ON t.id_type = s.area_type
           WHERE NOT ((s.area_type || ':' || s.code) = ANY($1::text[]))
             AND ((s.area_type || ':' || s.code) = ANY($2::text[]) OR NOT EXISTS (
                   SELECT 1 FROM ${diffusion('zonage_zone')} ze
                    WHERE ze.code_source = t.code_source AND ze.code = s.code AND ze.part_emprise IS NOT NULL
                      AND NOT (ze.part_emprise > 0 AND ze.part_emprise * 100 >= $3::int)))
           GROUP BY s.area_type`
}

const PG_UNDEFINED_TABLE = '42P01'

interface LigneRegistreBrute {
  id_type: string
  code_source: string
  libelle: string
  libelle_singulier: string
  famille: LigneRegistreType['famille']
  construit: boolean
}

/** Une ligne du registre sans son état (lu à part) : `inconnu` jusqu'à la jointure de `getTypesTerritoire`. */
const versLigne = (r: LigneRegistreBrute): LigneRegistreType => ({
  ...r,
  construit: Boolean(r.construit),
  a_des_observations: null,
  zones_servies: null,
})

const memoire = etatProcessus('territoireConfigServeur', () => ({
  cache: null as { registre: readonly LigneRegistreType[] | null; expiry: number } | null,
  enVol: null as Promise<readonly LigneRegistreType[] | null> | null,
  cacheEtats: null as { etats: ReadonlyMap<string, AccueilType> | null; expiry: number } | null,
  cacheMontrees: null as { montrees: ReadonlyMap<string, number> | null; expiry: number } | null,
}))

/** Pour les tests : vide les lectures cachées et en vol. */
export function invaliderTypesGeneriques(): void {
  memoire.cache = null
  memoire.enVol = null
  memoire.cacheEtats = null
  memoire.cacheMontrees = null
}

/**
 * Le registre publié, caché et dédupliqué en vol : les pages territoire émettent leurs cinq
 * lectures en `Promise.all`, une seule requête doit partir. Ne rejette jamais : `null` s'il est
 * illisible ou absent.
 */
async function lireRegistre(): Promise<readonly LigneRegistreType[] | null> {
  if (memoire.cache && memoire.cache.expiry > Date.now()) return memoire.cache.registre
  if (memoire.enVol) return memoire.enVol
  const lecture = (async (): Promise<readonly LigneRegistreType[] | null> => {
    let registre: readonly LigneRegistreType[] | null = null
    let echec = false
    try {
      const { rows } = await pool.query<LigneRegistreBrute>(sqlRegistreTypes())
      registre = rows.map(versLigne)
    } catch (error) {
      // Zonage publié absent (42P01 : couche d'avant la story backlog-territoires-1, instance
      // `mdv`) : l'état normal d'une instance sans zonage, gardé 60 s sans journal (chaque page lit
      // la liste des types). Délai, coupure : gardé 5 s, journalisé. Dans les deux cas, les types
      // génériques ne sont pas servis, les 7 historiques le restent. `console.error` : `build:prod`
      // retire `console.warn`.
      const absent = (error as { code?: string } | null)?.code === PG_UNDEFINED_TABLE
      echec = !absent
      if (!absent) console.error('Types de territoire illisibles, seuls les 7 types historiques sont servis :', error)
    }
    memoire.cache = { registre, expiry: Date.now() + (echec ? TYPES_GENERIQUES_TTL_ECHEC_MS : TYPES_GENERIQUES_TTL_MS) }
    return registre
  })()
  memoire.enVol = lecture
  void lecture.finally(() => {
    if (memoire.enVol === lecture) memoire.enVol = null
  })
  return lecture
}

/**
 * Le registre lu pour une ÉCRITURE de `territories_config` (D5-5) : sans cache, sur l'exécuteur de
 * l'écriture (le client de la transaction dans un lot). `[]` sur une instance sans zonage (aucun
 * type générique n'y existe) ; `null` s'il est illisible : l'écriture refuse alors un générique.
 * Sans état (voir `sqlRegistreTypes`) : l'écriture refuse une clé inconnue et un générique pas
 * encore construit ; un générique vide ou à une seule zone est éteint à la lecture.
 */
export async function lireRegistrePourEcriture(
  exec: { query: (sql: string) => Promise<{ rows: unknown[] }> },
): Promise<LigneRegistreType[] | null> {
  try {
    const { rows } = await exec.query(sqlRegistreTypes())
    return (rows as LigneRegistreBrute[]).map(versLigne)
  } catch (error) {
    if ((error as { code?: string } | null)?.code === PG_UNDEFINED_TABLE) return []
    console.error('[saveAdminSection] registre des types de territoire illisible :', error)
    return null
  }
}

/** L'état des types, caché comme le registre ; `null` s'il est illisible (`nb_zones` absente : accueil d'avant la story 4). */
async function lireEtats(): Promise<ReadonlyMap<string, AccueilType> | null> {
  if (memoire.cacheEtats && memoire.cacheEtats.expiry > Date.now()) return memoire.cacheEtats.etats
  let etats: ReadonlyMap<string, AccueilType> | null = null
  try {
    const { rows } = await pool.query<{ area_type: string; a_des_observations: boolean | null; zones_servies: string | number | null }>(sqlEtatsTypes())
    etats = new Map(rows.map((r) => [r.area_type, { a_des_observations: Boolean(r.a_des_observations), zones_servies: Number(r.zones_servies ?? 0) }]))
  } catch (error) {
    console.error('État des types de territoire illisible, l’écran garde son comportement d’avant :', error)
  }
  memoire.cacheEtats = { etats, expiry: Date.now() + (etats ? TYPES_GENERIQUES_TTL_MS : TYPES_GENERIQUES_TTL_ECHEC_MS) }
  return etats
}

/**
 * Les zones montrées par type (D8T-3), caché comme l'état. `null` : pas d'emprise publiée avec ses
 * parts (D-T10 compte alors comme avant la story, sans requête de plus) ou lecture en échec
 * (statu quo de la story 5, l'erreur est journalisée). Le réglage est celui de la base : l'aperçu
 * d'un réglage ne passe jamais ici.
 */
async function lireZonesMontrees(): Promise<ReadonlyMap<string, number> | null> {
  if (memoire.cacheMontrees && memoire.cacheMontrees.expiry > Date.now()) return memoire.cacheMontrees.montrees
  let montrees: ReadonlyMap<string, number> | null = null
  let echec = false
  try {
    // Chargé à la demande : `seuilEmprise.ts` pose une requête au chargement (`diffusion()`), et
    // ce module est importé par des tests qui mockent `dbSchema` sans elle.
    const { filtreEmpriseActif, getSeuilEmprise, lireEtatEmprise } = await import('@/lib/seuilEmprise')
    if (filtreEmpriseActif(await lireEtatEmprise())) {
      const reglage = await getSeuilEmprise()
      const cles = (l: readonly { type: string; code: string }[]) => l.map((z) => `${z.type}:${z.code}`).sort()
      const { rows } = await pool.query<{ area_type: string; zones_montrees: string | number }>(sqlZonesMontreesTypes(), [
        cles(reglage.jamais),
        cles(reglage.toujours),
        reglage.seuil_pct,
      ])
      montrees = new Map(rows.map((r) => [r.area_type, Number(r.zones_montrees)]))
    }
  } catch (error) {
    echec = true
    console.error('Zones montrées des types de territoire illisibles, l’écran compte comme avant :', error)
  }
  memoire.cacheMontrees = { montrees, expiry: Date.now() + (echec ? TYPES_GENERIQUES_TTL_ECHEC_MS : TYPES_GENERIQUES_TTL_MS) }
  return montrees
}

/** La config constante d'un type générique : seuls `typeVal` et `areaTypeCode` varient, et ce sont des données. */
function configGenerique(ligne: LigneRegistreType): TerritoireConfig {
  const grille = ligne.famille === 'grille'
  return {
    vm: vm('observatoire_zonage'),
    codeCol: 'code_zone',
    nomCol: 'nom_zone',
    typeCol: 'type_zone',
    typeVal: ligne.id_type,
    areaTypeCode: ligne.code_source,
    // D5-9 : une grille n'a ni liste de zones ni recherche, comme `mailles`.
    maxZonesForSearch: grille ? 0 : 200,
    listIconName: grille ? 'LayoutGrid' : 'LandPlot',
    generique: true,
  }
}

/**
 * La liste résolue des types de l'instance (D5-1), pour l'admin, le menu de l'accueil et les pages.
 * `stocke` est la valeur de `territories_config` lue par `getAdminConfigForRequest` : la valeur
 * prévisualisée quand `?preview=` la porte. Ne rejette jamais : une lecture en échec rend le statu quo.
 */
export async function getTypesTerritoire(stocke: readonly EntreeTerritoiresConfig[] | null | undefined): Promise<TypeTerritoireResolu[]> {
  const ligneStockee = Array.isArray(stocke) ? stocke : []
  const [registre, etats, montrees] = await Promise.all([lireRegistre(), lireEtats(), lireZonesMontrees()])
  // État illisible : statu quo exact (les 7 historiques, sans état ni verrou, aucun générique proposé).
  if (!etats) return resolveTypesTerritoire({ registre: null, accueilHistoriques: null, stocke: ligneStockee })
  // Registre absent (instance sans zonage) ou illisible : l'état des historiques vient de l'accueil.
  if (!registre) return resolveTypesTerritoire({ registre: null, accueilHistoriques: etats, stocke: ligneStockee })
  const joint = registre.map((l) => {
    const e = l.construit ? etats.get(l.id_type) : undefined
    if (!e) return l
    // Emprise lue : un type sans zone dans la liste de l'accueil en montre 0.
    return montrees ? { ...l, ...e, zones_montrees: montrees.get(l.id_type) ?? 0 } : { ...l, ...e }
  })
  return resolveTypesTerritoire({ registre: joint, accueilHistoriques: null, stocke: ligneStockee })
}

/**
 * La config d'un type de territoire, ou `null` s'il n'est pas servi. Remplace
 * `getTerritoireConfig` dans les routes `/api/territoires/*` et `/api/data/global-stats`.
 */
export async function resolveTerritoireConfig(type: string): Promise<TerritoireConfig | null> {
  // `Object.hasOwn` : `TERRITOIRE_CONFIG['constructor']` rendrait le constructeur d'Object.
  if (Object.hasOwn(TERRITOIRE_CONFIG, type)) return getTerritoireConfig(type)
  if (!FORME_ID_TYPE.test(type)) return null
  const ligne = (await lireRegistre())?.find((l) => l.id_type === type)
  return ligne && ligne.construit && ligne.famille !== 'instance' ? configGenerique(ligne) : null
}

/**
 * Le libellé d'un type côté serveur (D5-8) : celui du code pour un historique, SANS requête ; le
 * registre publié (lecture partagée, en cache) pour un type générique ; jamais l'identifiant brut.
 */
export async function libelleTypeServeur(type: string, nombre: 'pluriel' | 'singulier'): Promise<string> {
  if (Object.hasOwn(TERRITOIRE_CONFIG, type)) return libelleType(type, [], nombre)
  const ligne = (await lireRegistre())?.find((l) => l.id_type === type && l.famille !== 'instance')
  if (!ligne) return libelleType(type, [], nombre)
  return nombre === 'pluriel' ? ligne.libelle : ligne.libelle_singulier
}
