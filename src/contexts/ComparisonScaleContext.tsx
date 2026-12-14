// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'

/**
 * Registre d'échelles partagées du mode comparaison, INDEXÉ PAR INSTANCE :
 * `Map<clé d'échelle, Map<instanceId, valeur>>`.
 *
 * ⚠️ La forme indexée n'est pas un détail d'implémentation, c'est le fix. La version
 * d'origine (`399083cc`) stockait `Map<clé, max>` avec un cliquet monotone croissant
 * (`if ((prev.get(key) ?? 0) >= value) return prev`) : un filtre qui réduisait les données
 * ne pouvait JAMAIS faire redescendre l'axe, et les deux colonnes restaient graduées sur
 * l'état non filtré — barres à ~9 % de la hauteur du cadre, lecture différentielle nulle.
 * Le lecteur en concluait « il n'y a rien chez moi », pas « l'axe est mal calibré ».
 *
 * Indexé par instance, une colonne qui republie une valeur plus basse écrase SA propre
 * entrée : le max redescend sans qu'aucune mémoire d'un état antérieur ne subsiste, et
 * sans mécanisme d'invalidation à entretenir (pas de signature de filtres dans `resetKey`).
 */
export type ScaleRegistry = ReadonlyMap<string, ReadonlyMap<string, number>>

/**
 * Écrit (ou écrase) la contribution de `instanceId` sous `key`.
 *
 * ⚠️ Le court-circuit est une égalité **STRICTE**, jamais `>=` : un `>=` réinstallerait
 * exactement le cliquet que cette story supprime. Il n'existe que pour l'idempotence
 * (ré-enregistrer la même valeur ne doit pas produire de nouvelle Map, donc pas de rendu).
 */
export function registrySet(
  prev: ScaleRegistry,
  key: string,
  instanceId: string,
  value: number,
): ScaleRegistry {
  const inner = prev.get(key)
  if (inner?.get(instanceId) === value) return prev
  const nextInner = new Map(inner ?? [])
  nextInner.set(instanceId, value)
  const next = new Map(prev)
  next.set(key, nextInner)
  return next
}

/**
 * Retire la contribution de `instanceId` sous `key`. La clé quitte la Map externe quand
 * elle n'a plus aucun contributeur — sinon le registre garderait une entrée vide par clé
 * et par territoire visité.
 */
export function registryDelete(prev: ScaleRegistry, key: string, instanceId: string): ScaleRegistry {
  const inner = prev.get(key)
  if (!inner?.has(instanceId)) return prev
  const nextInner = new Map(inner)
  nextInner.delete(instanceId)
  const next = new Map(prev)
  if (nextInner.size === 0) next.delete(key)
  else next.set(key, nextInner)
  return next
}

/**
 * Max des contributions **présentes** sous `key`, `undefined` si aucune.
 *
 * ⚠️ Ne rend jamais `0`. Sur l'échelle log de `BumpStatutsLR`, `max = 0 * 1.2` sous
 * `min: 0.8` produit un domaine inversé — plantage ou cadre vide selon la version de d3.
 * Un `0` doit donc rendre le repli local du consommateur, pas une échelle dégénérée.
 */
export function registryMax(registry: ScaleRegistry, key: string): number | undefined {
  const inner = registry.get(key)
  if (!inner || inner.size === 0) return undefined
  let max = 0
  inner.forEach(value => {
    if (value > max) max = value
  })
  return max > 0 ? max : undefined
}

interface ComparisonScaleContextValue {
  registerMax: (key: string, instanceId: string, value: number) => void
  unregisterMax: (key: string, instanceId: string) => void
  registry: ScaleRegistry
  /** Incrémenté à chaque purge `resetKey` — sert de signal de republication aux instances montées. */
  generation: number
}

const ComparisonScaleContext = createContext<ComparisonScaleContextValue | null>(null)

interface ComparisonScaleProviderProps {
  children: ReactNode
  resetKey?: string
}

export function ComparisonScaleProvider({ children, resetKey }: ComparisonScaleProviderProps) {
  const [registry, setRegistry] = useState<ScaleRegistry>(() => new Map())
  const [generation, setGeneration] = useState(0)
  const resetKeyPrecedent = useRef(resetKey)

  // Purge à la bascule de territoire — le seul moment où une clé peut légitimement changer
  // de sens. Le registre indexé rend cette purge inutile au fix ; elle est conservée comme
  // ceinture (on ne retire pas une ceinture le jour où on installe l'airbag).
  //
  // ⚠️ `generation` est ce qui rend la ceinture inoffensive. Sans lui, une colonne dont les
  // données n'ont PAS changé (typiquement la colonne de gauche, qui reste sur son
  // territoire) ne republierait jamais après la purge : son entrée disparaîtrait pour de
  // bon et l'échelle « partagée » ne refléterait plus que la colonne de droite.
  //
  // ⚠️ Le garde compare la VALEUR PRÉCÉDENTE de `resetKey`, jamais un booléen « premier
  // passage » : sous StrictMode (défaut Next 15 en dev) les effets sont montés / démontés /
  // remontés, et un `useRef(false)` survit à ce cycle — la 2ᵉ passe le trouvait déjà à
  // `true` et purgeait AU MONTAGE. Coût réel : un commit peint avec un registre vide, donc
  // les deux colonnes regraduées chacune sur son propre max, à chaque chargement de la page
  // en dev. Exactement le transitoire que D1 reproche à l'alternative écartée, et que le
  // commentaire ci-dessus prétendait éviter. Comparer la clé est vrai dans les deux modes.
  useEffect(() => {
    if (resetKeyPrecedent.current === resetKey) return
    resetKeyPrecedent.current = resetKey
    setRegistry(new Map())
    setGeneration(g => g + 1)
  }, [resetKey])

  // ⚠️ Une valeur inexploitable (0, négative, `NaN`, `Infinity`) est RETIRÉE, jamais stockée
  // ni « simplement ignorée » (D3). L'ignorer laisserait l'ancienne valeur de cette instance
  // dans le registre — le max fantôme, c'est-à-dire le bug d'origine par la porte de
  // derrière. `Infinity` mérite la même porte : il passe `> 0`, il passe la garde `> 0` des
  // 8 consommateurs, et il contamine alors l'autre colonne jusqu'à Nivo/d3.
  const registerMax = useCallback((key: string, instanceId: string, value: number) => {
    if (!Number.isFinite(value) || value <= 0) {
      setRegistry(prev => registryDelete(prev, key, instanceId))
      return
    }
    setRegistry(prev => registrySet(prev, key, instanceId, value))
  }, [])

  const unregisterMax = useCallback((key: string, instanceId: string) => {
    setRegistry(prev => registryDelete(prev, key, instanceId))
  }, [])

  // ⚠️ Valeur MÉMOÏSÉE, et `registerMax`/`unregisterMax` stables : c'est ce qui permet aux
  // consommateurs de ne dépendre que des callbacks dans leur effet. Un objet recréé à chaque
  // rendu ferait re-tourner l'effet de chaque instance à chaque écriture du registre —
  // désabonnement + réabonnement en boucle.
  const value = useMemo<ComparisonScaleContextValue>(
    () => ({ registerMax, unregisterMax, registry, generation }),
    [registerMax, unregisterMax, registry, generation],
  )

  return <ComparisonScaleContext.Provider value={value}>{children}</ComparisonScaleContext.Provider>
}

/**
 * En mode comparaison, publie le max local de cette instance et rend le max partagé entre
 * les deux territoires. Hors mode comparaison (pas de provider), rend `undefined` : le
 * consommateur retombe sur son repli local.
 *
 * `instanceId` vient d'un `useId()` INTERNE : aucune prop `side` à propager aux 9
 * composants de présentation, et le cas du Scatter (deux clés — `_X` et `_Y` — publiées
 * depuis une seule instance) fonctionne sans branche particulière, chaque clé vivant sa vie.
 */
export function useComparisonScale(key: string, localMax: number): number | undefined {
  const ctx = useContext(ComparisonScaleContext)
  const instanceId = useId()
  const registerMax = ctx?.registerMax
  const unregisterMax = ctx?.unregisterMax
  const generation = ctx?.generation

  useEffect(() => {
    if (!registerMax || !unregisterMax) return
    // ⚠️ Une contribution qui retombe à 0 est RETIRÉE, pas seulement « non publiée ».
    // Ne rien faire laisserait l'ancienne valeur dans le registre : un filtre qui vide une
    // colonne y maintiendrait un max fantôme, et l'autre colonne resterait écrasée contre
    // une échelle qui n'a plus aucune donnée derrière elle.
    if (Number.isFinite(localMax) && localMax > 0) registerMax(key, instanceId, localMax)
    else unregisterMax(key, instanceId)
    return () => unregisterMax(key, instanceId)
  }, [registerMax, unregisterMax, generation, key, instanceId, localMax])

  if (!ctx) return undefined
  const partage = registryMax(ctx.registry, key)
  if (partage === undefined) return undefined
  // ⚠️ PLANCHER DE LECTURE, et surtout PAS le cliquet remis par une autre porte. Le cliquet
  // vivait dans l'ÉCRITURE (`if (prev.get(key) >= value) return prev`) et gardait la mémoire
  // d'un état de filtre disparu ; ici les deux termes sont COURANTS — `localMax` est la
  // valeur du rendu en cours, `partage` celle du registre, qui contient déjà la contribution
  // de cette instance. À l'état stable les deux expressions sont donc ÉGALES : ce `Math.max`
  // est inerte (les tests du contexte passent à l'identique avec ou sans lui).
  //
  // Il ne sert qu'à UNE passe, et cette passe est mesurée : une instance montée en second
  // avec un max plus grand voit la suite [6500, 9000] — sa première passe est peinte à
  // l'échelle de sa voisine, ses données sortent du cadre, puis l'axe se corrige. C'est le
  // cas réel de la colonne comparée, montée après la gauche (elle est gatée sur
  // `!isLoadingComparison`). AC-NEG-1 exige que le transitoire de premier montage
  // « n'empire pas » : sans ce plancher, il empire.
  //
  // ⚠️ `Math.max(x, NaN)` vaut `NaN`. Le registre, lui, n'accepte pas `NaN` (il désenregistre) :
  // sans ce test, une donnée locale corrompue ne polluerait pas le partage mais ressortirait
  // par le plancher, et les deux seuls consommateurs sans garde `> 0` en aval
  // (`BumpStatutsLR`, `PhenoLinePresentation`) la passeraient telle quelle à d3 — sur une
  // échelle `log`, `max: NaN` sous `min: 0.8`.
  if (!Number.isFinite(localMax)) return partage
  return Math.max(partage, localMax)
}

/**
 * Returns true when the chart is rendered inside `ComparisonScaleProvider` (mode comparaison
 * côte-à-côte). Used by `useMirrorHover` pour activer abonnement + handlers uniquement quand
 * un miroir-sur-l'autre est pertinent (AC3 strict de la story 7-25).
 */
export function useIsComparisonMode(): boolean {
  return useContext(ComparisonScaleContext) !== null
}
