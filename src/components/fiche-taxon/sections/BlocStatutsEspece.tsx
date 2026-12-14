// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Bloc « Détail des statuts » de la fiche espèce (story `backlog-statuts-s3`).
 *
 * **Toutes** les lignes de `taxonomie.v_bdc_status`, avec leur portée, leur population, leur
 * millésime et leur source.
 *
 * ⚠️ Ce bloc a d'abord été conçu comme le pendant DÉTAILLÉ d'un badge consolidé
 * (`fiche.statutLr` / `EspeceStatutsBar`, 3 badges maximum) rendu juste au-dessus. Ce badge a
 * été RETIRÉ le 2026-08-06 : ce bloc est désormais le SEUL organe de statuts de la fiche
 * espèce. Conséquence à garder en tête si l'on est tenté de l'alléger — il n'y a plus de
 * surface de repli au-dessus de lui.
 *
 * ⚠️ **Ce composant ne DÉCIDE de rien** — il met en forme. L'ordre des familles, l'ordre des
 * lignes, le choix des champs, la mise en valeur de la plus grave, le regroupement des
 * emprises et le signalement des conflits sont calculés par {@link construireBlocStatuts}
 * (`src/lib/statutsBloc.ts`), fonction pure et testée. Toute règle réécrite ici en
 * deviendrait un second exemplaire — la figure exacte que C2 a payée (111 espèces dont la
 * pilule contredisait le badge de leur propre fiche).
 *
 * ⚠️ **Aucune donnée nouvelle** : la route `/api/especes/[cd_ref]/identite` remontait déjà
 * ces lignes ; S3 lui a seulement ajouté six colonnes au `SELECT` (même requête, mêmes index).
 */
import { useEffect, useId, useMemo, useRef } from 'react'
import { ExternalLink } from 'lucide-react'
import { ANCRE_STATUTS_ESPECE } from '@/lib/ficheRoutes'
import { construireBlocStatuts, type LigneBloc } from '@/lib/statutsBloc'
import { ficheVisuIconDefaut, ficheVisuLabel } from '@/lib/fiches/registry'
import { STAT_ICON_REGISTRY } from '@/lib/statIconRegistry'
import { IUCN_COLORS } from '@/lib/especeStatuts'
// ⛔ **Pas de second calcul de contraste.** La première version de ce fichier en réécrivait un,
// avec un seuil sur la luminance fixé à 0,45 — soit exactement l'inverse du bon arbitrage sur
// toute la zone L ∈ [0,18 ; 0,45] : `EN` (#FC7F3F, L = 0,361) sortait en BLANC à **2,55:1**,
// là où le texte sombre donne **6,85:1**. `getContrastTextColor` (`src/utils/colors.ts`) ne
// choisit pas par seuil : il compare les deux contrastes et prend le meilleur. Il est pur,
// testé, et déjà le passage obligé des autres pastilles du projet. Relevé en revue adverse.
import { getContrastTextColor } from '@/utils/colors'
import { variantStyles, type BlocVariant } from './blocVariant'
import type { RegionRef } from '@/lib/especeStatuts'
import type { EspeceStatutBdc } from '@/types/fiche-espece'
import type { ResolvedStatutsConfig } from '@/lib/statutsConfig'

/**
 * Clé de registre de ce bloc. ⚠️ Le titre et l'icône de l'en-tête en sont DÉRIVÉS
 * (`ficheVisuLabel` / `ficheVisuIconDefaut`) et jamais recopiés en littéral : le nom qui
 * s'affiche en tête de card, celui du chipset et celui de l'écran admin de visibilité doivent
 * être le même mot. Deux littéraux divergent au premier renommage, et la divergence est muette.
 */
const STAT_KEY = 'fiche.statutsDetail'

/**
 * Peinture par surface d'accueil (story `backlog-cadre-statuts-b`, T3).
 *
 * ⚠️ **Le titre et l'ancre sont des BOOLÉENS, pas des classes — et c'est le seul endroit où ce
 * bloc s'écarte du « zéro branche JSX » de `KPI_VARIANT`.** Ici la disparition du titre EST la
 * demande (« sans les gros titres »), pas un effet de peinture : elle ne peut pas passer par une
 * classe. Ce qu'on garde du patron, c'est que la décision vit dans la TABLE et nulle part
 * ailleurs — un `variant === 'cadre'` écrit au fil du JSX se multiplierait à la première retouche.
 *
 * ⚠️ **`ancre: false` en `'cadre'` retire l'`id` ET désarme le saut de fragment.** L'ancre
 * `#statuts-espece` est la cible de la pilule des cards `/especes` — qui pointe vers la FICHE
 * (`/espece/{cd_ref}#statuts-espece`), une autre page. La poser sur `/especes` y déposerait un
 * `id` que rien ne vise, et surtout laisserait le latch de saut capturer un hash homonyme :
 * l'arbre du vivant se re-scrollerait tout seul sur un bloc que le visiteur n'a pas demandé,
 * pendant que `CadreTaxonInline` (AC-B6) essaie, lui, de le ramener en haut.
 */
interface StatutsVariantStyles {
  /** Classes de la card racine. */
  carte: string
  /** Le `<h3>` VISIBLE est-il rendu ? `false` ⇒ le nom accessible passe en `aria-label`. */
  titreVisible: boolean
  /** Le bloc est-il la cible du fragment `#statuts-espece` (`id` + latch de saut) ? */
  ancre: boolean
}

const STATUTS_VARIANT: Record<BlocVariant, StatutsVariantStyles> = {
  // ⚠️ `fiche` est byte-identique au rendu d'avant la story : mêmes classes, même titre, même
  // ancre. Ne rien y « harmoniser » avec `cadre`.
  // ⛔ **La garde d'AC6 ne peut PAS voir une repeinte de cette ligne** (correctif de revue
  // adverse, mutation `p-4`→`p-6` sortie verte sur 237 tests). Elle compare « sans prop » à
  // `variant="fiche"` — DEUX exécutions du même code neuf : elle prouve que le défaut vaut
  // `'fiche'`, jamais que `'fiche'` vaut encore l'ancien rendu. Ce qui tient cette ligne, ce
  // sont les VALEURS FIGÉES assertées dans `BlocsStatuts.variant.test.tsx`.
  fiche: { carte: 'modern-card p-4', titreVisible: true, ancre: true },
  cadre: { carte: 'modern-card p-4', titreVisible: false, ancre: false },
}

interface BlocStatutsEspeceProps {
  statuts: ReadonlyArray<EspeceStatutBdc>
  /** Région de référence du tenant (SSR-hint) — défaut neutre si absent. */
  regionRef?: RegionRef
  /**
   * Ce que le tenant a choisi de montrer (story `backlog-statuts-s6`, réglages (c) et (d)).
   * Absent ⇒ tout est visible (statu quo d'avant la story).
   *
   * ⚠️ **Le prédicat de visibilité est UNIQUE, et il vit dans `construireBlocStatuts`** : le
   * bloc ne rend rien quand la composition ne laisse aucune famille (AC9), parce que c'est le
   * même tableau vide qui décide de l'encart ET de son contenu. Filtrer ici, au rendu, ferait
   * deux vérités — et la première ré-ouvrirait la card à en-tête dépliable et à contenu vide
   * que la doctrine du projet interdit (`isCouchesPanelVisible`).
   */
  statutsConfig?: ResolvedStatutsConfig
  /**
   * Surface d'accueil — défaut `'fiche'` = rendu historique (story `backlog-cadre-statuts-b`).
   *
   * ⛔ **`'cadre'` ne reçoit JAMAIS de `chip` « Non filtré », et ce n'est pas un oubli** (AC4).
   * Les lignes de ce bloc sont des FAITS sur un taxon — un statut LRN 2016 est un statut LRN
   * 2016 —, sans dénominateur ni population de référence : les filtres de l'écran ne les
   * changeraient pas. Une pastille y avertirait contre un risque inexistant. L'asymétrie avec
   * `BlocRepartitionLr` (qui, lui, affiche des pourcentages sur une population) est VOULUE :
   * ne pas « harmoniser ».
   */
  variant?: BlocVariant
}

/**
 * Pastille du code.
 *
 * ⛔ **Jamais seule** : elle est toujours suivie du libellé textuel (`{ligne.libelle}` dans
 * {@link LigneStatutRendue}). La palette UICN met du rouge et du vert côte à côte — sans le
 * texte, le bloc est illisible en daltonisme (AC négatif visuel).
 */
function PastilleCode({ code, pleine }: { code: string; pleine: boolean }) {
  const couleur = IUCN_COLORS[code.toUpperCase()] ?? null
  if (couleur === null) {
    // Code non-UICN (`CDO1`, `IBE3`, `CNPN1`…) : neutre, jamais colorié au hasard.
    return (
      <span className="shrink-0 rounded border border-gray-300 bg-gray-50 px-1.5 py-0.5 font-mono text-xs font-bold text-gray-600">
        {code}
      </span>
    )
  }
  return (
    <span
      className="shrink-0 rounded border px-1.5 py-0.5 font-mono text-xs font-bold"
      style={
        pleine
          ? { background: couleur, borderColor: couleur, color: getContrastTextColor(couleur) }
          : // ⚠️ **La teinte UICN reste sur la BORDURE, jamais sur le texte.** La première
            // version écrivait le code dans sa couleur sur le fond blanc de la `modern-card` :
            // `VU` (#F9E814) donnait **1,27:1**, `LC` 2,02:1 — chiffres déjà mesurés et
            // consignés ailleurs dans le projet comme une dette. Et c'est le cas MAJORITAIRE,
            // puisque `pleine` n'est vrai que pour une ligne par famille. Le codage couleur est
            // conservé (bordure + fond teinté), le code redevient lisible.
            { borderColor: couleur, color: '#1f2421', background: `${couleur}1f` }
      }
    >
      {code}
    </span>
  )
}

function LigneStatutRendue({ ligne }: { ligne: LigneBloc }) {
  return (
    <li
      className={`grid grid-cols-1 gap-x-3 gap-y-1 border-b border-gray-100 py-1.5 last:border-0 sm:grid-cols-[minmax(9rem,12rem)_auto_minmax(0,1fr)_auto] sm:items-baseline ${
        ligne.pire ? '-mx-2 rounded bg-amber-50/60 px-2' : ''
      }`}
    >
      <span className="text-sm font-semibold text-gray-800">
        {ligne.portee}
        {ligne.emprises > 1 && (
          <span className="font-normal text-gray-500">
            {' · '}
            {ligne.emprises} {plurielNiveau(ligne.niveauAdmin, ligne.emprises)}
          </span>
        )}
      </span>

      {ligne.code !== null ? (
        <PastilleCode code={ligne.code} pleine={ligne.pire} />
      ) : (
        // Code booléen (`true`) ou absent : pas de pastille. Le `<span>` vide tient la
        // colonne de la grille, sinon le libellé remonterait sous la portée.
        <span aria-hidden="true" />
      )}

      <span className="min-w-0 text-sm text-gray-900" title={ligne.infobulle || undefined}>
        {ligne.libelle}
        {ligne.population !== null && (
          <span className="ml-2 text-xs italic text-gray-500">{ligne.population}</span>
        )}
        {ligne.nbEvaluations > 1 && (
          <span
            className="ml-2 whitespace-nowrap text-xs text-amber-700 underline decoration-dotted"
            title="La source porte plusieurs évaluations divergentes pour cette même portée et ce même document."
          >
            {ligne.nbEvaluations} évaluations à la source
          </span>
        )}
      </span>

      <span className="flex items-baseline gap-2 text-xs text-gray-500 sm:justify-end">
        {ligne.millesime !== null && <span className="font-mono">{ligne.millesime}</span>}
        {ligne.source !== null && (
          <a
            href={ligne.source}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 text-primary hover:underline"
          >
            source
            <ExternalLink size={11} aria-hidden="true" />
          </a>
        )}
      </span>
    </li>
  )
}

/**
 * Pluralise un `niveau_admin` **de la base** — jamais un dictionnaire de valeurs connues.
 * Une base belge livrant « Provincie » obtient « Provincies » : faux en néerlandais, mais
 * une table de traduction serait fausse partout ailleurs et s'évaporerait au premier tenant.
 */
function plurielNiveau(niveauAdmin: string | null, n: number): string {
  const v = (niveauAdmin ?? '').trim()
  if (v === '') return n > 1 ? 'emprises' : 'emprise'
  const bas = v.toLocaleLowerCase('fr-FR')
  if (n <= 1) return bas
  // ⚠️ **Chaque mot s'accorde, pas seulement le dernier.** `niveau_admin` vaut « Ancienne
  // région » sur une base réelle — une valeur RÉELLE de la base, déjà utilisée comme fixture ailleurs
  // dans cette story : accorder le seul dernier mot donnait « 2 ancienne régions ».
  return bas
    .split(' ')
    .map((mot) => (mot.endsWith('s') || mot.endsWith('x') ? mot : `${mot}s`))
    .join(' ')
}

export function BlocStatutsEspece({
  statuts,
  regionRef,
  statutsConfig,
  variant = 'fiche',
}: BlocStatutsEspeceProps) {
  const headingId = useId()
  const styles = variantStyles(STATUTS_VARIANT, variant)
  const familles = useMemo(
    () => construireBlocStatuts(statuts, regionRef ?? [], statutsConfig),
    [statuts, regionRef, statutsConfig]
  )

  // ── Le saut que le navigateur ne fera PAS tout seul (story `backlog-statuts-s5`, AC3) ──
  // La fiche est chargée en `dynamic({ ssr: false })` : quand le navigateur lit le fragment de
  // l'URL, ce bloc n'existe pas encore dans le DOM. Le comportement natif est donc un no-op
  // SILENCIEUX — la fiche s'ouvre en haut, et la pilule a l'air de ne rien faire.
  //
  // ⚠️ **Ce n'est PAS le « scroll automatique » qu'AC10 de S4 interdit** : là-bas, un clic sur une
  // ligne du bloc déplaçait le viewport sans qu'on l'ait demandé. Ici, le déplacement EST la
  // navigation demandée — l'utilisateur a cliqué un lien qui désigne cette section.
  //
  // Un latch, pas une dépendance d'effet : on honore le fragment UNE fois, à l'apparition du bloc.
  // Le relancer volerait son repère au lecteur à chaque re-rendu (le bloc se re-rend à chaque
  // changement de filtre de la fiche).
  const ancreRef = useRef<HTMLDivElement>(null)
  const sautFait = useRef(false)
  useEffect(() => {
    // ⚠️ En `'cadre'` le bloc n'est PAS la cible du fragment (cf. `STATUTS_VARIANT.ancre`) :
    // l'effet doit y être un no-op STRICT, donc la garde de surface passe en premier.
    // ⛔ **Correctif de revue adverse — ne pas re-justifier cet ordre par un « brûlage » croisé.**
    // La version d'origine affirmait que le latch placé avant brûlerait l'unique tentative du
    // variant `'fiche'` « si les deux surfaces coexistaient dans un même arbre React ». C'est
    // FAUX : `sautFait` est un `useRef`, donc une instance PAR composant monté — deux surfaces
    // ont deux latches, aucune ne peut consommer celui de l'autre. L'ordre est ici une règle de
    // LISIBILITÉ (la surface décide avant tout le reste), pas une correction de bug ; ce qui est
    // porteur, c'est que la garde EXISTE et précède l'armement du latch.
    if (!styles.ancre) return
    if (sautFait.current) return
    if (typeof window === 'undefined') return
    if (window.location.hash !== `#${ANCRE_STATUTS_ESPECE}`) return
    // ⚠️ **Le latch se consomme APRÈS avoir vu la cible, jamais avant.** Cet effet tourne aussi
    // sur les rendus où le composant sort en `return null` plus bas (hooks d'abord) : au premier
    // commit, `statuts` peut être vide, `familles` aussi, et le `ref` non attaché. Armer le latch
    // là brûlait l'unique tentative sur un `ref` nul — l'optional chaining avalait l'appel, les
    // données arrivaient, et l'effet ressortait aussitôt. La fiche s'ouvrait en haut : très
    // exactement le no-op silencieux que ce bloc existe pour supprimer.
    const cible = ancreRef.current
    if (!cible) return
    sautFait.current = true
    // ⚠️ **La préférence est lue ICI, pas par `usePrefersReducedMotion`.** Ce hook rend `false`
    // au premier rendu et ne lit `matchMedia` que dans son propre effet (faux négatif assumé :
    // une frame d'animation plutôt qu'une désactivation non demandée). Or ce saut-ci se produit
    // UNE fois, et cette fois est justement la première : la valeur du hook y vaut toujours
    // `false`, et la branche `'auto'` était inatteignable. `behavior: 'smooth'` l'emportant sur
    // le `scroll-behavior: auto !important` que `globals.css` pose sous `prefers-reduced-motion`,
    // le code optait hors de la garantie site-wide en ayant l'air de la respecter.
    const reduit = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false
    // `scrollIntoView` est absent de jsdom ⇒ appel optionnel (même précaution que
    // `useTreeKeyboardNav` et `ChoroplethTaxoSearch`).
    cible.scrollIntoView?.({ behavior: reduit ? 'auto' : 'smooth', block: 'start' })
  }, [familles, styles.ancre])

  // AC7 — zéro famille rendable ⇒ AUCUN bloc, jamais une card à titre et à vide. Les deux
  // tiers des taxons observés (72 %) n'ont aucun statut : c'est le cas MAJORITAIRE, pas un
  // cas limite. Doctrine projet, cf. `isCouchesPanelVisible`.
  if (familles.length === 0) return null

  // Icône du registre (`Scale`), résolue par la MÊME cascade que les cartes promues plutôt que
  // par un import lucide direct — sinon le registre et la card affichent deux icônes
  // différentes le jour où l'une des deux bouge. Icône introuvable ⇒ titre seul, jamais un trou.
  const iconMeta = ficheVisuIconDefaut(STAT_KEY)
  const Icon = iconMeta ? STAT_ICON_REGISTRY[iconMeta.icon] : undefined

  return (
    <div
      ref={ancreRef}
      // Cible de la pilule des cards `/especes` (`ANCRE_STATUTS_ESPECE`, story
      // `backlog-statuts-s5`). ⚠️ L'identifiant vient de `ficheRoutes.ts` et n'est JAMAIS
      // recopié en littéral : le producteur du lien et sa cible doivent bouger ensemble, et
      // leur désynchronisation est muette (le lien reste valide, seul le saut disparaît).
      // ⚠️ Posé sur la seule surface que la pilule vise (la FICHE) — cf. `STATUTS_VARIANT.ancre`.
      id={styles.ancre ? ANCRE_STATUTS_ESPECE : undefined}
      // Ancre de visite (story `backlog-visites-3-ancres`) : la fiche seule, comme l'`id`.
      data-tour={styles.ancre ? 'fiche.statuts' : undefined}
      className={styles.carte}
      role="group"
      // ⚠️ `aria-labelledby` QUAND le titre est visible, PAS un second `aria-label` littéral : il
      // en serait la copie muette — deux libellés à tenir synchrones, dont un seul se voit.
      // ⚠️ **Et un `aria-label` DÉRIVÉ DU REGISTRE quand il ne l'est pas** (variant `'cadre'`,
      // AC5). Retirer le titre sans rien mettre à la place laisserait un `role="group"` SANS nom
      // accessible : le bloc disparaîtrait de la liste des régions au lecteur d'écran — une
      // perte parfaitement invisible à l'œil. `ficheVisuLabel(STAT_KEY)` et jamais un littéral :
      // c'est la même source que le titre visible de la fiche, donc un seul mot à maintenir.
      {...(styles.titreVisible
        ? { 'aria-labelledby': headingId }
        : { 'aria-label': ficheVisuLabel(STAT_KEY) })}
    >
      {/* En-tête au gabarit des cartes de la fiche (`FichePromotedChartCard` : icône lucide 20 px
          + `text-gradient`), le seul élément qui manquait à ce bloc. Pas de slot d'actions ni de
          chip : comme `fiche.map` et `fiche.kpi`, ce bloc n'a pas de menu — cf. le même arbitrage,
          argumenté, en tête de `BlocRepartitionLr`.
          ⚠️ **L'ICÔNE, elle, RESTE en `'cadre'`** (demande produit : icônes lucide en couleur
          accent). Le variant retire le LIBELLÉ, pas le repère visuel — et la couleur est déjà
          celle du registre, avec repli accent. */}
      {styles.titreVisible ? (
        <h3 id={headingId} className="mb-3 flex items-center gap-2 text-xl font-bold">
          {Icon && <Icon size={20} color={iconMeta?.color ?? 'var(--color-accent)'} aria-hidden="true" />}
          <span className="text-gradient">{ficheVisuLabel(STAT_KEY)}</span>
        </h3>
      ) : (
        Icon && (
          <div className="mb-3">
            <Icon size={20} color={iconMeta?.color ?? 'var(--color-accent)'} aria-hidden="true" />
          </div>
        )
      )}

      <div className="flex flex-col gap-4">
        {familles.map((famille) => (
          <section key={famille.famille}>
            <h4 className="mb-1 border-b border-gray-200 pb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">
              {famille.libelle}{' '}
              <span className="font-normal text-gray-400">{famille.lignes.length}</span>
            </h4>
            <ul className="list-none">
              {famille.lignes.map((ligne) => (
                <LigneStatutRendue key={ligne.cle} ligne={ligne} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}

export default BlocStatutsEspece
