// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * L'amorce des visites guidées, story `backlog-visites-1-moteur` (D1-7, D1-17).
 *
 * Montée dans le RootLayout SEULEMENT si l'instance a des visites (`VISITES_INSTANCE`, valeur
 * résolue côté serveur) : le RootLayout est le seul endroit qui survit aux navigations de l'App
 * Router, et une visite traverse accueil, page de zone et fiche.
 *
 * ⛔ Elle n'importe statiquement que React, `next/navigation` et `@/lib/visites/amorce` (garde
 * `visitesCablage.test.ts`) : elle est sur chaque page, y compris pour le visiteur qui ne lance
 * aucune visite. Sans visite en cours, elle ne fait rien d'autre que lire un cookie et une clé de
 * `sessionStorage`. L'orchestrateur, le contenu et driver.js arrivent par `import()`, et seulement
 * quand une visite est en cours.
 */
import { Component, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import {
  annoncerVueSansVisite,
  cheminSansVisite,
  detecterVisite,
  type Demarrage,
  type Progression,
} from '@/lib/visites/amorce'

interface PropsOrchestrateur {
  instance: string
  progression: Progression
  onFin: () => void
}

/**
 * Une visite est une surcouche facultative : si son rendu ou un effet lève, elle disparaît et la
 * page reste intacte (sans cette barrière, l'erreur remontait au RootLayout).
 */
class BarriereVisite extends Component<{ onErreur: () => void; children: ReactNode }, { echec: boolean }> {
  state = { echec: false }
  static getDerivedStateFromError() {
    return { echec: true }
  }
  componentDidCatch() {
    this.props.onErreur()
  }
  render() {
    return this.state.echec ? null : this.props.children
  }
}

export default function VisiteAmorce({ instance }: { instance: string }) {
  const [enCours, setEnCours] = useState<{
    Orchestrateur: ComponentType<PropsOrchestrateur>
    progression: Progression
  } | null>(null)

  // ⚠️ `detecterVisite` CONSOMME le cookie de lancement : l'effet n'est pas idempotent. Sous
  // StrictMode (dev), React monte, nettoie puis remonte l'effet ; sans cette réf, le second passage
  // ne trouverait plus rien et la visite serait perdue (et le toast annoncé deux fois).
  const demarrageRef = useRef<Demarrage | null>(null)
  // Sur `/acces`, rien (retours du 2026-11-02) : le RootLayout survit à la navigation qui suit le
  // mot de passe, la détection est donc rejouée à la sortie de la page. Une visite en cours y est
  // démontée ; sa progression, écrite à chaque étape, la reprend ensuite.
  const surAcces = cheminSansVisite(usePathname())

  useEffect(() => {
    if (surAcces) {
      demarrageRef.current = null
      setEnCours(null)
      return
    }
    if (!demarrageRef.current) {
      demarrageRef.current = detecterVisite({
        document,
        session: () => window.sessionStorage,
        search: window.location.search,
      })
      if (demarrageRef.current.kind === 'interdite') annoncerVueSansVisite()
    }
    const demarrage = demarrageRef.current
    if (demarrage.kind !== 'demarrer') return
    let vivant = true
    import('@/components/visites/VisiteOrchestrateur')
      .then((m) => {
        if (vivant) setEnCours({ Orchestrateur: m.default, progression: demarrage.progression })
      })
      .catch(() => {
        /* chunk indisponible (réseau, déploiement) : la visite disparaît, la page reste intacte */
      })
    return () => {
      vivant = false
    }
  }, [instance, surAcces])

  if (!enCours || surAcces) return null
  const { Orchestrateur, progression } = enCours
  const finir = () => setEnCours(null)
  return (
    <BarriereVisite onErreur={finir}>
      <Orchestrateur instance={instance} progression={progression} onFin={finir} />
    </BarriereVisite>
  )
}
