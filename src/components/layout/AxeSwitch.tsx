// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import LienInterne from '@/components/LienInterne'
import { usePathname } from 'next/navigation'
import { PawPrint, MapPin } from 'lucide-react'
import { qualifierAxe, autreAxe, type Axe } from '@/lib/seoEspece'
import { currentAxis, libelleDestination, libelleAxe } from '@/lib/axeMonde'

// AxeSwitch — bascule de monde entre la home territoire (`/territoires`) et la
// home espèce (`/especes`). Navigation via `next/link`, axe courant DÉRIVÉ de
// `usePathname()` : ZÉRO store Zustand, ZÉRO helper de filtre (frontière
// « navigation pure », story 10-4 D1 — bascule sans mémoire de contexte).
//
// Story 25-6 (ADR-25-01) — RÉÉCRIT depuis `especes/AxeToggle` : le lien-icône
// muet devient un SEGMENTED de deux positions NOMMÉES. Ce n'est pas un
// changement de rendu mais de contrat (deux enfants, un état courant), d'où le
// remplacement du composant plutôt que sa retouche. Le bénéfice visé est précis :
// l'utilisateur voyant qui ne survole pas ne pouvait littéralement pas savoir que
// le second monde existait — au doigt, la révélation au survol n'existait même pas.
//
// ⚠️ Pourquoi PAS `role="listbox"`/`option` (et pas davantage `radiogroup`/`radio`)
// — deux raisons, la seconde décisive :
//   1. Affordance : ces rôles promettent « choisis une valeur dans un formulaire ».
//      Ce contrôle NAVIGUE. Cf. `docs/accessibility.md` §5.6.
//   2. Un rôle de sélection impose structurellement un `router.push()` impératif :
//      pas de cmd+clic, pas d'URL en barre d'état, pas de clic droit → copier, et
//      surtout AUCUN prefetch App Router. `/territoires` et `/especes` sont deux
//      accueils lourds (choroplèthe, catalogue) : le rôle imposait un cold navigate.
//
// ⚠️ On reprend le VOCABULAIRE VISUEL de `share/ui/ScopeSegmented` (rail encastré,
// une seule pastille remplie), JAMAIS sa sémantique : là-bas c'est un vrai choix de
// formulaire (`radiogroup`), ici c'est de la navigation. Ne pas « factoriser » les
// deux — ce serait refaire à l'identique la faute qu'un audit a11y a attrapée en
// fin d'Epic 10.
//
// ⚠️ Le segment de l'axe COURANT est un `<span>`, jamais un `<Link>` no-op : le
// helper E2E `switchWorldLink()` cible `…getByRole('link')` en mode strict, un
// second lien y ferait tomber 5 assertions dans deux specs.

/**
 * Accueil de chaque monde + icône associée, dans UN SEUL enregistrement indexé par
 * axe (`Record<Axe, …>`, exhaustivité vérifiée par le compilateur).
 *
 * ⚠️ Auparavant un tableau + `find(…) ?? AXIS_OPTIONS[0]` : la branche de repli
 * était inatteignable, mais si elle s'ouvrait elle servait un `href` territoire
 * sous une icône espèce — et les tests seraient restés verts (ils vérifient l'icône
 * et l'attribut de données, jamais leur ACCORD avec le `href`). Un `Record` rend le
 * désaccord non représentable. Depuis 25-6 il alimente les DEUX segments.
 */
const AXE_SEGMENT = {
  territoire: { href: '/territoires', icone: MapPin },
  espece: { href: '/especes', icone: PawPrint },
} as const satisfies Record<Axe, { href: string; icone: typeof MapPin }>

/**
 * Ordre d'affichage FIXE, indépendant de la page courante : un segmented dont les
 * positions permutent à la navigation déplace la cible sous le doigt de qui vient
 * de cliquer. C'est l'ordre, pas l'état, qui doit être stable. L'ordre servi est
 * celui de DÉCLARATION d'`AXE_SEGMENT` (ordre d'insertion des clés string).
 *
 * ⚠️ DÉRIVÉ du `Record`, jamais réécrit en tableau littéral. Un
 * `['territoire', 'espece'] as const satisfies readonly Axe[]` a l'air d'une garde
 * mais n'en est pas une : `satisfies` type les ÉLÉMENTS, jamais leur COMPLÉTUDE —
 * `['territoire']`, et même `[]`, compilent. Un 3ᵉ monde ajouté à `Axe` serait
 * refusé par `AXE_SEGMENT` (bien) mais MUET à l'affichage : le segment absent ne
 * serait courant nulle part ⇒ deux `<Link>` dans le `<nav>` (mode strict de
 * `switchWorldLink()` rouge dans deux specs) et ZÉRO `aria-current`. En passant par
 * `Object.keys`, c'est le `Record<Axe, …>` qui porte l'exhaustivité.
 */
const ORDRE_SEGMENTS = Object.keys(AXE_SEGMENT) as Axe[]

/**
 * ⚠️ `justify-center` et non `justify-start` (second revirement du porteur, 2026-10-11).
 * Le rail étant en colonne, `items-stretch` ÉLARGIT chaque pastille à la largeur de la plus
 * large (« Territoire »). Le 2026-10-06, le contenu avait été calé à gauche pour aligner
 * les icônes en colonne ; « Espèce », plus court, restait alors décentré dans sa boîte. Le
 * porteur préfère l'alignement par le milieu : les deux contenus partagent l'axe médian du
 * rail, les icônes ne sont plus en colonne. Ne pas re-basculer sans lui.
 *
 * ⚠️ `rounded-full` reste ICI, et seulement ici : ce sont les pastilles qui portent
 * la forme pilule. Le RAIL, lui, est passé en `rounded-2xl` (cf. plus bas).
 *
 * ⚠️ `min-h-9` (36 px) et NON `min-h-11` (44 px) — arbitrage de hauteur d'en-tête,
 * pas un oubli. Mesuré au navigateur : le bandeau d'accueil faisait 134 px AVANT ce
 * switch (contenu utile 62 px, dicté par le logo) et 172 px après. Le rail étant
 * EMPILÉ (25-7 / D1), deux pastilles de 44 px posent un plancher de 88 px : la
 * hauteur d'origine est alors inatteignable MÊME à marge nulle — ce n'est pas une
 * question de réglage, c'est arithmétique. Le porteur a tranché pour la hauteur.
 *
 * Ce qui est conservé / ce qui est cédé, explicitement :
 *   - WCAG **2.5.8 Target Size (Minimum, AA)** = 24×24 px → LARGEMENT tenu (la
 *     pastille fait ~121×36 px, et `items-stretch` lui donne la largeur du plus long
 *     libellé).
 *   - WCAG **2.5.5 Target Size (Enhanced, AAA)** = 44×44 px → CÉDÉ sciemment. C'est
 *     le seul point de conformité que ce fichier abandonne ; ne pas le « restaurer »
 *     par réflexe sans rouvrir la question de la hauteur du bandeau, sinon l'en-tête
 *     regagne 38 px en silence.
 */
const PASTILLE =
  'flex items-center justify-center gap-1.5 px-3 min-h-9 rounded-full text-sm font-semibold transition-all ' +
  'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-(--color-primary-light) focus-visible:ring-offset-1'

/**
 * UNE SEULE pastille remplie à tout instant (ADR-25-01 : « fond plein, autre en contour neutre »).
 *
 * ⚠️ `text-white` et NON `text-(--color-on-accent)` : demande du porteur (2026-10-06).
 * L'encre dérivée du contraste donnait du noir sur l'accent orangé ; le blanc est voulu
 * même là où son contraste avec l'accent du tenant passe sous 4,5:1.
 *
 * ⚠️ `forced-colors:outline` sur le segment courant n'est pas décoratif : en mode
 * contraste forcé (Windows HCM), `background-color` ET `color` sont tous deux
 * écrasés par le système — les deux pastilles deviennent visuellement IDENTIQUES et
 * le seul porteur restant de « vous êtes ici » est `aria-current`, invisible pour un
 * utilisateur HCM voyant. L'outline, lui, survit à la substitution.
 */
const pastilleClass = (courant: boolean): string =>
  courant
    ? `${PASTILLE} bg-(--color-accent) text-white shadow-sm forced-colors:outline forced-colors:outline-2` // theme-encre-exempt: blanc demandé par le porteur le 2026-10-06
    : `${PASTILLE} text-(--color-primary-800) hover:bg-white/70`

interface AxeSwitchProps {
  /** Titre du monde COURANT — sert uniquement au test d'égalité de D7. */
  currentTitle: string
  /** Titre du monde de DESTINATION (résolu serveur via `resolveTitleForAxe`). */
  otherTitle: string
}

/**
 * ⚠️ PAS de prop `variant` — le gabarit étroit est affaire de CSS, pas de branche
 * JS : le sens du rail bascule à `lg` (`flex-row lg:flex-col`), et `AxeBanner` place le
 * nav sur sa propre ligne en étroit. Un seul point de montage partagé
 * par les deux gabarits, sans quoi la parité desktop/mobile retomberait à l'état de
 * convention et le mode strict de Playwright verrait deux liens dans un même `<nav>`.
 */
export default function AxeSwitch({ currentTitle, otherTitle }: AxeSwitchProps) {
  const pathname = usePathname()
  const axis = currentAxis(pathname)
  const destinationAxis = autreAxe(axis)

  // Nom accessible du LIEN — WCAG 2.5.3 (Label in Name) : il doit COMMENCER par le
  // texte visible, sans quoi la commande vocale (« clique sur Espèce ») ne trouve
  // plus la cible. D'où un `aria-label` qui COMPLÈTE le libellé visible au lieu de
  // le remplacer — et pas d'`aria-label` du tout quand il n'y a rien à compléter :
  // « Espèce — Par espèce » serait la redondance que D7 proscrit.
  //
  // ⚠️ DEUX collisions à écarter, pas une. D7 ne connaissait que le qualifieur parce
  // qu'il ÉTAIT l'étiquette entière ; depuis 25-6 le préfixe est le libellé VISIBLE,
  // donc un tenant qui titre sobrement son second monde « Espèce » produirait
  // « Espèce — Espèce » — la même redondance annoncée deux fois, par l'autre porte.
  // Comparer au seul qualifieur laisserait ce cas passer en silence.
  const qualifieur = qualifierAxe(destinationAxis)
  const visible = libelleAxe(destinationAxis)
  const libelle = libelleDestination(currentTitle, otherTitle, destinationAxis)
  const nomAccessible =
    libelle === qualifieur || libelle === visible ? undefined : `${visible} — ${libelle}`

  // ⚠️ `min-w-0 shrink` (et non `shrink-0`) reste, et c'est tout ce qui reste du
  // filet anti-ROGNAGE : depuis 25-7 (D1) le rail est EMPILÉ EN PERMANENCE
  // (`flex-col`), et `flex-wrap` a donc disparu — il n'a aucun sens en colonne.
  //
  // ⚠️ Ce n'est PAS un filet WCAG supprimé, c'est un filet DEVENU INUTILE. Le
  // `flex-wrap` d'origine était le dernier recours qui, sous ~360 px de large (et
  // bien avant à 200 % de zoom texte), empilait les deux pastilles plutôt que de les
  // laisser déborder — l'empilement est désormais l'état PERMANENT, donc la
  // conformité **WCAG 1.4.10 Reflow (cible 320 px)** est acquise PAR CONSTRUCTION :
  // il n'existe plus de gabarit où les pastilles se disputent une ligne.
  // ⚠️ Vrai en LARGE seulement depuis `backlog-mobile-1-accueils-deux-cadres` : sous `lg`
  // le rail est en ligne, et sa largeur tenue à 360 px est MESURÉE par l'E2E de cette story
  // (détecteur de débordement à 360, 390, 412, 768), plus garantie par construction.
  //
  // ⚠️ Ce qui NE change pas et reste vrai : `shrink-0` ferait déborder le rail, et ce
  // débordement serait invisible en test COMME à l'œil — les deux accueils
  // enveloppent tout dans un `overflow-hidden`, qui clippe sans jamais faire varier
  // `scrollWidth`. L'oracle « pas de débordement horizontal » est donc vrai par
  // construction et ne prouve rien ici. Ne pas « simplifier » `min-w-0 shrink` en
  // croyant qu'il accompagnait le `flex-wrap` : il en est indépendant.
  //
  // ⚠️ `-my-2` — la « marge plus petite que le reste » demandée par le porteur, et le
  // SECOND des deux leviers qui rendent la hauteur d'origine (134 px) atteignable ;
  // le premier est `min-h-9` (cf. `PASTILLE`). Le rail mesure 78 px (2×36 + `gap-0.5`
  // + `p-0.5`) ; la marge négative ramène sa CONTRIBUTION à la hauteur de ligne flex
  // à 62 px — exactement le contenu utile d'avant. Le rail mord donc 8 px sur les
  // 12 px de `p-3` d'`AxeBanner` (16 px de `p-4` en mobile) : il lui reste 4 px de
  // marge propre, contre 12 pour le titre et le logo.
  //
  // ⚠️ Couplage ASSUMÉ au padding d'`AxeBanner` — unique call-site (cf. §prop
  // `variant` ci-dessous). Un wrapper `<div className="-my-2">` côté bandeau
  // déplacerait la même connaissance sans la réduire, en ajoutant un nœud. Si le
  // padding du bandeau change, cette valeur est à revoir : c'est le sens de ce bloc.
  //
  // ⚠️ Ne PAS convertir en `h-[62px]` sur le nav : le rail resterait à 78 px et
  // déborderait, avec un rendu identique en jsdom et faux à l'écran.
  //
  // ⚠️ `lg:-my-2` depuis la story `backlog-mobile-1-accueils-deux-cadres` (2026-09-30) : la
  // marge négative ne vaut plus que pour le rail EMPILÉ, c'est-à-dire le bandeau large. Sous
  // `lg`, le rail est en ligne (40 px : 36 + 2 × `p-0.5`) dans la ligne 2 de l'en-tête étroit,
  // qui porte sa propre hauteur (`h-11`, 44 px) : mordre sur un padding n'y a plus d'objet, et
  // une marge négative y ferait déborder le rail de sa ligne.
  return (
    <nav aria-label="Changer de monde" className="min-w-0 shrink lg:-my-2">
      {/* Rail encastré, vocabulaire visuel de `ScopeSegmented` (D2).
          ⚠️ `shadow-inner` est un VESTIGE Tailwind v3 : la classe n'existe plus en v4
          (renommée `inset-shadow-*`) et n'émet donc AUCUN CSS. Conservée telle quelle
          — et non « corrigée » ici — pour ne pas faire diverger ce rail de celui de
          `ScopeSegmented`, qui porte le même vestige : c'est le rendu SANS creux qui a
          été validé au contrôle visuel. Dette consignée dans `deferred-work.md`, à
          traiter sur les deux call-sites d'un coup.

          ⚠️ `flex-col items-stretch` (25-7 / D1) : le rail s'empile VERTICALEMENT, et
          c'est `items-stretch` — pas une mesure JS, pas un `w-full` sur les enfants
          (redondant sous `items-stretch`), pas un breakpoint — qui donne aux deux
          pastilles la largeur de la plus large. L'alternative « empiler la RANGÉE
          d'AxeBanner en gardant le rail horizontal » a été écartée par le porteur
          (« on n'a pas la place ») : ne pas la reproposer.

          ⚠️ REVIREMENT daté, pour la branche ÉTROITE seulement — story
          `backlog-mobile-1-accueils-deux-cadres` (décision M1 du porteur, 2026-09-30) :
          sous `lg`, le rail est en LIGNE (`flex-row`), sur la ligne 2 de l'en-tête des
          accueils, sous la ligne logo + titre. C'est exactement l'alternative écartée
          ci-dessus, et c'est le porteur qui l'a rouverte : sur téléphone, logo, titre et
          rail empilé ne tenaient pas sur une ligne (titre réduit à « Observatoir… »). La
          raison « on n'a pas la place » reste VRAIE en large, où le rail reste empilé.
          Écrit en CSS, sans prop de variante : un seul markup, un seul point de montage.
          ⛔ Les libellés « Territoire » et « Espèce » ne sont JAMAIS cédés pour tenir à
          360 px (raison d'être du segmented, ADR-25-01) ; les concessions portent sur les
          paddings, puis les icônes.

          ⚠️ `lg:rounded-2xl` et NON `rounded-full` en colonne : le rail empilé fait
          ~78 px de haut, et un rayon « pilule » lui donnerait des flancs en demi-cercles
          de 39 px. En ligne (sous `lg`) il fait 40 px de haut : là, la pilule redevient
          la forme du rail, comme celle de `ScopeSegmented`.

          ⚠️ `gap-0.5 p-0.5` (2 px) et non `gap-1 p-1` : le TROISIÈME levier de la
          hauteur d'origine, après `min-h-9` et le `-my-2` du nav. Ces 2 px sont le
          minimum qui laisse encore VOIR le rail — à `p-0` les pastilles le
          recouvrent entièrement et le « rail encastré » de D2 disparaît, sans
          qu'aucun test ne bronche (la classe de fond reste là, simplement masquée). */}
      <div className="inline-flex max-w-full flex-row lg:flex-col items-stretch gap-0.5 p-0.5 rounded-full lg:rounded-2xl bg-white/50 backdrop-blur-sm shadow-inner">
        {ORDRE_SEGMENTS.map(axe => {
          const { href, icone: Icone } = AXE_SEGMENT[axe]
          const courant = axe === axis
          const contenu = (
            <>
              <Icone size={16} className="shrink-0" aria-hidden="true" />
              {libelleAxe(axe)}
            </>
          )

          // Le segment courant reste de la NAV PURE : ni lien no-op (mode strict
          // E2E), ni `<button disabled>` (qui promettrait une action indisponible).
          // Il n'est pas focusable et ne consomme pas un `Tab`.
          return courant ? (
            <span key={axe} data-axe={axe} aria-current="page" className={pastilleClass(true)}>
              {contenu}
            </span>
          ) : (
            <LienInterne
              key={axe}
              href={href}
              prefetch
              data-axe={axe}
              aria-label={nomAccessible}
              className={pastilleClass(false)}
            >
              {contenu}
            </LienInterne>
          )
        })}
      </div>
    </nav>
  )
}
