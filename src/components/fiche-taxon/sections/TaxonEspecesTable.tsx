// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Bloc D2 « Espèces de ce taxon » — table prop-driven PURE (Story 9-8).
 *
 * Cœur métier d'Epic 9 (drill-down descendant) : liste les espèces présentes sur
 * le territoire pour un taxon supra, triées par nb d'obs, chaque ligne exposant
 * un `<FicheTaxonLink variant="icon">` vers `/espece/{cd_ref}` (critère succès #4).
 *
 * ⚠️ Rupture intentionnelle (UX §4.2) : ce composant NE réutilise PAS
 * `SpeciesTable`/`ListePatrimoniale` (couplées au store Zustand territoire,
 * clic-filtre `selectedEspece`). Il est **prop-driven pur** : aucun import de
 * `useAppStore`, aucune écriture/lecture du store, ligne NON cliquable (pas de
 * `stopPropagation`, pas de `variant="row-action"`).
 *
 * ⛔ **Le patron visuel mobile (cartes empilées) est PROPRE À CE COMPOSANT.** Cet en-tête
 * a affirmé jusqu'au 2026-09-06 qu'il était « COPIÉ de `ListePatrimoniale` » : c'est FAUX,
 * et la phrase a coûté un cadrage. `git log -S 'sm:hidden flex flex-col gap-3' --
 * ListePatrimoniale.tsx` rend zéro commit, et le motif n'a qu'UNE occurrence dans tout le
 * dépôt — ici même. `ListePatrimoniale` n'a jamais eu de cartes empilées : elle suit, depuis
 * la story 28-3.7, le patron **colonnes masquées + contenu replié dans la cellule du nom**
 * de `SpeciesTable`, et surtout PAS celui-ci (les cartes lui imposeraient un second arbre
 * DOM, c'est-à-dire le défaut mesuré ci-dessous, importé au lieu d'être corrigé).
 *
 * ⚠️ **Coût mesuré du double arbre (28-3.7, fait F8, 390 px, 20 espèces affichées)** :
 * 665 nœuds dans `#especes-du-taxon`, dont **340 dans la table en `display: none`** — 51 %
 * du DOM de la section est un arbre que personne ne voit, et il grandit avec le dépliage
 * (Aves, ~604 espèces descendantes ⇒ ~1 200 lignes pour 604 visibles). Manquement à la
 * règle R2 de l'Epic 28. ⛔ **Non traité ici : le retirer est un redesign, pas un correctif
 * de gabarit** (il faut choisir lequel des deux rendus survit et réécrire les trois fichiers
 * de test qui comptent aujourd'hui deux occurrences par libellé). Entrée + condition de
 * réouverture dans `deferred-work.md` (`28-3.7-A`).
 *
 * Volumétrie (W2, spike 9-1) : la classe la plus riche (Aves) compte ~604
 * espèces descendantes — payload modéré, AUCUNE pagination serveur (pas de LIMIT
 * en 9-4). v1 = affichage initial des 20 premières (tri N obs DESC) + bouton
 * « Voir les N espèces ▾ » dépliant le reste côté client (payload déjà chargé).
 *
 * Couvert par le test paramétrique registry (Story 8-9, contrat future-proof :
 * toute table listant des `cd_ref` expose `<FicheTaxonLink>`) — cf.
 * `__tests__/registry-table-link-coverage.test.tsx`.
 */

import React, { useId, useMemo, useState } from 'react'
import { PawPrint, Shield } from 'lucide-react'
import LectureSeulePill from './LectureSeulePill'
import type { EtatPilule } from '@/lib/fiches/pilulesEtat'
import { FicheTaxonLink } from '@/components/FicheTaxonLink'
import { getIucnColor, getIucnCategoryLabel } from '@/lib/especeStatuts'
import { getContrastTextColor } from '@/utils/colors'
import { formatNumberFull } from '@/utils/formatters'
import type { TaxonEspeceItem } from '@/types/fiche-taxon'
import { estPatrimoniale, type DefinitionPatrimoniale } from '@/lib/patrimoniale'
import { StatCalqueHote } from '@/components/visu/StatCalqueHote'
import { TitreBloc } from '@/contexts/NiveauTitreContext'
import { nomAffichableTaxon, type NomAffichable } from '@/lib/nomsFr/nomAffichableTaxon'
import { ANCRE_ESPECES_DU_TAXON } from '@/lib/ficheRoutes'

/** Seuil M1 (UX §4.4, ajustable) — nb d'espèces affichées avant déplier. */
export const ESPECES_INITIAL_VISIBLE = 20

/** Une espèce est patrimoniale selon la définition de l'instance, `estPatrimoniale` (story
 * backlog-patrimoniale-definition-instance) : Liste rouge retenue, ou protection si l'instance la
 * compte. ZNIEFF seul n'est pas retenu (story 16-11, AC chantier 3). */
function isPatrimonial(e: TaxonEspeceItem, definition: DefinitionPatrimoniale): boolean {
  return estPatrimoniale({ lrCode: e.lrCode, protegee: e.protege }, definition)
}

export interface TaxonEspecesTableProps {
  /** Espèces descendantes présentes (payload `/especes`, déjà complet — pas de LIMIT serveur). */
  especes: TaxonEspeceItem[]
  /** Total réel d'espèces présentes (compteur du titre) — `statutsAgreges.nbTotal`. */
  total: number
  /** Contexte de provenance propagé au `<FicheTaxonLink>` (`?from=`). */
  fromHref?: string | null
  /** Override du seuil d'affichage initial (tests / futur réglage). */
  initialVisible?: number
  /**
   * Définition patrimoniale RÉSOLUE de l'instance (moitié `patrimoniale` de `statuts_config`),
   * pour la case « Patrimoniales seulement ». ⚠️ Requise, sans défaut : un montage qui
   * l'oublierait ne compile pas, au lieu de filtrer en silence selon une autre définition que
   * celle du territoire et de l'accueil.
   */
  definitionPatrimoniale: DefinitionPatrimoniale
  /**
   * GARDE-FOU RÈGNE — DETTE INSTRUMENTÉE (story skeleton-iso-layout, AC5/D4/INV-E).
   * Signature posée, **défaut `false`, NON activée** : l'archi est prête pour le jour
   * où le catalogue d'un rang supra dépassera le seuil de bascule, mais aucune
   * virtualisation n'est codée à l'aveugle (aucune mesure règne n'existe encore).
   *
   * Règle de bascule :
   * client-side + tri instantané par défaut tant que le périmètre tient (≈ < 1 500
   * lignes). Signal = **temps de re-tri client mesuré > ~150 ms** (PAS le poids réseau
   * ni le count brut). Quand le signal tombe : **virtualisation (react-window)** d'abord
   * (préserve tri instantané ET cohérence `statutsAgreges`, sans troncature) ;
   * pagination serveur = dernier recours. INV-E : tout futur `LIMIT` DOIT s'accompagner
   * d'un recalcul de `statutsAgreges` OU d'un contrat `total/served/truncated` + divulgation
   * UI — jamais de troncature nue.
   */
  virtualize?: boolean
  /**
   * Chip « entonnoir » des axes RÉACTIFS de la table (story 18-33) — `<FicheChipBadge
   * statKey="fiche.especes">` injecté par l'explorable (table prop-driven PURE : pas d'accès
   * store ici, le chip est passé en ReactNode). `null`/absent ⇒ aucun chip (parité display-only).
   */
  chip?: React.ReactNode
  /**
   * ⭐ **UNIQUE prop d'état de pilule** (story backlog-pilule-etat-unique) — décision DÉJÀ PRISE
   * par `pilulesEtat()` dans l'explorable : `'nonFiltre'` ⇒ la table rend la pilule « Non filtré »
   * À LA PLACE du chip ; `null`/absent ⇒ le chip normal.
   *
   * La liste ne peut PAS re-dériver le filtre demandé (matière grain-ligne sautée, ou lecture seule
   * stricte) : on sert la liste complète HONNÊTEMENT et on le DIT — jamais un chip actif-mais-inerte.
   * ⚠️ Remplace l'ex-`grainSkipped` : le pilotage par un prédicat de matière laissait la décision
   * (« un filtre est-il seulement posable ? ») se dupliquer surface par surface. Défaut `null`.
   */
  etatPilule?: EtatPilule | null
}

/**
 * Le nom affichable d'une espèce de la liste (série `backlog-noms-fr`, D-N1, D-N4, D-N11) : le nom
 * français (`nomFrancaisEspece`, jamais la liste `nom_vern` brute) en principal, le latin en
 * sous-ligne, en italique ; sans nom français, le latin seul, une fois, en italique (D-N10) ; sans
 * aucun nom, le `cd_ref`. Le lien fiche porte toujours le `cd_ref` (D-N2).
 */
function nomEspece(e: TaxonEspeceItem): NomAffichable {
  const cdRef = Number(e.cd_ref)
  const nom = nomAffichableTaxon({
    rang: 'espece',
    latin: e.nom_valide?.trim() ?? '',
    nomVern: e.nom_vern,
    cdRef: Number.isFinite(cdRef) ? cdRef : null,
  })
  return nom.principal ? nom : { principal: String(e.cd_ref), secondaire: null, nature: 'latin', italique: false }
}

/** Nom affiché (et clé du tri « Nom ») : le principal de `nomEspece`. */
function displayName(e: TaxonEspeceItem): string {
  return nomEspece(e).principal
}

/** Le nom principal, en italique quand c'est le latin d'une espèce (D-N10). */
function NomPrincipal({ nom }: { nom: NomAffichable }) {
  return <span className={nom.secondaire === null && nom.italique ? 'italic' : undefined}>{nom.principal}</span>
}

type SortField = 'nom' | 'nbObs'
type SortDir = 'asc' | 'desc'

/**
 * Texte VISIBLE des deux boutons de tri au doigt (story 28-3.7).
 *
 * ⛔ Source UNIQUE, lue par le rendu ET par `libelleTri`. Recopier la chaîne au site de rendu
 * ferait diverger le nom accessible du libellé visible au premier renommage — c'est-à-dire
 * rouvrir l'échec *Label in Name* (WCAG 2.5.3) que la constante existe pour fermer, en
 * silence : aucun scan axe du dépôt ne l'attrape.
 */
const LIBELLE_TRI_VISIBLE: Record<SortField, string> = { nom: 'Nom', nbObs: 'N obs' }

/**
 * Badge Liste Rouge : code textuel + couleur UICN (pas couleur seule, AC7).
 *
 * ⚠️ APLAT, jamais couleur de TEXTE. `IUCN_OFFICIAL` est une palette de fonds :
 * peindre le glyphe avec la teinte (rendu d'origine : `color` = teinte sur un
 * fond `${color}18`) donnait 1,23:1 sur VU `#F9E814` et 1,39:1 sur NT `#CCE226`,
 * là où WCAG 1.4.3 exige 4,5:1 — statut illisible en production, sans qu'aucun
 * test ne casse. La couleur de texte est donc CALCULÉE (`getContrastTextColor`),
 * comme dans `ListePatrimoniale` (monde territoire) et `LrCategoryBadge`
 * (catalogue) : même mode de rendu sur les trois surfaces.
 *
 * La PALETTE, elle, reste `IUCN_OFFICIAL` : la frontière documentée dans
 * `src/lib/iucnColors.ts` (officielle pour les fiches / rampe maison pour les
 * encodages Nivo) porte sur la teinte et n'est pas touchée ici.
 *
 * Verrou : `__tests__/TaxonEspecesTable.contraste.test.tsx` mesure le couple
 * réellement rendu, catégorie par catégorie, sans exception nominative.
 */
function LrBadge({ code }: { code: string | null }) {
  if (!code) return null
  const upper = code.toUpperCase()
  const color = getIucnColor(upper)
  const label = getIucnCategoryLabel(upper)
  return (
    <span
      // ⛔ `role="img"` — un `<span>` nu a le rôle `generic`, sur lequel ARIA 1.2 interdit
      // `aria-label` : sans rôle, le nom n'est pas calculé et le badge reste muet. Posé ici en
      // même temps que sur `ListePatrimoniale` (story 28-3.7, revue adverse) : les deux badges
      // portaient le même défaut, les corriger séparément aurait recréé la divergence que D6
      // existe pour fermer.
      role="img"
      aria-label={`Liste rouge : ${label}`}
      title={label}
      className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold"
      style={{ backgroundColor: color, color: getContrastTextColor(color) }}
    >
      {upper}
    </span>
  )
}

/** Icône protection réglementaire (présence) — libellé porté par aria-label. */
function ProtectionIcon({ protege }: { protege: boolean }) {
  if (!protege) return null
  return (
    <Shield
      size={16}
      aria-label="Espèce protégée"
      className="inline-block"
      style={{ color: 'var(--color-accent-ink-site)' }}
    />
  )
}

export function TaxonEspecesTable({
  especes,
  total,
  fromHref,
  initialVisible = ESPECES_INITIAL_VISIBLE,
  definitionPatrimoniale,
  chip,
  etatPilule = null,
}: TaxonEspecesTableProps) {
  const headingId = useId()
  const listId = useId()
  const checkboxId = useId()
  const [expanded, setExpanded] = useState(false)
  const [sortField, setSortField] = useState<SortField>('nbObs')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [patrimonialesOnly, setPatrimonialesOnly] = useState(false)

  // Tri : N obs DESC par défaut (espèce dominante en haut), secondaire alpha.
  // Le payload arrive déjà trié serveur, mais on retrie pour rester déterministe
  // quand l'utilisateur change de colonne (AC2).
  const sorted = useMemo(() => {
    const source = patrimonialesOnly ? especes.filter((e) => isPatrimonial(e, definitionPatrimoniale)) : especes
    const rows = [...source]
    const dir = sortDir === 'asc' ? 1 : -1
    rows.sort((a, b) => {
      if (sortField === 'nbObs') {
        // Primaire N obs ; départage alphabétique stable (non inversé par `dir`).
        const cmp = a.nb_obs - b.nb_obs
        if (cmp !== 0) return cmp * dir
        return displayName(a).localeCompare(displayName(b), 'fr')
      }
      // Primaire alphabétique ; départage N obs DESC stable.
      const cmp = displayName(a).localeCompare(displayName(b), 'fr')
      if (cmp !== 0) return cmp * dir
      return b.nb_obs - a.nb_obs
    })
    return rows
  }, [especes, sortField, sortDir, patrimonialesOnly, definitionPatrimoniale])

  const hasMore = sorted.length > initialVisible
  const visibleRows = expanded || !hasMore ? sorted : sorted.slice(0, initialVisible)

  // Bascule de tri : 1er clic sur une colonne → son ordre « naturel »
  // (N obs DESC, Nom ASC) ; reclic → inverse. `aria-sort` porte la sémantique.
  const toggleSort = (field: SortField) => {
    if (field === sortField) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortField(field)
      setSortDir(field === 'nbObs' ? 'desc' : 'asc')
    }
  }

  const ariaSortFor = (field: SortField): 'none' | 'ascending' | 'descending' => {
    if (field !== sortField) return 'none'
    return sortDir === 'asc' ? 'ascending' : 'descending'
  }

  const sortArrow = (field: SortField) => {
    if (field !== sortField) return null
    return <span aria-hidden="true">{sortDir === 'asc' ? ' ↑' : ' ↓'}</span>
  }

  /**
   * Libellé directionnel du contrôle de tri EN CARTES (story 28-3.7, D3).
   *
   * ⛔ **Il n'y a PAS d'`aria-sort` sur ces boutons, et c'est délibéré.** La ligne de
   * cadrage de l'Epic prescrivait « `aria-sort` présent aussi sur le gabarit mobile » :
   * hors d'un `columnheader`, l'attribut est un misuse ARIA que le dépôt paye DÉJÀ une
   * fois (`TaxoTreeTable.tsx:340-352`, avec son `eslint-disable` et sa dette consignée) et
   * qu'au moins deux scans axe comptent comme violation (`catalogue-especes.spec.ts` et
   * `axe-pages.spec.ts` tournent avec `KNOWN_A11Y_RULES_TO_DISABLE = ['svg-img-alt']`
   * seul). L'état est donc porté par `aria-pressed`, et le SENS par ce libellé — modèle
   * littéral de `TaxoTreeTable.tsx:345-349`, MOINS son `aria-sort` et son `eslint-disable`.
   *
   * ⛔ Les deux boutons pilotent `toggleSort`, donc le MÊME `sortField`/`sortDir` que le
   * `<thead>` : jamais un second état de tri, qui ferait de la liste une composition
   * dépendante du viewport. Le libellé reproduit exactement le sens « naturel » que
   * `toggleSort` applique au premier clic (N obs DESC, Nom ASC).
   */
  const libelleTri = (field: SortField): string => {
    const nom: Record<SortField, string> = { nom: 'nom', nbObs: "nombre d'observations" }
    const sens: Record<SortDir, string> = { asc: 'croissant', desc: 'décroissant' }
    // ⛔ Le nom accessible COMMENCE par le libellé VISIBLE (`LIBELLE_TRI_VISIBLE`), et il le
    // reprend au caractère près. Sans ce préfixe, le bouton affiche « N obs » et s'annonce
    // « Activer pour trier par nombre d'observations… » : c'est un échec de WCAG 2.5.3
    // *Label in Name*, et son coût n'est pas théorique — une commande vocale « clique N obs »
    // ne cible alors AUCUN élément. ⚠️ Aucun scan du dépôt ne l'aurait vu :
    // `label-content-name-mismatch` n'est pas dans les tags WCAG activés par défaut d'axe.
    // Relevé en revue adverse, dans le bloc même qui refuse un misuse ARIA sur trois
    // paragraphes (story 28-3.7).
    const visible = LIBELLE_TRI_VISIBLE[field]
    if (field === sortField) {
      const inverse: SortDir = sortDir === 'asc' ? 'desc' : 'asc'
      return `${visible} : tri par ${nom[field]}, ${sens[sortDir]}. Activer pour trier ${sens[inverse]}.`
    }
    const naturel: SortDir = field === 'nbObs' ? 'desc' : 'asc'
    return `${visible} : activer pour trier par ${nom[field]} ${sens[naturel]}.`
  }

  // Le nom français d'abord, le latin entre parenthèses pour départager deux homonymes (D-N1).
  const ficheAriaLabel = (e: TaxonEspeceItem) => {
    const nom = nomEspece(e)
    return nom.secondaire !== null
      ? `Ouvrir la fiche de ${nom.principal} (${nom.secondaire})`
      : `Ouvrir la fiche de ${nom.principal}`
  }

  return (
    // Story backlog-smartphone-8 (AC7) : HÔTE du calque de son entonnoir (`chip`).
    <StatCalqueHote
      as="section"
      // Cible du lien « voir les N espèces » de `BlocRepartitionLr` (story
      // `backlog-statuts-s4`, AC10). Une ancre HTML, et pas un `scrollIntoView()` : le
      // déplacement du viewport reste un geste de l'utilisateur (AC10 interdit le scroll
      // automatique), et le lien fonctionne sans JavaScript. ⚠️ `data-section-key` ne peut
      // PAS servir d'ancre — c'est un sélecteur, pas une cible de fragment.
      id={ANCRE_ESPECES_DU_TAXON}
      data-section-key="especes"
      aria-labelledby={headingId}
      className="modern-card p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <TitreBloc
          id={headingId}
          className="text-lg font-semibold flex items-center gap-2"
          style={{ color: 'var(--color-primary-ink-site)' }}
        >
          <PawPrint size={20} color="var(--color-accent-ink-site)" aria-hidden="true" />
          <span className="text-gradient">Espèces de ce taxon ({formatNumberFull(total)})</span>
        </TitreBloc>
        {/* story 18-42 — chip/pilule ALIGNÉS À DROITE du cadre (harmonisation parité cartes :
            les autres surfaces portent leur entonnoir/« Lecture seule » à droite, justify-between),
            groupés avec le filtre client « Patrimoniales seulement ». */}
        <div className="flex items-center gap-3">
          {/* story 18-33 (AC5/AC6) — chip des filtres re-dérivés ; quand la liste ne reflète pas
              un filtre posé, pilule « Non filtré » (jamais un chip actif-mais-inerte). */}
          {etatPilule === 'nonFiltre' ? (
            // story backlog-pilule-etat-unique (D6) — MÊME pilule accent que les 24 cartes, le KPI
            // et la carte : ni gris, ni `cursor-not-allowed`. Le gris ne portait pas de sens, il
            // portait un ton — une pilule grisée se lit comme un contrôle désactivé, or il y a ici
            // une information POSITIVE à transmettre sur ce qu'on regarde.
            <LectureSeulePill testId="especes-non-filtre" />
          ) : (
            chip
          )}
          {/* Story 28-3.7 (D5) — plancher de cible tactile de 44 px sur le LABEL, jamais
              sur l'`<input>` : la zone réellement tapable était haute de **20 px** (mesuré
              à 390 px : input 16 × 16, label 201 × 20), soit moins de la moitié du plancher
              que 28-1.6 applique déjà ailleurs, sur le seul contrôle propre à cette table.
              ⛔ INCONDITIONNEL, sans classe de gabarit : une cible de 44 px n'a jamais nui
              à une souris, et un seuil `sm:` de plus serait un usage de plus là où la règle
              R1 de l'Epic demande d'en avoir le moins possible. ⛔ Ne pas importer de hook
              de gabarit pour en décider en JS : la garde G10 est une whitelist en égalité
              stricte de chemins, un importeur de plus la fait rougir. */}
          <label
            htmlFor={checkboxId}
            className="flex items-center gap-2 min-h-11 text-sm font-medium text-gray-700 cursor-pointer select-none"
          >
            <input
              id={checkboxId}
              type="checkbox"
              checked={patrimonialesOnly}
              onChange={(ev) => {
                setPatrimonialesOnly(ev.target.checked)
                setExpanded(false)
              }}
              className="w-4 h-4 accent-[var(--color-primary)] cursor-pointer"
            />
            Patrimoniales seulement
          </label>
        </div>
      </div>

      {sorted.length === 0 ? (
        <p className="text-sm text-gray-500 italic">
          {patrimonialesOnly
            ? 'Aucune espèce patrimoniale identifiée sur ce territoire.'
            : 'Aucune espèce identifiée sur ce territoire.'}
        </p>
      ) : (
        <div id={listId}>
          {/* ─── Desktop : table sémantique (≥ 640px) ─────────────────────── */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200/50">
                  <th
                    scope="col"
                    aria-sort={ariaSortFor('nom')}
                    className="text-left py-3 px-2 font-medium text-gray-700 cursor-pointer hover:bg-white/20 rounded"
                    onClick={() => toggleSort('nom')}
                  >
                    Nom{sortArrow('nom')}
                  </th>
                  <th scope="col" className="text-left py-3 px-2 font-medium text-gray-700 hidden sm:table-cell">
                    Groupe
                  </th>
                  <th
                    scope="col"
                    aria-sort={ariaSortFor('nbObs')}
                    className="text-right py-3 px-2 font-medium text-gray-700 cursor-pointer hover:bg-white/20 rounded"
                    onClick={() => toggleSort('nbObs')}
                  >
                    N obs{sortArrow('nbObs')}
                  </th>
                  <th scope="col" className="text-left py-3 px-2 font-medium text-gray-700">
                    Statut LR
                  </th>
                  <th scope="col" className="text-center py-3 px-2 font-medium text-gray-700">
                    Protection
                  </th>
                  <th
                    scope="col"
                    className="text-left py-3 px-2 pl-3 font-medium text-gray-700 border-l border-gray-200/40 w-20"
                  >
                    Fiche
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((e, index) => {
                  const nom = nomEspece(e)
                  return (
                  <tr
                    key={e.cd_ref}
                    className={`border-b border-gray-100/30 hover:bg-white/10 transition-colors ${
                      index % 2 === 0 ? 'bg-white/5' : ''
                    }`}
                  >
                    <td className="py-3 px-2 font-medium text-gray-800">
                      {/* Le latin en sous-ligne au bureau aussi (D-N11) : la table n'est rendue
                          qu'à partir de `sm`, une sous-ligne `sm:hidden` n'y était jamais vue. */}
                      <NomPrincipal nom={nom} />
                      {nom.secondaire !== null && (
                        <div className="text-xs mt-0.5 italic text-gray-500 font-normal">
                          {nom.secondaire}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-2 text-gray-600 hidden sm:table-cell">
                      {e.group2_inpn || '—'}
                    </td>
                    <td className="py-3 px-2 text-right font-medium text-gray-800">
                      {formatNumberFull(e.nb_obs)}
                    </td>
                    <td className="py-3 px-2">
                      <LrBadge code={e.lrCode} />
                    </td>
                    <td className="py-3 px-2 text-center">
                      <ProtectionIcon protege={e.protege} />
                    </td>
                    <td className="py-3 px-2 pl-3 border-l border-gray-200/40">
                      <FicheTaxonLink
                        cdRef={e.cd_ref}
                        ariaLabel={ficheAriaLabel(e)}
                        variant="icon"
                        fromHref={fromHref}
                      />
                    </td>
                  </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* ─── Mobile : contrôle de tri au doigt (< 640px) — story 28-3.7, D3 ──
              Les six `<th>` de la table existent en DOM mais leur ancêtre porte
              `hidden sm:block` : mesuré à 390 px, `thsVisibles: []`, donc le visiteur au
              téléphone voyait une liste triée par N obs décroissant et ne pouvait pas la
              trier par nom (fait F6). `toggleSort` était déjà correct — il manquait un
              déclencheur, pas une mécanique.
              ⛔ Ce contrôle vit dans le SEUL bloc `sm:hidden` : le dupliquer au-dessus de
              la table desktop créerait deux commandes pour un état, donc un second point de
              divergence. ⛔ Plancher 44 px (`min-h-11`) : le plancher de cible tactile que
              28-1.6 a déjà livré ailleurs. ⛔ Aucun `aria-sort` — cf. `libelleTri`. */}
          <div
            className="sm:hidden flex items-center gap-2 mb-3"
            role="group"
            aria-label="Trier la liste des espèces"
          >
            <span className="text-xs text-gray-500 shrink-0">Trier&nbsp;:</span>
            {(['nom', 'nbObs'] as const).map((field) => (
              <button
                key={field}
                type="button"
                onClick={() => toggleSort(field)}
                aria-pressed={sortField === field}
                aria-label={libelleTri(field)}
                className={`min-h-11 px-3 rounded-lg text-sm font-medium transition-colors ${
                  sortField === field
                    ? 'bg-white/30 text-gray-900 shadow-sm'
                    : 'bg-white/10 text-gray-700 hover:bg-white/20'
                }`}
              >
                {LIBELLE_TRI_VISIBLE[field]}
                {sortArrow(field)}
              </button>
            ))}
          </div>

          {/* ─── Mobile : cartes empilées (< 640px) — patron PROPRE à ce composant ──
              ⛔ Il n'est PAS emprunté à `ListePatrimoniale` (cf. l'en-tête du fichier :
              cette affirmation était fausse et a coûté un cadrage). */}
          <ul className="sm:hidden flex flex-col gap-3">
            {visibleRows.map((e) => {
              const nom = nomEspece(e)
              return (
              <li
                key={e.cd_ref}
                className="rounded-lg border border-gray-200/40 bg-white/5 p-3 flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-medium text-gray-800 truncate"><NomPrincipal nom={nom} /></p>
                  {nom.secondaire !== null && (
                    <p className="text-xs italic text-gray-500 truncate">{nom.secondaire}</p>
                  )}
                  <p className="text-xs text-gray-600 mt-1">
                    {formatNumberFull(e.nb_obs)} obs
                    {e.group2_inpn ? ` · ${e.group2_inpn}` : ''}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-2 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <LrBadge code={e.lrCode} />
                    <ProtectionIcon protege={e.protege} />
                  </div>
                  <FicheTaxonLink
                    cdRef={e.cd_ref}
                    ariaLabel={ficheAriaLabel(e)}
                    variant="icon"
                    fromHref={fromHref}
                    className="w-11 h-11"
                  />
                </div>
              </li>
              )
            })}
          </ul>

          {/* Volumétrie W2 : déplier le reste côté client (payload déjà chargé). */}
          {hasMore && (
            <div className="mt-4 flex justify-center">
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-expanded={expanded}
                aria-controls={listId}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-white/20 hover:bg-white/30 text-gray-700 transition-colors"
              >
                {expanded ? (
                  <>Réduire la liste <span aria-hidden="true">▴</span></>
                ) : (
                  <>Voir les {formatNumberFull(sorted.length)} espèces <span aria-hidden="true">▾</span></>
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </StatCalqueHote>
  )
}

export default TaxonEspecesTable
