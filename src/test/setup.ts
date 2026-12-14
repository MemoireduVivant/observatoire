// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// Entrée `/vitest` de jest-dom (README de jest-dom 8, section Vitest) : elle étend l'`expect`
// importé de `vitest` ET déclare les matchers sur l'`Assertion` de vitest. L'entrée nue
// (`@testing-library/jest-dom`) étend encore l'`expect` global à l'exécution, mais ses types
// passent par l'espace de noms global `jest`, que vitest 5 ne lit plus : mesuré le 2026-11-26,
// `npm run typecheck:tests` passait alors de 914 à 3 452 erreurs (1 410 `toBeInTheDocument`).
import '@testing-library/jest-dom/vitest'
import { vi } from 'vitest'
import { viderEtatProcessus } from '@/lib/etatProcessus'
import { publierLeRechargementDesModules } from './copiesDeModule'

// Force DB_SCHEMA = 'web' par défaut en environnement de test, pour que les
// assertions de routes (`expect(sql).toContain('web.observatoire_commune')`)
// passent quel que soit l'env d'exécution. Les tests qui ont besoin d'un
// schéma alternatif peuvent le surcharger localement via `vi.stubEnv()`.
process.env.DB_SCHEMA ??= 'web'
process.env.USE_GEOM_SIMPLIFIED ??= 'true'

// Recharger les modules remet aussi à neuf l'état qu'ils rangent dans le processus (pool, caches
// à durée de vie, `src/lib/etatProcessus.ts`). Sans cela, un module rechargé retrouverait l'état
// laissé par le test précédent, là où il repartait de zéro quand cet état vivait dans le module.
// Le rechargement seul reste offert par `copiesDeModule.ts`, pour simuler deux copies d'un module.
{
  const porteur = vi as unknown as { resetModules: () => typeof vi; __etatProcessusLie?: boolean }
  if (!porteur.__etatProcessusLie) {
    porteur.__etatProcessusLie = true
    const rechargerLesModules = porteur.resetModules.bind(vi)
    publierLeRechargementDesModules(() => {
      rechargerLesModules()
    })
    porteur.resetModules = () => {
      viderEtatProcessus()
      return rechargerLesModules()
    }
  }
}

// jsdom ne fournit pas de vrai `<canvas>` : `getContext()` renvoie `null`, ce qui fait
// planter au montage un rendu qui dessine (`Cannot set properties of null (setting
// 'fillStyle')`), par exemple une présentation Nivo importée (story 16-7 : charts promus
// rendus en fiche). On stube un contexte 2D minimal pour rendre
// ces composants inertes mais non bloquants en test (les présentations restent testées en
// isolation avec leurs mocks `@nivo/*` locaux ; ce stub ne change aucune assertion existante).
// ⚠️ Fonctions SIMPLES (pas `vi.fn`) : un `vi.resetAllMocks()` d'un autre fichier ne doit PAS
// pouvoir réinitialiser ce stub (qui ferait alors re-planter les rendus qui dessinent).
if (typeof HTMLCanvasElement !== 'undefined' && !('__obsCanvasStubbed' in HTMLCanvasElement.prototype)) {
  Object.defineProperty(HTMLCanvasElement.prototype, '__obsCanvasStubbed', { value: true })
  const noop = () => {}
  const stubCtx = {
    fillRect: noop, clearRect: noop, getImageData: () => ({ data: [] }),
    putImageData: noop, createImageData: () => [], setTransform: noop,
    drawImage: noop, save: noop, restore: noop, beginPath: noop, moveTo: noop,
    lineTo: noop, closePath: noop, stroke: noop, translate: noop, scale: noop,
    rotate: noop, arc: noop, fill: noop, measureText: () => ({ width: 0 }),
    transform: noop, rect: noop, clip: noop,
    fillStyle: '#000', strokeStyle: '#000', font: '', globalAlpha: 1, lineWidth: 1,
  }
  HTMLCanvasElement.prototype.getContext =
    (() => stubCtx) as unknown as typeof HTMLCanvasElement.prototype.getContext
}

// jsdom ne fournit AUCUN `ResizeObserver`. Depuis la story 28-2.2, `FichePromotedChartCard`
// monte `MobileScrollContainer`, qui construit un `new ResizeObserver(...)` dans un `useEffect`
// dès que la clé de la carte déclare un plancher mobile (`ficheStatMobileMinWidth`) : sans ce
// stub, TOUTE carte de fiche à palier lève `ResizeObserver is not defined`, et le message
// d'échec — levé depuis un effet — ne désigne ni la carte, ni la story, ni la ligne ajoutée.
// ⛔ Le remède n'est PAS une garde `if (typeof ResizeObserver === 'undefined') return` dans
// le composant : ce serait affaiblir du code de PRODUCTION pour faire taire l'OUTILLAGE, et
// cette branche deviendrait le seul chemin jamais exercé en jsdom (composant non testable).
// ⚠️ **Cette doctrine décrit ce qu'il faut FAIRE, pas ce que le dépôt EST** — nuance ajoutée le
// 2026-09-06 en revue adverse, parce que la rédaction d'origine se lisait comme un constat et
// qu'elle est fausse comme tel. La garde existe déjà, littéralement, dans SIX fichiers de
// production (`TreeTaxonomique.tsx`, `usePanZoom.ts`, et les représentations Treemap / Icicle /
// Sunburst / RadialTree), plus une forme négée dans `RepartitionMondeMap.tsx`.
// ⚠️ **Conséquence non nommée par la story, et à connaître avant d'écrire un test dessus** : ce
// stub INVERSE ces sept branches dans toute la suite — le `return` anticipé n'est plus jamais
// pris nulle part. L'effet fonctionnel est nul (les sept appellent `measure()` AVANT la garde,
// et le stub étant inerte la mesure reste à zéro), mais la branche que la doctrine ci-dessus
// décrit comme « le seul chemin jamais exercé en jsdom » est devenue un chemin JAMAIS exercé
// DU TOUT. ⛔ Ne pas la « nettoyer » sur la foi d'une couverture à zéro : elle protège le
// navigateur, pas les tests.
// ⚠️ **Et une perte de SIGNAL, à l'autre bout** : quatre présentations construisent un
// `ResizeObserver` SANS garde (`NetworkGalaxie`, `BumpFamilles`, `AreaBumpFamilles`,
// `BumpStatutsLR`), dont trois en dérivent leur `containerWidth`. Avant ce stub, les monter
// sans observateur local levait une erreur : l'oubli était BRUYANT. Désormais elles se rendent
// avec une largeur figée, en silence — un futur test de comportement responsive sur elles
// passerait sans rien exercer.
// ⚠️ Le stub est INERTE : `observe`/`unobserve`/`disconnect` sont trois `noop`, et rien
// n'appelle jamais le rappel. Ce qu'il achète est le DÉTERMINISME — un rappel spontané
// poserait un `setState` hors de tout `act()`, donc un avertissement React sur un fichier
// qui n'a rien demandé, et une mesure qui dépendrait de l'ordonnancement.
// ⛔ **Ce qu'il n'achète PAS**, contrairement à ce qu'affirme la décision D3 de la story
// 28-2.2 : il n'empêche pas `defile` de valoir `true` sous les tests. L'effet de
// `MobileScrollContainer` appelle `mesurer()` **directement**, avant de construire son
// observateur, et `clientWidth` vaut 0 en jsdom ⇒ `0 < minWidth` est toujours vrai. Une clé
// à PALIER se rend donc en mode défilant en unitaire, stub inerte ou non — mesuré le
// 2026-09-05. C'est sans conséquence sur l'assertion-témoin « une clé sans plancher rend un
// DOM inchangé », qui porte sur une clé `'fluide'` : là, le composant sort avant tout effet
// (`if (!minWidth) return <>{children}</>`).
// ⚠️ Pose CONDITIONNELLE : `MobileScrollContainer.test.tsx` installe son propre observateur
// (qui GARDE le rappel pour rejouer un redimensionnement) puis restaure `globalThis`.
// ⚠️ Fonctions SIMPLES (pas `vi.fn`), même raison que le stub `<canvas>` ci-dessus : un
// `vi.resetAllMocks()` d'un autre fichier ne doit PAS pouvoir désarmer ce stub.
if (typeof globalThis.ResizeObserver === 'undefined') {
  class ResizeObserverInerte {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = ResizeObserverInerte as unknown as typeof ResizeObserver
}

// Barrière d'accès d'une instance privée (story backlog-acces-instance-privee-1) : chaque route
// de données lit l'état `site_access` AVANT son handler. Sans ce mock, cette lecture consommerait
// le premier `mockResolvedValueOnce` de `pool.query` dans chaque test de route, et décalerait
// toute la séquence. Par défaut la suite voit donc la barrière DÉSACTIVÉE, c'est-à-dire le
// comportement d'avant la story (D7, statu quo à l'octet près).
// ⚠️ Fonction SIMPLE (pas `vi.fn`), même raison que les stubs ci-dessus : un `vi.resetAllMocks()`
// d'un autre fichier ne doit pas la vider. Les tests de la barrière remplacent ce mock par le leur
// (`vi.mock` local) ou relisent le module réel (`vi.importActual`).
vi.mock('@/lib/siteAccessEtat', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/siteAccessEtat')>()
  return { ...reel, lireEtatSiteAccess: async () => ({ kind: 'desactivee' as const }) }
})

// Garde de session de l'admin : le module réel valide la session contre l'état lu en base. Par
// défaut la suite en voit une version simplifiée, qui rend la session simulée de `@/auth` dès
// qu'elle porte un `user` : les tests de route gardent ainsi leur séquence de `pool.query`.
// Fonction simple (pas `vi.fn`), même raison que pour la barrière. Les tests de la garde relisent
// le module réel par `vi.unmock('@/lib/sessionAdmin')`.
vi.mock('@/lib/sessionAdmin', () => ({
  sessionAdmin: async () => {
    const { auth } = await import('@/auth')
    const session = await (auth as unknown as () => Promise<{ user?: unknown } | null>)()
    return session?.user ? session : null
  },
}))
