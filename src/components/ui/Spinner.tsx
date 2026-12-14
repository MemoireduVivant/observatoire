// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Le chargement du site public (story `backlog-admin-18-couleurs-chargement`) : la seule façade.
 * Depuis la story `backlog-chargement-orbes`, une roue ou une orbe en points, selon le réglage de
 * l'admin (Apparence › Couleurs), lu par `useChargement()` (`ChargementProvider`, posé par le
 * layout). Aucun appelant n'importe `thinking-orbs` ; chacun déclare sa surface, qui décide de la
 * couleur en mode `rampe` (`TEINTE_PAR_SURFACE`).
 *
 * Couleur de la roue : le jeton `--color-spinner`, par l'utilitaire `border-spinner` écrit en clair
 * (Tailwind n'émet la variable que si une source la lit). Défaut dans `@theme` (`globals.css`),
 * réglé par l'admin (`theme.spinner_color`). En mode `rampe`, un `style` en ligne pose la couleur
 * de la surface. Garde : `couleursThemeCablage.test.ts` refuse toute roue ambrée recopiée à la main.
 *
 * Décoratif (`aria-hidden`) : le sens passe par le texte voisin ou le `role="status"` de
 * l'appelant. `prefers-reduced-motion` : la règle globale de `globals.css` arrête la roue, la
 * librairie fige l'orbe.
 *
 * ⚠️ Sans aucun réglage, le DOM de la roue est celui d'avant la story, à l'attribut près (AC1).
 */
import { Component, useEffect, useState, type ComponentType, type ReactNode } from 'react'
import { useChargement } from '@/components/ChargementProvider'
import { formeDuChargement, type TailleChargement } from '@/lib/chargement/formeDuChargement'
import { couleurDeLOrbe, couleurDeLaRoue, type SurfaceChargement } from '@/lib/chargement/teinteSurface'
import type { OrbeChargementProps } from './OrbeChargement'

/**
 * Diamètre en pixels ⇒ classes de taille et d'épaisseur, toutes écrites en clair (jamais
 * construites par interpolation, Tailwind ne les verrait pas).
 *
 * ⚠️ `border-b-*` : seule la bordure basse a une épaisseur, d'où l'arc qui tourne. Une épaisseur
 * sur les quatre côtés ferait un anneau plein.
 */
export const TAILLES_SPINNER = {
  32: 'h-8 w-8 border-b-2',
  40: 'h-10 w-10 border-b-2',
  48: 'h-12 w-12 border-b-3',
  64: 'h-16 w-16 border-b-3',
  80: 'h-20 w-20 border-b-3',
} as const satisfies Record<TailleChargement, string>

export type TailleSpinner = keyof typeof TAILLES_SPINNER

export interface SpinnerProps {
  taille: TailleSpinner
  /** Où s'affiche ce chargement : décide de sa couleur en mode « Couleurs des graphiques ». */
  surface: SurfaceChargement
  /** Marges et placement : l'affaire de l'appelant. */
  className?: string
  testId?: string
}

export function Spinner({ taille, surface, className, testId }: SpinnerProps) {
  const reglage = useChargement()
  const forme = formeDuChargement(taille, reglage, surface)
  const couleurRoue = couleurDeLaRoue(surface, reglage)
  if (forme.forme === 'roue') {
    return <Roue taille={taille} className={className} testId={testId} couleur={couleurRoue} />
  }
  return (
    <OrbeDifferee
      etat={reglage.etat}
      dessin={forme.dessin}
      affichage={forme.affichage}
      couleur={couleurDeLOrbe(surface, reglage)}
      className={className}
      testId={testId}
      enAttendant={<Roue taille={taille} couleur={couleurRoue} />}
    />
  )
}

function Roue({
  taille,
  className,
  testId,
  couleur,
}: {
  taille: TailleSpinner
  className?: string
  testId?: string
  /** `null` : le jeton `border-spinner` peint la roue, sans `style` (le DOM d'avant la story). */
  couleur: string | null
}) {
  return (
    <div
      aria-hidden="true"
      data-testid={testId}
      className={`animate-spin rounded-full ${TAILLES_SPINNER[taille]} border-spinner${className ? ` ${className}` : ''}`}
      style={couleur === null ? undefined : { borderColor: couleur }}
    />
  )
}

/**
 * Chargement à la demande du module de l'orbe, une fois pour la page. Équivalent de
 * `next/dynamic({ ssr: false })`, dont le `loading` ne reçoit pas les props : la roue d'attente ne
 * connaîtrait ni sa taille ni sa couleur. Ici, le serveur et le premier rendu client montrent la
 * roue (aucun écart d'hydratation), l'orbe la remplace dès son morceau arrivé. Un échec de
 * téléchargement laisse la roue, et le prochain chargement réessaie.
 */
let orbeChargee: ComponentType<OrbeChargementProps> | null = null
let telechargement: Promise<ComponentType<OrbeChargementProps>> | null = null

function chargerOrbe(): Promise<ComponentType<OrbeChargementProps>> {
  telechargement ??= import('./OrbeChargement').then(
    (m) => (orbeChargee = m.OrbeChargement),
    (erreur: unknown) => {
      telechargement = null
      throw erreur
    },
  )
  return telechargement
}

/** Un échec de rendu de l'orbe retombe sur la roue d'attente : un chargement décoratif ne casse jamais la page. */
class RepliSurErreur extends Component<{ repli: ReactNode; children: ReactNode }, { enErreur: boolean }> {
  state = { enErreur: false }
  static getDerivedStateFromError() {
    return { enErreur: true }
  }
  render() {
    return this.state.enErreur ? this.props.repli : this.props.children
  }
}

/**
 * ⚠️ État initial `null` même si le module est déjà chargé : le HTML serveur contient la roue, un
 * premier rendu client sur l'orbe serait un écart d'hydratation. La roue d'attente est dans une boîte
 * de la taille de l'orbe (`affichage`), donc la mise en page ne saute pas à l'arrivée du morceau.
 */
function OrbeDifferee({ enAttendant, ...props }: OrbeChargementProps & { enAttendant: React.ReactElement }) {
  const [Orbe, setOrbe] = useState<ComponentType<OrbeChargementProps> | null>(null)
  useEffect(() => {
    let monte = true
    if (orbeChargee) {
      setOrbe(() => orbeChargee)
      return
    }
    chargerOrbe().then(
      (c) => {
        if (monte) setOrbe(() => c)
      },
      () => {},
    )
    return () => {
      monte = false
    }
  }, [])
  const attente = (
    <div
      aria-hidden="true"
      data-testid={props.testId}
      className={`flex items-center justify-center${props.className ? ` ${props.className}` : ''}`}
      style={{ width: props.affichage, height: props.affichage, maxWidth: '100%' }}
    >
      {enAttendant}
    </div>
  )
  return Orbe ? <RepliSurErreur repli={attente}><Orbe {...props} /></RepliSurErreur> : attente
}
