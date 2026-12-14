// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LES CHIFFRES CLÉS COMPACTS DU BANDEAU LATÉRAL (story `backlog-bandeau-8`, D-S36, D8-2 à D8-5).
 * Quatre chiffres en deux rangées (« 121 Espèces · 28 Menacées », puis « 672 Obs. · 08/26 Dernière
 * obs. »), pour les trois hôtes : territoire, fiche espèce, fiche taxon. Chaque chiffre est centré
 * dans sa cellule, valeur et libellé l'un sur l'autre. ⚠️ La cellule garde toute sa demi-largeur
 * (le bouton est `w-full`, jamais `justify-items-center` sur la grille) : l'E2E de bandeau-8 mesure
 * la marge entre le contenu et la cellule, qu'une cellule réduite à son contenu rendrait nulle.
 *
 * ⚠️ **Le libellé est SOUS la valeur, pas à côté** (repli (2) de D8-5, mesuré en T0 à 1024 px). La
 * cellule fait 135 px (130 avec une barre de défilement classique) ; « 08/26 Dernière obs. » sur une
 * ligne en demande 144 en `text-base`, 138 en `text-sm`, et « 1998–2025 Période » 155 et 143 : le
 * repli (1), la valeur en `text-sm`, ne suffisait pas. Empilés, le plus large (« 1998–2025 ») fait
 * 103 px. ⛔ Ne pas remettre le libellé à côté « parce que ça tient » sur un territoire : la plage
 * d'années des fiches ne tiendrait pas, et une cellule qui passe à la ligne ne fait aucun bruit.
 *
 * ⚠️ **Ce composant ne calcule rien** (D8-11). Chaque hôte lui passe les quatre chiffres qu'il
 * affiche déjà, au format court (`chiffreCourt`, `dateCourte`, `periodeCourte`), avec leurs
 * libellés. La carte d'aujourd'hui (`KpiCard`) reste la seule carte de chiffre clé : ceci n'en est
 * pas une copie, c'est une autre présentation des mêmes valeurs, dans 260 px.
 *
 * ## Quand il se voit
 *
 * `hidden @max-md/bandeau:grid` : visible dans le conteneur nommé `bandeau` (le défileur du bandeau
 * latéral, `MiseEnPageLaterale`, à partir de 1024 px) quand il fait moins de 28rem, invisible
 * partout ailleurs. L'hôte ne le monte que sous `dansLeBandeauLateral` : sans la prop, il n'est pas
 * dans le DOM du tout. ⛔ Jamais une requête de conteneur anonyme ici (`@md:`) : elle viserait
 * l'ancêtre conteneur le plus proche, et une carte devenue conteneur la capterait en silence.
 *
 * ## Chaque cellule est une infobulle bascule (D8-4, patron `EtiquetteDiffusion`)
 *
 * - Nom accessible : la phrase « {libellé complet} : {valeur exacte} ({précision}) », en `sr-only`
 *   dans le bouton ; la valeur et le libellé courts sont `aria-hidden` (règle de `backlog-bandeau-2` :
 *   jamais `aria-label` sur un `<span>`).
 * - Ouverture selon le GESTE lu au `pointerdown` : survol à la souris (le clic n'épingle rien),
 *   toucher au doigt (un second toucher ferme), Entrée ou Espace au clavier. Échap ferme, même sans
 *   le focus (WCAG 1.4.13) ; la perte de focus ferme la bulle épinglée.
 * - Pas d'`aria-describedby` vers la bulle : elle répète le nom, qui serait lu deux fois.
 * - Une seule bulle à la fois : celle du survol prime sur celle épinglée.
 *
 * ⚠️ **La bulle s'ancre à la GRILLE, pas à la cellule.** La grille est `relative`, la cellule ne
 * l'est pas : la bulle, descendante de la cellule dans le DOM (le survol passe de l'une à l'autre
 * sans fermer), se pose sous toute la largeur de la grille. Ancrée à une cellule de droite, une
 * bulle de 200 px déborderait du défileur, qui la rognerait (`overflow-x: hidden`).
 * ⚠️ **Elle n'est jamais recouverte par le cadre suivant.** Chaque `.modern-card` est un contexte
 * d'empilement (`z-index: 1`, 5 au survol seulement) : la carte suivante peindrait par-dessus ce qui
 * déborde de celle-ci, au clavier et au doigt. L'hôte pose donc `has-[[data-bulle-chiffre]]:z-10`
 * sur sa carte (`CLASSE_CARTE_COMPACTE`), qui monte tant qu'une bulle est ouverte. ⚠️ Avec
 * `transition-none` : `.modern-card` anime TOUT (`transition: all 0.4s`), z-index compris, et la bulle
 * ouverte au clavier passait 0,4 s sous l'encart suivant (mesuré en E2E, AC5).
 */
import { useEffect, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { ChiffreAffiche } from '@/utils/formatters'
import { gesteDe, useDernierGeste } from '@/lib/responsive/geste'

export interface EntreeChiffreCompact {
  valeur: ChiffreAffiche
  libelleCourt: string
  libelleComplet: string
  /** Le sous-libellé de la carte d'aujourd'hui (« 23% des espèces »), lu dans l'infobulle seulement. */
  precision?: string | null
}

/**
 * Classes de la carte hôte, sous la prop `dansLeBandeauLateral` seulement : rembourrage ramené à
 * 12 px dans le bandeau latéral (D8-5), et la carte monte au-dessus du cadre suivant tant qu'une
 * bulle est ouverte. Littéraux complets : Tailwind ne génère que ce qu'il lit tel quel.
 */
export const CLASSE_CARTE_COMPACTE = '@max-md/bandeau:p-3 has-[[data-bulle-chiffre]]:z-10 has-[[data-bulle-chiffre]]:transition-none'

/** Enveloppe de la forme d'aujourd'hui, sous la prop : masquée dans le bandeau latéral. */
export const CLASSE_FORME_COMPLETE = '@max-md/bandeau:hidden'

/** La phrase d'une cellule : son nom accessible et le texte de sa bulle. */
export function phraseChiffre({ valeur, libelleComplet, precision }: EntreeChiffreCompact): string {
  return `${libelleComplet} : ${valeur.exact}${precision ? ` (${precision})` : ''}`
}

export function ChiffresCompacts({ entrees }: { entrees: ReadonlyArray<EntreeChiffreCompact> }) {
  const [survol, setSurvol] = useState<number | null>(null)
  const [epinglee, setEpinglee] = useState<number | null>(null)
  const geste = useDernierGeste()
  const ouverte = survol ?? epinglee

  // Échap sans le focus : une bulle ouverte au survol doit pouvoir disparaître sans bouger la souris.
  useEffect(() => {
    if (ouverte === null) return
    const surTouche = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setSurvol(null)
      setEpinglee(null)
    }
    document.addEventListener('keydown', surTouche)
    return () => document.removeEventListener('keydown', surTouche)
  }, [ouverte])

  const basculer = (i: number) => {
    // Souris : le survol a déjà ouvert la bulle, le clic ne l'épingle pas. Doigt ou clavier
    // (`null` : aucun pointeur avant le clic) : bascule.
    if (geste.consommer() === 'souris') return
    setEpinglee((e) => (e === i ? null : i))
  }
  const clavier = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    setSurvol(null)
    setEpinglee(null)
  }
  const entrer = (i: number) => (e: PointerEvent) => {
    if (gesteDe(e.pointerType) !== 'souris') return
    setSurvol(i)
    setEpinglee((p) => (p === i ? p : null))
  }
  const sortir = (i: number) => (e: PointerEvent) => {
    if (gesteDe(e.pointerType) === 'souris') setSurvol((s) => (s === i ? null : s))
  }

  return (
    <div data-kpi-compact className="relative hidden @max-md/bandeau:grid grid-cols-2 gap-x-2 gap-y-1">
      {entrees.map((entree, i) => {
        const phrase = phraseChiffre(entree)
        return (
          <div key={entree.libelleComplet} className="min-w-0" onPointerEnter={entrer(i)} onPointerLeave={sortir(i)}>
            <button
              type="button"
              onPointerDown={geste.onPointerDown}
              onClick={() => basculer(i)}
              onKeyDown={clavier}
              onBlur={() => setEpinglee((e) => (e === i ? null : e))}
              aria-expanded={ouverte === i}
              className="flex w-full flex-col items-center rounded-md px-1 py-0.5 text-center cursor-help focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-(--color-primary-light)"
            >
              <span aria-hidden="true" className="text-base font-bold tabular-nums whitespace-nowrap text-gradient">
                {entree.valeur.court}
              </span>
              <span aria-hidden="true" className="text-xs font-semibold whitespace-nowrap" style={{ color: 'var(--color-accent-ink-site)' }}>
                {entree.libelleCourt}
              </span>
              <span className="sr-only">{phrase}</span>
            </button>
            {ouverte === i && (
              // `pt-1` plutôt qu'une marge : la souris passe de la cellule à la bulle sans quitter la cellule.
              <span role="tooltip" className="absolute inset-x-0 top-full z-20 pt-1">
                <span
                  data-bulle-chiffre
                  className="block rounded-lg bg-(--color-accent) px-3 py-2 text-xs font-normal text-(--color-on-accent) shadow-lg ring-1 ring-black/10"
                >
                  {phrase}
                </span>
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}
