// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * **Les brouillons de l'admin, au-dessus des pages** (story backlog-admin-10, AC5, AC7).
 *
 * Monté dans `src/app/admin/layout.tsx`, comme l'accumulateur du bac à sable et pour la même
 * raison : le layout ne se remonte jamais, alors qu'un état de page ne survit pas à coup sûr à une
 * navigation `?monde=` (un panneau monté avec `key={monde}` repart de zéro). Un réglage fait sous
 * Territoires est donc toujours là après Territoires → Espèces → Territoires.
 *
 * Les brouillons sont indexés par **chemin de page** (sans la query : `/admin/partage`, jamais
 * `/admin/partage?monde=especes`) : les deux onglets d'une page partagent son brouillon, et la
 * barre compte les modifications des deux.
 *
 * Garde-fous de sortie (AC7) :
 *  - `beforeunload` tant qu'une modification n'est pas enregistrée (rechargement, fermeture) ;
 *  - un clic sur un lien interne de l'admin (menu, `LienAdmin`) qui QUITTE la page ouvre une
 *    confirmation ; changer d'onglet Territoires / Espèces reste sur la page et ne demande rien.
 *
 * ⛔ Ce provider ne lit ni n'écrit la configuration, et n'importe rien du bac à sable (rideau D de
 * `previewChargeCablage.test.ts`) : l'enregistrement passe par `useAdminDraft` puis
 * `useAdminConfig.saveMany`, le seul point de capture.
 * ⚠️ Pas d'interception globale sur `document` : seuls les liens qui demandent la garde
 * (`surClicLien`) la reçoivent. Retour et avance du navigateur ne sont pas bloqués : l'App Router
 * ne le permet pas proprement, et le brouillon, lui, survit à ce retour.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import FocusLock from 'react-focus-lock'
import { abandonner, nbModifications, type EtatBrouillon } from '@/lib/adminDraft'

/** Le chemin d'une page, clé de son brouillon : sans query, sans barre finale. */
export function cheminDeBrouillon(chemin: string | null | undefined): string {
  if (!chemin) return ''
  const sansQuery = chemin.split(/[?#]/)[0]
  return sansQuery.length > 1 ? sansQuery.replace(/\/+$/, '') : sansQuery
}

export interface MagasinBrouillons {
  /** Le brouillon d'une page À L'INSTANT (une écriture de la continuation en cours comprise). */
  lire: (chemin: string) => EtatBrouillon
  /** Remplace le brouillon d'une page par `f(brouillon)`. */
  mettreAJour: (chemin: string, f: (etat: EtatBrouillon) => EtatBrouillon) => void
  /** Les brouillons, état React : de quoi rendre la barre. */
  etats: Readonly<Record<string, EtatBrouillon>>
}

const VIDE: EtatBrouillon = {}

/**
 * Le magasin des brouillons : un état React et son miroir synchrone. ⚠️ Le miroir sert
 * `enregistrer`, qui relit le brouillon après un `await` : l'état capturé à l'appel serait périmé.
 * Utilisé par le provider, et par `useAdminDraft` quand aucun provider n'est monté (écran rendu
 * seul, dans un test) : le brouillon vit alors dans l'écran.
 */
export function useMagasinBrouillons(): MagasinBrouillons {
  const [etats, setEtats] = useState<Readonly<Record<string, EtatBrouillon>>>({})
  const ref = useRef(etats)
  const lire = useCallback((chemin: string) => ref.current[chemin] ?? VIDE, [])
  const mettreAJour = useCallback((chemin: string, f: (etat: EtatBrouillon) => EtatBrouillon) => {
    const avant = ref.current[chemin] ?? VIDE
    const apres = f(avant)
    if (apres === avant) return
    ref.current = { ...ref.current, [chemin]: apres }
    setEtats(ref.current)
  }, [])
  return useMemo(() => ({ lire, mettreAJour, etats }), [lire, mettreAJour, etats])
}

interface ContexteBrouillon extends MagasinBrouillons {
  /**
   * La garde d'un lien interne (AC7) : à brancher sur le `onClick` du lien. Ne fait rien si la page
   * n'a pas de modification, si le lien reste sur la page (onglet `?monde=`), ou si le clic ouvre un
   * nouvel onglet (Ctrl, Cmd, Maj, bouton du milieu).
   */
  surClicLien: (e: MouseEvent<HTMLAnchorElement>, href: string) => void
}

const ContexteBrouillon = createContext<ContexteBrouillon | null>(null)

/** Le contexte des brouillons, `null` hors provider. */
export function useContexteBrouillon(): ContexteBrouillon | null {
  return useContext(ContexteBrouillon)
}

/** « Vos 3 modifications seront perdues. », accordé. */
export function phrasePerte(n: number): string {
  return n > 1 ? `Vos ${n} modifications seront perdues.` : 'Votre modification sera perdue.'
}

export function AdminDraftProvider({ children }: { children: React.ReactNode }) {
  const magasin = useMagasinBrouillons()
  const router = useRouter()
  const chemin = cheminDeBrouillon(usePathname())
  const [sortie, setSortie] = useState<string | null>(null)

  const nPage = nbModifications(magasin.etats[chemin] ?? VIDE)
  // `beforeunload` compte TOUTES les pages : un brouillon laissé par le bouton Retour du navigateur
  // survit dans ce provider, et fermer l'onglet le perdrait aussi.
  const nTotal = Object.values(magasin.etats).reduce((n, e) => n + nbModifications(e), 0)

  useEffect(() => {
    if (nTotal === 0) return
    const retenir = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      // Chrome et Edge exigent encore `returnValue` pour afficher leur confirmation.
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', retenir)
    return () => window.removeEventListener('beforeunload', retenir)
  }, [nTotal])

  const nPageRef = useRef(nPage)
  nPageRef.current = nPage
  const cheminRef = useRef(chemin)
  cheminRef.current = chemin

  const surClicLien = useCallback((e: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    if (nPageRef.current === 0) return
    const cible = cheminDeBrouillon(new URL(href, window.location.href).pathname)
    if (cible === cheminRef.current) return
    e.preventDefault()
    setSortie(href)
  }, [])

  const rester = useCallback(() => setSortie(null), [])

  const quitter = useCallback(() => {
    if (sortie === null) return
    magasin.mettreAJour(cheminRef.current, abandonner)
    setSortie(null)
    // preview-lien-exempt: navigation de l'ADMIN vers l'admin (menu, liens de page) ; l'admin lit
    // la configuration réelle et `avecPreview` refuse `/admin*` (BAS-0, décision 5).
    router.push(sortie)
  }, [magasin, router, sortie])

  useEffect(() => {
    if (sortie === null) return
    const echap = (e: KeyboardEvent) => {
      if (e.key === 'Escape') rester()
    }
    document.addEventListener('keydown', echap)
    return () => document.removeEventListener('keydown', echap)
  }, [sortie, rester])

  const valeur = useMemo(() => ({ ...magasin, surClicLien }), [magasin, surClicLien])

  return (
    <ContexteBrouillon.Provider value={valeur}>
      {children}
      {sortie !== null && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
          <FocusLock returnFocus>
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="confirmation-sortie-titre"
              aria-describedby="confirmation-sortie-texte"
              className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
            >
              <h2 id="confirmation-sortie-titre" className="text-base font-semibold text-[#1f2a14]">
                Quitter sans enregistrer ?
              </h2>
              <p id="confirmation-sortie-texte" className="mt-2 text-sm text-[#3f4a36]">
                {phrasePerte(nPage)}
              </p>
              <div className="mt-6 flex justify-end gap-3">
                {/* Le choix sûr reçoit le focus : Entrée par réflexe ne détruit rien. Bouton
                    secondaire de la barre (`SaveBar`) : l'encre d'accent du tenant, fond blanc
                    et survol par une ombre : jamais de fond teinté sous un
                    texte à l'encre, calée sur 4,5:1 tout juste contre le fond clair. */}
                <button
                  type="button"
                  data-autofocus
                  onClick={rester}
                  className="rounded-lg border border-(--color-accent-ink) bg-white px-4 py-2 text-sm font-medium text-(--color-accent-ink) transition-shadow enabled:hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent-ink)"
                >
                  Rester
                </button>
                <button
                  type="button"
                  onClick={quitter}
                  className="rounded-lg bg-[#9b1c1c] px-4 py-2 text-sm font-medium text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9b1c1c]"
                >
                  Quitter sans enregistrer
                </button>
              </div>
            </div>
          </FocusLock>
        </div>
      )}
    </ContexteBrouillon.Provider>
  )
}
