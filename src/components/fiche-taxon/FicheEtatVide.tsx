// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * État vide DIGNE de la fiche explorable (Epic 15, story 15-10a — AC4 / D4 ;
 * glissement sémantique supra ajouté en 15-10b).
 *
 * ⚠️ Codé EN PREMIER : le vide est un **état nominal du cœur**,
 * pas une finition. Quand un filtre (territoire rare × période) produit 0 observation
 * — « Grenouille rousse à Antrain » — la zone stats n'affiche JAMAIS un graphe blanc
 * (faux signal anesthésiant), mais une **phrase éditoriale** + un bouton de sortie
 * (« réinitialiser le lieu »).
 *
 * Composant pur prop-driven (aucun store) : le parent (binding) décide quand le
 * monter et fournit le `onReset`. Réutilisable espèce ET taxon supra (15-10b) — la
 * nuance « rencontrée » (espèce) / « recensée » (supra) est dérivée du `grain` via la
 * constante unique `FICHE_GRAIN_COPY` (D4), jamais dupliquée surface par surface.
 */

import React from 'react'
import { MapPinOff, RotateCcw } from 'lucide-react'
import { FICHE_GRAIN_COPY, type FicheGrain } from '@/lib/fiches/ficheGrainCopy'
import { nomAffichableValeur } from '@/lib/nomsFr/nomAffichableTaxon'

export interface FicheEtatVideProps {
  /**
   * Nom du taxon consulté, qui contextualise la phrase. Grain `supra` : le `lb_nom` LATIN, nommé ici
   * (série `backlog-noms-fr`, D-N1 : « Aucune observation d'Oiseaux », en romain, D-N10). Grain
   * `espece` : le nom tel que l'appelant le passe, en italique (le binôme latin d'aujourd'hui).
   */
  nom?: string
  /**
   * Grain `espece` : le nom français de l'espèce (`nomFrancaisEspece`), quand elle en a un. La
   * phrase dit alors « de Citron (*Gonepteryx rhamni*) » ; sans lui, le binôme seul, en italique.
   */
  nomFrancais?: string | null
  /**
   * Sortie de l'état vide. Le binding y câble `resetGeographic` (sortie `'lieu'`) ou `reset`
   * (sortie `'tout'`) du store fiche, selon `derived.sortieEtatVide`.
   */
  onReset: () => void
  /**
   * Ce que le bouton réinitialise (story `backlog-fiche-filtre-sous-seuil`) : `'lieu'` si le lieu est
   * le seul filtre posé, `'tout'` sinon. Le libellé doit dire ce que le clic fait : une année cliquée
   * sans lieu affichait « Réinitialiser le lieu », un bouton sans effet.
   */
  sortie?: 'lieu' | 'tout'
  /**
   * Grain de la fiche (15-10b / D4) — pilote le glissement sémantique « rencontrée »
   * (espèce) / « recensée » (supra). Défaut `'espece'` (rétro-compat 15-10a).
   */
  grain?: FicheGrain
  /**
   * Cause nommée (story `backlog-filtres-especes-11-heritage-fiche`, AC7), produite par
   * `causeEtatVide` : « dans Vimeu en mai, de 2015 à 2025 ». Absente ou vide ⇒ phrase générique d'avant.
   */
  cause?: string
  /**
   * Une sortie par filtre posé (AC7). Rendues seulement à partir de DEUX filtres : avec un seul, le
   * bouton principal est déjà cette sortie.
   */
  sorties?: { libelle: string; onClick: () => void }[]
}

/** « de » élidé devant une voyelle (« d'Oiseaux », « d'Aves ») ; jamais devant un h, muet ou aspiré selon le mot. */
const VOYELLE_INITIALE = /^[aeiouyàâäéèêëîïôöùûüÿæœ]/i

export default function FicheEtatVide({ nom, nomFrancais, onReset, sortie = 'lieu', grain = 'espece', cause = '', sorties = [] }: FicheEtatVideProps) {
  const copy = FICHE_GRAIN_COPY[grain]
  const nomNet = nom?.trim() ?? ''
  // Série `backlog-noms-fr` (D-N1, D-N10) : un taxon supra se lit par son nom français, en romain ;
  // sans nom français, son latin, en romain aussi (rang supra). L'espèce garde l'italique.
  const nomLu = grain === 'supra' && nomNet ? nomAffichableValeur(nomNet).principal : nomNet
  // Espèce nommée en français (backlog-noms-fr-4) : le nom d'abord, le binôme en second, en italique.
  const nomFr = grain === 'espece' ? nomFrancais?.trim() || null : null
  const sujet = nomLu
    ? grain === 'supra'
      ? <span data-testid="fiche-etat-vide-nom">{nomLu}</span>
      : nomFr
        ? <>{nomFr} (<em>{nomLu}</em>)</>
        : <em>{nomLu}</em>
    : copy.defautSujet
  const lu = nomFr ?? nomLu
  const de = lu && VOYELLE_INITIALE.test(lu) ? "d'" : 'de '
  return (
    <section
      data-section-key="etat-vide"
      data-testid="fiche-etat-vide"
      className="modern-card p-6 flex flex-col items-center text-center gap-3"
      role="status"
      aria-live="polite"
    >
      <MapPinOff size={28} aria-hidden="true" style={{ color: 'var(--color-accent-ink-site)' }} />
      <h2 className="text-lg font-semibold" style={{ color: 'var(--color-primary-ink-site)' }}>
        Aucune observation sur ce filtre
      </h2>
      {cause ? (
        <p className="text-sm text-gray-600 max-w-prose">
          Aucune observation {de}{sujet} {copy.observeePP} {cause}. Retirez un filtre pour retrouver
          des observations.
        </p>
      ) : (
        <p className="text-sm text-gray-600 max-w-prose">
          Aucune observation {de}{sujet} {copy.observeePP} sur ce territoire pour la
          période choisie. Le filtre est peut-être trop étroit : élargissez-le pour
          retrouver la vue complète.
        </p>
      )}
      {sorties.length >= 2 && (
        <ul className="flex flex-wrap justify-center gap-2" aria-label="Retirer un filtre">
          {sorties.map((s) => (
            <li key={s.libelle}>
              <button
                type="button"
                onClick={s.onClick}
                className="rounded-full border px-3 py-1 text-xs font-medium transition-colors hover:bg-white/60"
                style={{ borderColor: 'var(--color-primary)', color: 'var(--color-primary-ink-site)' }}
              >
                {s.libelle}
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={onReset}
        className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-(--color-on-primary) transition-opacity hover:opacity-90"
        style={{ background: 'var(--color-primary)' }}
      >
        <RotateCcw size={16} aria-hidden="true" />
        {sortie === 'tout' ? 'Réinitialiser les filtres' : 'Réinitialiser le lieu'}
      </button>
    </section>
  )
}
