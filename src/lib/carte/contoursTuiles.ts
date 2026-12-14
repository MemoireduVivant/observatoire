// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les contours de la carte d'accueil en tuiles vectorielles : tout ce qui se décide sans carte
 * (story `backlog-contours-4-carte-accueil-tuiles`, D4-3 à D4-9). `Map.tsx` orchestre ; il ne
 * recopie aucune des expressions ni aucun des calculs d'ici. Les tuiles sont le seul chemin des
 * contours depuis le retrait du chemin GeoJSON (story `backlog-contours-7-retrait`).
 *
 * ⛔ L'IDENTIFIANT D'UNE ZONE EST L'ENTIER DE LA TABLE (`id`, l'`id_tuile` de la VM), JAMAIS SON CODE.
 * MapLibre retrouve les sommets d'un `feature-state` par `+code` ou par un hachage sur 32 bits : deux
 * codes de même image (`'01001'` et `'1001'`) se repeindraient en silence (spike `backlog-contours-2`,
 * Q2). Le code ne sert qu'à joindre la réponse de l'analyse à la table.
 *
 * ⛔ UNE ZONE SANS ÉTAT EST TRANSPARENTE, JAMAIS GRISE (D4-8). Le gris d'absence est une affirmation
 * (« on a interrogé, c'est zéro ») ; une zone dont on ne sait rien ne se peint pas (D2 du lot `-h`).
 */
import { avecPreviewFetch } from '@/lib/previewFetch'
import { paramsZonesAccueil } from '@/lib/seuilEmpriseCore'
import { COUCHE_TUILE, type TableContours, type ZoneTuile } from '@/lib/tuilesContoursContrat'
import type { BoiteCadrage } from '@/lib/zonage/cadrageEmprise'

/**
 * La source des contours et ses couches : les identifiants d'avant les tuiles, gardés (D4-5). La
 * visite guidée arme `armerCartePeinte({ source: 'communes' })`, l'ombrage du relief se pose sous
 * `communes-fill` : un renommage casserait l'une et l'autre en silence.
 */
export const SOURCE_CONTOURS = 'communes'
export const COUCHES_CONTOURS = ['communes-fill', 'communes-line', 'communes-line-selected', 'communes-choropleth'] as const

/** Le gris d'absence du choroplèthe : un vrai zéro, jamais une zone dont on ne sait rien. */
const GRIS_ABSENCE = '#e8e8e8'

/**
 * Le gabarit d'URL des tuiles (D4-4) : barre oblique avant `?` (garde `barreObliqueApiCablage`), la
 * version de la TABLE (D4-2), les paramètres de l'accueil par leur point unique, l'aperçu par
 * `avecPreviewFetch` (les `{z}/{x}/{y}` du chemin survivent), puis l'origine de la page.
 *
 * ⚠️ L'origine n'est pas un luxe : MapLibre charge les tuiles depuis son worker par `new Request(url)`
 * (`makeFetchRequest`) ; un chemin relatif s'y résout contre l'adresse du worker, pas contre la page :
 * une adresse `blob:`, où il lève, sous la 5 comme sous la 6 dès que le worker vient d'une autre
 * origine. `avecPreviewFetch` refuse une URL absolue : l'origine vient après.
 */
export function gabaritTuiles(options: {
  type: string
  v: string
  empreinte: string | null
  avecVides: boolean
  origine: string
}): string {
  const chemin = `/api/territoires/tuiles/{z}/{x}/{y}/?type=${encodeURIComponent(options.type)}&v=${encodeURIComponent(options.v)}${paramsZonesAccueil(options.empreinte, options.avecVides)}`
  return `${options.origine}${avecPreviewFetch(chemin)}`
}

/**
 * La source vectorielle d'une table (D4-3) : ses tuiles, ses paliers. Sous le palier min, rien ne se
 * dessine (D4-14 borne la carte) ; au-delà du max, MapLibre surzoome la tuile du palier max.
 */
export function specSourceContours(table: Pick<TableContours, 'paliers'>, gabarit: string) {
  return {
    type: 'vector' as const,
    tiles: [gabarit],
    minzoom: table.paliers.min,
    maxzoom: table.paliers.max,
  }
}

/**
 * L'opacité du contour de sélection (D4-9) : l'état `selectionnee`, sans filtre, pour tous les
 * types. Couleur et largeur restent celles d'avant les tuiles (`#cd853f`, `largeurSelection()`).
 */
export const OPACITE_SELECTION_TUILES = ['case', ['boolean', ['feature-state', 'selectionnee'], false], 1, 0]

/**
 * L'expression `step` du remplissage, pour les deux appelants de `Map.tsx` (construction de la
 * couche, repeint de palette) : une seule fonction, sinon deux expressions divergeraient, et
 * seulement pendant un survol de palette (D4-8). L'état `v` ; sans état, `-1`, transparent ; `0`
 * est le gris d'absence.
 */
export function choroplethFillColorExpression(colors: string[], breaks: number[]): unknown[] {
  const expr: unknown[] = ['step', ['coalesce', ['feature-state', 'v'], -1], 'rgba(0,0,0,0)', 0, GRIS_ABSENCE, 1, colors[0]]
  let lastThreshold = 1
  breaks.forEach((b, i) => {
    if (i + 1 < colors.length && b > lastThreshold) {
      expr.push(b, colors[i + 1])
      lastThreshold = b
    }
  })
  return expr
}

/** L'index d'une table : identifiant de tuile vers zone, code vers zone (D4-10). */
export interface IndexTable {
  parId: Map<number, ZoneTuile>
  parCode: Map<string, ZoneTuile>
}

export function indexerTable(table: Pick<TableContours, 'zones'>): IndexTable {
  const parId = new Map<number, ZoneTuile>()
  const parCode = new Map<string, ZoneTuile>()
  for (const z of table.zones) {
    parId.set(z.id, z)
    parCode.set(z.code, z)
  }
  return { parId, parCode }
}

/** Le code de la zone sélectionnée pour le type de la table, ou `null` (D4-9). */
export function codeSelectionnePour(
  type: string,
  selectedCommune: string | null | undefined,
  selectedZone: { type: string; code: string } | null | undefined,
): string | null {
  if (type === 'com') return selectedCommune || (selectedZone?.type === 'com' ? selectedZone.code : null)
  return selectedZone?.type === type ? selectedZone.code : null
}

/** Une ligne servie par la route choroplèthe, et la colonne que lit l'analyse. */
type Ligne = { code: string; [colonne: string]: unknown }
type Valeur = (ligne: Ligne) => number

/**
 * Les quatre motifs de refus de peinture (story `backlog-choropleth-h-cycle-de-vie-couche`, D2).
 * **Aucun n'est une panne** : ce sont les quatre façons de se retrouver sans le droit d'affirmer
 * quoi que ce soit. La règle, non négociable : **une couche qui n'a pas de données ne se peint
 * pas.** Un échec de jointure n'est pas un zéro, c'est un silence, et un silence peint en gris
 * devient un mensonge (« aucune observation sur tout le territoire », répétable en réunion). Le
 * motif nomme la cause dans le `console.warn` de développement de `Map.tsx` : un capteur, pas du
 * bruit. Le type vivait dans `src/lib/choropleth/paintGuard.ts`, retiré avec le chemin GeoJSON
 * (story `backlog-contours-7-retrait`).
 */
export type MotifNonPeinture =
  /** Aucune table : la VM manque, ou le type n'est pas servi. */
  | 'sans-geometries'
  /** Aucune réponse servie, ou réponse vide : il n'y a rien à dire, même pas « zéro ». */
  | 'sans-reponse'
  /** Au moins une ligne servie n'a pas de valeur finie : le gris redeviendrait une sortie d'échec. */
  | 'enrichissement-incomplet'
  /** Aucun code servi ne recoupe la table : un SILENCE, pas un zéro. */
  | 'jointure-vide'

/**
 * La garde de peinture (D4-7) : les quatre motifs, sur la table. `null` : la couche a le droit
 * d'exister.
 *
 * - `sans-geometries` : aucune table, ou une table vide ;
 * - `sans-reponse` : aucune réponse, ou `[]` (le vrai zéro : la légende le verbalise) ;
 * - `enrichissement-incomplet` : une ligne servie dont la valeur n'est pas finie (une colonne
 *   illisible est un silence, pas un zéro) ;
 * - `jointure-vide` : aucun code servi n'est dans la table.
 */
export function motifNonPeintureTuiles(
  table: Pick<TableContours, 'zones'> | null | undefined,
  donnees: readonly Ligne[] | null | undefined,
  valeur: Valeur,
): MotifNonPeinture | null {
  if (!table || !Array.isArray(table.zones) || table.zones.length === 0) return 'sans-geometries'
  if (!Array.isArray(donnees) || donnees.length === 0) return 'sans-reponse'
  const codes = new Set(table.zones.map((z) => z.code))
  let recoupees = 0
  for (const d of donnees) {
    if (!Number.isFinite(valeur(d))) return 'enrichissement-incomplet'
    if (codes.has(String(d.code))) recoupees++
  }
  return recoupees > 0 ? null : 'jointure-vide'
}

/** L'état d'une zone : sa sélection, sa valeur. */
export interface EtatZone {
  selectionnee?: true
  v?: number
}

/**
 * Les états de toutes les zones, d'un coup (D4-6). `donnees` non nul (le choroplèthe est peignable) :
 * chaque zone de la table prend la valeur de l'analyse, ou `0` si la réponse ne la porte pas (vrai
 * zéro : une zone que la réponse servie ne porte pas se peint en gris). Une valeur non finie ne se pose jamais : la zone reste sans état,
 * donc transparente. Seules les zones qui ont un état sont rendues.
 */
export function etatsZones(
  table: Pick<TableContours, 'zones'>,
  options: { codeSelectionne: string | null; donnees: readonly Ligne[] | null; valeur: Valeur },
): Array<{ id: number; etat: EtatZone }> {
  const valeurs = new Map<string, number>()
  if (options.donnees) for (const d of options.donnees) valeurs.set(String(d.code), options.valeur(d))
  const out: Array<{ id: number; etat: EtatZone }> = []
  for (const z of table.zones) {
    const etat: EtatZone = {}
    if (options.codeSelectionne !== null && z.code === options.codeSelectionne) etat.selectionnee = true
    if (options.donnees) {
      const v = valeurs.has(z.code) ? valeurs.get(z.code)! : 0
      if (Number.isFinite(v)) etat.v = v
    }
    if (etat.selectionnee || etat.v !== undefined) out.push({ id: z.id, etat })
  }
  return out
}

/**
 * Une zone dessinée est-elle peinte du gris d'absence (`v < 1`) ? La légende n'en parle que dans ce
 * cas. Seules les zones que la tuile dessine comptent : observées, ou toutes si l'accueil montre les
 * zones vides. Une zone hors emprise publiée peut rester comptée (écart admis, Dev Notes de la story).
 */
export function aDesZonesGrisesTuiles(
  table: Pick<TableContours, 'zones'>,
  donnees: readonly Ligne[],
  valeur: Valeur,
  avecVides: boolean,
): boolean {
  const valeurs = new Map<string, number>()
  for (const d of donnees) valeurs.set(String(d.code), valeur(d))
  return table.zones.some((z) => (avecVides || !z.sans_obs) && (valeurs.get(z.code) ?? 0) < 1)
}

/** Le cadrage d'ensemble en mode tuiles (D4-12) : l'emprise publiée, sinon celle de la table. */
export function cadrageTuiles(
  cadrageEmprise: BoiteCadrage | null | undefined,
  table: Pick<TableContours, 'emprise'> | null | undefined,
): BoiteCadrage | null {
  if (cadrageEmprise) return cadrageEmprise
  const e = table?.emprise
  return e ? [[e[0], e[1]], [e[2], e[3]]] : null
}

/** La réponse de `/api/territoires/bbox/` (D4-11) : la boîte, et le point intérieur s'il est servi. */
export interface BboxZone {
  minLng: number
  minLat: number
  maxLng: number
  maxLat: number
  point?: [number, number]
}

/** La boîte à cadrer et le point du marqueur d'une réponse `bbox`, ou `null` si elle est illisible. */
export function lireBboxZone(corps: unknown): { boite: BoiteCadrage; point: [number, number] } | null {
  const b = corps as Partial<BboxZone> | null
  const bornes = [b?.minLng, b?.minLat, b?.maxLng, b?.maxLat].map((v) => (v === null || v === undefined ? Number.NaN : Number(v)))
  if (!b || !bornes.every(Number.isFinite)) return null
  const [o, s, e, n] = bornes
  const p = Array.isArray(b.point) ? b.point.map(Number) : []
  // Sans point servi (route d'avant la story), le centre de la boîte : jamais un marqueur absent.
  const point: [number, number] = p.length === 2 && p.every(Number.isFinite) ? [p[0], p[1]] : [(o + e) / 2, (s + n) / 2]
  return { boite: [[o, s], [e, n]], point }
}
