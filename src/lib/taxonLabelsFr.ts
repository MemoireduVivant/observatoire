// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Traductions françaises des **valeurs** de rangs taxonomiques supra (règne →
 * famille), aplaties par `lb_nom` — Story 18-43, source déplacée par
 * `backlog-noms-fr-1` (2026-10-21).
 *
 * ⚠️ CE FICHIER N'EST PLUS LA SOURCE. La seule source des noms français de taxons est
 * le fichier de données `src/lib/nomsFr/noms-fr.tsv` (colonnes `cd_ref`, `rang`,
 * `lb_nom`, `nom_fr`, `source`), relisible sans lire le code ; `npm run noms-fr:generer`
 * en tire `src/lib/nomsFr/nomsFr.genere.ts`. Ce module en garde l'export historique,
 * aplati, pour ses consommateurs (`translateTaxonLabel`, `projeterTable`, `labelFit`).
 * Pour afficher un taxon, passer par `nomAffichableTaxon` (`src/lib/nomsFr/`), qui
 * cherche par `(rang, lb_nom)`. Guide de relecture : `docs/conventions/noms-francais.md`.
 *
 * Décisions toujours valables (Option B) : PAS de table
 * SQL, PAS de colonne VM, PAS de `nom_vern` TaxRef supra lu à l'exécution. TaxRef est
 * fiable pour les espèces mais lacunaire et incohérent au-dessus (NULL hors Animalia,
 * singulier/pluriel variable, listes) ; une traduction en base ferait diverger les
 * instances selon leur TaxRef. Un fichier du dépôt est IDENTIQUE partout par construction.
 *
 * CLÉ = `lb_nom` latin TaxRef **capitalisé exact** (« Animalia », « Insecta »).
 * Lookup STRICT (pas de normalisation accent/casse) → déterministe. Un même `lb_nom` ne
 * peut porter qu'un nom français, tous rangs confondus : le générateur refuse le
 * contraire, l'aplati reste donc sans ambiguïté.
 *
 * RÉGIME : univers **ouvert**. Le reste retombe en LATIN (`translateTaxonLabel`,
 * jamais d'invention). Compléter la liste = ajouter des lignes au TSV, sans toucher au code.
 */

import { NOMS_FR_SUPRA } from './nomsFr/nomsFr.genere'

/** Version du seed embarqué. Bumper à chaque enrichissement éditorial significatif. */
export const TAXON_LABELS_FR_VERSION = 'seed-2026-06-23'

/**
 * Mapping latin (`lb_nom` capitalisé) → français, tous rangs supra aplatis. Les taxons
 * non couverts retombent en latin (fallback `translateTaxonLabel`).
 */
export const TAXON_LABELS_FR: Record<string, string> = Object.assign({}, ...Object.values(NOMS_FR_SUPRA))
