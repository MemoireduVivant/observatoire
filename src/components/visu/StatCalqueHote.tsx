// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * L'HÔTE DU CALQUE D'UNE STAT (story backlog-smartphone-8, D8-1).
 *
 * Une stat (carte de graphique, bandeau KPI, carte, liste) peut ouvrir UN calque à la fois dans
 * sa propre zone : Infos, Vue tableau, Actions ou Filtres (P7-1). L'état
 * `{ contenu, declencheur } | null` appartient au **conteneur de la stat**, et ce contexte de
 * rendu le transmet à ceux qui ouvrent (le menu `ChartExportButton`, le cœur de l'entonnoir),
 * qui rendent leur calque par portail dans la zone que l'hôte désigne.
 *
 * ⛔ **Jamais Zustand, jamais un état global** : c'est l'état d'un composant
 * (`docs/store-reference.md`). Deux stats ont deux hôtes ; l'exclusivité entre stats découle de la
 * fermeture au toucher d'une autre stat (P7-4), pas d'un registre partagé.
 *
 * Deux formes d'emploi :
 * - `useStatCalque()` quand la racine de la stat et la zone du calque diffèrent (carte de
 *   graphique : la racine porte le titre, la zone est le graphe). La racine reçoit
 *   `propsRacine`, la zone `refZone` et `propsZone`, puis `<StatCalqueContexte value>` enveloppe
 *   les deux.
 * - `<StatCalqueHote>` quand la racine EST la zone (bandeau KPI, liste) : un `div` qui fait tout.
 * - `<StatCalqueHote zoneSeparee>` + `<ZoneCalque>` quand la racine porte un titre que le calque
 *   ne doit pas recouvrir (cartes de fiche) : la zone s'enregistre par le contexte, sans prop
 *   forée à travers les composants intermédiaires.
 *
 * Le plancher de 240 px (P7-3) se pose par `data-overlay-open:min-h-60` sur la zone, à
 * l'ouverture seulement : fermé, l'attribut disparaît et la hauteur revient d'elle-même.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { closeWatcherDisponible, useFermetureFeuille } from '@/hooks/useFermetureFeuille'
import { ATTR_HOTE_CALQUE, SELECTEUR_HOTE_CALQUE, relacheFermeLeCalque } from './fermetureCalque'

export type ContenuCalque = 'infos' | 'tableau' | 'actions' | 'filtres'

export interface EtatCalque {
  contenu: ContenuCalque
  /** Le bouton qui a ouvert le calque : il reprend le focus à la fermeture (AC1). */
  declencheur: HTMLElement | null
}

export interface StatCalqueHoteValeur {
  etat: EtatCalque | null
  /** Nœud où les calques se rendent par portail ; `null` avant montage. */
  zone: HTMLElement | null
  /** Ouvre `contenu`, ou ferme s'il est déjà ouvert (re-toucher du bouton d'origine). */
  basculer: (contenu: ContenuCalque, declencheur: HTMLElement | null) => void
  /** Remplace le contenu ouvert ; sans `declencheur`, garde celui du calque précédent. */
  ouvrir: (contenu: ContenuCalque, declencheur?: HTMLElement | null) => void
  fermer: () => void
}

const StatCalqueContexteInterne = createContext<StatCalqueHoteValeur | null>(null)

/** Ce qu'une `ZoneCalque` descendante doit savoir pour s'enregistrer comme zone. */
const ZoneCalqueContexte = createContext<{ refZone: (el: HTMLElement | null) => void; ouvert: boolean } | null>(null)

/** Fournisseur à poser autour de la racine d'une stat (forme `useStatCalque`). */
export const StatCalqueContexte = StatCalqueContexteInterne

/** L'hôte de la stat englobante, ou `null` hors de toute stat hôte. */
export function useStatCalqueHote(): StatCalqueHoteValeur | null {
  return useContext(StatCalqueContexteInterne)
}

/** Classe du plancher de hauteur, à poser sur la zone (P7-3). */
export const PLANCHER_CALQUE = 'data-overlay-open:min-h-60'

export function useStatCalque() {
  const [etat, setEtat] = useState<EtatCalque | null>(null)
  const [zone, setZone] = useState<HTMLElement | null>(null)

  const refZone = useCallback((el: HTMLElement | null) => setZone(el), [])
  const fermer = useCallback(() => setEtat(null), [])
  const basculer = useCallback(
    (contenu: ContenuCalque, declencheur: HTMLElement | null) =>
      setEtat((e) => (e?.contenu === contenu ? null : { contenu, declencheur })),
    [],
  )
  const ouvrir = useCallback(
    (contenu: ContenuCalque, declencheur?: HTMLElement | null) =>
      setEtat((e) => ({ contenu, declencheur: declencheur !== undefined ? declencheur : (e?.declencheur ?? null) })),
    [],
  )

  const ouvert = etat !== null

  // backlog-smartphone-15 (D2) : là où `CloseWatcher` existe, le watcher ferme le calque sur Escape
  // ET sur le retour d'Android ; l'écoute d'Échap ci-dessous ne reste qu'en repli (Safari).
  useFermetureFeuille(ouvert, fermer)

  // Sorties de P7-4 qui ne passent pas par un bouton : Échap, et le toucher bref dans une autre
  // stat. Écoutes posées SEULEMENT pendant l'ouverture, en capture (un `stopPropagation` d'un
  // graphique ne doit pas les priver du geste). Aucun `preventDefault` : le geste suit son cours.
  useEffect(() => {
    if (!ouvert || !zone) return
    const hotePropre = zone.closest(SELECTEUR_HOTE_CALQUE)
    let depart: { id: number; x: number; y: number; hote: Element | null } | null = null

    const surDown = (e: PointerEvent) => {
      const cible = e.target instanceof Element ? e.target : null
      if (depart) return // multitouch : le départ du premier doigt reste la référence
      depart = { id: e.pointerId, x: e.clientX, y: e.clientY, hote: cible?.closest(SELECTEUR_HOTE_CALQUE) ?? null }
    }
    const surUp = (e: PointerEvent) => {
      if (!depart || e.pointerId !== depart.id) return
      const ferme = relacheFermeLeCalque({
        depart,
        arrivee: { x: e.clientX, y: e.clientY },
        hoteTouche: depart.hote,
        hotePropre,
      })
      depart = null
      if (ferme) setEtat(null)
    }
    const surCancel = () => { depart = null }
    const surTouche = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) setEtat(null) }

    document.addEventListener('pointerdown', surDown, true)
    document.addEventListener('pointerup', surUp, true)
    document.addEventListener('pointercancel', surCancel, true)
    if (!closeWatcherDisponible()) document.addEventListener('keydown', surTouche)
    return () => {
      document.removeEventListener('pointerdown', surDown, true)
      document.removeEventListener('pointerup', surUp, true)
      document.removeEventListener('pointercancel', surCancel, true)
      document.removeEventListener('keydown', surTouche)
    }
  }, [ouvert, zone])

  const valeur = useMemo<StatCalqueHoteValeur>(
    () => ({ etat, zone, basculer, ouvrir, fermer }),
    [etat, zone, basculer, ouvrir, fermer],
  )

  return {
    valeur,
    refZone,
    propsRacine: { [ATTR_HOTE_CALQUE]: '' } as Record<string, string>,
    // `undefined` : React n'émet alors AUCUN attribut, et `data-overlay-open:` ne matche plus.
    propsZone: { 'data-overlay-open': ouvert ? '' : undefined } as Record<string, string | undefined>,
  }
}

type StatCalqueHoteProps = React.HTMLAttributes<HTMLElement> & {
  children: React.ReactNode
  /** Élément racine : `section` pour garder la sémantique d'une section existante. */
  as?: 'div' | 'section'
  /**
   * La racine n'est PAS la zone : un descendant `<ZoneCalque>` le sera. Sans lui, aucun calque
   * ne s'ouvre (l'entonnoir retombe alors sur le popover épinglé, jamais mort).
   */
  zoneSeparee?: boolean
}

/**
 * Hôte d'une stat sans en-tête séparé (bandeau KPI, liste) ou, avec `zoneSeparee`, dont la
 * zone est un descendant `<ZoneCalque>` (carte titrée).
 * ⚠️ Sans `zoneSeparee`, il pose `relative` : un calque `absolute inset-0` exige un ancêtre
 * positionné.
 */
export function StatCalqueHote({ children, className, as = 'div', zoneSeparee = false, ...rest }: StatCalqueHoteProps) {
  const { valeur, refZone, propsRacine, propsZone } = useStatCalque()
  const Racine = as
  const zoneCtx = useMemo(() => ({ refZone, ouvert: valeur.etat !== null }), [refZone, valeur.etat])
  if (zoneSeparee) {
    return (
      <StatCalqueContexteInterne.Provider value={valeur}>
        <ZoneCalqueContexte.Provider value={zoneCtx}>
          <Racine {...rest} {...propsRacine} className={className}>
            {children}
          </Racine>
        </ZoneCalqueContexte.Provider>
      </StatCalqueContexteInterne.Provider>
    )
  }
  return (
    <StatCalqueContexteInterne.Provider value={valeur}>
      <Racine
        {...rest}
        {...propsRacine}
        {...propsZone}
        ref={refZone}
        className={`relative ${PLANCHER_CALQUE}${className ? ` ${className}` : ''}`}
      >
        {children}
      </Racine>
    </StatCalqueContexteInterne.Provider>
  )
}

/** La zone du calque d'un `StatCalqueHote zoneSeparee` : `relative`, plancher à l'ouverture. */
export function ZoneCalque({ children, className }: { children: React.ReactNode; className?: string }) {
  const ctx = useContext(ZoneCalqueContexte)
  return (
    <div
      ref={ctx?.refZone}
      data-overlay-open={ctx?.ouvert ? '' : undefined}
      className={`relative ${PLANCHER_CALQUE}${className ? ` ${className}` : ''}`}
    >
      {children}
    </div>
  )
}
