// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LE CONTENU DU MENU D'ACTIONS D'UNE STAT, écrit une fois (story backlog-smartphone-8, T4).
 *
 * Rendu par `ChartExportButton` à deux endroits : la liste déroulante d'ordinateur (variante
 * `liste`, classes STRICTEMENT celles d'avant la story : aucun pixel ne bouge au-delà de 1024,
 * P7-2) et le calque Actions sous 1024 (variante `calque` : lignes de 44 px, encre du thème sur
 * fond clair, D8-6).
 *
 * La PRÉSENCE d'un callback est la seule porte d'une ligne (zéro option morte) : l'appelant ne
 * passe que ce qui est activé ET disponible. `onInfos` n'est rendu qu'en variante `calque`, où
 * « Infos » n'a pas sa place dans la liste d'ordinateur (il y est le bouton principal).
 */
import React from 'react'
import { Download, Info, Maximize2, Table2, FileDown, Code, type LucideIcon } from 'lucide-react'

export interface ActionsMenuListProps {
  variante: 'liste' | 'calque'
  onInfos?: () => void
  onPleinEcran?: () => void
  onTableau?: () => void
  onPng?: () => void
  onDonnees?: () => void
  onEmbed?: () => void
}

const LIGNE: Record<ActionsMenuListProps['variante'], string> = {
  liste: 'w-full text-left px-3 py-2 text-xs text-(--color-on-accent) hover:bg-white/10 transition-colors flex items-center gap-2',
  calque: 'flex min-h-11 w-full items-center gap-3 px-4 text-left text-sm font-medium transition-colors hover:bg-black/5 focus-visible:outline-2 focus-visible:-outline-offset-2',
}
const SEPARATEUR: Record<ActionsMenuListProps['variante'], string> = {
  liste: 'border-t border-white/20',
  calque: 'border-t border-black/10',
}
const ICONE: Record<ActionsMenuListProps['variante'], string> = {
  liste: 'w-3 h-3',
  calque: 'w-4 h-4 shrink-0',
}

export default function ActionsMenuList({ variante, onInfos, onPleinEcran, onTableau, onPng, onDonnees, onEmbed }: ActionsMenuListProps) {
  const ligne = (Icone: LucideIcon, libelle: string, onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      className={LIGNE[variante]}
      style={variante === 'calque' ? { color: 'var(--color-accent-ink-site)' } : undefined}
    >
      <Icone className={ICONE[variante]} aria-hidden={variante === 'calque' ? true : undefined} />
      {libelle}
    </button>
  )
  const infos = variante === 'calque' ? onInfos : undefined
  const blocVues = !!(infos || onPleinEcran || onTableau)

  return (
    <>
      {infos && ligne(Info, 'Infos', infos)}
      {onPleinEcran && ligne(Maximize2, 'Plein écran', onPleinEcran)}
      {onTableau && ligne(Table2, 'Vue tableau', onTableau)}
      {blocVues && (onPng || onDonnees) && <div className={SEPARATEUR[variante]} />}
      {onPng && ligne(Download, 'PNG', onPng)}
      {onDonnees && ligne(FileDown, 'Exporter les données', onDonnees)}
      {onEmbed && (
        <>
          {/* Séparateur historique : toujours au-dessus de l'embed, même seul (DOM d'avant). */}
          <div className={SEPARATEUR[variante]} />
          {ligne(Code, 'Code embed', onEmbed)}
        </>
      )}
    </>
  )
}
