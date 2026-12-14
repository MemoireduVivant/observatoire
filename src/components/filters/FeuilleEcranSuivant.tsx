// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * L'ÉCRAN SUIVANT D'UNE FEUILLE PLEIN ÉCRAN (P6-1, 2026-10-07).
 *
 * Écrite par backlog-smartphone-3 (D6) pour les tiroirs de Partager, au contrat de la D2 de
 * backlog-smartphone-4, qui la reprend pour ses écrans de choix : un seul mécanisme pour un même
 * geste, jamais deux.
 *
 * ## La règle, pour le prochain développeur
 *
 * Dans une feuille plein écran, un niveau 2 est un ÉCRAN SUIVANT dans la même feuille : il glisse
 * depuis la droite, porte `EnteteFeuille variante="retour"` (« ← Retour » + titre, sans X), et on
 * en sort par « Retour » ou par Escape. Son seul pied possible est un second Retour (`pied`,
 * l'écran de choix multiple de backlog-smartphone-4). ⛔ Jamais une seconde feuille empilée : ni
 * `FocusLock` imbriqué, ni `role="dialog"`, ni voile.
 *
 * ## Le contrat
 *
 * - La feuille pose `<FeuilleEcranSuivant>` autour de son contenu (en-tête, corps, pied). Le
 *   fournisseur rend ce contenu dans une enveloppe qui reçoit `inert` pendant qu'un écran est
 *   ouvert, puis un EMPLACEMENT : l'écran y est rendu par `createPortal`, donc DANS la feuille et
 *   dans son unique `FocusLock`. ⛔ Jamais `document.body`.
 * - `useEcranSuivant()` rend le contexte dans une feuille, `null` ailleurs : c'est LE CONTENANT
 *   qui décide (D3 de la story 4), aucun composant n'interroge le gabarit.
 * - Le consommateur garde l'état « quel écran est ouvert » et rend `<EcranSuivant>` à CHAQUE
 *   rendu avec le contenu courant. ⛔ Ne jamais figer un contenu dans un état : il servirait les
 *   props du rendu du clic (piège documenté dans `PartagerTab.tsx`).
 * - Escape : la primitive n'écoute PAS le clavier (deux écouteurs au même niveau se départagent
 *   par leur ordre d'inscription, c'est-à-dire par hasard). La feuille lui passe `inscrireRetour`,
 *   et son propre gestionnaire d'Escape dépile : écran ouvert ⇒ Retour, sinon ⇒ fermer.
 * - Retour d'Android (backlog-smartphone-15) : l'écran ouvert pose son `CloseWatcher`
 *   (`useFermetureFeuille`), au-dessus de celui de la feuille. Là où l'API existe, il reçoit aussi
 *   Escape, et le gestionnaire d'Escape de la feuille se tait : `inscrireRetour` ne sert plus qu'au
 *   repli (Safari).
 * - Focus : à l'arrivée, sur l'écran (une `section` nommée par son titre) ; au retour, sur le
 *   contrôle qui l'a ouvert. La position de défilement du premier niveau est conservée : il reste
 *   monté dessous, `inert`.
 * - ⛔ Aucun `transform` résiduel : l'entrée est une animation CSS sans `fill-mode`
 *   (`animate-ecran-suivant`), qui ne laisse rien une fois finie. Un `transform` (ou `translate`)
 *   posé à demeure ferait de l'écran le bloc conteneur de ses descendants `position: fixed`.
 *   `prefers-reduced-motion` est couvert par la règle globale de `globals.css`.
 * - Le chiffre du pied (backlog-smartphone-5, D6) : le pied de la feuille hôte PUBLIE le libellé
 *   qu'il affiche (`usePublierCompteFeuille`, « 1 234 observations »), et l'écran de choix multiple
 *   le reprend (« ← Retour · 1 234 observations »). Le même nombre, lu au même endroit : jamais un
 *   second calcul. Pas de pied, ou un pied sans nombre (comparaison) ⇒ `null` ⇒ « Retour » nu.
 * - Couche sans store (`storeAgnostic.test.ts`) : aucune valeur de filtre ne passe par ce contexte.
 */

import React, { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import EnteteFeuille from '@/components/ui/EnteteFeuille'
import { useFermetureFeuille } from '@/hooks/useFermetureFeuille'

/** Inscrit l'action « Retour » de l'écran ouvert auprès du gestionnaire d'Escape de la feuille. */
export type InscrireRetour = (retour: () => void) => () => void

export interface ContexteEcranSuivant {
  /** Le nœud de la feuille où l'écran est rendu (`null` avant le premier montage). */
  emplacement: HTMLElement | null
  /** Pose ou retire `inert` sur le premier niveau, de façon synchrone. */
  signalerOuvert: (ouvert: boolean) => void
  inscrireRetour?: InscrireRetour
  /** Le libellé du nombre que montre le pied de la feuille hôte, ou `null` (voir le contrat). */
  compte: string | null
  publierCompte: (compte: string | null) => void
}

const Contexte = createContext<ContexteEcranSuivant | null>(null)

/** Le contexte de la feuille plein écran qui entoure l'appelant, ou `null` hors feuille. */
export function useEcranSuivant(): ContexteEcranSuivant | null {
  return useContext(Contexte)
}

/**
 * Le pied de la feuille publie le libellé de son nombre (D6 de backlog-smartphone-5). Hors feuille,
 * ne fait rien. ⛔ `null` quand le pied n'en a pas : jamais un `0` fabriqué.
 */
export function usePublierCompteFeuille(compte: string | null): void {
  const publier = useContext(Contexte)?.publierCompte
  useEffect(() => {
    if (!publier) return
    publier(compte)
    return () => publier(null)
  }, [publier, compte])
}

export interface FeuilleEcranSuivantProps {
  children: React.ReactNode
  /** Branchement sur le gestionnaire d'Escape de la feuille (voir le contrat). */
  inscrireRetour?: InscrireRetour
  /**
   * Classes de l'enveloppe du premier niveau, et de l'emplacement (story `backlog-bandeau-5`) : le
   * bandeau latéral les passe en `display: contents` sous 1024 px, pour que la tête de page
   * reste un cadre de la pile de `<main>`. Absentes : la géométrie d'aujourd'hui.
   */
  classePremierNiveau?: string
  classeEmplacement?: string
}

/**
 * Le fournisseur, posé par la feuille autour de TOUT son contenu. L'enveloppe est une colonne
 * flexible qui remplit la feuille (`flex min-h-0 flex-1 flex-col`) : elle ne change pas la
 * géométrie de ce qu'elle entoure. La feuille doit être positionnée (`fixed`, `absolute` ou
 * `relative`) : l'écran la couvre en `absolute inset-0`.
 */
export function FeuilleEcranSuivant({
  children,
  inscrireRetour,
  classePremierNiveau = 'flex min-h-0 flex-1 flex-col',
  classeEmplacement,
}: FeuilleEcranSuivantProps) {
  const [emplacement, setEmplacement] = useState<HTMLElement | null>(null)
  const [comptePropre, publierCompte] = useState<string | null>(null)
  // Fournisseur imbriqué (l'écran suivant `imbrique`, backlog-bandeau-3) : sans pied à lui, il
  // relaie le nombre de la feuille, pour que l'écran de choix d'un niveau 3 dise le même chiffre.
  const parent = useContext(Contexte)
  const compte = comptePropre ?? parent?.compte ?? null
  const premierNiveauRef = useRef<HTMLDivElement>(null)

  // ⚠️ IMPÉRATIF, pas un état React : au retour, l'écran rend le focus à son déclencheur dans le
  // nettoyage de son effet. Un `inert` retiré par un état ne le serait qu'au rendu SUIVANT, et le
  // `focus()` sur un nœud encore inerte échoue sans un mot.
  const signalerOuvert = useCallback((ouvert: boolean) => {
    premierNiveauRef.current?.toggleAttribute('inert', ouvert)
  }, [])

  const valeur = useMemo(
    () => ({ emplacement, signalerOuvert, inscrireRetour, compte, publierCompte }),
    [emplacement, signalerOuvert, inscrireRetour, compte],
  )

  return (
    <Contexte.Provider value={valeur}>
      <div ref={premierNiveauRef} data-testid="feuille-premier-niveau" className={classePremierNiveau}>
        {children}
      </div>
      <div ref={setEmplacement} data-testid="feuille-ecran-suivant-emplacement" className={classeEmplacement} />
    </Contexte.Provider>
  )
}

export interface EcranSuivantProps {
  /** Titre de l'écran : il est aussi son nom accessible. */
  titre: string
  onRetour: () => void
  children: React.ReactNode
  testId?: string
  /**
   * Pied de l'écran, hors du défilement (backlog-smartphone-4, P6-5 : l'écran de choix multiple
   * porte « ← Retour · N espèces »). ⛔ Un second Retour, jamais un « Fermer » : on ne quitte
   * toujours l'écran que vers le menu (P6-1). Absent : pas de pied (tiroirs de Partager).
   */
  pied?: React.ReactNode
  /**
   * L'écran accueille lui-même un écran suivant (niveau 3 : le menu de la page, puis « Filtres »,
   * puis un écran de choix ; backlog-bandeau-3, D3-10). Tout son contenu, en-tête compris, passe
   * dans un `FeuilleEcranSuivant` imbriqué : `inert` pendant que le niveau 3 est ouvert, le
   * niveau 3 couvre l'écran (la `section` est positionnée), et le même `inscrireRetour` reçoit
   * son Retour, que la feuille dépile en pile (Escape de repli). ⛔ Toujours pas de second
   * `FocusLock` ni de `role="dialog"`.
   */
  imbrique?: boolean
}

/** Un écran suivant, rendu dans l'emplacement de la feuille. Hors feuille, ne rend rien. */
export function EcranSuivant({ titre, onRetour, children, testId, pied, imbrique = false }: EcranSuivantProps) {
  const ctx = useEcranSuivant()
  const idTitre = useId()
  const sectionRef = useRef<HTMLElement>(null)

  // ⚠️ L'action inscrite doit être STABLE (une par ouverture) : `onRetour` change d'identité à
  // chaque rendu du parent, et un effet qui en dépendrait se réinscrirait (voir `pileEscape.ts`).
  const retourRef = useRef(onRetour)
  useEffect(() => {
    retourRef.current = onRetour
  })

  const emplacement = ctx?.emplacement ?? null
  const signalerOuvert = ctx?.signalerOuvert
  const inscrireRetour = ctx?.inscrireRetour

  // Hors feuille (aucun emplacement), l'écran ne rend rien : il ne pose pas de watcher non plus.
  useFermetureFeuille(emplacement !== null, () => retourRef.current())

  useLayoutEffect(() => {
    if (!emplacement || !signalerOuvert) return
    // Le contrôle qui a ouvert l'écran : c'est lui qui retrouve le focus au retour.
    const declencheur = document.activeElement instanceof HTMLElement ? document.activeElement : null
    signalerOuvert(true)
    sectionRef.current?.focus({ preventScroll: true })
    const retirer = inscrireRetour?.(() => retourRef.current())
    return () => {
      retirer?.()
      signalerOuvert(false)
      if (declencheur?.isConnected) declencheur.focus({ preventScroll: true })
    }
  }, [emplacement, signalerOuvert, inscrireRetour])

  if (!emplacement) return null

  const contenu = (
    <>
      <EnteteFeuille variante="retour" titre={titre} idTitre={idTitre} onRetour={() => retourRef.current()} />
      {/* LE SEUL SCROLLER de l'écran. `overscroll-contain` tient lieu de verrou (pas de
          scroll-lock, D7 de 28-3.3). La réserve basse de zone sûre est sur le DERNIER élément
          de l'écran : ce scroller sans pied, le pied quand il y en a un. */}
      <div
        data-testid="ecran-suivant-defilement"
        className={`flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overflow-x-hidden overscroll-contain px-4 pt-3 ${
          pied ? 'pb-3' : 'pb-[calc(0.75rem+env(safe-area-inset-bottom))]'
        }`}
      >
        {children}
      </div>
      {pied && (
        <div className="shrink-0 border-t border-black/10 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          {pied}
        </div>
      )}
    </>
  )

  return createPortal(
    <section
      ref={sectionRef}
      aria-labelledby={idTitre}
      tabIndex={-1}
      data-testid={testId}
      className="sidebar-overlay-solid absolute inset-0 z-30 flex flex-col border-0 animate-ecran-suivant focus:outline-none"
    >
      {imbrique ? <FeuilleEcranSuivant inscrireRetour={inscrireRetour}>{contenu}</FeuilleEcranSuivant> : contenu}
    </section>,
    emplacement,
  )
}
