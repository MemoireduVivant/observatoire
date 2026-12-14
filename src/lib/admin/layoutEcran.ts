// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le rangement d'un monde dans l'écran Graphiques : noyau PUR du brouillon de `layout_config`
 * (story `backlog-sommaire-14a-ecriture-layout-admin-plomberie`).
 *
 * L'écran charge, à côté de sa clé d'attributs (`stats_config` ou `visu_config`), une clé du
 * brouillon `LAYOUT_CONFIG_MONDE_API_KEY` dont la valeur est **le monde de l'écran tel que la base
 * le porte**, assaini (`mondeStocke`). Trois lectures, à ne pas confondre :
 *
 * - **la référence** est cette valeur stockée, jamais la sortie du résolveur (méta-patron 6) ;
 * - **l'affichage** et ses marqueurs (`origine`, `ajoutees`, `inconnus`) sont la résolution de la
 *   ligne dont le monde est remplacé par le brouillon (`afficherMonde`), recalculée à chaque geste ;
 * - **l'écriture** (`ecritureMonde`) ne poste que les feuilles modifiées, sauf au premier
 *   enregistrement d'un monde sans `blocs`, qui y transfère l'ordre historique dérivé.
 *
 * ⛔ **Le transfert de propriété de l'ordre** : `stats_config` et `visu_config` s'écrivent en
 * entier, et l'écran n'y écrit plus `order`. Sans transfert, un seul interrupteur basculé sur un
 * monde encore dérivé effacerait `order` en base, la dérivation retomberait sur l'ordre du registre
 * et la page publique changerait d'ordre en silence. D'où la dérivation postée, dans le même lot :
 * c'est l'exception unique et nommée au méta-patron 6, la feuille `blocs` seulement, jamais
 * `presentation` (ses défauts ne sont jamais matérialisés).
 *
 * Aucun `pool`, aucun React : `StatistiquesPanel` le consomme. Doc : `docs/admin-config/layout-config.md`,
 * section « L'écran ».
 */
import type { Monde } from '@/lib/appModeCore'
import { egalProfond } from '@/lib/adminDraft'
import {
  LAYOUT_CONFIG_MONDE_API_KEY,
  aplatirMonde,
  catalogueDuMonde,
  resolveLayoutConfig,
  retirerInconnus,
  sanitizeStoredLayoutConfig,
  type BlocDuMonde,
  type BlocSectionEspece,
  type LayoutMondeResolu,
} from '@/lib/layoutConfig'

type Objet = Record<string, unknown>

const estObjet = (v: unknown): v is Objet => typeof v === 'object' && v !== null && !Array.isArray(v)

/** La matière de la dérivation historique : les clés d'attributs CHARGÉES, jamais leur brouillon. */
export interface HistoriqueLayout {
  stats_config: unknown
  visu_config: unknown
}

/**
 * Le nom du jeton de version d'un monde, tel que `GET /api/admin/config` le sert et que le lot le
 * rend (`layout_config_monde.espece`). ⛔ Jamais la version de la clé de table `layout_config` : un
 * horodatage y est refusé en 400 (forme de jeton de la story 5).
 */
export function cleVersionMonde(monde: Monde): string {
  return `${LAYOUT_CONFIG_MONDE_API_KEY}.${monde}`
}

/**
 * **La ligne est-elle illisible en entier ?** Version inconnue, ou `mondes` sans `version` (R4-2).
 * Même prédicat que `refusEcrasement` : sur une telle ligne, aucune écriture par monde ne passe,
 * pas même avec `ecraser_illisible` (story 5). Seules l'écriture entière de l'opérateur et
 * « Réinitialiser » en sortent.
 */
export function ligneIllisible(stored: unknown): boolean {
  if (!estObjet(stored)) return false
  if (stored.version !== undefined) return stored.version !== 1
  return stored.mondes !== undefined
}

/** Le monde de l'écran tel que la base le porte, assaini : la RÉFÉRENCE du brouillon. Absent : `undefined`. */
export function mondeStocke(monde: Monde, stored: unknown): unknown {
  const ligne = sanitizeStoredLayoutConfig(stored) as { mondes?: unknown }
  return estObjet(ligne.mondes) && Object.hasOwn(ligne.mondes, monde) ? ligne.mondes[monde] : undefined
}

/**
 * La ligne stockée assainie dont le monde est remplacé par `valeurMonde`. Un monde absent reste
 * absent, jamais un `{}` à sa place (un `{}` serait un monde réglé vide, qui n'est pas la
 * dérivation). Une ligne illisible est rendue telle quelle : rien ne s'y substitue.
 */
export function ligneAvecMonde(monde: Monde, stored: unknown, valeurMonde: unknown): unknown {
  if (ligneIllisible(stored)) return stored
  const ligne = sanitizeStoredLayoutConfig(stored) as { mondes?: Objet }
  const mondes: Objet = { ...ligne.mondes }
  if (valeurMonde === undefined) delete mondes[monde]
  else mondes[monde] = valeurMonde
  return Object.keys(mondes).length === 0 ? {} : { version: 1, mondes }
}

/**
 * **Ce que l'écran affiche** : la résolution de la ligne dont le monde est remplacé par
 * `valeurMonde` (le brouillon, ou la référence). Une ligne illisible en entier est `illisible`,
 * y compris celle que le résolveur lit comme dérivée (`mondes` sans `version`).
 */
export function afficherMonde<M extends Monde>(
  monde: M,
  stored: unknown,
  valeurMonde: unknown,
  historique: HistoriqueLayout,
): LayoutMondeResolu<M> {
  if (!ligneIllisible(stored)) return resolveLayoutConfig(monde, ligneAvecMonde(monde, stored, valeurMonde), historique)
  const lu = resolveLayoutConfig(monde, stored, historique)
  return { ...lu, origine: 'illisible', inconnus: lu.inconnus.length > 0 ? lu.inconnus : ['version'] }
}

/**
 * **Les blocs que l'éditeur affiche et modifie** (story `backlog-sommaire-14b`) : ceux de
 * `valeurMonde` tels quels, complétés en fin de racine des clés du catalogue qu'ils ne rangent pas
 * (la règle 6 de la réconciliation, seule) ; la résolution quand `valeurMonde` ne porte pas de
 * `blocs` ou que le monde est illisible.
 *
 * ⛔ **Jamais la résolution d'un brouillon qui porte des blocs** : la réconciliation aplatit une
 * section au titre vide ou en double (règle 4), et la section disparaîtrait de l'écran pendant que
 * l'admin efface son titre pour le retaper. L'écran la montre, signale le titre et bloque la barre.
 */
export function blocsEditeur<M extends Monde>(monde: M, stored: unknown, valeurMonde: unknown, historique: HistoriqueLayout): BlocDuMonde<M>[] {
  const affiche = afficherMonde(monde, stored, valeurMonde, historique)
  if (affiche.origine === 'illisible' || !estObjet(valeurMonde) || !Array.isArray(valeurMonde.blocs)) return affiche.blocs
  const blocs = valeurMonde.blocs as BlocDuMonde<M>[]
  const ranges = new Set(aplatirMonde({ blocs }))
  const manquantes = catalogueDuMonde(monde).filter((cle) => !ranges.has(cle))
  return manquantes.length === 0 ? blocs : [...blocs, ...(manquantes.map((cle) => ({ type: 'stat', cle })) as BlocDuMonde<M>[])]
}

/** Le monde affiché porte-t-il une section ? */
export function porteDesSections(monde: { blocs: readonly { type: string }[] }): boolean {
  // L'écran admin demande si l'arbre se modifie depuis la liste plate, pas si le site public a un sommaire.
  return monde.blocs.some((b) => b.type === 'section') // sommaire-actif-exempt: écran admin, arbre modifiable
}

/**
 * **L'arbre se modifie-t-il depuis l'écran ?** Non sur un monde illisible, référence ou ligne : le
 * seul geste y est « Retirer les réglages inconnus » (story 14a). Un monde à sections se modifie
 * depuis l'éditeur de la story 14b (`modifierBlocs`) ; la liste plate, elle, ne le réécrit jamais
 * (`deplacerDansListe`).
 */
export function arbreModifiable(
  monde: Monde,
  stored: unknown,
  reference: unknown,
  brouillon: unknown,
  historique: HistoriqueLayout,
): boolean {
  if (afficherMonde(monde, stored, reference, historique).origine === 'illisible') return false
  return afficherMonde(monde, stored, brouillon, historique).origine !== 'illisible'
}

/**
 * **L'aller-retour ramène le brouillon à la référence** (AC1) : des `blocs` qui égalent, par
 * valeur, ceux de la référence résolue redeviennent ceux de la référence (absents s'ils l'étaient),
 * puis un brouillon égal à la référence redevient la référence, monde absent compris. Précédent :
 * l'emplacement du bandeau KPI, « la comparaison est résolue, la valeur écrite ne l'est jamais ».
 */
export function normaliserBrouillon(
  monde: Monde,
  stored: unknown,
  reference: unknown,
  brouillon: unknown,
  historique: HistoriqueLayout,
): unknown {
  if (!estObjet(brouillon)) return brouillon
  let suivant: Objet = brouillon
  if (suivant.blocs !== undefined && egalProfond(suivant.blocs, afficherMonde(monde, stored, reference, historique).blocs)) {
    const { blocs: _retires, ...reste } = suivant
    suivant = estObjet(reference) && reference.blocs !== undefined ? { ...reste, blocs: reference.blocs } : reste
  }
  if (egalProfond(suivant, reference)) return reference
  if (reference === undefined && Object.values(suivant).every((v) => v === undefined)) return undefined
  return suivant
}

/**
 * **Un geste de l'éditeur à sections** (story `backlog-sommaire-14b`) : `geste` reçoit les blocs
 * de l'éditeur (`blocsEditeur`) et rend les suivants, par le noyau `layoutEditeur.ts`. Rend le
 * brouillon suivant du monde.
 *
 * - arbre non modifiable (monde illisible) : le brouillon, inchangé ;
 * - le premier geste matérialise les blocs affichés, modifiés par le geste ; `presentation`
 *   absente reste absente ;
 * - des blocs revenus à ceux de la référence ramènent le brouillon à la référence.
 */
export function modifierBlocs<M extends Monde>(
  monde: M,
  stored: unknown,
  reference: unknown,
  brouillon: unknown,
  historique: HistoriqueLayout,
  geste: (blocs: BlocDuMonde<M>[]) => BlocDuMonde<M>[],
): unknown {
  if (!arbreModifiable(monde, stored, reference, brouillon, historique)) return brouillon
  const avant = blocsEditeur(monde, stored, brouillon, historique)
  const apres = geste(avant)
  if (apres === avant || egalProfond(apres, avant)) return brouillon
  const suivant = sansPointeurOrphelin({ ...(estObjet(brouillon) ? brouillon : {}), blocs: apres }, reference)
  return normaliserBrouillon(monde, stored, reference, suivant, historique)
}

/**
 * Story `backlog-bandeau-1` : un geste qui fait disparaître la section pointée par
 * `presentation.section_initiale` vide le pointeur DANS LE MÊME GESTE, sinon le lot posterait des
 * blocs sans la section que la présentation stockée désigne encore. Règle d'élagage de
 * `reglerPresentation` : une présentation vidée reste `{}` si la référence en portait une (pour que
 * le lot efface le pointeur stocké), disparaît sinon.
 */
function sansPointeurOrphelin(monde: Objet & { blocs: readonly { type: string; id?: string }[] }, reference: unknown): Objet {
  const pres = monde.presentation
  if (!estObjet(pres) || typeof pres.section_initiale !== 'string') return monde
  const id = pres.section_initiale
  if (monde.blocs.some((b) => b.type === 'section' && b.id === id)) return monde
  const { section_initiale: _retire, ...reste } = pres
  if (Object.keys(reste).length > 0 || (estObjet(reference) && estObjet(reference.presentation))) return { ...monde, presentation: reste }
  const { presentation: _vide, ...sans } = monde
  return sans
}

/**
 * **Le geste d'ordre de la liste plate** (story 14a, AC1, AC3) : `ordre` est l'ordre des clés que
 * la liste vient d'afficher. Rend le brouillon suivant du monde. L'écran Graphiques passe désormais
 * par l'éditeur (`modifierBlocs`) ; ce geste reste celui d'une racine plate.
 *
 * - arbre non modifiable (monde illisible), ou qui porte une section : le brouillon, inchangé ;
 * - le premier geste matérialise les blocs résolus, modifiés par le geste (une racine plate) ;
 *   `presentation` absente reste absente ;
 * - un ordre revenu à celui de la référence ramène le brouillon à la référence.
 */
export function deplacerDansListe(
  monde: Monde,
  stored: unknown,
  reference: unknown,
  brouillon: unknown,
  historique: HistoriqueLayout,
  ordre: readonly string[],
): unknown {
  if (!arbreModifiable(monde, stored, reference, brouillon, historique)) return brouillon
  if (porteDesSections(afficherMonde(monde, stored, brouillon, historique))) return brouillon
  const affichees = aplatirMonde(afficherMonde(monde, stored, brouillon, historique))
  const connues = new Set(affichees)
  const lues = new Set<string>()
  const cles: string[] = []
  for (const cle of ordre) {
    if (!connues.has(cle) || lues.has(cle)) continue
    lues.add(cle)
    cles.push(cle)
  }
  // Une clé affichée que la liste n'a pas rendue garde sa place relative, en fin : jamais perdue.
  for (const cle of affichees) if (!lues.has(cle)) cles.push(cle)
  if (egalProfond(cles, affichees)) return brouillon
  const blocs = cles.map((cle) => ({ type: 'stat', cle }))
  return normaliserBrouillon(monde, stored, reference, { ...(estObjet(brouillon) ? brouillon : {}), blocs }, historique)
}

/** Le geste « Retirer les réglages inconnus » : le monde au brouillon, les DEUX feuilles de `retirerInconnus`. */
export function mondeSansInconnus(monde: Monde, stored: unknown): Objet {
  return retirerInconnus(monde, stored) as unknown as Objet
}

/** Ce que le lot écrit pour un monde. */
export interface EcritureMonde {
  /** Le fragment posté sous `LAYOUT_CONFIG_MONDE_API_KEY` : ce monde seul, ses seules feuilles écrites. */
  fragment: { mondes: Partial<Record<Monde, Objet>> }
  /** Le geste « Retirer les réglages inconnus » : seul ce drapeau écrase un monde illisible. */
  ecraserIllisible: boolean
  /** Le monde tel que la base le portera après l'écriture : la nouvelle référence du brouillon. */
  mondeApres: Objet
  /**
   * La ligne stockée assainie dont le monde est remplacé par `mondeApres` : la valeur complète de la
   * charge du bac à sable (`options.valeurComplete`), et la ligne que l'écran retient après le succès.
   */
  ligneApres: unknown
}

/**
 * **Ce que le lot écrit pour ce monde, ou `null`** (AC6, AC8, AC11). Appelée par l'adaptateur de la
 * clé du layout quand elle est modifiée, et par celui de la clé d'attributs quand elle ne l'est pas
 * (le transfert) : un seul point de calcul, une seule entrée par lot.
 *
 * - ligne illisible en entier : `null`, aucune écriture par monde ne passerait ;
 * - référence illisible : seul le geste « Retirer les réglages inconnus » écrit, avec
 *   `ecraser_illisible` et les DEUX feuilles (`presentation: {}` comprise, R14-15) ; sans `blocs`
 *   lisibles, la dérivation, puisque le serveur exige les deux feuilles ;
 * - sinon : `blocs` si l'arbre a changé ou si la référence n'en porte pas (transfert de la
 *   dérivation historique, une racine plate), `presentation` si elle a changé ; rien d'autre.
 */
export function ecritureMonde(
  monde: Monde,
  stored: unknown,
  reference: unknown,
  brouillon: unknown,
  historique: HistoriqueLayout,
): EcritureMonde | null {
  if (ligneIllisible(stored)) return null
  const ref: Objet = estObjet(reference) ? reference : {}
  const b: Objet = estObjet(brouillon) ? brouillon : {}
  const derivee = (): BlocDuMonde[] => afficherMonde(monde, stored, { ...b, blocs: undefined }, historique).blocs

  if (afficherMonde(monde, stored, reference, historique).origine === 'illisible') {
    if (egalProfond(brouillon, reference)) return null
    const feuilles: Objet = { blocs: b.blocs ?? derivee(), presentation: b.presentation ?? {} }
    return { fragment: { mondes: { [monde]: feuilles } }, ecraserIllisible: true, mondeApres: feuilles, ligneApres: ligneAvecMonde(monde, stored, feuilles) }
  }

  const feuilles: Objet = {}
  if (b.blocs !== undefined ? ref.blocs === undefined || !egalProfond(b.blocs, ref.blocs) : ref.blocs === undefined) {
    feuilles.blocs = b.blocs ?? derivee()
  }
  if (b.presentation !== undefined && !egalProfond(b.presentation, ref.presentation)) feuilles.presentation = b.presentation
  if (Object.keys(feuilles).length === 0) return null
  const mondeApres = { ...ref, ...feuilles }
  return { fragment: { mondes: { [monde]: feuilles } }, ecraserIllisible: false, mondeApres, ligneApres: ligneAvecMonde(monde, stored, mondeApres) }
}

/**
 * La vue du monde que la barre COMPTE : la forme de l'arbre de l'éditeur, les champs de ses sections
 * et la présentation stockée. Sans elle, le premier déplacement sur un monde dérivé (référence absente, brouillon qui matérialise
 * toute la racine) compterait chaque bloc ; résolu, il compte un. Les blocs de l'éditeur, pas la
 * résolution : un titre effacé ne doit pas compter la section aplatie (story 14b).
 */
export function vuePourCompter(monde: Monde, stored: unknown, valeurMonde: unknown, historique: HistoriqueLayout): unknown {
  const blocs = blocsEditeur(monde, stored, valeurMonde, historique)
  const sections = blocs.filter((b): b is BlocSectionEspece => b.type === 'section')
  return {
    // Story 14b : toute la forme de l'arbre (ordre et appartenance) compte UNE modification, puis
    // chaque champ réglé d'une section la sienne. Compter les feuilles de l'arbre ferait afficher
    // « 165 modifications » à « Partir des sections proposées ».
    structure: JSON.stringify(blocs.map((b) => (b.type === 'section' ? [b.id, b.blocs.map((s) => s.cle)] : b.cle))),
    sections: Object.fromEntries(
      sections.map((s) => [
        s.id,
        { titre: s.titre, description: s.description, couleur: s.style?.couleur, disponibilite: s.disponibilite, min_rang: s.min_rang, min_rang_sens: s.min_rang_sens },
      ]),
    ),
    presentation: estObjet(valeurMonde) ? valeurMonde.presentation : undefined,
  }
}
