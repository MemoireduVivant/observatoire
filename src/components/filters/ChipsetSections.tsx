// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LES CASES DU CHIPSET « Statistiques », RANGÉES PAR SECTION DE LECTURE (story 28-3.4).
 *
 * Une page territoire propose 35 visualisations, une fiche taxon supra 31. Mesuré le
 * 2026-09-07 à 390 px : le cadre « Statistiques » déplié occupe **988 px** (territoire) et
 * **964 px** (taxon) pour un viewport de 844 — plus d'un écran entier, à raison d'**une case
 * par ligne**. Ce composant range ces cases par thème, dit combien il y en a dans chacun, et
 * n'en montre le détail que sur demande.
 *
 * ## Pourquoi une primitive, et pas la même chose écrite deux fois
 *
 * Les deux chipsets (`StatsToggle` territoire, `FicheStatsToggle`) sont des jumeaux par
 * **recopie volontaire** : le premier est couplé au singleton d'état territoire, interdit côté
 * fiche (isolation AD1/CS4). Ajouter le groupement dans chacun ferait **deux implémentations
 * de la même règle**, sur la surface exacte où 28-3.0 a écrit le mode d'échec : *deux
 * sommaires qui divergent ne cassent rien, ils mentent*. Ce fichier est donc DUMB — props et
 * callbacks, **zéro import d'état partagé** (`storeAgnostic.test.ts` — qui scanne le fichier
 * BRUT, commentaires compris : il a mordu sur cette docstring, qui nommait le hook interdit).
 *
 * ## Depuis `backlog-sommaire-11a` : les groupes sont les sections du LAYOUT
 *
 * Les groupes ne viennent plus des sept sections fixes (`sections.ts`, réduit à une proposition)
 * mais des **segments du layout** du tenant (`segments`, calculés par `segmenterLayout`, la même
 * segmentation que le flux), dans l'ordre du layout, avec les titres du layout. La primitive ne
 * lit pas le layout elle-même : elle reçoit ses segments, comme ses cases.
 *
 * ⛔ **Zéro import de seuil de gabarit**, discipline du dossier (D4) : la décision de monter la
 * feuille appartient aux deux chipsets. Un `useGabarit` ici ferait deux endroits qui décident
 * de la même chose. ⚠️ Cela vaut aussi pour le gate de groupement : il arrive en **prop requise**
 * (`groupementAutorise`), résolue par les deux chipsets avec `sommaireActif` (story
 * `backlog-sommaire-11a`, D-S8 : le layout du tenant décide, jamais l'appareil). Le composant
 * reste gabarit-agnostique, et n'entre donc pas dans la whitelist G10.
 *
 * ## Les trois pièges, tous silencieux
 *
 * 1. ⛔ **Aucune case ne disparaît.** `kpiCards` et `fiche.kpi` (`CLES_RANGEE_DE_TETE`), et les
 *    stats de racine du layout (hors de toute section, R4-7), vont dans la rangée de tête, non
 *    groupée : jamais une disparition.
 * 2. ⚠️ **Une clé hors layout n'est pas un KPI** (registre modifié, clé d'URL) : elle ne va pas
 *    dans la rangée de tête, elle va dans un groupe de repli **nommé**, rendue, jamais évaporée.
 * 3. ⚠️ **Les comptes viennent des CLÉS, jamais du DOM.** « 4/9 » est
 *    |visibles ∩ section| sur |cases de la section|, pas le compte d'ancres du sommaire
 *    (`useCurrentSection().comptes`). Les deux chiffres divergent LÉGITIMEMENT : une case
 *    cochée dont les données sont absentes est comptée ici (elle a une case cochée) et pas
 *    là-bas (elle ne peint rien) — cas nominal sur fiche, où la grille se peuple après le
 *    `fetch`. Brancher ce compte sur le DOM le rendrait muet pendant le chargement.
 */

import React, { useEffect, useId, useMemo, useState } from 'react'
import { BarChart2, CornerDownRight, X } from 'lucide-react'
import { CLES_RANGEE_DE_TETE } from '@/lib/charts/rangeeDeTete'
import { fondDuRang, rangsDuDegrade } from '@/lib/charts/degradeDesStatistiques'
import { sauterVersSection, sectionsAncrees } from '@/hooks/useCurrentSection'
import FilterGroupCollapsible from './FilterGroupCollapsible'

/** Une case du chipset : une clé de visualisation et son libellé visiteur (surcharge admin incluse). */
export interface CaseChipset {
  readonly key: string
  readonly label: string
}

/**
 * Un segment du layout tel que le chipset le lit (story `backlog-sommaire-11a`, AC4) : une section
 * (son `id` opaque et son titre), ou une suite de stats de racine (`section: null`). Même forme que
 * `SegmentLayout` du noyau de composition, qui le produit.
 */
export interface SegmentChipset {
  readonly id: string
  readonly section: { readonly titre: string } | null
  readonly membres: readonly string[]
}

/**
 * Libellé du groupe de repli des clés absentes du layout ET qui ne sont pas la rangée de tête.
 *
 * ⛔ Ce n'est pas une section du tenant, c'est l'aveu qu'une clé n'en a pas : le cas est atteint
 * par une visu ajoutée après le dernier enregistrement du layout, ou une clé d'URL.
 */
export const LIBELLE_HORS_SECTION = 'Autres'

/** Clé interne du groupe de repli : jamais un `id` de section (forme `sec-…`). */
const GROUPE_AUTRES = '@autres'

/**
 * Quand re-chercher les ancres après le premier balayage, en millisecondes depuis le précédent.
 *
 * ⚠️ **Le dernier délai borne le coût, il ne borne PAS la correction** : passé la série, un
 * groupe dont l'ancre n'est toujours pas là garde son en-tête et ses cases, sans affordance de
 * saut — exactement ce que D7 prescrit quand la section n'est pas ancrée. Une page qui met plus
 * de six secondes à peindre sa première carte a un autre problème que ce bouton.
 */
const DELAIS_RE_BALAYAGE_MS = [250, 750, 1_750, 3_500] as const

type CleGroupe = string

/**
 * **GROUPE-T-ON ?** Le prédicat unique de D10, tranché par la mesure du 2026-09-07 (T0.2).
 *
 * *Un groupe ne se justifie que s'il range **au moins deux cases en moyenne** : en dessous,
 * les en-têtes coûtent plus de hauteur et de gestes que ce qu'ils rangent.*
 *
 * Il trie exactement au bon endroit sur les six profils mesurés : fiche espèce **7 cases pour
 * 4 groupes, dont 2 singletons ⇒ à plat** ; fiche taxon `famille` 21/6, `classe` 25/6,
 * `regne` 30/6 et territoire 34/6 ⇒ **groupé**.
 *
 * ⛔ **Il ne nomme aucune surface, aucun contexte, aucun rang** (D10). Un `if (context ===
 * 'espece')` serait faux dès qu'un tenant flore promeut dix stats au catalogue fiche : le
 * profil, lui, bascule tout seul, sans qu'une ligne change.
 *
 * ⚠️ Le second terme n'est pas décoratif : sans lui, une surface à UN groupe de deux cases
 * serait « groupée » en un accordéon à un membre — la doctrine `isCouchesPanelVisible`, que
 * `SectionTOC` applique déjà (`sections.length < 2`).
 *
 * ⚠️ **Un seul prédicat pour le contenant ET le contenu** : c'est lui qui décide des en-têtes
 * comme du rendu à plat. Deux conditions recopiées ne donnent pas « presque le même rendu ».
 *
 * ⚠️ **Il répond « ce PROFIL mérite-t-il des groupes ? », jamais « ce TENANT en veut-il ? »**
 * La seconde question est celle de `sommaireActif` (le monde du layout a-t-il une section ? story
 * `backlog-sommaire-11a`), résolue par les deux chipsets et reçue ici en prop `groupementAutorise`.
 * ⛔ Ne pas les fusionner : ce prédicat-ci ne nomme aucune surface, aucun contexte et aucun
 * gabarit (D10), et lui donner une dimension d'appareil ferait exactement ce que D10 interdit.
 * Les deux se composent par un ET, écrit une seule fois dans le corps du composant.
 */
export function grouperLesCases(nbGroupables: number, nbGroupes: number): boolean {
  return nbGroupes >= 2 && nbGroupables >= 2 * nbGroupes
}

interface Groupe {
  readonly cle: CleGroupe
  readonly libelle: string
  /** Cases du groupe : actives d'abord (ordre d'affichage), puis inactives (ordre du registre). */
  readonly cases: readonly (CaseChipset & { readonly active: boolean })[]
  readonly nbActives: number
}

/**
 * Répartition des cases en rangée de tête + groupes ordonnés, selon les SEGMENTS du layout.
 *
 * ⚠️ La segmentation est reçue, jamais recalculée ici (story `backlog-sommaire-11a`, AC4) : c'est
 * celle du flux, sinon le chipset et la page divergent dès qu'une section est insérée. Groupes dans
 * l'ordre du layout, titres du layout, « Autres » en fin ; à l'intérieur d'un groupe, les actives
 * dans l'ordre d'affichage de la page, puis les inactives dans l'ordre du registre. Le groupement
 * est une **vue** : il ne réordonne pas `statsOrder` et ne change pas ce que `?stats=` encode.
 */
export function repartirCases(
  actifs: readonly CaseChipset[],
  inactifs: readonly CaseChipset[],
  segments: readonly SegmentChipset[],
): { tete: readonly CaseChipset[]; groupes: readonly Groupe[]; nbGroupables: number } {
  const tete: CaseChipset[] = []
  const parGroupe = new Map<CleGroupe, (CaseChipset & { active: boolean })[]>()
  // Clé vers son segment : première occurrence, comme la segmentation du flux.
  const segmentDe = new Map<string, SegmentChipset>()
  for (const s of segments) for (const k of s.membres) if (!segmentDe.has(k)) segmentDe.set(k, s)

  const ranger = (c: CaseChipset, active: boolean) => {
    const segment = segmentDe.get(c.key)
    // ⛔ LE piège n°1 : la rangée de tête n'est JAMAIS une disparition. Le bandeau KPI y va
    // toujours ; une stat de racine du layout aussi (panneau de commande, R4-7).
    if (CLES_RANGEE_DE_TETE.has(c.key) || (segment !== undefined && segment.section === null)) {
      tete.push(c)
      return
    }
    // …et une clé absente du layout n'est pas un bandeau de chiffres clés : elle a son propre bac.
    const cle = segment?.id ?? GROUPE_AUTRES
    const bac = parGroupe.get(cle) ?? []
    bac.push({ ...c, active })
    parGroupe.set(cle, bac)
  }

  for (const c of actifs) ranger(c, true)
  for (const c of inactifs) ranger(c, false)

  // ⚠️ L'ordre des sections du layout, puis « Autres » en fin.
  const titres = new Map<CleGroupe, string>()
  for (const s of segments) if (s.section !== null) titres.set(s.id, s.section.titre)
  const cles: CleGroupe[] = [...titres.keys(), GROUPE_AUTRES]
  const groupes: Groupe[] = []
  for (const cle of cles) {
    const cases = parGroupe.get(cle)
    if (!cases || cases.length === 0) continue
    groupes.push({
      cle,
      libelle: cle === GROUPE_AUTRES ? LIBELLE_HORS_SECTION : titres.get(cle)!,
      cases,
      nbActives: cases.filter((c) => c.active).length,
    })
  }

  const nbGroupables = groupes.reduce((n, g) => n + g.cases.length, 0)
  return { tete, groupes, nbGroupables }
}

export interface ChipsetSectionsProps {
  /** Cases ACTIVES, dans l'ordre d'affichage de la page (`statsOrder`). */
  actifs: readonly CaseChipset[]
  /** Cases INACTIVES, dans l'ordre du registre. */
  inactifs: readonly CaseChipset[]
  /** Décoche une case active. */
  onRetirer: (key: string) => void
  /** Coche une case inactive. */
  onAfficher: (key: string) => void
  /**
   * Groupes dépliés au premier rendu ? `true` sous `large` (le chipset y est un inventaire
   * visible), `false` en feuille — où la feuille EST l'état replié (D3 / AC8).
   */
  groupesOuvertsParDefaut: boolean
  /**
   * Le TENANT a-t-il des sections ? `sommaireActif(dispositif)`, résolu par les deux chipsets
   * (story `backlog-sommaire-11a`, AC2, D-S4, D-S8). Aucune dimension d'appareil.
   *
   * `false` ⇒ **rangée plate**, l'encart « Statistiques » d'origine : les mêmes cases, dans le même
   * ordre, sans les titres de section, sans les compteurs « n/N » de groupe, sans les chevrons de
   * groupe, et sans les boutons de saut. ⛔ **Jamais une case en moins** : le mode plat retire des
   * TITRES.
   *
   * ⛔ **Requise, sans défaut** (AC2) : un hôte qui l'oublierait ne compile plus. L'ancien défaut
   * `true` rendait les titres de section à tout montage oublieux, en silence.
   *
   * ⛔ **Un seul markup, paramétré.** Ne pas écrire un second composant « plat » à côté : deux
   * markups pour les mêmes cases divergeraient en silence, et c'est précisément la faute que
   * 28-3.4 a évitée en extrayant cette primitive.
   */
  groupementAutorise: boolean
  /**
   * Les segments du layout, dans son ordre (`segmenterLayout`, story `backlog-sommaire-11a`) : la
   * même segmentation que le flux. Lus seulement en mode groupé.
   */
  segments: readonly SegmentChipset[]
  /**
   * Appelé juste AVANT un saut. En feuille, le call-site referme la feuille : sauter derrière
   * un panneau plein écran opaque ne montre rien (patron `SectionTOC.choisir`).
   */
  onAvantSaut?: () => void
  /** « Tout effacer », rendu en pied de liste. Omis ⇒ pas de bouton (la feuille l'a dans SON pied). */
  onToutEffacer?: () => void
}

export default function ChipsetSections({
  actifs,
  inactifs,
  onRetirer,
  onAfficher,
  groupesOuvertsParDefaut,
  groupementAutorise,
  segments,
  onAvantSaut,
  onToutEffacer,
}: ChipsetSectionsProps) {
  /** ⚠️ `useId` : le chipset territoire est monté DEUX FOIS sur la page de comparaison (T0.3). */
  const idBase = useId()
  const { tete, groupes, nbGroupables } = useMemo(
    () => repartirCases(actifs, inactifs, segments),
    [actifs, inactifs, segments],
  )
  /**
   * ⛔ **LA CONJONCTION, ÉCRITE UNE FOIS** — deux questions orthogonales, un seul booléen :
   * *ce tenant a-t-il des sections ?* (`groupementAutorise`, `sommaireActif`, story
   * `backlog-sommaire-11a`) ET *ce profil de cases en mérite-t-il ?*
   * (`grouperLesCases`, D10 de 28-3.4).
   *
   * ⚠️ Elle gouverne les en-têtes, le rendu à plat, ET le balayage des ancres de l'effet
   * ci-dessous — qui n'a plus rien à chercher quand aucun bouton de saut n'est rendu. Deux
   * conditions recopiées ne donneraient pas « presque le même rendu » : elles donneraient un
   * DOM balayé pour rien à chaque changement de composition, sur la surface la plus longue du
   * produit.
   */
  const groupe = groupementAutorise && grouperLesCases(nbGroupables, groupes.length)

  const [ouverts, setOuverts] = useState<Record<string, boolean>>({})
  /**
   * ⚠️ **Les sections RÉELLEMENT ancrées, lues dans un effet et jamais pendant le rendu** (D7).
   * Un rendu qui interrogerait le DOM serait faux au premier passage et impur au sens de React.
   *
   * ⛔ **Le balayage est REJOUÉ, et un balayage UNIQUE était un défaut RÉEL** (revue adverse du
   * 2026-09-07, mesuré : `0` bouton de saut après l'arrivée des ancres). Les deux dépendances de
   * l'effet — l'ensemble des sections et le défaut d'ouverture — sont **constantes pour un
   * montage donné** : une case reste dans sa section qu'elle soit cochée ou non, et le second
   * terme est un littéral par call-site. L'effet ne tournait donc qu'**une fois**, et la version
   * d'origine de ce commentaire (« le premier rendu ne propose aucun saut, le second oui »)
   * décrivait un second passage qui n'existait pas.
   *
   * ⛔ Or les ancres naissent APRÈS ce balayage, et pas par accident : sur le territoire,
   * `ZoneDashboards` — le seul émetteur d'ancres de la page — est monté par
   * `dynamic({ ssr: false })`, donc au minimum un commit et un aller-retour réseau après le
   * chipset. Résultat mesuré : `ancrees` restait vide **pour toujours**, et AUCUN bouton de saut
   * n'était rendu sur toute la surface territoire. Échec parfaitement silencieux — c'est le
   * mécanisme que `deferred-work.md` classait déjà en `28-3.2-E`, « à traiter avec 28-3.4 ».
   *
   * ⚠️ **Des délais bornés, JAMAIS un `MutationObserver`** : le dépôt refuse nommément le second
   * observateur permanent sur une page de 26 000 px (`useCurrentSection`, D11), et la fenêtre où
   * les ancres apparaissent est justement le moment le plus chargé. La série s'**arrête** dès que
   * toutes les sections sont trouvées, et de toute façon après le dernier délai : le coût est
   * transitoire et plafonné, là où un observateur serait permanent.
   */
  const [ancrees, setAncrees] = useState<ReadonlySet<string>>(new Set())
  const clesGroupes = groupes.map((g) => g.cle).join('|')
  /**
   * **La RÉVISION de composition** — ce qui a changé dans ce que la page rend (28-3.4, revue
   * adverse du 2026-09-12). Même rôle que la `revision` que `TerritoirePageClient` passe déjà à
   * `SectionTOC`, et posée pour la même raison exactement : *sans elle, l'effet ne se rejouait
   * JAMAIS.*
   *
   * ⛔ **Sans elle, `ancrees` était GELÉ après la série de délais, et il mentait DANS LES DEUX
   * SENS** — les deux ont été reproduits par sonde :
   *
   * 1. **Une ancre qui DISPARAÎT laisse son bouton.** Décocher la dernière case d'une section
   *    retire son ancre du DOM (`listeEspeces` est le seul émetteur de l'ancre `liste`,
   *    `cartePointages` celui de `carte`) : le bouton « Aller à la section … » restait rendu et
   *    son clic ne faisait **rien** — l'affordance inerte que D7 existe pour interdire. En
   *    feuille, c'est pire : `onAvantSaut` referme d'abord le panneau, donc le visiteur perd la
   *    feuille ET n'obtient aucun défilement.
   * 2. **Une ancre qui ARRIVE tard n'est jamais vue.** Recocher une case dont la section n'avait
   *    aucune ancre est un geste NOMINAL du chipset, pas la pathologie d'une page lente que le
   *    plafond de la série assume (⚠️ ce plafond ne couvrait que le second cas, et la mesure de
   *    dépôt « 41,5 s en 3G » le fragilise déjà).
   *
   * ⚠️ Les CLÉS et non les libellés : un renommage admin ne change aucune ancre.
   */
  const revisionComposition = `${actifs.map((c) => c.key).join('|')}~${inactifs.length}`
  useEffect(() => {
    // ⛔ À plat, AUCUN bouton de saut n'est rendu (les en-têtes de groupe n'existent pas) :
    // balayer le DOM y serait un coût pur. La fiche espèce est dans ce cas en permanence.
    if (clesGroupes === '' || !groupe) return
    const cles = clesGroupes.split('|')
    let vivant = true
    let timer: ReturnType<typeof setTimeout> | null = null
    let prochain = 0

    /** Rend `true` quand plus rien ne peut être découvert — toutes les sections sont ancrées. */
    const balayer = (): boolean => {
      // ⚠️ UNE lecture du DOM par passe, jamais une par groupe : voir `sectionsAncrees`.
      const presentes = sectionsAncrees()
      const trouvees = cles.filter((c) => presentes.has(c))
      if (!vivant) return true
      // ⚠️ Même ensemble ⇒ MÊME référence : sans quoi chaque balayage re-rendrait le panneau.
      setAncrees((precedent) =>
        precedent.size === trouvees.length && trouvees.every((c) => precedent.has(c))
          ? precedent
          : new Set(trouvees),
      )
      return trouvees.length === cles.length
    }

    const planifier = () => {
      if (!vivant || prochain >= DELAIS_RE_BALAYAGE_MS.length) return
      const delai = DELAIS_RE_BALAYAGE_MS[prochain++]
      timer = setTimeout(() => {
        if (!balayer()) planifier()
      }, delai)
    }

    if (!balayer()) planifier()
    return () => {
      vivant = false
      if (timer !== null) clearTimeout(timer)
    }
    // ⚠️ Des CHAÎNES plutôt que `groupes`/`actifs` : les tableaux sont reconstruits à chaque
    // rendu, et l'effet re-balaierait alors la page en boucle.
    // ⛔ `groupesOuvertsParDefaut` a été RETIRÉ des dépendances le 2026-09-12 (revue adverse) :
    // le corps ne l'a jamais lu, alors que le commentaire affirmait des dépendances « exactes ».
    // Inoffensif aujourd'hui (c'est un littéral par call-site), mais c'était un piège armé — le
    // jour où un appelant le calcule, chaque bascule relançait une série complète de quatre
    // balayages, pour une valeur que le balayage ne consulte pas.
    // ⚠️ La relance sur `revisionComposition` n'est PAS coûteuse dans le cas nominal : le premier
    // balayage trouve tout, rend `true`, et AUCUN minuteur n'est planifié.
  }, [clesGroupes, groupe, revisionComposition])

  const nbActifs = actifs.length
  // Story `backlog-sommaire-17` (consensus 5) : le rang de chaque case cochée, par la MÊME fonction
  // que les pilules du sommaire et de la page (l'hôte la calcule sur la même liste) : une même
  // statistique, une même couleur.
  const rangs = rangsDuDegrade(actifs.map((a) => a.key))

  const rendreCase = (c: CaseChipset, active: boolean) =>
    active ? (
      <CaseActive
        key={c.key}
        cas={c}
        position={(rangs.get(c.key)?.index ?? -1) + 1}
        total={rangs.get(c.key)?.total ?? nbActifs}
        onRetirer={onRetirer}
      />
    ) : (
      <CaseInactive key={c.key} cas={c} onAfficher={onAfficher} />
    )

  const sauter = (cle: CleGroupe) => {
    onAvantSaut?.()
    sauterVersSection(cle)
  }

  return (
    <div data-testid="chipset-sections" data-groupe={groupe ? 'oui' : 'non'}>
      {/* ⛔ RANGÉE DE TÊTE — non groupée, et NON RENDUE si elle est vide (D2) : jamais une ligne
          sans case. Le cas vide est atteignable, il n'est pas théorique : `fiche.kpi` sort du
          chipset quand le bandeau est épinglé en en-tête.
          ⚠️ **Elle n'existe QU'EN MODE GROUPÉ** : séparer le KPI n'a de sens que si des groupes
          titrés le suivent. À plat (fiche espèce par son profil 7/4, ou tout tenant qui coupe le
          groupement), sa ligne à elle forçait la case 1 seule sur sa ligne — défaut vu le
          2026-10-14. Et la fondre dans la rangée plate EN TÊTE ne suffit pas : une case KPI
          décochée, ou placée plus loin par `?stats=`, y peindrait « 2, 1, 3 » ou une grise avant
          les colorées. À plat, le KPI est une case comme les autres, à son rang. */}
      {groupe && tete.length > 0 && (
        <div
          data-testid="chipset-tete"
          className="flex flex-wrap items-center gap-2 border-b border-black/5 pb-3"
        >
          {tete.map((c) => rendreCase(c, actifs.some((a) => a.key === c.key)))}
        </div>
      )}

      {/* ⛔ **À plat, l'ordre est celui d'AVANT le groupement, pas celui des sections** — défaut
          trouvé au gate visuel du 2026-09-07 (AC16), et par lui seul. Rendre ici
          `groupes.flatMap(…)` compilait, passait tous les tests de comptage, et affichait sur
          la fiche espèce les positions « 1, 3, 4, 7, 2, 5, 6, 8 » : des numéros en désordre
          apparent, sans le moindre en-tête pour expliquer le regroupement qui les ordonne.
          Là où le groupement ne s'applique pas, RIEN ne doit changer — c'est aussi ce qui
          garantit que les 18 suites E2E de la fiche gardent l'ordre qu'elles connaissent. */}
      {!groupe && (
        <div className="flex flex-wrap items-center gap-2">
          {actifs.map((a) => rendreCase(a, true))}
          {inactifs.map((i) => rendreCase(i, false))}
        </div>
      )}

      {groupe &&
        groupes.map((g) => {
          const regionId = `${idBase}-${g.cle}`
          const ouvert = ouverts[g.cle] ?? groupesOuvertsParDefaut
          return (
            <FilterGroupCollapsible
              key={g.cle}
              label={g.libelle}
              open={ouvert}
              onToggle={() => setOuverts((e) => ({ ...e, [g.cle]: !(e[g.cle] ?? groupesOuvertsParDefaut) }))}
              regionId={regionId}
              badge={{
                texte: `${g.nbActives}/${g.cases.length}`,
                annonce: `${g.nbActives} affiché${g.nbActives > 1 ? 's' : ''} sur ${g.cases.length}`,
              }}
              /* ⛔ Le saut est un contrôle DISTINCT de l'en-tête (D8), et il n'existe que si la
                 section a une ancre RÉELLE (D7). Sur la page de comparaison — deux chipsets,
                 ZÉRO `[data-section]`, mesuré — il disparaît sans qu'aucune règle de surface
                 n'ait été écrite. */
              apresTitre={
                ancrees.has(g.cle) ? (
                  <button
                    type="button"
                    onClick={() => sauter(g.cle)}
                    aria-label={`Aller à la section ${g.libelle}`}
                    data-testid="chipset-saut"
                    data-section-cible={g.cle}
                    /* Cible tactile ≥ 44 px (R4 de l'Epic). */
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-offset-1"
                  >
                    <CornerDownRight size={16} strokeWidth={2.5} color="var(--color-accent-ink-site)" aria-hidden="true" />
                  </button>
                ) : undefined
              }
            >
              {g.cases.map((c) => rendreCase(c, c.active))}
            </FilterGroupCollapsible>
          )
        })}

      {onToutEffacer && nbActifs > 0 && (
        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={onToutEffacer}
            /* ⚠️ Nom accessible DISTINCT de celui des filtres de la même page (AC14, WCAG
               2.4.6), et qui CONTIENT le libellé visible (WCAG 2.5.3) : « Tout effacer » nu
               existait déjà deux fois sur la page territoire. */
            aria-label="Tout effacer les statistiques"
            className="text-xs px-3 py-1 rounded-full text-white font-medium transition-all hover:shadow-lg shrink-0 bg-gradient-primary"
          >
            Tout effacer
          </button>
        </div>
      )}
    </div>
  )
}

/** Une case COCHÉE : son libellé, sa position dans la liste affichée, et sa croix de retrait. */
export function CaseActive({
  cas,
  position,
  total,
  onRetirer,
}: {
  cas: CaseChipset
  position: number
  total: number
  onRetirer: (key: string) => void
}) {
  return (
    <div
      data-testid="chipset-case-active"
      data-cle={cas.key}
      className="inline-flex items-center gap-1 backdrop-blur-sm border border-white/30 rounded-lg px-2 py-1 text-xs text-(--color-on-degrade)"
      /* Story `backlog-sommaire-17` (D17-6) : le fond de la pilule enfoncée de la même statistique
         (`fondDuRang`, jamais une formule recopiée), OPAQUE : avec l'ancienne opacité de 0,9 posée
         sur blanc, le texte tombait à 3,88:1 au thème par défaut ; opaque, 4,63:1. */
      style={{ background: fondDuRang({ index: position - 1, total }) }}
    >
      {/* ⚠️ **Le RANG SEUL est peint, le dénominateur vit dans l'annonce** — et ce n'est pas un
          raccourci : la pastille de groupe affiche déjà un ratio (« 2/5 » = deux affichés sur
          cinq). Une case qui aurait peint « 2/5 » pour dire « deuxième sur cinq affichées »
          plaçait DEUX ratios de sens différents à trois pixels l'un de l'autre, dans le même
          panneau. Défaut trouvé par la collision de deux assertions, avant tout gate visuel.
          Le dénominateur reste au contrat : il est dans l'équivalent `sr-only` ci-dessous. */}
      <span aria-hidden="true" className="tabular-nums opacity-80">
        {position}
      </span>
      <span className="font-medium">{cas.label}</span>
      <span className="sr-only">, position {position} sur {total}</span>
      <button
        type="button"
        onClick={() => onRetirer(cas.key)}
        /* ⚠️ Contrat ARIA verrouillé par `StatsToggle.a11y.test.tsx` (dont le repli sur
           « cette statistique » quand un tenant enregistre un libellé vide) et par 18 suites
           E2E qui cliquent ces cases par leur nom accessible. Il ne bouge pas. */
        aria-label={`Retirer ${cas.label || 'cette statistique'}`}
        className="ml-1 text-(--color-on-degrade)/80 hover:text-(--color-on-degrade) transition-colors"
      >
        <X size={12} aria-hidden="true" />
      </button>
    </div>
  )
}

/** Une case DÉCOCHÉE : un bouton qui l'affiche. */
export function CaseInactive({ cas, onAfficher }: { cas: CaseChipset; onAfficher: (key: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onAfficher(cas.key)}
      data-testid="chipset-case-inactive"
      data-cle={cas.key}
      /* ⚠️ « Afficher … » est le contrat des 18 suites E2E de la fiche. Le chipset territoire
         n'avait, lui, AUCUN nom accessible autre que son texte : l'aligner ne casse rien (aucun
         test ne le cible) et rend le bouton annonçable. */
      aria-label={`Afficher ${cas.label || 'cette statistique'}`}
      className="inline-flex items-center gap-1 border border-white/30 rounded-lg px-2 py-1 text-xs text-white transition-all hover:shadow-md hover:scale-105 shrink-0"
      /* Story backlog-admin-20 : fond OPAQUE au jeton des statistiques non affichées (gris par
         défaut dans `@theme`, réglable à /admin/couleurs). ⛔ Ni alpha ni `opacity` : l'ancien
         `opacity: 0.7` atténuait aussi le libellé blanc. Variable écrite en clair : Tailwind
         n'émet le défaut de `@theme` que s'il la trouve dans une source. */
      style={{ backgroundColor: 'var(--color-stat-inactive)' }}
    >
      {/* Story `backlog-sommaire-17` (D-S34) : le « + » de la pilule masquée, partout. Hors du nom
          accessible, qui reste « Afficher … ». */}
      <span aria-hidden="true">+</span>
      <span className="font-medium">{cas.label}</span>
    </button>
  )
}

/**
 * Icône du chipset, partagée par les **six** sites des deux call-sites (en-tête de carte,
 * déclencheur de feuille et en-tête de feuille, dans chacun des deux mondes).
 *
 * ⚠️ **Elle n'était consommée par AUCUN d'eux jusqu'au 2026-09-12** (revue adverse) : les deux
 * chipsets importaient `BarChart2` directement de `lucide-react`, si bien que changer cette
 * constante n'aurait changé aucune icône. Une source unique que personne ne lit est une
 * garantie apparente, donc pire qu'absente — c'est le mode d'échec que la story nomme
 * elle-même pour `TAB_BETA_FLAG` : une tautologie de câblage, muette quand elle se rompt.
 */
export const ICONE_CHIPSET = BarChart2

/**
 * Ce que le déclencheur de la feuille annonce — le chipset compte des visualisations
 * AFFICHÉES, jamais des filtres actifs.
 *
 * ⚠️ **Elle vit ICI, et surtout pas dans le chipset territoire.** L'y laisser aurait obligé
 * celui de la FICHE à importer celui du TERRITOIRE pour une chaîne de caractères — donc à
 * charger le module qui construit le singleton d'état territoire, très exactement l'isolation
 * (AD1/CS4) que la recopie des deux chipsets existe pour tenir. Une fonction pure partagée
 * appartient à la couche partagée.
 *
 * Pluriel `> 1` : la convention majoritaire du dépôt (`annonceFiltresActifs`).
 */
export function annonceStatsAffichees(nb: number): string {
  if (nb <= 0) return 'aucune statistique affichée'
  return `${nb} statistique${nb > 1 ? 's' : ''} affichée${nb > 1 ? 's' : ''}`
}
