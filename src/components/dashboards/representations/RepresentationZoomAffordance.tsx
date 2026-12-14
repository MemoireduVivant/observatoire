// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useCallback, useMemo, useState } from 'react'
import type { PanZoomControls } from '@/components/dashboards/PanZoomViewport'
import { hasZoomIndicator, type RepresentationId } from '@/lib/representationsCatalog'
import RepresentationZoomCluster, { PanZoomZoomProbe } from './RepresentationZoomCluster'

/**
 * Story `backlog-pilule-zoom-encre-et-parite-zoomables` (D5) — **le facteur commun de la pilule de
 * zoom** : l'état, la sonde et le cluster, définis à UN SEUL endroit, pour les CINQ représentations
 * qui montent un `PanZoomViewport`.
 *
 * Avant lui, le patron vivait recopié dans trois fichiers (`useState` + `handleResetView` + sonde +
 * cluster) et **manquait** dans les deux autres — c'est précisément le fait n°1 de la story. Ce qui
 * est recopié cinq fois s'oublie une sixième.
 *
 * ## ⭐ Pourquoi un render-prop, et pas un composant plat ni un hook
 *
 * La pilule a **deux points de montage différents, et c'est irréductible** :
 * - la **sonde** doit vivre **DANS** le `PanZoomViewport` (elle lit `PanZoomZoomContext`) ;
 * - le **cluster** doit vivre **HORS** du viewport (sinon il serait pané et zoomé avec le dessin).
 *
 * Un composant plat ne peut pas rendre à deux endroits. Un hook (`const {probe, cluster} = …`) le
 * pourrait, mais laisse l'appelant **oublier de rendre le cluster** — l'oubli exact que cette story
 * répare, réintroduit un cran plus bas. Le render-prop **donne** la sonde à l'appelant et rend le
 * cluster lui-même : monter l'un sans l'autre devient impossible.
 *
 * ⚠️ **Ce composant factorise le RENDU, jamais la CONNAISSANCE.** Il est monté par chaque repr autour
 * de SON viewport — jamais remonté vers `RepresentationHost`. C'est ce qui le distingue de l'option
 * écartée en D1 : l'hôte ne peut pas *deviner* qu'une repr zoome, il constate seulement qu'elle
 * s'est enregistrée ou non — *« une repr qui n'enregistre pas ses contrôles est exactement aussi
 * silencieuse qu'une repr qui ne rend pas le cluster »*. Le registre déclare, le test vérifie,
 * l'hôte reste ignorant du pan/zoom.
 *
 * ⛔ **`PanZoomViewport.tsx` / `usePanZoom.ts` / `panZoomMath.ts` : aucune ligne.** Tout ce dont ce
 * composant a besoin était déjà publié (`controlsRef.reset()`, `PanZoomZoomContext`).
 */
export interface RepresentationZoomAffordanceProps {
  /**
   * L'id de la repr — **la seule source du `showLevel`** (`hasZoomIndicator`, catalogue pur).
   *
   * ⚠️ Jamais un booléen passé au call-site : la question « le `×N` de cette repr est-il honnête ? »
   * est une propriété de la REPRÉSENTATION, tranchée une fois au catalogue. Un booléen local
   * autoriserait deux réponses différentes pour la même repr, sans que rien ne rougisse.
   */
  repr: RepresentationId
  /** La ref déjà passée au `PanZoomViewport` — c'est elle qui porte `reset()`. */
  controlsRef: React.RefObject<PanZoomControls | null>
  /** Reçoit la sonde à placer DANS le viewport, rend le viewport (et ce qu'il y a autour). */
  children: (probe: React.ReactNode) => React.ReactNode
}

export default function RepresentationZoomAffordance({
  repr,
  controlsRef,
  children,
}: RepresentationZoomAffordanceProps) {
  const [zoom, setZoom] = useState<number | null>(null)
  // `controlsRef` est une ref : son identité est stable, la callback ne se recrée jamais.
  const handleReset = useCallback(() => controlsRef.current?.reset(), [controlsRef])

  // ⛔ **Les deux `useMemo` ci-dessous ne sont PAS une micro-optimisation — ils rendent au
  // `PanZoomViewport` le bail-out sur lequel il compte explicitement** (cf. son en-tête : *« `children`
  // est passé en prop, donc référentiellement stable tant que le parent ne re-render pas […] ne
  // re-render PAS le contenu Nivo pendant le zoom »*).
  //
  // Ce composant a déplacé l'état `zoom` DANS LE PARENT du viewport. Sans mémo, chaque publication de
  // la sonde (un cran de molette) recrée l'élément `<PanZoomViewport>` et tout son sous-arbre : le
  // dessin entier se réconcilie **par cran**. Mesuré en harnais : 5 crans ⇒ 5 rendus du chart, contre
  // 0 avant cette story. Invisible aux tests (c'est du jank, pas une erreur) et le coût tombe sur les
  // deux reprs les plus lourdes — l'Arbre (plusieurs milliers de nœuds) et la Couronne — qui n'avaient
  // AUCUN état de zoom auparavant. Les trois autres portaient déjà leur `useState` en interne.
  //
  // `children` est recréé par le parent à chaque rendu du parent — mais le parent ne re-render pas
  // quand `zoom` change (l'état vit ici) : l'identité tient donc exactement sur la fenêtre qui compte.
  const probe = useMemo(() => <PanZoomZoomProbe onZoom={setZoom} />, [])
  const vue = useMemo(() => children(probe), [children, probe])

  return (
    <>
      {vue}
      {/* Rendu APRÈS le viewport, donc hors de son `transform` : le chrome garde une taille
          constante et ne se déplace pas avec le dessin. */}
      <RepresentationZoomCluster zoom={zoom} onReset={handleReset} showLevel={hasZoomIndicator(repr)} />
    </>
  )
}
