// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Aperçu du fond custom en cours de saisie sur l'écran Cartes (story backlog-carte-credits-2, AC9) :
 * les tuiles de l'URL saisie, et le « i » ouvert sur les crédits saisis, mis à jour au fil de la
 * frappe. Le style passe par `chargerStyleFond`, comme sur le site public : l'admin voit
 * l'attribution que verront ses visiteurs, échappée par le même formateur.
 *
 * Chargé par `dynamic({ ssr: false })` : MapLibre touche `window`.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import '@/lib/carte/workerMaplibre'
import { creerCarte } from '@/lib/carte/creerCarte'
import { estEchecDuWorker } from '@/lib/carte/echecDuWorker'
import CarteIndisponible from '@/components/carte/CarteIndisponible'
import type { CauseCarteIndisponible } from '@/components/carte/carteIndisponibleTextes'
import { VUE_INITIALE_NEUTRE } from '@/lib/carte/vueInitiale'
import { styleEmbarque, type CustomBasemap } from '@/lib/basemapConfig'
import { chargerStyleFond } from '@/lib/carte/chargerStyleFond'
import type { CreditFond } from '@/lib/carte/creditsCarte'
import { replierAttribution } from '@/lib/carte/replierAttribution'

const CLE_APERCU = 'apercu-fond-custom'
const CLASSES_CADRE = 'h-48 w-full overflow-hidden rounded-lg border border-white/20'
/** Le style n'est reconstruit qu'après une pause de frappe : chaque `setStyle` recharge les tuiles. */
const DELAI_SAISIE_MS = 400

export interface ApercuFondCarteProps {
  url: string
  credits: readonly CreditFond[]
}

export default function ApercuFondCarte({ url, credits }: ApercuFondCarteProps) {
  const conteneur = useRef<HTMLDivElement>(null)
  const carte = useRef<maplibregl.Map | null>(null)
  const fondMonte = useRef<CustomBasemap | null>(null)

  const fond = useMemo<CustomBasemap>(() => ({ key: CLE_APERCU, name: '', url, credits: [...credits] }), [url, credits])
  const [fondAffiche, setFondAffiche] = useState(fond)
  const [panne, setPanne] = useState<CauseCarteIndisponible | null>(null)

  useEffect(() => {
    const minuterie = setTimeout(() => setFondAffiche(fond), DELAI_SAISIE_MS)
    return () => clearTimeout(minuterie)
  }, [fond])

  useEffect(() => {
    if (!conteneur.current) return
    const m = creerCarte({
      container: conteneur.current,
      style: styleEmbarque() as maplibregl.StyleSpecification,
      center: VUE_INITIALE_NEUTRE.center,
      // Un cran plus large : l'aperçu est petit, la France doit y tenir entière.
      zoom: VUE_INITIALE_NEUTRE.zoom - 0.5,
      attributionControl: false,
    })
    if (!m) {
      setPanne('navigateur')
      return
    }
    // attribution-geo-exempt: aperçu d'un fond de plan dans l'admin, aucun contour de territoire
    // n'y est dessiné ; seuls les crédits du fond saisi s'y affichent.
    m.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right')
    // Valve D8 de backlog-smartphone-1 : l'aperçu montre à l'admin les crédits qu'il saisit, il
    // les tient donc ouverts. Jamais sur une carte visiteur (garde R8 de attributionGeoCablage).
    const nettoyer = replierAttribution(m, { tenirOuverte: true })
    chargerStyleFond(m, CLE_APERCU, { custom: [fond] }, '', { diff: false })
    m.on('error', (e) => {
      if (estEchecDuWorker(e)) setPanne('chargement')
    })
    fondMonte.current = fond
    carte.current = m
    return () => {
      nettoyer()
      m.remove()
      carte.current = null
    }
    // Montée une fois : la saisie suivante passe par `setStyle`, ci-dessous.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    // Le montage a déjà chargé le fond initial : pas de second `setStyle` sur un style en cours.
    if (carte.current && fondAffiche !== fondMonte.current) chargerStyleFond(carte.current, CLE_APERCU, { custom: [fondAffiche] }, '')
  }, [fondAffiche])

  // En panne, le message se pose dans le conteneur, qui devient un groupe (les enfants d'une image
  // ne sont pas lus) et garde son nom. `relative` pour la seule cause « navigateur » : sans carte,
  // MapLibre a retiré ses classes ; une carte créée les garde, réécrire `class` les effacerait.
  return (
    <div
      ref={conteneur}
      role={panne ? 'group' : 'img'}
      aria-label="Aperçu du fond de plan saisi"
      className={panne === 'navigateur' ? `${CLASSES_CADRE} relative` : CLASSES_CADRE}
    >
      {panne && <CarteIndisponible cause={panne} admin className="rounded-lg" />}
    </div>
  )
}
