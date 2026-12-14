// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { TERRITOIRE_CONFIG, TERRITOIRE_LABELS, TERRITOIRE_LABELS_SINGULAR, TERRITOIRE_ORDER } from './territoireConfig'
import { TYPES_HISTORIQUES, type FamilleZonage } from './zonage/contratZonage'
import { rangGrille } from './grilleMailles'

/**
 * La liste des types de territoire d'une instance (story `backlog-territoires-5-registre-admin-chevron`,
 * D5-1 à D5-9) : les 7 historiques ∪ les types du registre publié (`diffusion.zonage_type`), leur
 * état, ce que l'admin a allumé, dans l'ordre de l'admin.
 *
 * Noyau PUR : aucune lecture de base. Le lecteur serveur est `getTypesTerritoire`
 * (`territoireConfigServeur.ts`) ; la liste résolue descend des pages serveur au store, et les
 * composants client (`Sidebar.tsx`, `Map.tsx`, `TerritoireSelector.tsx`) la lisent, jamais le registre.
 *
 * ⚠️ Proposé ≠ servi (D5-2). `enabled` dit ce que le menu de l'accueil PROPOSE ; les routes servent
 * tout type construit, éteint ou non (`resolveTerritoireConfig`), pour qu'un lien partagé reste ouvrable.
 */

/** Une ligne du registre publié, jointe à l'accueil (`home_global_stats`). */
export interface LigneRegistreType {
  id_type: string
  code_source: string
  libelle: string
  libelle_singulier: string
  famille: FamilleZonage
  /** Une ligne d'accueil existe : la VM a construit le type. */
  construit: boolean
  /**
   * La ligne d'accueil compte au moins une observation (`total_obs > 0`) ; `null` sans ligne. Seul
   * l'état en est tiré : aucun compte ne circule (garde de concordance, anneau 1).
   */
  a_des_observations: boolean | null
  /** Zones distinctes de la VM (`nb_zones` de l'accueil), pour D-T10 ; `null` sans ligne. */
  zones_servies: number | null
  /**
   * Story `backlog-territoires-8` (D8T-3) : les zones de la liste de l'accueil que le visiteur
   * verrait, avec l'emprise, le seuil et les exceptions de l'instance. Absent ou `null` sans
   * emprise publiée (D-T10 compte alors `zones_servies`, comme avant la story). Jamais affiché.
   */
  zones_montrees?: number | null
}

/** Les compteurs d'accueil d'un type historique, quand le registre est absent (instance sans zonage). */
export interface AccueilType {
  a_des_observations: boolean
  zones_servies: number
  zones_montrees?: number | null
}

/** Une entrée de `admin_config['territories_config']`, telle que stockée. */
export interface EntreeTerritoiresConfig {
  key: string
  label: string
  enabled: boolean
  order: number
}

/**
 * États d'un type (D-T9, D5-3). `inconnu` : la lecture a échoué, l'écran et le menu restent ceux
 * d'avant la story (statu quo, aucun verrou).
 */
export type EtatType = 'a_construire' | 'vide' | 'construit' | 'inconnu'
export type RaisonNonProposable = 'a_construire' | 'vide' | 'aucune_zone_dans_le_territoire'
/**
 * Story `backlog-territoires-8` (D8T-8) : un type construit qui ne montre
 * qu'une zone au visiteur reste proposable, l'admin le choisit en connaissance de cause (le visiteur
 * n'y trouvera qu'une page). Remplace le blocage de D-T10 pour ce cas.
 */
export type AvertissementType = 'une_seule_zone' | 'une_zone_dans_le_territoire'

/** Un type résolu : aucune VM ni colonne SQL, il descend jusqu'au client. */
export interface TypeTerritoireResolu {
  key: string
  /**
   * Le code du type dans la source (`COM`, `M10`, `M1`…) : celui du code pour un historique, celui
   * du registre pour un générique. Sert à reconnaître une grille par sa taille (rang du menu,
   * avertissement de volume de l'admin, story `backlog-territoires-7-grilles`), jamais à une requête.
   */
  codeSource: string
  libelle: string
  libelleSingulier: string
  famille: FamilleZonage
  icone: string
  maxZonesForSearch: number
  generique: boolean
  etat: EtatType
  nbZones: number | null
  /** Servi par les routes : historique, ou générique avec une ligne d'accueil. */
  servi: boolean
  /**
   * L'interrupteur peut s'allumer : construit, avec des observations, et au moins une zone montrée
   * au visiteur (D8T-8). Toujours vrai si l'état est inconnu.
   */
  proposable: boolean
  raison: RaisonNonProposable | null
  /** Proposable mais une seule zone à montrer : l'écran le dit, et le type n'est pas allumé d'office (D8T-8). */
  avertissement: AvertissementType | null
  /** Proposé dans le menu de l'accueil. */
  enabled: boolean
  /** Index dans la liste résolue. */
  order: number
}

export interface EntreesResolution {
  /** Le registre publié joint à l'accueil ; `null` s'il est illisible. */
  registre: readonly LigneRegistreType[] | null
  /** L'accueil des historiques, lu quand le registre est absent ; `null` sinon ou s'il est illisible. */
  accueilHistoriques: ReadonlyMap<string, AccueilType> | null
  /** La valeur stockée (ou prévisualisée) de `territories_config`. */
  stocke: readonly EntreeTerritoiresConfig[]
}

const FAMILLE_HISTORIQUE: ReadonlyMap<string, FamilleZonage> = new Map(TYPES_HISTORIQUES.map((t) => [t.id_type, t.famille]))

function estHistorique(key: string): boolean {
  return Object.hasOwn(TERRITOIRE_CONFIG, key)
}

function etatDepuis(
  accueil: { a_des_observations: boolean | null; zones_servies: number | null } | null | undefined,
  inconnu: boolean,
): { etat: EtatType; nbZones: number | null } {
  if (inconnu) return { etat: 'inconnu', nbZones: null }
  if (!accueil) return { etat: 'a_construire', nbZones: null }
  // Construit, état non lu (la vérification d'écriture lit le registre sans compte) : inconnu.
  if (accueil.a_des_observations === null) return { etat: 'inconnu', nbZones: null }
  return { etat: accueil.a_des_observations ? 'construit' : 'vide', nbZones: accueil.zones_servies }
}

function proposabilite(
  etat: EtatType,
  nbZones: number | null,
  zonesMontrees?: number | null,
): { proposable: boolean; raison: RaisonNonProposable | null; avertissement: AvertissementType | null } {
  const ok = (avertissement: AvertissementType | null = null) => ({ proposable: true, raison: null, avertissement })
  const non = (raison: RaisonNonProposable) => ({ proposable: false, raison, avertissement: null })
  if (etat === 'inconnu') return ok()
  if (etat === 'a_construire') return non('a_construire')
  if (etat === 'vide') return non('vide')
  if ((nbZones ?? 0) <= 1) return ok('une_seule_zone')
  // D8T-3 : la VM porte plusieurs zones, le territoire de l'instance en montre une au plus. Aucune :
  // le visiteur trouverait une carte vide, le type reste bloqué.
  if (zonesMontrees !== null && zonesMontrees !== undefined) {
    if (zonesMontrees <= 0) return non('aucune_zone_dans_le_territoire')
    if (zonesMontrees === 1) return ok('une_zone_dans_le_territoire')
  }
  return ok()
}

/** Allumé sur une ligne vide : un historique toujours ; un générique proposable sans avertissement (D8T-8). */
const allumeParDefaut = (t: { generique: boolean; proposable: boolean; avertissement: AvertissementType | null }) =>
  !t.generique || (t.proposable && t.avertissement === null)

type Catalogue = Omit<TypeTerritoireResolu, 'enabled' | 'order'>

/** Les 7 historiques, libellés et icônes du code (D5-8), état lu dans le registre ou l'accueil. */
function catalogueHistoriques(e: EntreesResolution): Catalogue[] {
  const registre = new Map((e.registre ?? []).map((l) => [l.id_type, l]))
  return TERRITOIRE_ORDER.map((key) => {
    const config = TERRITOIRE_CONFIG[key]!
    const ligne = registre.get(key)
    const accueil = e.registre
      ? (ligne?.construit ? ligne : null)
      : e.accueilHistoriques?.get(key)
    // Un historique a toujours sa ligne d'accueil quand la VM existe : son absence veut dire une
    // lecture incomplète (registre ou accueil illisible, VM absente), jamais « à construire ».
    const { etat, nbZones } = etatDepuis(accueil, !accueil)
    return {
      key,
      codeSource: config.areaTypeCode,
      libelle: TERRITOIRE_LABELS[key],
      libelleSingulier: TERRITOIRE_LABELS_SINGULAR[key],
      famille: FAMILLE_HISTORIQUE.get(key) ?? 'administratif',
      icone: config.listIconName,
      maxZonesForSearch: config.maxZonesForSearch,
      generique: false,
      etat,
      nbZones,
      servi: true,
      ...proposabilite(etat, nbZones, accueil?.zones_montrees),
    }
  })
}

const parIdType = (a: LigneRegistreType, b: LigneRegistreType) => (a.id_type < b.id_type ? -1 : a.id_type > b.id_type ? 1 : 0)

/**
 * L'ordre des génériques : par `id_type`, sauf que les grilles passent en tête, entre elles par
 * ordre de côté, puis viennent les autres génériques (story `backlog-territoires-7-grilles`, D7-4). Sans cela,
 * l'ordre lexical proposerait les mailles de 20 km avant celles de 5 km (`m20` < `m5`). Une grille de
 * code inconnu (ni `M1` ni `M50`…) suit les grilles connues, par `id_type`.
 */
function ordonnerGeneriques(lignes: LigneRegistreType[]): LigneRegistreType[] {
  const ordre = [...lignes].sort(parIdType)
  const rang = (l: LigneRegistreType) => rangGrille(l.code_source) ?? Number.POSITIVE_INFINITY
  const grilles = ordre.filter((l) => l.famille === 'grille').sort((a, b) => rang(a) - rang(b) || parIdType(a, b))
  return [...grilles, ...ordre.filter((l) => l.famille !== 'grille')]
}

/** Les génériques du registre, hors historiques et hors famille `instance` (l'emprise, D3-1), dans l'ordre de D7-4. */
function catalogueGeneriques(e: EntreesResolution): Catalogue[] {
  return ordonnerGeneriques((e.registre ?? []).filter((l) => !estHistorique(l.id_type) && l.famille !== 'instance'))
    .map((l) => {
      const { etat, nbZones } = etatDepuis(l.construit ? l : null, false)
      const grille = l.famille === 'grille'
      return {
        key: l.id_type,
        codeSource: l.code_source,
        libelle: l.libelle,
        libelleSingulier: l.libelle_singulier,
        famille: l.famille,
        icone: grille ? 'LayoutGrid' : 'LandPlot',
        // D5-9 : une grille n'a ni liste de zones ni recherche, comme `mailles`.
        maxZonesForSearch: grille ? 0 : 200,
        generique: true,
        etat,
        nbZones,
        servi: l.construit,
        ...proposabilite(etat, nbZones, l.zones_montrees),
      }
    })
}

/**
 * Résout la liste des types (D5-4) :
 * - ligne vide : les 7 historiques allumés dans `TERRITOIRE_ORDER`, puis les génériques
 *   proposables sans avertissement allumés, puis les autres éteints (D8T-8) ;
 * - ligne réglée : ses clés connues dans son ordre, avec son `enabled` ; puis les types connus
 *   qu'elle ne nomme pas, en fin, éteints ;
 * - une clé inconnue est ignorée ; un générique non proposable est toujours éteint (D5-3) ; un
 *   historique garde l'`enabled` stocké quel que soit son état (compatibilité).
 */
export function resolveTypesTerritoire(e: EntreesResolution): TypeTerritoireResolu[] {
  const catalogue = [...catalogueHistoriques(e), ...catalogueGeneriques(e)]
  const parCle = new Map(catalogue.map((t) => [t.key, t]))
  const allume = (t: Catalogue, enabled: boolean) => enabled && (!t.generique || t.proposable)

  let ordonnes: Array<{ t: Catalogue; enabled: boolean }>
  if (e.stocke.length === 0) {
    ordonnes = catalogue.map((t) => ({ t, enabled: allumeParDefaut(t) }))
    // Les génériques allumés d'office avant les autres : le menu les liste juste après les historiques.
    ordonnes.sort((a, b) => Number(a.t.generique) - Number(b.t.generique) || Number(b.enabled) - Number(a.enabled))
  } else {
    const vus = new Set<string>()
    ordonnes = []
    for (const s of [...e.stocke].sort((a, b) => a.order - b.order)) {
      const t = parCle.get(s.key)
      if (!t || vus.has(s.key)) continue
      vus.add(s.key)
      ordonnes.push({ t, enabled: allume(t, s.enabled) })
    }
    for (const t of catalogue) if (!vus.has(t.key)) ordonnes.push({ t, enabled: false })
  }
  return ordonnes.map(({ t, enabled }, order) => ({ ...t, enabled, order }))
}

/** Les types proposés par le menu de l'accueil, dans l'ordre de l'admin. */
export function typesProposes(types: readonly TypeTerritoireResolu[]): TypeTerritoireResolu[] {
  return types.filter((t) => t.enabled)
}

/** Le nombre de types proposés aux visiteurs (Admin, « reste à faire »). */
export function nbTypesTerritoireProposes(types: readonly TypeTerritoireResolu[]): number {
  return typesProposes(types).length
}

/** Le type résolu, ou `undefined` s'il n'est pas dans la liste. */
export function trouverType(type: string, types: readonly TypeTerritoireResolu[]): TypeTerritoireResolu | undefined {
  return types.find((t) => t.key === type)
}

/**
 * Le type est-il une GRILLE (famille `grille`) ? Une grille n'a ni nom propre (le code suffit) ni
 * liste de zones : ni la page ni la comparaison ne chargent la liste du type (story
 * `backlog-territoires-7-grilles`, D7-3). Hors de la liste (liste pas encore reçue par le store,
 * type absent), la famille d'un historique vient du code : `mailles` reste une grille.
 */
export function estTypeGrille(type: string, types: readonly TypeTerritoireResolu[]): boolean {
  const t = trouverType(type, types)
  return (t ? t.famille : FAMILLE_HISTORIQUE.get(type)) === 'grille'
}

/**
 * Le libellé d'un type (D5-8) : celui de la liste résolue, sinon celui du code pour un historique,
 * sinon un repli neutre. Jamais l'identifiant brut à l'écran.
 */
export function libelleType(type: string, types: readonly TypeTerritoireResolu[], nombre: 'pluriel' | 'singulier'): string {
  const t = trouverType(type, types)
  if (t) return nombre === 'pluriel' ? t.libelle : t.libelleSingulier
  if (estHistorique(type)) return nombre === 'pluriel' ? TERRITOIRE_LABELS[type] : TERRITOIRE_LABELS_SINGULAR[type]
  return nombre === 'pluriel' ? 'Territoires' : 'Territoire'
}

/**
 * Les types que la liste résolue rend quand rien n'a pu être lu : les 7 historiques dans l'ordre
 * de la ligne stockée, sans état ni verrou (statu quo). Aussi le défaut du store côté client.
 */
export function typesTerritoireStatuQuo(stocke: readonly EntreeTerritoiresConfig[] = []): TypeTerritoireResolu[] {
  return resolveTypesTerritoire({ registre: null, accueilHistoriques: null, stocke })
}

/** Ce que l'écran dit d'un type non proposable (guide de rédaction de l'admin : aucun jargon). */
export const RAISON_NON_PROPOSABLE: Record<RaisonNonProposable, string> = {
  a_construire: 'il n’est pas encore construit',
  vide: 'il ne compte aucune observation',
  aucune_zone_dans_le_territoire: 'aucune de ses zones n’est dans le territoire de l’observatoire',
}

export interface RefusTypesTerritoire {
  cle: string
  /** Chemin dans la valeur écrite (`<index>.key` ou `<index>.enabled`). */
  champ: string
  raison: string
}

/**
 * Validation d'écriture de `territories_config` (D5-5), après Zod. Un historique passe toujours,
 * allumé ou non (compatibilité, D5-3). Une clé inconnue (ni historique, ni générique du registre,
 * famille `instance` comprise) est refusée, tout comme un générique non proposable allumé.
 * `registre` : `[]` sur une instance sans zonage (aucun générique n'existe), `null` s'il est
 * illisible (un générique est alors refusé : l'écriture ne devine pas).
 */
export function refusTerritoriesConfig(
  valeur: readonly EntreeTerritoiresConfig[],
  registre: readonly LigneRegistreType[] | null,
): RefusTypesTerritoire | null {
  const generiques = new Map(
    catalogueGeneriques({ registre: registre ?? [], accueilHistoriques: null, stocke: [] }).map((t) => [t.key, t]),
  )
  for (const [i, s] of valeur.entries()) {
    if (estHistorique(s.key)) continue
    if (registre === null) return { cle: s.key, champ: `${i}.key`, raison: 'L’état des types de territoire n’a pas pu être lu. Réessayez.' }
    const t = generiques.get(s.key)
    if (!t) return { cle: s.key, champ: `${i}.key`, raison: `Type de territoire inconnu : ${s.key}.` }
    if (s.enabled && !t.proposable && t.raison) {
      return { cle: s.key, champ: `${i}.enabled`, raison: `Le type « ${t.libelle} » ne peut pas être proposé : ${RAISON_NON_PROPOSABLE[t.raison]}.` }
    }
  }
  return null
}

/**
 * La liste est-elle RÉGLÉE (différente de ce que rend une ligne vide) ? Le store n'aligne le type
 * actif sur le premier type proposé que dans ce cas, comme il le faisait sur une ligne stockée
 * non vide avant la story : une ligne vide ne déplace pas le type actif.
 */
export function listeReglee(types: readonly TypeTerritoireResolu[]): boolean {
  const historiques = types.filter((t) => !t.generique)
  if (historiques.some((t, i) => t.key !== TERRITOIRE_ORDER[i] || !t.enabled)) return true
  // Ligne vide : les historiques d'abord, puis les génériques allumés d'office, puis les autres.
  const attendus = [...types.filter((t) => t.generique && allumeParDefaut(t)), ...types.filter((t) => t.generique && !allumeParDefaut(t))]
  const generiques = types.slice(historiques.length)
  if (generiques.some((t, i) => !t.generique || t.key !== attendus[i]?.key)) return true
  return generiques.some((t) => t.enabled !== allumeParDefaut(t))
}

/** Le premier type proposé, ou `com` si aucun ne l'est. */
export function premierTypePropose(types: readonly TypeTerritoireResolu[]): string {
  return typesProposes(types)[0]?.key ?? 'com'
}
