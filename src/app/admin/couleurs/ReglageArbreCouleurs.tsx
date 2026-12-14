// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { TEINTE_SECONDAIRE } from '@/components/admin/kit/teintes'
import { TIRAGE_ARBRE, type LargeurArbre, type ModeArbre, type ReglagesArbre } from '@/lib/especes/reglagesArbre'
import { GroupeRadio, Retablir, type Option } from './ReglagesChargement'

/**
 * Couleurs de l'arbre du vivant (story `backlog-arbre-couleurs-3`, D3-9) : le choix du mode, l'écart
 * entre couleurs voisines (en mode lignée seulement) et le tirage de la répartition. Les aperçus de
 * l'arbre, posés à côté par l'écran, sont `ApercuArbreCouleurs` (story 4).
 *
 * Choisir une valeur l'écrit, même celle du défaut ; « Rétablir » et « Revenir à la répartition
 * d'origine » RETIRENT le champ, ils n'écrivent jamais le défaut (patron de `ReglagesChargement`).
 */

const MODES: readonly Option<ModeArbre>[] = [
  {
    valeur: 'classe',
    libelle: 'Une couleur par grand groupe',
    aide: 'Les groupes d’un même grand groupe gardent sa couleur, plus ou moins claire.',
  },
  {
    valeur: 'lignee',
    libelle: 'Des couleurs voisines dans chaque grand groupe',
    aide: 'Par exemple, grenouilles et tritons reçoivent deux couleurs proches de celle des amphibiens.',
  },
]

const LARGEURS: readonly Option<LargeurArbre>[] = [
  { valeur: 'etroite', libelle: 'Faible' },
  { valeur: 'moyenne', libelle: 'Moyen' },
  { valeur: 'large', libelle: 'Fort' },
]

/** Le tirage suivant, en boucle dans les bornes du schéma (`0..99`). */
export function tirageSuivant(tirage: number): number {
  return (tirage + 1) % (TIRAGE_ARBRE.max + 1)
}

export interface ProprietesReglageArbre {
  /** Les réglages RÉSOLUS du brouillon : ce que le site peindra. */
  reglages: ReglagesArbre
  /** Les champs tels que le brouillon les porte : `undefined` désactive le retrait correspondant. */
  stocke: { mode?: ModeArbre; tirage?: number; largeur?: LargeurArbre }
  onChoisirMode: (v: ModeArbre) => void
  onChoisirLargeur: (v: LargeurArbre) => void
  onChoisirTirage: (v: number) => void
  onRetirer: (champ: 'arbre_mode' | 'arbre_tirage' | 'arbre_largeur') => void
  idTitre: string
}

export function ReglageArbreCouleurs({
  reglages,
  stocke,
  onChoisirMode,
  onChoisirLargeur,
  onChoisirTirage,
  onRetirer,
  idTitre,
}: ProprietesReglageArbre) {
  const idEcart = `${idTitre}-ecart`
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <GroupeRadio options={MODES} choix={reglages.mode} onChoisir={onChoisirMode} idTitre={idTitre} testId="choix-mode-arbre" />
        <Retablir actif={stocke.mode !== undefined} onRetablir={() => onRetirer('arbre_mode')} />
      </div>

      {reglages.mode === 'lignee' && (
        <div className="space-y-2" data-testid="ecart-arbre">
          <h4 id={idEcart} className="text-xs font-semibold text-(--admin-text)">
            Écart entre les couleurs voisines
          </h4>
          <GroupeRadio options={LARGEURS} choix={reglages.largeur} onChoisir={onChoisirLargeur} idTitre={idEcart} testId="choix-ecart-arbre" />
          <Retablir actif={stocke.largeur !== undefined} onRetablir={() => onRetirer('arbre_largeur')} />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => onChoisirTirage(tirageSuivant(reglages.tirage))}
          className="rounded-lg border-2 border-(--admin-text-muted)/25 px-3 py-2 text-sm font-semibold text-(--admin-text)"
          data-testid="autre-repartition"
        >
          Essayer une autre répartition
        </button>
        <button
          type="button"
          onClick={() => onRetirer('arbre_tirage')}
          disabled={stocke.tirage === undefined}
          className={`text-xs underline underline-offset-2 disabled:no-underline disabled:cursor-default ${TEINTE_SECONDAIRE}`}
          data-testid="repartition-origine"
        >
          Revenir à la répartition d’origine
        </button>
      </div>
    </div>
  )
}
