// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Bloc « Répartition Liste rouge » de la fiche taxon (story `backlog-statuts-s4`).
 *
 * REMPLACE l'encart Liste rouge du bandeau d'identité (`TaxonStatutsAgregesBar` : une phrase,
 * une barre empilée sans légende, deux micro-badges d'emoji). Ce qui meurt avec, et pourquoi :
 * une barre empilée ne permet ni de lire une valeur, ni de comparer deux segments non
 * adjacents, ni de cliquer sur les trois pixels de « CR ». Ici chaque catégorie est une
 * **affordance**, pas un décor.
 *
 * ⚠️ **Ce composant ne DÉCIDE de rien** — il met en forme. Le repli d'espèce, le choix du
 * statut le plus grave, l'ordre par gravité, la frontière évalué/non-évalué et les
 * pourcentages sont calculés par {@link construireRepartitionLr} (`src/lib/statutsRepartition.ts`),
 * fonction pure et testée. Toute règle réécrite ici en deviendrait un second exemplaire — la
 * figure exacte que C2 a payée (111 espèces dont la pilule contredisait le badge de leur fiche).
 *
 * ⚠️ **L'auto-exclusion de l'axe `listeRouge` (AC7/AC8) n'est pas ici non plus** : elle vit
 * dans le memo du binding, qui neutralise l'axe AVANT de composer le cube. Ce composant reçoit
 * un modèle déjà stable et se contente de MARQUER la ligne sélectionnée.
 *
 * ⚠️ **Ce bloc rend sa PROPRE card et n'est PAS enveloppé dans `FichePromotedChartCard`** —
 * patron `fiche.map` / `fiche.kpi`, les deux autres surfaces `fiche.*` natives non-graphes.
 * La card promue lui donnait un second cadre, un second titre, et surtout une HAUTEUR FIXE
 * (`--fh-*`, 360 px au filet) : sur `Aves` (7 catégories) le contenu débordait d'un conteneur
 * non scrollable et la ligne « Non évaluées » disparaissait sous le bord de la carte. Ce
 * tableau mesure de 1 à 11 lignes — sa hauteur est une CONSÉQUENCE de la donnée, jamais un
 * réglage. (Constat revue navigateur du 2026-08-05.)
 */
import { useId } from 'react'
import { X, ArrowRight, Gauge } from 'lucide-react'
import type { RepartitionLr, LigneRepartitionLr } from '@/lib/statutsRepartition'
import { getIucnColor } from '@/lib/especeStatuts'
// ⛔ Pas de second calcul de contraste (revue adverse S3, finding 14) : `getContrastTextColor`
// compare les deux contrastes au lieu de trancher sur un seuil de luminance — un seuil à 0,45
// rendait `EN` (#FC7F3F) en blanc à 2,55:1 là où le texte sombre donne 6,85:1.
import { getContrastTextColor } from '@/utils/colors'
import { formatNumberFull } from '@/utils/formatters'
import { ficheVisuLabel } from '@/lib/fiches/registry'
import { variantStyles, type BlocVariant } from './blocVariant'
import type { ChartSelection } from '@/components/dashboards/presentation/types'
import { CIBLE_TACTILE_ISOLEE } from '@/lib/responsive/touchTargets'
import { StatCalqueHote } from '@/components/visu/StatCalqueHote'
import { TitreBloc } from '@/contexts/NiveauTitreContext'
import { ANCRE_ESPECES_DU_TAXON } from '@/lib/ficheRoutes'
import { CLE_DE_L_ANCRE } from '@/lib/charts/accordeonSections'
import { ouvrirSectionDeLaCle } from '@/store/accordeonStore'

/**
 * Hauteur minimale d'une ligne cliquable — cible tactile (§Ce qu'on affiche : « 44 px minimum »).
 *
 * ⚠️ Cette valeur était la SEULE constante nommée de tout le dépôt sur ce sujet, et elle était
 * LOCALE : six autres sites écrivaient « 44 px » en littéral, dont trois seulement produisaient
 * réellement une cible 44 × 44 (un `min-h-[44px]` sans largeur donne une cible haute et fine,
 * c'est-à-dire *presque* correcte). Elle consomme désormais le vocabulaire partagé de 28-1.6.
 */
const HAUTEUR_LIGNE = CIBLE_TACTILE_ISOLEE

/**
 * Clé de registre de ce bloc. ⚠️ Le titre en est DÉRIVÉ (`ficheVisuLabel`) et jamais recopié en
 * littéral — même règle que `BlocStatutsEspece` : le nom qui s'affiche en tête de card, celui du
 * chipset et celui de l'écran admin de visibilité doivent être le même mot. Deux littéraux
 * divergent au premier renommage, et la divergence est muette. C'est aussi ce qui donne au
 * variant `'cadre'` un nom accessible sans inventer un second libellé (AC5).
 */
const STAT_KEY = 'fiche.repartitionLr'

/**
 * Peinture par surface d'accueil (story `backlog-cadre-statuts-b`, T3).
 *
 * ⚠️ **`sectionKey` n'est PAS décoratif — c'est AC-N3.** Ce bloc porte
 * `data-section-key="repartition-lr"` sur sa racine, et le cadre 2 est gardé par une assertion
 * `Set(sections) === {'especes'}` (AC-12c) : le monter tel quel dans le cadre ferait rougir un
 * test que la story A existe justement pour ne pas avoir à négocier. La clé est donc
 * **conditionnée à la surface**, jamais exemptée côté test — un `data-section-key` sert à
 * repérer une section DE FICHE, et dans le cadre ce bloc n'en est pas une.
 *
 * ⚠️ **Le titre est un BOOLÉEN, pas une classe** : sa disparition EST la demande (« sans les
 * gros titres »), elle ne peut pas passer par de la peinture. Ce qu'on garde du patron
 * `KPI_VARIANT`, c'est que la décision vit dans la table et nulle part ailleurs.
 */
interface RepartitionVariantStyles {
  /** Classes de la card racine. */
  carte: string
  /** Le `<h2>` VISIBLE est-il rendu ? `false` ⇒ le nom accessible passe en `aria-label`. */
  titreVisible: boolean
  /** Clé de section de fiche, ou `undefined` pour n'en poser aucune (React omet l'attribut). */
  sectionKey?: string
}

const REPARTITION_VARIANT: Record<BlocVariant, RepartitionVariantStyles> = {
  // ⚠️ `fiche` est byte-identique au rendu d'avant la story.
  // ⛔ **La garde d'AC6 ne peut PAS voir une repeinte de cette ligne** (correctif de revue
  // adverse) : elle compare « sans prop » à `variant="fiche"`, deux exécutions du même code
  // neuf. Elle prouve que le DÉFAUT vaut `'fiche'`, jamais que `'fiche'` vaut encore l'ancien
  // rendu. Ce qui tient cette ligne, ce sont les VALEURS FIGÉES de `BlocsStatuts.variant.test.tsx`.
  fiche: { carte: 'modern-card p-6', titreVisible: true, sectionKey: 'repartition-lr' },
  // `p-4` dans le cadre : gouttière du conteneur imbriqué, alignée sur ses cinq voisins
  // (`BlocStatutsEspece`, `PanneauDescription`) — `p-6` y creusait une marge de plus que tous.
  cadre: { carte: 'modern-card p-4', titreVisible: false },
}

export interface BlocRepartitionLrProps {
  repartition: RepartitionLr
  /**
   * Codes UICN actuellement filtrés (`['NT']`), projetés de l'axe par `codesLrMarques`.
   * L'axe `listeRouge` est MULTI : un tableau, jamais un scalaire.
   *
   * ⛔ Sert UNIQUEMENT à MARQUER : ces codes ne doivent jamais avoir servi à calculer
   * `repartition` (AC7 — sinon le tableau s'effondre sur la question qu'on vient de lui poser).
   */
  codesActifs?: readonly string[]
  /**
   * Geste de filtre. `undefined` = non interactif (mode dégradé / lecture seule) ⇒ les lignes
   * ne sont plus des boutons et n'annoncent aucune affordance qu'elles ne tiendraient pas.
   */
  onSelect?: (sel: ChartSelection) => void
  /**
   * Pastille d'état / chip de filtres, montée par le binding (lui seul connaît `redrivable`,
   * l'opt-in et le seuil de volume). Miroir EXACT de la prop `chip` de `TaxonKpiCards`.
   */
  chip?: React.ReactNode
  /**
   * Surface d'accueil — défaut `'fiche'` = rendu historique (story `backlog-cadre-statuts-b`).
   *
   * ⚠️ **En `'cadre'`, la pastille « Non filtré » est INCONDITIONNELLE côté appelant** (AC3).
   * Sur la fiche, le binding la monte selon `etatPiluleFor(...) === 'nonFiltre'`, parce que la
   * fiche filtre *parfois*. Le cadre ne filtre *jamais* (garde statique AC-12e/AC-12f de
   * `useTaxonPanelData`) : y recopier la condition ferait dépendre la pastille d'un état qui
   * n'existe pas là-bas, et la première valeur par défaut la ferait disparaître en silence —
   * un bloc de pourcentages sans son avertissement, dans un écran qui filtre.
   */
  variant?: BlocVariant
}

/**
 * Pastille du code. ⛔ Jamais seule : toujours suivie de son libellé textuel (daltonisme).
 *
 * ⛔ **AUCUNE opacité propre.** Une version antérieure peignait `opacity-80` sur toute pastille
 * NON active — c'est-à-dire sur **toutes les lignes tant qu'aucun filtre n'est posé**, soit
 * l'état nominal du bloc. Le contraste calculé par `getContrastTextColor` porte sur la couleur
 * PLEINE : à 80 % sur blanc, `EN` (#FC7F3F) retombait à **4,32:1**, sous le seuil AA d'un texte
 * de 11 px gras. Le calcul certifiait une couleur que personne ne voyait — la faute exacte que
 * la revue S3 (finding 14) avait déjà fait corriger, remontée d'un cran. L'atténuation des
 * lignes non sélectionnées est portée UNE SEULE FOIS, par le bouton parent (`opacity-60`).
 */
function PastilleCode({ code, couleur }: { code: string; couleur: string }) {
  return (
    <span
      className="shrink-0 rounded px-1.5 py-0.5 font-mono text-xs font-bold leading-none"
      style={{ backgroundColor: couleur, color: getContrastTextColor(couleur) }}
    >
      {code}
    </span>
  )
}

/**
 * Pourcentage affiché. `< 0,1 %` plutôt que `0,0 %` pour toute part NON NULLE qui s'arrondirait
 * à zéro : sur `Animalia` (2 214 évaluées), une espèce `CR` vaut 0,045 % — la colonne affichait
 * **`0,0 %` en face d'un effectif de 1**, et l'`aria-label` l'annonçait. Un zéro en face d'un
 * ET un zéro en face de zéro (ligne « Non évaluées », AC4) sont deux choses différentes ; ils ne
 * doivent pas s'écrire pareil.
 */
function formatPourcentage(pct: number): string {
  if (pct > 0 && pct < 0.05) return '< 0,1'
  return pct.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

/**
 * Une ligne du tableau. **Un seul composant pour les catégories ET pour les non-évaluées** :
 * c'est ce qui garantit qu'elles ne peuvent pas diverger de style. Elles ne diffèrent que par
 * trois choses, toutes passées en props — le texte, ce que le pourcentage rapporte, et la
 * cliquabilité.
 *
 * ⚠️ **Les lignes non sélectionnées s'atténuent sans devenir grises mortes** (AC9.1) : elles
 * restent lisibles ET cliquables — passer de `NT` à `EN` ne doit pas exiger d'annuler d'abord.
 * D'où `opacity-60` et non `pointer-events-none` ni un gris de désactivation.
 */
function LigneRendue({
  ligne,
  texte,
  detail,
  phraseAria,
  suffixeAria,
  actif,
  attenue,
  onSelect,
  pied,
}: {
  ligne: LigneRepartitionLr
  /** Libellé principal (« portant un statut VU », « Non évaluées »). */
  texte: string
  /** Libellé secondaire en gris (le nom UICN, ou le dénominateur des non-évaluées). */
  detail: string
  /**
   * Ce que la ligne affirme, en toutes lettres. N'est LU que par la variante cliquable : un
   * bouton doit porter son nom accessible, alors qu'une ligne inerte laisse parler son contenu.
   * Les deux champs sont donc optionnels — et absents sur « Non évaluées », plutôt que passés
   * pour rien : une prop transmise mais jamais lue a l'air vivante et ne l'est pas.
   */
  phraseAria?: string
  /** Ce que le pourcentage rapporte — la seule ambiguïté possible entre les deux dénominateurs. */
  suffixeAria?: string
  actif: boolean
  attenue: boolean
  onSelect?: (sel: ChartSelection) => void
  /**
   * Contenu inséré ENTRE le texte de la ligne et sa barre. Sert la mention de repli (D1), que
   * la revue navigateur a demandé de rattacher à la ligne « Non évaluées » plutôt que de la
   * laisser flotter sous le bloc : posée en pied de card, elle se lisait comme une note de bas
   * de page détachée de ce qu'elle qualifie.
   */
  pied?: React.ReactNode
}) {
  const pct = formatPourcentage(ligne.pourcentage)

  const contenu = (
    <>
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <PastilleCode code={ligne.code} couleur={ligne.couleur} />
        {/* ⛔ PAS de `truncate` ici. La troncature coupe la FIN de la ligne, c'est-à-dire le
            `detail` gris EN PREMIER — or c'est lui qui NOMME le dénominateur (« sur les 456
            présentes »), l'un des trois mécanismes qui empêchent de confondre les deux
            pourcentages de cette colonne. Sur un écran de 360 px, « Non évaluées · sur les
            1 284 présentes » se lisait « Non évalu… » et le visiteur voyait « 50,0 % » sans
            savoir de quoi. La ligne a une hauteur MINIMALE (`min-h-[44px]`), pas fixe : elle
            passe à la ligne sans rien perdre. */}
        <span className="min-w-0 text-sm text-gray-800">
          {texte}
          {detail && <span className="text-gray-500"> · {detail}</span>}
        </span>
      </span>
      <span className="shrink-0 tabular-nums text-sm font-semibold text-gray-900">
        {formatNumberFull(ligne.nbEspeces)}
      </span>
      <span className="w-16 shrink-0 text-right tabular-nums text-sm text-gray-600">{pct} %</span>
    </>
  )

  // Barre alignée sur une LIGNE DE BASE COMMUNE (toutes partent du même bord gauche, largeur
  // proportionnelle au pourcentage) — c'est ce qui permet de comparer deux catégories non
  // adjacentes, ce que l'empilement d'origine interdisait.
  //
  // ⚠️ Le plancher anti-invisibilité (0,5 %) ne s'applique QU'AUX VALEURS NON NULLES. La seule
  // ligne que ce bloc rend à zéro est « Non évaluées » (affichée MÊME À 0, AC4) : un plancher
  // inconditionnel lui peignait un trait de couleur visible sous un effectif de `0`, soit le
  // seul signal graphique de la ligne contredisant son propre chiffre.
  const barre = (
    <span aria-hidden="true" className="mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
      <span
        className="block h-full rounded-full"
        style={{
          width: ligne.pourcentage > 0 ? `${Math.max(ligne.pourcentage, 0.5)}%` : '0%',
          backgroundColor: ligne.couleur,
        }}
      />
    </span>
  )

  if (onSelect === undefined) {
    return (
      // ⛔ PAS d'`aria-label` sur une ligne NON interactive : sur un `<li>` générique, un
      // `aria-label` REMPLACE le contenu pour une partie des lecteurs d'écran — la mention de
      // repli (slot `pied`) deviendrait alors inaudible. Le contenu se suffit : il nomme son
      // dénominateur (« sur les 25 présentes ») là où l'`aria-label` d'une ligne cliquable doit,
      // lui, le rappeler faute de pouvoir compter sur l'ordre de lecture.
      <li className={`${HAUTEUR_LIGNE} flex flex-col justify-center px-2 py-1`}>
        <span className="flex items-center gap-3">{contenu}</span>
        {pied}
        {barre}
      </li>
    )
  }

  return (
    <li>
      <button
        type="button"
        // `aria-pressed` (et non `aria-selected`) : la ligne est un interrupteur de filtre,
        // pas une option de listbox. Un re-clic la relâche (`applyFilterEvent` toggle, AC11).
        aria-pressed={actif}
        // ⚠️ Assemblé par filtrage, JAMAIS par interpolation directe : `phraseAria`/`suffixeAria`
        // sont optionnels (la ligne non interactive ne les passe pas — cf. leur JSDoc), et une
        // interpolation littérale ferait annoncer « undefined, 50,0 % undefined » le jour où
        // cette branche reçoit une ligne sans eux. TypeScript strict ne bronche pas là-dessus.
        // La forme rendue est INCHANGÉE quand les deux sont fournis (« …, 9,4 % des espèces
        // évaluées ») : c'est un durcissement, pas une réécriture du libellé.
        aria-label={[phraseAria, [`${pct} %`, suffixeAria].filter(Boolean).join(' ')]
          .filter(Boolean)
          .join(', ')}
        onClick={() => onSelect({ dim: 'redListCategory', value: ligne.code })}
        className={`${HAUTEUR_LIGNE} flex w-full flex-col justify-center rounded px-2 py-1 text-left transition hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]${
          actif ? ' bg-gray-50 ring-1 ring-[var(--color-primary)]' : attenue ? ' opacity-60' : ''
        }`}
      >
        <span className="flex items-center gap-3">{contenu}</span>
        {barre}
      </button>
    </li>
  )
}

export default function BlocRepartitionLr({
  repartition,
  codesActifs,
  onSelect,
  chip,
  variant = 'fiche',
}: BlocRepartitionLrProps) {
  const headingId = useId()
  const styles = variantStyles(REPARTITION_VARIANT, variant)
  const { nbPresentes, nbEvaluees, nbNonEvaluees, lignes } = repartition

  // Rien de présent ⇒ rien à dire. Doctrine projet : jamais une card à titre et à vide (AC7 de
  // S3, même famille). Un taxon SANS espèce évaluée garde en revanche son bloc : « 0 évaluée sur
  // 34 présentes » est précisément le résultat que ce bloc existe pour rendre visible.
  if (nbPresentes === 0) return null

  // On ne retient que les codes qui ONT une ligne : un code filtré absent du tableau (filtre posé
  // ailleurs sur une portée nommée, lien partagé, catégorie devenue vide sous les autres axes)
  // n'atténue rien et n'invente pas de ligne de retour. Atténuer sur une sélection introuvable
  // grise TOUT, y compris ce que le visiteur regarde — le bug de surlignage de 18-31.
  const codes = new Set((codesActifs ?? []).filter((c) => lignes.some((l) => l.code === c)))
  const marquer = codes.size > 0
  // La ligne de retour affirme un EFFECTIF (« 12 espèces ») : elle n'a de sens que pour UNE
  // catégorie. À deux codes cochés, on marque les lignes sans rien affirmer qu'on n'a pas mesuré.
  const ligneActive = codes.size === 1 ? lignes.find((l) => codes.has(l.code)) ?? null : null

  // AC4 — les non-évaluées sont une LIGNE DU TABLEAU, au même format que les autres (constat
  // revue navigateur : une ligne nue au milieu de lignes à barre se lit comme un oubli).
  //
  // ⚠️ **Son pourcentage rapporte aux PRÉSENTES, celui des autres à l'ÉVALUÉ** — deux
  // dénominateurs dans une même colonne, et c'est le seul endroit du bloc où l'ambiguïté est
  // possible. Trois choses la lèvent, et aucune n'est décorative : le trait de séparation qui
  // détache la ligne, le détail gris qui NOMME son dénominateur (« sur les 456 présentes »), et
  // l'`aria-label` qui le dit en toutes lettres. ⛔ Ne pas « harmoniser » en la calculant sur
  // l'évalué : 108 non-évaluées sur 348 évaluées est un rapport qui ne veut rien dire.
  const ligneNonEvaluees: LigneRepartitionLr = {
    code: 'NE',
    label: '',
    couleur: getIucnColor('NE'),
    nbEspeces: nbNonEvaluees,
    pourcentage: nbPresentes === 0 ? 0 : (nbNonEvaluees / nbPresentes) * 100,
  }

  // AC11, porte de sortie n°4 : Échap quand le focus est DANS le bloc. On ne pose PAS d'écouteur
  // global — un Échap sur le reste de la page ne doit pas retirer un filtre que l'utilisateur ne
  // regarde pas. Inerte quand aucun filtre n'est marqué : Échap ne doit jamais avoir l'air d'agir
  // quand il n'y a rien à annuler.
  //
  // ⚠️ **Le gate est `marquer` (≥ 1 code), PAS `ligneActive` (exactement 1).** L'axe `listeRouge`
  // est MULTI : cocher `EN` puis `VU` est un geste ordinaire. Adossé à `ligneActive`, Échap
  // devenait INERTE à deux codes — c'est-à-dire précisément quand il y a le plus à annuler — et
  // la croix de la ligne de retour ayant elle aussi disparu (elle affirme un effectif, donc elle
  // n'a de sens que pour UNE catégorie), il ne restait que le re-clic ligne à ligne et le
  // chipset : deux portes sur quatre, sans un mot. Échap relâche donc TOUS les codes marqués.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Escape' || !marquer || !onSelect) return
    e.stopPropagation()
    // ⚠️ `stopPropagation` ne protège pas d'un `CloseWatcher` (calque, plein écran) : seul
    // `preventDefault` le fait (backlog-smartphone-15, D5).
    e.preventDefault()
    // Toggle par valeur (`applyFilterEvent`) : un appel par code coché. Les appels sont
    // séquentiels sur le store, chacun lisant l'état laissé par le précédent.
    for (const code of codes) onSelect({ dim: 'redListCategory', value: code })
  }

  return (
    // Story backlog-smartphone-8 (AC7) : HÔTE du calque de son entonnoir (`chip`).
    <StatCalqueHote
      as="section"
      // ⚠️ `aria-labelledby` quand le titre est visible ; **`aria-label` DÉRIVÉ DU REGISTRE**
      // quand il ne l'est pas (variant `'cadre'`, AC5). Retirer le titre sans rien mettre à la
      // place laisserait une `<section>` SANS nom accessible : elle disparaîtrait de la liste
      // des régions au lecteur d'écran — une perte totalement invisible à l'œil.
      // `ficheVisuLabel(STAT_KEY)` et jamais un littéral : une seule source pour les deux
      // surfaces, donc un seul mot à maintenir.
      {...(styles.titreVisible
        ? { 'aria-labelledby': headingId }
        : { 'aria-label': ficheVisuLabel(STAT_KEY) })}
      className={styles.carte}
      data-section-key={styles.sectionKey}
      onKeyDown={onKeyDown}
    >
      {/* En-tête au gabarit `fiche.map` : titre à gauche (icône + `text-gradient`), signaux à
          droite. Le dénominateur passe SOUS le titre — le mettre sur la même ligne le faisait
          passer à la ligne dès que le chip était monté.
          ⚠️ **Pas de slot `actions`.** Une prop `actions` a existé ici, documentée « menu d'actions
          (Info / Plein écran / Tableau / PNG), monté par le binding » — et JAMAIS transmise par
          le call-site. Le fichier condamne lui-même ce motif deux props plus bas (« une prop
          transmise mais jamais lue a l'air vivante et ne l'est pas ») ; une prop DÉCLARÉE mais
          jamais reçue est la même chose vue de l'autre bout. Le bloc n'a pas de menu, comme
          `fiche.map` et `fiche.kpi` — remettre le slot sans le câbler ne ferait que rétablir
          l'illusion. Rouvrir le sujet, c'est rouvrir celui de la hauteur (cf. en-tête du fichier). */}
      {/* ⚠️ **L'ICÔNE RESTE en `'cadre'`, seul le LIBELLÉ part** (demande produit : icônes lucide
          en couleur accent). Elle garde sa place à gauche de la rangée, donc le `justify-between`
          continue de pousser la pastille à droite : une seule classe de rangée pour les deux
          variants, et pas de `justify-end` à maintenir en parallèle. */}
      <div className="mb-1 flex items-center justify-between gap-2">
        {styles.titreVisible ? (
          <TitreBloc
            id={headingId}
            className="text-lg font-semibold flex items-center gap-2"
            style={{ color: 'var(--color-primary-ink-site)' }}
          >
            <Gauge size={20} color="var(--color-accent-ink-site)" aria-hidden="true" />
            <span className="text-gradient">{ficheVisuLabel(STAT_KEY)}</span>
          </TitreBloc>
        ) : (
          <Gauge size={20} color="var(--color-accent-ink-site)" aria-hidden="true" />
        )}
        <div className="flex items-center gap-2 shrink-0">{chip}</div>
      </div>

      {/* AC3 — LE DÉNOMINATEUR EST DANS L'OBJET, pas dans une infobulle. C'est ce qui
          sépare « ce groupe va bien » de « personne n'a évalué ce groupe ». */}
      <p className="mb-3 text-sm text-gray-600">
        <strong className="text-gray-900">{formatNumberFull(nbEvaluees)}</strong> espèce
        {nbEvaluees > 1 ? 's' : ''} évaluée{nbEvaluees > 1 ? 's' : ''} sur{' '}
        <strong className="text-gray-900">{formatNumberFull(nbPresentes)}</strong> présente
        {nbPresentes > 1 ? 's' : ''}
      </p>

      {/* AC9.2 — LA PREUVE DE L'EFFET, en toutes lettres et annoncée. L'effet d'un clic est hors
          du champ de vision (c'est le point faible du cross-filter face à l'accordéon) : sans
          cette ligne, le visiteur voit sa ligne s'allumer et rien d'autre.
          Le conteneur `aria-live` est rendu EN PERMANENCE (vide quand il n'y a rien à dire) —
          un conteneur monté en même temps que son contenu n'est pas annoncé par les lecteurs
          d'écran, qui n'ont pas eu le temps de l'observer. */}
      <div aria-live="polite" className="empty:hidden">
        {ligneActive !== null && (
          <p className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded bg-gray-50 px-3 py-2 text-sm text-gray-700">
            <span>
              Filtre appliqué : Liste rouge <strong>{ligneActive.code}</strong> ·{' '}
              {formatNumberFull(ligneActive.nbEspeces)} espèce{ligneActive.nbEspeces > 1 ? 's' : ''} · la
              fiche est recalculée
            </span>
            {/* AC10 — le geste est OFFERT, pas imposé : une ancre HTML, jamais un
                `scrollIntoView()`. Déplacer le viewport sans demande vole son repère au lecteur. */}
            {/* Story `backlog-bandeau-5` (D5-12) : en accordéon, la table peut être dans une section
                fermée, donc absente du DOM. Le clic ouvre d'abord sa section, puis saute à la table
                une fois montée : le visiteur a demandé le saut, ce n'est pas un défilement imposé.
                Section ouverte, ou hors accordéon : l'ancre native, inchangée. */}
            {/* preview-lien-exempt: FRAGMENT PUR — `avecPreview` le refuse par construction (un `?preview=` sur une ancre RECHARGE la page au lieu d'y sauter) */}
            <a
              onClick={(e) => {
                if (!ouvrirSectionDeLaCle(CLE_DE_L_ANCRE[ANCRE_ESPECES_DU_TAXON])) return
                e.preventDefault()
                requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(ANCRE_ESPECES_DU_TAXON)?.scrollIntoView()))
              }}
              href="#especes-du-taxon"
              className="inline-flex items-center gap-1 font-medium text-[var(--color-primary-ink-site)] underline underline-offset-2"
            >
              voir les {formatNumberFull(ligneActive.nbEspeces)} espèces
              <ArrowRight size={14} aria-hidden="true" />
            </a>
            {/* AC11, porte de sortie n°2 (les trois autres : re-clic sur la ligne, puce du
                chipset, Échap). Un re-clic sur la ligne active RELÂCHE le filtre — même geste,
                même effet : `applyFilterEvent` est un toggle. */}
            {onSelect && (
              <button
                type="button"
                onClick={() => onSelect({ dim: 'redListCategory', value: ligneActive.code })}
                aria-label={`Retirer le filtre Liste rouge ${ligneActive.code}`}
                className="ml-auto inline-flex h-6 w-6 items-center justify-center rounded-full text-gray-500 hover:bg-gray-200 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </p>
        )}
      </div>

      {/* ⚠️ Liste rendue SEULEMENT si elle a des lignes : un `<ul>` vide est annoncé « liste, 0
          élément » par les lecteurs d'écran, et entre dans les `getAllByRole('list')` des tests
          du binding — deux façons d'exister sans rien dire. */}
      {lignes.length > 0 && (
      <ul className="flex flex-col gap-0.5">
        {lignes.map((l) => (
          <LigneRendue
            key={l.code}
            ligne={l}
            // Le libellé DIT « portant un statut VU », jamais « espèces vulnérables » (AC1) :
            // une espèce peut porter VU sur une liste et LC sur une autre — l'adjectif la
            // rangerait dans une case qu'elle n'occupe pas entièrement.
            texte={`portant un statut ${l.code}`}
            detail={l.label}
            phraseAria={`${formatNumberFull(l.nbEspeces)} espèce${l.nbEspeces > 1 ? 's' : ''} portant un statut ${l.code} (${l.label})`}
            suffixeAria="des espèces évaluées"
            actif={codes.has(l.code)}
            attenue={marquer}
            onSelect={onSelect}
          />
        ))}
      </ul>
      )}

      {lignes.length === 0 && (
        <p className="text-sm text-gray-600">
          Aucune espèce de ce taxon n&apos;a été évaluée sur une Liste rouge.
        </p>
      )}

      {/* AC4 — « Non évaluées » s'affiche MÊME À ZÉRO (zéro non-évaluée est une information, pas
          un vide) et N'ENTRE PAS dans les pourcentages des catégories. Elle vit dans sa PROPRE
          liste, séparée par un trait : elle n'est pas une catégorie de Liste rouge, et elle
          n'est pas cliquable — le libellé recouvre `NE`, `NA` et l'absence pure de ligne, que
          l'axe ne sait pas distinguer (`iucnLabelToCode('Non évalué') → null`). */}
      <ul className="mt-2 border-t border-gray-100 pt-2">
        <LigneRendue
          ligne={ligneNonEvaluees}
          texte="Non évaluées"
          detail={`sur les ${formatNumberFull(nbPresentes)} présentes`}
          actif={false}
          attenue={false}
          /* D1 — dit ce que le bloc NE montre pas. 704 des 2 415 taxons observés portant un
             statut (29,2 % — mesuré sur une base réelle) sont évalués sur plusieurs listes ; le cube
             n'en transporte qu'une. Taire ce repli ferait lire « 196 LC » comme « 196 espèces
             sans aucune évaluation défavorable ».
             ⚠️ Placée DANS la dernière ligne, au-dessus de sa barre (décision revue navigateur
             du 2026-08-05) : en pied de card, elle flottait comme une note de bas de page
             détachée du tableau qu'elle qualifie.

             ⛔ **DEUX REPLIS DISTINCTS, et les confondre est un mensonge.** Cette phrase a
             d'abord annoncé « le plus grave retenu lorsqu'une espèce est évaluée sur plusieurs
             listes » — c'est FAUX, et c'est l'inverse du sens rassurant qu'on redoute d'habitude.
             Entre deux LISTES, `classifyStatuts` tranche par PORTÉE d'abord
             (`PRIORITE_SELECTION_PORTEE` : nationale 0 < régionale courante 1 < régionale autre 2
             < européenne/mondiale/inconnue 3), la gravité n'étant qu'un tie-break À PORTÉE ÉGALE.
             Une espèce `LRN LC` + `LRR EN` sort donc en **LC** — la moins grave. Sur une base à
             plusieurs portées (LRN et LRR), c'est le cas dominant, pas le cas
             tordu. Seul le repli sous-espèce ⇄ espèce parente, opéré par `construireRepartitionLr`
             lui-même, retient bien le plus grave. Ne pas ré-« harmoniser » les deux phrases : ce
             sont deux règles, décidées à deux endroits, et une seule parle de gravité. */
          pied={
            <span className="mt-1 block text-xs text-gray-500">
              Une seule Liste rouge par espèce : la plus proche du territoire (nationale, puis
              régionale, puis européenne ou mondiale), et à portée égale la plus grave. Entre une
              sous-espèce et son espèce, le statut le plus grave est retenu.
            </span>
          }
        />
      </ul>
    </StatCalqueHote>
  )
}
