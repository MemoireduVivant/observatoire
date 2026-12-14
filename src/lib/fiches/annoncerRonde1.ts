// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { preload } from 'react-dom'
import { requetePorteUnPreview } from '@/lib/adminConfigEffective'
import { ronde1Urls } from './ronde1Urls'
import type { TaxonRangSupra } from '@/lib/taxonRang'

/**
 * **L'annonce de la ronde 1** — le Server Component dit au navigateur quelles données la
 * fiche va demander, au lieu d'attendre que le JavaScript soit arrivé pour les demander.
 * Story `backlog-perf-depart-anticipe-ronde-1` (B7), décisions D1 et D6.
 *
 * ## Ce que ce module répare
 *
 * Mesuré le 2026-09-20 sous le régime de recette du lot (4× processeur / 4g réseau) :
 * entre la fin du document HTML et le départ de la **première requête de données**, il
 * s'écoule **1 707 à 1 726 ms**, pendant lesquelles le navigateur télécharge et analyse
 * **38 fichiers de JavaScript, 2 460 Ko décodés**. La chaîne est sérielle :
 * `document → JavaScript → hydratation → ronde 1`. L'annonce la rend **parallèle** :
 * `document → (JavaScript ∥ ronde 1)`.
 *
 * ⚠️ **Le gain est donc BORNÉ par le plus court des deux**, `min(fenêtre, durée de la
 * ronde 1)`, et jamais la fenêtre entière. Sur une fiche dont les données arrivent en
 * 181 ms, il plafonne à 181 ms. Ne pas promettre la fenêtre à une fiche qui n'a pas
 * autant de données à chercher.
 *
 * ## ⛔ Pourquoi ANNONCER et non DÉPLACER
 *
 * Le cadrage prescrivait de passer les données en props depuis le serveur. Le pré-vol a
 * chiffré ce que cela coûte, et c'est la raison d'être de ce module : **195 tests E2E sur
 * 86 fichiers** (43 % de la suite) sont construits sur l'hypothèse que la fiche va
 * chercher ses données **depuis le navigateur** — `page.route()` n'intercepte pas le
 * trafic du serveur. S'y ajoutent la perte de 24 h de `s-maxage` sur deux instances sur
 * trois, un `500` de route qui deviendrait une page en erreur, et un document HTTP
 * maintenu ouvert jusqu'à la plus lente des trois routes. L'annonce obtient le **même
 * parallélisme** pour **zéro** de ces coûts : le navigateur reste l'émetteur, la route et
 * ses en-têtes ne changent pas, aucune donnée ne traverse la frontière.
 *
 * ## ⛔ Les deux règles qu'on ne peut pas enfreindre sans rendre ce module NUISIBLE
 *
 * **1. L'URL annoncée est BYTE-IDENTIQUE à celle que le hook demandera.** D'où la source
 * unique (`ronde1Urls.ts`) et non un littéral recopié ici. Un seul caractère d'écart — le
 * slash final, typiquement — et le navigateur télécharge **deux fois** : l'annonce que
 * personne ne consomme, puis la requête réelle. Sur `territoires/`, c'est 544 Ko de
 * surcoût net, sur une page qui continue de fonctionner parfaitement.
 *
 * **2. `crossOrigin: 'anonymous'` — et c'est l'INVERSE de ce que la story prescrivait.**
 * ⛔ La décision D6(a) de B7 interdisait cet attribut, au motif qu'il « change le mode de la
 * requête, donc casse la correspondance ». **La mesure dit le contraire, et elle le dit avec
 * les mots du navigateur.** Sans `crossOrigin`, Chrome émet, pour chacune des trois URL :
 *
 * > `A preload for '…/stats/' is found, but is not used because the request credentials`
 * > `mode does not match. Consider taking a look at crossorigin attribute.`
 *
 * La raison est dans la spécification : un `<link rel=preload>` **sans** `crossorigin` a un
 * mode de créances `include`, tandis que `fetch(url)` sans options a `same-origin`. Les deux
 * ne s'apparient pas. `crossorigin` / `crossorigin="anonymous"` met le preload en
 * `same-origin`, et l'appariement se fait.
 *
 * ⚠️ **Le coût de l'erreur était RÉEL mais MASQUÉ, ce qui est le pire des deux.** Mesuré le
 * 2026-09-20 sans l'attribut : **2 entrées** au HAR pour chacune des 6 URL, sur les deux
 * surfaces. Ce qui sauvait l'affaire était le `max-age=86400` des routes — la seconde
 * requête était servie par le cache HTTP à `transferSize: 0`, donc **aucun octet en double**
 * et un gain bien réel. ⛔ Mais la propriété qui sauvait n'était pas la bonne : elle tient à
 * un EN-TÊTE DE CACHE, pas à l'appariement. Le jour où l'une de ces routes cesserait d'être
 * cacheable, le remède deviendrait un double téléchargement franc de 544 Ko, sans qu'une
 * ligne de code ait bougé. Avec l'attribut : **1 entrée**, zéro avertissement.
 *
 * ⛔ **Ne pas « harmoniser » avec les polices de Next** (`crossorigin=""`), ni passer à
 * `use-credentials` : le premier est équivalent ici, le second remet le mode en `include` et
 * rouvre exactement la panne ci-dessus.
 *
 * ## ⛔ Sous `?preview=`, on n'annonce PAS — et ce n'est pas une prudence, c'est une mesure
 *
 * `entetesSelonPreview()` rend `private, no-store, max-age=0, must-revalidate` dès qu'un
 * preview est porté. **Une réponse `no-store` n'est pas réutilisable** : le navigateur ne
 * peut pas servir au `fetch` du hook ce que l'annonce a déjà téléchargé. Annoncer sous
 * preview produirait donc **deux** téléchargements au lieu d'un, **systématiquement** — et
 * de façon **hétérogène d'une route à l'autre de la même page**, puisque `territoires/` ne
 * pose pas ce gate et reste en `max-age=86400`. Le bac à sable démontre la configuration,
 * il ne mesure pas la performance : s'abstenir est le seul état sans double téléchargement.
 *
 * ## Portée
 *
 * ⛔ **Module SERVEUR** (il lit les en-têtes de la requête via `requetePorteUnPreview`) —
 * la convention du dépôt est de le DIRE ici plutôt que d'importer le paquet `server-only`,
 * qu'aucun autre module de `src/lib/` n'importe. Son pendant PUR, importable par un Client
 * Component, est `ronde1Urls.ts` : même partition que `betaFlags.ts` / `betaFeatures.ts`.
 *
 * ⛔ **Aucun import de `lucide-react` ici, ni dans quoi que ce soit qu'il tire** : un tel
 * import dans un module rendu par un Server Component fait échouer le prerender avec un
 * `TypeError` du runtime webpack qui ne nomme ni le module ni la cause (précédent
 * `PreviewRejeteBanner`, 2026-09-04).
 *
 * ## Où ce module doit être appelé
 *
 * **Après** la garde de périmètre (`assertMondeActif`) et la validation syntaxique de
 * `(rang, cdRef)`, **avant** toute lecture de configuration ou d'identité.
 *
 * ⛔ **Pas plus tôt** : annoncer avant `assertMondeActif` ferait télécharger 544 Ko de
 * `territoires/` à chaque visiteur d'un tenant dont le monde Espèces est coupé — sur une
 * page qui ne fait que rediriger. Le défaut serait permanent et parfaitement muet.
 *
 * ⛔ **Pas plus tard non plus, et c'est ce qui décide du gain** : les deux `page.tsx`
 * enchaînent ensuite cinq lectures (identité, configuration admin, drapeaux beta, année de
 * début, surcharges de statistiques). Annoncer après elles, ou par une balise `<link>`
 * rendue dans le JSX de retour, ferait partir l'annonce **une fois la course déjà lancée**
 * et amputerait le remède de son propre gain. Les URL ne dépendent que de `(rang, cdRef)` :
 * rien n'oblige à attendre.
 */

/** Annonce interne — un seul foyer d'appel à `preload`, et un seul point d'abstention. */
async function annoncer(urls: readonly string[]): Promise<void> {
  // ⛔ Le prédicat est celui de tout le reste du dépôt (`requetePorteUnPreview`), jamais un
  // test maison sur la présence du header : deux prédicats voisins qui ne s'accordent pas
  // sur « cette requête porte-t-elle un preview ? » sont la divergence la moins visible
  // qui soit, et le dépôt l'a déjà payée une fois.
  if (await requetePorteUnPreview()) return
  for (const url of urls) {
    // ⛔ Ces deux options, et RIEN de plus. `crossOrigin: 'anonymous'` est ce qui APPARIE
    // l'annonce au `fetch` du hook (règle 2 ci-dessus — la mesure a réfuté la décision
    // inverse de la story). Aucun `fetchPriority` : le navigateur ordonnance mieux que nous,
    // et une priorité haute sur une réponse de 544 Ko retarderait le JavaScript dont dépend
    // la peinture — c'est l'AC négatif de la story.
    preload(url, { as: 'fetch', crossOrigin: 'anonymous' })
  }
}

/** Annonce la ronde 1 d'une **fiche espèce** : `identite/` · `stats/` · `territoires/`. */
export async function annoncerRonde1Espece(cdRef: number): Promise<void> {
  await annoncer(ronde1Urls('espece', null, cdRef))
}

/** Annonce la ronde 1 d'une **fiche taxon supra** : `stats/` · `especes/` · `territoires/`. */
export async function annoncerRonde1Taxon(rang: TaxonRangSupra, cdRef: number): Promise<void> {
  await annoncer(ronde1Urls('taxon', rang, cdRef))
}
