// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Panneau « Présentation des fiches » (story backlog-admin-14a, groupe Général).
 *
 * Deux réglages qui gouvernent les fiches des DEUX mondes (page territoire, fiche espèce, fiche
 * taxon), donc rangés dans Général, jamais en double (règle de rangement de l'arbre final) :
 *  - l'année de début par défaut (`features.default_year_start`), venue de l'Accueil ;
 *  - l'année en cours (`features.show_incomplete_year`), venue des actions de l'onglet Territoires
 *    alors que les fiches espèce et taxon la lisent aussi.
 *
 * Le regroupement par section (`sections_config`) a quitté cet écran avec sa clé (story
 * `backlog-sommaire-11a`, D-S8) : le sommaire et le chipset groupé suivent désormais les sections du
 * layout (`layout_config`), sur tous les appareils, sans case à cocher par appareil.
 *
 * ⛔ **`features` s'écrit par CHEMIN, jamais en entier** (story backlog-admin-02, AC7 de 14a) :
 * l'année par la clé logique `features_annee_debut`, l'année en cours par `features_territoire`
 * réduite à sa seule feuille. Cet écran charge `features` à l'ouverture ; poster la clé réelle
 * effacerait les actions des pages territoire et les surcharges des fiches posées depuis.
 */

import { useState, useEffect } from 'react'
import { CalendarRange } from 'lucide-react'
import type { ChangementAdmin, ResultatLot } from '@/hooks/useAdminConfig'
import { useAdminDraft, type VersLot } from '@/hooks/useAdminDraft'
import { useAbortableLoad } from '@/hooks/useAbortableLoad'
import { SaveBar } from '@/components/admin/SaveBar'
import { AdminCard, AdminToggle, ChargementAdmin, ErreurChargementAdmin } from '@/components/admin/kit'
import { loadAdminConfig } from '@/lib/data/admin'
import { DEFAULT_FEATURES_ECRAN } from '@/components/admin/featuresEcran'
import type { AdminConfig, AdminConfigKey } from '@/lib/adminConfig'
import { versionLue } from '@/lib/adminDraft'
import { formaterModifieLe } from '@/lib/formaterModifieLe'

/** La saisie de l'année, en valeur postable : vide ou illisible ⇒ `null` (« toutes les années »). */
function anneeDepuisSaisie(saisie: string): number | null {
  const t = saisie.trim()
  if (t === '') return null
  const n = parseInt(t, 10)
  return Number.isNaN(n) ? null : n
}

/**
 * Comment les clés du brouillon partent dans le lot (story backlog-admin-13c).
 *
 * ⛔ `features` est UNE entrée de brouillon (la section complète de l'écran, version de la clé de
 * TABLE `features`), qui part en UN ou DEUX fragments path-scopés : `features_annee_debut` si l'année
 * a bougé, `features_territoire` réduite à `show_incomplete_year` si l'année en cours a bougé. Chacun
 * porte la MÊME `valeurComplete` (l'état de l'écran) : deux entrées de brouillon auraient chacune
 * emporté l'ancienne valeur de l'autre réglage dans la charge du bac à sable (BAS-10).
 */
const VERS_LOT: Readonly<Record<string, VersLot>> = {
  features_annee_debut: (reference, brouillon) => {
    const avant = reference as AdminConfig['features']
    const features = brouillon as AdminConfig['features']
    const entrees: ChangementAdmin[] = []
    // Pas de garde silencieuse sur la plage : une année hors [1900, 2100] est refusée par le Zod
    // serveur (422), et le message d'échec le dit.
    if ((features.default_year_start ?? null) !== (avant.default_year_start ?? null)) {
      entrees.push({
        key: 'features_annee_debut' as AdminConfigKey,
        data: { default_year_start: features.default_year_start ?? null },
        options: { valeurComplete: features },
      })
    }
    // ⚠️ Valeur RÉSOLUE (`=== true`) : la page lit `show_incomplete_year` à `false` par défaut.
    if ((features.show_incomplete_year === true) !== (avant.show_incomplete_year === true)) {
      entrees.push({
        key: 'features_territoire' as AdminConfigKey,
        data: { show_incomplete_year: features.show_incomplete_year === true },
        options: { valeurComplete: features },
      })
    }
    return entrees
  },
}

export function PresentationFichesPanel({ previewDisponible = false }: { previewDisponible?: boolean }) {
  const [dates, setDates] = useState<Record<string, string | null>>({})

  const draft = useAdminDraft({
    versLot: VERS_LOT,
    apresSucces: (res: ResultatLot, envoyes) => {
      setDates((prev) => {
        const suivant = { ...prev }
        if ('features_annee_debut' in envoyes) {
          const ecrit = formaterModifieLe(res.updated_at?.features_annee_debut ?? res.updated_at?.features_territoire)
          if (ecrit) suivant.features = ecrit
        }
        return suivant
      })
    },
  })
  const { charger } = draft

  /** L'année SAISIE (chaîne, pour qu'une saisie en cours ne soit pas réécrite). */
  const [anneeInput, setAnneeInput] = useState('')

  const { data, isLoading: loading, error } = useAbortableLoad((signal) => loadAdminConfig(signal), [])
  const loadError = error !== null

  useEffect(() => {
    if (!data) return
    // La valeur de la clé logique est la section `features` COMPLÈTE de l'écran ; sa version est
    // celle de la clé de TABLE `features`.
    charger('features_annee_debut', { ...DEFAULT_FEATURES_ECRAN, ...data.config.features }, versionLue(data, 'features'))
    setDates({ features: data.updatedAt['features'] ?? null })
  }, [data, charger])

  const features = draft.valeur<AdminConfig['features']>('features_annee_debut')
  const featuresReference = draft.reference<AdminConfig['features']>('features_annee_debut')

  // La saisie repart du brouillon quand il redevient la référence (chargement, « Annuler »,
  // enregistrement) : même objet, pas seulement même valeur.
  useEffect(() => {
    if (!features || features !== featuresReference) return
    setAnneeInput(features.default_year_start != null ? String(features.default_year_start) : '')
  }, [features, featuresReference])

  if (loading || (data && features === undefined)) return <ChargementAdmin hauteurs={['h-48']} />

  if (loadError || !features) return <ErreurChargementAdmin />

  const saisirAnnee = (saisie: string) => {
    setAnneeInput(saisie)
    const annee = anneeDepuisSaisie(saisie)
    draft.modifier<AdminConfig['features']>('features_annee_debut', (prev) => ({ ...prev, default_year_start: annee }))
  }

  const anneeEnCours = features.show_incomplete_year === true

  return (
    <>
      {/* Story backlog-admin-13c (S3-D4, règle 4) : « Année en cours » n'avait qu'un interrupteur,
          elle rejoint sa voisine du même sujet. Les deux réglages écrivent `features` (deux clés
          logiques) : une date, celle de `features`. */}
      <AdminCard
        titre="Période affichée"
        icone={CalendarRange}
        modifieLe={dates.features}
        description="Les années que montrent les fiches et leurs graphiques temporels, à l’ouverture."
      >
        <div className="space-y-1">
          <label htmlFor="annee-debut-defaut" className="block text-sm font-medium text-(--admin-text)">
            Année de début par défaut
          </label>
          <p className="text-xs text-(--admin-text-muted)">
            Pré-remplit le filtre « Depuis l’année » à l’ouverture d’une fiche. Laisser vide pour
            afficher toutes les années.
          </p>
          <input
            id="annee-debut-defaut"
            type="number"
            placeholder="Toutes les années"
            value={anneeInput}
            onChange={(e) => saisirAnnee(e.target.value)}
            className="rounded-lg border border-white/20 bg-white/5 px-3 py-1.5 text-sm text-gray-200 w-40 placeholder:text-gray-600"
            min="1900"
            max="2100"
            aria-label="Année de début par défaut"
          />
        </div>
        <AdminToggle
          libelle="Afficher l’année en cours"
          aide={`Inclure ${new Date().getFullYear()} (année incomplète) dans les graphiques temporels des pages territoire et des fiches. Désactivé par défaut, pour éviter les chutes trompeuses en fin de série.`}
          actif={anneeEnCours}
          onChange={(suivant) =>
            draft.modifier<AdminConfig['features']>('features_annee_debut', (prev) => ({ ...prev, show_incomplete_year: suivant }))
          }
        />
      </AdminCard>


      {/* Story backlog-admin-13c : la barre remplace le bouton et le toast de la page. */}
      <SaveBar draft={draft} previewDisponible={previewDisponible} />
    </>
  )
}
