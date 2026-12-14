// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Outillage de test pour le `cache()` de React — story `backlog-bac-a-sable-admin-1-surfaces`
 * (BAS-1, AC1bis).
 *
 * ⛔ **Le fait qui rend ce module nécessaire, et qui n'est écrit nulle part ailleurs :
 * sous Vitest, `cache()` de React est un NO-OP.** Le paquet `react` publie deux builds sous
 * la condition d'export `react-server`. Celui que Node (donc Vitest) résout définit
 * littéralement :
 *
 * ```js
 * exports.cache = function (fn) { return function () { return fn.apply(null, arguments) } }
 * ```
 *
 * Seul le build `react.react-server.*.js` — celui que Next charge dans un Server Component —
 * porte la vraie mémoïsation, et encore : uniquement si un **dispatcher de cache** est
 * installé (`ReactSharedInternals.A`), ce que fait le rendu de Next, une fois par requête.
 *
 * Conséquence pour qui écrit un test : **un test de déduplication écrit naïvement passe au
 * vert sans rien mesurer.** Il resterait vert si on retirait le `cache()` du code de
 * production, c'est-à-dire au moment exact où il devrait mordre. C'est la définition d'une
 * ancre-test tautologique.
 *
 * Ce module fait donc les deux gestes ensemble : charger le build `react-server` et jouer le
 * rôle du scope de requête. Le `cache()` exercé est alors **celui de la production**, pas une
 * imitation.
 */
import { createRequire } from 'node:module'
import path from 'node:path'

const require_ = createRequire(import.meta.url)

/**
 * Le build `react-server` de React, chargé par chemin de fichier.
 *
 * ⚠️ Le chemin est explicite parce que la carte d'exports de `react` **interdit** l'import
 * profond : `import('react/cjs/react.react-server.development.js')` échoue à la résolution
 * Vite. C'est un accès à un fichier interne de dépendance, assumé et borné à l'outillage de
 * test ; s'il casse à un futur bump de React, l'échec est **bruyant** (module introuvable),
 * jamais silencieux.
 *
 * À utiliser dans un `vi.mock('react', …)`, dont la factory est hoistée :
 * ```ts
 * vi.mock('react', async () => (await import('@/test/reactRequestScope')).chargerBuildReactServer())
 * ```
 */
export function chargerBuildReactServer(): Record<string, unknown> {
  return require_(
    path.join(process.cwd(), 'node_modules/react/cjs/react.react-server.development.js')
  ) as Record<string, unknown>
}

interface DispatcherDeCache {
  getCacheForType: <T>(create: () => T) => T
}

/**
 * Exécute `fn` dans un scope de cache **neuf**, comme Next le fait pour une requête HTTP.
 *
 * Deux appels d'une fonction `cache()`-ée dans le même scope ⇒ **une** exécution ; les mêmes
 * deux appels dans deux scopes ⇒ **deux** exécutions. C'est cette seconde moitié qui prouve
 * que la mémoïsation est bien **par requête** et ne peut pas fuiter d'un visiteur à l'autre —
 * la propriété exacte sur laquelle repose le choix de `cache()` plutôt qu'`unstable_cache`
 * sur le chemin preview.
 *
 * Le dispatcher précédent est restauré même si `fn` lève : sans cela, un test en échec
 * contaminerait le suivant avec son propre scope.
 */
export async function dansUnScopeDeRequete<T>(fn: () => Promise<T>): Promise<T> {
  const React = chargerBuildReactServer()
  const internals = React.__SERVER_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE as {
    A: DispatcherDeCache | null
  }
  const magasin = new Map<unknown, unknown>()
  const precedent = internals.A
  internals.A = {
    getCacheForType: <T2>(create: () => T2): T2 => {
      if (!magasin.has(create)) magasin.set(create, create())
      return magasin.get(create) as T2
    },
  }
  try {
    return await fn()
  } finally {
    internals.A = precedent
  }
}
