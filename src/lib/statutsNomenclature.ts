// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Vocabulaire unique des statuts de conservation (story `backlog-statuts-s1`).
 *
 * **Ce que ce module est** : le seul endroit où l'on dit *ce qu'est* une ligne de statut —
 * son identité, sa portée, sa famille, la nature de son libellé. Les trois surfaces (carte
 * d'accueil, fiche espèce, fiche taxon) le consomment au lieu de re-décider chacune dans son
 * coin. Le lot C1/C2 a mesuré ce que coûte la re-décision : la règle de sélection Liste Rouge
 * a vécu en **trois exemplaires** divergents, et 111 espèces d'une base réelle voyaient la pilule de
 * leur card contredire le badge de leur propre fiche — toujours en minorant la menace.
 *
 * **Ce que ce module n'est PAS** :
 * - ⛔ **Pas une table de traduction.** Aucune correspondance `{valeur connue → autre valeur}`
 *   (AC5). Ce module *normalise* (une règle, applicable à une valeur jamais vue) ; il ne
 *   *traduit* pas (un dictionnaire, muet sur ce qu'il ne connaît pas). Une normalisation n'a
 *   rien appris, donc n'a rien à désapprendre le jour où l'amont corrige sa casse ou qu'une
 *   base belge nomme ses familles autrement. La **seule** exception tolérée est
 *   l'accentuation, et elle est bornée mécaniquement (voir {@link EXCEPTIONS_ACCENTUATION_FAMILLE}).
 * - ⛔ **Pas un dictionnaire `code → libellé`** (AC9). Déjà faux sur la donnée : `EX` porte
 *   **deux** libellés en base (`Eteint` / `Eteinte au niveau mondial`) et `NT` aussi
 *   (`Quasi menacé` 1 276 taxons / `Quasi menacée` 1 001) — parce que le libellé est
 *   contextuel à la Liste Rouge de rattachement. Le libellé se lit **sur la ligne**.
 * - ⛔ **Pas la gravité UICN.** Elle appartient à `especeStatuts.ts` (`lrSeverityRank`, story
 *   C1) et ce module **n'en dépend pas** (sens unique : `especeStatuts` → ici, jamais
 *   l'inverse). La redéfinir ici en ferait un quatrième exemplaire — garde dans
 *   `statutsNomenclature.test.ts`.
 *
 * **Pureté** : aucun import de `pool`, aucun accès réseau — consommable par un Client
 * Component. Même discipline que `betaFlags.ts` (vs `betaFeatures.ts`), `shareConfig.ts` et
 * `layersConfig.ts`.
 *
 * Faits mesurés sur une base réelle le **2026-08-05** (rejouables :
 * `scripts/spike_statuts_inventaire.ts`, `scripts/golden_statuts_s1_familles.ts`).
 */

// ---------------------------------------------------------------------------
// Identité d'une ligne de statut
// ---------------------------------------------------------------------------

/**
 * Projection d'une ligne de `taxonomie.v_bdc_status`. **Tous les champs sont optionnels** :
 * les surfaces n'en remontent jamais les mêmes (la pilule de carte n'a que le code, la fiche
 * a le libellé et la citation). Structurellement compatible avec `EspeceStatutBdc` et
 * `LigneLrCandidate`.
 */
export interface LigneStatut {
  cd_type_statut?: string | null
  code_statut?: string | null
  label_statut?: string | null
  cd_sig?: string | null
  rq_statut?: string | null
  cd_doc?: string | number | null
  lb_type_statut?: string | null
  regroupement_type?: string | null
  full_citation?: string | null
  /**
   * URL du document source. Story `backlog-statuts-s3` (additif).
   *
   * ⚠️ **Absente sur des familles ENTIÈRES, et c'est la donnée qui le veut** : mesuré sur
   * une base réelle le 2026-08-05, `ZNIEFF` n'a **aucune** source (0 `doc_url` et 0 URL dans
   * `full_citation` sur 6 247 lignes), et 324 lignes de `Liste rouge` non plus. `LRE` et
   * `LRM` n'ont pas de `doc_url` mais portent leur URL dans la citation. Un consommateur qui
   * suppose ce champ renseigné affichera un lien mort ou masquera une famille entière.
   */
  doc_url?: string | null
  /**
   * Niveau administratif de l'emprise (`Région`, `Ancienne région`, `Département`,
   * `Territoire`, `État`). Story `backlog-statuts-s3` (additif).
   *
   * ⚠️ **C'est ce qui distingue les deux Listes rouges régionales d'une base de Picardie** (`INSEER32` =
   * « Région », `INSEER22` = « Ancienne région »), et **901 taxons portent les deux**. C'est
   * une valeur de la BASE : la lire est le seul moyen honnête de qualifier une portée
   * régionale sans écrire la table de traduction `cd_sig → nom de région` qu'AC5 interdit.
   */
  niveau_admin?: string | null
}

/**
 * Les **quatre** champs qui identifient une ligne de statut.
 *
 * ⚠️ **Le modèle à deux champs `(cd_type_statut, cd_sig)` est FAUX** — il écrase des vérités
 * simultanées. Cas canonique mesuré, *Anas crecca* (`cd_ref` 1958), trois statuts nationaux
 * tous vrais, avec **deux millésimes différents dans la même portée** :
 *
 * | `rq_statut`     | `code_statut` | `cd_doc` | millésime |
 * |-----------------|---------------|----------|-----------|
 * | `D1 - Nicheur`  | `VU`          | 165208   | 2016      |
 * | `Hivernant`     | `LC`          | 31343    | 2011      |
 * | `d - Visiteur`  | `NA`          | 31343    | 2011      |
 *
 * C'est pourquoi `cd_doc` fait partie de l'**identité**, pas seulement de l'attribution :
 * sans lui, deux évaluations d'années différentes se confondent.
 *
 * Collisions mesurées avec ce quadruplet : **0** sur 7 316 lignes LRE et 11 890 LRN,
 * 2 sur 18 692 LRM, 3 sur 5 315 LRR.
 *
 * ⚠️ **`rq_statut` est POLYSÉMIQUE** — populations pour LRN/LRR (`D1 - Nicheur`, `Hivernant`,
 * mais aussi `a`, `b`, `/` opaques), **critères UICN** pour LRE (`B2ab(iii)`, `A2c`,
 * `C2a(i)`). Le sens du champ dépend du référentiel : c'est du texte libre qui participe à
 * l'identité, jamais une dimension propre sur laquelle filtrer ou grouper.
 */
export const CHAMPS_IDENTITE_LIGNE = [
  'cd_type_statut',
  'cd_sig',
  'rq_statut',
  'cd_doc',
] as const satisfies ReadonlyArray<keyof LigneStatut>

/**
 * Séparateur des segments de {@link cleLigneStatut}.
 *
 * ⚠️ **`U+0000`, écrit en échappement et jamais en littéral** — c'est le seul caractère qu'un
 * `varchar` PostgreSQL ne peut pas contenir. Tout autre séparateur (`|`, `:`, `-`) apparaît
 * légitimement dans un `rq_statut` (`'D1 - Nicheur'`) et fabriquerait une collision entre deux
 * lignes distinctes — silencieusement, puisqu'une clé qui collisionne ne lève rien : elle fond
 * deux statuts vrais en un seul. La forme échappée est obligatoire : un NUL littéral dans le
 * source est **invisible à la relecture** et à la revue de diff.
 */
export const SEPARATEUR_CLE = '\u0000'

/**
 * Marqueur de PRÉSENCE d'un segment de {@link cleLigneStatut}.
 *
 * ⚠️ **Sans lui, `null` et `''` produisaient le même segment** — une ligne dont le `rq_statut`
 * est absent et une ligne dont il est vide partageaient une identité, alors qu'elles portent
 * des codes différents (relevé en revue adverse de S1, différé « à trancher avec S2 » ; la
 * story mesure elle-même 2 collisions sur 18 692 LRM et 3 sur 5 315 LRR). Le coût est différé
 * mais réel : le premier `Map`/`Set` keyé sur cette clé perd un statut vrai, **en silence** —
 * une clé qui collisionne ne lève rien, elle fond deux vérités en une.
 *
 * Un préfixe fixe suffit : `null` ⇒ segment `''`, `''` ⇒ segment `'.'`, `'LRN'` ⇒ `'.LRN'`.
 * Injectif, et toujours dépourvu des chaînes `'null'`/`'undefined'` qui collisionneraient avec
 * une valeur textuelle littérale.
 */
const MARQUEUR_PRESENCE = '.'

/**
 * Clé d'identité d'une ligne de statut — le quadruplet de {@link CHAMPS_IDENTITE_LIGNE}.
 *
 * ⚠️ **C'est l'identité d'AFFICHAGE, à quatre champs — PAS l'identité de FILTRE**, qui n'en a
 * que trois ({@link cleStatutFiltrable}). `rq_statut` et `cd_doc` distinguent deux évaluations
 * simultanées d'une même portée ; ils n'ont rien à faire dans un contrat d'URL partageable
 * (`rq_statut` est du texte libre non validable — voir {@link StatutFiltrable}).
 */
export function cleLigneStatut(ligne: LigneStatut): string {
  return CHAMPS_IDENTITE_LIGNE.map((champ) => {
    const v = ligne[champ]
    return v === null || v === undefined ? '' : MARQUEUR_PRESENCE + String(v)
  }).join(SEPARATEUR_CLE)
}

// ---------------------------------------------------------------------------
// Portée d'une Liste Rouge
// ---------------------------------------------------------------------------

/**
 * Portées de Liste Rouge. **Nommées, jamais énumérées depuis un tenant** : l'*existence* d'une
 * portée se découvre par `SELECT DISTINCT` sur la base (une base de Picardie en porte deux régionales —
 * Hauts-de-France courante `INSEER32` + Picardie ex-région `INSEER22` ; une base belge
 * remplirait `cd_iso3166_1 = 'BE'` dans le même moule). Ce sont l'**ordre** et les **libellés**
 * qui sont du code.
 */
export const PORTEES_LR = [
  'regionale-courante',
  'regionale-autre',
  'nationale',
  'europeenne',
  'mondiale',
  'inconnue',
] as const

export type PorteeLr = (typeof PORTEES_LR)[number]

/**
 * Libellés d'affichage des portées. ⚠️ Ce sont des libellés **de code**, pas une traduction de
 * valeurs de base : ils nomment un concept (`'europeenne'`) que le module a lui-même défini.
 * AC5 vise les valeurs *venues de la donnée*, pas le vocabulaire interne.
 */
export const LIBELLE_PORTEE: Record<PorteeLr, string> = {
  'regionale-courante': 'Régionale',
  'regionale-autre': 'Régionale (autre région)',
  nationale: 'Nationale',
  europeenne: 'Européenne',
  mondiale: 'Mondiale',
  inconnue: 'Portée non identifiée',
}

/**
 * Libellé d'une portée, **neutralisé quand la région de référence n'est pas connue**.
 *
 * ⚠️ **Sans région de référence, `porteeLr` classe TOUTE LRR en `'regionale-autre'`** — non pas
 * parce qu'elle est étrangère, mais parce qu'on ignore laquelle est celle du tenant. Afficher
 * « Régionale (autre région) » sur la Liste rouge du tenant lui-même serait une affirmation
 * **fausse produite par une absence** d'information : la classe de mensonge la plus difficile à
 * repérer, puisque l'écran reste plausible.
 *
 * ⚠️ **EXTRAIT de `libelleStatutFiltrable` (S2), pas recopié** (story `backlog-statuts-s5`) : la
 * pilule de carte pose exactement la même question, et une seconde réponse divergerait — la
 * figure que C2 a mesurée à 111 espèces. Les deux appellent désormais cette fonction.
 */
export function libellePorteeNeutre(
  portee: PorteeLr,
  regionRef: readonly string[] = []
): string {
  if (portee === 'regionale-autre' && regionRef.length === 0) {
    return LIBELLE_PORTEE['regionale-courante']
  }
  return LIBELLE_PORTEE[portee]
}

/**
 * Phrase par défaut de la ligne « ce que la pastille montre » posée au-dessus de la liste
 * d'espèces (story `backlog-statuts-s5`, AC5).
 *
 * ⚠️ **Elle nomme une RÈGLE, pas une liste — et c'est un constat de terrain, pas une prudence.**
 * Mesuré sur une base réelle le 2026-08-05 : la portée de la ligne retenue est nationale pour 59,2 % des
 * cards, mais européenne pour 30,3 %, régionale pour 7,3 % et mondiale pour 3,2 %. Tant qu'aucune
 * préférence n'est résolue (S6, `portee_preferee`), la portée est **élue par espèce** : une ligne
 * qui nommerait « Liste rouge nationale » serait fausse pour **915 cards sur 2 245**.
 *
 * ⚠️ **L'ordre des portées énoncées ici EST celui de {@link PRIORITE_SELECTION_PORTEE}** — c'est
 * la seule chose qui rend la phrase vraie. Réordonner la table sans corriger la phrase ne casse
 * rien de visible : la garde de `src/lib/__tests__/piluleStatutCarte.s5.test.ts` est ce qui rougit
 * (« la phrase par défaut énonce les portées dans l'ordre de PRIORITE_SELECTION_PORTEE »).
 * ⛔ Ce pointeur a désigné `statutsNomenclature.test.ts`, qui ne porte PAS cette assertion.
 * Envoyer chercher une garde là où elle n'est pas est pire que ne rien écrire : c'est le motif
 * « commentaire de parité = assertion non exécutable » qu'INV-007 documente lui-même.
 * ⚠️ Cette garde ne voit PAS l'inversion des DEUX portées régionales entre elles : privées de
 * leur parenthèse, `regionale-courante` et `regionale-autre` donnent le même mot « régionale ».
 */
/**
 * L'énumération du repli, **par GROUPE de mots** et dans l'ordre de
 * {@link PRIORITE_SELECTION_PORTEE}. Trois faits y sont encodés, et aucun n'est cosmétique :
 *  - les DEUX portées régionales partagent le mot « régionale » (privées de leur parenthèse,
 *    elles sont indiscernables — la garde S5 le dit déjà) ;
 *  - `europeenne` et `mondiale` sont à ÉGALITÉ dans la priorité de sélection, d'où le « ou »
 *    qui les joint, et non un « puis » ;
 *  - c'est de cette table que dérive {@link ORDRE_REPLI_PORTEES}, pour que la phrase ne puisse
 *    pas énoncer un ordre que la sélection n'applique pas.
 */
const GROUPES_REPLI: ReadonlyArray<{
  /** Membres du groupe, joints par « ou » : ils sont EX AEQUO dans la priorité de sélection. */
  membres: ReadonlyArray<{ portee: PorteeLr; mot: string }>
  /**
   * Ce groupe peut-il perdre un membre quand il est déjà nommé comme préféré ? `false` pour
   * les régionales : elles sont DEUX à porter le même mot, en retirer une le retirerait.
   */
  soustractible: boolean
}> = [
  { membres: [{ portee: 'nationale', mot: 'nationale' }], soustractible: true },
  { membres: [{ portee: 'regionale-courante', mot: 'régionale' }], soustractible: false },
  {
    membres: [
      { portee: 'europeenne', mot: 'européenne' },
      { portee: 'mondiale', mot: 'mondiale' },
    ],
    soustractible: true,
  },
]

/**
 * L'énumération du repli, **privée de la portée déjà nommée comme préférée**.
 *
 * ⚠️ **Sans cette soustraction, la phrase se répétait** : « Liste rouge mondiale en priorité ;
 * sinon nationale, puis régionale, puis européenne **ou mondiale** » — le repli réénonçait la
 * liste dont l'absence le déclenche, et « nationale en priorité ; sinon nationale, … » était
 * franchement faux. Relevé en revue adverse de S6 ; le test livré gravait le défaut en
 * assertant les deux moitiés séparément.
 *
 * ⚠️ **Une portée RÉGIONALE ne se soustrait PAS**, et c'est le seul cas subtil : la base mesurée porte
 * deux Listes rouges régionales. Préférer l'une laisse l'autre dans le repli — retirer le mot
 * « régionale » affirmerait qu'aucune liste régionale ne peut plus être servie, ce qui est
 * faux pour 2 648 taxons.
 */
function enumerationRepli(exclue: PorteeLr | null = null): string {
  const groupes = GROUPES_REPLI.map((g) =>
    g.soustractible ? g.membres.filter((m) => m.portee !== exclue) : g.membres
  )
    .filter((membres) => membres.length > 0)
    // ⚠️ « ou » DANS un groupe (ex aequo), « puis » ENTRE les groupes (ordre strict). Tout
    // mélanger donnerait « nationale, puis régionale ou européenne », qui affirme une égalité
    // que la sélection n'applique pas.
    .map((membres) => membres.map((m) => m.mot).join(' ou '))
  return groupes.join(', puis ')
}

export const ORDRE_REPLI_PORTEES = enumerationRepli()

export const PHRASE_PORTEE_SERVIE_DEFAUT = `Liste rouge : ${ORDRE_REPLI_PORTEES}, dans cet ordre.`

/**
 * Ce que la pastille des cards montre, dit **une fois** au-dessus de la liste (AC5).
 *
 * `porteePreferee` = la portée **résolue** que S6 fournira. `null` (défaut, et le seul cas
 * atteignable aujourd'hui) ⇒ la règle. ⚠️ **Paramètre, jamais une lecture de config ici** : ce
 * module est pur et sans `pool`, et S6 n'a qu'à câbler son résolveur — il n'aura rien à réécrire.
 *
 * ⚠️ **`'inconnue'` et `'regionale-autre'` ne repartent PLUS sur la phrase par défaut, et c'est
 * une correction de revue adverse, pas un raffinement.** Cette phrase-là affirme « nationale,
 * puis régionale, … **dans cet ordre** » : elle décrit la règle **d'avant** le réglage. Or la
 * préférence, elle, est bel et bien appliquée (`lrPriority` la met au rang `-1`) quelle que
 * soit sa portée. La servir sur ces deux valeurs faisait donc dire à l'en-tête l'inverse de ce
 * que les pastilles en dessous appliquent — et pas dans un cas d'école : mesuré sur une base réelle le
 * 2026-08-05, `region_ref` y vaut `null` (l'état par DÉFAUT du produit), donc les DEUX Listes
 * rouges régionales tombent dans `'regionale-autre'` ; préférer une LRR — le cas d'usage n°1 du
 * réglage — atterrissait exactement là. Et `'inconnue'` est le bucket d'une `LRW` wallonne,
 * c'est-à-dire la cible franco-belge pour laquelle (b) existe.
 *
 * ⚠️ **`'regionale-autre'` se dit « régionale », jamais « régionale (autre région) »** : ici on
 * nomme une POLITIQUE d'affichage, pas une ligne de statut. La parenthèse de {@link
 * LIBELLE_PORTEE} qualifie une évaluation précise ; dans une phrase de politique elle
 * affirmerait que l'observatoire privilégie la liste d'une région qui n'est pas la sienne —
 * une affirmation fausse produite par une absence (même doctrine que {@link libellePorteeNeutre}).
 * `'inconnue'`, elle, ne se nomme pas du tout : la phrase dit qu'une liste est privilégiée sans
 * prétendre savoir laquelle.
 */
export function libellePorteeServie(porteePreferee: PorteeLr | null = null): string {
  if (porteePreferee === null) return PHRASE_PORTEE_SERVIE_DEFAUT
  // ⚠️ **La phrase dit la préférence ET le repli — décision D3 de S6, prise sur mesure.**
  // La première forme livrée par S5 disait « Liste rouge mondiale. » tout court. Mesuré sur
  // une base réelle le 2026-08-05 : quelle que soit la liste préférée, **35 % à 82 %** des cards à
  // statut ne la portent pas (1 509 sur 2 415 pour la mondiale, soit 62,5 %) et affichent donc
  // le code d'une AUTRE liste. Nommer la seule préférence rendait la ligne d'en-tête fausse
  // pour la majorité des pastilles qu'elle prétend expliquer — exactement le défaut qu'AC5 de
  // S5 existait pour éviter, réintroduit par la couture prévue pour le corriger.
  // ⚠️ Le repli est SOUSTRAIT de la portée déjà nommée (`enumerationRepli`) : sans ça la
  // phrase se répétait — « mondiale en priorité ; sinon … européenne ou mondiale ».
  const repli = enumerationRepli(porteePreferee)
  if (porteePreferee === 'inconnue') {
    return `Liste rouge : celle que cet observatoire privilégie en priorité ; sinon ${repli}.`
  }
  const mot =
    porteePreferee === 'regionale-autre'
      ? LIBELLE_PORTEE['regionale-courante']
      : LIBELLE_PORTEE[porteePreferee]
  return `Liste rouge ${mot.toLocaleLowerCase('fr-FR')} en priorité ; sinon ${repli}.`
}

/**
 * Portée d'une **clé de liste** {@link cleListeLr} (`'LRR|INSEER32'` → `'regionale-courante'`
 * si c'est la région du tenant). `null` si la clé n'en est pas une.
 *
 * ⚠️ **Distinct de {@link porteeDeCleStatut}**, qui prend une clé de FILTRE à trois segments :
 * ce sont deux vocabulaires voisins que le même séparateur rend confondables. Celui-ci sert la
 * ligne d'en-tête de S6 — dire « Liste rouge mondiale en priorité » suppose de savoir de
 * quelle portée relève la liste préférée du tenant, sans jamais coder son `cd_sig` en dur.
 */
export function porteeDeCleListeLr(
  cle: string | null | undefined,
  region: readonly string[] | ReadonlySet<string> = []
): PorteeLr | null {
  const l = parseCleListeLr(cle)
  return l === null ? null : porteeLr(l, region)
}

/**
 * Ordre d'**AFFICHAGE** d'une liste de statuts : du plus local au plus global, la lecture
 * naturelle d'un observatoire de territoire. Consommé par S2/S3/S4.
 *
 * ⚠️ **DISTINCT de {@link PRIORITE_SELECTION_PORTEE}, et c'est voulu** : ce sont deux
 * questions différentes. Ici : « dans quel ordre lire la liste complète ? ». Là-bas :
 * « laquelle représente le mieux l'espèce quand on n'en montre qu'une ? ». Les fusionner
 * réordonnerait soit le tableau, soit le badge — dans les deux cas en silence.
 */
export const ORDRE_PORTEES: Record<PorteeLr, number> = {
  'regionale-courante': 0,
  'regionale-autre': 1,
  nationale: 2,
  europeenne: 3,
  mondiale: 4,
  inconnue: 5,
}

/**
 * Priorité de **SÉLECTION** — quelle portée représente l'espèce quand on n'affiche qu'un seul
 * badge. Reproduit à l'identique le comportement de `classifyStatuts` d'avant S1 : une
 * évaluation nationale prime sur une régionale, qui prime sur les supranationales.
 *
 * ⚠️ **`europeenne` et `mondiale` sont à ÉGALITÉ — délibérément, et ce n'est pas un oubli.**
 * AC3 demandait de sortir LRE et LRM du bucket fourre-tout `reste = 3`, ce que fait cette
 * table (plus aucun rang par défaut : chaque portée est nommée, et `inconnue` part désormais
 * *derrière*). Mais les **départager** changerait un badge affiché, et la story impose « zéro
 * changement visible ». Mesuré sur une base réelle le 2026-08-05 : **4 taxons observés** portent LRE
 * et LRM divergents sans aucune LRN ni LRR — `LRE=LC | LRM=NT` (cd_ref 2462),
 * `LRE=EN | LRM=LC` (3081), `LRE=NT | LRM=VU` (12336), `LRE=LC | LRM=DD` (239529). Mettre
 * LRE devant LRM **minore** 2462 et 12336 ; l'inverse minore 3081 (EN → LC). À égalité, le
 * tie-break par gravité de `classifyStatuts` retient le plus grave — le seul des trois ordres
 * qui ne minore **jamais**. C'est exactement la classe de mensonge que C1 et C2 existent pour
 * tuer, remontée d'un cran : une hiérarchie de portée qui *rassure*.
 *
 * ⛔ **Ne pas « finir le travail » en donnant à `mondiale` un rang propre** sans rejouer les
 * 4 cas. Ils sont figés dans `classifyStatuts.caracterisation.test.ts`.
 *
 * ⚠️ **`inconnue` est à ÉGALITÉ avec `europeenne`/`mondiale`, et c'est le MÊME raisonnement.**
 * S1 avait d'abord placé `inconnue` *derrière* (rang 4), au motif qu'une « Liste rouge OSPAR »
 * ne doit pas battre une LRM officielle par gravité. Revue adverse du 2026-08-05 : le cas
 * **symétrique** n'avait pas été regardé, et il minore. `isLR` (`especeStatuts.ts`) admet
 * **tout** `cd_type_statut` en `LR%` — pas seulement les quatre que `porteeLr` sait nommer.
 * Une Liste Rouge wallonne `LRW = EN` face à une `LRM = LC` sortait donc **`LC`** : la portée
 * tranchait avant que la gravité ne soit consultée. C'est exactement la classe de mensonge que
 * C1 et C2 existent pour tuer, et le no-op n'était mesuré que sur une base réelle — dont les quatre
 * types sont précisément les quatre nommés, ce qui rendait la mesure **structurellement
 * incapable** de voir le cas. Cibles réelles : AuRA, le territoire franco-belge
 * d'Epic 20.
 *
 * ⇒ À égalité, le tie-break par gravité de `classifyStatuts` retient le plus grave — le seul
 * ordre qui ne minore **jamais**, exactement l'argument qui tient déjà `europeenne`/`mondiale`.
 * La portée reste **nommée et ordonnée à l'affichage** ({@link ORDRE_PORTEES}) : c'est le grief
 * réel d'AC3 (le *silence*), pas le rang de sélection.
 *
 * ⛔ **Ne pas re-séparer `inconnue` sans traiter le cas où la liste locale est PLUS grave.**
 * Figé par `classifyStatuts.caracterisation.test.ts` (les deux sens).
 */
export const PRIORITE_SELECTION_PORTEE: Record<PorteeLr, number> = {
  nationale: 0,
  'regionale-courante': 1,
  'regionale-autre': 2,
  europeenne: 3,
  mondiale: 3,
  inconnue: 3,
}

/** Codes `cd_sig` supranationaux de BDC-Statuts. */
const CD_SIG_EUROPE = 'EUROPE'
const CD_SIG_MONDE = 'WORLD'

/**
 * Marque les `Set` sortis de {@link normaliserRegionRef}.
 *
 * ⚠️ **Sans ce registre, la branche `Set` d'{@link estSigRegionCourante} rendait le verdict
 * INVERSE du tableau équivalent** : `estSigRegionCourante('INSEER32', ['inseer32'])` valait
 * `true` (le tableau passe par la normalisation) et `estSigRegionCourante('INSEER32', new
 * Set(['inseer32']))` valait `false` (le `Set` était cru sur parole). Rien dans le type
 * `ReadonlySet<string>` ne distingue les deux. Un appelant de S2–S7 écrivant le geste naturel
 * `new Set(regionRef)` rétrogradait **toutes** les LRR et ZDET du tenant en silence : aucune
 * erreur, badges plausibles, sélection fausse — la signature exacte de la divergence C2
 * (revue adverse du 2026-08-05). Un `Set` non marqué est donc normalisé à son tour
 * (correction avant vitesse) ; seul le chemin marqué garde le O(1) sans copie.
 */
const SETS_NORMALISES = new WeakSet<ReadonlySet<string>>()

/**
 * Région de référence du tenant, pré-normalisée en majuscules pour un test d'appartenance
 * O(1). À construire **une fois** par lot de statuts — `classifyStatuts` classe jusqu'à
 * quelques dizaines de lignes par espèce et le fait pour chaque espèce d'un catalogue de
 * ~9 500 : reconstruire le `Set` à chaque ligne se paierait.
 */
export function normaliserRegionRef(regionRef: readonly string[] = []): ReadonlySet<string> {
  const set = new Set(regionRef.map((c) => c.trim().toUpperCase()))
  SETS_NORMALISES.add(set)
  return set
}

/**
 * Ce `cd_sig` relève-t-il de la région de référence du tenant ? Matching **exact**, insensible
 * à la casse. `cd_sig` vide ou région vide ⇒ `false` (défaut **neutre** : jamais Picardie par
 * défaut, story prep-postepic10-7).
 *
 * ⚠️ **Passage obligé — LRR et ZDET posent la MÊME question et doivent y répondre pareil.**
 * Elles vivaient dans deux fonctions distinctes de `especeStatuts.ts` ; S1 en fait deux
 * appelants d'un seul prédicat. Un second exemplaire ici rejouerait, un cran plus bas,
 * exactement la divergence que C2 a mesurée (111 espèces).
 *
 * ⚠️ Le matching est **exact** et non `LIKE '%…%'` : l'ancien `isPicardieRegional`
 * (`cd_sig LIKE '%PIC%'`) était du **code mort** sur des données réelles, où le
 * `cd_sig` vaut `INSEER22` — il ne matchait jamais, en silence.
 */
export function estSigRegionCourante(
  cdSig: string | null | undefined,
  region: readonly string[] | ReadonlySet<string> = []
): boolean {
  const sig = (cdSig ?? '').trim().toUpperCase()
  if (sig === '') return false
  const set =
    region instanceof Set
      ? SETS_NORMALISES.has(region)
        ? region
        : normaliserRegionRef([...region])
      : normaliserRegionRef(region as readonly string[])
  return set.has(sig)
}

/**
 * Portée d'une ligne de Liste Rouge, déduite de `cd_type_statut` puis de `cd_sig`.
 *
 * `region` = codes `cd_sig` de la région de référence du tenant (`admin_config['region_ref']`),
 * en tableau **ou** déjà normalisés par {@link normaliserRegionRef}. Vide ⇒ aucune LRR n'est
 * « courante » (défaut **neutre**, jamais Picardie par défaut — story prep-postepic10-7).
 *
 * ⚠️ **`LRE`/`LRM` sont reconnues par leur `cd_type_statut` d'abord, `cd_sig` ensuite** : une
 * base qui ne remplirait pas `cd_sig` garderait une portée juste. L'inverse (déduire de
 * `cd_sig` seul) renverrait `inconnue` sur une LRE sans `cd_sig`, la ferait passer derrière
 * une LRM, et minorerait un badge sans rien casser de visible.
 *
 * ⚠️ **Les DEUX passes sont séparées, et l'ordre importe.** La première forme livrée testait
 * `type === 'LRE' || sig === EUROPE` **puis** `type === 'LRM' || sig === WORLD` : pour `LRE`
 * le type gagnait, pour `LRM` c'est le `cd_sig` qui gagnait — une ligne `LRM` + `cd_sig
 * 'EUROPE'` sortait en `'europeenne'`, exactement ce que le paragraphe ci-dessus déclare
 * impossible (revue adverse du 2026-08-05). No-op sur la *sélection* (les deux rangs sont
 * égaux) mais pas sur l'*affichage* : `LIBELLE_PORTEE` et `ORDRE_PORTEES` divergeaient déjà,
 * et S2–S4 les consomment. Ne pas re-fusionner les deux passes en un seul bloc de `||`.
 *
 * ⚠️ **`trim()` sur les deux champs** : les colonnes `bpchar` de GeoNature padent à droite, et
 * un `'LRN '` non trimé retombait en `'inconnue'`. Toutes les autres fonctions du module
 * trimment ; ces deux-là ne le faisaient pas, et ce sont précisément celles dont la sortie
 * pilote la sélection du badge.
 */
export function porteeLr(
  ligne: LigneStatut,
  region: readonly string[] | ReadonlySet<string> = []
): PorteeLr {
  const type = (ligne.cd_type_statut ?? '').trim().toUpperCase()
  const sig = (ligne.cd_sig ?? '').trim().toUpperCase()

  // Passe 1 — le `cd_type_statut` fait foi.
  if (type === 'LRN') return 'nationale'
  if (type.startsWith('LRR')) {
    return estSigRegionCourante(sig, region) ? 'regionale-courante' : 'regionale-autre'
  }
  if (type === 'LRE') return 'europeenne'
  if (type === 'LRM') return 'mondiale'

  // Passe 2 — repli sur le `cd_sig`, pour les bases qui ne typent pas leurs supranationales.
  if (sig === CD_SIG_EUROPE) return 'europeenne'
  if (sig === CD_SIG_MONDE) return 'mondiale'
  return 'inconnue'
}

// ---------------------------------------------------------------------------
// Identité de FILTRE d'un statut (story `backlog-statuts-s2`)
// ---------------------------------------------------------------------------

/**
 * Ce qu'un statut expose comme **dimension filtrable** — trois champs, jamais quatre.
 *
 * ⚠️ **Filtrer ≠ afficher.** L'identité d'AFFICHAGE est le quadruplet
 * {@link CHAMPS_IDENTITE_LIGNE} ; l'identité de FILTRE s'arrête ici. `rq_statut` et `cd_doc`
 * **restent des colonnes d'affichage** :
 *
 * - `rq_statut` est du **texte libre, non normalisé et polysémique** (populations
 *   `'D1 - Nicheur'` côté LRN/LRR, critères UICN `'B2ab(iii)'` côté LRE — voir
 *   {@link CHAMPS_IDENTITE_LIGNE}). Le mettre dans une clé de cross-filter, c'est le mettre
 *   dans une **URL de partage**, donc dans un contrat de compatibilité — sur un champ qu'aucune
 *   énumération ne permet de valider. Le jour où un import écrit `'d - visiteur'` en
 *   minuscules, les liens partagés ne renvoient pas d'erreur : ils renvoient **zéro espèce**,
 *   en silence.
 * - `cd_doc` est un millésime : il départage deux évaluations, il ne décrit pas ce que
 *   l'utilisateur croit filtrer.
 *
 * `cd_type_statut` / `cd_sig` à `null` = **champ non contraint** (« toutes portées »), pas
 * « portée vide » — voir {@link statutFiltrableMatch}.
 */
export interface StatutFiltrable {
  cd_type_statut: string | null
  cd_sig: string | null
  categorie: string
}

/**
 * Ce que le même statut expose à l'**affichage** : tout ce qui est filtrable, **plus** ce qui
 * ne l'est pas.
 *
 * ⚠️ **La direction de l'extension PORTE la règle** : ce qu'on filtre est un sous-ensemble de
 * ce qu'on affiche, dit par le compilateur et non par un commentaire. Un commentaire ne
 * survit pas à six mois de stories ; un `extends` si.
 */
export interface StatutAffichable extends StatutFiltrable {
  rq_statut: string | null
  cd_doc: string | null
  /** Millésime lisible, extrait de `full_citation` (renseignée à 100 %). */
  millesime: string | null
}

/**
 * Les champs sur lesquels un filtre de statut a le droit de porter.
 *
 * ⚠️ **Union FERMÉE, et c'est tout l'intérêt** : y ajouter `'rq_statut'` ne compile plus
 * (`satisfies ReadonlyArray<keyof StatutFiltrable>`). La garde n'est pas une remarque de revue
 * que six mois plus tard personne ne se rappelle avoir faite — c'est une erreur de build.
 */
export type StatutAxe = 'cd_type_statut' | 'cd_sig' | 'categorie'

export const STATUT_AXES = [
  'cd_type_statut',
  'cd_sig',
  'categorie',
] as const satisfies ReadonlyArray<StatutAxe & keyof StatutFiltrable>

/**
 * Séparateur de la clé de FILTRE. `'|'` et non le `U+0000` de {@link SEPARATEUR_CLE} : cette
 * clé-ci voyage dans une **URL de partage**, où un NUL est au mieux illisible et au pire filtré
 * par un intermédiaire. Chaque segment est `encodeURIComponent`-é — qui échappe précisément le
 * `'|'` (`%7C`) —, donc l'encodage reste **injectif** même si un référentiel livrait un `cd_sig`
 * exotique. Les codes BDC (`'LRN'`, `'TERFXFR'`, `'CR*'`) traversent inchangés : lisibles à
 * l'œil dans le lien partagé.
 */
export const SEPARATEUR_CLE_FILTRE = '|'

/**
 * Clé sentinelle de l'espèce **sans aucune ligne Liste Rouge**.
 *
 * ⚠️ **`null` n'est pas une valeur d'axe.** L'accesseur du moteur rendait `null` pour ces
 * espèces : tant que « Non évalué » n'était pas cliquable, cela passait. Le jour où il l'est
 * (S3/S4), `null` ne se distingue plus de « aucun filtre » et le filtre est muet.
 *
 * ⚠️ **Minuscules, et c'est STRUCTUREL, pas cosmétique** : {@link cleStatutFiltrable} met sa
 * catégorie en capitales, donc aucune clé légitime ne peut jamais valoir cette chaîne. Choisir
 * un nom « qui n'existe probablement pas » (`'NONE'`, `'AUCUNE'`) aurait reposé sur un espoir ;
 * ici la collision est impossible par construction. Garde dans `statutsNomenclature.test.ts`.
 *
 * ⚠️ **DISTINCT du code UICN `NE`**, qui est une évaluation *réelle* (« non évalué » au sens de
 * l'UICN) et porte donc une vraie clé. Les confondre reproduirait le décompte partiel trompeur
 * que `iucnLabelToCode` documente déjà côté libellé.
 */
export const CLE_SANS_STATUT_LR = 'aucun'

/** Normalise un champ de clé : trimé, capitalisé, vide ⇒ `null` (non contraint). */
function champCle(v: string | null | undefined): string | null {
  const s = (v ?? '').trim().toUpperCase()
  return s === '' ? null : s
}

/**
 * Clé de filtre d'un statut. `null` si la catégorie est absente — **il n'y a alors rien à
 * filtrer**, et rendre `''` fabriquerait un filtre qui ne matche rien tout en ayant l'air posé
 * (même raisonnement que le `null` de {@link renduStatut}).
 *
 * Deux formes, et la **forme courte est canonique** quand aucune portée n'est contrainte :
 *
 * | Entrée | Clé |
 * |---|---|
 * | `{ null, null, 'VU' }` | `'VU'` |
 * | `{ 'LRN', 'TERFXFR', 'VU' }` | `'LRN\|TERFXFR\|VU'` |
 * | `{ 'LRR', null, 'VU' }` | `'LRR\|\|VU'` |
 *
 * ⚠️ **La forme courte n'est pas une coquetterie** : elle rend la clé d'un filtre « toutes
 * portées » **byte-identique au code nu** d'avant cette story. Un lien partagé, un état de
 * store, un paramètre `?lr=` restent lisibles et inchangés — la promesse de no-op strict tient
 * jusque dans l'URL, au lieu de s'arrêter au comportement.
 *
 * ⚠️ **L'échappement est MINIMAL, et c'est structurel** : seul un segment qui contient le
 * séparateur est encodé (sinon `split` casserait la clé en deux). Échapper systématiquement
 * rendait la clé d'un code `'CR (PE)'` **différente** de la catégorie elle-même — or c'est la
 * catégorie *décodée* que {@link categorieDeCleStatut} rend aux surfaces « toutes portées »
 * (options de la barre de filtres). Les deux formes coexistaient alors dans le même axe, le
 * toggle-off comparant des chaînes : filtre posé, non retirable depuis le contrôle, deux
 * pastilles pour un seul filtre. Muet sur la base mesurée (codes UICN ASCII), vrai chez le premier
 * tenant dont le référentiel porte un espace ou un accent.
 */
export function cleStatutFiltrable(s: StatutFiltrable): string | null {
  const categorie = champCle(s.categorie)
  if (categorie === null) return null
  const type = champCle(s.cd_type_statut)
  const sig = champCle(s.cd_sig)
  if (type === null && sig === null) return protegeSegment(categorie)
  return [type ?? '', sig ?? '', categorie].map(protegeSegment).join(SEPARATEUR_CLE_FILTRE)
}

/** Échappe un segment **seulement** s'il porte le séparateur — cf. ⚠️ de `cleStatutFiltrable`. */
function protegeSegment(seg: string): string {
  return seg.includes(SEPARATEUR_CLE_FILTRE) ? encodeURIComponent(seg) : seg
}

/**
 * Inverse de {@link cleStatutFiltrable}. `null` si la chaîne n'est pas une clé de statut — ce
 * qui inclut {@link CLE_SANS_STATUT_LR}, qui n'est pas un triplet mais une sentinelle
 * (prédicat dédié : {@link estCleSansStatutLr}).
 */
export function parseStatutFiltrable(cle: string | null | undefined): StatutFiltrable | null {
  const v = (cle ?? '').trim()
  if (v === '' || estCleSansStatutLr(v)) return null
  const parts = v.split(SEPARATEUR_CLE_FILTRE)
  if (parts.length !== 1 && parts.length !== 3) return null
  const decode = (s: string): string => {
    try {
      return decodeURIComponent(s)
    } catch {
      // Séquence `%` invalide (lien tronqué, copier-coller partiel) : on rend le segment tel
      // quel plutôt que de laisser un `URIError` traverser un réducteur pur.
      return s
    }
  }
  if (parts.length === 1) {
    const categorie = champCle(decode(parts[0]))
    return categorie === null ? null : { cd_type_statut: null, cd_sig: null, categorie }
  }
  const categorie = champCle(decode(parts[2]))
  if (categorie === null) return null
  return {
    cd_type_statut: champCle(decode(parts[0])),
    cd_sig: champCle(decode(parts[1])),
    categorie,
  }
}

/** La clé désigne-t-elle l'absence de toute ligne Liste Rouge ? */
export function estCleSansStatutLr(cle: string | null | undefined): boolean {
  return (cle ?? '').trim() === CLE_SANS_STATUT_LR
}

/**
 * La chaîne est-elle **exactement** une clé produite par {@link cleStatutFiltrable} ?
 *
 * ⚠️ **Ce prédicat existe parce que `parseStatutFiltrable` est TOLÉRANT** : il accepte
 * n'importe quel segment unique, donc `'Vulnérable'` — un LIBELLÉ — en ressort comme une clé
 * de catégorie `'VULNÉRABLE'`. Les adaptateurs de surlignage doivent rester **idempotents** sur
 * une entrée déjà résolue en libellé (contrat 18-31) : sans ce test, ils la renvoyaient
 * CAPITALISÉE, et une carte grisait sa catégorie active — le pire bug de surlignage, et le
 * seul qui ne casse rien de visible côté données.
 *
 * Projeter **seulement** ce qui est une vraie clé ; relayer le reste tel quel.
 */
export function estCleStatutCanonique(v: string | null | undefined): boolean {
  const s = parseStatutFiltrable(v)
  return s !== null && cleStatutFiltrable(s) === (v ?? '').trim()
}

/**
 * Catégorie portée par une clé (`'LRN|TERFXFR|VU'` → `'VU'`), ou `null` si la clé n'en porte
 * pas (sentinelle, chaîne vide, forme invalide).
 *
 * ⚠️ **C'est le point de passage des surfaces qui ne connaissent QUE la catégorie** — le
 * surlignage des cubes, le grisage du chord/sankey, les options de la barre de filtres. Elles
 * raisonnent sur `'VU'`, pas sur une portée : sans cette projection, elles compareraient une
 * clé longue à un libellé et grisreraient la catégorie **active** (le pire des bugs de
 * surlignage, déjà payé en 18-31).
 */
export function categorieDeCleStatut(cle: string | null | undefined): string | null {
  return parseStatutFiltrable(cle)?.categorie ?? null
}

/**
 * Portée nommée d'une clé de filtre, ou `null` si la clé n'en contraint aucune (« toutes
 * portées ») ou n'est pas un triplet.
 *
 * ⚠️ **`null` ici veut dire « le filtre ne contraint pas la portée », JAMAIS « portée
 * inconnue »** — laquelle est une valeur nommée (`'inconnue'`) de {@link PorteeLr}. Les
 * confondre ferait afficher « Portée non identifiée » sur un filtre qui, lui, les accepte
 * toutes.
 */
export function porteeDeCleStatut(
  cle: string | null | undefined,
  region: readonly string[] | ReadonlySet<string> = []
): PorteeLr | null {
  const s = parseStatutFiltrable(cle)
  if (s === null) return null
  if (s.cd_type_statut === null && s.cd_sig === null) return null
  return porteeLr({ cd_type_statut: s.cd_type_statut, cd_sig: s.cd_sig }, region)
}

// ---------------------------------------------------------------------------
// Identité d'une LISTE ROUGE (story `backlog-statuts-s6`)
// ---------------------------------------------------------------------------

/**
 * Identité d'une **Liste rouge** : le couple `(cd_type_statut, cd_sig)`, normalisé.
 *
 * ⚠️ **Une PORTÉE n'identifie pas une liste, et c'est la décision D1 de S6.** Mesuré sur
 * une base réelle le 2026-08-05 : la base porte **5 Listes rouges pour 4 portées**, `LRR|INSEER32`
 * et `LRR|INSEER22` partageant la leur. Pire, `region_ref` y vaut `null` — l'état par défaut
 * du produit —, donc {@link porteeLr} les classe **toutes deux** `'regionale-autre'` : un
 * réglage stocké par portée en masquerait deux quand l'admin n'en visait qu'une. Et sur la
 * cible de la story (territoire franco-belge, Epic 20), `'inconnue'` est le bucket de **tout**
 * `cd_type_statut` en `LR%` que ce module ne nomme pas — sa cardinalité n'est bornée par rien.
 *
 * ⚠️ **Deux segments, là où {@link cleStatutFiltrable} en a un ou trois** — et c'est ce qui
 * rend les deux formes disjointes. Les confondre ferait qu'un masque de liste
 * (`'LRN|TERFXFR'`) serait lu comme un filtre de catégorie, ou l'inverse : masquer « toutes
 * les LRN vulnérables » au lieu de la Liste rouge nationale.
 *
 * ⚠️ Le `cd_sig` vide est **conservé** (`'LRE|'`) et non replié : une base qui ne remplit pas
 * `cd_sig` doit tout de même pouvoir désigner sa liste, et la clé doit rester stable le jour
 * où l'amont le remplit… ce qui produira une clé DIFFÉRENTE, donc une entrée orpheline — le
 * comportement prévu par AC7, jamais une réparation silencieuse.
 */
export function cleListeLr(ligne: Pick<LigneStatut, 'cd_type_statut' | 'cd_sig'>): string {
  const type = (ligne.cd_type_statut ?? '').trim().toUpperCase()
  const sig = (ligne.cd_sig ?? '').trim().toUpperCase()
  return [type, sig].map(protegeSegment).join(SEPARATEUR_CLE_FILTRE)
}

/**
 * Inverse de {@link cleListeLr}. `null` si la chaîne n'est pas une clé de liste — ce qui
 * inclut les clés de FILTRE à 1 ou 3 segments (cf. ⚠️ ci-dessus).
 */
export function parseCleListeLr(
  cle: string | null | undefined
): { cd_type_statut: string; cd_sig: string } | null {
  const v = (cle ?? '').trim()
  if (v === '') return null
  const parts = v.split(SEPARATEUR_CLE_FILTRE)
  if (parts.length !== 2) return null
  const decode = (s: string): string => {
    try {
      return decodeURIComponent(s)
    } catch {
      return s
    }
  }
  const type = decode(parts[0]).trim().toUpperCase()
  // ⚠️ Le `cd_type_statut` est obligatoire, le `cd_sig` ne l'est pas : une clé `'|EUROPE'`
  // ne désigne aucune liste (elle désignerait *toutes* celles d'une emprise), alors que
  // `'LRE|'` en désigne une — celle d'une base qui ne remplit pas `cd_sig`.
  if (type === '') return null
  return { cd_type_statut: type, cd_sig: decode(parts[1]).trim().toUpperCase() }
}

/** La chaîne est-elle **exactement** une clé produite par {@link cleListeLr} ? */
export function estCleListeLr(v: string | null | undefined): boolean {
  const l = parseCleListeLr(v)
  return l !== null && cleListeLr(l) === (v ?? '').trim()
}

/**
 * Une clé de FILTRE retient-elle une clé de LIGNE ?
 *
 * ⚠️ **Un champ `null` du FILTRE est « non contraint », pas « vide ».** Un filtre `'VU'` (posé
 * par un clic de graphique, qui ne connaît que la catégorie) retient donc `'LRN|TERFXFR|VU'`
 * **et** `'LRR|INSEER32|VU'` : c'est exactement le comportement d'avant cette story, quand
 * l'axe ne portait qu'un code nu. C'est ce qui rend S2 no-op sur toutes les surfaces
 * existantes, sans figer l'axe dans son ancienne pauvreté.
 *
 * ⚠️ **L'asymétrie est voulue : un champ `null` de la LIGNE ne joue pas de joker.** Une ligne
 * dont on ignore la portée n'est retenue par aucun filtre qui, lui, en nomme une — sinon un
 * référentiel mal rempli ferait apparaître des espèces sous une portée qu'elles n'ont pas, et
 * ce serait muet.
 *
 * La sentinelle {@link CLE_SANS_STATUT_LR} ne matche qu'elle-même : « sans statut » n'est ni
 * une catégorie ni une portée.
 */
export function statutFiltrableMatch(
  cleFiltre: string | null | undefined,
  cleLigne: string | null | undefined
): boolean {
  const filtre = (cleFiltre ?? '').trim()
  const ligne = (cleLigne ?? '').trim()
  if (filtre === '' || ligne === '') return false
  if (estCleSansStatutLr(filtre) || estCleSansStatutLr(ligne)) return filtre === ligne

  const f = parseStatutFiltrable(filtre)
  const l = parseStatutFiltrable(ligne)
  if (f === null || l === null) return false
  if (f.categorie !== l.categorie) return false
  if (f.cd_type_statut !== null && f.cd_type_statut !== l.cd_type_statut) return false
  if (f.cd_sig !== null && f.cd_sig !== l.cd_sig) return false
  return true
}

/**
 * L'un des filtres posés retient-il cette ligne ? **OR intra-axe**, strict miroir de
 * `isValueInFilter` — dont cet axe ne peut plus se servir, puisque son égalité de chaîne
 * ignorerait le joker de portée.
 */
export function statutFiltrableMatchAny(
  filtres: readonly string[],
  cleLigne: string | null | undefined
): boolean {
  return filtres.some((f) => statutFiltrableMatch(f, cleLigne))
}

// ---------------------------------------------------------------------------
// Familles de statut (`regroupement_type`)
// ---------------------------------------------------------------------------

/**
 * Les familles de statut **telles que la base les nomme** — valeurs BRUTES, jamais réécrites
 * ici. Huit sur une base réelle au 2026-08-05, dans l'ordre
 * d'affichage retenu : **risque** (Liste rouge) → **loi** (Protection, Réglementation) →
 * **engagement international** (Conventions, Directives) → **inventaire** (ZNIEFF, Plan
 * national). `SENSIBILITE` ferme la liste — elle n'appartient pas au bloc conservation (AC13,
 * cf. {@link estFamilleConservation}).
 *
 * ⚠️ **CETTE LISTE EST L'ORDRE D'AFFICHAGE DU BLOC STATUTS DE LA FICHE** depuis
 * `backlog-statuts-s3` (décision D5 du jalon de dessin, qui a aligné S1 sur AC1 : deux
 * inversions, Conventions↔Directives et ZNIEFF↔Plan national). Tant que S3 n'existait pas,
 * `ordreFamille` n'avait aucun consommateur d'affichage et réordonner était gratuit — ça ne
 * l'est plus. Y toucher réordonne le bloc de **toutes** les fiches espèce, sans qu'aucun test
 * de rendu ne rougisse : l'ordre est un choix éditorial, pas une propriété vérifiable.
 *
 * ⚠️ Cette liste est un **ordre + une garde**, pas un filtre : une famille absente d'ici
 * s'affiche quand même (en fin de liste), et {@link estFamilleConnue} la signale pour qu'un
 * humain la regarde **une fois** (AC7). Sans ce signal, la 9ᵉ famille d'une base étrangère
 * sortirait en brut, en silence.
 */
export const FAMILLES_STATUT = [
  'Liste rouge',
  'Protection',
  'Réglementation',
  'Conventions internationales',
  'Directives européennes',
  'ZNIEFF',
  'Plan national',
  'SENSIBILITE',
] as const

export type FamilleStatut = (typeof FAMILLES_STATUT)[number]

/**
 * Familles **entièrement en capitales** qui sont des acronymes et doivent le rester.
 *
 * ⚠️ **`ZNIEFF` est bien tout-capitales en base** (vérifié le 2026-08-05 : seules
 * `SENSIBILITE` et `ZNIEFF` le sont) — sans cette exclusion, {@link libelleFamille} le rendrait
 * `Znieff`. Aucune règle ne distingue un acronyme d'un mot : `SENSIBILITE` et `ZNIEFF` ont la
 * même silhouette. La liste est donc explicite, et volontairement minimale.
 */
export const ACRONYMES_FAMILLE: ReadonlySet<string> = new Set(['ZNIEFF'])

/**
 * **La seule exception tolérée à AC5**, et elle est bornée à l'**accentuation**.
 *
 * `SENSIBILITE` — BDC-Statuts 2024 livre cette seule valeur en capitales non accentuées ;
 * corrigée au rendu. **Ajoutée le 2026-08-05.**
 * **Condition de retrait** : dès que `SELECT DISTINCT regroupement_type` ne renvoie plus
 * `SENSIBILITE` mais une forme déjà accentuée — le golden `golden_statuts_s1_familles.ts` le
 * signalera, puisque la nouvelle valeur sera inconnue de {@link FAMILLES_STATUT}.
 *
 * ⛔ **Ce n'est pas une table de traduction, et une garde mécanique l'interdit** :
 * `statutsNomenclature.test.ts` exige que **désaccentuer** chaque valeur redonne
 * *exactement* la casse de phrase de sa clé. Y glisser `SENSIBILITE → 'Espèces sensibles'`
 * rougit — c'est ce qui empêche l'exception de devenir la table que AC5 refuse.
 */
export const EXCEPTIONS_ACCENTUATION_FAMILLE: Record<string, string> = {
  SENSIBILITE: 'Sensibilité',
}

/** Retire les diacritiques (comparaison et garde d'accentuation). */
export function sansAccents(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '')
}

/** Casse de phrase : première lettre capitale, tout le reste en minuscules. */
export function casseDePhrase(s: string): string {
  const min = s.toLocaleLowerCase('fr-FR')
  return min.charAt(0).toLocaleUpperCase('fr-FR') + min.slice(1)
}

/**
 * Libellé d'affichage d'une famille — **normaliser, JAMAIS traduire** (AC4/AC5).
 *
 * Repasse en casse de phrase **si et seulement si** la chaîne est entièrement en capitales :
 * `SENSIBILITE` → `Sensibilité`, `PROTECTION WALLONNE` → `Protection wallonne`. Tout le reste
 * est rendu **inchangé** : `Liste rouge` (pas en capitales), `ZNIEFF` (acronyme exclu).
 *
 * ⚠️ **La règle s'applique à une valeur jamais vue** — c'est toute la différence avec un
 * dictionnaire. Une base belge qui livrerait `PROTECTION WALLONNE` obtient un libellé correct
 * sans qu'une ligne de code ait été écrite pour elle. Les trois modes de panne d'une table
 * de correspondance (l'amont corrige ⇒ no-op qu'on n'ose plus supprimer ; 9ᵉ famille ⇒ sortie
 * en brut sans un cri ; autre tenant ⇒ la table s'évapore) n'ont pas de prise ici.
 */
export function libelleFamille(brut: string | null | undefined): string {
  const v = (brut ?? '').trim()
  if (v === '') return ''
  if (ACRONYMES_FAMILLE.has(v)) return v
  if (v !== v.toLocaleUpperCase('fr-FR')) return v
  // `Object.hasOwn` et non `!== undefined` : un littéral d'objet hérite de `Object.prototype`,
  // donc une clé `constructor` / `toString` remonterait une fonction au lieu de `undefined`.
  if (Object.hasOwn(EXCEPTIONS_ACCENTUATION_FAMILLE, v)) return EXCEPTIONS_ACCENTUATION_FAMILLE[v]
  return restaurerAcronymes(casseDePhrase(v))
}

/**
 * Rend leurs capitales aux {@link ACRONYMES_FAMILLE} **à l'intérieur** d'une chaîne composite.
 *
 * ⚠️ L'exclusion d'acronyme était un match plein-chaîne : `ZNIEFF` était protégé, mais
 * `ZNIEFF TYPE I` — la déclinaison la plus banale de cette famille — ressortait `Znieff type i`
 * (revue adverse du 2026-08-05). La règle « tout-capitales ⇒ casse de phrase » doit s'appliquer
 * à une valeur **jamais vue** (c'est l'argument d'AC5 contre une table de traduction) ; la
 * borner à la seule forme observée sur un seul tenant la vidait de sa promesse.
 */
function restaurerAcronymes(s: string): string {
  return s.replace(/\p{L}+/gu, (mot) => {
    const maj = mot.toLocaleUpperCase('fr-FR')
    return ACRONYMES_FAMILLE.has(maj) ? maj : mot
  })
}

/**
 * La famille est-elle l'une des {@link FAMILLES_STATUT} connues ? Comparaison **EXACTE**
 * (casse et accents compris) — c'est le point d'appui de la garde auto-découvrante AC7.
 *
 * ⚠️ **Volontairement plus strict que {@link estFamilleConservation}** : si l'amont corrige
 * `SENSIBILITE` en `Sensibilité`, on **veut** que ce prédicat devienne faux et que le golden
 * le signale (c'est la condition de retrait de l'exception d'accentuation). Un prédicat
 * tolérant absorberait la correction en silence et l'exception survivrait pour toujours.
 */
export function estFamilleConnue(brut: string | null | undefined): boolean {
  return (FAMILLES_STATUT as readonly string[]).includes((brut ?? '').trim())
}

/** Rang d'affichage d'une famille. Famille inconnue ⇒ **fin de liste**, jamais masquée. */
export function ordreFamille(brut: string | null | undefined): number {
  const i = (FAMILLES_STATUT as readonly string[]).indexOf((brut ?? '').trim())
  return i === -1 ? FAMILLES_STATUT.length : i
}

/**
 * Famille exclue du bloc « statuts de conservation » (AC13).
 *
 * `SENSIBILITE` n'est **pas** un statut de menace : c'est une consigne de floutage (à quelle
 * échelle la localisation doit être masquée). Non affichée publiquement par défaut → cadrage
 * complet dans `backlog-diffusion-especes-sensibles.md` §10.
 */
const FAMILLE_HORS_CONSERVATION = 'SENSIBILIT'

/**
 * La famille appartient-elle au bloc « statuts de conservation » ?
 *
 * ⚠️ **Comparaison NORMALISÉE** (majuscules + sans accents), contrairement à
 * {@link estFamilleConnue} : une correction de casse en amont ne doit pas faire réapparaître
 * la sensibilité dans un bloc public. Les deux robustesses divergent exprès — l'une garde une
 * *promesse de diffusion*, l'autre déclenche une *revue humaine*.
 *
 * ⚠️ **Test de PRÉFIXE, pas d'égalité.** La première forme livrée comparait à la chaîne
 * exacte `'SENSIBILITE'` : `SENSIBILITÉ RÉGIONALE`, `Sensibilité des espèces` ou
 * `SENSIBILITE FAUNE` ressortaient `true`, c'est-à-dire **dans un bloc public** (revue adverse
 * du 2026-08-05). Le Debug Log de la story note lui-même que `SENSIBILITE` agrège déjà
 * `SENSNAT` + `SENSREG` : une scission en amont est le scénario le plus banal, et le défaut
 * choisi était le permissif alors que le coût de l'erreur est d'exposer une consigne de
 * floutage. Le préfixe couvre la famille de valeurs françaises ; il ne peut rien pour un
 * libellé néerlandophone — aucune règle ne le peut, et c'est le golden qui doit le lever.
 *
 * ⚠️ **`Réglementation sans objet` (`REGLSO`) N'EST PAS exclue** — voir
 * {@link TYPES_AU_NOM_TROMPEUR}.
 */
export function estFamilleConservation(brut: string | null | undefined): boolean {
  const v = sansAccents((brut ?? '').trim()).toUpperCase()
  if (v === '') return false
  return !v.startsWith(FAMILLE_HORS_CONSERVATION)
}

/**
 * Types de statut dont le **nom trompe sur le contenu** (AC12). Aucun code ne les filtre — la
 * constante existe pour que quiconque grep `REGLSO` tombe d'abord sur cet avertissement.
 *
 * ⚠️ **`REGLSO` (« Réglementation sans objet ») reste et COMPTE.** 4 731 lignes sur une base réelle.
 * La famille porte `CNPN1` (dérogation soumise à l'avis du Conseil national de la protection
 * de la nature, 1 383 taxons), `NM`, `PV1`, `PV97` — des textes réglementaires réels.
 * « Sans objet » désigne l'absence de rattachement à un objet **géographique** unique, pas un
 * vide juridique. La filtrer afficherait une **absence** là où il y a une contrainte.
 *
 * La garde contre le compteur qui flatte est portée par le **libellé exact** côté UI
 * (« espèces **portant** un statut de Réglementation »), jamais par une exclusion de données.
 */
export const TYPES_AU_NOM_TROMPEUR: ReadonlyArray<string> = ['REGLSO']

// ---------------------------------------------------------------------------
// Nom, phrase, code : trois natures de libellé
// ---------------------------------------------------------------------------

export type NatureLibelle = 'nom' | 'phrase'

/** Séparateur du patron BDC `<intitulé officiel> : <article ou annexe>`. */
export const SEPARATEUR_PATRON = ' : '

/**
 * Au-delà de ce nombre de caractères, un libellé sans patron est une **phrase**.
 *
 * Calibré sur la donnée (base réelle, 2026-08-05) : les libellés UICN qui sont des *noms* plafonnent
 * à 27 caractères (`Disparue au niveau régional`), tandis que `CR*` — le seul code UICN dont
 * l'intitulé source est une phrase (`On ne sait pas si l'espèce n'est pas éteinte ou disparue`,
 * 55 car.) — et les libellés `SENSIBILITE` (54-55 car.) sont largement au-dessus.
 */
export const SEUIL_LIBELLE_NOM = 30

/**
 * Un libellé est-il un **nom** (titre de section, pastille) ou une **phrase** (infobulle,
 * paragraphe) ? La règle est « est-ce un nom ou une phrase ? », **pas** « joli / pas joli »
 * (AC8).
 *
 * ⚠️ **Deux signaux STRUCTURELS, jamais sémantiques** : le patron `… : …` (présent sur
 * **100 %** des 4 familles réglementaires mesurées — Protection 1 954/1 954, Réglementation
 * 7 607/7 607, Conventions 2 690/2 690, Directives 1 059/1 059 — et sur **0 %** des 4 autres)
 * et la longueur. Un détecteur sémantique (chercher un verbe, un pronom) serait faux sur une
 * base étrangère et illisible à maintenir.
 *
 * `CR*` sort en `'phrase'` : c'est un **trou dans la donnée**, pas un problème de mise en
 * forme. Il n'a pas de libellé court, donc on met le code (cf. {@link renduStatut}).
 */
export function natureLibelle(label: string | null | undefined): NatureLibelle {
  const v = (label ?? '').trim()
  if (v === '') return 'nom'
  if (v.includes(SEPARATEUR_PATRON)) return 'phrase'
  return v.length > SEUIL_LIBELLE_NOM ? 'phrase' : 'nom'
}

/**
 * Fragment court d'un libellé au patron `<intitulé officiel> : <article ou annexe>` —
 * `'… (Convention de Berne) : Annexe I'` → `'Annexe I'`. `null` si le libellé n'a pas de
 * patron (il n'y a alors rien à raccourcir **honnêtement**).
 *
 * Découpe sur le **dernier** séparateur : les intitulés officiels en contiennent parfois un
 * eux-mêmes, et couper sur le premier rendrait un fragment qui n'est plus l'article.
 */
export function fragmentCourt(label: string | null | undefined): string | null {
  const v = (label ?? '').trim()
  const i = v.lastIndexOf(SEPARATEUR_PATRON)
  if (i === -1) return null
  const frag = v.slice(i + SEPARATEUR_PATRON.length).trim()
  return frag === '' ? null : frag
}

/** Les trois niveaux de rendu d'un statut (AC10). */
export type NiveauRendu = 'pastille' | 'ligne' | 'infobulle'

/**
 * Rend un statut au niveau demandé. `null` = **rien à afficher** — jamais une chaîne vide.
 *
 * ⚠️ **`null` plutôt que `''` est un choix payé en revue C2** : une pastille vide est
 * indistinguable d'une pastille absente à l'œil, et c'est exactement comme ça qu'une `LRN` à
 * code vide a fait disparaître un `VU` de la carte sans que rien ne casse. Un `null` explicite
 * force l'appelant à décider.
 *
 * - `pastille` → **le code** (`CNPN1`, `VU`). Toujours. C'est la réponse à `CR*` : quand le
 *   libellé est une phrase, le code est ce qu'on a de vrai.
 * - `ligne` → le code, puis le fragment court (`IBE1 : Annexe I`) ; si le libellé est un nom,
 *   le code puis ce nom (`VU : Vulnérable`) ; sinon le code seul.
 * - `infobulle` → la **phrase entière**, telle quelle. À défaut, le code.
 *
 * ⛔ **Aucune troncature à l'ellipse, à aucun niveau** : couper un intitulé juridique produit
 * une citation fausse. Cette fonction ne raccourcit qu'en *choisissant un champ existant*,
 * jamais en coupant du texte. Testé (la sortie ne contient jamais `…`).
 */
export function renduStatut(ligne: LigneStatut, niveau: NiveauRendu): string | null {
  const code = (ligne.code_statut ?? '').trim()
  const label = (ligne.label_statut ?? '').trim()

  if (niveau === 'infobulle') return label !== '' ? label : code !== '' ? code : null
  if (code === '') return null
  if (niveau === 'pastille') return code

  const frag = fragmentCourt(label)
  if (frag !== null) return `${code}${SEPARATEUR_PATRON}${frag}`
  if (label !== '' && natureLibelle(label) === 'nom') return `${code}${SEPARATEUR_PATRON}${label}`
  return code
}

// ---------------------------------------------------------------------------
// Citation / millésime
// ---------------------------------------------------------------------------

/**
 * Entités **nommées** de `full_citation`. Les formes numériques (`&#39;`, `&#x27;`) sont
 * traitées par leurs propres regex — les lister ici serait du code mort (la regex nommée
 * `&([a-z]+);` ne peut pas matcher un `#`).
 *
 * Une entité inconnue est **laissée telle quelle**, jamais remplacée par un point
 * d'interrogation ni supprimée : dans une citation académique, un caractère perdu est une
 * citation fausse.
 */
const ENTITES_NOMMEES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
}

/**
 * `full_citation` → **texte brut** affichable (AC11).
 *
 * Le champ est renseigné à **100 %** partout et porte l'année : c'est la source du millésime.
 * Il contient aussi du balisage typographique (`<i>`, `<em>`) et des entités — mesuré sur
 * une base réelle le 2026-08-05 : **50 411** citations sur 63 956 portent une balise, **17 351** un `&`
 * (échappé `&amp;` **ou** brut, dans la même colonne).
 *
 * Ni rendre le HTML (vecteur d'injection depuis un référentiel **externe** dont on ne contrôle
 * pas le contenu), ni tout échapper (l'utilisateur lirait `&amp;` au milieu d'une citation
 * académique).
 *
 * ⚠️ **L'ORDRE EST LE CŒUR DE LA FONCTION : on retire les balises PUIS on décode.**
 * L'inverse *fabrique du balisage depuis du texte échappé* — `&lt;i&gt;`, qui est un `<i>`
 * **littéral** voulu par l'auteur, deviendrait une vraie balise au décodage puis serait
 * supprimé au nettoyage : du texte disparaît de la citation, silencieusement. Dans ce sens-ci,
 * il ressort en texte, ce qu'il a toujours été.
 */
export function texteBrutCitation(brut: string | null | undefined): string {
  const v = (brut ?? '').trim()
  if (v === '') return ''
  const sansBalises = v.replace(BALISE, '')
  const decode = sansBalises
    .replace(/&#x([0-9a-f]+);/gi, (m, hex: string) => pointDeCode(Number.parseInt(hex, 16), m))
    .replace(/&#(\d+);/g, (m, dec: string) => pointDeCode(Number.parseInt(dec, 10), m))
    .replace(/&([a-z]+);/gi, (m, nom: string) => {
      const cle = nom.toLowerCase()
      // `Object.hasOwn` et non `??` : `&constructor;` / `&toString;` remontaient une méthode
      // héritée d'`Object.prototype`, que `replace` coerçait en son code source — soit du
      // `function Object() { [native code] }` incrusté dans une citation académique. Le JSDoc
      // d'{@link ENTITES_NOMMEES} promettait exactement l'inverse.
      return Object.hasOwn(ENTITES_NOMMEES, cle) ? ENTITES_NOMMEES[cle] : m
    })
  return decode.replace(/\s+/g, ' ').trim()
}

/**
 * Une **vraie** balise : `<` suivi d'une lettre (ou d'un `/`), jusqu'au `>`.
 *
 * ⚠️ **Le motif large `/<[^>]*>/` perdait du texte.** `'Seuil < 250 individus matures.
 * <i>Vipera</i> 2019.'` — un critère UICN parfaitement banal en citation LRE — matchait d'un
 * seul bloc de `'< 250'` jusqu'au `'<i>'` fermant, et ressortait `'Seuil Vipera 2019.'` : la
 * moitié de la citation disparaissait, silencieusement (revue adverse du 2026-08-05). C'est mot
 * pour mot le mode de panne que le commentaire d'ordre ci-dessus revendique d'avoir éliminé,
 * atteint par l'autre porte. La story a elle-même mesuré que `&` **brut** coexiste avec `&amp;`
 * dans cette colonne (17 351 occurrences) : l'amont n'échappe pas systématiquement, et rien ne
 * dit que ce laxisme s'arrête au `&`. Un `<` qui n'ouvre pas une balise ressort donc tel quel —
 * ce qu'il a toujours été.
 */
const BALISE = /<\/?[a-zA-Z][^>]*>/g

/**
 * Point de code d'une entité numérique, ou l'entité **inchangée** si elle est hors plage.
 *
 * ⚠️ **`String.fromCodePoint` THROW** (`RangeError`) au-delà de `U+10FFFF` : `&#xFFFFFFFF;` ou
 * `&#1114112;` dans un `full_citation` faisait exploser la seule fonction du module qui traite
 * une entrée que le module lui-même qualifie de non contrôlée (« vecteur d'injection depuis un
 * référentiel externe »). Toutes les autres replient (`null` / `''` / `'inconnue'`) ; celle-ci
 * crashait la route appelante. `U+0000` est écarté au passage : c'est le {@link SEPARATEUR_CLE},
 * choisi précisément parce qu'un `varchar` ne peut pas le contenir.
 */
function pointDeCode(n: number, brut: string): string {
  if (!Number.isInteger(n) || n <= 0 || n > 0x10ffff) return brut
  if (n >= 0xd800 && n <= 0xdfff) return brut // surrogates isolés : pas un caractère
  return String.fromCodePoint(n)
}
