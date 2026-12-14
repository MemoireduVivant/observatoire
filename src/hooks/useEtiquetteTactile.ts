// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * AU DOIGT, UN GRAPHIQUE MONTRE AVANT D'AGIR (story backlog-smartphone-10, D1 à D6).
 *
 * Le crochet qu'une présentation appelle pour que son premier toucher ouvre une étiquette au lieu
 * de filtrer. Il lit le GESTE (R-1, `src/lib/responsive/geste.ts`), jamais la largeur :
 *
 * - **doigt**   : le clic Nivo ouvre l'étiquette (bandeau), le filtre attend son bouton ;
 * - **souris**  : le clic filtre directement, comme avant, à toute largeur ;
 * - **clavier** (clic sans `pointerdown`) : filtre direct, comme avant.
 *
 * ⚠️ D2 : **le geste se lit au `pointerdown`, en phase de capture, sur la racine** de la
 * présentation : Nivo passe à son `onClick` le nœud et un événement souris, dont on ne suppose
 * pas qu'il porte `pointerType` (Safari iOS compris).
 *
 * ⛔ La présentation n'importe toujours AUCUN store de filtres (D3) : l'étiquette est un état
 * d'interface ; le bouton rejoue le `onSelect` reçu, que le conteneur traduit comme au clic.
 */
import { useCallback, useEffect, useId, useRef } from 'react'
import type React from 'react'
import { gesteDe, useDernierGeste, type Geste } from '@/lib/responsive/geste'
import { actionDeGeste, ATTR_RACINE_ETIQUETTE } from '@/lib/responsive/etiquetteTactile'
import { useDimensionEstMultiple } from '@/contexts/MultipliciteFiltreContext'
import type { ChartSelection } from '@/components/dashboards/presentation/types'
import { ouvreurEntonnoirDeLaStat } from '@/components/visu/entonnoirDeLaStat'
import { useEtiquetteTactileStore, type ActionEtiquette, type Etiquette } from '@/store/etiquetteTactileStore'

// Le marqueur de racine vit dans le module pur : le bandeau le lit sans importer ce crochet (ni,
// par lui, le contexte de multiplicité, que le rendu serveur du layout ne sait pas évaluer).
export { ATTR_RACINE_ETIQUETTE, SELECTEUR_RACINE_ETIQUETTE } from '@/lib/responsive/etiquetteTactile'

type Valeur = string | number
type Courant = Valeur | Valeur[] | null | undefined

export interface SelectionTactile {
  /** Le geste neutre que le clic souris émet aujourd'hui. */
  sel: ChartSelection
  /** Ce que lit le visiteur (« Mai » pour `5`). Défaut : la valeur. */
  libelle?: string
  /** Les props de l'infobulle, sans `actions`. */
  contenu: Etiquette['contenu']
  /** Le `onSelect` reçu par la présentation : appelé tel quel (souris) ou par le bouton (doigt). */
  onSelect: (sel: ChartSelection) => void
}

/**
 * Le geste d'un graphique dont l'action n'est pas un `onSelect` neutre (story backlog-smartphone-11,
 * D3, D5, D6, D8) : graphique territoire branché sur le store, action à deux dimensions, action qui
 * retire, barre qui navigue. Le libellé est écrit par l'appelant ; `direct` est le corps EXACT du
 * clic souris, déplacé dans une fonction (jamais un filtre écrit à côté).
 */
export interface GesteTactile {
  /** Identifie l'élément touché dans ce graphique : re-toucher le même ferme (P3-2), halo. */
  valeur: string | number
  /** Les props de l'infobulle, sans `actions`. */
  contenu: Etiquette['contenu']
  /** Le bouton, qui rejoue `direct`. `null` : la valeur est déjà filtrée (« Déjà filtré »). */
  action: ActionEtiquette | null
  /** Le clic souris, appelé tel quel hors du doigt. */
  direct: () => void
  /** Étiquette d'information seule : ni bouton, ni « Déjà filtré » (l'élément n'a rien à filtrer). */
  lecture?: boolean
}

/**
 * @param courant le filtre courant de la dimension (celui que la présentation reçoit pour son
 *   surlignage). Quand il change, l'étiquette de ce graphique se ferme : son bouton mentirait.
 */
export function useEtiquetteTactile(courant: Courant) {
  const instance = useId()
  const geste = useDernierGeste()
  // Le monde décide si le clic empile (territoire : `MULTI_FILTERS` ; fiche : axes du registre).
  const estMultiple = useDimensionEstMultiple()
  // Le geste du dernier pointeur vu sur la racine, pour le tooltip (D6). Distinct de `geste`, qui
  // se consomme au clic : le tooltip, lui, se rend au survol, sans clic.
  const dernierPointeur = useRef<Geste>('souris')
  const ancre = useRef<{ x: number; y: number } | null>(null)
  const racine = useRef<HTMLDivElement | null>(null)
  // Le clic courant a-t-il touché un élément ? Sinon (fond du graphique), on ferme l'étiquette.
  const elementTouche = useRef(false)

  const ouvrir = useEtiquetteTactileStore((s) => s.ouvrir)
  const fermer = useEtiquetteTactileStore((s) => s.fermer)
  const fermerSi = useEtiquetteTactileStore((s) => s.fermerSi)
  const valeurEtiquetee = useEtiquetteTactileStore((s) =>
    s.ouverte?.instance === instance ? s.ouverte.valeur : null,
  )

  // Démontage, ou filtre courant changé (« Ajouter » deviendrait faux) : l'étiquette se ferme.
  const empreinteCourant = JSON.stringify(courant ?? null)
  useEffect(() => () => fermerSi(instance), [empreinteCourant, fermerSi, instance])

  const racineProps = {
    ref: racine,
    [ATTR_RACINE_ETIQUETTE]: '',
    onPointerDownCapture: (e: React.PointerEvent) => {
      geste.onPointerDown(e)
      dernierPointeur.current = gesteDe(e.pointerType)
      ancre.current = { x: e.clientX, y: e.clientY }
    },
    // Un retour à la souris (portable tactile) rend l'infobulle au survol sans attendre un clic.
    onPointerMoveCapture: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse') dernierPointeur.current = 'souris'
    },
    onClickCapture: () => {
      elementTouche.current = false
    },
    // Phase de bulle : le `onClick` Nivo de l'élément est déjà passé. Rien touché ⇒ fond du
    // graphique ⇒ « tap ailleurs » (AC5), géré ici car le bandeau ignore les racines d'étiquette.
    onClick: () => {
      if (!elementTouche.current) fermer()
    },
  }

  /**
   * Doigt : rendre `null` à la place de l'infobulle Nivo (D6), le bandeau la remplace. Seulement
   * si le graphique est filtrable : sans `onClick`, aucun bandeau ne s'ouvrirait et la valeur
   * deviendrait illisible.
   */
  const auDoigt = useCallback((filtrable = true) => filtrable && dernierPointeur.current === 'doigt', [])

  /** Forme générale : à appeler depuis le `onClick` d'un élément, à la place du clic souris. */
  const surGeste = ({ valeur, contenu, action, direct, lecture = false }: GesteTactile) => {
    elementTouche.current = true
    if (geste.consommer() !== 'doigt') {
      direct()
      return
    }
    ouvrir({
      cle: `${instance}|${String(valeur)}`,
      instance,
      valeur,
      contenu,
      action: lecture ? null : action,
      voirFiltres: action || lecture ? null : ouvreurEntonnoirDeLaStat(racine.current),
      lecture,
      ancre: ancre.current,
    })
  }

  /** Forme de la famille 1 : à appeler depuis le `onClick` Nivo, à la place de `onSelect(sel)`. */
  const surSelection = ({ sel, libelle, contenu, onSelect }: SelectionTactile) => {
    surGeste({
      valeur: sel.value ?? '',
      contenu,
      action: sel.value === null
        ? null
        : actionDeGeste({
            valeur: sel.value,
            libelle,
            courant,
            multiple: estMultiple(sel.dim),
            rejouer: () => onSelect(sel),
          }),
      direct: () => onSelect(sel),
    })
  }

  return { racineProps, auDoigt, surSelection, surGeste, valeurEtiquetee }
}
