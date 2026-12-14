// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Type d'événement de filtre PROPRE à la fiche (Epic 15, AD11, 2026-06-09).
 *
 * Le `FilterEvent` territoire (`src/types/index.ts`) est keyé
 * `filterKey: keyof FilterState`, SANS clé territoire → non réutilisable pour la
 * fiche : le réutiliser élargirait `FilterState` (= CS4). La fiche émet donc son
 * PROPRE événement, taggé sur l'AXE — vocabulaire `Axis` partagé (source unique
 * dans `src/lib/fiches/types.ts`), ré-exporté ici.
 *
 * Consommé par 15-7 (charts) et 15-6 (moteur), JAMAIS le `FilterEvent`
 * territoire. Vit dans `src/types/fiche.ts` (isolation contexte lecture fiche,
 * cohérent avec la divergence assumée `useFicheTaxonData`/`useFicheEspeceData`
 * vs store Zustand).
 */
import type { Axis, FicheAnneeRange, TaxoFilterCol } from '@/lib/fiches/types'
import type { PerimetreEspece } from '@/lib/fiches/perimetreEspece'

export type { Axis, FicheAnneeRange, TaxoFilterCol }

/**
 * Axes effectivement filtrables par TOGGLE discret depuis une fiche : la
 * temporalité (mois) ou la géographie (territoire). La taxonomie est toujours
 * ancrée sur une fiche espèce/taxon → jamais émise comme filtre.
 */
export type FicheFilterAxis = Extract<Axis, 'temporal' | 'geographic'>

/**
 * Événement de filtre fiche — union DISCRIMINÉE sur `axis` (extension additive
 * prep-postEpic15-6, prep-postepic16-10). Trois formes irréductibles :
 *  - axes toggle DISCRETS (`temporal`/`geographic`) → `value` scalaire (toggle
 *    intelligent via `toggleMultiValue`) ;
 *  - axe `'annee'` → `value` = PLAGE `{ min, max }` (la BORNE de cadrage, bornes
 *    ouvertes par null) — POSE-plage, jamais émise par un clic chart ;
 *  - axe `'anneeSelect'` → `value` = ANNÉE scalaire (le SET multi cliqué, toggle
 *    cumulatif via `toggleMultiValue` — strict miroir `selectedAnnee` territoire,
 *    prep-postepic16-10). C'est ce que produit DÉSORMAIS un clic année (T2).
 *
 * `'annee'`/`'anneeSelect'` sont des discriminants PROPRES à l'événement de filtre,
 * volontairement ABSENTS du vocabulaire de rendu `Axis` (`src/lib/fiches/types.ts`) :
 * ce sont des champs d'état additifs (DR6), PAS des axes de visualisation émetteurs.
 */
export type FicheFilterEvent =
  | {
      /** `'temporal'` (mois) ou `'geographic'` (territoire) — toggle discret. */
      axis: FicheFilterAxis
      value: string | number | null
      /** Composant émetteur. */
      source: string
      /**
       * `'geographic'` seulement : type de territoire du code (story `backlog-filtres-especes-8`).
       * Un type différent de celui de la sélection courante la remplace (un seul type par sélection).
       */
      typeLieu?: string
    }
  | {
      /** `'annee'` — plage continue / BORNE (prep-postEpic15-6, DR6). */
      axis: 'annee'
      value: FicheAnneeRange
      /** Composant émetteur. */
      source: string
    }
  | {
      /** `'anneeSelect'` — toggle additif du SET d'années (prep-postepic16-10). */
      axis: 'anneeSelect'
      value: number
      /** Composant émetteur. */
      source: string
    }
  | {
      /**
       * `'taxo'` — axe `single` « Affiner sous ce taxon » (story 17-5, A5/A6).
       * Set EXCLUSIF (`reduceSingle`). `domain` = sous-groupes DISPONIBLES dans la
       * matière grain-ligne (rang immédiatement inférieur, Q4) : passé pour activer
       * l'invariant anti-zéro DANS le réducteur (`?taxo=Inexistant` → défaut `null`,
       * jamais un singleton hors-domaine qui filtrerait tout — AC-9.7.3). `value=null`
       * ou re-clic de la valeur active → défaut « toute la famille ».
       */
      axis: 'taxo'
      value: string | null
      domain?: readonly string[]
      /**
       * Colonne taxonomique ciblée (story 18-9, Option B). ABSENT ⇒ chemin dropdown 17-5
       * (sous-niveau immédiat du rang, rétro-compat dure). Posé par un clic de drill-down
       * chart (`'ordre'`/`'famille'` du sunburst) → l'accesseur route sur cette colonne.
       */
      col?: TaxoFilterCol
      /** Composant émetteur. */
      source: string
    }
  | {
      /** `'listeRouge'` — axe `multi` (catégories LR non-exclusives, story 17-5). */
      axis: 'listeRouge'
      value: string | null
      /** Composant émetteur. */
      source: string
    }
  | {
      /** `'statutReglementaire'` — axe `multi` (tags réglementaires, story 17-5). */
      axis: 'statutReglementaire'
      value: string | null
      /** Composant émetteur. */
      source: string
    }
  | {
      /**
       * `'perimetreEspece'` : l'espèce seule ou avec ses sous-espèces (story
       * `backlog-fiche-espece-perimetre-sous-especes`). POSE la valeur (jamais un toggle) : émis par
       * le contrôle segmenté du bloc « Observations », retiré par la pastille ou « Tout effacer ».
       */
      axis: 'perimetreEspece'
      value: PerimetreEspece
      /** Composant émetteur. */
      source: string
    }
  | {
      /**
       * `'groupe'` — axe `multi` `group2_inpn` (story 18-9). Toggle cumulatif (clic empile,
       * re-clic retire), strict miroir `selectedGroup2` territoire (`MULTI_FILTERS`). Émis par
       * un clic sur `dim:'group2'` (heatmap groupe, légendes drilldown). `value=null` ⇒ reset axe.
       */
      axis: 'groupe'
      value: string | null
      /** Composant émetteur. */
      source: string
    }
