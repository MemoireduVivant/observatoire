// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * **Un rangement de graphiques que cette version ne sait pas lire** (story `backlog-sommaire-14a`,
 * AC10, AC11) : le bandeau de l'écran Graphiques, son « Détail technique », et le seul geste
 * d'écriture, « Retirer les réglages inconnus », sous une confirmation en ligne.
 *
 * Un monde `illisible` est le réglage d'un code plus récent, ou d'une écriture `psql` : l'écran le
 * montre lu au mieux et n'en déplace rien, pour ne pas l'effacer après un retour arrière de
 * déploiement. Les attributs des graphiques restent modifiables (leur clé n'est pas illisible).
 *
 * Deux cas :
 * - **un monde illisible** : le geste existe, il garde le rangement lu au mieux et retire ce que le
 *   code ne connaît pas ;
 * - **une ligne illisible en entier** (version inconnue) : aucune écriture par monde ne passe, pas
 *   même le geste (story `backlog-sommaire-5`, le drapeau ne lève jamais un refus de la ligne).
 *   Le bandeau le dit, sans bouton.
 *
 * Confirmation : précédent `RampPicker.tsx` (`role="alertdialog"`, focus initial sur le choix sûr,
 * Échap vaut « Garder »).
 */
import { useEffect, useId, useRef, useState } from 'react'
import type { Monde } from '@/lib/appModeCore'
import { AdminNotice } from './AdminNotice'
import { listeInconnus, type InconnusNommes } from './layoutInconnus'

const BOUTON =
  'rounded-md border border-black/15 bg-white px-3 py-1.5 text-xs font-medium text-(--admin-text) hover:bg-black/5'

/** Les sections du monde, nommées comme l'admin les voit. */
const SECTIONS_DU_MONDE: Record<Monde, string> = {
  territoire: 'des sections des pages territoire',
  espece: 'des sections des fiches espèce et taxon',
}

export interface MondeIllisibleProps {
  monde: Monde
  inconnus: InconnusNommes
  /** La ligne entière est illisible : aucun geste d'écriture n'est offert. */
  ligneIllisible: boolean
  /** Le geste est déjà au brouillon : il part au prochain enregistrement. */
  retraitEnAttente: boolean
  /** Le monde lu ne porte aucun bloc lisible : le retrait revient à la dérivation, les sections sont perdues. */
  sansBlocsLisibles: boolean
  onRetirer: () => void
}

export function MondeIllisible({ monde, inconnus, ligneIllisible, retraitEnAttente, sansBlocsLisibles, onRetirer }: MondeIllisibleProps) {
  const id = useId()
  const [attente, setAttente] = useState(false)
  const gardeRef = useRef<HTMLButtonElement>(null)
  const ouvrirRef = useRef<HTMLButtonElement>(null)
  const bandeauRef = useRef<HTMLDivElement>(null)
  /** La confirmation vient de se fermer : le focus est à rendre, APRÈS le rendu qui la retire. */
  const rendreFocus = useRef(false)
  const liste = listeInconnus(inconnus)

  // Revue 14a : le bouton d'ouverture est démonté pendant la confirmation, le focus ne peut y revenir
  // qu'une fois remonté. Après « Retirer », il ne revient pas (le retrait est au brouillon) : le
  // focus va au bandeau, qui l'annonce. Jamais sur `<body>`.
  useEffect(() => {
    if (attente) {
      gardeRef.current?.focus()
      return
    }
    if (!rendreFocus.current) return
    rendreFocus.current = false
    ;(ouvrirRef.current ?? bandeauRef.current)?.focus()
  }, [attente, retraitEnAttente])

  // Échap vaut « Garder » même si le focus a quitté le bloc (pas de piège de focus).
  useEffect(() => {
    if (!attente) return
    const surTouche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      rendreFocus.current = true
      setAttente(false)
    }
    document.addEventListener('keydown', surTouche)
    return () => document.removeEventListener('keydown', surTouche)
  }, [attente])

  const garder = () => {
    rendreFocus.current = true
    setAttente(false)
  }
  const retirer = () => {
    rendreFocus.current = true
    setAttente(false)
    onRetirer()
  }

  return (
    <div className="space-y-2" data-testid="monde-illisible">
      {/* `tabIndex={-1}` : cible du focus après « Retirer », hors de l'ordre de tabulation. */}
      <div ref={bandeauRef} tabIndex={-1}>
        <AdminNotice ton="avertissement">
          {liste
            ? `Ces sections contiennent des réglages que cette version de l’observatoire ne connaît pas : ${liste}.`
            : 'Ces sections contiennent des réglages que cette version de l’observatoire ne connaît pas (voir le détail technique).'}{' '}
          Pour ne pas les effacer, cet écran les affiche sans permettre de les déplacer ni de les modifier.
          {ligneIllisible && ' Cet écran ne peut pas les retirer : la personne qui gère l’observatoire peut le faire.'}
          {retraitEnAttente && ' Les réglages inconnus seront retirés au prochain enregistrement.'}
        </AdminNotice>
      </div>

      <details className="text-xs text-(--admin-text-muted)">
        <summary className="cursor-pointer">Détail technique</summary>
        <ul className="mt-1 list-disc pl-5">
          {inconnus.chemins.map((chemin) => (
            <li key={chemin}>
              <code>{chemin}</code>
            </li>
          ))}
        </ul>
      </details>

      {!ligneIllisible && !retraitEnAttente && !attente && (
        <button ref={ouvrirRef} type="button" onClick={() => setAttente(true)} className={BOUTON}>
          Retirer les réglages inconnus
        </button>
      )}

      {attente && (
        <div
          role="alertdialog"
          aria-labelledby={`${id}-question`}
          aria-describedby={`${id}-phrase`}
          className="space-y-2 rounded-md border border-(--admin-warning) bg-white p-3"
        >
          <p id={`${id}-question`} className="text-sm font-semibold text-(--admin-text)">
            {`Retirer les réglages inconnus ${SECTIONS_DU_MONDE[monde]} ?`}
          </p>
          <p id={`${id}-phrase`} className="text-xs text-(--admin-text-muted)">
            {liste ? `Seront retirés : ${liste}.` : 'Seront retirés les réglages nommés dans le détail technique.'}{' '}
            {sansBlocsLisibles
              ? 'Vos graphiques et leurs réglages sont conservés.'
              : 'Vos graphiques, vos sections et leurs autres réglages sont conservés.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button ref={gardeRef} type="button" onClick={garder} className={BOUTON}>
              Garder
            </button>
            <button type="button" onClick={retirer} className={BOUTON}>
              Retirer les réglages inconnus
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
