// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Contrôle « Affiner sous ce <rang> » de la fiche TAXON SUPRA (Epic 17, story 17-5 —
 * AC-A6). PREMIER axe `single` câblé en présentation (le réducteur `reduceSingle` est
 * câblé en prod côté moteur, 17-1/17-5).
 *
 * RÈGLE D'OR A6 (piège n°2) : **ce qui NAVIGUE est un lien, ce qui FILTRE est un
 * contrôle ; jamais le même habit.** Ce composant est un CONTRÔLE (radiogroup) — il
 * AFFINE l'affichage sous le périmètre courant, il ne change PAS de taxon. Le fil
 * d'Ariane (au-dessus, navigant) reste le SEUL endroit où l'on ouvre une autre fiche.
 * AUCUN `<a href>` / `<Link>` / `<FicheTaxonLink>` ici (apparence contrôle, jamais lien).
 *
 * Habillage (AC-A6) : (a) label PAR LE VERBE rang-dynamique ; (b) ancrage SOUS le fil
 * (retrait + puce « ↳ ») ; (c) défaut explicite « Toute la <rang> (X) » présélectionné ;
 * (d) chip de filtre actif réversible ; (e) microcopy levant l'ambiguïté affiner≠naviguer ;
 * (f) comportement radio mono-sélection (radios natifs → clavier + lecteur d'écran gratuits).
 *
 * Invariant anti-vide (AC-9.7.3) : NON dédoublé ici (source unique = `reduceSingle` dans
 * le moteur). On émet la valeur + le `domain` ; le réducteur neutralise une valeur
 * hors-domaine. Re-sélection de la valeur active OU choix « Toute la <rang> » → défaut `null`.
 */
import { RANG_ORDER, type TaxonRangSupra } from '@/lib/taxonRang'
import { X } from 'lucide-react'
import { nomAffichableTaxon, type NomAffichable, type RangNomme } from '@/lib/nomsFr/nomAffichableTaxon'

export interface FicheAffinerSousTaxonProps {
  /** Rang supra de la fiche — résout le label-verbe + l'intitulé du défaut. */
  rang: TaxonRangSupra
  /** Nom du taxon courant (lb_nom) : « Toute la famille (Pies-grièches) », nommé au rendu. */
  lbNom: string
  /**
   * Sous-groupes disponibles (domaine, ≥2, garanti par `availableAxes` côté appelant). Valeurs
   * LATINES du rang immédiatement inférieur (`taxoSubgroupCol`) : binômes d'espèce sous une famille.
   */
  subgroups: string[]
  /** Sous-groupe actif (forme single = `filters.taxo?.[0] ?? null`). `null` = « tout ». */
  value: string | null
  /** Émet l'application du filtre (le parent y joint le `domain` + `source`). `null` = défaut. */
  onApply: (value: string | null) => void
}

/** Label PAR LE VERBE, rang-dynamique (AC-A6 a) — JAMAIS « Groupe taxonomique ». */
const AFFINER_LABEL: Record<TaxonRangSupra, string> = {
  regne: 'Affiner sous ce règne',
  phylum: 'Affiner sous cet embranchement',
  classe: 'Affiner sous cette classe',
  ordre: 'Affiner sous cet ordre',
  famille: 'Affiner sous cette famille',
}

/** Intitulé du défaut « tout » rang-dynamique (AC-A6 c) — genre/élision corrects. */
const TOUT_LABEL: Record<TaxonRangSupra, (nom: string) => string> = {
  regne: (n) => `Tout le règne (${n})`,
  phylum: (n) => `Tout l'embranchement (${n})`,
  classe: (n) => `Toute la classe (${n})`,
  ordre: (n) => `Tout l'ordre (${n})`,
  famille: (n) => `Toute la famille (${n})`,
}

/**
 * Rang des sous-groupes : le rang supra immédiatement inférieur, l'ESPÈCE sous une famille (le genre
 * n'est pas dans les VMs). Miroir d'affichage de `taxoSubgroupCol` (`taxonRang.ts`), qui reste la
 * seule source de la COLONNE filtrée.
 */
function rangDesSousGroupes(rang: TaxonRangSupra): RangNomme {
  return RANG_ORDER[RANG_ORDER.indexOf(rang) + 1] ?? 'espece'
}

const COLLATEUR_FR = new Intl.Collator('fr')

/** Le nom affiché d'une pilule : français d'abord, latin en second (romain au-dessus du genre). */
function NomPilule({ nom }: { nom: NomAffichable }) {
  return (
    <>
      <span className={nom.secondaire === null && nom.italique ? 'italic' : undefined}>{nom.principal}</span>
      {nom.secondaire !== null && (
        <span data-testid="fiche-affiner-latin" className={`ml-1 opacity-60 font-normal${nom.italique ? ' italic' : ''}`}>
          {nom.secondaire}
        </span>
      )}
    </>
  )
}

export default function FicheAffinerSousTaxon({
  rang,
  lbNom,
  subgroups,
  value,
  onApply,
}: FicheAffinerSousTaxonProps) {
  const verb = AFFINER_LABEL[rang]
  // Série `backlog-noms-fr` (D-N1, D-N10) : le taxon courant et ses sous-groupes s'affichent par
  // leur nom français, le latin en second ; la VALEUR émise reste latine (D-N2).
  const toutLabel = TOUT_LABEL[rang](nomAffichableTaxon({ rang, latin: lbNom }).principal)
  const rangEnfant = rangDesSousGroupes(rang)
  const nommer = (latin: string) => nomAffichableTaxon({ rang: rangEnfant, latin })
  // Options : « tout » (null) en tête (AC-A6 c) + sous-groupes triés sur le nom AFFICHÉ (trié sur le
  // latin, une liste traduite se lirait dans un ordre arbitraire).
  const options: Array<{ key: string; nom: NomAffichable | null; label: string; val: string | null }> = [
    { key: '__tout__', nom: null, label: toutLabel, val: null },
    ...subgroups
      .map((s) => ({ key: s, nom: nommer(s), label: nommer(s).principal, val: s }))
      .sort((a, b) => COLLATEUR_FR.compare(a.label, b.label) || COLLATEUR_FR.compare(a.key, b.key)),
  ]
  const nomActif = value !== null ? nommer(value) : null

  return (
    // Ancrage SOUS le fil (AC-A6 b) : retrait + bordure + puce « ↳ ». Pas un pair flottant
    // des filtres lieu/mois/année (qui vivent dans la zone Filtres).
    <div
      data-testid="fiche-affiner-taxo"
      className="mt-2 pl-3 border-l-2 border-[var(--color-accent)]/30 flex flex-col gap-1.5"
    >
      <div className="flex items-center gap-2 flex-wrap">
        <span aria-hidden="true" className="text-[var(--color-accent-ink-site)] font-mono text-sm">↳</span>
        <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">{verb}</span>
        {/* Chip de filtre actif réversible (AC-A6 d) — libellé = sous-groupe choisi. */}
        {value !== null && (
          <span
            className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs text-(--color-on-accent) bg-[var(--color-accent)]"
            data-testid="fiche-affiner-taxo-chip"
          >
            <span className="font-medium">Affiné&nbsp;:</span>
            <span className={`opacity-90${nomActif?.secondaire === null && nomActif.italique ? ' italic' : ''}`}>{nomActif?.principal}</span>
            <button
              type="button"
              onClick={() => onApply(null)}
              aria-label={`Retirer l'affinage ${nomActif?.principal}`}
              className="ml-1 flex items-center justify-center w-5 h-5 rounded-full text-white/80 hover:text-white hover:bg-black/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 transition-colors"
            >
              <X size={11} aria-hidden="true" />
            </button>
          </span>
        )}
      </div>

      {/* Radiogroup mono-sélection (AC-A6 f) — radios NATIFs (clavier fléché + lecteur
          d'écran gratuits, pattern docs/accessibility.md). Input sr-only + label-pill stylé. */}
      <fieldset className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto" aria-label={verb}>
        {options.map((opt) => {
          const checked = opt.val === value
          return (
            <label
              key={opt.key}
              className={`cursor-pointer px-2.5 py-1 text-xs font-medium rounded-full border transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--color-accent)] has-[:focus-visible]:ring-offset-1 ${
                checked
                  ? 'bg-[var(--color-accent)] text-(--color-on-accent) border-[var(--color-accent)]'
                  : 'bg-white text-gray-700 border-gray-300 hover:bg-[color-mix(in_srgb,var(--color-accent)_15%,transparent)] hover:border-[var(--color-accent)] hover:text-[var(--color-accent-ink-site)]'
              }`}
            >
              <input
                type="radio"
                name="fiche-affiner-taxo"
                className="sr-only"
                checked={checked}
                onChange={() => onApply(opt.val)}
              />
              {opt.nom ? <NomPilule nom={opt.nom} /> : opt.label}
            </label>
          )
        })}
      </fieldset>

      {/* Microcopy (AC-A6 e) — lève l'ambiguïté affiner ≠ naviguer (piège n°2). */}
      <p className="text-xs text-muted-text italic">
        Réduit l&apos;affichage à un sous-groupe. Pour ouvrir la fiche d&apos;un taxon,
        utilisez le fil d&apos;Ariane ou l&apos;arbre.
      </p>
    </div>
  )
}
