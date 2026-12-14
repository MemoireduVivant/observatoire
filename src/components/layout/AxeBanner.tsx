// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import type { CSSProperties, ReactNode } from 'react'
import type { AdminConfig } from '@/lib/adminConfig'
import { estLienInterne, lienLogo } from '@/lib/lienLogo'
import { logoHeightPx, logoPlafondMobilePx, resolveLogoMarge } from '@/lib/logoSizing'
import LienInterne from '@/components/LienInterne'
import AxeSwitch from '@/components/layout/AxeSwitch'
import TitreEtroit from '@/components/layout/TitreEtroit'

// AxeBanner — card « zone 1 » des DEUX accueils : logo + titre + sous-titre +
// switch de bascule de monde.
//
// Story backlog-toggle-monde-titre (D10, AC7) — extraction PRÉREQUIS, pas du
// scope creep : ce bandeau était dupliqué ×4 (HomePageClient desktop/mobile +
// EspecesPageClient desktop/mobile). Sans extraction on livrait 4 implémentations
// d'une même structure, dont 2 divergeraient au premier correctif.
//
// Story 28-4.3a — le variant `mobile` est le bandeau des DEUX branches étroites : ce qu'on
// y ajoute coûte de la hauteur de figure sur les deux accueils à la fois (c'est l'intérêt du
// composant unique, et c'est son risque). Voir le bloc titre pour ce que le gabarit étroit
// rend au héros, et pourquoi le sous-titre est déplacé et non supprimé.
//
// D1 — le `<h1>` porte TOUJOURS le titre du tenant, jamais un libellé générique.
// Le générique ne vit que dans les libellés du switch (D7, résolu par `AxeSwitch`).
//
// Story 25-6 (ADR-25-01) — la machine à écrire est MORTE, avec tout ce qui en
// découlait (deux états survol/focus, révélation `aria-hidden`, empilement en
// grille, bascule d'opacité du `<h1>`, gating `prefers-reduced-motion`). Ces
// précautions n'étaient pas fausses : elles étaient conditionnelles à une prémisse
// unique — « le lien n'a aucun texte visible ». Les segments du switch portent
// désormais leur nom en toutes lettres, la prémisse tombe, tout ce qui en dépendait
// tombe avec. Ce composant n'appelle plus AUCUN hook.
//
// ⚠️ `'use client'` CONSERVÉ malgré l'absence de hook : le composant est importé
// par des Client Components et rend `AxeSwitch` (client). Le retirer n'apporte rien
// et ouvre une question de frontière hors sujet. La mesure du titre étroit vit dans
// `TitreEtroit`, pas ici : ce composant n'appelle toujours aucun hook.
//
// ── Story backlog-mobile-1-accueils-deux-cadres — le variant `mobile` EST l'en-tête ──
// Décision M1 du porteur (2026-09-30) : sur téléphone, DEUX cadres par accueil, un pour le
// titre et les commandes, un pour la carte ou l'arbre. Le variant `mobile` porte donc tout le
// chrome de la branche étroite (`flex lg:hidden`, petit ET moyen), dans UNE `.modern-card` :
//   - ligne 1 (`h-11`) : logo (plafonné au rendu, D6, plafond réglable par la marge minimale
//     depuis `backlog-admin-32` : 44 px par défaut) + titre coupé au mot (D5) ;
//   - ligne 2 (`h-11`) : bascule de monde en ligne + cellules KPI + déclencheur du tiroir ;
//   - ligne 3 (`h-10`, espèce seulement) : la ligne de contexte (fil replié, « i »,
//     représentation, partage), rendue telle quelle.
// Il reçoit des EMPLACEMENTS et ne connaît aucun des deux accueils : le déclencheur (son
// `aria-controls` appartient à l'accueil), les cellules KPI déjà formatées, la ligne de contexte.
// Les ex-`AccueilKpiRow` et barre de sélection `h-10` n'existent plus en cadres séparés.
//
// ⛔ Chaque ligne porte SA hauteur (`h-*`, jamais `min-h-*`) ; aucune ne la déduit de ce
// qu'elle contient. Un libellé qui s'allonge, un chiffre qui arrive (`—` → `12 345` à chaque
// tap côté espèce), un bouton qu'un tenant n'a pas : si la hauteur de l'en-tête bougeait,
// `usePanZoom` re-fitterait et le zoom du visiteur retomberait à ×1 (story 26-11sexies,
// `BreadcrumbTaxonomique.tsx`). Même structure en petit et en moyen : aucun palier à 640 sur
// une hauteur. Les seules variations sous 640 sont les exceptions D6-bis de la liste fermée
// (docs/conventions/variation-par-gabarit.md), chacune valvée sur sa ligne (`d6-bis: <élément>`).
//
// ⛔ Aucun `overflow-hidden` sur la card : il clipperait le panneau du sélecteur de
// représentation (ouvert en `absolute top-full` depuis la ligne 3), le badge de filtres du
// déclencheur et les anneaux de focus, et rendrait muet à `collectOverflowers` un vrai
// débordement (un clip ne fait pas varier `scrollWidth`).
//
// ── Story backlog-admin-32 — le logo mord dans la marge de son cadre (D1), et peut être un lien (D7) ──
// La boîte du logo (l'`<img>`, ou le lien qui l'enveloppe) porte des marges verticales NÉGATIVES :
// sa boîte de mise en page rétrécit, son rendu non. Le cadre ne grandit donc pas tant que le logo
// reste à `marge_min_*` px de son bord. Tout est CSS : aucune mesure, aucun hook (G10).
//   - bureau : `min(0px, calc(marge − var(--spacing-marge-cadre) − 0.75rem))`, la marge du cadre
//     lue par son jeton, jamais recopiée ; au-delà, le cadre grandit (D2) ;
//   - étroit : `−(12 − marge)` px et un plafond `logoPlafondMobilePx(marge)`, les lignes gardant
//     leurs hauteurs fixes.
// La marge GAUCHE ne bouge pas (D3).

/** Une cellule KPI de l'en-tête étroit, déjà formatée par l'accueil. */
export interface KpiCelluleEnTete {
  /** Séparateurs fr-FR, `—` avant chargement. */
  readonly valeur: string
  readonly libelle: string
  /** Classe de la valeur — côté espèce elle grise le placeholder `—` (`kpiReady`). */
  readonly valeurClassName?: string
}

interface AxeBannerProps {
  /** `desktop` : card `flex-1` dans la rangée d'en-tête. `mobile` : l'en-tête étroit entier. */
  variant: 'desktop' | 'mobile'
  /** Titre du monde courant — le `<h1>`. */
  title: string
  subtitle: string
  /** Titre du monde d'en face — complément du nom accessible du lien de bascule. */
  otherTitle: string
  logoConfig?: AdminConfig['logo']
  /** `false` en mono-monde (story 12-1, AC6) ⇒ le `<nav>` n'est pas rendu DU TOUT. */
  showAxeToggle: boolean
  /** `mobile` seulement — le bouton du tiroir, rendu TEL QUEL (son `aria-controls`, son
   *  libellé et son badge appartiennent à l'accueil). */
  declencheur?: ReactNode
  /** `mobile` seulement — « Observations » et « Espèces ». Un tuple : deux mesures, pas une liste. */
  cellulesKpi?: readonly [KpiCelluleEnTete, KpiCelluleEnTete]
  /** `true` ⇒ chaque VALEUR porte `aria-live="polite"` (espèce : elle change à chaque tap ;
   *  territoire : statique et globale, l'annoncer dirait une valeur qui n'a pas bougé). */
  annonceValeurs?: boolean
  /** `mobile` seulement — ligne 3 optionnelle (espèce : fil, « i », représentation, partage). */
  ligneContexte?: ReactNode
}

export default function AxeBanner({
  variant,
  title,
  subtitle,
  otherTitle,
  logoConfig,
  showAxeToggle,
  declencheur,
  cellulesKpi,
  annonceValeurs = false,
  ligneContexte,
}: AxeBannerProps) {
  const isDesktop = variant === 'desktop'

  if (!isDesktop) {
    return (
      <EnTeteEtroit
        title={title}
        otherTitle={otherTitle}
        logoConfig={logoConfig}
        showAxeToggle={showAxeToggle}
        declencheur={declencheur}
        cellulesKpi={cellulesKpi}
        annonceValeurs={annonceValeurs}
        ligneContexte={ligneContexte}
      />
    )
  }

  // ── Variant `desktop` : inchangé par `backlog-mobile-1` (gabarit large, 28-4.3b) ──
  // Les ternaires `isDesktop ? … : …` qui servaient aussi l'étroit ont été résolus à leur
  // valeur large : le rendu est le même.
  return (
    <div className="modern-card shadow-xl flex-1">
      <div className="flex items-center gap-3 p-3 h-full">
        {logoConfig?.data && (
          <LogoAccueil
            logoConfig={logoConfig}
            title={title}
            boiteClassName="shrink-0"
            boiteStyle={{
              marginBlock: `min(0px, calc(${resolveLogoMarge('desktop', logoConfig.marge_min_desktop)}px - var(--spacing-marge-cadre) - 0.75rem))`,
            }}
            imgStyle={{ height: `${logoHeightPx('desktop', logoConfig.scale_desktop)}px` }}
          />
        )}

        {/* ⚠️ `flex-wrap` + le plancher `min-w-[8rem]` du bloc titre SONT le repli
            quand la place manque — pas une paire de montages conditionnels. Avec l'ancien
            `min-w-0`, un item flex peut rétrécir jusqu'à zéro : la ligne ne déborde
            JAMAIS, `flex-wrap` ne se déclenche jamais, et le titre finit écrasé à
            quelques pixels par le rail. C'est le plancher qui force le passage à la
            ligne.
            ⚠️ `justify-center` est un no-op sur la PREMIÈRE ligne (le bloc titre est
            `flex-1`, il ne reste pas d'espace libre) : il ne sert que la seconde,
            quand le rail s'y retrouve seul. Ne pas le retirer en le croyant inutile. */}
        <div className="flex flex-1 min-w-0 flex-wrap items-center justify-center gap-3">
          {/* Bloc titre — `flex-1` + `line-clamp` : si la place manque, c'est le
              TITRE qui ellipse. Nœud IDENTIQUE en mono-monde (AC6) : il n'a pas de
              variante, il reprend la largeur par simple résolution de `flex-1`. */}
          <div className="flex-1 min-w-[8rem] text-left">
            {/* Le `<h1>` porte la VÉRITÉ du tenant et n'est PAS cliquable (un lien
                dans un H1 pollue la navigation par titres). */}
            <h1 className="text-xl font-bold leading-tight mb-1">
              <span className="text-gradient line-clamp-2">{title}</span>
            </h1>

            <p className="data-label-unified text-base leading-tight">{subtitle}</p>
          </div>

          {/* Switch APRÈS le titre (ADR-25-01 : « en position secondaire, jamais
              avant »). Non rendu DU TOUT en mono-monde — aucun conteneur de réserve,
              aucune largeur conditionnelle, aucun `invisible` tenant la place (AC6). */}
          {showAxeToggle && <AxeSwitch currentTitle={title} otherTitle={otherTitle} />}
        </div>
      </div>
    </div>
  )
}

/**
 * L'en-tête ÉTROIT des deux accueils (petit ET moyen) — voir l'en-tête de ce fichier.
 */
function EnTeteEtroit({
  title,
  otherTitle,
  logoConfig,
  showAxeToggle,
  declencheur,
  cellulesKpi,
  annonceValeurs,
  ligneContexte,
}: {
  title: string
  otherTitle: string
  logoConfig?: AdminConfig['logo']
  showAxeToggle: boolean
  declencheur?: ReactNode
  cellulesKpi?: readonly [KpiCelluleEnTete, KpiCelluleEnTete]
  annonceValeurs: boolean
  ligneContexte?: ReactNode
}) {
  const cellule = (c: KpiCelluleEnTete, cle: string) => (
    <div key={cle} className="flex-1 flex flex-col items-center justify-center px-2">
      {/* `data-kpi-valeur` — ATTRIBUT DE CONTRAT des specs E2E, jamais une classe typographique
          (28-1.6 rebat celles-là). ⛔ `aria-live` porté par la VALEUR elle-même, jamais par un
          conteneur des deux cellules : la prop change un attribut, jamais la forme de l'arbre. */}
      <span
        data-kpi-valeur=""
        aria-live={annonceValeurs ? 'polite' : undefined}
        className={`text-base font-bold leading-tight ${c.valeurClassName ?? 'text-gradient'}`}
      >
        {c.valeur}
      </span>
      {/* `text-xs` = 12 px : le plancher typographique de 28-1.6, pas en dessous. */}
      <span className="data-label-unified text-xs leading-tight">{c.libelle}</span>
    </div>
  )

  return (
    // `p-0` + `p-3` intérieur : `.modern-card` empile son propre `1rem`/`1.5rem`
    // (`globals.css`, deux paliers) ; les annuler et porter un `p-3` fixe est ce qui rend
    // l'en-tête identique à 390 et à 768 (28-4.3a, F13.5).
    <div className="modern-card shadow-xl p-0">
      <div className="p-3 flex flex-col gap-2">
        {/* Ligne 1 — logo + titre. */}
        <div className="h-11 flex items-center gap-3">
          {logoConfig?.data && (
            // D6 — plafond AU RENDU, en petit ET en moyen, sans variante : la hauteur de la
            // ligne (44 px), plus ce que la marge minimale laisse prendre au-dessus et au-dessous
            // (`backlog-admin-32`, D2). À la marge par défaut, 44 px et aucune marge négative :
            // le statu quo. La donnée `scale_mobile` n'est pas clampée, `logoHeightPx` la lit
            // comme avant ; au-delà du plafond le curseur admin n'a plus d'effet visible ici, et
            // l'écran `/admin/identite` dit le plafond calculé. `max-w` garde sa raison d'avant :
            // un wordmark large mangeait toute la ligne.
            <LogoAccueil
              logoConfig={logoConfig}
              title={title}
              boiteClassName="max-w-[30%] shrink-0"
              boiteStyle={{ marginBlock: `${resolveLogoMarge('mobile', logoConfig.marge_min_mobile) - 12}px` }}
              imgStyle={{
                height: `${logoHeightPx('mobile', logoConfig.scale_mobile)}px`,
                maxHeight: `${logoPlafondMobilePx(logoConfig.marge_min_mobile)}px`,
              }}
            />
          )}
          <TitreEtroit title={title} />
        </div>

        {/* Ligne 2 — bascule de monde, cellules KPI, déclencheur du tiroir. */}
        <div className="h-11 flex items-center gap-2">
          {/* Switch APRÈS le titre (ADR-25-01), un seul point de montage par bandeau,
              non rendu DU TOUT en mono-monde (AC6). */}
          {showAxeToggle && <AxeSwitch currentTitle={title} otherTitle={otherTitle} />}
          {cellulesKpi && (
            // D4 — compteurs retirés de l'ÉCRAN en petit, jamais du DOM : l'`aria-live` côté
            // espèce est le seul retour d'un tap pour un lecteur d'écran. Visibles en moyen.
            // ⛔ Pas de `min-w-0` (28-1.1, D4) : il autoriserait les cellules à rétrécir sous leur
            // contenu, et un nombre trop large serait rogné en silence au lieu de déborder de
            // façon visible pour le détecteur de débordement.
            <div
              className="flex-1 h-full flex items-stretch max-sm:sr-only" /* d6-bis: compteurs-accueils */
            >
              {cellule(cellulesKpi[0], 'k0')}
              {/* Séparateur PUREMENT visuel : deux mesures, pas une liste. */}
              <div aria-hidden="true" className="w-px self-stretch my-2 bg-black/10 shrink-0" />
              {cellule(cellulesKpi[1], 'k1')}
            </div>
          )}
          {declencheur && <div className="ml-auto shrink-0 h-full flex items-stretch">{declencheur}</div>}
        </div>

        {/* Ligne 3 — contexte (espèce seulement), rendue telle quelle. */}
        {ligneContexte && <div className="h-10 flex items-center gap-2">{ligneContexte}</div>}
      </div>
    </div>
  )
}

/** Anneau de focus des liens voisins (les pastilles d'`AxeSwitch`). */
const FOCUS_LIEN =
  'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-(--color-primary-light) focus-visible:ring-offset-1'

/**
 * Le logo d'un accueil (story backlog-admin-32, D7) : l'`<img>` seule, ou enveloppée d'un lien
 * quand l'admin en a posé un (`lienLogo` : ni vide, ni `/`, ni refusé par le schéma).
 *
 * La BOÎTE du logo (l'`<img>`, ou le lien) porte la place dans la rangée et les marges négatives :
 * avec un lien, l'anneau de focus entoure donc le logo entier, pas sa boîte réduite. Le lien est
 * `inline-flex` et `shrink-0` : il ne crée pas de ligne et ne change aucune hauteur.
 *   - chemin interne : `LienInterne`, la porte qui recopie le `?preview=` (bac à sable) ;
 *   - adresse externe : même onglet, sans `target="_blank"` (un nouvel onglet imposé surprend, et
 *     un lecteur d'écran ne l'annonce pas).
 * Le nom accessible du lien est le texte alternatif : l'écran admin demande d'y dire où mène le
 * lien.
 *
 * ⚠️ Fonction de rendu, aucun hook (G10) : `LienInterne` porte le sien, dans son propre composant.
 */
function LogoAccueil({
  logoConfig,
  title,
  boiteClassName,
  boiteStyle,
  imgStyle,
}: {
  logoConfig: AdminConfig['logo']
  title: string
  boiteClassName: string
  boiteStyle: CSSProperties
  imgStyle: CSSProperties
}) {
  const href = lienLogo(logoConfig.href)
  const img = (cls: string, style: CSSProperties) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={logoConfig.data} alt={logoConfig.alt || title} className={cls} style={style} />
  )
  if (!href) return img(`w-auto object-contain ${boiteClassName}`, { ...imgStyle, ...boiteStyle })

  const classeLien = `inline-flex rounded ${boiteClassName} ${FOCUS_LIEN}`
  const contenu = img('w-auto max-w-full object-contain', imgStyle)
  if (estLienInterne(href)) {
    return (
      <LienInterne href={href} className={classeLien} style={boiteStyle}>
        {contenu}
      </LienInterne>
    )
  }
  return (
    // preview-lien-exempt: adresse EXTERNE choisie par l'admin (`lienLogo`), le décor du bac à
    // sable ne doit pas fuir vers un site tiers ; même onglet par décision (D7), donc sans
    // `target="_blank"`. Les chemins internes passent par `LienInterne` juste au-dessus.
    <a href={href} className={classeLien} style={boiteStyle}>
      {contenu}
    </a>
  )
}
