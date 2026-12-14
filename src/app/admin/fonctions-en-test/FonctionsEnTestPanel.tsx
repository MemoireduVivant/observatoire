// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Panneau « Fonctions en test » (story backlog-admin-14a, groupe Fonctions et suivi) : le cycle de
 * vie des capacités encore en finition, `beta_features`.
 *
 * Déplacé de « Menu de partage » (AC10). ⚠️ **Le bug que la section unique évitait reste évité** :
 * `beta_features` n'a aucun scope de surface (3 booléens plats), or `pdf`/`fiche_synthese` sont des
 * onglets des DEUX surfaces. Un seul interrupteur par capacité, sur une seule page (D8 de 14-5).
 *
 * Cet écran peint l'état BRUT de la base ; la page publique sert la valeur RÉSOLUE (cascade
 * env > DB > défaut). Les deux ne divergent que si un `BETA_*` est posé, donc jamais en production,
 * où l'override est inerte.
 *
 * Story backlog-admin-13c : le brouillon et la barre d'enregistrement.
 */

import { useState, useEffect } from 'react'
import { FlaskConical } from 'lucide-react'
import type { ResultatLot } from '@/hooks/useAdminConfig'
import { useAdminDraft } from '@/hooks/useAdminDraft'
import { useAbortableLoad } from '@/hooks/useAbortableLoad'
import { SaveBar } from '@/components/admin/SaveBar'
import { AdminCard, ChargementAdmin, ErreurChargementAdmin, ToggleList } from '@/components/admin/kit'
import BetaBadge from '@/components/ui/BetaBadge'
import type { AdminConfig } from '@/lib/adminConfig'
import { versionLue } from '@/lib/adminDraft'
import { formaterModifieLe } from '@/lib/formaterModifieLe'
import { loadAdminConfig } from '@/lib/data/admin'
// Noyau PUR (`betaFlags`), jamais `betaFeatures` : cet écran est un Client Component.
import { DEFAULT_BETA_FEATURES, type BetaFlag } from '@/lib/betaFlags'
import type { AppMode } from '@/lib/appModeCore'
import { EnConstructionCard } from './EnConstructionCard'

/** Les 3 capacités en test, pilotées UNE SEULE FOIS. */
const BETA_LINES: { flag: BetaFlag; label: string; description: string }[] = [
  { flag: 'pdf', label: 'PDF', description: 'Génération du rapport PDF complet.' },
  { flag: 'fiche_synthese', label: 'Fiche synthèse', description: 'Fiche A4 1-page + signalétique A3 + fiche terrain A5.' },
  {
    // ⚠️ Le nom du flag ≠ le nom de la clé qu'il gouverne (`presenter` → `presentation`) : c'est le
    // décalage qui justifie le mapping explicite `OPTION_BETA_FLAG`. Et ce n'est PAS un onglet :
    // c'est un toggle de l'Étage 2 du menu de partage.
    flag: 'presentation',
    label: 'Mode présentation',
    description: 'Toggle « Mode présentation » du lien partagé.',
  },
]

export function FonctionsEnTestPanel({
  previewDisponible = false,
  appMode = 'dual',
}: {
  previewDisponible?: boolean
  /** Mode RÉEL (`getAppMode()`), lu par la page : la carte « En construction » suit le menu. */
  appMode?: AppMode
}) {
  const [modifieLe, setModifieLe] = useState<string | null>(null)

  const draft = useAdminDraft({
    apresSucces: (res: ResultatLot) => {
      const ecrit = formaterModifieLe(res.updated_at?.beta_features)
      if (ecrit) setModifieLe(ecrit)
    },
  })
  const { charger } = draft

  const { data, isLoading: loading, error } = useAbortableLoad((signal) => loadAdminConfig(signal), [])

  useEffect(() => {
    if (!data) return
    charger('beta_features', data.config.beta_features ?? DEFAULT_BETA_FEATURES, versionLue(data, 'beta_features'))
    setModifieLe(data.updatedAt['beta_features'] ?? null)
  }, [data, charger])

  const betaFeatures = draft.valeur<AdminConfig['beta_features']>('beta_features')

  // Lecture seule, sans donnée chargée : rendue même quand `beta_features` ne se charge pas.
  const enConstruction = <EnConstructionCard appMode={appMode} />

  if (loading || (data && betaFeatures === undefined)) {
    return (
      <>
        <ChargementAdmin hauteurs={['h-48']} />
        {enConstruction}
      </>
    )
  }
  if (error !== null || !betaFeatures) {
    return (
      <>
        <ErreurChargementAdmin />
        {enConstruction}
      </>
    )
  }

  return (
    <>
      <AdminCard
        titre="Capacités en test"
        icone={FlaskConical}
        modifieLe={modifieLe}
        description={
          <>
            Capacités encore en cours de finition, désactivées par défaut : activez-les pour les
            essayer sur votre instance. <strong>Ces réglages s’appliquent aux deux surfaces</strong>{' '}
            (pages territoire et fiches espèce et taxon). <BetaBadge title="Fonctionnalité en test, activez-la pour l’essayer sur votre instance" />
          </>
        }
      >
        <div data-testid="fonctions-en-test">
          <ToggleList
            elements={BETA_LINES.map(({ flag, label, description }) => ({
              cle: flag,
              libelle: label,
              aide: description,
              actif: betaFeatures[flag],
            }))}
            onChange={(flag, suivant) =>
              draft.modifier<AdminConfig['beta_features']>('beta_features', (prev) => ({ ...prev, [flag]: suivant }))
            }
          />
        </div>
      </AdminCard>

      {enConstruction}

      {/* Story backlog-admin-13c : la barre remplace le bouton et le toast de la page. */}
      <SaveBar draft={draft} previewDisponible={previewDisponible} />
    </>
  )
}
