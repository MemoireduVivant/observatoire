// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Panneau « À propos » — compagnon d'exploration de l'arbre du vivant `/especes`
 * (story prep-postepic10-12, ajustée le 2026-06-08). Fixe et agrandi dans la
 * colonne droite (entre la liste et les chips de filtres). Décrit en quelques phrases
 * le taxon **regardé** (nœud survolé en preview, ou nœud actif épinglé), avec
 * **dégradation générative** (V3) : si le nœud n'a pas de texte, on remonte au plus
 * proche ancêtre décrit (« Sa famille, les … ») via la lignée (10-10) + la route
 * 10-11 (`useTaxonDescription`, D1=A). Pire cas (aucun ancêtre décrit jusqu'au règne,
 * p.ex. table non seedée ou trou de couverture insectes) → état vide ASSUMÉ
 * (« Pas encore de description… ») — JAMAIS de duplication des KPI déjà affichés.
 *
 * Rôles : depuis la story prep-postepic10-14, l'**intro Wikipédia complète** (tous les
 * paragraphes du chapeau, ingérée via `prop=extracts&exintro&explaintext`) est affichée
 * ICI **déroulable** — plus de troncature « … » (inverse la D3 de 10-12). Chaque
 * paragraphe (séparé par un `\n` simple ou multiple, story 18-27) est rendu en un `<p>`
 * distinct (`splitDescriptionParagraphs`) ; le
 * scroll est porté par la `<section overflow-y-auto>`. La fiche `/taxon`·/`espece` lit la
 * même table et affiche le même texte (section « À propos », lien « Voir la fiche
 * complète → » toujours présent). Le helper pur `truncateToSentences` est CONSERVÉ
 * (exporté + testé) pour le futur réglage admin « max caractères » (hors scope ici), mais
 * il n'est PLUS appelé au rendu (D1=A). Date géologique (V5) en accroche **par présence**
 * de la donnée (`date_geo_label` non-null), quel que soit le rang — fin du gating par
 * rang `GEO_RANGS` (story prep-postepic10-15). Attribution CC-BY-SA (V6). a11y :
 * `aria-live="polite"`, focusable, reduced-motion.
 *
 * Story 25-3 — la card est REPLIABLE via `CollapsibleSidebarCard`, avec exactement le
 * même geste que la card « Couches » du territoire. Le wrapper vit ICI (D1), pas aux
 * deux call-sites d'`EspecesPageClient` : un seul câblage, donc la parité desktop /
 * mobile ne dépend plus d'une convention. La `<section aria-label="À propos du taxon">`
 * reste la RACINE (D2 — `@invariant` de `e2e/fiches-especes/panneau-description.spec.ts`).
 * Contrepartie assumée de D1 : `useTaxonDescription` est appelé au niveau du composant,
 * donc HORS de la zone repliable — replié, le panneau continue de résoudre la
 * description du nœud épinglé. Sans effet observable (routes cachées `CACHE_AGGREGATES`).
 * Ne PAS déplacer le hook dans un sous-composant pour « économiser » ce fetch : ça
 * re-fabriquerait à l'intérieur la duplication que D1 vient d'éliminer.
 *
 * Le panneau n'écrit PAS le store (contexte lecture isolé). Le « pin » (clic/tap) est
 * géré par le parent (setActiveNode) ; ici on n'expose que `onPinTaxon` pour le
 * mini-fil d'Ariane d'héritage (cliquer un ancêtre l'épingle).
 *
 * Story 26-12 — le composant sert désormais DEUX surfaces via la prop `variant` (ajout PUR,
 * défaut `'sidebar'` = rendu historique strictement inchangé) : la card repliable de la
 * colonne de droite, et le « cadre 2 » de la fiche taxon inline (mode Tableau de `/especes`),
 * où il porte à lui seul 3 des 6 blocs de la liste FERMÉE (nom · « Apparu en… » · À propos).
 * Les quatre différences du variant `'cadre'` sont documentées sur la prop.
 *
 * ⛔⛔ **Ce composant ne lit JAMAIS `features.show_apropos_especes`** (ADR-02 de
 * `backlog-apropos-especes-optionnel`). Le réglage admin gate l'**INSTANCE** de la colonne de
 * droite dans `EspecesPageClient` — ses DEUX sites de rendu — jamais le composant lui-même. Un
 * flag lu ici ferait passer la liste fermée du cadre 2 de **6 blocs à 5** dès qu'un admin
 * décoche : sans erreur, sans test rouge, sans que personne ne relie la cause à l'effet. Une
 * assertion STATIQUE monte la garde (`PanneauDescription.test.tsx`) — et comme elle strip les
 * commentaires, le présent paragraphe ne la fait pas rougir : il documente, il ne protège pas.
 */

import React, { useMemo } from 'react'
import { BookOpen, ArrowRight, Clock } from 'lucide-react'
import CollapsibleSidebarCard from '@/components/CollapsibleSidebarCard'
import { taxonPathFromActiveNode } from '@/lib/taxonPath'
import {
  useTaxonDescription,
  descriptionCandidatesFromSegments,
} from '@/hooks/useTaxonDescription'
import { especeFicheHref, taxonFicheHref } from '@/lib/ficheRoutes'
import { heritageDepuisAccueil } from '@/lib/especes/accueilVersFiche'
// Story BAS-1bis — relevé en revue adverse : ce lien était une ancre BRUTE (`<a href>`), donc
// invisible aux trois rideaux de `previewLiensCablage.test.ts` (qui scannent l'import de
// `next/link`, `router.push(` et `history.*State(`). L'inventaire G1 de la story reposait sur
// `grep "from 'next/link'"`, structurellement aveugle à cette forme : le chiffre « 12 fichiers »
// était un artefact de la méthode. C'est le SEUL chemin de sortie du panneau de l'arbre du
// vivant, sur `/especes`, c'est-à-dire la surface de démonstration la plus dense du produit.
import LienInterne from '@/components/LienInterne'
import { RANG_LIBELLE, type TaxonRangSupra, isTaxonRangSupra } from '@/lib/taxonRang'
import { splitDescriptionParagraphs, formatGeoDate } from '@/lib/taxonDescriptions'
import { translateTaxonLabel } from '@/utils/formatters'
import { nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import type { ActiveNode } from '@/store/slices/types'
import type { EspeceCatalogue } from '@/types/espece-catalogue'

// ───────────────────────────── Helpers purs (testables) ─────────────────────────────

/**
 * Tronque un texte à `maxSentences` phrases. Découpe sur `.`/`!`/`?` suivis d'un
 * espace ou de la fin. Préserve la ponctuation finale ; ajoute « … » si du texte a
 * été coupé. Robuste aux abréviations rares (on ne vise pas la perfection
 * linguistique, juste un extrait court non trompeur).
 *
 * ⚠️ N'EST PLUS APPELÉ au rendu depuis la story prep-postepic10-14 (D1=A) : le
 * panneau affiche désormais l'intro complète déroulable. Le helper pur (et ses
 * tests) est CONSERVÉ exporté pour le futur réglage admin « max caractères »
 * (story future, côté rendu) — ne pas le supprimer.
 *
 * Filet de sécurité `maxChars` (code review) : un résumé sans
 * ponctuation terminale (ou concaténé sans espace) ne matche aucune phrase et
 * renverrait le texte ENTIER — on borne alors en dur (sans couper un mot) pour
 * honorer le contrat « extrait court » quoi qu'il arrive.
 */
export function truncateToSentences(text: string, maxSentences = 3, maxChars = 320): string {
  const trimmed = text.trim()
  if (!trimmed) return ''
  const matches = trimmed.match(/[^.!?]+[.!?]+(\s|$)/g)
  let result =
    matches && matches.length > maxSentences
      ? `${matches.slice(0, maxSentences).join('').trim()} …`
      : trimmed
  if (result.length > maxChars) {
    result = `${result.slice(0, maxChars).replace(/\s+\S*$/, '').trimEnd()} …`
  }
  return result
}


/**
 * Introduction du décrochage d'héritage (V3 / AC3) : « Sa famille, les … » /
 * « Son ordre, les … ». Genre grammatical par rang (famille/classe = f → « Sa » ;
 * ordre/embranchement/règne = m → « Son »). L'espèce n'est jamais un ancêtre.
 */
const RANG_POSSESSIF: Record<TaxonRangSupra, { intro: string }> = {
  regne: { intro: 'Son règne, les' },
  phylum: { intro: 'Son embranchement, les' },
  classe: { intro: 'Sa classe, les' },
  ordre: { intro: 'Son ordre, les' },
  famille: { intro: 'Sa famille, les' },
}

export function degradationIntro(rang: TaxonRangSupra, nom: string): string {
  // Story 18-43 — français pour tous les rangs (fallback latin), plus seulement le règne.
  const affiche = translateTaxonLabel(nom)
  return `${RANG_POSSESSIF[rang].intro} ${affiche}`
}

// ───────────────────────────── Composant ─────────────────────────────

export interface PanneauDescriptionProps {
  /** Nœud regardé (survol preview ou actif épinglé). `null` = placeholder. */
  node: ActiveNode | null
  /** Catalogue global (pour dériver la lignée du nœud — taxonPath). */
  catalogue: readonly EspeceCatalogue[]
  /** Href de retour injecté au lien fiche (`?from=`). Défaut `/especes`. */
  fromHref?: string
  /** Épingle un ancêtre cliqué dans le mini-fil d'héritage (→ setActiveNode parent). */
  onPinTaxon?: (sel: { rang: TaxonRangSupra; cdRef: number | null; nom: string }) => void
  /** Story prep-postepic10-13 (V5e) — affiche la signature « Une production Nature en
   * ligne » en pied quand le panneau occupe le slot « Couches » (la card « Filtres »
   * qui la portait jusqu'ici a été retirée). Depuis 25-3 elle passe par le slot
   * `footer` du wrapper repliable : elle reste donc lisible card REPLIÉE (D3). */
  showSignature?: boolean
  /**
   * Story 26-12 (D4) — surface d'accueil. **Ajout PUR** : `'sidebar'` (défaut) = card
   * repliable de la colonne de droite, rendu INCHANGÉ.
   *
   * `'cadre'` = bloc du « cadre 2 » (fiche taxon inline, mode Tableau). Exactement QUATRE
   * différences, et pas une de plus :
   *  1. **pas de `CollapsibleSidebarCard`** — le chevron, le libellé « À propos » et le slot
   *     `footer` sont la grammaire d'une *card de sidebar* (25-2/25-3) ; dans un cadre de
   *     ~940 px il n'y a rien à replier ;
   *  2. **pas de signature** « Une production Mémoire du Vivant » : elle appartient au pied de
   *     la sidebar (V5e de `prep-postepic10-13`) — `showSignature` est donc ignoré ici ;
   *  3. **pas de `h-full` ni d'`overflow-y-auto`** sur la `<section>` : l'ascenseur est celui
   *     du cadre 2 (porté par le host). Deux scrollers imbriqués = double ascenseur ;
   *  4. **hauteur naturelle** — aucun plafond (`max-h-72`/`max-h-52` vivent aux call-sites
   *     sidebar, pas ici).
   *
   * ⛔ La `<section aria-label="À propos du taxon">` reste la RACINE dans les DEUX variants :
   * c'est le `@invariant` de `e2e/fiches-especes/panneau-description.spec.ts` (D2 de 25-3),
   * dont le locator est en mode strict.
   *
   * Story `backlog-cadre-2` (AC-A1/AC-B3) — **cinquième** différence : en `'cadre'`, le lien
   * « Voir la fiche complète » remonte **sous le titre** (il appartient au bloc « identité »
   * de l'ordre de lecture demandé), au lieu de clore la section. En `'sidebar'` il reste en
   * pied, inchangé.
   */
  variant?: 'sidebar' | 'cadre'
  /**
   * Story `backlog-cadre-2` (D3) — contenu injecté **entre l'identité et le récit**, honoré
   * en `variant='cadre'` UNIQUEMENT (ignoré en `'sidebar'` : la card repliable n'a pas de
   * place pour un carrousel).
   *
   * ⚠️ **Un slot, et pas une extraction `TaxonIdentite` + `TaxonRecit`.** L'ordre de lecture
   * demandé intercale le carrousel entre le nom et « Apparu en… », or ces blocs sont **un
   * seul composant**. Découper aurait déplacé la `<section aria-label="À propos du taxon">`
   * de la racine — c'est-à-dire cassé le `@invariant` en mode STRICT de
   * `e2e/fiches-especes/panneau-description.spec.ts`. Injecter un carrousel dans un composant
   * nommé « PanneauDescription » est inélégant : coût assumé, l'alternative touche un
   * invariant E2E pour un gain de nommage.
   */
  slotApresIdentite?: React.ReactNode
  /**
   * Story backlog-smartphone-2 (D5, P5-2) — honorée en `variant='sidebar'` SEULEMENT (défaut
   * `false`). Vraie, l'enveloppe `CollapsibleSidebarCard` n'est pas rendue : ni titre, ni
   * chevron, ni `aria-expanded`. C'est la feuille « À propos » plein écran de `/especes` qui la
   * pose : son en-tête de feuille (`EnteteFeuille`) porte déjà le titre, et le chevron, à côté
   * du X, replierait le seul contenu de la feuille.
   * Le contenu est rendu à plat et la signature (`showSignature`) le suit directement. Restent
   * identiques : la `<section aria-label="À propos du taxon">` racine (`@invariant` E2E), son
   * `tabIndex={0}`, son `overflow-y-auto overscroll-contain` (seul scroller), le lien « Voir la
   * fiche complète » en pied. Le slot du flux (grand gabarit) garde titre et chevron.
   */
  masquerTitre?: boolean
}

/**
 * Lien « Voir la fiche complète → » du nœud regardé, ou `null` si pas de cible valide. Story
 * `backlog-filtres-especes-11-heritage-fiche` : la fiche hérite des filtres de l'accueil ; une fiche
 * supra reçoit sa taxonomie tronquée au nœud, tranchée sur le catalogue (domaine).
 */
function ficheHrefForNode(node: ActiveNode, fromHref: string, catalogue: readonly EspeceCatalogue[]): string | null {
  if (node.rang === 'espece') {
    return especeFicheHref(node.cdRef, fromHref, null, heritageDepuisAccueil(fromHref, { rang: 'espece' }))
  }
  if (node.cdRef == null) return null
  const heritage = heritageDepuisAccueil(fromHref, { rang: node.rang, nom: node.nom, catalogue })
  return taxonFicheHref(node.rang, node.cdRef, fromHref, heritage)
}

/** Une ligne de l'en-tête : son texte, et l'italique du latin d'une espèce (D-N10). */
interface LigneEnTete {
  texte: string
  italique: boolean
}

/**
 * Titre + surtitre + latin conservé affichés pour le nœud regardé (header léger du panneau).
 *
 * Série `backlog-noms-fr` (D-N1, D-N4, D-N10) : le nom français (`nomAffichableTaxon`, jamais la
 * liste `nom_vern` brute) en titre, le latin en second ; sans nom français, le latin seul. Le
 * latin d'une espèce est en italique, en titre comme en second ; celui d'un rang supra en romain.
 */
function nodeHeader(node: ActiveNode): { titre: LigneEnTete; surtitre: LigneEnTete | null; latin: LigneEnTete | null } {
  if (node.rang === 'espece') {
    const e = node.espece
    const sci = e.nom_valide?.trim() || node.nom
    const nom = nomAffichableTaxon({ rang: 'espece', latin: sci, nomVern: e.nom_vern, cdRef: e.cd_ref })
    // Le latin (scientifique) est déjà porté par le surtitre quand un nom français existe.
    return nom.secondaire !== null
      ? { titre: { texte: nom.principal, italique: false }, surtitre: { texte: nom.secondaire, italique: true }, latin: null }
      : {
          titre: { texte: sci, italique: true },
          surtitre: e.group2_inpn ? { texte: e.group2_inpn, italique: false } : null,
          latin: null,
        }
  }
  // Story 18-43 — titre français (fallback latin) + latin conservé en secondaire quand
  // il diffère ; le surtitre reste le NOM DU RANG (RANG_LIBELLE), inchangé.
  const nom = nomAffichableTaxon({ rang: node.rang, latin: node.nom })
  return {
    titre: { texte: nom.principal, italique: false },
    surtitre: { texte: RANG_LIBELLE[node.rang], italique: true },
    latin: nom.secondaire !== null ? { texte: nom.secondaire, italique: false } : null,
  }
}

export default function PanneauDescription({
  node,
  catalogue,
  fromHref = '/especes',
  onPinTaxon,
  showSignature = false,
  variant = 'sidebar',
  slotApresIdentite,
  masquerTitre = false,
}: PanneauDescriptionProps) {
  const reducedMotion = usePrefersReducedMotion()
  const isCadre = variant === 'cadre'

  // Signature « Mémoire du Vivant » en pied (V5e) — passée au slot `footer` du wrapper
  // repliable (25-3, D3) : rendue dans les deux BRANCHES (placeholder + résolu) ET dans
  // les deux ÉTATS (déplié + replié), comme la signature territoire (Sidebar.tsx).
  // ⚠️ Plus de `mt-auto`/`shrink-0` : en `footer`, le parent n'est plus un conteneur
  // flex, ils ne pousseraient plus rien — EN SILENCE. Espacement explicite `mt-3 pt-2`,
  // aligné sur le call-site territoire. La hauteur étant désormais pilotée par le
  // contenu (D4), « sous le contenu » EST le bas de la card.
  // ⚠️ 26-12 (D4, point 2) — `!isCadre` est EXPLICITE et non « de toute façon inutilisé » :
  // le slot `footer` n'existe que sur le wrapper repliable, donc la garde paraît redondante
  // aujourd'hui. Elle cesserait de l'être le jour où quelqu'un rendrait `signatureEl`
  // ailleurs — et la signature réapparaîtrait dans un cadre où elle n'a rien à faire.
  const signatureEl = showSignature && !isCadre ? (
    <div className="mt-3 pt-2 border-t border-field-border/30 text-center">
      <p className="text-xs text-gray-600">
        Une production{' '}
        <a
          href="https://memoireduvivant.com"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-gradient hover:underline"
        >
          Mémoire du Vivant
        </a>
      </p>
    </div>
  ) : null

  const segments = useMemo(
    () => taxonPathFromActiveNode(node, catalogue),
    [node, catalogue]
  )
  const candidates = useMemo(
    () => (node ? descriptionCandidatesFromSegments(segments) : null),
    [node, segments]
  )
  const { loading, resolved } = useTaxonDescription(candidates)

  const transitionClass = reducedMotion ? '' : 'transition-opacity duration-200'

  // En-tête + moteur de dépli : depuis 25-3 c'est `CollapsibleSidebarCard` qui produit
  // le `<h2>` (`headingLevel={2}`, structure de titres de `/especes` préservée), le
  // libellé en rampe `.text-gradient` et le chevron — MÊME grammaire de dépli que la
  // card « Couches » du territoire (le but même de la story).
  //
  // ⚠️ Le wrapper est INTERNE au composant (D1), jamais posé aux deux call-sites de
  // `EspecesPageClient` : un seul câblage, donc la parité desktop/mobile est garantie
  // PAR LE CODE et non par convention.
  // ⚠️ Mode NON CONTRÔLÉ (`defaultOpen`) : `expandedCard` est spécifique territoire
  // (ADR-25-04). Les deux instances ont chacune leur état interne, indépendantes.
  // ⚠️ Ni `.modern-card` (portée par les deux call-sites, D2 de 25-2), ni hauteur, ni
  // `overflow-hidden` ici.
  const cardIcon = <BookOpen size={20} color="var(--color-accent-ink-site)" />

  /**
   * Story 26-12 (D4) — enveloppe du contenu, résolue UNE fois et appliquée aux DEUX branches
   * (placeholder + résolue). Les traiter ensemble n'est pas une élégance : les deux portaient
   * jusqu'ici le wrapper repliable **en double**, et n'en convertir qu'une aurait laissé
   * l'autre diverger silencieusement (le placeholder est la branche qu'on regarde le moins).
   */
  const enveloppe = (children: React.ReactNode) =>
    isCadre ? (
      <>{children}</>
    ) : masquerTitre ? (
      // Feuille plein écran (backlog-smartphone-2, D5) : à plat, la signature à la suite.
      <>
        {children}
        {signatureEl}
      </>
    ) : (
      <CollapsibleSidebarCard
        label="À propos"
        icon={cardIcon}
        headingLevel={2}
        defaultOpen={true}
        footer={signatureEl}
      >
        {children}
      </CollapsibleSidebarCard>
    )

  /**
   * Classes de la `<section>` RACINE — la racine elle-même est la MÊME dans les deux variants
   * (D2 de 25-3, `@invariant` de l'E2E) ; seule sa mise en page diffère. En `'cadre'` : ni
   * `h-full` ni `overflow-y-auto` (l'ascenseur est celui du cadre 2, D4 point 3), donc pas de
   * double ascenseur, et la hauteur est celle du contenu (D4 point 4).
   *
   * ⚠️ `overscroll-contain` (story backlog-mobile-7, D5) suit le scroller : dans la feuille
   * « À propos » plein écran de `/especes`, qui n'a pas de scroll-lock (D7 de 28-3.3), c'est
   * lui qui empêche le geste poursuivi en butée de faire défiler la page derrière. La propriété
   * agit sur le conteneur qui défile, jamais sur un parent. Sans effet visible dans le slot du
   * gabarit large.
   */
  const sectionClass = isCadre
    ? 'p-3'
    : 'h-full flex flex-col p-3 overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:outline-offset-2'

  /**
   * ⚠️ **Le `tabIndex` suit le scroller, il n'est pas décoratif.** En `'sidebar'`, la `<section>`
   * porte `overflow-y-auto` : une région défilante DOIT être atteignable au clavier (WCAG 2.1.1),
   * d'où `tabIndex={0}` (et l'anneau de focus qui va avec). En `'cadre'`, D4 point 3 lui retire
   * précisément ce scroller — l'ascenseur est celui du cadre 2. Garder le `tabIndex` y créerait
   * un arrêt de tabulation MORT sur un conteneur ni interactif ni défilant, avec un anneau de
   * focus qui promet une action inexistante, juste avant le premier lien utile. Le retrait du
   * scroll emporte donc le focus qui le servait.
   */
  const sectionTabIndex = isCadre ? undefined : 0

  // Placeholder discret (AC1 — activeNode === null).
  if (!node) {
    return (
      <section
        aria-label="À propos du taxon"
        tabIndex={sectionTabIndex}
        // ⚠️ `overflow-y-auto` aligné sur la branche résolue (25-3, revue) : depuis D4 les
        // DEUX call-sites plafonnent la card en `overflow-hidden`, donc un placeholder qui
        // dépasserait (viewport très étroit) serait désormais COUPÉ en silence au lieu de
        // déborder visiblement. Les deux branches scrollent maintenant à l'identique.
        className={sectionClass}
      >
        {enveloppe(
          /* ⚠️ Plus de `my-auto` : sous la région du wrapper (non flex) il ne centrerait
             plus rien — autant ne pas le laisser mentir (D3). */
          <p aria-live="polite" className="text-sm text-muted-text italic text-center px-2">
            Sélectionnez un groupe dans la représentation ou une espèce dans la liste pour en savoir plus.
          </p>
        )}
      </section>
    )
  }

  const { titre, surtitre, latin } = nodeHeader(node)
  const ficheHref = ficheHrefForNode(node, fromHref, catalogue)

  /**
   * Lien « Voir la fiche complète » — défini UNE fois, rendu à UNE des deux positions selon
   * le variant (`'cadre'` : sous le titre, AC-A1/AC-B3 ; `'sidebar'` : en pied, historique).
   * Le dupliquer aux deux endroits en gatant chacun aurait laissé les deux copies diverger
   * à la première retouche — et le lien est le seul chemin de sortie du panneau.
   */
  const ficheLinkEl = ficheHref ? (
    <LienInterne
      href={ficheHref}
      className={`${isCadre ? 'mt-1' : 'mt-3'} inline-flex items-center gap-1 text-sm font-semibold rounded px-1 py-0.5 hover:underline focus-visible:outline-2 focus-visible:outline-offset-1`}
      style={{ color: 'var(--color-accent-ink-site)' }}
    >
      Voir la fiche complète
      <ArrowRight size={14} aria-hidden="true" />
    </LienInterne>
  ) : null

  // Corps : selon l'état de résolution (loading / direct / ancêtre / pire cas).
  let body: React.ReactNode
  if (loading) {
    body = (
      <div className="space-y-2 animate-pulse" aria-hidden="true">
        <div className="h-3 rounded bg-gray-200" />
        <div className="h-3 rounded bg-gray-200 w-11/12" />
        <div className="h-3 rounded bg-gray-200 w-9/12" />
      </div>
    )
  } else if (resolved) {
    // Intro complète déroulable (story prep-postepic10-14, D1=A) : plus de troncature
    // « … » — un <p> par paragraphe (`\n\n`). Le scroll est porté par la <section>.
    const paragraphes = splitDescriptionParagraphs(resolved.payload.description)
    const geo = formatGeoDate(resolved.payload)
    const isAncestor = resolved.isAncestor
    // Le décrochage « Sa famille, les … » n'a de sens que pour un ancêtre supra ET quand
    // un texte suit (sinon, cas géo-seul 10-16 : la promesse « voici son contexte » sans
    // paragraphe serait trompeuse → on n'affiche que la ligne géo).
    const intro =
      isAncestor && paragraphes.length > 0 && isTaxonRangSupra(resolved.origin.rang)
        ? degradationIntro(resolved.origin.rang, resolved.origin.nom)
        : null

    body = (
      <div className="space-y-2">
        {geo && (
          <p
            className="inline-flex items-start gap-1 text-xs font-semibold uppercase tracking-wide"
            style={{ color: 'var(--color-accent-ink-site)' }}
          >
            {/* Icône ancrée sur la PREMIÈRE ligne (`items-start`), jamais centrée entre
                les lignes quand le libellé passe à la ligne — et dimensionnée en `em`
                pour suivre la taille du texte. Cf. jumeau `TaxonAPropos.tsx`. */}
            <Clock className="size-[1.2em] shrink-0 translate-y-[0.05em]" aria-hidden="true" />
            {geo}
          </p>
        )}
        {intro && (
          <p className="text-xs font-medium text-gray-500">
            Pas encore de description pour ce taxon — voici son contexte.{' '}
            <span style={{ color: 'var(--color-primary-ink-site)' }} className="font-semibold">
              {intro}
            </span>{' '}
            :
          </p>
        )}
        {paragraphes.map((para, i) => (
          <p key={i} className="text-sm leading-relaxed text-gray-700">
            {para}
          </p>
        ))}
        {/* Mini-fil d'héritage cliquable (AC3) — visible en cas de remontée ancêtre. */}
        {isAncestor && onPinTaxon && (
          <AncetresHeritage segments={segments} originNom={resolved.origin.nom} onPin={onPinTaxon} />
        )}
        {/* Attribution CC-BY-SA (V6). */}
        {resolved.payload.source_url && (
          <p className="text-xs text-muted-text">
            Source :{' '}
            <a
              href={resolved.payload.source_url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="underline hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-1"
            >
              Wikipédia
            </a>{' '}
            (CC BY-SA)
          </p>
        )}
      </div>
    )
  } else {
    // Pire cas : aucun ancêtre décrit jusqu'au règne (table non seedée, ou trou de
    // couverture structurel — p.ex. insectes sans article FR). État vide ASSUMÉ — on
    // ne duplique JAMAIS les KPI (déjà affichés dans la card du nœud actif au-dessus).
    // Le lien « Voir la fiche complète » reste rendu plus bas (chemin de sortie).
    // Décision du 2026-06-08 (remplace l'ancien fallback nom + groupe + nb obs).
    body = (
      <p className="text-sm italic text-muted-text">
        Pas encore de description disponible pour ce taxon.
      </p>
    )
  }

  return (
    <section
      aria-label="À propos du taxon"
      tabIndex={sectionTabIndex}
      className={`${sectionClass} ${transitionClass}`}
    >
      {enveloppe(
        <>
          {/* ⚠️ Plus de `shrink-0` (25-3, revue) : ce bloc n'est plus un item flex de la
              <section> mais un enfant de la région du wrapper, qui n'est PAS un conteneur
              flex — `shrink-0` n'y empêche plus rien. Même raison que le `mt-auto` de la
              signature et le `my-auto` du placeholder : une classe inerte ne fait pas de
              dégât, elle raconte juste un montage qui n'existe plus. */}
          <div className="mb-2">
            <p
              className={`text-base font-bold leading-tight${titre.italique ? ' italic' : ''}`}
              style={{ color: 'var(--color-primary-ink-site)' }}
            >
              {titre.texte}
            </p>
            {/* Story 18-43 : latin conservé (rang supra traduit) en secondaire grisé, en romain
                depuis la série `backlog-noms-fr` (D-N10 : l'italique ne vaut que du genre jusqu'en dessous). */}
            {latin && (
              <p className={`text-xs text-gray-500 leading-tight${latin.italique ? ' italic' : ''}`}>{latin.texte}</p>
            )}
            {surtitre && (
              <p className={`text-xs text-gray-500 leading-tight${surtitre.italique ? ' italic' : ''}`}>{surtitre.texte}</p>
            )}
            {/* AC-A1/AC-B3 — en `'cadre'` le lien fait partie du bloc « identité » : il se lit
                juste après le nom, avant le carrousel. En `'sidebar'` il reste en pied. */}
            {isCadre && ficheLinkEl}
          </div>
          {/* D3 — slot du carrousel, ENTRE l'identité et le récit. `'sidebar'` l'ignore
              purement : la card repliable n'a pas de place pour une photo pleine largeur. */}
          {isCadre && slotApresIdentite}
          {/* Pas de `flex-1` : le corps prend sa hauteur naturelle pour que le lien fiche
              suive le texte (et non une boîte contrainte sur laquelle le texte déborde).
              Le scroll éventuel est porté par la <section> (overflow-y-auto) en variant
              `'sidebar'` ; par le cadre 2 en variant `'cadre'` (26-12, D6). */}
          <div aria-live="polite">
            {body}
          </div>
          {/* Lien fiche TOUJOURS présent (V4) — à la fin du texte ; sauf cible cd_ref absente.
              En `'cadre'` il a déjà été rendu sous le titre : ne pas le rendre deux fois. */}
          {!isCadre && ficheLinkEl}
        </>
      )}
    </section>
  )
}

/**
 * Mini-fil d'héritage (AC3) — rend les ancêtres supra de la lignée comme chips
 * cliquables (épinglent l'ancêtre). Rend l'héritage VISIBLE et navigable (invitation,
 * pas aveu de manque). On exclut la racine et l'espèce (non supra), on met en valeur
 * l'ancêtre porteur de la description (`originNom`).
 */
function AncetresHeritage({
  segments,
  originNom,
  onPin,
}: {
  segments: ReturnType<typeof taxonPathFromActiveNode>
  originNom: string
  onPin: (sel: { rang: TaxonRangSupra; cdRef: number | null; nom: string }) => void
}) {
  const ancetres = segments.filter(
    (s) => isTaxonRangSupra(s.rang) && !s.isCurrent
  )
  if (ancetres.length === 0) return null
  return (
    <nav aria-label="Ancêtres taxonomiques" className="flex flex-wrap items-center gap-1 pt-1">
      {ancetres.map((s) => {
        const rang = s.rang as TaxonRangSupra
        const isOrigin = s.nom === originNom
        return (
          <button
            key={`${s.rang}:${s.nom}`}
            type="button"
            onClick={() => onPin({ rang, cdRef: s.cdRef, nom: s.nom })}
            title={`${RANG_LIBELLE[rang]} — ${s.nom}`}
            className="text-xs font-medium rounded-full px-2 py-0.5 hover:underline focus-visible:outline-2 focus-visible:outline-offset-1"
            style={
              isOrigin
                ? { color: 'var(--color-on-accent)', background: 'var(--color-accent)' }
                : { color: 'var(--color-accent-ink-site)', border: '1px solid var(--color-accent-ink-site)' }
            }
          >
            {translateTaxonLabel(s.nom)}
          </button>
        )
      })}
    </nav>
  )
}
