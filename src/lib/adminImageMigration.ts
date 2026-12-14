// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Planificateur de la migration des images `admin_config`
 * (story `backlog-images-admin-config`, T8/AC9 · D7).
 *
 * ⛔ **Pourquoi la logique vit ici et non dans le script.** AC9 exige l'IDEMPOTENCE : « deux
 * exécutions successives produisent le même état ». Le prouver en lançant deux fois un script
 * qui parle à une base et à un navigateur est lent, fragile, et ne prouve rien sur les cas
 * qu'on n'a pas sous la main. La décision est donc une **fonction pure**, testée directement ;
 * le script (`scripts/migrate_admin_config_images.ts`) ne fournit que les entrées/sorties.
 *
 * ## Le piège d'idempotence, et pourquoi la sélection est DIMENSIONNELLE
 *
 * ⛔ **Le critère naïf — « recompresser toute image au-dessus de N caractères » — N'EST PAS
 * idempotent, et sa non-idempotence est DESTRUCTRICE.** Ré-encoder un JPEG déjà encodé le
 * dégrade à chaque passe (perte générationnelle) et son poids varie légèrement : une image qui
 * reste au-dessus de N après la première passe serait ré-encodée à la deuxième, à la troisième,
 * et se déliterait à chaque exécution du script — sans qu'aucune erreur n'apparaisse.
 *
 * ⇒ Le critère est **les DIMENSIONS**, jamais le poids : on recompresse si et seulement si
 * l'image dépasse les bornes de sa cible. Après une passe, `calculerDimensions` garantit
 * qu'elle est **dans** les bornes ⇒ la passe suivante la saute, par construction. Idempotence
 * prouvée par le type de la décision, pas par un essai.
 *
 * ⚠️ **Limite assumée, écrite pour ne pas être re-découverte** : une image déjà aux bonnes
 * dimensions mais encodée à qualité 1,0 n'est PAS retouchée. Ce n'est pas un oubli — c'est le
 * prix de l'idempotence. Le plafond serveur (`adminImageBudget.ts`) borne les entrantes ;
 * l'option `--forcer` du script permet à un exploitant de demander une passe unique
 * supplémentaire, en connaissance de la perte générationnelle.
 *
 * Module **PUR** (aucun `pool`, aucun DOM) — le décodage d'image et le canvas sont injectés
 * par le script sous forme de deux fonctions.
 */
import {
  CIBLE_FAVICON,
  CIBLE_LOGO,
  CIBLE_OG_IMAGE,
  CIBLE_POPUP,
  calculerDimensions,
  type CibleCompression,
} from './imageCompression'
import { constructionSvgInterdite, estSvgEnLigne } from './svgSafety'

/**
 * Cible de compression selon le CHEMIN du champ dans la configuration.
 *
 * ⚠️ Les chemins sont ceux produits par `imagesEnLigne` (`adminImageBudget.ts`), racine =
 * nom de la clé. L'indice de tableau est normalisé (`[0]` → `[]`) avant la recherche : les dix
 * pop'ups possibles partagent évidemment la même cible.
 */
export const CIBLES_PAR_CHEMIN: ReadonlyArray<{ chemin: string; cible: CibleCompression }> = [
  { chemin: 'editorial.popups[].image', cible: CIBLE_POPUP },
  // Une instance LEGACY (sans `popups`) garde son image ici et elle est encore LUE : la
  // migration doit donc la compresser, pas seulement la supprimer (cf. `miroirImageMort`).
  { chemin: 'editorial.welcome_image', cible: CIBLE_POPUP },
  { chemin: 'logo.data', cible: CIBLE_LOGO },
  { chemin: 'favicon.data', cible: CIBLE_FAVICON },
  { chemin: 'og_image.data', cible: CIBLE_OG_IMAGE },
]

/** `editorial.popups[3].image` → `editorial.popups[].image`. */
export function normaliserChemin(chemin: string): string {
  return chemin.replace(/\[\d+\]/g, '[]')
}

export function cibleDuChemin(chemin: string): CibleCompression | null {
  const normalise = normaliserChemin(chemin)
  return CIBLES_PAR_CHEMIN.find((c) => c.chemin === normalise)?.cible ?? null
}

/**
 * Faut-il recompresser ? **Uniquement** si l'image sort des bornes de sa cible.
 *
 * ⛔ Aucun critère de poids ici, volontairement : voir le piège d'idempotence en tête de
 * fichier. Un `||` sur la longueur rendrait le script destructeur à la répétition.
 */
export function doitRecompresser(
  largeur: number,
  hauteur: number,
  cible: CibleCompression,
): boolean {
  const cible2 = calculerDimensions(largeur, hauteur, cible)
  return cible2.width !== largeur || cible2.height !== hauteur
}

/**
 * Le miroir `welcome_image` est-il MORT pour cette valeur d'`editorial` ?
 *
 * ⚠️ Mort **si et seulement si** `popups` est un tableau : c'est exactement la condition sous
 * laquelle `resolveEditorialPopups` ne regarde plus les champs `welcome*`. Le retirer sur une
 * instance LEGACY (sans `popups`) effacerait l'image d'accueil de son site public — la seule
 * façon de transformer cette migration en perte de donnée.
 */
export function miroirImageMort(editorial: unknown): boolean {
  if (editorial === null || typeof editorial !== 'object') return false
  const e = editorial as Record<string, unknown>
  return Array.isArray(e.popups) && typeof e.welcome_image === 'string' && e.welcome_image !== ''
}

export interface ActionMigration {
  chemin: string
  genre: 'miroir-retire' | 'recompressee' | 'sautee-dimensions' | 'sautee-svg' | 'svg-dangereux' | 'sans-cible'
  avant: number
  apres: number
  detail?: string
}

/** Dimensions intrinsèques d'une image en ligne — fournies par le navigateur. */
export type Sonde = (dataUrl: string) => Promise<{ largeur: number; hauteur: number }>
/** Compression d'une image en ligne — fournie par le navigateur (module de production). */
export type Compresseur = (dataUrl: string, cible: CibleCompression) => Promise<string>

/**
 * Plan + application de la migration sur UNE clé. Rend une **copie** transformée : la valeur
 * d'entrée n'est jamais mutée (un script qui écrit ce qu'il a muté ne peut plus montrer l'avant).
 *
 * @param forcer recompresse même si les dimensions sont déjà dans les bornes. ⚠️ Casse
 *               l'idempotence par conception — réservé à une passe manuelle d'exploitant.
 */
export async function migrerCle(
  cle: string,
  valeur: unknown,
  sonde: Sonde,
  compresseur: Compresseur,
  options: { forcer?: boolean } = {},
): Promise<{ valeur: unknown; actions: ActionMigration[] }> {
  const actions: ActionMigration[] = []
  const copie: unknown = JSON.parse(JSON.stringify(valeur ?? null))

  // 1. Retrait du miroir mort (AC1/D2 côté données).
  if (cle === 'editorial' && miroirImageMort(copie)) {
    const e = copie as Record<string, unknown>
    const avant = String(e.welcome_image).length
    delete e.welcome_image
    actions.push({ chemin: 'editorial.welcome_image', genre: 'miroir-retire', avant, apres: 0 })
  }

  // 2. Recompression, en place, par marche récursive.
  const marche = async (noeud: unknown, chemin: string): Promise<unknown> => {
    if (typeof noeud === 'string') {
      if (!noeud.startsWith('data:image/')) return noeud
      const cible = cibleDuChemin(chemin)
      if (!cible) {
        actions.push({ chemin, genre: 'sans-cible', avant: noeud.length, apres: noeud.length })
        return noeud
      }
      if (estSvgEnLigne(noeud)) {
        // ⛔ Un SVG n'est JAMAIS rastérisé (D4). On le SIGNALE s'il est douteux : le plafond
        // serveur laisse passer les SVG hérités (droit d'antériorité), donc si personne ne les
        // nomme ici, personne ne les nommera jamais.
        const construction = constructionSvgInterdite(noeud)
        actions.push({
          chemin,
          genre: construction ? 'svg-dangereux' : 'sautee-svg',
          avant: noeud.length,
          apres: noeud.length,
          detail: construction ?? undefined,
        })
        return noeud
      }
      const { largeur, hauteur } = await sonde(noeud)
      if (!options.forcer && !doitRecompresser(largeur, hauteur, cible)) {
        actions.push({
          chemin,
          genre: 'sautee-dimensions',
          avant: noeud.length,
          apres: noeud.length,
          detail: `${largeur}×${hauteur} déjà dans les bornes`,
        })
        return noeud
      }
      const sortie = await compresseur(noeud, cible)
      // ⚠️ On n'écrit que si ça allège RÉELLEMENT : une recompression qui alourdit (image déjà
      // optimale, ou PNG de photo) serait une régression silencieuse.
      if (sortie.length >= noeud.length) {
        actions.push({
          chemin,
          genre: 'sautee-dimensions',
          avant: noeud.length,
          apres: noeud.length,
          detail: `recompression plus lourde (${sortie.length}) — conservée telle quelle`,
        })
        return noeud
      }
      actions.push({
        chemin,
        genre: 'recompressee',
        avant: noeud.length,
        apres: sortie.length,
        detail: `${largeur}×${hauteur} → bornes de la cible`,
      })
      return sortie
    }
    if (Array.isArray(noeud)) {
      const out: unknown[] = []
      for (let i = 0; i < noeud.length; i++) out.push(await marche(noeud[i], `${chemin}[${i}]`))
      return out
    }
    if (noeud !== null && typeof noeud === 'object') {
      const out: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(noeud as Record<string, unknown>)) {
        out[k] = await marche(v, chemin ? `${chemin}.${k}` : k)
      }
      return out
    }
    return noeud
  }

  const migre = await marche(copie, cle)
  return { valeur: migre, actions }
}
