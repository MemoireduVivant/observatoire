// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Filtres Liste rouge (décision F4) et statut réglementaire (décision F7) du panneau Filtres de
 * l'accueil Espèce, story `backlog-filtres-especes-5-liste-rouge-reglementaire`.
 *
 *  - **Liste rouge, un seul contrôle** (AC1 à AC4) : sélecteur segmenté des portées activées par
 *    l'admin ET présentes dans les données (absent s'il n'en reste qu'une), sous-sélecteur de région
 *    pour un tenant qui en porte plusieurs, puis les catégories en pastilles, multi-sélection, avec
 *    leur nombre d'espèces. Une portée active à la fois.
 *  - **Réglementaire** (AC6, AC7) : pastilles, ou champ à suggestions au-delà d'une douzaine de
 *    valeurs (celui des rangs, story 4) ; « au moins un des statuts cochés », dit dans le contrôle.
 *
 * ⛔ État : le store (`selectedLrPortee`, `selectedLrRegion`, `selectedRedListCategory`,
 * `selectedStatutReglementaire`), jamais un `useState` : le panneau est monté deux fois (overlay
 * large, tiroir étroit) et l'adresse le reflète (AC10). Les catégories et les statuts s'écrivent
 * par `applyFilterEvent` (toggle multi-sélection).
 *
 * Masqués quand le flux ne porte pas les colonnes de la story 3 (AC8), et le réglementaire quand
 * son domaine a au plus une valeur sur le catalogue entier (AC9).
 *
 * Dans une feuille plein écran (story backlog-smartphone-4, D3, D4), chaque contrôle est une LIGNE
 * qui ouvre un écran de choix : portée et région en choix simple, catégories et statuts en coches
 * (recherche au-delà de 12 statuts). Plus de pastilles dans le menu (P6-4). Mêmes écritures.
 */
import React, { useCallback, useId, useMemo } from 'react'
import { useAppStore } from '@/store/useAppStore'
import ChampRangSuggestions from './ChampRangSuggestions'
import LigneSuggestionsEspeces from './LigneSuggestionsEspeces'
import LigneDeChoix from '@/components/filters/LigneDeChoix'
import { useEcranSuivant } from '@/components/filters/FeuilleEcranSuivant'
import { avecRecherche, resumeLigne, sourceListeFermee, type OptionChoix } from '@/lib/filters/ecranDeChoix'
import { filtresCatalogueDepuisStore } from '@/hooks/useCatalogueEspeces'
import { useCatalogueObservations } from '@/hooks/useSurcoucheObservations'
import { domaineStatutsPartage, optionsStatutsPartage } from '@/lib/especes/catalogueDerivation'
import {
  ADJECTIF_PORTEE,
  LIBELLE_PORTEE_ACCUEIL,
  SEUIL_SUGGESTIONS_REGL,
  categoriesConservees,
  lieuPortee,
  porteeLrEffective,
  porteesLrActivees,
  porteesLrOffertes,
  regionLrEffective,
  reglRendu,
} from '@/lib/especes/filtresStatutsAccueil'
import { libelleRegion } from '@/lib/especes/libellesPorteesLr'
import type { PorteeLrAccueil } from '@/lib/especes/filtresAccueilUrl'
import type { ArbreFilterKey } from '@/lib/filterConfig'
import { IUCN_OFFICIAL, IUCN_OFFICIAL_FALLBACK } from '@/lib/iucnColors'
import { formatNumberFull } from '@/utils/formatters'

interface FiltresStatutsEspecesProps {
  /** Entrées activées par l'admin, dans l'ordre du réglage (`filters_config_arbre`). */
  arbreFilterKeys?: ArbreFilterKey[]
  /** Pied des écrans de choix multiples (« 1 204 espèces », `null` inconnu) : voir `FiltresPanel`. */
  compteEspeces?: string | null
}

const enListe = (v: string | string[] | null | undefined): string[] =>
  v === null || v === undefined ? [] : Array.isArray(v) ? v : [v]

/** Forme du store : une valeur ⇒ chaîne, plusieurs ⇒ tableau, aucune ⇒ `null`. */
const formeStore = (valeurs: string[]): string | string[] | null =>
  valeurs.length === 0 ? null : valeurs.length === 1 ? valeurs[0] : valeurs

const especes = (n: number) => `${formatNumberFull(n)} espèce${n > 1 ? 's' : ''}`

/** Une pastille à bascule : catégorie Liste rouge ou statut réglementaire. */
function Pastille({
  libelle,
  nomAccessible,
  titre,
  nbEspeces,
  cochee,
  couleur,
  onToggle,
}: {
  libelle: string
  nomAccessible: string
  titre?: string
  nbEspeces: number
  cochee: boolean
  couleur?: string
  onToggle: () => void
}) {
  // Une valeur sans espèce sous les autres filtres reste visible (les pastilles ne bougent pas sous
  // les doigts), mais ne se coche pas : elle viderait la liste. Cochée, elle reste décochable.
  const inerte = nbEspeces === 0 && !cochee
  return (
    <button
      type="button"
      aria-pressed={cochee}
      aria-label={`${nomAccessible}, ${especes(nbEspeces)}`}
      title={titre}
      disabled={inerte}
      onClick={onToggle}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors max-w-full ${
        cochee
          ? 'bg-(--color-accent) border-(--color-accent) text-(--color-on-accent)'
          : 'bg-white/70 border-field-border/60 text-gray-800 hover:bg-amber-50/70'
      } disabled:opacity-40 disabled:cursor-not-allowed`}
    >
      {couleur && (
        <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10" style={{ backgroundColor: couleur }} />
      )}
      {/* `min-w-0` : un flex item garde `min-width: auto`, et sans lui l'ellipse ne se déclenche
          jamais. La région repliable du tiroir borne sa largeur (`.collapse-region`). */}
      <span className="min-w-0 truncate">{libelle}</span>
      <span aria-hidden="true" className={`tabular-nums ${cochee ? 'text-white/85' : 'text-gray-500'}`}>
        {formatNumberFull(nbEspeces)}
      </span>
    </button>
  )
}

export default function FiltresStatutsEspeces({ arbreFilterKeys, compteEspeces }: FiltresStatutsEspecesProps) {
  // D3 : le contenant décide. Dans une feuille plein écran, des lignes ; ailleurs, les pastilles.
  const enFeuille = useEcranSuivant() !== null
  // Story `backlog-filtres-especes-7` : domaine sur le catalogue ENTIER, comptes des options sur le
  // catalogue SOUS OBSERVATION (les espèces présentes sous les années, mois et lieux posés).
  const { catalogue, catalogueObs, loading, libellesLr } = useCatalogueObservations()
  const filters = useAppStore((s) => s.filters)
  const setFilter = useAppStore((s) => s.setFilter)
  const applyFilterEvent = useAppStore((s) => s.applyFilterEvent)
  const nomPortee = useId()

  // Domaine lu sur le catalogue ENTIER, une fois par catalogue : poser un filtre ne retire ni une
  // portée, ni une pastille, ni le contrôle (même règle que la valeur unique, story 4).
  const domaine = useMemo(() => domaineStatutsPartage(catalogue), [catalogue])
  const offertes = useMemo(
    () => porteesLrOffertes(domaine, porteesLrActivees(arbreFilterKeys)),
    [domaine, arbreFilterKeys]
  )
  const portee = porteeLrEffective(filters.selectedLrPortee, offertes)
  const region = portee === 'regionale' ? regionLrEffective(filters.selectedLrRegion, domaine) : null
  const avecRegl = reglRendu(domaine, arbreFilterKeys)

  const filtres = useMemo(() => filtresCatalogueDepuisStore(filters), [filters])
  const options = useMemo(
    () => optionsStatutsPartage(catalogueObs, filtres, portee ? { portee, region } : null, domaine),
    [catalogueObs, filtres, portee, region, domaine]
  )

  const categoriesCochees = enListe(filters.selectedRedListCategory)
  const reglCoches = enListe(filters.selectedStatutReglementaire)

  /** AC3 : la nouvelle portée (ou région) garde les catégories cochées qui y existent. */
  const cibler = useCallback(
    (p: PorteeLrAccueil, r: string | null) => {
      const garde = categoriesConservees(enListe(filters.selectedRedListCategory), { portee: p, region: r }, domaine)
      setFilter('selectedLrPortee', p)
      setFilter('selectedLrRegion', r)
      setFilter('selectedRedListCategory', formeStore(garde))
    },
    [filters.selectedRedListCategory, domaine, setFilter]
  )

  const basculerCategorie = (code: string) => {
    if (!portee) return
    // La portée et la région AFFICHÉES deviennent celles du filtre (la portée par défaut n'est
    // écrite nulle part tant qu'aucune catégorie n'est cochée).
    if (filters.selectedLrPortee !== portee) setFilter('selectedLrPortee', portee)
    if ((filters.selectedLrRegion ?? null) !== region) setFilter('selectedLrRegion', region)
    applyFilterEvent({ filterKey: 'selectedRedListCategory', value: code, source: 'FiltreListeRouge' })
  }
  const basculerRegl = (valeur: string) =>
    applyFilterEvent({ filterKey: 'selectedStatutReglementaire', value: valeur, source: 'FiltreReglementaire' })

  // Le panneau dit déjà « Chargement des filtres… » (champs taxo) : rien à ajouter ici.
  if (loading || (!portee && !avecRegl)) return null

  const ordre = (cle: (k: ArbreFilterKey) => boolean) => arbreFilterKeys?.findIndex(cle) ?? -1
  const lrDabord = ordre((k) => k.startsWith('lr_')) <= ordre((k) => k === 'statuts_regl')
  // Story `backlog-lr-regionale-noms-de-lieux` (D1) : un nom de lieu partout où la base en sert un,
  // le libellé générique sinon. Le lieu de la portée active nomme aussi la légende et le groupe.
  const lieuActif = portee ? lieuPortee({ portee, region }, domaine, libellesLr) : null

  if (enFeuille) {
    const libelleCategorie = (code: string) => code
    const optionsCategories: OptionChoix[] = (portee ? options.lr : []).map((o) => {
      const cochee = categoriesCochees.includes(o.value)
      return {
        value: o.value,
        label: o.titre === o.value ? o.value : `${o.titre} (${o.value})`,
        compte: o.nbEspeces,
        // Une valeur sans espèce reste visible, non cochable ; cochée, elle reste décochable.
        inerte: o.nbEspeces === 0 && !cochee,
        couleur: IUCN_OFFICIAL[o.value] ?? IUCN_OFFICIAL_FALLBACK,
      }
    })
    const ligneLr = portee && (
      <fieldset key="lr" className="flex flex-col gap-2 min-w-0">
        <legend className="text-xs font-semibold text-gray-700 mb-1">
          {offertes.length > 1 ? 'Liste rouge' : `Liste rouge ${ADJECTIF_PORTEE[portee]}`}
        </legend>
        {offertes.length > 1 && (
          <LigneDeChoix
            titre="Portée"
            titreEcran="Portée de la Liste rouge"
            valeur={LIBELLE_PORTEE_ACCUEIL[portee]}
            recherche={false}
            source={sourceListeFermee({
              options: offertes.map((p) => ({ value: p, label: LIBELLE_PORTEE_ACCUEIL[p] })),
              valeurs: [portee],
              onChoisir: (p) => {
                const cible = p as PorteeLrAccueil
                if (cible !== portee) cibler(cible, cible === 'regionale' ? regionLrEffective(filters.selectedLrRegion, domaine) : null)
              },
              multiple: false,
            })}
          />
        )}
        {portee === 'regionale' && region !== null && (
          <LigneDeChoix
            titre="Région"
            titreEcran="Région de la Liste rouge"
            valeur={region}
            recherche={false}
            source={sourceListeFermee({
              options: domaine.lr.regions.map((r) => ({ value: r, label: r })),
              valeurs: [region],
              onChoisir: (r) => {
                if (r !== region) cibler('regionale', r)
              },
              multiple: false,
            })}
          />
        )}
        <LigneDeChoix
          titre="Catégories"
          titreEcran={`Catégories de la Liste rouge ${ADJECTIF_PORTEE[portee]}`}
          valeur={resumeLigne('Catégories', categoriesCochees, libelleCategorie, 'Toutes').valeur}
          recherche={false}
          source={sourceListeFermee({ options: optionsCategories, valeurs: categoriesCochees, onChoisir: basculerCategorie, multiple: true })}
          compteEspeces={compteEspeces}
          dataTour="especes.lr-categories"
        />
      </fieldset>
    )
    // AC7 de backlog-filtres-especes-5 : la sémantique est écrite dans le contrôle, ici l'écran.
    const semantiqueRegl = () => <p className="text-sm text-gray-600">Au moins un des statuts cochés.</p>
    const ligneRegl =
      avecRegl &&
      (avecRecherche({ taille: domaine.regl.length }) ? (
        <LigneSuggestionsEspeces
          key="regl"
          titre="Statut réglementaire"
          invite="Tous les statuts réglementaires"
          vide="Tous"
          // Comme le champ : une valeur sans espèce sous les autres filtres n'est pas suggérée.
          options={options.regl.filter((o) => o.nbEspeces > 0)}
          selection={reglCoches}
          libelleHorsOptions={(v) => v}
          onToggle={basculerRegl}
          compteEspeces={compteEspeces}
          avant={semantiqueRegl}
        />
      ) : (
        <LigneDeChoix
          key="regl"
          titre="Statut réglementaire"
          valeur={resumeLigne('Statut réglementaire', reglCoches, (v) => v, 'Tous').valeur}
          recherche={false}
          source={sourceListeFermee({
            options: options.regl.map((o) => {
              const coche = reglCoches.includes(o.value)
              return { value: o.value, label: o.label, compte: o.nbEspeces, inerte: o.nbEspeces === 0 && !coche }
            }),
            valeurs: reglCoches,
            onChoisir: basculerRegl,
            multiple: true,
          })}
          compteEspeces={compteEspeces}
          avant={semantiqueRegl}
        />
      ))
    return <div className="flex flex-col gap-4">{lrDabord ? [ligneLr, ligneRegl] : [ligneRegl, ligneLr]}</div>
  }

  const controleLr = portee && (
    <fieldset key="lr" className="flex flex-col gap-2 min-w-0">
      <legend className="text-xs font-semibold text-gray-700 mb-1">
        {offertes.length > 1 ? 'Liste rouge' : `Liste rouge ${lieuActif ?? ADJECTIF_PORTEE[portee]}`}
      </legend>
      {offertes.length > 1 && (
        <div
          role="radiogroup"
          aria-label="Portée de la Liste rouge"
          className="inline-flex flex-wrap rounded-lg border border-field-border/60 bg-white/60 p-0.5 gap-0.5 self-start"
        >
          {offertes.map((p) => {
            const active = p === portee
            const lieu = lieuPortee({ portee: p, region: null }, domaine, libellesLr)
            return (
              <label
                key={p}
                className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-(--color-accent) ${
                  active ? 'bg-(--color-accent) text-(--color-on-accent)' : 'text-gray-700 hover:bg-amber-50/70'
                }`}
              >
                <input
                  type="radio"
                  name={nomPortee}
                  value={p}
                  checked={active}
                  onChange={() => cibler(p, p === 'regionale' ? regionLrEffective(filters.selectedLrRegion, domaine) : null)}
                  // Le lieu à l'écran, la portée dite aux lecteurs d'écran (AC2).
                  aria-label={lieu ? `Liste rouge ${ADJECTIF_PORTEE[p]}, ${lieu}` : undefined}
                  className="sr-only"
                />
                {lieu ?? LIBELLE_PORTEE_ACCUEIL[p]}
              </label>
            )
          })}
        </div>
      )}
      {portee === 'regionale' && region !== null && (
        <label className="flex items-center gap-2 text-xs text-gray-700">
          <span>Région</span>
          <select
            value={region}
            onChange={(e) => cibler('regionale', e.target.value)}
            className="rounded-md border border-field-border/60 bg-white/80 px-2 py-1 text-xs"
          >
            {domaine.lr.regions.map((r) => (
              <option key={r} value={r}>
                {libelleRegion(r, libellesLr)}
              </option>
            ))}
          </select>
        </label>
      )}
      <div role="group" data-tour="especes.lr-categories" aria-label={`Catégories de la Liste rouge ${lieuActif ?? ADJECTIF_PORTEE[portee]}`} className="flex flex-wrap gap-1.5">
        {options.lr.map((o) => (
          <Pastille
            key={o.value}
            libelle={o.label}
            nomAccessible={o.titre === o.value ? o.value : `${o.titre} (${o.value})`}
            titre={o.titre}
            nbEspeces={o.nbEspeces}
            cochee={categoriesCochees.includes(o.value)}
            couleur={IUCN_OFFICIAL[o.value] ?? IUCN_OFFICIAL_FALLBACK}
            onToggle={() => basculerCategorie(o.value)}
          />
        ))}
      </div>
    </fieldset>
  )

  const controleRegl = avecRegl && (
    <fieldset key="regl" className="flex flex-col gap-2 min-w-0">
      <legend className="text-xs font-semibold text-gray-700 mb-1">Statut réglementaire</legend>
      {/* AC7 : la sémantique est écrite dans le contrôle. */}
      <p className="text-xs text-gray-500">Au moins un des statuts cochés.</p>
      {domaine.regl.length > SEUIL_SUGGESTIONS_REGL ? (
        <ChampRangSuggestions
          nom="Tous les statuts réglementaires"
          rang="Statut réglementaire"
          // Comme les rangs (story 4) : une valeur sans espèce sous les autres filtres n'est pas suggérée.
          options={options.regl.filter((o) => o.nbEspeces > 0)}
          selection={reglCoches}
          libelleHorsOptions={(v) => v}
          onToggle={basculerRegl}
        />
      ) : (
        <div role="group" aria-label="Statuts réglementaires" className="flex flex-wrap gap-1.5">
          {options.regl.map((o) => (
            <Pastille
              key={o.value}
              libelle={o.label}
              nomAccessible={o.label}
              nbEspeces={o.nbEspeces}
              cochee={reglCoches.includes(o.value)}
              onToggle={() => basculerRegl(o.value)}
            />
          ))}
        </div>
      )}
    </fieldset>
  )

  return <div className="flex flex-col gap-4">{lrDabord ? [controleLr, controleRegl] : [controleRegl, controleLr]}</div>
}
