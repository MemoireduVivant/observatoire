// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `CloseWatcher` (HTML Living Standard §6.10), absent de `lib.dom.d.ts` en TypeScript 5.8 (F4 de
 * backlog-smartphone-15). Déclaration minimale, aux signatures de la spec : le jour où la lib DOM
 * la porte, les deux fusionnent sans conflit et ce fichier peut partir.
 *
 * ⚠️ `CloseWatcher` est OPTIONNEL sur `window` : Safari iOS ne l'a pas. Ne jamais l'appeler sans
 * passer par `closeWatcherDisponible()` (`src/hooks/useFermetureFeuille.ts`).
 */

interface CloseWatcher extends EventTarget {
  onclose: ((this: CloseWatcher, ev: Event) => any) | null
  oncancel: ((this: CloseWatcher, ev: Event) => any) | null
  requestClose(): void
  close(): void
  destroy(): void
}

interface CloseWatcherOptions {
  signal?: AbortSignal
}

interface Window {
  CloseWatcher?: {
    prototype: CloseWatcher
    new (options?: CloseWatcherOptions): CloseWatcher
  }
}
