// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Registre des ANALYSES cartographiques du choroplèthe — story
 * backlog-choroplethe-analyses-generiques (ADR-01).
 *
 * Exigence PO qui motive ce module, mot pour mot : « *Les règles des analyses sont
 * génériques, ainsi, si de nouvelles analyses cartographiques sont ajoutées, elles
 * doivent avoir le même comportement dans ce menu couches.* » Avant lui, le panneau
 * rendait deux blocs copiés-collés avec leur icône codée en dur ; ajouter une analyse
 * voulait dire éditer le panneau. Après lui, ajouter une analyse = **une entrée ici**
 * (+ son SQL côté serveur).
 *
 * ⚠️ Ce registre porte l'IDENTITÉ et la PRÉSENTATION d'une analyse, **jamais son SQL**.
 * « Nombre d'observations » vs « nombre d'espèces », c'est `COUNT(*)` vs
 * `COUNT(DISTINCT cd_ref_sp)` : ça vit côté serveur, dans la route, avec sa propre
 * whitelist. `valeur` n'est pas une exception à cette règle — c'est la LECTURE d'une
 * colonne DÉJÀ CALCULÉE de la ligne servie, et elle doit vivre là où l'analyse est
 * déclarée : sinon le panneau, la carte et la légende gardent chacun un
 * `id === 'obs' ? … : …` que la troisième analyse rendrait faux **en silence** (elle
 * serait peinte avec les valeurs de la deuxième, sans qu'aucun type ne bronche).
 *
 * ⚠️ Ce registre n'est PAS piloté par la DB. Une analyse = du SQL = du code. L'admin
 * *masque* une analyse (story `backlog-couches-composition-admin`), il n'en *crée* pas.
 *
 * ⚠️ `icon` est une RÉFÉRENCE DE COMPOSANT : le module n'est donc pas purement
 * sérialisable, et c'est assumé — il est consommé par du rendu, jamais par une route.
 * Corollaire : `choroplethColors.ts` (importé, lui, par `/api/admin/choropleth-config`)
 * n'en prend qu'un `import type`, effacé à la compilation. Ne jamais y ajouter un
 * import de VALEUR depuis ce fichier, sous peine de tirer `lucide-react` dans un bundle
 * serveur.
 */
import { Eye, Leaf } from 'lucide-react'
import type { ComponentType } from 'react'

/**
 * Colonnes de VALEUR d'une ligne choroplèthe (grain zone), telles que servies par les
 * routes stats. Volontairement SANS `code` : `valeur` lit un chiffre, elle n'a pas à
 * connaître la zone — et la carte l'appelle sur un enregistrement déjà indexé par code.
 */
export type ChoroplethRow = { nb_obs: number; nb_esp: number }

/**
 * ⚠️ `as const` et PAS d'annotation de type sur la constante : le type des ids
 * (`ChoroplethAnalysisId`) en est **dérivé**. Une union recopiée à la main diverge en
 * silence — c'est précisément ce que cette story supprime.
 */
export const CHOROPLETH_ANALYSES = [
  {
    id: 'obs',
    label: "Nombre d'observations",
    legendTitle: 'Observations',
    icon: Eye,
    order: 1,
    valeur: (row: ChoroplethRow) => row.nb_obs,
  },
  {
    id: 'species',
    label: "Nombre d'espèces",
    legendTitle: 'Espèces',
    icon: Leaf,
    order: 2,
    valeur: (row: ChoroplethRow) => row.nb_esp,
  },
] as const

/** Union des ids d'analyse — DÉRIVÉE du registre, jamais réécrite à la main. */
export type ChoroplethAnalysisId = (typeof CHOROPLETH_ANALYSES)[number]['id']

/**
 * Forme d'une entrée de registre.
 *
 * ⚠️ `icon` est typé STRUCTURELLEMENT (`ComponentType<{size, color}>`) et non `LucideIcon` :
 * les icônes lucide le satisfont, et un composant de test trivial aussi — c'est ce qui rend
 * le registre injectable (ADR-05) sans forcer les tests à fabriquer un `forwardRef`.
 */
export interface ChoroplethAnalyse {
  readonly id: ChoroplethAnalysisId
  /** Libellé du bouton d'analyse dans le panneau « Couches ». */
  readonly label: string
  /** Titre court de la légende de carte (« Observations »), distinct du libellé de ligne. */
  readonly legendTitle: string
  readonly icon: ComponentType<{ size?: number; color?: string }>
  /** Ordre d'affichage — indépendant de l'ordre de déclaration. */
  readonly order: number
  /** Colonne de la ligne servie que cette analyse peint. Lecture, jamais calcul. */
  readonly valeur: (row: ChoroplethRow) => number
}

/**
 * Registre trié par `order`. Copie avant tri : `CHOROPLETH_ANALYSES` est un tuple
 * `as const` et `sort` mute en place.
 *
 * Le paramètre par défaut est aussi le VERROU DE FORME du registre : c'est ici que le
 * compilateur vérifie que `CHOROPLETH_ANALYSES` satisfait bien `ChoroplethAnalyse[]`
 * (un `satisfies` sur la constante serait circulaire — `ChoroplethAnalysisId` en dérive).
 */
export function analysesTriees(
  analyses: readonly ChoroplethAnalyse[] = CHOROPLETH_ANALYSES,
): readonly ChoroplethAnalyse[] {
  return [...analyses].sort((a, b) => a.order - b.order)
}

/**
 * Résout une analyse par son id, avec repli sur la PREMIÈRE du registre.
 *
 * ⚠️ `id: string` et non `ChoroplethAnalysisId` : c'est une frontière de TOLÉRANCE, pas un
 * trou de typage. Le store est un singleton de module qui survit à un remount, et peut donc
 * porter l'id d'une analyse retirée du registre entre deux déploiements. Un `undefined` ici
 * ferait planter la carte au lieu de la repeindre sur l'analyse par défaut.
 *
 * ⚠️ DOUBLE repli, et le second n'est pas décoratif : `analyses` est un PARAMÈTRE PUBLIC
 * (registre injecté en test, sous-ensemble filtré par la composition admin à venir). Sur un
 * tableau vide, `analyses[0]` vaut `undefined` — que TypeScript ne voit pas
 * (`noUncheckedIndexedAccess` inactif) — et la garantie affichée juste au-dessus serait un
 * mensonge couvert par un type non-nullable. Le repli final sur le registre RÉEL la tient.
 *
 * ⚠️ Corollaire pour les APPELANTS : l'analyse rendue peut avoir un `id` DIFFÉRENT de celui
 * demandé. Tout lookup dérivé (rampe, style, config) doit donc être indexé sur
 * `getAnalyse(id).id`, jamais sur l'id brut — sinon le repli protège l'objet analyse et
 * laisse planter la ligne suivante, dans le scénario même qu'il prétend couvrir.
 */
export function getAnalyse(
  id: string,
  analyses: readonly ChoroplethAnalyse[] = CHOROPLETH_ANALYSES,
): ChoroplethAnalyse {
  return analyses.find((a) => a.id === id) ?? analyses[0] ?? CHOROPLETH_ANALYSES[0]
}
