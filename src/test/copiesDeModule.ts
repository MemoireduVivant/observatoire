// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Recharger les modules sans toucher à l'état du processus, pour obtenir une seconde copie d'un
 * module comme en fabrique le compilateur de Next. `vi.resetModules()` vide aussi cet état
 * (voir `setup.ts`) : un test qui veut deux copies vivantes passe par ici.
 */
type Recharge = () => void

const PORTEUR = globalThis as { __rechargerLesModulesSeuls?: Recharge }

export function rechargerLesModulesSeuls(): void {
  const recharger = PORTEUR.__rechargerLesModulesSeuls
  if (!recharger) throw new Error('setup.ts n’a pas publié le rechargement des modules')
  recharger()
}

export function publierLeRechargementDesModules(recharger: Recharge): void {
  PORTEUR.__rechargerLesModulesSeuls = recharger
}
