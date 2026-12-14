// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React from 'react'
import type { HierarchySource, SupraCoord, NodeCoord } from './types'
import { isTableRepr, type RepresentationId } from '@/lib/representationsCatalog'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import TaxoTreeTable from './TaxoTreeTable'
import { REPRESENTATIONS_REGISTRY } from './representationsRegistry'

/**
 * Epic 23 — sélecteur/monteur des représentations de l'arbre du vivant (`/especes`). Depuis 23-3
 * il monte la représentation ACTIVE **par lookup d'id** (`repr`, résolu serveur → state container)
 * et non plus par un `children` hardcodé. Il fait exactement DEUX choses :
 *  1. rend la représentation active **visiblement** (`REPRESENTATIONS_REGISTRY[repr].component` pour
 *     les reprs contract-native ; le slot `children` pour le dendrogramme legacy `tree`, cf. repli
 *     documenté dans `TreeRepresentation.tsx`) ;
 *  2. monte la représentation **TABLE inconditionnellement** comme **a11y-backbone** — visible si
 *     `repr === 'table'`, sinon `.sr-only` (« le tableau EST la page » dans le flux SR/clavier).
 *
 * ⚠️ **Couture UNIQUE (INV-C, §P4)** : le backbone a11y est porté par CE seul host — PAS par la
 * config `representations_config` (la table N'EST PAS forcée dans `available[]`), PAS de
 * defense-in-depth (3 planchers synchrones = divergence muette). Même `available: ['tree']` (aucune
 * table activée par l'admin) ⇒ backbone table `role="tree"` toujours monté ici.
 *
 * ⚠️ **Zéro `switch(engine)` au rendu (INV-A)** : ajouter une repr = ajouter une entrée de registre,
 * PAS toucher ce host. Le SEUL cas particulier toléré = (a) la bascule visible/`.sr-only` de la
 * TABLE (couture a11y) et (b) le slot `children` du LEGACY `tree` (`if (repr === 'tree')`, confiné
 * au legacy — les reprs NEUVES 23-6→23-9 restent contract-native, montées par le registre sans
 * `if`). Test de robustesse : ajouter la 3ᵉ repr (SVG contract-native) doit se faire SANS re-toucher
 * ce fichier (elle tombe dans la branche `ContractNativeVisible`).
 *
 * ⚠️ **Aucun focusable sous `aria-hidden`** (WCAG 4.1.2) : la repr visible non-table est masquée de
 * l'AT (`aria-hidden`), la TABLE `.sr-only` reste **pleinement opérable au clavier**. Le seul
 * focusable du dendrogramme (bouton drill-back) porte `tabIndex={-1}` (cf. `TreeRepresentation`).
 *
 * ⚠️ **`.sr-only` = utilitaire Tailwind 4 built-in** (`position:absolute`/`clip`), **JAMAIS
 * `display:none`** (qui sortirait la table de l'arbre a11y). Vérifié : non redéfini en `globals.css`.
 *
 * ⚠️ **Story 26-12 — le split cadre 1 / cadre 2 est la MÊME couture (a), pas un 3ᵉ cas
 * particulier.** Quand `detailPanel` est fourni ET que la repr active est la TABLE, le slot de la
 * table devient la colonne gauche d'une grille à deux colonnes, la droite recevant la fiche taxon
 * inline. INV-A reste intact : **zéro `switch(engine)`** — la seule question posée reste
 * « est-ce le mode Tableau ? », déjà posée par (a), et elle l'est via `isTableRepr()`, **source
 * unique** du prédicat (l'autre call-site est `EspecesPageClient`, qui retire l'instance sidebar
 * du panneau « À propos » dans le même souffle — D7). Ajouter une 8ᵉ repr continue de se faire
 * SANS re-toucher ce fichier.
 *
 * ⚠️⚠️ **Un seul arbre JSX, la `className` seule varie — jamais deux branches concurrentes.** La
 * table survit aujourd'hui à toutes les bascules de repr parce qu'elle occupe TOUJOURS le même
 * slot. Un split écrit en ternaire sur deux arbres distincts la ferait **remonter** à chaque
 * changement de représentation ⇒ perte des nœuds dépliés et du `tabIndex` courant, **sans que
 * rien ne rougisse**. Le niveau `min-h-0 flex-1 h-full flex flex-col` ajouté sous le wrapper est
 * précisément ce qui rend le slot invariant ; `flex-1` est inerte en grid, `h-full` inerte en
 * flex-col — les deux cohabitent sans condition. (`TaxoTreeTable` porte `height:100%` inline : ce
 * niveau DOIT résoudre une hauteur, sinon l'arbre s'effondre à 0 px en mode Tableau.)
 */
export interface RepresentationHostProps {
  /** Représentation active (id résolu serveur → state container). Pilote quel composant est VISIBLE. */
  repr: RepresentationId
  /** Source hiérarchique injectée (contrat 23-1) — alimente la TABLE et les reprs contract-native. */
  source: HierarchySource
  /** Sélection cross-filter courante (IN) — dérivée du store par le container. */
  activeSelection: SupraCoord | null
  /** Cross-filter OUT — traduit par le container en écriture store name-based. */
  onFilterNode: (coord: SupraCoord | null) => void
  /** Navigation OUT (espèce) — câblé pour le contrat commun (jamais appelé par la table). */
  onNavigateSpecies: (cdRef: number) => void
  /** Hover OUT (highlight, PAS filtre) — optionnel. */
  onHover?: (coord: NodeCoord | null) => void
  /** Slot LEGACY du dendrogramme `tree` (`TreeRepresentation`, câblé par le container). Visible
   *  UNIQUEMENT si `repr === 'tree'` (repli documenté : le tree a des besoins hors contrat). */
  children: React.ReactNode
  /**
   * Story 26-12 — « cadre 2 » : fiche taxon inline rendue **à droite** de la table.
   *
   * ⚠️ Rendue **UNIQUEMENT en mode Tableau** (le vide qu'elle comble n'existe que là), et
   * **passée par le seul call-site DESKTOP** : le cadre est mesuré à ~1250 px, la card arbre
   * mobile en fait ~330 — un split y donnerait deux colonnes de 160 px. Le host mobile ne
   * reçoit donc jamais cette prop, et son panneau « À propos » sous l'arbre garde son rôle.
   * Absente ⇒ le wrapper de la table conserve EXACTEMENT ses classes historiques.
   */
  detailPanel?: React.ReactNode
}

export default function RepresentationHost({
  repr,
  source,
  activeSelection,
  onFilterNode,
  onNavigateSpecies,
  onHover,
  children,
  detailPanel,
}: RepresentationHostProps) {
  const prefersReducedMotion = usePrefersReducedMotion()
  // ⚠️ `isTableRepr()` et non `repr === 'table'` : source UNIQUE du prédicat (26-12, D3).
  const isTable = isTableRepr(repr)
  const isTree = repr === 'tree'
  // Split effectif : mode Tableau ET un cadre 2 fourni (donc call-site desktop uniquement).
  // ⚠️ `Boolean(...)` et non `!= null` : `false` est un `React.ReactNode` **valide**, et c'est
  // exactement ce que produit l'idiome `detailPanel={cond && <Cadre/>}` — celui-là même qu'on
  // écrit trois lignes plus bas dans `EspecesPageClient` pour la sidebar. Avec `!= null`, un
  // `false` ouvrait la grille à deux colonnes : table rabotée à 340 px et colonne droite VIDE
  // sur ~60 % de la largeur, sans que TypeScript ni aucun test ne bronche.
  const split = isTable && Boolean(detailPanel)

  // Props contract-native — passées à la TABLE et à toute repr montée par le registre.
  const representationProps = { source, activeSelection, onFilterNode, onNavigateSpecies, onHover }

  // Lookup du registre calculé AVANT tout narrowing : sinon TS réduit `repr` à `never` dans la
  // branche contract-native (v1 n'a que tree/table) — or cette branche DOIT compiler pour que la
  // 3ᵉ repr (SVG, 23-6) se monte sans re-toucher ce host (robustesse AC8).
  const ContractNative = REPRESENTATIONS_REGISTRY[repr].component

  // Repr VISIBLE non-table : le slot `children` (legacy `tree`) ou une repr contract-native
  // (futures SVG 23-6→23-9). Zéro `switch` moteur : le registre est la table de dispatch.
  let visibleRepr: React.ReactNode = null
  if (!isTable) {
    visibleRepr = isTree ? children : <ContractNative {...representationProps} />
  }

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* TABLE — montée INCONDITIONNELLEMENT (couture unique). VISIBLE si `repr === 'table'`,
          sinon `.sr-only` backbone a11y (pleinement opérable au clavier, invisible aux voyants). */}
      {/* ⚠️ `grid-rows-[minmax(0,1fr)]` est EXPLICITE exprès : une rangée implicite s'étire par
          défaut, mais ce défaut dépend d'`align-content` et se casserait au premier `items-start`
          qu'un futur diff ajouterait. La hauteur du cadre 2 ne repose pas sur une omission.
          ⚠️ `minmax(220px,340px)` et non les 440 px du croquis (revue navigateur 26-12, T7) : le
          croquis chiffrait un cadre 2 à ~1250 px, ce qui suppose un écran de ~2000 px. À 1280 px
          — alors la borne basse du desktop ; c'est 1024 px depuis la story 28-1.4, donc le cas
          est encore plus serré — 440 px de table laissaient au cadre 2 une colonne où le texte
          « À propos » tombait à ~130 px de large, illisible. L'arbre, lui, n'a jamais
          besoin de 440 px (5 niveaux × 16 px d'indentation + un nom). Les 100 px repris vont là
          où ils manquaient. */}
      <div
        className={
          isTable
            ? split
              ? 'flex-1 min-h-0 grid grid-cols-[minmax(220px,340px)_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] gap-3'
              : 'flex-1 min-h-0 flex flex-col'
            : 'sr-only'
        }
      >
        {/* Cadre 1 — NIVEAU AJOUTÉ, TOUJOURS présent : c'est lui qui rend le slot de la table
            invariant, donc son instance stable à travers les bascules de repr (cf. tête de
            fichier). `flex-1` inerte en grid, `h-full` inerte en flex-col. */}
        <div className="min-h-0 flex-1 h-full flex flex-col">
          {/* Affordance parlée — toujours SR-only (redondante à l'écran quand la table est visible). */}
          <p className="sr-only">
            Explorez l&apos;arbre du vivant sous forme de tableau hiérarchique navigable au clavier
            (flèches pour parcourir et déplier, Entrée pour filtrer, Maj+Entrée pour filtrer et
            explorer ce groupe dans l&apos;Empilement, le Rayonnement et la Couronne).
          </p>
          <TaxoTreeTable {...representationProps} />
        </div>

        {/* Cadre 2 — l'UNIQUE scroller à écrire pour ce split : le cadre 1 porte déjà le sien
            (`overflowY:'auto'` sur le `role="tree"` de `TaxoTreeTable`), et le panneau rendu
            ici est en `variant="cadre"` (donc sans scroller propre) — pas de double ascenseur. */}
        {/* ⚠️ `role="region"` + `aria-label` : AC-12l exige que le cadre 2 « expose une région
            nommée » — c'est du CONTENU RÉEL, pas une repr décorative sous `aria-hidden`. Sans
            rôle, il n'existe dans aucun rotor de landmarks et n'a aucun point d'entrée pour une
            AT. ⚠️ `tabIndex={0}` : ce div EST le scroller du cadre 2 ; une région défilante doit
            être atteignable au clavier (WCAG 2.1.1) — sans lui, tout contenu qui déborde reste
            hors de portée d'un utilisateur sans souris. C'est ici que le tabstop est légitime,
            et c'est pourquoi `PanneauDescription variant="cadre"` le lâche de son côté (il n'y
            scrolle plus rien). */}
        {split && (
          <div
            role="region"
            aria-label="Fiche du taxon sélectionné"
            tabIndex={0}
            className="min-h-0 h-full overflow-y-auto focus-visible:outline-2 focus-visible:outline-offset-2"
            data-testid="cadre-taxon-inline"
          >
            {detailPanel}
          </div>
        )}
      </div>

      {/* Repr VISIBLE non-table (dendrogramme legacy ou SVG contract-native) — masquée de l'AT :
          le backbone est la TABLE. Crossfade ~250ms au switch, gaté reduced-motion (§P6).

          ⚠️ Story 26-0 (D4/AC-0e) — `fade-in-opacity`, JAMAIS `fade-in-scale`. Ce wrapper est
          l'ancêtre direct des représentations à pan/zoom, qui mesurent leur viewport en layout
          (`usePanZoom`) et leur contenu en `clientWidth`. Une animation touchant `transform`
          ici rendait le viewport 10 % trop petit pendant le keyframe (`scale(0.9)`), d'où un
          fit à 0,846 au lieu de 0,94 — jamais recalculé, un `transform` ne relayoutant pas.
          Toute classe posée ici doit n'animer que des propriétés SANS effet sur la géométrie.

          Ce n'est PAS redondant avec le passage du viewport en `clientWidth` : le fit est
          immunisé, mais les 3 `getBoundingClientRect()` conservés du pan/zoom (`frameNodeElement`,
          `onWheel`, `getViewportRect`) restent des conversions ÉCRAN, faussées par un ancêtre
          scalé ⇒ ancrage du zoom molette et tooltips décalés pendant le keyframe. */}
      {!isTable && (
        <div
          key={repr}
          aria-hidden="true"
          className={`flex-1 min-h-0 ${prefersReducedMotion ? '' : 'fade-in-opacity'}`}
        >
          {visibleRepr}
        </div>
      )}
    </div>
  )
}
