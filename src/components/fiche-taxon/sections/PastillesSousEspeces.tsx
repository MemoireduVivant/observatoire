// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Pastilles « espèce + sous-espèces » (story `backlog-fiche-espece-perimetre-sous-especes`, D6/D10) :
 * composant PARTAGÉ par le bloc « Observations » de la fiche espèce et par le cadre inline de
 * `/especes`. Gabarit de `FicheSousGroupesDescente` (`flex flex-wrap gap-1.5`, pastille
 * `rounded-full border bg-white text-xs`).
 *
 * ⚠️ Règle de `FicheSousGroupesDescente` : ce qui NAVIGUE est un lien, ce qui FILTRE est un
 * contrôle, jamais le même habit. Ici les pastilles de sous-espèces sont des LIENS vers leur fiche ;
 * le choix du périmètre est le segmenté du bloc, pas une pastille. La pastille de l'espèce courante
 * n'est pas cliquable (on y est déjà).
 *
 * Contenu : nom vernaculaire s'il existe, nom scientifique en italique, « · 672 obs. » : chiffre
 * ENTIER (`formatNumberFull`, jamais « 1.3k »), aucune commune.
 *
 * Atténuée (contour pointillé, texte adouci) : une sous-espèce que le périmètre courant ne compte
 * pas (« Espèce seule »), et toute pastille à 0 observation sous les filtres. Jamais masquée.
 * Mobile : retour à la ligne, jamais de défilement horizontal ; un trinôme long passe sur deux lignes
 * dans sa pastille.
 */
import React from 'react'
import LienInterne from '@/components/LienInterne'
import { especeFicheHref } from '@/lib/ficheRoutes'
import { formatNumberFull } from '@/utils/formatters'
import { nomFrancaisEspece } from '@/lib/nomVernaculaire'
import type { SousEspecesPayload } from '@/types/fiche-espece'

export interface PastilleSousEspeceVue {
  cd_ref: string | number
  nom_valide: string | null
  nom_vern: string | null
  nb_obs: number
  /** Pastille de l'espèce elle-même (en tête, non cliquable). */
  estEspece: boolean
}

export interface PastillesSousEspecesProps {
  pastilles: ReadonlyArray<PastilleSousEspeceVue>
  /** Fiche d'où l'on vient (le `?from=` des liens). */
  fromHref?: string | null
  /** « Espèce seule » : les sous-espèces sont montrées mais non comptées ⇒ atténuées. */
  attenuerSousEspeces?: boolean
  /** Nom accessible de la liste. */
  ariaLabel?: string
}

const BASE =
  'inline-flex flex-wrap items-baseline gap-x-1.5 max-w-full px-2.5 py-1 rounded-full border text-xs text-left break-words'
const PLEINE = 'border-gray-300 bg-white text-gray-700'
const ATTENUEE = 'border-dashed border-gray-300 bg-white/60 text-gray-400'
const LIEN =
  'transition-colors hover:bg-[color-mix(in_srgb,var(--color-primary)_12%,transparent)] hover:border-[var(--color-primary)] ' +
  'hover:text-[var(--color-primary-ink-site)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] focus-visible:outline-offset-2'

function Contenu({ p }: { p: PastilleSousEspeceVue }) {
  const vern = nomFrancaisEspece(Number(p.cd_ref), p.nom_vern)
  const sci = p.nom_valide?.trim() || `cd_ref ${p.cd_ref}`
  return (
    <>
      {vern && <span className="font-medium">{vern}</span>}
      <span className="italic">{sci}</span>
      <span className="tabular-nums whitespace-nowrap">· {formatNumberFull(p.nb_obs)} obs.</span>
    </>
  )
}

export function PastillesSousEspeces({
  pastilles,
  fromHref = null,
  attenuerSousEspeces = false,
  ariaLabel = 'Espèce et sous-espèces observées',
}: PastillesSousEspecesProps) {
  if (pastilles.length === 0) return null
  return (
    <ul className="flex flex-wrap gap-1.5" role="list" aria-label={ariaLabel}>
      {pastilles.map((p) => {
        const attenuee = p.nb_obs === 0 || (!p.estEspece && attenuerSousEspeces)
        const classe = `${BASE} ${attenuee ? ATTENUEE : PLEINE}`
        return (
          <li key={p.cd_ref} className="max-w-full" data-pastille={p.estEspece ? 'espece' : 'sous-espece'} data-attenuee={attenuee ? 'true' : 'false'}>
            {p.estEspece ? (
              <span className={classe} aria-current="page">
                <Contenu p={p} />
              </span>
            ) : (
              <LienInterne href={especeFicheHref(Number(p.cd_ref), fromHref)} className={`${classe} ${LIEN}`}>
                <Contenu p={p} />
              </LienInterne>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Pastilles du cadre inline de `/especes` (D10) depuis le CATALOGUE (`/api/especes/[cd_ref]/sous-especes`),
 * chiffres NON filtrés, comme avant la story. L'espèce en tête avec son propre compte, déduit du total
 * du groupe (`groupe.nb_obs − Σ sous-espèces`, les deux lus sur la même ligne du catalogue).
 * ⛔ Total du groupe absent (VM en retard) ⇒ pas de pastille pour l'espèce plutôt qu'un chiffre
 * inventé ; aucune sous-espèce ⇒ aucune pastille (le cadre ne rend rien).
 */
export function pastillesDepuisCatalogue(
  payload: SousEspecesPayload,
  espece: { cd_ref: number; nom_valide: string | null; nom_vern: string | null },
): PastilleSousEspeceVue[] {
  if (payload.sous_especes.length === 0) return []
  const sous = payload.sous_especes.map((s) => ({
    cd_ref: s.cd_ref, nom_valide: s.nom_valide, nom_vern: s.nom_vern, nb_obs: s.nb_obs, estEspece: false,
  }))
  if (payload.groupe === null) return sous
  const nbEspece = payload.groupe.nb_obs - sous.reduce((a, s) => a + s.nb_obs, 0)
  // Un total inférieur à la somme des sous-espèces est une incohérence de lecture : pas de pastille
  // « espèce » plutôt qu'un 0 qui mentirait.
  if (nbEspece < 0) return sous
  return [{ ...espece, nb_obs: nbEspece, estEspece: true }, ...sous]
}

export default PastillesSousEspeces
