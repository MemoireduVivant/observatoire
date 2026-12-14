// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Concurrence bornée — story `backlog-perf-concurrence-bornee-pool` (A4, D1).
 *
 * ┌──────────────────────────────────────────────────────────────────────────────────────────┐
 * │  CE QUE CE MODULE EXISTE POUR EMPÊCHER, et ce qu'il ne promet PAS.                        │
 * └──────────────────────────────────────────────────────────────────────────────────────────┘
 *
 * `await Promise.all(items.map(fn))` lance **autant d'appels simultanés qu'il y a d'éléments**.
 * Quand `fn` finit en `pool.query`, une liste de sept éléments prend sept clients d'un pool qui
 * en a **cinq** : deux requêtes partent en file d'attente, et les cinq autres monopolisent le
 * pool **pour toute l'instance** — c'est-à-dire pour toutes les autres pages en vol au même
 * instant. Le symptôme n'apparaît donc pas sur la page qui l'a causé.
 *
 * ⛔ **Ce module ne rend RIEN plus rapide, et ne doit pas être présenté comme tel.** Avec sept
 * éléments et une limite de quatre, on fait 4 puis 3 : c'est **borné**, pas accéléré. Le chemin
 * qu'il borne (le repli cross-VM des instances `mdv` partielles, déclenché par un `catch 42P01`)
 * n'a jamais été mesuré sur aucune instance — un chemin non mesuré n'a pas de gain démontrable.
 *
 * ## Le module est PUR (AC6)
 *
 * ⛔ Aucun import de `pool`, aucun `process.env`. La limite est un **paramètre**, pas une lecture.
 * C'est l'appelant — qui, lui, importe déjà `@/lib/db` — qui passe `POOL_MAX - 1`.
 *
 * ## ⛔ Ce que le `- 1` garantit, et ce qu'il NE garantit PAS
 *
 * La première rédaction de ce bandeau affirmait qu'il « laisse **une** connexion libre pour le
 * reste de l'instance ». **C'est faux dès le deuxième appelant simultané**, et l'écrire était
 * précisément la classe de faute que ce dépôt paie le plus cher : un commentaire qui décrit un
 * mécanisme que le code ne réalise pas, dans le fichier le plus lu du lot.
 *
 * **La borne est PAR APPEL ; le pool est PAR PROCESS.** Deux replis cross-VM concurrents prennent
 * **8** clients sur un pool de 5 (mesuré en revue de code le 2026-09-13, `maxEnVol` à 8) ; à trois
 * visiteurs, 12. Ce que le `- 1` garantit est borné et vrai : **un** repli en vol n'absorbe jamais
 * le pool entier. Ce qu'il ne peut pas garantir, c'est la concurrence entre **requêtes HTTP** —
 * qui demanderait un sémaphore partagé au niveau module, pas un paramètre d'appel.
 *
 * ⚠️ Et cette seconde file est **réelle, pas théorique** : sur `bas-biodivhdf`, 8 requêtes
 * concurrentes font monter `waitingCount` à 5, et 6 suffisent à le rendre non vide
 * (`mesures/2026-09-13-concurrence/releve.md`). Son remède est le couple (`max`, budget de
 * requêtes par page) — item `A4-constat-3` de `deferred-work.md` —, **jamais une borne de plus
 * ici**.
 */

/**
 * Comme `Promise.all(items.map(fn))`, mais **jamais plus de `limite` appels en vol**.
 *
 * Trois clauses du contrat, et chacune se paie si on l'oublie :
 *
 * 1. **L'ordre des résultats est celui des entrées.** Les appelants font `.flat()` sur le
 *    tableau rendu : un ordre d'arrivée changerait l'ordre des lignes servies au visiteur, sans
 *    que rien ne casse. Les résultats sont donc écrits **par index**, jamais empilés.
 * 2. **La première erreur est propagée telle quelle**, comme `Promise.all`.
 *    ⛔ **Ne jamais « améliorer » en `allSettled`** : les deux call-sites de cette story ont déjà
 *    leur `try/catch` par élément, et il ne rattrape QUE `42P01`/`42703` (INV-005). Élargir le
 *    filet ici avalerait une panne de base réelle et rendrait une fiche à moitié vide, sans bruit.
 * 3. **Un `limite` illisible (0, négatif, `NaN`, `Infinity`) replie sur 1**, jamais sur « pas de
 *    limite ». ⚠️ C'est le seul repli acceptable ici : il est plus lent, il n'est jamais plus
 *    dangereux. Le sens inverse — traiter `NaN` comme « aucune borne » — rendrait ce module
 *    strictement pire que le `Promise.all` qu'il remplace, et le ferait **en silence**.
 *    ⛔ **Mais une limite FINIE et absurde (`1e9`, `items.length`) reste honorée telle quelle** :
 *    `Math.min(limite, n)` vaut alors `n`, c'est-à-dire la salve entière, rendue par le module qui
 *    existe pour l'empêcher. Ce module ne peut pas s'en défendre — il est **pur**, il ne connaît
 *    pas `POOL_MAX` et ne doit pas le connaître. Le gardien est donc au **call-site** :
 *    `poolConcurrenceCablage.test.ts` exige `POOL_MAX - 1` (ou un alias qui en dérive) au 2ᵉ
 *    argument de chaque appel. Sans lui, le remède était neutralisable sans qu'aucune garde ne
 *    le voie (relevé en revue de code, 2026-09-13).
 *
 * @param items  Les entrées, dans l'ordre où les résultats seront rendus.
 * @param limite Nombre maximum d'appels simultanés. Les appelants passent `POOL_MAX - 1`.
 * @param fn     L'appel à exécuter pour chaque entrée.
 */
export async function mapAvecConcurrence<T, R>(
  items: readonly T[],
  limite: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const n = items.length
  if (n === 0) return []

  const demandee = Math.trunc(limite)
  const largeur = Number.isFinite(demandee) && demandee >= 1 ? Math.min(demandee, n) : 1

  const resultats = new Array<R>(n)
  let prochain = 0
  let arrete = false

  /**
   * Un ouvrier prend l'index suivant et l'exécute, jusqu'à épuisement de la file. Il y a
   * exactement `largeur` ouvriers, et chacun n'attend qu'un appel à la fois : c'est ce qui borne
   * le nombre d'appels en vol, sans aucune horloge ni aucun compteur à tenir à jour.
   *
   * `arrete` ne sert PAS à annuler ce qui est déjà parti (on ne le peut pas) : il empêche les
   * ouvriers survivants de **démarrer de nouveaux appels** après un premier échec. Sans lui,
   * une panne de base ferait quand même partir les six requêtes restantes, alors que l'appelant
   * a déjà reçu son rejet.
   */
  async function ouvrier(): Promise<void> {
    while (!arrete) {
      const i = prochain++
      if (i >= n) return
      try {
        resultats[i] = await fn(items[i], i)
      } catch (err) {
        arrete = true
        throw err
      }
    }
  }

  const ouvriers: Promise<void>[] = []
  for (let k = 0; k < largeur; k++) ouvriers.push(ouvrier())
  // pool-concurrence-exempt: `ouvriers` a exactement `largeur` entrées, et `largeur <= limite`
  // par construction (deux lignes plus haut) — c'est la borne elle-même, pas une salve. ⚠️ Les
  // rejets des ouvriers restants sont bien CONSOMMÉS ici : `Promise.all` attache ses handlers à
  // toutes les promesses dès l'appel, donc aucun `unhandledRejection` même après le premier
  // échec. Écrire `await ouvriers[0]` à la place en produirait un.
  await Promise.all(ouvriers)
  return resultats
}
