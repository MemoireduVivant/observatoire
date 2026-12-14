// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Matière EFFECTIVE de la fiche espèce selon le périmètre choisi (story
 * `backlog-fiche-espece-perimetre-sous-especes`, D5).
 *
 * La ronde 1 (`useFicheEspeceData` : identité, `stats`, `territoires`, journalier) est chargée
 * AU-DESSUS du store de fiche et ne connaît pas les filtres. Ce hook, monté SOUS le store, lit le
 * choix « avec ses sous-espèces » et rend la matière que TOUTE la fiche doit lire :
 *   - « Espèce seule » (défaut) : la ronde 1, telle quelle, sans aucune requête (AC17) ;
 *   - « Avec ses sous-espèces » : `stats`, `territoires`, `journalier` (si demandé) et
 *     `observations` (si sous le seuil) rechargés en `sse=1`, REMPLACÉS ENSEMBLE une fois tous
 *     arrivés. Avant, la matière de ronde 1 reste affichée (`rafraichissement`).
 *
 * ⛔ JAMAIS D'ÉTAT MÊLÉ (AC13) : les quatre matières basculent d'un bloc, et `perimetreAffiche`
 * dit lequel est À L'ÉCRAN : c'est lui, et non le choix du store, que lisent les requêtes
 * indépendantes (carte, re-fetch stats dégradé) pour ne jamais peindre le groupe sous un KPI de
 * l'espèce pendant le chargement.
 *
 * Le paquet du groupe est gardé pour la vie de la fiche : revenir à « Espèce seule » est immédiat,
 * revenir au groupe aussi. Un échec REVIENT à « Espèce seule » (la pastille ne doit pas annoncer un
 * périmètre que les chiffres ne portent pas) et le dit (`erreur`).
 */
import { useEffect, useMemo, useState } from 'react'
import { useFicheStore } from '@/store/FicheStoreProvider'
import { groupeSousEspecesActif, type PerimetreEspece } from '@/lib/fiches/perimetreEspece'
import { lignesDistinctesGroupe } from '@/lib/fiches/selectors'
import { DONNEES_LIMITEES_THRESHOLD } from '@/lib/ficheThresholds'
import { fetchSilent } from '@/lib/data/_fetchApi'
import { loadEspeceTerritoiresGroupe, urlGroupeEspece } from '@/utils/csvLoader'
import type { TerritoiresBreakdownPayload } from '@/lib/fiches/territoiresQuery'
import type { ObservationFiltrableRow } from '@/lib/fiches/observationsFiltrablesQuery'
import type {
  EspeceStatsPayload,
  EspeceJournalierPoint,
  EspeceObservationItem,
  EspeceObservationsPayload,
} from '@/types/fiche-espece'

export interface MatiereFicheEspece {
  stats: EspeceStatsPayload | null
  territoires: TerritoiresBreakdownPayload | null
  journalier: EspeceJournalierPoint[] | null
  observations: EspeceObservationItem[]
}

export interface MatiereEffective extends MatiereFicheEspece {
  /** Le périmètre des chiffres À L'ÉCRAN (pas le choix : pendant le chargement, ils diffèrent). */
  perimetreAffiche: PerimetreEspece
  /** Le groupe est demandé et pas encore arrivé : la ronde 1 reste affichée. */
  rafraichissement: boolean
  /** Le dernier chargement du groupe a échoué (le choix est revenu à « Espèce seule »). */
  erreur: boolean
}

interface PaquetGroupe extends MatiereFicheEspece {
  cdRef: number
  avecJournalier: boolean
}

export interface UseFichePerimetreEspeceOptions {
  cdRef: number | null
  /** L'espèce a au moins une sous-espèce observée (identité). Sinon : ronde 1, toujours. */
  disponible: boolean
  /** Le calendrier est rendu (même gate que la ronde 1, 16-7) : son journalier suit le périmètre. */
  loadJournalier: boolean
  ronde1: MatiereFicheEspece
  /** Flux `obs-distinctes?sse=1` sans lieu (`undefined` = en cours, `null` = indisponible). */
  fluxGroupe: ObservationFiltrableRow[] | null | undefined
}

export function useFichePerimetreEspece({
  cdRef,
  disponible,
  loadJournalier,
  ronde1,
  fluxGroupe,
}: UseFichePerimetreEspeceOptions): MatiereEffective {
  const filters = useFicheStore((s) => s.filters)
  const applyFilterEvent = useFicheStore((s) => s.applyFilterEvent)
  const demande = disponible && cdRef !== null && groupeSousEspecesActif(filters)

  const [paquet, setPaquet] = useState<PaquetGroupe | null>(null)
  const [erreur, setErreur] = useState(false)

  const paquetValide = paquet !== null && paquet.cdRef === cdRef
  const aCharger = demande && (!paquetValide || (loadJournalier && !paquet!.avecJournalier))

  useEffect(() => {
    if (!aCharger || cdRef === null) return
    const controller = new AbortController()
    const { signal } = controller
    setErreur(false)
    const run = async () => {
      try {
        const [statsRes, territoires, journalierRes] = await Promise.all([
          fetchSilent(urlGroupeEspece(cdRef, 'stats'), signal),
          loadEspeceTerritoiresGroupe(cdRef, signal),
          loadJournalier ? fetchSilent(urlGroupeEspece(cdRef, 'journalier'), signal) : Promise.resolve(null),
        ])
        if (!statsRes.ok) throw new Error(`stats (groupe) HTTP ${statsRes.status}`)
        const stats = (await statsRes.json()) as EspeceStatsPayload
        let journalier: EspeceJournalierPoint[] | null = null
        if (journalierRes) {
          if (!journalierRes.ok) throw new Error(`journalier (groupe) HTTP ${journalierRes.status}`)
          journalier = ((await journalierRes.json()) as { journalier?: EspeceJournalierPoint[] }).journalier ?? []
        }
        // Le repli « données limitées » se lit sur le KPI du GROUPE (AC12) : sa table d'observations
        // aussi, et seulement quand le groupe est lui-même sous le seuil.
        let observations: EspeceObservationItem[] = []
        if ((stats.kpi?.nb_obs ?? 0) < DONNEES_LIMITEES_THRESHOLD) {
          const res = await fetchSilent(
            urlGroupeEspece(cdRef, 'observations', new URLSearchParams({ limit: String(DONNEES_LIMITEES_THRESHOLD) })),
            signal,
          )
          if (!res.ok) throw new Error(`observations (groupe) HTTP ${res.status}`)
          observations = ((await res.json()) as EspeceObservationsPayload).observations ?? []
        }
        if (signal.aborted) return
        setPaquet({ cdRef, avecJournalier: loadJournalier, stats, territoires, journalier, observations })
      } catch (err) {
        if (signal.aborted || (err as { name?: string } | null)?.name === 'AbortError') return
        console.error('Erreur chargement du groupe espèce + sous-espèces:', err)
        setErreur(true)
        // Échec ⇒ retour à « Espèce seule », DANS le `catch` et pas dans un effet sur `erreur` : un
        // effet relirait l'erreur de la tentative précédente au moment où le visiteur re-choisit le
        // groupe, et l'annulerait aussitôt. La pastille ne reste jamais posée sur des chiffres qui
        // sont ceux de l'espèce seule.
        applyFilterEvent({ axis: 'perimetreEspece', value: 'seule', source: 'fiche.perimetre.erreur' })
      }
    }
    run()
    return () => controller.abort()
  }, [aCharger, cdRef, loadJournalier, applyFilterEvent])

  const affiche = demande && paquetValide
  // D7 : en mode groupe, la matière distincte de la fiche est le repli du MÊME flux que les
  // pastilles : somme des pastilles = KPI, par construction. Flux indisponible ⇒ `stats.anMois`
  // du groupe (même VM, même périmètre), jamais un tableau vide.
  const statsGroupe = useMemo(() => {
    if (!affiche || !paquet?.stats) return null
    const anMois = lignesDistinctesGroupe(fluxGroupe ?? null)
    return anMois ? { ...paquet.stats, anMois } : paquet.stats
  }, [affiche, paquet, fluxGroupe])

  if (!affiche || !paquet) {
    // `rafraichissement` est DÉRIVÉ (`aCharger`), jamais un état : une annulation (le visiteur revient
    // à « Espèce seule » en plein chargement) ne peut pas laisser un indicateur allumé.
    return { ...ronde1, perimetreAffiche: 'seule', rafraichissement: aCharger, erreur }
  }
  return {
    stats: statsGroupe,
    territoires: paquet.territoires,
    journalier: paquet.avecJournalier ? paquet.journalier : null,
    observations: paquet.observations,
    perimetreAffiche: 'avec_sous_especes',
    // Le journalier arrive après coup (le calendrier vient d'être coché) : le reste est déjà au groupe.
    rafraichissement: aCharger,
    erreur,
  }
}
