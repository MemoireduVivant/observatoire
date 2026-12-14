// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * `FicheEnQuelquesMotsDuo` — duo demi-écran issu de la SCISSION (Epic 16, A.8) de
 * l'ancien bloc « En quelques mots » (`EnQuelquesMots`, story 13-5). Deux stats
 * registry `kind:'editorial'` `width:'half'` autonomes :
 *   - `fiche.repartitionMonde` → carte de répartition mondiale GBIF (« Répartition mondiale ») ;
 *   - `fiche.galeriePhotos`    → carrousel de photos iNaturalist (« En images »).
 *
 * Composant de LAYOUT/CÂBLAGE (pas de présentation, A.14 #1) : il possède les deux
 * hooks `useRepartition` + `useTaxonMedia`, décide la présence PAR-STAT et pose la
 * grille `grid grid-cols-1 lg:grid-cols-2` avec le `col-span` RÉSOLU. La règle
 * half/full est transposée de `ZoneDashboards.getColSpan()` (divergence fiche /
 * territoire assumée, on ne partage pas le code — mémoire `feedback_fiche_taxon_layout_charts`) :
 *   - 2 stats présentes (pair)   → côte à côte (chacune `col-span-1`) ;
 *   - 1 stat présente  (impair)  → pleine largeur (`col-span-1 lg:col-span-2`) ;
 *   - 0 stat présente            → `return null` (jamais de demi-case orpheline, A.14 #5).
 *
 * Masquage à DEUX niveaux (AC4/AC5) :
 *   - (a) policy (admin, 16-4/16-7) : une clé retirée des slots résolus (`slotKeys`) ⇒
 *     la stat n'est PAS rendue (aucun slot, fetch coupé), MÊME si sa donnée est
 *     présente. Masquage FRANC. Le duo lit donc les SLOTS RÉSOLUS, pas seulement la
 *     présence runtime (5ᵉ combinaison).
 *   - (b) data (post-load) : `nbPays === 0` / `photos.length === 0`.
 *       · EN DUO (les deux stats exposées policy) : la colonne sans donnée garde un
 *         **cadre état-vide** au même `aspect-[3/2]` (gémellité visuelle, story 18-19,
 *         D2). ⚠️ Ceci **INVERSE l'invariant D2 de 13-5** (« jamais de placeholder
 *         non disponible ») — décision PO assumée : effet vitrine, deux cadres
 *         jumeaux propres même quand une donnée manque.
 *       · EN SOLO (une seule stat exposée policy) : pas de jumeau à apparier ⇒
 *         masquage FRANC historique (pas de cadre orphelin pleine largeur).
 *
 * Anti-reflow (D7) : pendant le fetch, le skeleton réserve la dimension cible —
 * jamais l'état vide tant que `loading`. Chaque stat est montée sous
 * `<DashboardErrorBoundary>` (un crash carte ne casse ni la galerie ni la page).
 *
 * Le NOM SCIENTIFIQUE n'est PLUS rendu (AC3 — il vit dans le header de fiche,
 * mémoire `feedback_fiche_taxon_header_pattern`) ; il ne sert plus que d'`alt` au
 * carrousel. Lecture isolée : AUCUNE écriture du store Zustand (cohérent fiches Epic 9).
 */

import { Globe2, Images } from 'lucide-react'
import { useRepartition, type RepartitionTarget } from '@/hooks/useRepartition'
import { useFicheImages } from '@/hooks/useFicheImages'
import RepartitionMondeMapClientLoader from './RepartitionMondeMapClientLoader'
import { EtatSansPhoto } from './PhotoCarousel'
import FicheImagesContent from './FicheImagesContent'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'
import { REPARTITION_MAP_HEIGHT_CLASSES } from '@/lib/repartitionGeo'
import { nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'

/** Clés registry du duo (sous-ensemble de `EDITORIAL_ORDER`). */
export const KEY_REPARTITION_MONDE = 'fiche.repartitionMonde'
export const KEY_GALERIE_PHOTOS = 'fiche.galeriePhotos'

interface Props {
  /** Cible d'enrichissement (espèce ou taxon supra) — alimente les deux hooks. */
  target: RepartitionTarget
  /**
   * Nom scientifique : n'est PLUS rendu (AC3). Il nomme le carrousel (`alt`, nom accessible) par
   * son nom français (série `backlog-noms-fr`, D-N1) : celui du rang pour un taxon supra.
   */
  nomScientifique: string
  /**
   * Espèce seulement : le `nom_vern` TaxRef BRUT, dont le carrousel tire le nom français
   * (`nomFrancaisEspece`). Absent : la surcharge éditoriale du `cd_ref`, sinon le latin.
   */
  nomVern?: string | null
  /**
   * Clés du duo présentes dans les slots RÉSOLUS (`ficheUnifiedSlots`), pilote le
   * masquage *policy* admin. Sous-ensemble de `[KEY_REPARTITION_MONDE, KEY_GALERIE_PHOTOS]`.
   * Défaut = les deux (comportement INV-E : aucune config admin).
   */
  slotKeys?: string[]
}

function MapSkeleton() {
  return (
    <div
      className={`relative w-full ${REPARTITION_MAP_HEIGHT_CLASSES}`}
      role="status"
      aria-busy="true"
      aria-label="Chargement de la répartition mondiale"
    >
      <div className="h-full w-full animate-pulse rounded-xl bg-gray-100" />
    </div>
  )
}

function PhotoSkeleton() {
  return (
    <div
      className="aspect-[3/2] w-full"
      role="status"
      aria-busy="true"
      aria-label="Chargement des photos"
    >
      <div className="h-full w-full animate-pulse rounded-xl bg-gray-100" />
    </div>
  )
}

/**
 * Cadre état-vide de la carte (story 18-19, D2) — pendant du `EtatSansPhoto` de la
 * galerie. Rendu UNIQUEMENT en duo (les deux stats exposées policy) quand la carte
 * n'a pas de répartition, pour préserver la gémellité visuelle au même `aspect-[3/2]`.
 * Ton neutre, pas d'icône alarmante (≠ `role="alert"`).
 */
function CarteEtatVide() {
  return (
    <div
      className="flex aspect-[3/2] w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-gray-200 bg-gray-50/60 text-gray-400"
      role="img"
      aria-label="Répartition mondiale indisponible pour ce taxon"
    >
      <Globe2 size={28} aria-hidden="true" style={{ color: 'var(--color-accent-ink-site)' }} />
      <span className="text-xs">Répartition mondiale indisponible</span>
    </div>
  )
}

export default function FicheEnQuelquesMotsDuo({
  target,
  nomScientifique,
  nomVern = null,
  slotKeys = [KEY_REPARTITION_MONDE, KEY_GALERIE_PHOTOS],
}: Props) {
  // Masquage POLICY (admin) : une clé absente des slots résolus n'est jamais rendue.
  // On coupe aussi le fetch (cible `null` ⇒ hook au repos) pour ne pas requêter une
  // stat masquée admin.
  const showMap = slotKeys.includes(KEY_REPARTITION_MONDE)
  const showGallery = slotKeys.includes(KEY_GALERIE_PHOTOS)

  // Divergence par `kind` (story 18-24) : la moitié « En images » est une galerie
  // d'ESPÈCES FILLES sur une fiche TAXON supra, et le carrousel de photos de l'espèce
  // sur une fiche ESPÈCE.
  // ⚠️ **Cet arbitrage ne vit plus ici** : il est passé dans `useFicheImages`, seul
  // arbitre pour TOUTES les surfaces. Il était écrit deux fois — ici et dans
  // `CadreTaxonInline` — et les deux écritures avaient divergé (le cadre servait les
  // photos de l'unique espèce représentative, d'où Aphididae vide en prod). Rien ne
  // signalait l'écart : chaque surface était cohérente avec elle-même.
  // Ne pas ré-appeler `useTaxonMedia`/`useEnfantsMedia` ici, même « juste pour ce
  // cas » : la garde `ficheImagesCablage.test.ts` rougit.
  const isTaxon = target.kind === 'taxon'

  const { pays, nbPays, loading: repLoading } = useRepartition(showMap ? target : null)
  const images = useFicheImages(showGallery ? target : null)

  // Présence/chargement dérivés PAR LE HOOK — jamais recalculés par surface.
  const galleryLoading = images.loading
  const galleryHasContent = images.hasContent

  // Masquage DATA + anti-reflow (D7). Le `loading` compte comme "présent" (le skeleton
  // réserve la dimension cible — jamais l'état vide tant que ça charge).
  const bothExposed = showMap && showGallery
  const mapHasData = repLoading || nbPays > 0
  const galleryHasData = galleryLoading || galleryHasContent

  // Niveau (b) duo vs solo (story 18-19) : EN DUO, une colonne sans donnée garde un
  // cadre état-vide (gémellité) ⇒ elle reste "rendue". EN SOLO, masquage franc
  // historique (pas de cadre orphelin pleine largeur). Le niveau (a) policy (`showMap`
  // / `showGallery`) reste FRANC dans les deux cas.
  const mapRendered = showMap && (bothExposed || mapHasData)
  const galleryRendered = showGallery && (bothExposed || galleryHasData)
  const presentCount = (mapRendered ? 1 : 0) + (galleryRendered ? 1 : 0)

  // 0 stat présente → aucune section (équivalent observable de l'ancien auto-masquage
  // du bloc entier, D5 ; jamais de demi-case orpheline, A.14 #5).
  if (presentCount === 0) return null

  // `getColSpan` résolu (transposé de ZoneDashboards) : impair (1 seule présente) →
  // pleine largeur ; pair (2 présentes) → mi-largeur côte à côte.
  const colSpanClass =
    presentCount === 1 ? 'col-span-1 lg:col-span-2' : 'col-span-1'

  const latin = nomScientifique.trim()
  // Série `backlog-noms-fr` (D-N1, C4) : « Photo de Oiseaux », plus « Photo de Aves ».
  const nom = latin
    ? (target.kind === 'taxon'
        ? nomAffichableTaxon({ rang: target.rang, latin })
        : nomAffichableTaxon({ rang: 'espece', latin, nomVern, cdRef: target.cdRef })
      ).principal
    : ''

  // Story 18-14 : l'ORDRE des deux demi-pages suit l'ordre admin (`slotKeys`, dérivé des slots
  // résolus = ordre admin, le monde `espece` de `layout_config`), pas un ordre JSX figé. Sans config (défaut), `slotKeys` vaut
  // `[repartition, galerie]` ⇒ rendu historique inchangé (INV-E).
  const sectionByKey: Record<string, React.ReactNode> = {
    [KEY_REPARTITION_MONDE]: mapRendered ? (
      <section
        key={KEY_REPARTITION_MONDE}
        data-section-key="repartition-monde"
        className={`modern-card p-6 ${colSpanClass}`}
        aria-label="Section Répartition mondiale"
      >
        <h2
          className="mb-4 flex items-center gap-2 text-lg font-semibold"
          style={{ color: 'var(--color-primary-ink-site)' }}
        >
          <Globe2 size={20} color="var(--color-accent-ink-site)" aria-hidden="true" />
          <span className="text-gradient">Répartition mondiale</span>
        </h2>
        <DashboardErrorBoundary statKey="fiche.repartitionMonde">
          {repLoading ? (
            <MapSkeleton />
          ) : nbPays > 0 ? (
            <RepartitionMondeMapClientLoader pays={pays} nbPays={nbPays} />
          ) : (
            // Duo, donnée absente (niveau b) : cadre état-vide jumeau (18-19, D2).
            <CarteEtatVide />
          )}
        </DashboardErrorBoundary>
      </section>
    ) : null,
    [KEY_GALERIE_PHOTOS]: galleryRendered ? (
      <section
        key={KEY_GALERIE_PHOTOS}
        data-section-key="galerie-photos"
        className={`modern-card p-6 ${colSpanClass}`}
        aria-label="Section En images"
      >
        <h2
          className="mb-4 flex items-center gap-2 text-lg font-semibold"
          style={{ color: 'var(--color-primary-ink-site)' }}
        >
          <Images size={20} color="var(--color-accent-ink-site)" aria-hidden="true" />
          <span className="text-gradient">En images</span>
        </h2>
        <DashboardErrorBoundary statKey="fiche.galeriePhotos">
          {galleryLoading ? (
            <PhotoSkeleton />
          ) : galleryHasContent ? (
            // Contenu : rendu PARTAGÉ avec le cadre de l'arbre (aiguillage par grain à
            // l'intérieur). C'est ce qui garantit que les deux surfaces montrent la même
            // chose pour la même cible.
            <FicheImagesContent state={images} taxonName={nom || 'ce taxon'} />
          ) : (
            // ⚠️ L'ÉTAT VIDE, lui, reste PROPRE À LA FICHE : en duo demi-écran, une colonne
            // sans donnée garde un cadre jumeau pour rester appariée (gémellité 18-19, D2).
            // Le cadre de l'arbre, sans jumelle, masque franchement — c'est pourquoi le
            // composant partagé ne rend QUE du contenu (cf. sa note d'en-tête).
            // Le message diffère encore par grain : « photos d'espèces » n'a de sens que
            // pour un taxon supra.
            isTaxon ? (
              <EtatSansPhoto
                message="Pas encore de photos d'espèces"
                ariaLabel="Aucune photo d'espèce disponible pour ce taxon"
              />
            ) : (
              <EtatSansPhoto />
            )
          )}
        </DashboardErrorBoundary>
      </section>
    ) : null,
  }

  // `data-paire-demi` (story `backlog-bandeau-9`, D9-4) : en bandeau latéral, sous le seuil de la
  // colonne des graphiques, la règle `@container colonne` de `globals.css` empile les deux moitiés.
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 w-full" data-paire-demi>
      {slotKeys.map((k) => sectionByKey[k]).filter(Boolean)}
    </div>
  )
}
