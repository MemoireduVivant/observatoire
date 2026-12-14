// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Contrôles années, mois et lieux du panneau Filtres de l'accueil Espèce, story
 * `backlog-filtres-especes-9-annees-mois-lieux-ui` (décisions F1 et F6).
 *
 *  - **Années** (AC1) : deux bornes, `YearRangeInputs` de la fiche (commit au blur), bornées par
 *    la première et la dernière année du catalogue. Une seule borne est valide.
 *  - **Mois** (AC2) : 12 pastilles multi-sélection.
 *  - **Lieux** (AC3, AC5) : un type parmi ceux que l'instance active (`territories_config`), puis
 *    le champ à suggestions de l'accueil (`ChampRangSuggestions`, recherche sans accents) sur les
 *    zones de ce type. Plusieurs lieux d'un même type ; changer de type demande confirmation
 *    quand des lieux sont posés ; au plafond, l'ajout est refusé avec un message.
 *
 * ⛔ État : la clé de store `selectedObservationEspeces` (story 7), jamais un `useState` : le
 * panneau est monté deux fois (overlay large, tiroir étroit) et l'adresse le reflète. Seuls le
 * type choisi AVANT le premier lieu et la confirmation en attente sont locaux : ce ne sont pas
 * des filtres. Chaque geste passe par le noyau pur `filtresObservationAccueil.ts`.
 *
 * Dans une feuille plein écran (story backlog-smartphone-4, D3, D4), les mois, le type de lieu et
 * les lieux sont des LIGNES qui ouvrent un écran de choix ; la confirmation du changement de type
 * s'affiche dans l'écran. Les années restent deux champs (deux nombres ne se choisissent pas dans
 * une liste). Mêmes écritures, par le même noyau pur.
 *
 * Le filtre lieu est livré activable malgré l'absence de floutage dans les VMs de zone (AC7) :
 * défaut préexistant accepté explicitement le 2026-10-01 (dette consignée).
 */
import React, { useId, useMemo, useState } from 'react'
import { useAppStore } from '@/store/useAppStore'
import YearRangeInputs, { type YearBorne } from '@/components/filters/YearRangeInputs'
import ChampRangSuggestions from './ChampRangSuggestions'
import LigneSuggestionsEspeces from './LigneSuggestionsEspeces'
import LigneDeChoix from '@/components/filters/LigneDeChoix'
import { useEcranSuivant } from '@/components/filters/FeuilleEcranSuivant'
import { resumeLigne, sourceListeFermee } from '@/lib/filters/ecranDeChoix'
import { useCatalogueObservations } from '@/hooks/useSurcoucheObservations'
import { useZonesLieu } from '@/hooks/useZonesLieu'
import {
  basculerLieu,
  basculerMois,
  bornesAnneesCatalogue,
  poserAnnees,
  retirerLieux,
} from '@/lib/especes/filtresObservationAccueil'
import { ANNEE_MAX_PLAUSIBLE, ANNEE_MIN_PLAUSIBLE, CODE_LIEU, MAX_CODES_LIEU, type TypeLieuAccueil } from '@/lib/especes/filtresAccueilUrl'
import type { OptionMenu } from '@/lib/especes/catalogueDerivation'
import type { ArbreFilterKey } from '@/lib/filterConfig'
import { MOIS_COURTS, MOIS_LONGS } from '@/lib/moisLibelles'
import { TERRITOIRE_LABELS } from '@/lib/territoireConfig'

/** Nom accessible et invite du champ de zones, par type : « Rechercher une commune ». */
const INVITE_LIEU: Record<TypeLieuAccueil, string> = {
  com: 'Rechercher une commune',
  znieff: 'Rechercher une ZNIEFF',
  ens: 'Rechercher un espace naturel sensible',
  pnr: 'Rechercher un parc naturel régional',
  rnn: 'Rechercher une réserve naturelle nationale',
  epci: 'Rechercher une intercommunalité',
  mailles: 'Rechercher une maille',
}

const AXES = ['annees', 'mois', 'lieu'] as const
type AxeObservation = (typeof AXES)[number]

interface FiltresObservationEspecesProps {
  /** Entrées activées par l'admin, dans l'ordre du réglage (`filters_config_arbre`). */
  arbreFilterKeys?: ArbreFilterKey[]
  /** Types de lieu proposés (`typesLieuProposes`, résolu serveur depuis `territories_config`). */
  typesLieu?: readonly TypeLieuAccueil[]
  /** Pied des écrans de choix multiples (« 1 204 espèces », `null` inconnu) : voir `FiltresPanel`. */
  compteEspeces?: string | null
}

export default function FiltresObservationEspeces({ arbreFilterKeys, typesLieu = [], compteEspeces }: FiltresObservationEspecesProps) {
  // D3 : le contenant décide. Dans une feuille plein écran, des lignes ; ailleurs, les contrôles.
  const enFeuille = useEcranSuivant() !== null
  const obs = useAppStore((s) => s.filters.selectedObservationEspeces)
  const setFilter = useAppStore((s) => s.setFilter)
  // Bornes d'années : catalogue ENTIER (un filtre posé ne déplace pas les bornes).
  const { catalogue } = useCatalogueObservations()
  const bornes = useMemo(() => bornesAnneesCatalogue(catalogue), [catalogue])
  const idType = useId()

  // Type choisi avant le premier lieu ; dès qu'un lieu est posé, le type est le sien.
  const [typeChoisi, setTypeChoisi] = useState<TypeLieuAccueil | null>(null)
  const [typeEnAttente, setTypeEnAttente] = useState<TypeLieuAccueil | null>(null)
  const typePose = typesLieu.find((t) => t === obs?.lieu?.type) ?? null
  const type: TypeLieuAccueil | null = typePose ?? (typeChoisi && typesLieu.includes(typeChoisi) ? typeChoisi : typesLieu[0] ?? null)
  const avecLieu = arbreFilterKeys?.includes('lieu') === true && typesLieu.length > 0
  const { zones, loading: zonesEnChargement, erreur: zonesEnErreur } = useZonesLieu(avecLieu ? type : null)
  const options = useMemo<OptionMenu[]>(
    () => zones.filter((z) => CODE_LIEU.test(String(z.code))).map((z) => ({ value: z.code, label: z.nom, nbEspeces: Number(z.nb_esp) || 0 })),
    [zones]
  )

  const ecrire = (suivant: typeof obs) => setFilter('selectedObservationEspeces', suivant)

  const axes = AXES.filter((a) => arbreFilterKeys?.includes(a) && (a !== 'lieu' || avecLieu))
  // Ordre du réglage admin, comme les autres familles du panneau.
  axes.sort((a, b) => (arbreFilterKeys?.indexOf(a) ?? 0) - (arbreFilterKeys?.indexOf(b) ?? 0))
  if (axes.length === 0) return null

  const changerAnnee = (borne: YearBorne, brut: string) => {
    const n = brut.trim() === '' ? null : Number.parseInt(brut, 10)
    const valeur = n === null || Number.isNaN(n) ? null : n
    const min = borne === 'depuis' ? valeur : obs?.anneeMin ?? null
    const max = borne === 'jusque' ? valeur : obs?.anneeMax ?? null
    ecrire(poserAnnees(obs, min, max, bornes))
  }

  const choisirType = (t: TypeLieuAccueil) => {
    if (t === type) return
    // AC3 : des lieux posés d'un autre type ne disparaissent pas sans confirmation.
    if (obs?.lieu && obs.lieu.codes.length > 0) setTypeEnAttente(t)
    else setTypeChoisi(t)
  }
  const confirmerType = () => {
    if (!typeEnAttente) return
    ecrire(retirerLieux(obs))
    setTypeChoisi(typeEnAttente)
    setTypeEnAttente(null)
  }

  const codesPoses = type && obs?.lieu?.type === type ? obs.lieu.codes : []
  const plafondAtteint = codesPoses.length >= MAX_CODES_LIEU
  const basculer = (code: string) => {
    if (!type) return
    const { obs: suivant, refus } = basculerLieu(obs, type, code)
    if (refus === null) ecrire(suivant)
  }

  const moisPoses = (obs?.mois ?? []).map(String)

  const plafond = plafondAtteint && (
    <p role="status" className="text-xs text-gray-700">
      {MAX_CODES_LIEU} lieux au plus : retirez-en un pour en ajouter un autre.
    </p>
  )

  /** AC3 : des lieux posés ne disparaissent pas sans confirmation. En feuille, elle vit dans l'écran
   *  du type, et « Changer de type » y ramène au menu (`revenir`). */
  const confirmation = (revenir?: () => void) =>
    typeEnAttente &&
    codesPoses.length > 0 && (
      <div role="group" aria-label="Changer de type de lieu" className="flex flex-col gap-2 rounded-lg border border-amber-300/70 bg-amber-50/80 p-2 text-xs text-gray-800">
        <p>
          Passer à « {TERRITOIRE_LABELS[typeEnAttente] ?? typeEnAttente} » retire{' '}
          {codesPoses.length > 1 ? `les ${codesPoses.length} lieux choisis` : 'le lieu choisi'}.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              confirmerType()
              revenir?.()
            }}
            className={`rounded-full bg-(--color-accent) px-3 py-1 font-medium text-(--color-on-accent)${revenir ? ' min-h-11' : ''}`}
          >
            Changer de type
          </button>
          <button
            type="button"
            onClick={() => setTypeEnAttente(null)}
            className={`rounded-full border border-field-border/60 bg-white/80 px-3 py-1 font-medium${revenir ? ' min-h-11' : ''}`}
          >
            Annuler
          </button>
        </div>
      </div>
    )

  const blocs: Record<AxeObservation, React.ReactNode> = {
    annees: (
      <fieldset key="annees" className="flex flex-col gap-2 min-w-0">
        <legend className="text-xs font-semibold text-gray-700 mb-1">Années d’observation</legend>
        <YearRangeInputs
          depuis={obs?.anneeMin ?? null}
          jusque={obs?.anneeMax ?? null}
          onChange={changerAnnee}
          placeholders={{
            depuis: bornes ? `Depuis ${bornes.min}` : "Depuis l'année",
            jusque: bornes ? `Jusqu’à ${bornes.max}` : "Jusque l'année",
          }}
          min={bornes?.min ?? ANNEE_MIN_PLAUSIBLE}
          max={bornes?.max ?? ANNEE_MAX_PLAUSIBLE}
          inputMode="numeric"
          widthClass="w-full min-w-0"
          ariaLabels={{ depuis: "Depuis l'année", jusque: "Jusque l'année" }}
          groupClassName="grid grid-cols-2 gap-2"
          commitOnBlur
        />
      </fieldset>
    ),
    mois: enFeuille ? (
      <LigneDeChoix
        key="mois"
        titre="Mois d’observation"
        valeur={resumeLigne('Mois', moisPoses, (v) => MOIS_LONGS[Number(v) - 1] ?? v, 'Tous').valeur}
        recherche={false}
        source={sourceListeFermee({
          options: MOIS_LONGS.map((nom, i) => ({ value: String(i + 1), label: nom })),
          valeurs: moisPoses,
          onChoisir: (v) => ecrire(basculerMois(obs, Number(v))),
          multiple: true,
        })}
        compteEspeces={compteEspeces}
      />
    ) : (
      <fieldset key="mois" className="flex flex-col gap-2 min-w-0">
        <legend className="text-xs font-semibold text-gray-700 mb-1">Mois d’observation</legend>
        {/* Le `fieldset` et sa légende nomment déjà le groupe : pas de second `role="group"`. */}
        <div className="grid grid-cols-6 gap-1.5">
          {MOIS_COURTS.map((court, i) => {
            const m = i + 1
            const coche = obs?.mois.includes(m) ?? false
            return (
              <button
                key={m}
                type="button"
                aria-pressed={coche}
                aria-label={MOIS_LONGS[i]}
                title={MOIS_LONGS[i]}
                onClick={() => ecrire(basculerMois(obs, m))}
                className={`rounded-full border px-1 py-1 text-xs font-medium transition-colors ${
                  coche
                    ? 'bg-(--color-accent) border-(--color-accent) text-(--color-on-accent)'
                    : 'bg-white/70 border-field-border/60 text-gray-800 hover:bg-amber-50/70'
                }`}
              >
                {court}
              </button>
            )
          })}
        </div>
      </fieldset>
    ),
    lieu: type && (
      <fieldset key="lieu" className="flex flex-col gap-2 min-w-0">
        <legend className="text-xs font-semibold text-gray-700 mb-1">Lieu d’observation</legend>
        {typesLieu.length > 1 && enFeuille ? (
          <LigneDeChoix
            titre="Type de lieu"
            valeur={TERRITOIRE_LABELS[type] ?? type}
            recherche={false}
            source={sourceListeFermee({
              options: typesLieu.map((t) => ({ value: t, label: TERRITOIRE_LABELS[t] ?? t })),
              valeurs: [type],
              // Des lieux posés : la confirmation s'affiche DANS l'écran, qui attend (`false`).
              onChoisir: (t) => {
                choisirType(t as TypeLieuAccueil)
                return !(t !== type && codesPoses.length > 0)
              },
              multiple: false,
            })}
            avant={(revenir) => confirmation(revenir)}
            onFermer={() => setTypeEnAttente(null)}
          />
        ) : typesLieu.length > 1 ? (
          <div className="flex items-center gap-2 text-xs text-gray-700">
            <label htmlFor={idType}>Type de lieu</label>
            <select
              id={idType}
              value={type}
              onChange={(e) => choisirType(e.target.value as TypeLieuAccueil)}
              className="min-w-0 flex-1 rounded-md border border-field-border/60 bg-white/80 px-2 py-1 text-xs"
            >
              {typesLieu.map((t) => (
                <option key={t} value={t}>
                  {TERRITOIRE_LABELS[t] ?? t}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <p className="text-xs text-gray-600">{TERRITOIRE_LABELS[type] ?? type}</p>
        )}
        {!enFeuille && confirmation()}
        {enFeuille && !zonesEnErreur ? (
          <LigneSuggestionsEspeces
            titre="Lieux"
            invite={INVITE_LIEU[type]}
            vide="Tous"
            options={options}
            selection={codesPoses}
            libelleHorsOptions={(code) => code}
            onToggle={basculer}
            avecComptes={false}
            chargement={zonesEnChargement}
            compteEspeces={compteEspeces}
            avant={() => plafond}
          />
        ) : zonesEnChargement ? (
          <p role="status" className="text-xs text-gray-500 italic">Chargement des lieux…</p>
        ) : zonesEnErreur ? (
          <p role="status" className="text-xs text-red-700">Les lieux n’ont pas pu être chargés.</p>
        ) : (
          <ChampRangSuggestions
            nom={INVITE_LIEU[type]}
            rang={TERRITOIRE_LABELS[type] ?? type}
            options={options}
            selection={codesPoses}
            libelleHorsOptions={(code) => code}
            onToggle={basculer}
            avecComptes={false}
          />
        )}
        {/* AC5 : le plafond est dit, pas subi. Retirer reste possible. */}
        {plafond}
      </fieldset>
    ),
  }

  return <div className="flex flex-col gap-4">{axes.map((a) => blocs[a])}</div>
}
