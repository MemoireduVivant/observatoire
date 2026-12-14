// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-cliquables-1 (AC1, AC6, AC7) : la liste des cliquables qui reçoivent la main par
 * la règle de base de `globals.css`, partagée par les deux gardes.
 *
 * ⚠️ **Pourquoi un module à part, pas une constante exportée du `.test.ts`.** La spec Playwright
 * `e2e/curseur-socle-cliquables-1.spec.ts` l'importe : importer un fichier de test vitest y
 * exécuterait ses `describe` hors de vitest. Ce fichier n'est pas collecté par vitest (pas de
 * `.test.`).
 *
 * Chaque entrée porte le sélecteur tel qu'écrit dans la règle (la garde vitest vérifie sa présence
 * dans la feuille), et un échantillon HTML que la spec injecte dans une vraie page pour mesurer le
 * curseur peint (la garde navigateur vérifie que la règle mord). `pseudo` : l'échantillon se mesure
 * sur ce pseudo-élément.
 */
export interface CliquableSocle {
  readonly selecteur: string
  readonly echantillon: string
  readonly pseudo?: string
}

const ROLES = [
  'button',
  'tab',
  'option',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'switch',
  'radio',
  'checkbox',
  'treeitem',
] as const

const TYPES_INPUT = ['checkbox', 'radio', 'range', 'file', 'color', 'submit', 'reset', 'button', 'image'] as const

/** Les éléments de la règle `cursor: pointer`, hors pseudo-élément (AC1). */
export const CLIQUABLES_SOCLE: readonly CliquableSocle[] = [
  { selecteur: 'button', echantillon: '<button type="button">bouton</button>' },
  { selecteur: 'summary', echantillon: '<details><summary>résumé</summary>contenu</details>' },
  { selecteur: 'select', echantillon: '<select><option>a</option></select>' },
  {
    selecteur: 'label:has(input:is([type="checkbox"], [type="radio"]))',
    echantillon: '<label><input type="checkbox"> case</label>',
  },
  { selecteur: `input:is(${TYPES_INPUT.map((t) => `[type="${t}"]`).join(', ')})`, echantillon: '<input type="checkbox">' },
  ...TYPES_INPUT.filter((t) => t !== 'checkbox').map((t) => ({
    // Un seul sélecteur dans la feuille pour les neuf types : l'échantillon de chacun prouve qu'il y est.
    selecteur: `input:is(${TYPES_INPUT.map((x) => `[type="${x}"]`).join(', ')})`,
    echantillon: t === 'image' ? '<input type="image" alt="image" src="data:,">' : `<input type="${t}">`,
  })),
  ...ROLES.map((r) => ({ selecteur: `[role="${r}"]`, echantillon: `<div role="${r}" tabindex="0">${r}</div>` })),
]

/** Le pseudo-élément du bouton de fichier, hors `:where()` (un pseudo-élément n'y entre pas). */
export const PSEUDO_FICHIER: CliquableSocle = {
  selecteur: '::file-selector-button',
  echantillon: '<input type="file">',
  pseudo: '::file-selector-button',
}

/** Les sélecteurs distincts attendus dans la feuille (AC6). */
export const SELECTEURS_SOCLE: readonly string[] = [
  ...new Set([...CLIQUABLES_SOCLE.map((c) => c.selecteur), PSEUDO_FICHIER.selecteur]),
]
