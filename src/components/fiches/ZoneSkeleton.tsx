// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * `ZoneSkeleton` — primitive de PRÉSENTATION pure du chargement des fiches
 * (story backlog-skeleton-iso-layout-fiches-perf, décisions D1/D2).
 *
 * Squelette « honnête par construction » : il itère la MÊME liste de slots que le
 * rendu réel (`ficheUnifiedSlots(context, visuConfig, ordre, rang)`) et émet, pour chaque slot,
 * un bloc `animate-pulse` dont la forme/hauteur dérive du `kind`. Comme le rendu et
 * le squelette lisent la même source de vérité, l'ordre des blocs préfigurés ne peut
 * pas diverger de l'ordre réel — pas de « saut d'ordre » à l'arrivée du contenu, même
 * si un admin réordonne les blocs (le monde `espece` de `layout_config`).
 *
 * INV-A (ligne de convergence D1) — primitive de présentation STRICTE :
 *   - props-down uniquement (`{ slots, className, data-testid }`) ;
 *   - `'use client'` ;
 *   - **n'importe AUCUN store** (`useAppStore` ni store factory 15-8). Si cette
 *     primitive importait un store, la convergence « un seul système de présentation »
 *     serait franchie. Test décisif conservé en revue + test unitaire structurel.
 *
 * INV-B — `data-testid` est forwardé sur le wrapper racine (verrouillé E2E :
 *   `data-testid="stats-skeleton"`, story fiabilisation-ci-e2e C1/T4).
 *
 * D2 — le squelette s'affiche AVANT la donnée et la config admin exacte : on le nourrit
 * avec `visuConfig` PAR DÉFAUT (constante côté appelant), **jamais avec un fetch DB**
 * (un squelette async serait lui-même une source de loading — refus ratifié).
 *
 * Réutilisable : la fiche TERRITOIRE l'adoptera en fast-follow (story
 * backlog-skeleton-iso-layout-territoire) — d'où l'emplacement partagé `components/fiches/`.
 */

import { REPARTITION_MAP_HEIGHT_CLASSES } from '@/lib/repartitionGeo'
import type { FicheRenderSlot } from '@/lib/visu/ficheVisibility'

export interface ZoneSkeletonProps {
  /** Slots du flux unifié (`ficheUnifiedSlots(context, visuConfig, ordre, rang)`). */
  slots: FicheRenderSlot[]
  className?: string
  /** Forwardé sur le wrapper racine (INV-B). */
  'data-testid'?: string
}

/**
 * Clés du duo demi-écran 16-10 (carte GBIF + galerie iNat). Quand elles sont
 * adjacentes dans les slots, le skeleton les rend côte à côte — miroir exact du
 * `FicheEnQuelquesMotsDuo` réel, ce qui élimine le CLS dû à la sous-estimation de
 * `min-h-32` (carte ~240-300 px, photo ~aspect-4/3).
 */
const DUO_KEY_SET = new Set(['fiche.repartitionMonde', 'fiche.galeriePhotos'])

/**
 * Table de réglage UNIQUE des hauteurs par `kind` (AC1 — « un seul point de
 * réglage »). Valeurs calibrées sur le rendu réel de la fiche taxon supra :
 *   - `analytics` : groupe insécable chipset + 2 charts (le plus haut) ;
 *   - `editorial` : carte titrée courte (Position taxo / À propos) ;
 *   - `especes`   : table « Espèces de ce taxon » (titre + lignes).
 * Les blocs composites (`analytics`, `especes`) portent en plus une structure interne
 * fidèle aux proportions ; la hauteur ci-dessous borne le bloc principal.
 * (Les slots duo `fiche.repartitionMonde` / `fiche.galeriePhotos` utilisent
 * `MediaSlotSkeleton` avec leurs propres hauteurs calibrées.)
 */
const SLOT_MIN_HEIGHT: Record<FicheRenderSlot['kind'], string> = {
  analytics: 'min-h-80',
  editorial: 'min-h-32',
  especes: 'min-h-64',
}

/** Skeleton d'un slot éditorial à contenu visuel haut (carte GBIF ou galerie photos). */
function MediaSlotSkeleton({ slotKey }: { slotKey: string }) {
  return (
    <div data-slot-kind="editorial" className="modern-card p-4 sm:p-6">
      <div className="h-5 w-40 bg-gray-200/60 rounded mb-3" />
      {slotKey === 'fiche.repartitionMonde' ? (
        <div className={`w-full bg-gray-100/60 rounded-xl ${REPARTITION_MAP_HEIGHT_CLASSES}`} />
      ) : (
        <div className="aspect-[4/3] w-full bg-gray-100/60 rounded-xl" />
      )}
    </div>
  )
}

/** Bloc squelette d'un slot, forme dérivée du `kind`. */
function SlotSkeleton({ kind }: { kind: FicheRenderSlot['kind'] }) {
  const minHeight = SLOT_MIN_HEIGHT[kind]

  if (kind === 'analytics') {
    // Groupe analytique : barre de chips (toggle) + grille de 2 charts.
    return (
      <div data-slot-kind="analytics" className={`flex flex-col gap-4 ${minHeight}`}>
        <div className="flex flex-wrap gap-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-8 w-28 bg-gray-100/60 rounded-full" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="modern-card h-72 bg-gray-100/60" />
          <div className="modern-card h-72 bg-gray-100/60" />
        </div>
      </div>
    )
  }

  if (kind === 'especes') {
    // Table descendante : titre + lignes.
    return (
      <div data-slot-kind="especes" className={`modern-card p-6 ${minHeight}`}>
        <div className="h-5 w-48 bg-gray-200/60 rounded mb-4" />
        <div className="flex flex-col gap-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-8 w-full bg-gray-100/60 rounded" />
          ))}
        </div>
      </div>
    )
  }

  // editorial standard (Position taxo / À propos — PAS les slots duo).
  return (
    <div data-slot-kind="editorial" className={`modern-card p-4 sm:p-6 ${minHeight}`}>
      <div className="h-5 w-40 bg-gray-200/60 rounded mb-3" />
      <div className="flex flex-col gap-2">
        <div className="h-4 w-full bg-gray-100/60 rounded" />
        <div className="h-4 w-5/6 bg-gray-100/60 rounded" />
      </div>
    </div>
  )
}

export default function ZoneSkeleton({
  slots,
  className,
  'data-testid': dataTestid,
}: ZoneSkeletonProps) {
  // Grouper les slots duo adjacents pour un rendu côte à côte (miroir FicheEnQuelquesMotsDuo).
  const groups: React.ReactNode[] = []
  let i = 0
  while (i < slots.length) {
    const slot = slots[i]
    const nextSlot = slots[i + 1]
    const slotKey = slot.kind === 'editorial' ? slot.key : undefined
    const nextSlotKey = nextSlot?.kind === 'editorial' ? nextSlot.key : undefined

    if (slotKey && DUO_KEY_SET.has(slotKey) && nextSlotKey && DUO_KEY_SET.has(nextSlotKey)) {
      // Duo complet : 2 halves côte à côte (miroir de la grille FicheEnQuelquesMotsDuo).
      groups.push(
        <div key={`duo-${slotKey}`} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <MediaSlotSkeleton slotKey={slotKey} />
          <MediaSlotSkeleton slotKey={nextSlotKey} />
        </div>,
      )
      i += 2
    } else if (slotKey && DUO_KEY_SET.has(slotKey)) {
      // Un seul half présent (l'autre masqué admin) → pleine largeur.
      groups.push(<MediaSlotSkeleton key={`editorial-${slotKey}`} slotKey={slotKey} />)
      i++
    } else {
      groups.push(
        <SlotSkeleton
          key={slot.kind === 'editorial' ? `editorial-${slotKey}` : `${slot.kind}-${i}`}
          kind={slot.kind}
        />,
      )
      i++
    }
  }

  return (
    <div
      className={`flex flex-col gap-6 animate-pulse${className ? ` ${className}` : ''}`}
      aria-hidden="true"
      // La visite guidée attend la fin d'un chargement déclaré (story `backlog-visites-13`,
      // `src/lib/visites/ciblePrete.ts`). Masqué aux lecteurs d'écran : rien ne leur est annoncé.
      aria-busy="true"
      data-testid={dataTestid}
    >
      {groups}
    </div>
  )
}
