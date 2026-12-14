// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Châssis commun des fiches espèce / taxon supra — Story 15-2 (Epic 15, A.2).
 *
 * Principe FIGÉ : « standardiser le CHÂSSIS, pas les ORGANES ». Ce
 * module aligne le gabarit des 6 surfaces fiche (espèce + 5 rangs supra) sur
 * la fiche territoire (`TerritoirePageClient` : `w-full full-width-layout
 * px-6 py-8`) en alignant les organes éditoriaux sur la même pleine largeur
 * (prep-postEpic15-1 a inversé la borne « largeur de lecture » de 15-2).
 *
 *   <FicheShell>                 — <main> pleine largeur, gabarit territoire, pile de cadres
 *     <FicheTete>                — retour, titre, actions : un cadre sous 1024, cadres séparés au-dessus (mobile-4, mobile-9)
 *     <FicheZoneFiltres/>        — emplacement réservé (15-7/15-10), collapse vide
 *     <FicheZoneStats/>          — emplacement réservé (15-7/15-10), collapse vide
 *     <FicheColonneEditoriale>   — flux éditorial PLEINE LARGEUR (prep-postEpic15-1, inverse 15-2)
 *
 * Coquille pure : AUCUN état, AUCUN accès store (Option C — l'état arrive en
 * 15-8/15-10). Les zones réservées rendent un conteneur vide à hauteur nulle
 * (pas de « trou gris », A.9/AC3) avec data-testid stables pour 15-7/15-10.
 */

import LienInterne from '@/components/LienInterne'
import { useState, type ReactNode } from 'react'
import { Search } from 'lucide-react'
import { FilterBarShell } from '@/components/filters/FilterBarShell'
import { CIBLE_TACTILE_ISOLEE } from '@/lib/responsive/touchTargets'
import type { AncreVisite } from '@/lib/visites/types'

/**
 * Conteneur racine pleine largeur — mêmes bornes/paddings de page que la
 * fiche territoire (AC1 : `w-full full-width-layout px-6 py-8`). Le
 * `min-h-[60vh]` est conservé de l'ancien `<main>` fiche (anti-saut de footer
 * pendant le chargement) — il n'appartient PAS au gabarit territoire.
 */
export function FicheShell({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    /* Pile de premier niveau (story `backlog-mobile-4-rythme-vertical-fiches`, D3) : l'écart
       entre la tête, le bandeau éventuel et l'explorable appartient à CE conteneur. */
    <main className="min-h-[60vh] w-full full-width-layout px-6 py-8 pt-[calc(2rem_+_env(safe-area-inset-top))] flex flex-col gap-espace-cadre" data-pile-cadres data-testid={testId}>
      {children}
    </main>
  )
}

/**
 * LA TÊTE des trois fiches : un arbre, deux habillages (story `backlog-mobile-4-rythme-vertical-fiches`,
 * D4/D5, amendée par `backlog-mobile-9-tete-fiche-cadres-separes-ordinateur`, D1 à D8).
 *
 * Consommée par la fiche espèce, la fiche taxon supra ET la fiche territoire : une seule forme.
 *
 *  - **sous 1024** (petit et moyen) : UN cadre peint, le groupe `.modern-card`. Lien retour en tête,
 *    puis surtitre et titre, puis les actions (sous un filet en petit, à droite en moyen). Les
 *    `chiffres` éventuels du territoire sont un cadre à part, dessous.
 *  - **à 1024 et plus** : les cadres séparés d'avant mobile-4, sur une rangée : retour | titre |
 *    chiffres | actions. Le groupe et sa rangée intérieure passent en `display: contents` (aucune
 *    boîte, donc aucune peinture) ; leurs segments `data-cadre-tete` deviennent des items de la
 *    rangée de l'enveloppe et sont peints par la règle dédiée de `globals.css` (voisine de
 *    `.modern-card`, dont elle recopie l'habillage). `lg:order-last` sur les actions place les
 *    chiffres, qui suivent dans le DOM, entre le titre et elles.
 *
 * L'écart horizontal de la rangée est celui de la compaction 20-8 (12 px en `lg`, 16 px à partir
 * de 1280), pas le jeton `espace-cadre` : 36 px de plus pour le titre à 1024, la largeur la plus
 * serrée. Le jeton reste la règle des piles verticales, celle de l'enveloppe sous 1024.
 *
 * ⚠️ **Repli par le contenu, pas par l'écran** (décision du 2026-10-01, mobile-9). Le
 * territoire « full options » (2 chiffres et 4 actions) ne tient pas sur une rangée à 1024 : retour
 * 194 + chiffres 260 + actions 458 + écarts et marges de page laissaient 0 px au titre, et la
 * rangée débordait. Le titre réclame donc une base de 240 px (`lg:basis-[240px]`) et l'enveloppe
 * passe à la ligne (`lg:flex-wrap`) quand elle ne peut pas la lui donner : chiffres et actions
 * descendent sur une seconde rangée, alignés à droite (`lg:justify-end`, sans effet tant que le
 * titre s'étire). Aucun seuil d'écran de plus : les fiches espèce et taxon, et le territoire à
 * trois cadres, restent sur une rangée dès 1024.
 *
 * ⛔ **Jamais deux têtes rendues l'une masquée, jamais de `matchMedia`** (D5) : deux `h1`, deux
 * barres d'actions, deux `fiche-back-link`, un remontage au redimensionnement. Un seul arbre ; la
 * bascule est en CSS.
 *
 * ⛔ **Jamais `display: contents` sur l'élément qui porte `data-tete-fiche`.** Le Sommaire
 * (`SectionTOC`) l'observe pour ne paraître qu'une fois la tête sortie de l'écran (D7 de
 * mobile-4) : sans boîte, l'observateur ne le voit jamais intersecter et le Sommaire reste affiché
 * en haut de page. `contents` ne se pose que sur les deux `div` neutres, sans rôle ni aria.
 * `data-tete-fiche` est aussi cherché par les E2E : un seul par page.
 *
 * ⛔ Aucun `.modern-card` dans les emplacements : titre et actions sont du CONTENU, et un segment
 * `.modern-card` serait peint deux fois sous 1024. Et un cadre peint (`backdrop-filter`) fait
 * « containing block » de tout descendant `fixed` : une modale montée dans `actions` sans portail
 * serait rognée au cadre (voir `FicheActionsBarConnected`). C'est vrai aussi du segment peint.
 */
export function FicheTete({
  retour,
  titre,
  actions,
  chiffres,
  className = '',
  dataTour,
  colonne = false,
}: {
  retour: ReactNode
  titre: ReactNode
  actions?: ReactNode
  /** Le cadre des chiffres du territoire, nœud COMPLET (il porte sa propre peinture). */
  chiffres?: ReactNode
  className?: string
  /** L'ancre de visite guidée du cadre de tête (story `backlog-visites-12-contenu-v1`) : un attribut, rien d'autre. */
  dataTour?: AncreVisite
  /**
   * La tête dans le bandeau latéral (story `backlog-bandeau-5`, D5-2) : 320 px de large à toutes
   * les largeurs, elle garde la forme de petit gabarit (un cadre, retour en petit lien, titre puis
   * actions sous un filet). Ni classes `sm:` ni `lg:` de rangée, et pas de segment `data-cadre-tete` :
   * la règle de `globals.css` qui les peint à 1024 et plus ne s'applique pas. Absente : inchangée.
   */
  colonne?: boolean
}) {
  if (colonne) {
    return (
      <div className={`flex flex-col gap-espace-cadre min-w-0 fade-in-up ${className}`.trim()} data-tete-fiche data-tete-colonne data-tour={dataTour}>
        <div className="modern-card shadow-xl p-marge-cadre min-w-0">
          <div>{retour}</div>
          <div className="mt-1 flex flex-col gap-3">
            {/* Le titre des fiches (`data-titre-fiche`) monte à 36 px à partir de 1024, fait pour la
                rangée de tête du classique : dans les 320 px du bandeau, il revient à la taille du
                titre du territoire, et un mot plus long que la colonne (« Phœnicoptériformes ») se
                coupe en fin de ligne au lieu de déborder. */}
            <div className="min-w-0 [&_[data-titre-fiche]]:text-2xl! [&_h1]:hyphens-auto [&_h1]:wrap-break-word">{titre}</div>
            {/* Les boutons d'action (100 px au moins à partir de 1024, libellés sur une ligne) ne
                tiennent pas à quatre, ni même à trois, dans les 320 px du bandeau : leur rangée
                (`data-rangee-actions`, territoire et `FicheActionsBar`) passe en deux colonnes,
                sans les filets verticaux de la rangée. */}
            {actions && (
              <div className="border-t border-black/10 pt-3 [&_[data-rangee-actions]]:grid! [&_[data-rangee-actions]]:grid-cols-2 [&_[data-rangee-actions]]:gap-y-1 [&_[data-rangee-actions]>*]:border-0!">
                {actions}
              </div>
            )}
          </div>
        </div>
        {chiffres}
      </div>
    )
  }
  return (
    <div
      className={`flex flex-col gap-espace-cadre lg:flex-row lg:flex-wrap lg:justify-end lg:items-stretch lg:gap-3 xl:gap-4 min-w-0 fade-in-up ${className}`.trim()} /* gabarit-exempt: compaction-20-8 */
      data-tete-fiche
      data-tour={dataTour}
    >
      <div className="modern-card shadow-xl p-marge-cadre min-w-0 lg:contents" data-groupe-tete>
        <div data-cadre-tete="retour" className="lg:flex-none">{retour}</div>
        <div className="mt-1 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 lg:contents">
          <div data-cadre-tete="titre" className="min-w-0 flex-1 lg:basis-[240px] lg:flex lg:flex-col lg:justify-center lg:overflow-hidden">
            {titre}
          </div>
          {actions && (
            <div
              data-cadre-tete="actions"
              className="border-t border-black/10 pt-3 sm:shrink-0 sm:border-t-0 sm:pt-0 lg:flex-none lg:order-last lg:flex lg:items-center"
            >
              {actions}
            </div>
          )}
        </div>
      </div>
      {chiffres}
    </div>
  )
}

/** Le survol et le focus clavier de la tête : `.survol-voile` (story backlog-cliquables-5), aucun fond. */
const CLASSE_RETOUR_TETE = `inline-flex items-center gap-1.5 -ml-2 px-2 rounded-lg survol-voile transition-colors ${CIBLE_TACTILE_ISOLEE}`

/**
 * Un bouton de la rangée d'actions de la tête, fiche territoire (`TerritoirePageClient`) comme fiches
 * espèce et taxon (`FicheActionsBar`) : la classe seule est partagée, pas les composants (story
 * backlog-cliquables-5, D5-3). `.survol-voile` peint le survol : aucun `bg-*` ici.
 */
export const CLASSE_ACTION_TETE =
  'p-2 sm:p-3 text-center flex-1 min-w-[70px] sm:min-w-[80px] lg:min-w-[100px] survol-voile transition-colors first:rounded-l-lg last:rounded-r-lg'

/**
 * Le lien retour de la tête : un composant, deux habillages.
 *
 *  - **sous 1024** (mobile-4, D4) : petit lien en tête du cadre, cible tactile de 44 px.
 *  - **à 1024 et plus** (mobile-9, D2) : l'aspect d'avant mobile-4, grosse flèche au-dessus du
 *    libellé, centrés, et le lien remplit son segment, donc tout le cadre est cliquable. Cet
 *    habillage vit dans la règle des segments de `globals.css` (`[data-cadre-tete="retour"]`) et
 *    non en classes `lg:` : il ne vaut QUE dans la tête. Le même lien en tête d'une carte d'erreur
 *    (fiches espèce et taxon) garde sa petite forme à toutes les largeurs.
 *
 * Deux comportements, une seule apparence :
 *  - `href` (fiches espèce et taxon) : destination et libellé CONTEXTUELS, résolus par
 *    `resolveBack()` depuis un `?from=` déjà passé par `parseFromHref` (anti open redirect).
 *    Même `data-testid="fiche-back-link"` qu'avant, verrouillé par `retour-multi-niveaux.spec.ts`.
 *  - `onClick` (fiche territoire) : `handleReturnHome`, qui remet à zéro la vue de carte et le
 *    type actif avant de naviguer. Ce n'est PAS une simple navigation : il reste un `<button>`.
 *
 * ⛔ Jamais un libellé fixe « Accueil » : un lien qui ramène à une commune dirait faux.
 * La flèche est décorative (`aria-hidden`) : le nom accessible est le libellé seul.
 */
export function FicheTeteRetour(
  props: { label: string } & ({ href: string; onClick?: never } | { onClick: () => void; href?: never }),
) {
  const contenu = (
    <>
      <span aria-hidden="true" data-fleche-retour className="text-lg font-bold text-gradient leading-none">←</span>
      <span className="nav-button-label">{props.label}</span>
    </>
  )
  if (props.href !== undefined) {
    return (
      <LienInterne href={props.href} data-testid="fiche-back-link" className={CLASSE_RETOUR_TETE} title={props.label}>
        {contenu}
      </LienInterne>
    )
  }
  return (
    <button type="button" onClick={props.onClick} className={CLASSE_RETOUR_TETE} title={props.label}>
      {contenu}
    </button>
  )
}

/** Colonne éditoriale pleine largeur (`max-w-6xl mx-auto` retiré, décision PO post-Epic 15). */
export function FicheColonneEditoriale({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-4 w-full" data-testid="fiche-colonne-editoriale">
      {children}
    </div>
  )
}

/** Bande pleine largeur hors colonne éditoriale (bandeau statuts, carte d'erreur). */
export function FicheBandeLecture({
  children,
  className = '',
}: {
  children: ReactNode
  className?: string
}) {
  return <div className={`w-full ${className}`.trim()}>{children}</div>
}

/**
 * Cadre `.modern-card` titré + collapsible — MIROIR VISUEL de `FilterBar`/`StatsToggle`
 * territoire (prep-postEpic15-2).
 *
 * Story 18-20 : le chrome (carte + header icône/titre/chevron + région collapsible) est
 * désormais la primitive store-agnostique partagée `FilterBarShell` (`src/components/filters/`).
 * Ce wrapper ne porte plus que l'ÉTAT LOCAL d'ouverture (a11y collapse) et le câble en
 * `controlled` sur le Shell — refactor PUR, rendu byte-identique au markup recopié précédent.
 * Source unique de présentation : la frontière anti-couplage Epic 15 (AD1/CS4) est honorée
 * (aucun store ne traverse `filters/`), et reformulée d'« interdit d'importer » en « importer
 * la présentation partagée, jamais un store/action ».
 */
export function FicheCadreCollapsible({
  titre,
  icone,
  idRegion,
  children,
  className = '',
  testId,
  defautOuvert = true,
}: {
  titre: string
  icone: ReactNode
  idRegion: string
  children: ReactNode
  className?: string
  testId?: string
  defautOuvert?: boolean
}) {
  const [ouvert, setOuvert] = useState(defautOuvert)
  return (
    <FilterBarShell
      title={titre}
      icon={icone}
      collapsibleId={idRegion}
      collapsed={!ouvert}
      onToggleCollapse={() => setOuvert((v) => !v)}
      collapseLabels={{ collapse: `Replier ${titre.toLowerCase()}`, expand: `Déplier ${titre.toLowerCase()}` }}
      className={className}
      testId={testId}
      collapseButtonType="button"
      headerClassName="flex items-center gap-2"
      bodyClassName="mt-4"
    >
      {children}
    </FilterBarShell>
  )
}

/**
 * Zone filtres (prep-postEpic15-2) — habille les contrôles `FicheFiltres` d'un cadre
 * `.modern-card` titré « Filtres » collapsible, parité visuelle `FilterBar` territoire.
 *
 * Le cadre titré n'est monté QUE lorsqu'il y a une matière filtrable (`present`) : sinon
 * on rend le seam vide (data-testid stable, pas de « trou gris » — A.9/AC3). La décision
 * `present` est portée par l'explorable (qui détient `useFicheDerivedData`), miroir de la
 * garde `return null` interne de `FicheFiltres`.
 */
export function FicheZoneFiltres({
  children,
  present = false,
  dansMenuSousLarge = false,
}: {
  children?: ReactNode
  present?: boolean
  /**
   * Sous 1024 px, le menu de la page porte les filtres (story backlog-bandeau-3, D3-9) : la zone
   * est masquée en CSS (`max-lg:hidden`), sans nœud de plus dans la pile. Elle reste montée : sa
   * barre publie le nombre de filtres actifs.
   */
  dansMenuSousLarge?: boolean
}) {
  return (
    /* `empty:hidden` (mobile-4, D3) : vide, ce réceptacle recevrait un écart de la pile comme un
       cadre, soit un double écart. Un `display:none` n'est pas un item flex. */
    <div data-testid="fiche-zone-filtres" className={dansMenuSousLarge ? 'empty:hidden max-lg:hidden' : 'empty:hidden'}>
      {present && (
        <FicheCadreCollapsible
          titre="Filtres"
          icone={<Search size={20} color="var(--color-accent-ink-site)" aria-hidden="true" />}
          idRegion="fiche-filtres-collapsible"
        >
          {children}
        </FicheCadreCollapsible>
      )}
    </div>
  )
}

/**
 * Zone statistiques — RÉCEPTACLE inchangé (le contenu charts/skeleton/état vide est posé
 * par les explorables 15-10a/b). prep-postEpic15-2 NE monte PAS de cadre chrome titré
 * « Statistiques » à ce stade : correction C1/AC2bis (BLOQUANT, 2026-06-10) —
 * un cadre titré sans chips ressemble à un bug de chargement (« no promise, no betrayal »).
 * Le cadre chrome titré « Statistiques » (miroir `StatsToggle`, réceptacle du chipset) est
 * monté seulement quand il aura des chips, en 15-prep-3c, via `FicheCadreCollapsible`.
 */
export function FicheZoneStats({ children }: { children?: ReactNode }) {
  // `empty:hidden` : même raison que `FicheZoneFiltres` (vide tant que `statsReady` est faux).
  return <div data-testid="fiche-zone-stats" className="empty:hidden">{children}</div>
}
