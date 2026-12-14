// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import type { KeyboardEvent, ReactNode } from 'react'
import { ChargementProvider } from '@/components/ChargementProvider'
import { Spinner } from '@/components/ui/Spinner'
import { TEINTE_SECONDAIRE } from '@/components/admin/kit/teintes'
import {
  ETATS_ORBE,
  TAILLE_ORBE_FICHE,
  type EtatOrbe,
  type StyleChargement,
  type TeinteChargement,
} from '@/lib/chargement/etatsOrbe'
import type { ReglageChargement } from '@/lib/chargement/reglage'

/**
 * Les trois réglages du chargement (story `backlog-chargement-orbes`, AC7) : forme, animation de
 * l'orbe, couleurs. Chacun est un radiogroup (motif WAI-ARIA du dépôt, celui de
 * `ReglageTexteSurAccent` : roving tabindex, flèches qui déplacent le focus ET la sélection, en
 * boucle), illustré par le vrai `<Spinner>` peint avec le BROUILLON (`ChargementProvider` posé ici,
 * même noyau que le layout).
 *
 * « Rétablir le réglage par défaut » RETIRE le champ, il n'écrit jamais le défaut (patron de
 * `ReglageCouleur`).
 */

export interface Option<T extends string> {
  valeur: T
  libelle: string
  illustration?: ReactNode
  /** Phrase d'aide sous le libellé (story `backlog-arbre-couleurs-3`). */
  aide?: string
}

/** Exporté pour le réglage de l'arbre du vivant (`ReglageArbreCouleurs`), même motif WAI-ARIA. */
export function GroupeRadio<T extends string>({
  options,
  choix,
  onChoisir,
  idTitre,
  testId,
}: {
  options: readonly Option<T>[]
  choix: T
  onChoisir: (v: T) => void
  idTitre: string
  testId: string
}) {
  const valeurs = options.map((o) => o.valeur)
  const fleche = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(e.key)) return
    e.preventDefault()
    const delta = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1
    const j = (valeurs.indexOf(choix) + delta + valeurs.length) % valeurs.length
    e.currentTarget.closest('[role="radiogroup"]')?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[j]?.focus()
    onChoisir(valeurs[j])
  }
  return (
    <div role="radiogroup" aria-labelledby={idTitre} data-testid={testId} className="flex flex-wrap gap-2">
      {options.map(({ valeur, libelle, illustration, aide }) => {
        const coche = valeur === choix
        return (
          <button
            key={valeur}
            type="button"
            role="radio"
            aria-checked={coche}
            tabIndex={coche ? 0 : -1}
            data-valeur={valeur}
            onClick={() => onChoisir(valeur)}
            onKeyDown={fleche}
            className={`rounded-lg border-2 border-(--admin-text-muted)/25 px-3 py-2 text-left flex items-center gap-3 transition-colors${coche ? ' voile-accent' : ''}`}
            style={coche ? { borderColor: 'var(--color-accent-ink)' } : undefined}
          >
            <span
              aria-hidden="true"
              className="w-3.5 h-3.5 shrink-0 rounded-full border-2 flex items-center justify-center"
              style={{ borderColor: 'var(--color-accent-ink)' }}
            >
              {coche && <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--color-accent-ink)' }} />}
            </span>
            {illustration}
            {aide ? (
              <span className="flex flex-col">
                <span className="text-sm font-semibold text-(--admin-text)">{libelle}</span>
                <span className="text-xs text-(--admin-text-muted)">{aide}</span>
              </span>
            ) : (
              <span className="text-sm font-semibold text-(--admin-text)">{libelle}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export function Retablir({ actif, onRetablir }: { actif: boolean; onRetablir: () => void }) {
  return (
    <button
      type="button"
      onClick={onRetablir}
      disabled={!actif}
      className={`text-xs underline underline-offset-2 disabled:no-underline disabled:cursor-default ${TEINTE_SECONDAIRE}`}
    >
      Rétablir le réglage par défaut
    </button>
  )
}

/** Un chargement d'exemple, peint avec le brouillon modifié par `surcharge`. */
function Exemple({ reglage, surcharge }: { reglage: ReglageChargement; surcharge: Partial<ReglageChargement> }) {
  return (
    <ChargementProvider valeur={{ ...reglage, ...surcharge }}>
      <Spinner taille={40} surface="apercu-admin" />
    </ChargementProvider>
  )
}

interface ProprietesReglage<T> {
  /** Le réglage RÉSOLU du brouillon : ce que le site peindra. */
  reglage: ReglageChargement
  /** Le champ tel que le brouillon le porte : `undefined` désactive « Rétablir ». */
  stocke: T | undefined
  onChoisir: (v: T) => void
  onRetablir: () => void
  idTitre: string
}

export function ReglageFormeChargement({ reglage, stocke, onChoisir, onRetablir, idTitre }: ProprietesReglage<StyleChargement>) {
  const options: Option<StyleChargement>[] = [
    { valeur: 'roue', libelle: 'Roue', illustration: <Exemple reglage={reglage} surcharge={{ style: 'roue' }} /> },
    { valeur: 'orbe', libelle: 'Orbe', illustration: <Exemple reglage={reglage} surcharge={{ style: 'orbe' }} /> },
  ]
  return (
    <div className="space-y-2">
      <GroupeRadio options={options} choix={reglage.style} onChoisir={onChoisir} idTitre={idTitre} testId="choix-forme-chargement" />
      <Retablir actif={stocke !== undefined} onRetablir={onRetablir} />
    </div>
  )
}

export function ReglageAnimationOrbe({ reglage, stocke, onChoisir, onRetablir, idTitre }: ProprietesReglage<EtatOrbe>) {
  const options: Option<EtatOrbe>[] = ETATS_ORBE.map((e) => ({
    valeur: e.id,
    libelle: e.libelle,
    illustration: <Exemple reglage={reglage} surcharge={{ style: 'orbe', etat: e.id }} />,
  }))
  return (
    <div className="space-y-2">
      <GroupeRadio options={options} choix={reglage.etat} onChoisir={onChoisir} idTitre={idTitre} testId="choix-animation-orbe" />
      <Retablir actif={stocke !== undefined} onRetablir={onRetablir} />
    </div>
  )
}

export function ReglageTeinteChargement({ reglage, stocke, onChoisir, onRetablir, idTitre }: ProprietesReglage<TeinteChargement>) {
  const options: Option<TeinteChargement>[] = [
    { valeur: 'unie', libelle: 'Une seule couleur', illustration: <Pastilles couleurs={[reglage.hexSpinner]} /> },
    { valeur: 'rampe', libelle: 'Couleurs des graphiques', illustration: <Pastilles couleurs={reglage.hexRampe} /> },
  ]
  return (
    <div className="space-y-2">
      <GroupeRadio options={options} choix={reglage.teinte} onChoisir={onChoisir} idTitre={idTitre} testId="choix-teinte-chargement" />
      <Retablir actif={stocke !== undefined} onRetablir={onRetablir} />
    </div>
  )
}

/**
 * Taille de l'orbe des fiches : un curseur, toujours dans les bornes (le schéma refuse le reste), pas
 * de 4 px. L'orbe de l'écran des fiches est dessinée à côté, à la taille choisie, dans sa couleur.
 */
export function ReglageTailleOrbeFiche({ reglage, stocke, onChoisir, onRetablir, idTitre }: ProprietesReglage<number>) {
  const { min, max } = TAILLE_ORBE_FICHE
  const taille = reglage.tailleOrbeFiche
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-4">
        <input
          type="range"
          min={min}
          max={max}
          step={4}
          value={taille}
          aria-labelledby={idTitre}
          aria-valuetext={`${taille} px`}
          onChange={(e) => onChoisir(Number(e.target.value))}
          className="w-64 max-w-full"
          data-testid="taille-orbe-fiche"
        />
        <span className="text-sm font-semibold text-(--admin-text) tabular-nums">{taille} px</span>
      </div>
      <div className="flex items-center justify-center rounded-lg bg-[#f3f4f6] p-3" style={{ minHeight: max + 24 }}>
        <ChargementProvider valeur={{ ...reglage, style: 'orbe' }}>
          <Spinner taille={80} surface="fiche" testId="apercu-orbe-fiche" />
        </ChargementProvider>
      </div>
      <Retablir actif={stocke !== undefined} onRetablir={onRetablir} />
    </div>
  )
}

function Pastilles({ couleurs }: { couleurs: readonly string[] }) {
  return (
    <span aria-hidden="true" className="flex gap-0.5">
      {couleurs.map((c, i) => (
        <span key={i} className="w-3 h-3 rounded-full" style={{ background: c }} />
      ))}
    </span>
  )
}
