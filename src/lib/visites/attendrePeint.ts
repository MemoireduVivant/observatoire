// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Attendre qu'un changement soit peint, story `backlog-visites-10-etape-resultat` (D10-1).
 *
 * Le signal dit que la page a fini son travail (données chargées, carte redessinée) ; les deux
 * `requestAnimationFrame` qui suivent laissent au navigateur le temps de PEINDRE ce que React vient
 * d'écrire. Le premier tombe avant la peinture de l'image en cours, le second après elle.
 *
 * ⛔ Jamais un `setTimeout` fixe à la place du signal : faux sur un réseau lent, trop long sur un
 * réseau rapide. Le minuteur ici n'est qu'un secours, au-delà duquel l'étape s'affiche quand même.
 *
 * Annulée (`AbortSignal`), la promesse ne résout plus jamais, et rien ne reste branché : ni
 * abonnement, ni minuteur, ni image demandée.
 */
import { DELAI_PRET_SECOURS_MS } from './constantes'

/** Un signal booléen qu'on peut lire et écouter. */
export interface SourceSignal {
  lire(): boolean
  abonner(rappel: () => void): () => void
}

export interface OptionsAttendrePeint {
  delaiSecoursMs?: number
  signal?: AbortSignal
  /** Injectables pour les tests ; par défaut, ceux de la fenêtre. */
  raf?: (rappel: () => void) => number
  caf?: (id: number) => void
}

/** `'peint'` : signal reçu puis deux images ; `'secours'` : le délai a tranché. */
export type IssuePeint = 'peint' | 'secours'

export function attendrePeint(source: SourceSignal, options: OptionsAttendrePeint = {}): Promise<IssuePeint> {
  const raf = options.raf ?? ((r: () => void) => requestAnimationFrame(r))
  const caf = options.caf ?? ((id: number) => cancelAnimationFrame(id))
  const delai = options.delaiSecoursMs ?? DELAI_PRET_SECOURS_MS

  return new Promise<IssuePeint>((resolve) => {
    if (options.signal?.aborted) return

    let fini = false
    let desabonner: (() => void) | null = null
    let image = 0
    const minuterie = setTimeout(() => conclure('secours'), delai)

    function nettoyer() {
      fini = true
      clearTimeout(minuterie)
      desabonner?.()
      desabonner = null
      if (image) caf(image)
      image = 0
      options.signal?.removeEventListener('abort', nettoyer)
    }
    function conclure(issue: IssuePeint) {
      if (fini) return
      nettoyer()
      resolve(issue)
    }
    function deuxImages() {
      if (fini || image) return
      desabonner?.()
      desabonner = null
      image = raf(() => {
        image = raf(() => {
          image = 0
          conclure('peint')
        })
      })
    }

    options.signal?.addEventListener('abort', nettoyer)
    if (source.lire()) {
      deuxImages()
      return
    }
    desabonner = source.abonner(() => {
      if (source.lire()) deuxImages()
    })
    // Le signal a pu passer à vrai entre la lecture et l'abonnement.
    if (source.lire()) deuxImages()
  })
}
