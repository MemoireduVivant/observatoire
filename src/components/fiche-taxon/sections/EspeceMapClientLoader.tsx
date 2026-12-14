// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Wrapper `dynamic({ ssr: false })` pour `<EspeceMap>` (Story 8-7).
 *
 * MapLibre accède à `window` et au DOM dès le module load, ce qui casse
 * le SSR. On isole l'import derrière `next/dynamic` côté Client pour rester
 * compatible avec le Server Component `page.tsx` (cf. `docs/routing-fiches.md`,
 * pattern wrapper Client minimal).
 *
 * ⛔ **Item différé `28-5.2-F`, fermé ici (story B6).** Ce fichier importait AUPARAVANT
 * `ESPECE_MAP_HEIGHT_CLASSES` depuis `'./EspeceMap'` — un import de VALEUR, donc une
 * arête de module STATIQUE vers `EspeceMap.tsx`, qui fait `import * as maplibregl from
 * 'maplibre-gl'` en tête de fichier. `next/dynamic` diffère le RENDU, jamais la
 * DÉCOUVERTE d'un module déjà requis statiquement : le chunk carte (~200 Ko gzip)
 * était donc tiré dans le bundle qui charge CE loader, sans rapport avec le moment où
 * `MontageAuDefilement` monte réellement `<EspeceMapClientLoader>`. La constante vit
 * dans `./especeMapHeight` (SANS MapLibre) depuis 28-5.2 précisément pour permettre
 * cette coupure ; ce fichier ne l'utilisait pas encore.
 */

import dynamic from 'next/dynamic'
import type EspeceMap from './EspeceMap'
import { ESPECE_MAP_COINS_CLASSES, propsBoiteCarte } from './especeMapHeight'

/**
 * Spécificateur UNIQUE du chunk carte — repris tel quel par `dynamic()` ci-dessous ET
 * par `prechargerCarteOccurrence()`. Un second littéral `import('./EspeceMap')` recopié
 * ailleurs diverge en silence si ce fichier est renommé ; il n'y en a qu'un.
 */
const chargerModuleCarte = () => import('./EspeceMap')

/**
 * Story B6 — précharge le CHUNK carte sans attendre ni la ronde 1 (`loading`) ni
 * l'approche du lecteur (`MontageAuDefilement`, story 28-5.2). Même `import()` que le
 * loader `dynamic()` juste en dessous : le cache de chunk du bundler fait qu'un second
 * appel (au montage réel, quand la sentinelle entre en vue) ne retélécharge rien — c'est
 * ce qui rend le préchauffage sans coût réseau supplémentaire (AC07).
 *
 * ⛔ **Ne monte JAMAIS le composant** : elle ne fait que déclencher le téléchargement +
 * l'évaluation du module. L'instanciation WebGL (le coût réel, 82 % du CPU de la page)
 * reste entièrement derrière `MontageAuDefilement`.
 *
 * ⚠️ Erreur réseau avalée délibérément : un préchauffage raté ne doit jamais faire
 * échouer le montage de la fiche, et le montage réel retentera l'import de toute façon.
 */
export function prechargerCarteOccurrence(): Promise<void> {
  return chargerModuleCarte().then(
    () => undefined,
    () => undefined,
  )
}

const Map = dynamic(chargerModuleCarte, {
  ssr: false,
  // P7 — `role="status"` + `aria-busy="true"` pour signaler le chargement aux AT
  // (carte MapLibre + tiles ~200 KB gzip, délai perceptible en 3G).
  // P10 — hauteur partagée via ESPECE_MAP_HEIGHT_CLASSES pour éviter le CLS ; depuis
  // backlog-smartphone-13 (D4), hauteur ET débord par `propsBoiteCarte()`.
  loading: () => (
    <div
      {...propsBoiteCarte()}
      role="status"
      aria-busy="true"
      aria-label="Chargement de la carte"
    >
      <div className={`w-full h-full ${ESPECE_MAP_COINS_CLASSES} bg-gray-100 animate-pulse`} />
    </div>
  ),
})

type Props = React.ComponentProps<typeof EspeceMap>

export default function EspeceMapClientLoader(props: Props) {
  return <Map {...props} />
}
