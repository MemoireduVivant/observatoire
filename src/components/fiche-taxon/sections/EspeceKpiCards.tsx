// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * KPI cards de la fiche espèce — 3 cartes (Observations, Communes, Période).
 *
 * Story 8-6 AC5. Composant **pur prop-driven** : aucune dépendance store
 * Zustand (`useFiltersStore`, `useStatsStore`, `applyFilterEvent`). C'est
 * volontaire — la fiche espèce est un contexte de lecture isolé, pas un
 * dashboard configurable (décision du 2026-05-26).
 *
 * Décision archi §4.4 (D1) : pas de KPI "Observateurs uniques" en v0 car non
 * agrégé dans `observatoire_commune`.
 */

import React from 'react'
import { Eye, Home, Calendar, Leaf, MapPin, History } from 'lucide-react'
import { chiffreCourt, dateCourte, formatNumberFull, periodeCourte } from '@/utils/formatters'
import type { EspeceStatsKpi } from '@/types/fiche-espece'
import type { TaxonStatsKpi } from '@/types/fiche-taxon'
import { libelleEspeces, type Provenance } from '@/lib/provenance'
import { KpiCard, classesFor, type KpiVariant } from '@/components/kpi/KpiCard'
import { StatCalqueHote } from '@/components/visu/StatCalqueHote'
import { ChiffresCompacts, CLASSE_CARTE_COMPACTE, CLASSE_FORME_COMPLETE, type EntreeChiffreCompact } from '@/components/kpi/ChiffresCompacts'

/** Libellé de période partagé espèce/taxon (an_min/an_max → "1998–2025"). */
function periodLabelFrom(an_min: number | null, an_max: number | null): string {
  return an_min === null && an_max === null
    ? "Pas d'observation"
    : an_min === an_max
      ? String(an_min)
      : `${an_min}–${an_max}`
}

/**
 * Valeur du KPI « dernière observation » — l'année, ou « Pas d'observation » (jamais « NaN »).
 *
 * ⚠️ **L'ancienneté relative de la story 16-8 a été RETIRÉE le 30/07/2026** (demande PO, capture
 * à l'appui) : plus de « cette année », plus de « il y a N ans », sur AUCUNE surface — fiche
 * espèce, fiche taxon et cadre 2 de `/especes`. Avec elle disparaissent le paramètre
 * `currentYear`, le cas défensif de l'année future et le sous-libellé des cartes.
 *
 * ⛔ **Ne pas la « restaurer » en la recalculant côté appelant.** Une année de plus dans un
 * KPI qui affiche déjà l'année, c'est l'information deux fois ; et le seul appelant possible
 * étant un Client Component, `new Date()` y rouvre l'écart SSR/CSR que 16-8 avait dû traiter.
 */
export function lastObsValue(an_max: number | null): string {
  return an_max === null ? "Pas d'observation" : String(an_max)
}

/**
 * La carte, sa table de variants et `classesFor` vivent dans `src/components/kpi/KpiCard.tsx`
 * depuis la story `backlog-mobile-5-kpi-fiches` (D1) : un seul composant pour les trois fiches.
 * Ré-exporté ici pour les importeurs historiques du type.
 */
export type { KpiVariant }

export interface EspeceKpiCardsProps {
  values: EspeceStatsKpi
  /**
   * Chip de filtres rendu DANS le cadre KPI — overlay absolu coin haut-droite,
   * pour parité avec les autres stats fiche (entonnoir à l'intérieur du cadre,
   * bug 2026-06-21) SANS décaler la grille de chiffres, qui reste centrée dans
   * le cadre. Absent ⇒ aucun overlay (rendu historique inchangé).
   */
  chip?: React.ReactNode
  /** Surface d'accueil — défaut `'fiche'` = rendu historique (AC-A4). */
  variant?: KpiVariant
  /**
   * Total du taxon quand le KPI affiche une PART (story `backlog-filtres-especes-11-heritage-fiche`,
   * AC4, décidé par `totalSiPart`) : « 38 Observations · sur 412 ». Absent ⇒ rendu historique.
   */
  obsSur?: number | null
  /**
   * Le KPI est-il une stat du FLUX (backlog-smartphone-12, F2) ? Vrai ⇒ `data-cadre-stat` : son
   * cadre tombe sous 640 px. Absent pour le KPI épinglé et la variante `cadre` (D6).
   */
  cadreStat?: boolean
  /**
   * Le KPI épinglé est monté dans le bandeau latéral (story `backlog-bandeau-8`, D8-1) : la carte
   * rend EN PLUS la grille compacte, et la requête de conteneur `bandeau` choisit laquelle se voit.
   * Passé par le seul `renderKpiEpingle` des explorables ; absent, DOM d'avant la story à l'octet.
   */
  dansLeBandeauLateral?: boolean
}

/**
 * Story backlog-smartphone-8 (AC7) : la carte KPI est HÔTE du calque de son entonnoir, et
 * seulement quand un entonnoir (`chip`) est monté : sans lui (variant `cadre`), le DOM reste
 * celui d'avant au caractère près (`KpiCard.cadre.test.tsx`).
 */
function RacineKpi({
  chip,
  cadreStat = false,
  compacte = false,
  children,
}: { chip?: React.ReactNode; cadreStat?: boolean; compacte?: boolean; children: React.ReactNode }) {
  // backlog-bandeau-8 (D8-5, D8-6) : dans le bandeau latéral, rembourrage de 12 px, et une bande en
  // tête de carte quand l'entonnoir ou la pilule d'état est RENDU (`FicheChipBadge` rend `null` sans
  // filtre : le coin vide ne réserve rien).
  const classes = compacte
    ? `modern-card shadow-xl fade-in-up ${CLASSE_CARTE_COMPACTE} @max-md/bandeau:has-[[data-coin-kpi]>*]:pt-10`
    : 'modern-card shadow-xl fade-in-up'
  // backlog-smartphone-12 (F2, D6) : en flux, le KPI est une stat et perd son cadre sous 640 px.
  // Sans `cadreStat` (KPI épinglé, variant `cadre`), aucun attribut : DOM d'avant.
  const marque = cadreStat ? { 'data-cadre-stat': '' } : {}
  return chip
    ? <StatCalqueHote className={classes} {...marque}>{children}</StatCalqueHote>
    : <div className={classes} {...marque}>{children}</div>
}

/** Le coin de l'entonnoir, dans la carte. Marqué sous la forme compacte seulement (D8-6). */
function CoinKpi({ compacte, children }: { compacte: boolean; children: React.ReactNode }) {
  return compacte
    ? <div className="absolute top-3 right-3 z-10" data-coin-kpi="">{children}</div>
    : <div className="absolute top-3 right-3 z-10">{children}</div>
}

/**
 * Sous la prop seulement : la forme d'aujourd'hui, masquée dans le bandeau latéral, puis la grille
 * compacte. Sans elle, les enfants tels quels (DOM d'avant la story). `entrees` est paresseux : rien
 * n'est construit hors du bandeau latéral.
 */
function ChiffresDeLaCarte({ compacte, entrees, children }: { compacte: boolean; entrees: () => EntreeChiffreCompact[]; children: React.ReactNode }) {
  if (!compacte) return <>{children}</>
  return (
    <>
      <div className={CLASSE_FORME_COMPLETE}>{children}</div>
      <ChiffresCompacts entrees={entrees()} />
    </>
  )
}

/** La cellule « Obs. » des deux fiches (D8-3) : « sur N » en précision sous une part. */
function entreeObservations(nbObs: number, obsSur: number | null): EntreeChiffreCompact {
  return {
    valeur: chiffreCourt(nbObs),
    libelleCourt: 'Obs.',
    libelleComplet: libellesObservations(obsSur).label,
    precision: libellesObservations(obsSur).sublabel,
  }
}

/** Les quatre chiffres compacts de la fiche espèce (D8-3), lus dans les valeurs déjà affichées. */
export function entreesEspece({ nb_obs, nb_communes, an_min, an_max }: EspeceStatsKpi, obsSur: number | null): EntreeChiffreCompact[] {
  return [
    entreeObservations(nb_obs, obsSur),
    { valeur: chiffreCourt(nb_communes), libelleCourt: 'Communes', libelleComplet: 'Communes' },
    { valeur: periodeCourte(an_min, an_max), libelleCourt: 'Période', libelleComplet: "Période d'observation" },
    { valeur: dateCourte(an_max, null), libelleCourt: 'Dernière obs.', libelleComplet: 'Dernière observation' },
  ]
}

/** Les quatre chiffres compacts de la fiche taxon (D8-3). */
export function entreesTaxon(
  { nb_obs, nb_especes, an_min, an_max, nb_zones }: TaxonStatsKpi,
  obsSur: number | null,
  provenance: Provenance | null,
): EntreeChiffreCompact[] {
  const libEspeces = libelleEspeces('Espèces présentes', provenance)
  // Le libellé court est un compteur d'espèces lui aussi : il passe par `libelleEspeces` (garde G3).
  const libCourt = libelleEspeces('Espèces', provenance)
  return [
    entreeObservations(nb_obs, obsSur),
    { valeur: chiffreCourt(nb_especes), libelleCourt: libCourt.libelle, libelleComplet: libEspeces.libelle, precision: libEspeces.qualificatif },
    { valeur: periodeCourte(an_min, an_max), libelleCourt: 'Période', libelleComplet: "Période d'observation" },
    { valeur: chiffreCourt(nb_zones), libelleCourt: 'Zones', libelleComplet: "Zones d'observation" },
  ]
}

/** Libellé et sous-libellé de la carte « Observations » : la part sous filtre, le total sinon. */
function libellesObservations(obsSur: number | null): { label: string; sublabel: string | null } {
  return obsSur === null
    ? { label: 'Observations totales', sublabel: null }
    : { label: 'Observations', sublabel: `sur ${formatNumberFull(obsSur)}` }
}

export default function EspeceKpiCards({ values, chip, variant = 'fiche', obsSur = null, cadreStat = false, dansLeBandeauLateral = false }: EspeceKpiCardsProps) {
  const { nb_obs, nb_communes, an_min, an_max } = values

  // ⚠️ Lu UNE fois et appliqué aux 4 cartes : cf. `KpiVariantClasses.icon`. `null` ⇒ chaque
  // `icon={ico && …}` vaut `null`, et la rangée ne rend aucune icône (variant `'cadre'`).
  const ico = classesFor(variant).icon
  const periodLabel = periodLabelFrom(an_min, an_max)
  const obs = libellesObservations(obsSur)

  return (
    <RacineKpi chip={chip} cadreStat={cadreStat} compacte={dansLeBandeauLateral}>
      {chip && <CoinKpi compacte={dansLeBandeauLateral}>{chip}</CoinKpi>}
      <ChiffresDeLaCarte compacte={dansLeBandeauLateral} entrees={() => entreesEspece(values, obsSur)}>
      <div className={classesFor(variant).grid}>
      <KpiCard
        icon={ico && <Eye size={ico.size} className={ico.className} color="var(--color-accent-ink-site)" aria-hidden="true" />}
        value={formatNumberFull(nb_obs)}
        label={obs.label}
        sublabel={obs.sublabel}
        variant={variant}
      />
      <KpiCard
        icon={ico && <Home size={ico.size} className={ico.className} color="var(--color-accent-ink-site)" aria-hidden="true" />}
        value={formatNumberFull(nb_communes)}
        label="Communes"
        variant={variant}
      />
      <KpiCard
        icon={ico && <Calendar size={ico.size} className={ico.className} color="var(--color-accent-ink-site)" aria-hidden="true" />}
        value={periodLabel}
        label="Période d'observation"
        variant={variant}
      />
      <KpiCard
        icon={ico && <History size={ico.size} className={ico.className} color="var(--color-accent-ink-site)" aria-hidden="true" />}
        value={lastObsValue(an_max)}
        label="Dernière observation"
        variant={variant}
      />
      </div>
      </ChiffresDeLaCarte>
    </RacineKpi>
  )
}

/* ────────────────────────────────────────────────────────────────────────────
 * KPI cards de la fiche taxon supra (Story 9-7, AC3).
 *
 * Même rendu visuel que `<EspeceKpiCards>` (réutilise `KpiCard`), mais 4 KPI : le
 * « nb espèces présentes » remplace « Communes » (marqueur identitaire supra,
 * UX §6.1) et un KPI « nb zones » est ajouté. Composant pur prop-driven, aucune
 * dépendance store (même discipline qu'Epic 8).
 * ──────────────────────────────────────────────────────────────────────────── */

export interface TaxonKpiCardsProps {
  values: TaxonStatsKpi
  /** Chip de filtres rendu DANS le cadre KPI (cf. `EspeceKpiCardsProps.chip`). */
  chip?: React.ReactNode
  /** Surface d'accueil — défaut `'fiche'` = rendu historique (AC-A4). */
  variant?: KpiVariant
  /**
   * Provenance RÉSOLUE du tenant (story A5a) — passée par `TaxonKpiSurface`, jamais lue ici par
   * un hook : ce composant reste pur. Absente ⇒ libellé et rendu historiques.
   */
  provenance?: Provenance | null
  /** Total du taxon quand le KPI affiche une part (cf. `EspeceKpiCardsProps.obsSur`). */
  obsSur?: number | null
  /** Stat du flux sans cadre sous 640 px (cf. `EspeceKpiCardsProps.cadreStat`). */
  cadreStat?: boolean
  /** Forme compacte du bandeau latéral (cf. `EspeceKpiCardsProps.dansLeBandeauLateral`). */
  dansLeBandeauLateral?: boolean
}

export function TaxonKpiCards({ values, chip, variant = 'fiche', provenance = null, obsSur = null, cadreStat = false, dansLeBandeauLateral = false }: TaxonKpiCardsProps) {
  const { nb_obs, nb_especes, an_min, an_max, nb_zones } = values
  const libEspeces = libelleEspeces('Espèces présentes', provenance)

  // ⚠️ Lu UNE fois et appliqué aux 4 cartes : cf. `KpiVariantClasses.icon` (`null` ⇒ aucune).
  const ico = classesFor(variant).icon
  const periodLabel = periodLabelFrom(an_min, an_max)
  const obs = libellesObservations(obsSur)

  return (
    <RacineKpi chip={chip} cadreStat={cadreStat} compacte={dansLeBandeauLateral}>
      {chip && <CoinKpi compacte={dansLeBandeauLateral}>{chip}</CoinKpi>}
      <ChiffresDeLaCarte compacte={dansLeBandeauLateral} entrees={() => entreesTaxon(values, obsSur, provenance)}>
      <div className={classesFor(variant).grid}>
        <KpiCard
          icon={ico && <Eye size={ico.size} className={ico.className} color="var(--color-accent-ink-site)" aria-hidden="true" />}
          value={formatNumberFull(nb_obs)}
          label={obs.label}
          sublabel={obs.sublabel}
          variant={variant}
        />
        <KpiCard
          icon={ico && <Leaf size={ico.size} className={ico.className} color="var(--color-accent-ink-site)" aria-hidden="true" />}
          value={formatNumberFull(nb_especes)}
          label={libEspeces.libelle}
          sublabel={libEspeces.qualificatif}
          variant={variant}
        />
        <KpiCard
          icon={ico && <Calendar size={ico.size} className={ico.className} color="var(--color-accent-ink-site)" aria-hidden="true" />}
          value={periodLabel}
          label="Période d'observation"
          variant={variant}
        />
        <KpiCard
          icon={ico && <MapPin size={ico.size} className={ico.className} color="var(--color-accent-ink-site)" aria-hidden="true" />}
          value={formatNumberFull(nb_zones)}
          label="Zones d'observation"
          variant={variant}
        />
      </div>
      </ChiffresDeLaCarte>
    </RacineKpi>
  )
}
