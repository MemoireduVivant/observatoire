// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Cartes de TITRE des fiches taxon (Story 8-5, amputée le 2026-08-06).
 *
 * Ce fichier ne porte plus qu'un gabarit d'en-tête par rang :
 *  - `<EspeceTitreCard>` — surtitre + titre, pattern fiche territoire.
 *  - `<TaxonTitreCard>` — son miroir supra (§ plus bas).
 *
 * ⚠️ Malgré leur nom, ce ne sont plus des CARTES (story `backlog-mobile-4-rythme-vertical-fiches`,
 * D4) : ils rendent le CONTENU de l'emplacement `titre` du cadre de tête unique (`FicheTete`),
 * sans `.modern-card` ni marge intérieure propre, alignés à gauche à tous les gabarits. Les noms
 * sont gardés pour ne pas réécrire tous les call-sites et tests pour zéro service.
 *
 * ⚠️ Le NOM du fichier est un reliquat : l'export `EspeceIdentite` qui le
 * justifiait n'existe plus (cf. la pierre tombale en pied de fichier). Le
 * renommer coûterait un diff sur tous les call-sites pour zéro service.
 *
 * Règle surtitre/titre (2026-05-26) :
 *  - vern présent → surtitre = nom_complet (italique), titre = nom_vern
 *  - vern absent  → surtitre = group2_inpn (non-italic), titre = lb_nom (italique)
 *
 * Amendement `backlog-titre-fiche-nom-vernaculaire` (2026-08-04) : « titre =
 * nom_vern » se lit désormais « titre = `nomVernaculairePrincipal(nom_vern)` », et depuis
 * `backlog-noms-fr-1` « titre = `nomFrancaisEspece(cd_ref, nom_vern)` » (surcharge éditoriale).
 * `nom_vern` est une LISTE concaténée, pas un nom — le H1 en rendait
 * l'intégralité (« Citron (Le), Limon (Le), Piéride du Nerprun (La) »). Les noms
 * secondaires descendent sous le titre, aucun n'est perdu. La règle de
 * BASCULE vern/latin est inchangée, seul le contenu du titre l'est.
 */

import type { EspeceIdentiteTaxRef } from '@/types/fiche-espece'
import {
  nomFrancaisEspece,
  nomsVernaculairesSecondaires,
} from '@/lib/nomVernaculaire'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import { RANG_LIBELLE } from '@/lib/taxonRang'
import { nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'

export function EspeceTitreCard({ identite }: { identite: EspeceIdentiteTaxRef }) {
  // `nom_vern` est la liste concaténée des noms français TaxRef. Le titre en
  // prend le premier, la ligne « Aussi appelé » porte le reste — voir
  // `src/lib/nomVernaculaire.ts` pour ce que ce choix garantit (et ne garantit pas).
  // backlog-noms-fr-1 (D1-7) : sous surcharge éditoriale (`noms-fr.tsv`), le titre est le nom
  // surchargé et le premier segment TaxRef descend dans « Aussi appelé » (aucun nom perdu).
  const cdRef = Number(identite.cd_ref)
  const principal = nomFrancaisEspece(cdRef, identite.nom_vern)
  const secondaires = nomsVernaculairesSecondaires(identite.nom_vern, cdRef)

  // Vern « présent » = il en reste un APRÈS nettoyage. Un `nom_vern` réduit à un
  // article (`« (Le) »`) retombe donc sur le latin plutôt que de vider le H1.
  const vernPresent = principal !== null

  const surtitre = vernPresent
    ? identite.nom_complet
    : (identite.group2_inpn ?? '')

  const titre = vernPresent ? principal : identite.lb_nom
  const surtitreItalic = vernPresent
  const titreItalic = !vernPresent

  return (
    <div className="min-w-0 flex flex-col justify-center text-left">
      {surtitre && (
        <p
          className={`data-label-unified text-xs mb-0.5 ${surtitreItalic ? 'italic degrade-italique' : ''}`}
        >
          {surtitre}
        </p>
      )}
      {/* Pas de `line-clamp-2` ici : il coupait sans `title=` ni tooltip, et le
          lecteur d'écran lisait un texte que l'écran ne montrait pas. Le titre
          tient parce qu'il est nettoyé, pas parce qu'il est tronqué. */}
      <h1
        data-titre-fiche
        className={`text-2xl sm:text-3xl lg:text-4xl font-bold leading-snug ${titreItalic ? 'italic' : ''}`}
      >
        <span className={`text-gradient ${titreItalic ? 'degrade-italique' : ''}`}>{titre}</span>
      </h1>
      {secondaires.length > 0 && (
        /* Accent, pas gris : ce sont les autres NOMS de l'espèce, pas une
           mention légale. Le token `--color-accent` est injecté par tenant
           (adminConfig.theme.accent_color → layout.tsx) — jamais son hex. */
        <p
          className="mt-1 text-xs sm:text-sm font-medium"
          style={{ color: 'var(--color-accent-ink-site)' }}
        >
          {`Aussi appelé : ${secondaires.join(', ')}`}
        </p>
      )}
    </div>
  )
}

/* ────────────────────────────────────────────────────────────────────────────
 * ⛔ L'ENCART STATUTS CONSOLIDÉ ESPÈCE A ÉTÉ RETIRÉ (décision PO du 2026-08-06).
 *
 * Vivaient ici `BadgeLR`, `BadgeProtection`, `BadgeZnieff`, `EspeceStatutsBar` —
 * la surface registre `fiche.statutLr` — et l'orchestrateur `EspeceIdentite` qui
 * n'existait que pour les composer avec la carte de titre (aucun call-site de
 * production ne l'appelait : `FicheEspeceContent` importe `EspeceTitreCard` seul).
 *
 * Ce qui est mort avec, et pourquoi : une card de trois badges — « ❤ Liste rouge
 * nationale : LC », « 🛡 … », « ⭐ … » — rendue JUSTE AU-DESSUS du bloc « Détail
 * des statuts » (`BlocStatutsEspece`, story `backlog-statuts-s3`), qui dit les
 * mêmes faits en mieux : toutes les lignes de `v_bdc_status`, groupées par
 * famille, avec portée, population évaluée, millésime et lien vers la source.
 * Le badge ne résumait pas le tableau, il le répétait en perdant tout ce qui
 * permet de citer la bonne ligne. C'est le même arbitrage qu'en S4 pour le
 * supra (`TaxonStatutsAgregesBar`, remplacé par `BlocRepartitionLr`) et qu'en C3.
 *
 * ⚠️ AUCUNE information n'est perdue : `BlocStatutsEspece` couvre les neuf
 * familles, protection et ZNIEFF déterminante comprises.
 *
 * ⚠️ **Ne pas le rétablir par copier-coller depuis `git log`.** Il était monté
 * SANS condition : son retour ne ferait rougir aucun test de rendu. Le retrait
 * est verrouillé par `src/lib/__tests__/statutsConfigCablageFiche.s6.test.ts`,
 * qui interdit `EspeceStatutsBar` dans le binding ET `classifyStatuts` dans ce
 * fichier — c'est-à-dire les deux portes par lesquelles il pourrait renaître.
 *
 * ⚠️ `classifyStatuts` / `gateListePreferee` NE sont PAS morts : ils servent la
 * pastille des cards `/especes` et `getListeLrPreferee` côté serveur. Seul leur
 * appel depuis cette section a disparu.
 * ──────────────────────────────────────────────────────────────────────────── */

/* ────────────────────────────────────────────────────────────────────────────
 * Variante fiche taxon supra (Story 9-7, AC4/AC5).
 *
 * Généralisation prop-driven du gabarit identité : même contenu de tête
 * que l'espèce ci-dessus, aucun badge ni couleur par rang (cohérence
 * cross-rang #4). Différences supra :
 *   - surtitre = libellé du RANG (majuscules, non-italique)
 *   - titre    = nom scientifique du taxon (non-italique — un nom de famille
 *     n'est pas un binôme, U4)
 *   - pas de nom vernaculaire supra en v1 (M2, différé)
 *
 * ⚠️ La ligne « bandeau statuts agrégé au lieu des 3 badges espèce » a disparu
 * de cette liste : les DEUX bandeaux sont morts, chacun de son côté (S4 pour le
 * supra, 2026-08-06 pour l'espèce). Les deux rangs ont désormais le même gabarit
 * d'en-tête, sans exception à documenter.
 * ──────────────────────────────────────────────────────────────────────────── */

export interface TaxonTitreCardProps {
  rang: TaxonRangSupra
  lbNom: string
}

export function TaxonTitreCard({ rang, lbNom }: TaxonTitreCardProps) {
  const surtitre = RANG_LIBELLE[rang]
  // Story 18-43 (harmonisation) : titre = nom français de l'arbre du vivant. Fallback latin si le
  // taxon est absent du fichier des noms.
  // Série `backlog-noms-fr` (D-N1, D-N10) : le latin vient en SECOND, dans le surtitre après le rang
  // (« CLASSE · Aves »), comme le surtitre latin de la fiche espèce ; en ROMAIN (rang supra). Le fil
  // d'Ariane ne suffisait pas à le porter : l'admin peut le déplacer. Sans nom français, le latin
  // est le titre et n'est pas répété. Hors du `<h1>` : le nom accessible du titre reste le français.
  const nom = nomAffichableTaxon({ rang, latin: lbNom })
  return (
    <div className="min-w-0 flex flex-col justify-center text-left">
      <p className="data-label-unified text-xs mb-0.5">
        <span className="uppercase">{surtitre}</span>
        {nom.secondaire !== null && (
          <>
            <span aria-hidden="true"> · </span>
            <span data-testid="taxon-titre-latin">{nom.secondaire}</span>
          </>
        )}
      </p>
      <h1 data-titre-fiche className="text-2xl sm:text-3xl lg:text-4xl font-bold leading-snug line-clamp-2">
        <span className="text-gradient">{nom.principal}</span>
      </h1>
    </div>
  )
}

/* ────────────────────────────────────────────────────────────────────────────
 * ⛔ L'ENCART STATUTS AGRÉGÉ SUPRA A ÉTÉ RETIRÉ (story `backlog-statuts-s4`).
 *
 * Vivaient ici `LR_BAR_ORDER`, `TaxonStatutsAgregesBar` et l'orchestrateur
 * `TaxonIdentite` : une phrase (« 6 espèces sous statut Liste rouge sur 34
 * présentes »), une mini-barre empilée et deux micro-badges d'emoji
 * (« 🛡 1 protégée ⭐ 1 déterminante ZNIEFF »).
 *
 * Ce qui est mort avec, et pourquoi : une barre empilée sans légende ne permet ni
 * de lire une valeur, ni de comparer deux segments non adjacents, ni de cliquer
 * sur les trois pixels de « CR » — or chaque catégorie devait devenir une
 * AFFORDANCE. Les micro-badges, eux, mêlaient trois natures juridiques dans une
 * ligne d'emojis ; ils rejoignent leur famille (`fiche.statutsDetail` côté espèce).
 *
 * Remplacé par `BlocRepartitionLr` (`fiche.repartitionLr`), qui dit le
 * dénominateur, distingue l'évalué du non-évalué, et se filtre au clic.
 *
 * ⚠️ Cette note disait « la branche ESPÈCE de ce fichier est STRICTEMENT
 * INCHANGÉE » : ce n'est plus vrai depuis le 2026-08-06, où son propre bandeau
 * a été retiré à son tour (§ pierre tombale plus haut). Il ne reste des deux
 * branches que leurs cartes de titre, `EspeceTitreCard` et `TaxonTitreCard`.
 * ──────────────────────────────────────────────────────────────────────────── */
