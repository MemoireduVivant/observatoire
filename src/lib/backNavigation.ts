// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Résolveur UNIQUE du bouton « retour » des fiches — story
 * `backlog-retour-fiche-monde-intrinseque`.
 *
 * Module **PUR** : aucune I/O, aucun import de `pool`, `appMode`, `appModeCore`,
 * `next/navigation`. Il répond à une seule question, en une seule fois :
 *
 *   « d'où vient ce visiteur, et comment le lui dire ? »
 *
 * ⚠️ **La faute d'origine était structurelle, pas textuelle.** Avant cette story il
 * existait DEUX chemins de calcul pour une seule décision : `backHref = fromHref ??
 * '/territoires'` d'un côté, `deriveBackLabel(fromHref)` de l'autre. Deux chemins
 * divergent toujours : `?from=/especes` produisait le libellé « Retour aux
 * territoires » au-dessus d'une destination `/especes`. Réparer les regex n'aurait
 * réparé que l'instance du jour. Ici la destination et son libellé naissent
 * **ensemble**, dans le même objet littéral, et la sélection porte sur l'objet
 * ENTIER (`retourContexte ?? retourMonde`) — jamais champ par champ.
 *
 * ⛔ **Ne JAMAIS écrire `href: retourContexte?.href ?? retourMonde.href`** en
 * calculant le label ailleurs : `hrefA ?? hrefB` détruit l'origine de la valeur,
 * `{href,label}A ?? {href,label}B` n'en détruit aucune. C'est exactement la faute
 * que ce module existe pour rendre inécrivable.
 *
 * ⛔ **Ni `landingFor`, ni `homeFor`, ni aucune clé `admin_config`.** Le repli
 * (`?from=` absent) est **INTRINSÈQUE à la route** de la page qui rend le bouton :
 * une fiche `/espece/*` ou `/taxon/*` appartient au monde espèce, point. Ce n'est
 * pas une heuristique, c'est une tautologie — donc correcte même quand tout
 * contexte a été perdu (lien partagé, QR code, moteur de recherche), qui est le cas
 * MAJORITAIRE. Appeler `landingFor` écraserait une donnée observée par un défaut de
 * tenant, et un tenant en `dual` + `default_world: 'territoire'` renverrait un
 * visiteur de fiche espèce sur l'accueil territoire : le bug d'origine, reproduit
 * par réglage, avec un libellé honnête — la version la plus dure à diagnostiquer.
 * `homeFor` est superflu : `assertMondeActif` garde déjà les deux routes fiches en
 * amont, donc `app_mode ∈ {monde-de-la-page, 'dual'}` est prouvé au point d'appel.
 *
 * ⚠️ **Le mot « Retour » n'est écrit QUE si une provenance a été constatée.** Un
 * visiteur arrivé par QR code sur un panneau de réserve n'a pas de « avant » : lui
 * écrire « Retour » lui affirme quelque chose de faux et le fait douter de lui.
 * Sans provenance, le bouton dit « Toutes les espèces » / « Tous les territoires ».
 * Ce n'est pas une seconde affordance — c'est la même, au même pixel, qui cesse de
 * prétendre.
 */

/** Monde de la page qui REND le bouton (pas celui de la provenance). */
export type BackRoute = 'espece' | 'territoire'

/**
 * Destination du bouton retour et son libellé, **indissociables**. Le type est
 * volontairement scellé (`readonly`) : il porte le contrat « ces deux champs
 * viennent de la même branche ».
 */
export interface BackTarget {
  readonly href: string
  readonly label: string
}

/**
 * Accueils canoniques — slash final OBLIGATOIRE (`trailingSlash: true` dans
 * `next.config.js`). Le repli historique `'/territoires'` non slashé déclenchait un
 * 308 de normalisation à CHAQUE clic sur le bouton retour, en production.
 *
 * ⛔ **Ne pas les importer d'`appModeCore`** (`CibleMonde`) : ce serait rouvrir le
 * couplage que ce module ferme exprès. L'égalité des valeurs entre les deux modules
 * est garantie par un test de parité (`backNavigation.test.ts`) — **couplage par
 * test, pas par import**.
 */
export const ACCUEIL_ESPECES = '/especes/'
export const ACCUEIL_TERRITOIRES = '/territoires/'

/**
 * Catégories articulées des 7 types de territoire. Locales et littérales : les
 * libellés de `TERRITOIRE_LABELS_SINGULAR` n'ont pas d'article, et ce module ne
 * doit pas importer `territoireConfig.ts` (qui tire `vm()` → `process.env`).
 */
const CATEGORIE_TERRITOIRE: Record<string, string> = {
  com: 'la commune',
  znieff: 'la ZNIEFF',
  ens: "l'espace naturel sensible",
  pnr: 'le parc naturel régional',
  rnn: 'la réserve naturelle nationale',
  epci: "l'intercommunalité",
  mailles: 'la maille',
}

/** Catégories articulées des 5 rangs supra routables (`genre` non routable, D1 Epic 9). */
const CATEGORIE_RANG: Record<string, string> = {
  regne: 'le règne',
  phylum: "l'embranchement",
  classe: 'la classe',
  ordre: "l'ordre",
  famille: 'la famille',
}

/** `le X` → `au X` · `les X` → `aux X` · `la X` / `l'X` → `à la X` / `à l'X`. */
function aPlus(categorie: string): string {
  if (categorie.startsWith('les ')) return `aux ${categorie.slice(4)}`
  if (categorie.startsWith('le ')) return `au ${categorie.slice(3)}`
  return `à ${categorie}`
}

/** `de X` avec élision devant voyelle ou h muet (« la commune d'Amiens »). */
function dePlus(nom: string): string {
  return /^[aeiouyàâäéèêëîïôöûüh]/i.test(nom) ? `d'${nom}` : `de ${nom}`
}

/**
 * Libellé d'un retour contextuel. Le nom, quand il est connu, **nomme** la cible —
 * « Retour à la commune de Rue » vaut trois fois « Retour au territoire ».
 *
 * ⛔ **On n'invente jamais un nom, et on n'en encode jamais dans l'URL** : le nom ne
 * peut venir que d'un appelant qui le détient déjà, jamais du query param (élargir
 * `parseFromHref` — whitelist anti open-redirect — pour du confort d'affichage est
 * hors de question). Nom absent ⇒ on **garde l'href contextuel** et on retombe sur
 * le libellé catégoriel. On ne supprime jamais le retour contextuel faute de nom :
 * ce serait une régression pire que le libellé générique.
 */
function nomme(categorie: string, nom: string, liaison: 'de' | 'juxtapose'): string {
  const cat = aPlus(categorie)
  if (!nom) return `Retour ${cat}`
  return liaison === 'de' ? `Retour ${cat} ${dePlus(nom)}` : `Retour ${cat} ${nom}`
}

/**
 * Les 5 familles d'origine acceptées par `parseFromHref`. Toute 6ᵉ famille ajoutée
 * là-bas sans être traitée ici retombe sur `null` ⇒ repli de monde : jamais un
 * libellé qui désigne le mauvais monde. Une garde statique
 * (`backNavigation.parseFromHrefFamilles.test.ts`) rougit à l'ajout d'une famille.
 */
function cibleContextuelle(fromHref: string, nom: string): BackTarget | null {
  // Racines home (`FROM_HOME`) — normalisées vers leur forme canonique slashée : la
  // valeur du query param est `/especes`, qui déclencherait un 308 (D7).
  if (fromHref === '/especes') return { href: ACCUEIL_ESPECES, label: 'Retour aux espèces' }
  // Accueil Espèce FILTRÉ (`FROM_ACCUEIL_ESPECES`, story `backlog-filtres-especes-1-etat-url`) : même
  // racine slashée, la requête recopiée telle quelle pour que le retour restaure les filtres.
  if (fromHref.startsWith('/especes?')) {
    return { href: `${ACCUEIL_ESPECES}${fromHref.slice('/especes'.length)}`, label: 'Retour aux espèces' }
  }
  if (fromHref === '/territoires') return { href: ACCUEIL_TERRITOIRES, label: 'Retour aux territoires' }

  if (/^\/espece\/\d+$/.test(fromHref)) {
    return { href: fromHref, label: nomme("l'espèce", nom, 'juxtapose') }
  }

  const taxon = fromHref.match(/^\/taxon\/([^/]+)\/\d+$/)
  if (taxon && CATEGORIE_RANG[taxon[1]]) {
    return { href: fromHref, label: nomme(CATEGORIE_RANG[taxon[1]], nom, 'juxtapose') }
  }

  const territoire = fromHref.match(/^\/territoire\/([^/]+)\/[^/]+$/)
  if (territoire && CATEGORIE_TERRITOIRE[territoire[1]]) {
    // Sans nom : catégorie GÉNÉRIQUE (« Retour au territoire »), pas le type — c'est
    // le libellé historique, et le type seul (« Retour à la commune ») n'apporte rien
    // sans le nom qui le désambiguïse. ⚠️ Le test porte sur le nom NORMALISÉ : un nom
    // blanc (`'   '`) est truthy et produisait « Retour à la commune » tout court.
    return {
      href: fromHref,
      label: nom ? nomme(CATEGORIE_TERRITOIRE[territoire[1]], nom, 'de') : 'Retour au territoire',
    }
  }

  return null
}

/**
 * Destination + libellé du bouton retour d'une fiche.
 *
 * @param fromHref provenance DÉJÀ validée par `parseFromHref` (anti open-redirect),
 *                 ou `null`/`undefined` quand il n'y en a aucune.
 * @param route    monde de la page qui rend le bouton — la seule chose dont dépend
 *                 le repli (D2, repli intrinsèque).
 * @param nom      nom lisible de la cible, si l'appelant le détient. Jamais deviné,
 *                 jamais lu dans l'URL.
 *
 * ⚠️ **Arité FIGÉE à 3** (`resolveBack.length === 3`, verrouillé par test) — analogue
 * direct de `homeFor.length === 1`. Un 4ᵉ paramètre serait la porte par laquelle un
 * réglage de tenant rentrerait dans une décision qui doit rester intrinsèque : la
 * fonction resterait pure, typée, et tous ses tests VERTS.
 */
export function resolveBack(
  fromHref: string | null | undefined,
  route: BackRoute,
  nom?: string | null,
): BackTarget {
  // Normalisation UNIQUE du nom, avant toute branche : « connaître le nom » est une
  // question binaire, et la poser deux fois est ce qui l'a fait diverger une fois.
  const nomPropre = typeof nom === 'string' ? nom.trim() : ''
  const retourContexte = fromHref ? cibleContextuelle(fromHref, nomPropre) : null
  const retourMonde: BackTarget =
    route === 'espece'
      ? { href: ACCUEIL_ESPECES, label: 'Toutes les espèces' }
      : { href: ACCUEIL_TERRITOIRES, label: 'Tous les territoires' }
  // ⚠️ Sélection sur l'OBJET ENTIER. Voir l'interdit en tête de fichier.
  return retourContexte ?? retourMonde
}
