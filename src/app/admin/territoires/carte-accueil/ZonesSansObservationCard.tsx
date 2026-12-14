// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Carte « Zones sans observation » (story `backlog-zones-vides-1-reglage`, AC4) : l'accueil
 * Territoire montre-t-il aussi les zones du territoire où rien n'a été observé ? Réglée dans le
 * brouillon de la page « Carte d'accueil » (clé `zones_affichees`, server-only, lue par la page
 * serveur).
 *
 * ⛔ Elle ne borne pas le territoire : avec un contour déclaré, c'est la carte « Zones montrées
 * autour du territoire » (`seuil_emprise`) qui décide. Sans contour, le mode « aussi les zones sans
 * observation » montre tout le référentiel de l'instance, d'où l'avertissement.
 */
import { useId } from 'react'
import { MapPinOff } from 'lucide-react'
import { AdminCard } from '@/components/admin/kit'
import { AdminNotice } from '@/components/admin/AdminNotice'
import type { ModeZonesAffichees, ZonesAffichees } from '@/lib/zonesAffichees'

interface ZonesSansObservationCardProps {
  valeur: ZonesAffichees
  modifier: (suivant: (prev: ZonesAffichees) => ZonesAffichees) => void
  /** Un contour de territoire est déclaré pour l'instance (emprise publiée). */
  emprisePubliee: boolean
  /** Le réglage n'a pas d'effet sur cette instance (schéma `mdv`). */
  sansEffet?: boolean
  modifieLe?: string | null
  modifiee?: boolean
}

const OPTIONS: { value: ModeZonesAffichees; label: string; aide: string }[] = [
  {
    value: 'observees',
    label: 'Montrer seulement les zones observées',
    aide: 'Une zone sans observation n’apparaît ni sur la carte ni dans la liste de l’accueil.',
  },
  {
    value: 'referentiel',
    label: 'Montrer aussi les zones sans observation',
    aide: 'Elles gardent leur contour et leur place dans la liste, marquées « 0 obs. 0 esp. », sans fiche.',
  },
]

export function ZonesSansObservationCard({
  valeur,
  modifier,
  emprisePubliee,
  sansEffet = false,
  modifieLe = null,
  modifiee = false,
}: ZonesSansObservationCardProps) {
  const nom = useId()

  return (
    <AdminCard
      titre="Zones sans observation"
      icone={MapPinOff}
      modifieLe={modifieLe}
      modifiee={modifiee}
      description="Une zone du territoire où rien n’a été observé peut rester sur la carte d’accueil et dans la liste, pour que vos visiteurs ne la prennent pas pour une donnée manquante. Ce réglage ne change aucun chiffre."
    >
      {sansEffet && <AdminNotice ton="info">Ce réglage n’a pas d’effet sur cet observatoire.</AdminNotice>}

      <fieldset disabled={sansEffet} className={`space-y-3 ${sansEffet ? 'opacity-40' : ''}`}>
        <legend className="sr-only">Zones sans observation</legend>
        {OPTIONS.map((opt) => (
          <label
            key={opt.value}
            className="flex items-start gap-3 cursor-pointer rounded-lg p-2 -m-2 hover:bg-white/5 transition-colors"
          >
            <input
              type="radio"
              name={nom}
              value={opt.value}
              checked={valeur.mode === opt.value}
              onChange={() => modifier((prev) => ({ ...prev, mode: opt.value }))}
              className="w-4 h-4 mt-0.5 shrink-0"
            />
            <div>
              <p className="text-sm font-medium text-(--admin-text)">{opt.label}</p>
              <p className="text-xs text-(--admin-text-muted) mt-0.5">{opt.aide}</p>
            </div>
          </label>
        ))}
      </fieldset>

      {!sansEffet && valeur.mode === 'referentiel' && !emprisePubliee && (
        <AdminNotice ton="avertissement">
          Aucun contour de territoire n’est déclaré pour cet observatoire : toutes les zones du référentiel seront montrées, y compris hors de votre territoire.
        </AdminNotice>
      )}
      {!sansEffet && valeur.mode === 'referentiel' && emprisePubliee && (
        <AdminNotice ton="info">
          Une zone sans observation n’est montrée que si le réglage « Zones montrées autour du territoire » la montre.
        </AdminNotice>
      )}
    </AdminCard>
  )
}
