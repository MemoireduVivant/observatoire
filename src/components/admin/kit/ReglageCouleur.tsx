// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useId, useState, type ReactNode } from 'react'
import { BadgeLisibilite, type RoleLisibilite } from '../BadgeLisibilite'
import { TEINTE_SECONDAIRE } from './teintes'

/** Hex à 6 chiffres : la seule forme que `themeSchema` accepte à l'écriture. */
const HEX6 = /^#[0-9a-fA-F]{6}$/

export interface ReglageCouleurProps {
  /** Nom du réglage, repris dans le nom accessible du sélecteur et du champ hex. */
  libelle: string
  /** Valeur du brouillon ; `undefined` : champ absent, le défaut s'applique. */
  valeur: string | undefined
  /**
   * Défaut du jeton en hex, montré quand le champ est absent : `defautHex` de la table
   * `COULEURS_INTERFACE` (le défaut de `@theme`, ou son équivalent hex s'il est en `oklch`). Pour un
   * jeton qui suit une encre (le sommaire, story backlog-sommaire-3b), le défaut VIVANT : l'encre
   * calculée sur le brouillon (`couleursSommaire`), qui suit l'accent et le primaire en cours de réglage.
   */
  defaut: string
  /** Une couleur choisie, toujours un hex à 6 chiffres en minuscules. */
  onChange: (couleur: string) => void
  /**
   * « Rétablir la couleur par défaut » : retire le champ du thème. Absent : pas de bouton (une
   * couleur qui n'a pas de défaut, « Autre couleur » des couleurs fixées de l'arbre, story
   * backlog-arbre-couleurs-7).
   */
  onRetablir?: () => void
  /** Rendu sous le réglage (avertissement propre à la couleur). */
  note?: ReactNode
  /**
   * Badge de lisibilité de la couleur affichée (story backlog-admin-21), selon ce qu'elle peint ;
   * le sélecteur et le champ hex le citent dans leur `aria-describedby`. Absent : aucun badge.
   */
  lisibilite?: RoleLisibilite
  /**
   * Fond sur lequel le badge mesure la couleur ; défaut : le fond des cards de l'admin. Story 34 : le
   * fond du site public ; story backlog-sommaire-3b : la pire surface du panneau du sommaire.
   */
  fondLisibilite?: string
}

/**
 * Réglage d'une couleur d'interface (lot des stories backlog-admin-20, 18, 19, 34) : sélecteur, champ
 * hex et « Rétablir la couleur par défaut ».
 *
 * ⛔ « Rétablir » RETIRE le champ (`onRetablir`), il n'écrit jamais le défaut : une valeur par
 * défaut écrite en base figerait la couleur du jour, et le tenant ne suivrait plus un changement
 * du défaut du produit. Sans aperçu propre : l'aperçu est celui de la page (`ApercuCouleurs`).
 */
export function ReglageCouleur({
  libelle,
  valeur,
  defaut,
  onChange,
  onRetablir,
  note,
  lisibilite,
  fondLisibilite,
}: ReglageCouleurProps) {
  const affichee = valeur ?? defaut
  const idBadge = `${useId()}-lisibilite`
  const decrit = lisibilite ? idBadge : undefined
  // Saisie du champ hex en cours : une valeur incomplète n'est jamais écrite dans le brouillon.
  const [saisie, setSaisie] = useState(affichee)
  useEffect(() => setSaisie(affichee), [affichee])
  const saisieValide = HEX6.test(saisie)

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="color"
          aria-label={`${libelle} : sélecteur`}
          aria-describedby={decrit}
          value={affichee}
          onChange={(e) => onChange(e.target.value.toLowerCase())}
          className="w-12 h-10 rounded cursor-pointer bg-transparent border border-white/20"
        />
        <input
          type="text"
          aria-label={`${libelle} : code hexadécimal`}
          aria-describedby={decrit}
          value={saisie}
          maxLength={7}
          spellCheck={false}
          aria-invalid={saisieValide ? undefined : true}
          onChange={(e) => {
            const v = e.target.value.trim()
            setSaisie(v)
            if (HEX6.test(v)) onChange(v.toLowerCase())
          }}
          onBlur={() => setSaisie(affichee)}
          className="w-24 rounded border border-black/15 bg-white px-2 py-1 font-mono text-xs text-(--admin-text)"
        />
        {onRetablir && (
          <button
            type="button"
            onClick={onRetablir}
            disabled={valeur === undefined}
            className={`text-xs underline underline-offset-2 disabled:no-underline disabled:cursor-default ${TEINTE_SECONDAIRE}`}
          >
            Rétablir la couleur par défaut
          </button>
        )}
      </div>
      {lisibilite && <BadgeLisibilite id={idBadge} couleur={affichee} role={lisibilite} fond={fondLisibilite} />}
      {note}
    </div>
  )
}
