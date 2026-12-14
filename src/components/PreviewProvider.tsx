// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Story `backlog-bac-a-sable-admin-1bis-liens` (BAS-1bis) — **la source du preview côté client.**
 *
 * ⛔ **LA SOURCE EST LE HEADER SERVEUR, JAMAIS `useSearchParams()`.** Le réflexe contraire est
 * très fort — le paramètre est dans l'URL courante, `useSearchParams().get('preview')` le rend
 * en une ligne, là où vivent les liens. Il est interdit ici pour **deux raisons indépendantes
 * qui suffisent chacune** (D1) :
 *
 * 1. **Il contournerait le gate de BAS-1.** `porterPreview` (`src/proxy.ts`) ne pose le
 *    header que si `isSandboxAdminEnabled()`. L'URL, elle, porte `?preview=` **sur toute
 *    instance**, flag ou pas : c'est une chaîne que n'importe qui écrit. Un producteur de liens
 *    qui lirait l'URL propagerait donc le paramètre sur un tenant payant, proprement, page après
 *    page — la fuite que BAS-1 venait de fermer, rouverte par la story suivante, sans qu'une
 *    ligne du middleware ait bougé. ⇒ En lisant le header, cette story **hérite du gate
 *    gratuitement** : pas de flag, pas de header, pas de propagation. Sur un tenant réel, tout
 *    ce module est un no-op.
 * 2. **Il ferait basculer l'arbre du RootLayout en rendu client** (bailout CSR) — le précédent
 *    est déjà écrit et argumenté dans `src/components/analytics/AnalyticsPageView.tsx` l.75-78,
 *    à propos d'un composant du même niveau.
 *
 * La valeur descend donc **en prop depuis `layout.tsx`**, exactement comme `enabled` descend à
 * `<AnalyticsPageView>` deux lignes plus bas dans le même fichier.
 */
import { createContext, useContext, useMemo } from 'react'
import { avecPreview } from '@/lib/previewLien'
import { publierPreviewCourant } from '@/lib/previewFetch'

/**
 * ⛔ **Défaut `null`, et le hook ne throw JAMAIS sans provider** (D11).
 *
 * `src/app/global-error.tsx` **remplace** le RootLayout : aucun provider au-dessus de lui. Un
 * `useContext` qui exigerait un provider ferait planter la page d'erreur globale, c'est-à-dire
 * le dernier filet du site — et seulement en production, et seulement quand quelque chose va
 * déjà mal. Même bénéfice pour tout composant rendu hors arbre (tests unitaires, rendus
 * isolés) : **aucun test existant n'a besoin d'être enveloppé.**
 */
const PreviewContext = createContext<string | null>(null)

export function PreviewProvider({
  valeur,
  children,
}: {
  valeur: string | null
  children: React.ReactNode
}) {
  // ⛔ **PENDANT LE RENDU, JAMAIS DANS UN `useEffect`** — story BAS-2, décision D3.
  //
  // C'est le piège d'ordonnancement du lot, et il est MUET. React exécute les effets **des
  // enfants avant ceux du parent**. Ce provider est monté dans le `RootLayout` : il est le
  // parent de tout. Un `fetch` déclenché par le `useEffect` d'un hook de données
  // (`useFicheTaxonData`, `useCatalogueEspeces`, `useOrgName`…) partirait donc AVANT la
  // publication. Symptôme : la **première vague** de données ignore le preview, les re-fetch
  // suivants l'honorent — la page s'affiche, rien ne casse, et le prospect voit ses graphiques
  // changer de valeur une seconde après le reste. Devant un prospect, c'est pire qu'une panne
  // franche : cela ressemble à un produit instable plutôt qu'à un produit incomplet.
  //
  // Le réflexe qui provoque la faute est excellent par ailleurs (« un effet de bord pendant le
  // rendu, ça ne se fait pas »). Il est admis ici parce que l'écriture est **idempotente**
  // (même valeur à chaque rendu, y compris sous le double rendu de StrictMode) et que c'est la
  // seule position qui précède tous les enfants. Verrou : `PreviewProvider.publication.test.tsx`.
  publierPreviewCourant(valeur)
  return <PreviewContext.Provider value={valeur}>{children}</PreviewContext.Provider>
}

/** La valeur brute du preview courant, ou `null`. Sert au prefetch conditionnel (D10). */
export function usePreviewParam(): string | null {
  return useContext(PreviewContext)
}

/**
 * Rend `(href) => href décoré du preview courant`, ou **l'identité** hors provider / sans
 * preview. C'est la porte des **navigations impératives** (`router.push`, `location.assign`) :
 * les liens, eux, passent par `<LienInterne>`, qui l'utilise.
 */
export function usePreviewHref(): (href: string) => string {
  const preview = useContext(PreviewContext)
  return useMemo(() => (href: string) => avecPreview(href, preview), [preview])
}
