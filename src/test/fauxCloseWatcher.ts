// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * FAUX `CloseWatcher` pour jsdom (backlog-smartphone-15), qui n'en a pas.
 *
 * Il modélise les deux règles de la spec (HTML §6.10) dont dépendent les feuilles :
 * - une demande de fermeture ferme le watcher du DESSUS, et lui seul (on ne modélise pas le
 *   regroupement sans activation, F3 : chaque watcher compte pour un niveau) ;
 * - Escape n'est une demande de fermeture que si son `keydown` n'a pas été annulé
 *   (`preventDefault`) : `frapperEscape` répartit d'abord l'événement, puis décide.
 *
 * ⚠️ Toujours `desinstaller()` en `afterEach` : un faux resté sur `window` ferait passer les tests
 * suivants par la branche « API présente », et leurs écouteurs Escape se tairaient.
 */

export interface FauxCloseWatcher {
  /** Watchers vivants, du plus ancien au plus récent. */
  readonly vivants: ReadonlyArray<{ detruit: boolean }>
  /** Le retour d'Android : ferme le watcher du dessus. */
  demanderFermeture(): void
  /** Une frappe d'Escape sur `cible` : `keydown` d'abord, demande de fermeture s'il n'est pas annulé. */
  frapperEscape(cible?: EventTarget): void
  desinstaller(): void
}

export function installerFauxCloseWatcher(): FauxCloseWatcher {
  const pile: Faux[] = []

  class Faux extends EventTarget {
    onclose: ((ev: Event) => unknown) | null = null
    oncancel: ((ev: Event) => unknown) | null = null
    detruit = false
    constructor() {
      super()
      pile.push(this)
    }
    destroy() {
      if (this.detruit) return
      this.detruit = true
      const i = pile.indexOf(this)
      if (i !== -1) pile.splice(i, 1)
    }
    close() {
      if (this.detruit) return
      this.destroy()
      const ev = new Event('close')
      this.onclose?.(ev)
      this.dispatchEvent(ev)
    }
    requestClose() {
      this.close()
    }
  }

  const avant = (window as Window).CloseWatcher
  ;(window as Window).CloseWatcher = Faux as unknown as Window['CloseWatcher']

  return {
    get vivants() {
      return [...pile]
    },
    demanderFermeture() {
      pile[pile.length - 1]?.close()
    },
    frapperEscape(cible: EventTarget = document.activeElement ?? document.body) {
      const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      cible.dispatchEvent(ev)
      if (!ev.defaultPrevented) pile[pile.length - 1]?.close()
    },
    desinstaller() {
      if (avant) (window as Window).CloseWatcher = avant
      else delete (window as Window).CloseWatcher
    },
  }
}
