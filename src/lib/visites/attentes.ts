// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les attentes d'une étape et la recherche de son ancre, story `backlog-visites-1-moteur`
 * (D1-4, D1-11).
 *
 * ⛔ **Chaque attente rend sa fonction de libération**, et l'orchestrateur l'appelle avant
 * d'entrer dans l'étape suivante. Une attente qui fuit fait avancer deux étapes d'un coup.
 *
 * ⛔ **Le clic attendu n'est jamais avalé** : l'écouteur est en capture sur `document`, sans
 * `preventDefault` ni `stopPropagation`. La cible fonctionne exactement comme sans visite.
 */
import type { StoreApi } from 'zustand'
import type { AppState } from '@/store/useAppStore'
import { selecteurAncre } from './ancres'
import { ATTENTES_STORE } from './attentesStore'
import type { AttenteVisite } from './types'

export interface Emetteur {
  abonner(rappel: () => void): () => void
  emettre(): void
}

/** Un émetteur minuscule : la route courante et le bouton « J'ai vu » passent par lui. */
export function creerEmetteur(): Emetteur {
  const rappels = new Set<() => void>()
  return {
    abonner(rappel) {
      rappels.add(rappel)
      return () => {
        rappels.delete(rappel)
      }
    },
    emettre() {
      for (const r of [...rappels]) r()
    },
  }
}

export interface ContexteAttentes {
  document: Document
  store: Pick<StoreApi<AppState>, 'getState' | 'subscribe'>
  route: {
    courante(): { chemin: string; requete: URLSearchParams }
    abonner(rappel: () => void): () => void
  }
  jaiVu: Pick<Emetteur, 'abonner'>
  /** Injectable pour les tests ; par défaut, celui de la fenêtre. */
  IntersectionObserver?: typeof IntersectionObserver
}

/**
 * Visible au sens du visiteur : l'élément a une boîte (`display:none` n'en a pas) et aucun
 * ancêtre ne le retire de la page (`inert`, `aria-hidden="true"`).
 */
export function estVisible(el: Element): boolean {
  if (el.getClientRects().length === 0) return false
  // `visibility:hidden` / `opacity:0` gardent une boîte : un tiroir fermé de cette façon restait « visible ».
  if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false
  return el.closest('[inert], [aria-hidden="true"]') === null
}

/**
 * L'instance VISIBLE d'une ancre. Une ancre existe parfois deux fois (la copie du bureau masquée
 * par CSS et celle du tiroir étroit) : `querySelector` rendrait la première, celle qu'on ne voit pas.
 */
export function trouverAncreVisible(doc: Document, ancre: string, cle?: string): Element | null {
  for (const el of doc.querySelectorAll(selecteurAncre(ancre, cle))) {
    if (estVisible(el)) return el
  }
  return null
}

/**
 * Attend que l'ancre soit visible, au plus `delaiMs` (`Infinity` : sans échéance). Rend `null` à l'échéance ou à l'annulation :
 * l'étape s'affiche alors centrée, jamais collée au coin de l'écran.
 */
export function attendreAncre(
  ancre: string,
  options: { delaiMs: number; cle?: string; document?: Document },
): { promesse: Promise<Element | null>; annuler: () => void } {
  const doc = options.document ?? document
  let finir: (el: Element | null) => void = () => {}
  const promesse = new Promise<Element | null>((resolve) => {
    finir = resolve
  })

  const deja = trouverAncreVisible(doc, ancre, options.cle)
  if (deja) return { promesse: Promise.resolve(deja), annuler: () => {} }

  let fini = false
  const observateur = new MutationObserver(() => {
    const el = trouverAncreVisible(doc, ancre, options.cle)
    if (el) conclure(el)
  })
  // `Infinity` : aucune échéance. ⚠️ Jamais un « très grand nombre » : au-delà de 2³¹ - 1 ms,
  // `setTimeout` déborde et se déclenche TOUT DE SUITE.
  const minuterie = Number.isFinite(options.delaiMs)
    ? setTimeout(() => conclure(null), options.delaiMs)
    : undefined
  function conclure(el: Element | null) {
    if (fini) return
    fini = true
    observateur.disconnect()
    if (minuterie !== undefined) clearTimeout(minuterie)
    finir(el)
  }
  observateur.observe(doc.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-tour', 'data-tour-cle', 'class', 'style', 'hidden', 'inert', 'aria-hidden'],
  })
  return { promesse, annuler: () => conclure(null) }
}

function cheminNormalise(c: string): string {
  return c.length > 1 && c.endsWith('/') ? c.slice(0, -1) : c
}

/**
 * L'attente est une route, et c'est l'adresse courante : chemin à la barre finale près, chaque
 * paramètre attendu présent (story `backlog-visites-13-retours-2026-10-29`, D13-5). Une cible qui
 * disparaît avec la page n'est alors pas recherchée : l'étape est faite, l'attente la remplit.
 */
export function routeAtteinte(attente: AttenteVisite, route: { chemin: string; requete: URLSearchParams }): boolean {
  if (attente.type !== 'route') return false
  if (cheminNormalise(route.chemin) !== cheminNormalise(attente.chemin)) return false
  return Object.entries(attente.requete ?? {}).every(([k, v]) => route.requete.get(k) === v)
}

/**
 * Branche l'attente d'une étape. `surRemplie` est appelé AU PLUS une fois ; la fonction rendue
 * coupe toute écoute.
 */
export function brancherAttente(
  attente: AttenteVisite,
  ctx: ContexteAttentes,
  surRemplie: () => void,
): () => void {
  let remplie = false
  const remplir = () => {
    if (remplie) return
    remplie = true
    surRemplie()
  }

  switch (attente.type) {
    case 'clic': {
      const selecteur = selecteurAncre(attente.ancre, attente.cle)
      const surClic = (e: Event) => {
        const cible = e.target
        if (cible instanceof Element && cible.closest(selecteur)) remplir()
      }
      ctx.document.addEventListener('click', surClic, true)
      return () => ctx.document.removeEventListener('click', surClic, true)
    }

    case 'store': {
      const predicat = ATTENTES_STORE[attente.id]
      const desabonner = ctx.store.subscribe((s) => {
        if (predicat(s)) remplir()
      })
      if (predicat(ctx.store.getState())) remplir()
      return desabonner
    }

    case 'visible': {
      const IO = ctx.IntersectionObserver ?? globalThis.IntersectionObserver
      let io: IntersectionObserver | null = null
      let recherche: { annuler: () => void } | null = null
      const observer = (el: Element) => {
        // Navigateur sans IntersectionObserver : pas d'attente automatique, l'étape garde son « Passer ».
        if (typeof IO !== 'function') return
        io = new IO((entrees) => {
          if (entrees.some((e) => e.isIntersecting)) remplir()
        })
        io.observe(el)
      }
      const el = trouverAncreVisible(ctx.document, attente.ancre, attente.cle)
      if (el) {
        observer(el)
      } else {
        // L'élément n'est pas encore là : on l'attend sans échéance, l'étape a son « Passer ».
        const r = attendreAncre(attente.ancre, {
          delaiMs: Infinity,
          cle: attente.cle,
          document: ctx.document,
        })
        recherche = r
        void r.promesse.then((trouve) => {
          if (trouve && recherche) observer(trouve)
        })
      }
      return () => {
        recherche?.annuler()
        recherche = null
        io?.disconnect()
      }
    }

    case 'route': {
      const verifier = () => {
        if (routeAtteinte(attente, ctx.route.courante())) remplir()
      }
      const desabonner = ctx.route.abonner(verifier)
      verifier()
      return desabonner
    }

    case 'attribut': {
      const selecteur = selecteurAncre(attente.ancre, attente.cle)
      const verifier = () => {
        for (const el of ctx.document.querySelectorAll(selecteur)) {
          // Seul ce que le visiteur voit compte : une page monte parfois deux copies d'un composant
          // (bureau masqué, téléphone), et la copie masquée peut déjà porter la valeur attendue
          // (story `backlog-visites-6-v2-herpeto`, arbre tableau de `/especes` sur téléphone).
          if (estVisible(el) && el.getAttribute(attente.attribut) === attente.valeur) {
            remplir()
            return
          }
        }
      }
      const observateur = new MutationObserver(verifier)
      observateur.observe(ctx.document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: [attente.attribut, 'data-tour', 'data-tour-cle'],
      })
      verifier()
      return () => observateur.disconnect()
    }

    case 'jaiVu':
      return ctx.jaiVu.abonner(remplir)

    default: {
      // ⛔ Un septième type d'attente ne compile pas tant qu'il n'est pas géré ici.
      const exhaustif: never = attente
      return exhaustif
    }
  }
}
