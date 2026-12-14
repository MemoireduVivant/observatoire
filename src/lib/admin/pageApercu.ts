// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La page qu'ouvre un lien « Voir l’effet… » de la carte « Affichage des sections » (story
 * `backlog-sommaire-15-reglages-affichage-admin`, AC10) : noyau PUR, testé sur des réponses
 * simulées, replis compris.
 *
 * Une page du monde qui a des graphiques à montrer : la commune la plus observée, la fiche de
 * l'espèce la plus observée, la fiche de sa famille. Toute lecture échouée ou vide replie sur
 * l'accueil du monde, d'où le lien de prévisualisation se propage aux fiches (BAS-1bis).
 *
 * ⛔ Toujours un chemin INTERNE, jamais `/admin` ni une URL absolue : la porte `ouvrirPreview` le
 * repasse par les refus d'`avecPreview`, mais un chemin refusé là y retomberait sur la racine.
 */
import { ficheCanonicalPath } from '@/lib/ficheRoutes'

/** Les accueils des deux mondes : le repli de toute lecture échouée ou vide. */
export const ACCUEIL_APERCU = Object.freeze({ territoire: '/territoires', especes: '/especes' })

/** Un code commune lisible : jamais un fragment de chemin servi tel quel. */
const FORME_INSEE = /^[0-9A-Za-z]{2,10}$/

/** Le premier élément de plus grand `nb_obs` (premier rencontré à égalité). */
function plusObserve<T extends { nb_obs: number }>(liste: readonly T[]): T | undefined {
  let meilleur: T | undefined
  for (const x of liste) if (Number.isFinite(x.nb_obs) && (!meilleur || x.nb_obs > meilleur.nb_obs)) meilleur = x
  return meilleur
}

/**
 * Territoires : la page de la commune qui compte le plus d'observations (`/api/communes/stats`),
 * si le type commune est proposé aux visiteurs (`territories_config`) ; sinon l'accueil.
 */
export function pageApercuTerritoire(
  communes: readonly { insee: string; nb_obs: number }[] | null,
  communeServie: boolean,
): string {
  if (!communeServie || !communes) return ACCUEIL_APERCU.territoire
  const c = plusObserve(communes.filter((x) => typeof x.insee === 'string' && FORME_INSEE.test(x.insee)))
  return c ? `/territoire/com/${c.insee}` : ACCUEIL_APERCU.territoire
}

/**
 * Espèces : la fiche de l'espèce la plus observée (`/api/especes/catalogue`), et la fiche de la
 * famille de cette espèce, en descendant le classement tant que `cd_ref_famille` est nul. Une
 * lecture du catalogue sert les deux liens.
 */
export function pagesApercuEspeces(
  catalogue: readonly { cd_ref: number; nb_obs: number; cd_ref_famille: number | null }[] | null,
): { espece: string; taxon: string } {
  const lisibles = (catalogue ?? []).filter((e) => Number.isInteger(e.cd_ref) && e.cd_ref > 0 && Number.isFinite(e.nb_obs))
  const premiere = plusObserve(lisibles)
  if (!premiere) return { espece: ACCUEIL_APERCU.especes, taxon: ACCUEIL_APERCU.especes }
  // Tri stable : à égalité, l'ordre de la réponse, comme `plusObserve`.
  const classement = [premiere, ...[...lisibles].sort((a, b) => b.nb_obs - a.nb_obs).filter((e) => e !== premiere)]
  const avecFamille = classement.find((e) => Number.isInteger(e.cd_ref_famille) && (e.cd_ref_famille as number) > 0)
  return {
    espece: ficheCanonicalPath('espece', premiere.cd_ref),
    taxon: avecFamille ? ficheCanonicalPath('famille', avecFamille.cd_ref_famille as number) : ACCUEIL_APERCU.especes,
  }
}
