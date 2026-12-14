// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Noyau pur de la clé `admin_config['zones_affichees']` (story `backlog-zones-vides-1-reglage`) :
 * l'accueil Territoire montre-t-il aussi les zones du territoire où rien n'a été observé ? Sans
 * `pool` ni import serveur : l'écran admin l'importe tel quel.
 *
 * Deux modes :
 *   - `observees` (défaut, statu quo) : les zones qui ont au moins une observation ;
 *   - `referentiel` : toutes les zones du référentiel de l'instance, celles sans observation
 *     marquées « 0 obs. ».
 *
 * ⛔ Cette clé ne borne pas le territoire. Le mode `departements` du cadrage du 2026-10-07 est
 * retiré : le bornage est celui de l'emprise et du seuil de surface (`seuil_emprise`), et une
 * valeur `departements` posée en psql se lit au statu quo.
 *
 * Repli : statu quo `observees` sur toute valeur absente ou illisible. Lecture serveur :
 * `getZonesAffichees` (`src/lib/zonesAfficheesServeur.ts`), qui rend aussi `observees` sur le
 * schéma `mdv`.
 */

/**
 * Les types dont l'accueil sait montrer les zones sans observation : les communes (story
 * `backlog-zones-vides-2-communes`), puis les six autres types historiques (story
 * `backlog-zones-vides-3-autres-types`). Un type ajouté ici l'est AUSSI dans
 * `scripts/create_web_zones_referentiel.sql` (contours simplifiés) : un type listé ici sans contour
 * dans la table aurait une liste plus longue que sa carte.
 *
 * ⚠️ Les types génériques (grilles fines, départements, régions, `observatoire_zonage`) n'y sont
 * pas : leurs contours ne sont pas précalculés.
 *
 * ⚠️ `mailles` : une maille vide n'est montrée que si elle touche une commune du référentiel
 * (colonne `touche_commune`). Sans elle, la grille dessinerait
 * la mer et l'étranger : 2 493 mailles vides à plus de 50 km de toute commune sur herpéto.
 */
export const TYPES_AVEC_ZONES_VIDES: readonly string[] = Object.freeze(['com', 'znieff', 'ens', 'pnr', 'rnn', 'epci', 'mailles'])

/** L'accueil sait-il montrer les zones sans observation de ce type ? */
export function typeAvecZonesVides(type: string): boolean {
  return TYPES_AVEC_ZONES_VIDES.includes(type)
}

/**
 * « dans la ZNIEFF », « dans l'intercommunalité » : la préposition et l'article du type, pour la
 * page d'une zone sans observation. Les libellés singuliers de `TERRITOIRE_LABELS_SINGULAR` n'ont
 * pas d'article, d'où cette table. La commune a sa propre tournure (« à Warluzel »).
 */
const DANS_LE_TYPE: Readonly<Record<string, string>> = Object.freeze({
  znieff: 'dans la ZNIEFF',
  ens: 'dans l’espace naturel sensible',
  pnr: 'dans le parc naturel régional',
  rnn: 'dans la réserve naturelle nationale',
  epci: 'dans l’intercommunalité',
  mailles: 'dans la maille',
})

/**
 * La phrase de la page d'une zone sans observation, ouverte par son URL (AC8 de la story 2) :
 * « Aucune observation à Warluzel dans cette base », « Aucune observation dans la ZNIEFF « … »
 * pour cette base ». `nom` est le libellé, homonymes compris.
 */
export function phraseZoneSansObservation(type: string, nom: string): string {
  if (type === 'com') return `Aucune observation à ${nom} dans cette base`
  return `Aucune observation ${DANS_LE_TYPE[type] ?? 'dans la zone'} « ${nom} » pour cette base`
}

/** Les modes connus, dans l'ordre de l'écran. */
export const ZONES_AFFICHEES_MODES = ['observees', 'referentiel'] as const

export type ModeZonesAffichees = (typeof ZONES_AFFICHEES_MODES)[number]

/** Forme stockée sous `admin_config['zones_affichees']`. */
export interface ZonesAffichees {
  mode: ModeZonesAffichees
}

/** Défaut : les zones observées seules. Aucune ligne DB requise. */
export const ZONES_AFFICHEES_DEFAUT: Readonly<ZonesAffichees> = Object.freeze({ mode: 'observees' })

const estObjet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Le mode est-il l'un des modes connus ? */
export function estModeZonesAffichees(v: unknown): v is ModeZonesAffichees {
  return typeof v === 'string' && (ZONES_AFFICHEES_MODES as readonly string[]).includes(v)
}

/** Le réglage effectif depuis la valeur brute de la base. Un membre inconnu est ignoré. */
export function resolveZonesAffichees(stocke: unknown): ZonesAffichees {
  if (estObjet(stocke) && estModeZonesAffichees(stocke.mode)) return { mode: stocke.mode }
  return { mode: ZONES_AFFICHEES_DEFAUT.mode }
}

/**
 * Ce que l'écran admin re-poste (méta-patron 6) : préserve l'absence, écarte ce que le schéma
 * d'écriture refuserait. Jamais la sortie du résolveur, qui figerait le défaut.
 */
export function sanitizeStoredZonesAffichees(stocke: unknown): Partial<ZonesAffichees> {
  if (estObjet(stocke) && estModeZonesAffichees(stocke.mode)) return { mode: stocke.mode }
  return {}
}
