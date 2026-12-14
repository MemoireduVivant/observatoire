// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-8 (ADR-26-10 volet C) — **module UNIQUE des règles de label** des représentations
 * zoomables de l'arbre du vivant (`/especes`). Aucun React, aucun DOM, `Math` seul (testable golden).
 *
 * Il porte trois choses, et rien d'autre :
 *
 *  1. **Dimensionnement + ellipsis** — `fitRadialLabel` / `fitLabel` / `fitOrientedLabel` : combien
 *     de texte tient dans la boîte disponible, à quelle taille de police, dans quelle orientation
 *     (story `backlog-couronne-labels-2` : DEUX politiques, voir plus bas — RÉTRÉCISSANTE pour les
 *     trois surfaces pavées, `fitLabel` et `fitOrientedLabel` ; à TAILLE IMPOSÉE pour la Couronne,
 *     `fitRadialLabel`. Sur un pavage, rétrécir un nom n'empiète sur personne ; sur la Couronne, il
 *     fabriquait une hiérarchie entre voisins d'un même anneau.)
 *     (ex-`sunburstLabels.ts`, déplacé VERBATIM en 26-8) ;
 *  2. **Cohérence de parenté** — `appliquerParente` (26-13) : un nom ne s'écrit pas sous un parent
 *     monté mais anonyme ;
 *  3. **Révélation par niveau de l'ARBRE seul** (`?repr=tree`) — `LEVEL_MIN_ZOOM` /
 *     `labelVisibleAtRelativeZoom`, §2a (ex-`treeLabelThreshold.ts`, déplacé VERBATIM).
 *
 * ⭐⭐ **UN LOD INDEXÉ SUR LE RANG A VÉCU ICI (26-8). IL A ÉTÉ RETIRÉ EN 26-13.** Le rang n'est un
 * proxy de la place d'écriture que sur les surfaces où l'axe d'écriture est déterminé par la
 * profondeur — vrai du Rayonnement et de la Couronne, faux de la Mosaïque et de l'Empilement,
 * réfuté devant l'écran. **La place se mesure, elle ne se déduit pas du rang.** La règle unique a
 * été préférée à la distinction.
 *
 * ⛔ **Ne pas ressusciter `ZOOM_DEPTH_STEPS` / `visibleDepth` / `labelAllowedAtDepth`**, ni leurs
 * tests : ce serait ressusciter le proxy cassé. Si un budget de rendu redevient nécessaire, il se
 * pose sur la **métrique honnête** — la longueur de l'axe d'écriture — jamais sur le rang. Le
 * travail de cadrage de ce régulateur est consigné en `deferred-work.md` (`→ story`), et les tests
 * supprimés restent récupérables par `git` en une commande.
 *
 * ⚠️ **§2a survit et ne doit PAS être confondu avec ce qui a été retiré.** Le barème de l'Arbre est
 * indexé sur le zoom relatif au fit avec une garantie structurelle `dansFocus` ; il gouverne un
 * dendrogramme dont l'espacement des feuilles est un pas FIXE en unités de contenu — la place y est
 * bien fonction de la profondeur. C'est la surface où le raisonnement retiré ailleurs reste vrai.
 *
 * ⛔ Aucune VALEUR des constantes de dimensionnement (`CHAR_RATIO`, `MIN_FONT_SCREEN`,
 * `MAX_FONT_SCREEN`, `HEIGHT_FILL`, `MIN_LABEL_CHARS`, `MIN_LABEL_CHARS_VERTICAL`, `LABEL_PAD`,
 * `VERTICAL_RATIO`) n'a bougé, ni au déménagement de 26-8, ni au retrait de 26-13 : le cap de
 * police et les planchers de caractères sont le travail de 26-3 / 26-4, tranché DEVANT L'ÉCRAN
 * (Q8). Ce sont eux, le curseur de réglage — si l'écran paraît trop bavard, on monte
 * `MIN_FONT_SCREEN` ; on ne recrée pas un seuil.
 */

// ─────────────────────────────────────────────────────────────────────────────
// 1. Dimensionnement + ellipsis — déplacé VERBATIM de `sunburstLabels.ts`
// ─────────────────────────────────────────────────────────────────────────────

/*
 * Story backlog-especes-repr-polish (fix labels zoom) — dimensionnement PUR des labels du
 * sunburst/icicle.
 *
 * Problème (retour navigateur) : un label figé à taille écran constante laissait un petit texte perdu
 * dans un énorme segment zoomé, souvent tronqué (« grandes marges »). Remède (ex-`fitRadialLabel`, aujourd'hui `fitLabel`) : on
 * DIMENSIONNE la police pour ÉCRIRE LE MOT ENTIER en remplissant l'espace du segment (jusqu'à un
 * plafond), au lieu de tronquer. UN seul label par segment, au centroïde (la répétition + le placement
 * viewport-aware, essayés, empilaient les copies des anneaux internes au centre → amas illisible ; le
 * simple centroïde bien dimensionné est net, quitte à ce qu'un segment interne géant zoomé sur son bord
 * ait son unique label hors-vue — compromis accepté).
 *
 * Tout est exprimé en **espace ÉCRAN** (dimensions SVG × `scale` du `PanZoomViewport`) : le zoom grossit
 * donc la police et révèle plus de texte, tandis que la valeur rendue `fontSize` repasse en SVG (÷ scale).
 */

/**
 * Largeur d'un caractère rapportée à la taille de police (empirique, police système ~0.58·em).
 *
 * ⚠️ **Exporté depuis 26-8** (il était privé) — c'est la métrique de police DÉTERMINISTE sur laquelle
 * AC-8d assert « aucun label ne déborde de sa boîte ». Un test qui mesurerait avec `measureText`
 * testerait jsdom, pas le helper. Aucune autre raison de le lire hors de ce module.
 */
export const CHAR_RATIO = 0.58
/** Plafond de police (px ÉCRAN) — au-delà le texte deviendrait disproportionné dans un segment géant. */
export const MAX_FONT_SCREEN = 15
/** Plancher de police (px ÉCRAN) — en-deçà, illisible → label masqué. */
export const MIN_FONT_SCREEN = 7
/**
 * Fraction de la largeur angulaire (écran) qu'occupe la HAUTEUR du texte (garde une marge).
 * Exporté depuis `backlog-couronne-labels-4` : le cadrage de la Couronne (`cadrageCouronne.ts`) en
 * déduit le rayon sous lequel un nom de frange est masqué par l'arc, donc jamais peint.
 */
export const HEIGHT_FILL = 0.82

/**
 * Story 26-3 (AC-3b) — **PLANCHER DE SENS** : nombre minimal de caractères RÉELS avant l'ellipsis.
 * Sous ce plancher, on n'écrit **rien** (`visible: false`) plutôt qu'un moignon.
 *
 * ⚠️ **Pourquoi 3, et pas 6.** Le cadrage (§5 de l'Epic 26) a d'abord écrit « un mot lisible (~6
 * car.) ». Ce durcissement a été **ANNULÉ** par ADR-26-10, sur cet argument : *« j'avais
 * tort sur `Car…`, trois lettres suffisent à reconnaître une famille qu'on cherche déjà ; j'avais
 * raison sur `S…` »*. C'est aussi la traduction littérale du verbatim porteur du 2026-07-26 —
 * *« si pas la place d'écrire le nom dans sa case, on met le début et … »* : **le début**, pas une
 * initiale. ⇒ `Car…` `Tor…` `Géomé…` `Noctu…` **passent** ; `S…` `Ca…` `Ml…` `Ap…` **ne passent pas**.
 * Ne pas re-durcir à 6 au motif que §5 le dit : §5 est le plus ancien des trois énoncés (D6).
 *
 * ⚠️ Le plancher gouverne la **TRONCATURE**, jamais un nom court COMPLET : un taxon de 2 lettres qui
 * tient en entier s'écrit en entier — il n'y manque rien, donc il ne ment pas.
 *
 * ⚠️ Le plancher **horizontal** seul vit ici. Le plancher **vertical (8 car.)** appartient à 26-4
 * (ADR-26-14, orientation) — il est posé juste en dessous, et il est **passé en paramètre** de la
 * même fonction, jamais dupliqué dans une seconde copie.
 */
export const MIN_LABEL_CHARS = 3

/**
 * Story 26-4 (ADR-26-14, AC-4f) — **PLANCHER DE SENS VERTICAL** : nombre minimal de caractères
 * RÉELS avant l'ellipsis **quand le label est couché**. Arbitrage porteur : `Rhypa…` écrit de bas
 * en haut n'informe personne — un mot couché coûte un effort de lecture, il doit le rendre.
 *
 * ⚠️ **Différencié EXPRÈS de son homologue horizontal (3).** Le coût de lecture n'est pas le même :
 * un `Car…` horizontal se lit d'un coup d'œil dans le fil du regard, un `Car…` couché oblige à
 * pencher la tête pour trois lettres. Les deux plancher ne doivent donc PAS converger « pour
 * simplifier » — leur écart EST la décision.
 *
 * ⚠️ **C'est un PARAMÈTRE des deux politiques, jamais une seconde fonction** (D5) : dupliquer en
 * `fitVerticalLabel` ferait diverger en silence le dimensionnement, la normalisation NFC et le
 * comptage par points de code — les trois corrections que la revue de 26-3 a dû poser une fois.
 */
export const MIN_LABEL_CHARS_VERTICAL = 8

/**
 * Story 26-4 — **réserve (px SVG) de part et d'autre du texte, sur l'AXE D'ÉCRITURE quel qu'il soit.**
 *
 * ⚠️ **Renommée depuis `LABEL_H_PAD`** (qui vivait dans `PartitionChart.tsx`) : le `H` mentait dès
 * lors que l'axe d'écriture peut être la hauteur. Même valeur (6), aucun réglage introduit — la
 * seule chose qui change est l'axe auquel elle s'applique, décidé par `fitOrientedLabel`.
 *
 * ⚠️ Exprimée en espace **SVG**, appliquée AVANT le `× scale` — comme elle l'était dans le
 * composant. Elle grandit donc à l'écran avec le zoom ; c'est le comportement livré, pas un choix
 * rouvert ici.
 */
export const LABEL_PAD = 6

/**
 * Story 26-3 (AC-3c) — **seuil physique de l'axe d'écriture, en px ÉCRAN** : en deçà, aucun libellé
 * TRONQUÉ ne peut plus honorer `MIN_LABEL_CHARS`, donc le segment reste muet.
 *
 * ⭐ **C'est une CONSÉQUENCE ARITHMÉTIQUE du plancher, pas une valeur posée à la main** — d'où sa
 * dérivation littérale ci-dessous plutôt qu'un `16.24` magique. `maxChars = ⌊length / (MIN_FONT_SCREEN
 * × CHAR_RATIO)⌋` et `truncateToChars` rend `maxChars − 1` caractères réels **dans sa branche de
 * troncature effective** (ses deux autres branches rendent le mot entier, ou rien) : exiger 3 réels
 * exige `maxChars ≥ 4`, donc `length ≥ 4 × 7 × 0,58 = 16,24`.
 *
 * ⚠️ **Constante DOCUMENTAIRE : aucun code de production ne la lit** — le gardien réel est le prédicat
 * de la politique rétrécissante (`fitLabel`), qui décide sur le texte rendu. Elle n'est donc pas une seconde source de vérité
 * (ce qui autoriserait les deux à diverger), mais l'énoncé lisible de ce que ce prédicat produit. Ce
 * qui l'empêche de mentir en silence n'est PAS l'assertion qui la compare à sa propre définition —
 * celle-là ne peut pas rougir — mais le **test de frontière** d'AC-3c, qui l'injecte comme
 * `lengthScreen` de part et d'autre du seuil et vérifie le comportement obtenu.
 *
 * ⭐ **C'est aussi la réponse à Q8** : le candidat `MIN_LABEL_PX = 14` du cadrage est
 * **arithmétiquement dominé** — il aurait retiré `S…` en laissant passer `Ca…`. Le seuil explicite
 * plus haut (28 px) a été instruit devant l'écran et **écarté** (motif en Completion Notes de 26-3).
 *
 * ⚠️ **px ÉCRAN, pas espace SVG — c'est la décision, pas un détail d'unité** (même discipline que
 * `strokeFadeForSize`, 26-2). Un seuil en espace SVG rendrait un segment muet **à tout zoom** ; en px
 * écran il retrouve son nom dès que le zoom l'élargit. C'est la promesse d'ADR-26-10 : « le vide
 * n'est jamais un trou ». `fitLabel` porte déjà le `× scale` — aucune conversion.
 *
 * ⚠️ Ce seuil ne s'applique qu'aux libellés **tronqués**. Un nom court qui tient EN ENTIER sous
 * 16,24 px (ex. `Aix` à 13 px) reste écrit : il n'y manque aucune lettre. ⇒ « en deçà, le segment
 * reste muet » vaut pour les noms qu'il faut couper, **jamais** comme énoncé général.
 *
 * ⚠️ **Seuil d'UN SEUL des deux axes.** La visibilité est conjonctive : il faut aussi
 * `crossScreen ≥ MIN_FONT_SCREEN / HEIGHT_FILL ≈ 8,54` px, sinon la branche de troncature n'est
 * jamais atteinte et le label est masqué quelle que soit la longueur disponible. C'est ce qui rend
 * la règle **inerte sur le Rayonnement**, où c'est l'axe perpendiculaire qui s'effondre — un fait
 * de géométrie, pas un réglage (cf. Completion Notes 26-3, T1). La Couronne ne lit plus cette
 * politique depuis `backlog-couronne-labels-2` : à 11 px imposés, son seuil est `4 × 11 × 0,58`.
 */
export const MIN_TRUNCATED_LENGTH_SCREEN = (MIN_LABEL_CHARS + 1) * MIN_FONT_SCREEN * CHAR_RATIO

/**
 * Story 26-4 — homologue **vertical** du seuil ci-dessus : `(8 + 1) × 7 × 0,58 = 36,54` px écran.
 * En deçà, aucun libellé COUCHÉ tronqué ne peut honorer `MIN_LABEL_CHARS_VERTICAL`.
 *
 * ⚠️ **Même statut DOCUMENTAIRE que son aînée, et pour la même raison** : aucun code de production
 * ne la lit. Le gardien réel reste le prédicat de `fitLabel`, qui décide sur le texte RENDU.
 * En faire un second gardien autoriserait les deux à diverger en silence.
 *
 * ⭐ **C'est elle qui chiffre le bénéfice de la story** (D6) : sur l'Empilement, l'axe d'écriture
 * vertical est la HAUTEUR d'une lamelle (≈ 80 px, ≫ 36,54 même au fit) — la barrière effective
 * passe donc de la LARGEUR à `MIN_FONT_SCREEN / HEIGHT_FILL ≈ 8,54` px. C'est la moitié
 * conjonctive qui change de main.
 *
 * ⚠️ **Les deux seuils s'appliquent APRÈS `LABEL_PAD`, et la condition est CONJONCTIVE** — la
 * revue 26-4 a corrigé ici un chiffrage qui oubliait les deux :
 * - horizontal : `(w − 6) × scale ≥ 16,24` **et** `h × scale ≥ 8,54` ⇒ soit `w ≥ 22,24` px SVG à
 *   l'échelle 1, pas 16,24 ;
 * - vertical : `(h − 6) × scale ≥ 36,54` **et** `w × scale ≥ 8,54` ⇒ la seconde moitié n'est pas
 *   gratuite, elle est seulement trivialement vraie sur la géométrie d'une lamelle.
 */
export const MIN_TRUNCATED_LENGTH_SCREEN_VERTICAL =
  (MIN_LABEL_CHARS_VERTICAL + 1) * MIN_FONT_SCREEN * CHAR_RATIO

/**
 * Longueur d'un libellé en **caractères VISIBLES** (points de code), et non en unités UTF-16.
 *
 * ⚠️ **`String.prototype.length` ment sur cette donnée** — c'est le défaut trouvé en revue de 26-3 :
 * un `𝔅` (hors BMP) compte 2, et un `É` en forme **décomposée** (NFD : `E` + accent combinant) compte
 * 2 lui aussi. Une garde écrite sur `.length` croit alors avoir 3 lettres là où l'écran n'en montre
 * que 2 — elle laisse passer le moignon même qu'elle prétend interdire (mesuré :
 * `fitRadialLabel('Érebidés'.normalize('NFD'), 17, 40)`, signature d'alors, rendait `Ér…`).
 *
 * ⚠️ **Points de code, pas graphèmes** — dit exactement, pas plus : une séquence combinante encore
 * décomposée après NFC (ou un emoji ZWJ) compterait toujours long. les deux politiques normalisent en NFC
 * en amont, ce qui couvre le latin des noms de taxons ; `Intl.Segmenter` serait la mesure exacte mais
 * paierait un objet ICU par nœud et par frame de zoom, pour une classe de noms que TaxRef ne contient
 * pas. Compromis assumé, écrit ici pour qu'il ne se redécouvre pas.
 */
function visibleLength(label: string): number {
  let n = 0
  for (const _ of label) n += 1
  return n
}

/**
 * Tronque un libellé à un nombre de caractères (ellipsis) — repli quand le mot entier ne rentre pas.
 *
 * ⚠️ Découpe par **points de code** (revue 26-3) : un `slice()` UTF-16 peut couper une paire de
 * substituts en deux moitiés et rendre un caractère de remplacement à l'écran. Correction de justesse
 * de l'utilitaire, **pas** une règle produit — celle-ci reste dans `tronquer` (cf. plus bas).
 * Sur de l'ASCII, byte-identique à l'implémentation d'origine.
 */
export function truncateToChars(label: string, maxChars: number): string {
  // ⚠️ **`!(maxChars > 0)`, pas `maxChars <= 0`** (revue 26-4) : `NaN <= 0` vaut `false`, donc un
  // `NaN` traversait toute la fonction — `chars.slice(0, NaN - 1)` coerce l'index à 0 — et rendait
  // `'…'`, une ellipsis SEULE. Ce n'est pas une troncature, c'est du bruit ; et l'utilitaire ne doit
  // pas compter sur le plancher de sens en aval pour rester honnête (il est exporté et testé pour
  // lui-même — c'est tout le motif de 26-3 pour ne PAS y enfouir de règle produit).
  if (!(maxChars > 0)) return ''
  const chars = [...label]
  if (chars.length <= maxChars) return label
  if (maxChars <= 1) return ''
  return chars.slice(0, maxChars - 1).join('') + '…'
}

export interface RadialLabelFit {
  /** Texte à rendre (mot entier si possible, sinon tronqué). */
  text: string
  /** Taille de police en px ÉCRAN (le rendu la repasse en SVG via `/ scale`). */
  fontScreen: number
  /** `false` ⇒ segment trop exigu même au zoom → ne rien rendre. */
  visible: boolean
  /**
   * Story 26-4 (revue) — `true` ⇔ `text` a été **coupé** : il lui manque des lettres.
   *
   * ⚠️ **C'est un FAIT connu de la fonction, pas une devinette sur le dernier caractère.** Le
   * prédicat `text.endsWith('…')` — celui qu'utilisait la branche 2 de `fitOrientedLabel` — ne
   * mesure pas la troncature, il mesure un glyphe : un libellé qui se **termine** par `…` (les
   * traductions de `TAXON_LABELS_FR` sont un univers ouvert, enrichi par PR instance par instance)
   * serait classé « tronqué » alors qu'il tient ENTIER, et se ferait coucher pour rien. Et
   * symétriquement, le plancher de sens masquerait un nom **complet** finissant par `…` auquel il
   * ne manque aucune lettre. Deux fautes muettes qu'aucun type n'attrape.
   *
   * La fonction de dimensionnement sait dans quelle branche elle se trouve ; elle le dit, au lieu
   * de le laisser deviner. ⚠️ Ne PAS le reconstituer chez un appelant — c'est le retour de la devinette.
   */
  truncated: boolean
}

/** Libellé masqué. Un objet NEUF à chaque appel : `RadialLabelFit` n'est pas `readonly`. */
function masque(): RadialLabelFit {
  return { text: '', fontScreen: 0, visible: false, truncated: false }
}

/**
 * Entrée COMMUNE aux deux politiques : gardes, plancher de sens, normalisation. `null` ⇒ masqué.
 *
 * ⚠️ Commune EXPRÈS (story `backlog-couronne-labels-2`) : la normalisation NFC, le comptage par
 * points de code et le repli du plancher dégénéré ont chacun été corrigés une fois en revue (26-3,
 * 26-4). Deux copies divergeraient en silence.
 */
function preparer(
  input: string,
  lengthScreen: number,
  crossScreen: number,
  minChars: number
): { full: string; fullLength: number; plancher: number } | null {
  // ⚠️ **`input.trim()`, pas `!input`** (revue 26-4) : un libellé fait d'espaces passait la garde et
  // rendait un `<text>` VIDE — désormais monté avec son `transform`, son `fill` et sa transition,
  // donc compté « label rendu » par tout recensement DOM, y compris celui qui mesure cette story.
  // ⚠️ **`NaN` ne franchit plus la garde** : `NaN <= 0` vaut `false`, donc les deux comparaisons
  // ci-dessous le laissaient passer jusqu'à `maxChars = NaN`.
  if (!input.trim() || !(lengthScreen > 0) || !(crossScreen > 0)) return null

  // ⚠️ **Plancher dégénéré ⇒ repli sur le plancher HORIZONTAL, jamais sur « aucun plancher »**
  // (revue 26-4). `minChars` est un paramètre PUBLIC depuis cette story, et `visibleLength(t) - 1 <
  // NaN` vaut *toujours* `false` : un `NaN` (ou un négatif) désarmerait le plancher de sens en
  // silence — `Rhypar…` certifié conforme. La valeur sûre est celle qui PROTÈGE, pas celle qui
  // laisse passer. *(Le pendant cité ici était `verticalAllowedAtDepth(NaN) → false`, supprimé en
  // 26-13 ; la discipline, elle, reste — cf. la garde de finitude de `fitOrientedLabel`.)*
  const plancher = Number.isFinite(minChars) ? Math.max(minChars, 0) : MIN_LABEL_CHARS

  // ⚠️ **Normalisation NFC en TÊTE, et pas seulement avant la garde** (revue 26-3) : en forme
  // décomposée, `'Érebidés'` occupe 10 unités UTF-16 pour 8 lettres, donc `fontForFull` est
  // SOUS-estimé — le mot bascule en troncature plus tôt qu'il ne devrait, avant même que le plancher
  // n'ait son mot à dire. Le dimensionnement et le plancher doivent lire la MÊME longueur.
  const full = input.normalize('NFC')
  return { full, fullLength: visibleLength(full), plancher }
}

/**
 * Tronque `full` pour qu'il tienne sur `lengthScreen` à la police `fontScreen`, sous le plancher de
 * sens ; masqué si le plancher n'est pas tenu. Commun aux deux politiques : seule la police change.
 */
function tronquer(full: string, lengthScreen: number, fontScreen: number, plancher: number): RadialLabelFit {
  const maxChars = Math.floor(lengthScreen / (fontScreen * CHAR_RATIO))
  const text = truncateToChars(full, maxChars)
  // ⭐ Story 26-3 (AC-3b) — **LE PLANCHER DE SENS SE POSE ICI**, dans la SEULE branche où la
  // troncature se décide, et jamais dans `truncateToChars` : cette fonction-là est un utilitaire de
  // chaîne générique, testé pour lui-même ; y enfouir une règle produit du projet la rendrait fausse
  // pour tout autre appelant.
  //
  // Le test porte sur le texte RENDU, pas sur `maxChars` : `truncateToChars` rend le mot ENTIER
  // quand il tient (`full.length <= maxChars`), et un nom court complet n'est pas un moignon — il
  // ne manque aucune lettre. Seul un texte qui s'achève sur `…` est soumis au plancher.
  //
  // ⚠️ Le repli est masqué, donc `fit.visible === false` — les quatre composants consommateurs
  // gatent DÉJÀ dessus. **Aucune modification de composant n'est nécessaire pour que la règle
  // morde** : un `if (fit.text.length …)` dans un composant serait le signe qu'elle a été posée au
  // mauvais endroit. Et le masquage reste acceptable parce qu'INV-C (backbone a11y) tient : le nom
  // retiré du dessin reste lisible au tooltip et dans le Tableau, et le zoom le rend.
  //
  // ⚠️ **Le compte est en `visibleLength`, jamais en `.length`** (revue 26-3) : sur `.length`, la
  // garde laissait passer `Ér…` (NFD) et `A𝔅…` en croyant compter 3 lettres. Une garde qui compte
  // faux est pire qu'aucune garde : elle rend le moignon *certifié conforme*.
  //
  // ⚠️ **Le plancher est `minChars`, pas la constante horizontale** (26-4) : c'est le seul point
  // du module où l'orientation change quelque chose au dimensionnement. Réécrire `MIN_LABEL_CHARS`
  // en dur ici rendrait le plancher vertical **inerte sans qu'un type ne proteste**.
  //
  // ⚠️ **`tronque` est un FAIT ; `endsWith('…')` était une devinette** (revue 26-4). On écrit le
  // fait plutôt que le glyphe, parce que c'est `truncated` que `fitOrientedLabel` consomme — et LÀ,
  // la différence est réelle et mordante. Un nom complet finissant par `…` sort par la branche du
  // mot entier des deux politiques, avant d'arriver ici.
  // (Quand `tronque` est vrai, `text` finit par `…` — d'où le `- 1` qui retire l'ellipsis.)
  const tronque = text !== full
  if (text && !(tronque && visibleLength(text) - 1 < plancher)) {
    return { text, fontScreen, visible: true, truncated: tronque }
  }
  return masque()
}

/**
 * Politique **RÉTRÉCISSANTE** des trois surfaces pavées (Rayonnement, Empilement, Mosaïque), servie
 * par `fitLabel` et `fitOrientedLabel` : ÉCRIRE LE MOT ENTIER en remplissant l'espace disponible,
 * dans les bornes `[MIN, MAX]` de police.
 *
 * - `lengthScreen` = espace le long duquel court le texte (rayon = épaisseur d'anneau ; icicle = largeur).
 * - `crossScreen`  = espace PERPENDICULAIRE (largeur d'arc ≈ hauteur dispo pour la police ; icicle = hauteur).
 *
 * La police est le min de (ce qu'il faut pour écrire tout le mot sur `lengthScreen`) et (ce que `crossScreen`
 * autorise en hauteur), plafonné à `MAX`. Si le mot entier tient à ≥ `MIN` → on l'écrit ; sinon on tronque
 * à `MIN` (si la hauteur le permet) ; sinon on masque.
 *
 * - `minChars` (story 26-4, D5) = plancher de sens applicable : `MIN_LABEL_CHARS` (3, horizontal) ou
 *   `MIN_LABEL_CHARS_VERTICAL` (8) pour un label COUCHÉ. Un paramètre, jamais une seconde fonction.
 *
 * ⚠️ C'était le corps de `fitRadialLabel` jusqu'à `backlog-couronne-labels-2`, déplacé sans changer
 * une valeur : la Couronne, son seul appelant direct, est passée à la taille imposée.
 */
function ajusterRetrecissant(
  input: string,
  lengthScreen: number,
  crossScreen: number,
  minChars: number
): RadialLabelFit {
  const e = preparer(input, lengthScreen, crossScreen, minChars)
  if (!e) return masque()

  const fontForFull = lengthScreen / Math.max(e.fullLength * CHAR_RATIO, 1)
  const fontForHeight = crossScreen * HEIGHT_FILL
  const fontScreen = Math.min(fontForFull, fontForHeight, MAX_FONT_SCREEN)

  if (fontScreen >= MIN_FONT_SCREEN) return { text: e.full, fontScreen, visible: true, truncated: false }

  // Mot entier trop long pour une police lisible → tronquer à MIN (si la hauteur autorise MIN).
  // Entrer ici suppose `fontForFull < MIN`, soit `maxChars < fullLength` : la coupe a forcément lieu.
  if (fontForHeight >= MIN_FONT_SCREEN) return tronquer(e.full, lengthScreen, MIN_FONT_SCREEN, e.plancher)
  return masque()
}

/**
 * Story `backlog-couronne-labels-2` (D2-3) — politique à **TAILLE IMPOSÉE** de la Couronne : le
 * libellé s'écrit à `fontScreen` (la taille de son RÔLE), jamais à une autre.
 *
 *  1. épaisseur insuffisante (`crossScreen × HEIGHT_FILL < fontScreen`) ⇒ masqué ;
 *  2. le mot entier tient sur `lengthScreen` à `fontScreen` ⇒ entier ;
 *  3. sinon troncature à `fontScreen`, sous le même plancher de sens ⇒ tronqué, ou masqué.
 *
 * ⭐ **Pourquoi la Couronne ne rétrécit plus.** Sur une surface pavée, rétrécir un nom n'empiète sur
 * personne : chaque case porte le sien, et sa taille dit la taille de la case. Sur la Couronne les
 * noms d'un même anneau sont posés côte à côte dans du vide, et le rétrécissement fabriquait une
 * hiérarchie qui n'existe pas : `Sphaerodactylidae` en 7 px à côté de `Bufonidés` en 15 (capture du
 * 2026-10-27). Une abréviation dit « zoome ou survole » ; une petite police disait « moins important ».
 *
 * ⛔ **Jamais un `fontScreen` différent de celui demandé**, et pas de rétrécissement « juste pour la
 * frange » : sur une frange dense, des familles écrites hier en 7 px sont masquées au repos. C'est
 * le prix assumé (cadrage DC-3), et le zoom les rend.
 *
 * ⚠️ Le nom est conservé (la Couronne en est le seul appelant ; une fonction sœur aurait laissé
 * l'ancienne en code mort). La politique rétrécissante vit dans `ajusterRetrecissant`, derrière
 * `fitLabel`.
 */
export function fitRadialLabel(
  input: string,
  fontScreen: number,
  lengthScreen: number,
  crossScreen: number,
  minChars: number = MIN_LABEL_CHARS
): RadialLabelFit {
  if (!(fontScreen > 0)) return masque()
  const e = preparer(input, lengthScreen, crossScreen, minChars)
  if (!e || crossScreen * HEIGHT_FILL < fontScreen) return masque()
  if (e.fullLength * CHAR_RATIO * fontScreen <= lengthScreen) {
    return { text: e.full, fontScreen, visible: true, truncated: false }
  }
  return tronquer(e.full, lengthScreen, fontScreen, e.plancher)
}

/** Boîte disponible en coordonnées SVG (non scalées). `length` = axe d'écriture, `cross` = perpendiculaire. */
export interface LabelBox {
  length: number
  cross: number
}

/**
 * Story 26-8 (D4) — **point d'entrée unique** du dimensionnement de label des surfaces PAVÉES
 * (politique rétrécissante, `ajusterRetrecissant`), qui porte le `scale` **dans** la fonction, au
 * lieu de le laisser à chaque appelant.
 *
 * `scale` = scale **ABSOLU** du viewport (`PanZoomScaleContext`) — c'est le contre-scale de police,
 * pas le zoom relatif du LOD. Retourne un fit en px **ÉCRAN**.
 *
 * ⚠️ Byte-équivalent aux appels d'origine (les deux appelants faisaient déjà `× scale` à la main) :
 * le bénéfice est qu'un 3ᵉ appelant (26-9, Mosaïque) ne peut plus l'oublier.
 */
export function fitLabel(
  box: LabelBox,
  text: string,
  scale: number,
  minChars: number = MIN_LABEL_CHARS
): RadialLabelFit {
  return ajusterRetrecissant(text, box.length * scale, box.cross * scale, minChars)
}

// ─────────────────────────────────────────────────────────────────────────────
// 1b. ORIENTATION du label — story 26-4 (ADR-26-14)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Story 26-4 — **rapport hauteur/largeur minimal pour qu'une case mérite un label couché.**
 *
 * ⚠️ **Seul paramètre VISUEL de la story, tranché DEVANT L'ÉCRAN (méthode Q8)** — pas au papier :
 * `1,6` et `2,0` ont été instrumentés tous les deux, capturés et comptés.
 *
 * ⭐ **Le résultat mesuré est que l'arbitrage est VIDE** : sur 5 paliers de zoom (fit → ×4,3), les
 * deux valeurs décident la MÊME orientation pour CHAQUE label — empreintes ordonnées identiques
 * hash pour hash. La population des cases est bimodale (271 sur 285 ont `h/w ≥ 4`, 6 sont plus
 * larges que hautes) ; la bande `[1,6 ; 2,0[` ne contient **qu'une seule case** (`ordre:Araneae`,
 * `h/w = 1,83`), qui écrit de toute façon **à plat** parce que son nom entier tient en largeur —
 * la branche 2 tranche avant que le ratio ne soit consulté. *(Instrument non vacu : à `ratio = 12`,
 * les 4 empreintes zoomées changent.)*
 *
 * ⇒ **`2,0` retenu, et le départage se fait donc sur ce que la valeur PROTÈGE, pas sur ce qu'elle
 * change** : elle est la garde la plus stricte, à coût mesuré nul. L'unique occupante de la bande
 * est exactement le cas que D7 nomme — une case qui basculerait « pour gagner 3 px » **le jour où
 * son nom cesserait de tenir en largeur** (nom vernaculaire plus long, autre tenant, autre filtre,
 * autre largeur de cadre). ⚠️ **Aujourd'hui elle ne bascule à AUCUN des deux réglages** — son nom
 * entier tient, donc la branche 2 la retient avant le ratio. Une version antérieure de ce
 * commentaire écrivait « à `1,6` elle se coucherait », ce que la phrase précédente contredit :
 * corrigé en revue 26-4. Le choix porte sur la marge future, pas sur un effet observable ce jour.
 *
 * ⚠️ **Les tests verrouillent la FORME de la règle (l'ordre des 4 branches, l'existence d'une zone
 * tampon), jamais cette valeur** : figer un réglage visuel dans un test transformerait un arbitrage
 * en contrat, et la revue navigateur ne pourrait plus l'ajuster sans faire rougir la suite. ⚠️ La
 * réciproque vaut depuis 26-13 (AC-8) : cette valeur, elle, est verrouillée **contre le
 * changement** — la story qui a retiré le LOD par rang n'a pas rouvert les planchers.
 */
export const VERTICAL_RATIO = 2.0

/** Boîte RECTANGULAIRE d'une case, en coordonnées SVG (non scalées) — l'orientation n'est pas encore décidée. */
export interface RectBox {
  w: number
  h: number
}

/** `'none'` ⇒ la case ne peut honnêtement porter aucun texte : on n'écrit rien. */
export type LabelOrientation = 'horizontal' | 'vertical' | 'none'

export interface OrientedLabelFit {
  orientation: LabelOrientation
  fit: RadialLabelFit
}

/**
 * ⚠️ **Gelé (`Object.freeze`) parce qu'il est PARTAGÉ par toutes les cases `'none'` d'un rendu.**
 * `RadialLabelFit` n'étant pas `readonly`, un appelant qui « normaliserait » son résultat en place
 * empoisonnerait tous les labels masqués du processus — panne globale, muette, et impossible à
 * relier à sa cause. Le gel la transforme en erreur immédiate (`TypeError` en mode strict).
 */
const HIDDEN_FIT: RadialLabelFit = Object.freeze({
  text: '',
  fontScreen: 0,
  visible: false,
  truncated: false,
})

/**
 * Story 26-4 (ADR-26-14, AC-4b) — **l'orientation d'un label est dictée par la CASE, pas par le
 * texte ni par un réglage.** Règle en 4 branches, **ordre strict, premier vrai gagne** :
 *
 * | # | Condition | Résultat |
 * |---|---|---|
 * | 1 | `w ≥ h` | HORIZONTAL (ellipsis si besoin) — ou `'none'` si même tronqué il ne tient pas. Aucune case large ne se couche. |
 * | 2 | le mot ENTIER tient en largeur | HORIZONTAL, même si `h > w`. On ne tourne jamais par confort. |
 * | 3 | rotation autorisée **et** `h ≥ VERTICAL_RATIO × w` **et** le fit vertical est visible | VERTICAL −90° |
 * | 4 | sinon | l'horizontal s'il est visible (donc tronqué), sinon RIEN |
 *
 * ⚠️ **La branche 2 exige de distinguer « visible » de « non tronqué »** : `fit.visible` couvre
 * aussi le cas tronqué. Le prédicat est `visible && !truncated` — surtout PAS `fit.text === texte`
 * (`fitLabel` normalise en NFC en tête : le texte rendu peut différer de l'entrée sans qu'une
 * lettre manque), et **plus** `!text.endsWith('…')`, qui était la version d'origine.
 *
 * ⭐ **Pourquoi `endsWith('…')` a sauté** (revue 26-4) : il ne mesure pas la troncature, il mesure
 * un glyphe. Un libellé qui se **termine** par `…` — les traductions de `TAXON_LABELS_FR` sont un
 * univers ouvert, enrichi par PR instance par instance — était classé « tronqué » et **couché**
 * alors qu'il tenait entier, à la police plafond. Vérifié : `{w: 70, h: 200}` + `'Aves…'` donnait
 * `vertical` là où l'horizontal rendait le mot complet. Le fait est désormais porté par
 * `RadialLabelFit.truncated`, décidé là où la coupe a lieu.
 *
 * ⚠️ **La branche 4 est celle qui surprend, et elle est VOULUE** : dans la zone tampon (`h > w` mais
 * `h < VERTICAL_RATIO × w`), on garde `Rhyparochrom…` **horizontal** plutôt que
 * `Rhyparochromidae` **vertical entier**. On ne fait pas pencher la tête du lecteur pour gagner
 * trois pixels ; c'est le rythme de la page qui est protégé, pas le compte de labels.
 *
 * ⚠️ **La branche 1 est une ceinture, pas une bretelle.** Tant que `VERTICAL_RATIO ≥ 1`, le test de
 * ratio de la branche 3 la rend arithmétiquement redondante — elle existe pour que **baisser le
 * ratio sous 1 ne puisse jamais coucher une case large**. Dit ici parce qu'un lecteur qui la croit
 * active se tromperait sur ce que mesure la table de tests.
 *
 * ⭐ **C'est pourquoi `opts.ratio` existe** (revue 26-4) : sans point d'injection, la branche 1
 * était **supprimable sans faire rougir un seul test** — vérifié par mutation, deux fois (retrait
 * complet, puis borne rendue exclusive `w > h` : 127/127 verts dans les deux cas). Une ceinture
 * qu'aucun test ne peut serrer n'est pas une garde, c'est une décoration. Le paramètre n'ouvre
 * **aucun réglage produit** : le composant ne le passe jamais, le défaut est `VERTICAL_RATIO`, et
 * son seul appelant hors défaut est le test qui abaisse le ratio sous 1 pour vérifier que la
 * branche 1 tient.
 *
 * ⚠️ **Boîte non finie (`NaN`/`Infinity`) ⇒ `'none'`.** `NaN <= 0` vaut `false` : la garde d'entrée
 * de `fitLabel` ne l'attrape PAS, et un `NaN` propagé jusqu'au composant y rendrait un
 * `<text x="NaN" transform="rotate(-90, NaN, NaN)">` — présent dans le DOM, invisible à l'écran,
 * et comptabilisé « rendu » par tout recensement. Exactement le mode d'échec muet qu'AC-4c cherche
 * à fermer côté ancrage ; il se ferme ici, à la source.
 *
 * ⚠️ **Le padding suit l'AXE D'ÉCRITURE** (D8) : `LABEL_PAD` est retiré de la LARGEUR en horizontal,
 * de la HAUTEUR en vertical. Réutiliser une réserve horizontale sur la hauteur laisserait un nom
 * qui ment ; introduire une seconde valeur serait un réglage gratuit.
 *
 * Fonction **pure**, en px ÉCRAN via `scale` — donc un couloir muet au fit retrouve son nom quand le
 * zoom l'élargit (promesse ADR-26-10 : « le vide n'est jamais un trou »).
 */
export function fitOrientedLabel(
  box: RectBox,
  text: string,
  scale: number,
  opts: { verticalAllowed: boolean; ratio?: number }
): OrientedLabelFit {
  const { w, h } = box
  const ratio = opts.ratio ?? VERTICAL_RATIO
  const NONE: OrientedLabelFit = { orientation: 'none', fit: HIDDEN_FIT }

  // Garde de finitude — voir le ⚠️ du docstring : `NaN` traverse `lengthScreen <= 0`.
  if (!Number.isFinite(w) || !Number.isFinite(h) || !Number.isFinite(scale)) return NONE

  const horizontal = fitLabel({ length: w - LABEL_PAD, cross: h }, text, scale)
  const repliHorizontal: OrientedLabelFit = horizontal.visible
    ? { orientation: 'horizontal', fit: horizontal }
    : NONE

  // Branche 1 — aucune case au moins aussi large que haute ne se couche.
  if (w >= h) return repliHorizontal

  // Branche 2 — le mot ENTIER tient en largeur : on ne tourne jamais par confort.
  if (horizontal.visible && !horizontal.truncated) {
    return { orientation: 'horizontal', fit: horizontal }
  }

  // Branche 3 — couloir franchement plus haut que large, rotation autorisée, et le vertical honore
  // son propre plancher (8 caractères réels).
  if (opts.verticalAllowed && h >= ratio * w) {
    const vertical = fitLabel({ length: h - LABEL_PAD, cross: w }, text, scale, MIN_LABEL_CHARS_VERTICAL)
    if (vertical.visible) return { orientation: 'vertical', fit: vertical }
  }

  // Branche 4 — zone tampon, rotation interdite, ou vertical sous son plancher : l'horizontal
  // tronqué s'il tient, sinon rien.
  return repliHorizontal
}

import { ESPECE_LEAF_PITCH } from './treeNaturalSize'

// ─────────────────────────────────────────────────────────────────────────────
// 2a. Révélation par niveau — ARBRE (`?repr=tree`), barème RELATIF AU FIT
//     ex-`treeLabelThreshold.ts` (barème absolu), réindexé le 2026-07-29
// ─────────────────────────────────────────────────────────────────────────────

/*
 * Story prep-postEpic10-2 (D4) — fonction **pure** pilotant la visibilité d'un label de l'arbre du
 * vivant `/especes` selon sa profondeur taxonomique et le zoom courant.
 *
 * Intention (inchangée) : « seuil de visibilité ». Loin (dézoomé) → seuls les niveaux hauts
 * (Règne/Phylum) sont lisibles, ce qui évite le mur de texte ; en zoomant, les niveaux profonds
 * apparaissent progressivement.
 *
 * `level` suit la convention `TaxonDatum.level` : 0=Vivant, 1=Règne, 2=Phylum, 3=Classe, 4=Ordre,
 * 5=Famille.
 *
 * ⭐⭐ **L'INDEX A CHANGÉ le 2026-07-29 : `scale` ABSOLU → `z = scale / fitScale`** (revue navigateur
 * du porteur, captures `?repr=tree` à l'appui — *« lorsque je zoom un peu, les labels des classes
 * apparaissent »*). Ce n'était pas un seuil mal réglé mais un seuil mal **indexé** :
 *
 *   fit de l'Arbre sur l'écran du porteur = min(1149 × 0,94 / 910 ; 582 × 0,94 / 822) = **0,665**
 *   seuil Classe (ancien, absolu)                                                    = **0,70**
 *
 * Il ratait les labels de 5 %. Un cadre 30 px plus haut et le défaut n'existait pas : le `fitScale`
 * de l'Arbre dépend du CADRE, du TENANT et du FILTRE (0,15 à ~2,7), là où celui de l'Empilement et
 * du Rayonnement vaut toujours ≈ 0,94. Le premier bug rapporté sur ce sujet aurait été
 * irreproductible — il l'a d'ailleurs été pendant plusieurs mois.
 *
 * ⛔ **L'en-tête de ce fichier a longtemps dit que les deux barèmes « ne fusionnent pas ».** Cette
 * phrase est RÉVOQUÉE (arbitrage explicite du porteur, 2026-07-29) et le motif qu'elle invoquait —
 * « les seuils de l'Arbre sont calibrés à la main sur le cadrage focus à échelle fixe 1,1 » — est
 * précisément ce qui est remplacé ici, non par un autre nombre magique, mais par la garantie
 * structurelle `dansFocus` ci-dessous. Ne pas restaurer un barème absolu « pour recoller au focus ».
 */

/**
 * Zoom relatif minimal à partir duquel le label d'un niveau devient visible. **`z = 1` ⇔ « je vois
 * tout le dessin »**, quels que soient l'écran, le tenant et le filtre.
 *
 * ⭐ **Tous les seuils sont < 1, et c'est LA propriété qui répare le défaut rapporté** : au cadrage
 * initial, tout ce que la structure a rendu porte son nom, partout. Ce n'est pas « plus de LOD » —
 * hors focus, l'élagage s'arrête à `BASE_RENDER_DEPTH = 3` (Classe), donc les rangs 4 et 5 ne sont
 * même pas dans le DOM ; leurs seuils ne gouvernent que la fenêtre de transition d'un focus et le
 * jour où la profondeur de base descendrait.
 *
 * ⛔ **Ne pas relever ces valeurs vers 1 « pour aérer la vue d'ensemble ».** La vue d'ensemble est
 * bornée par la STRUCTURE (`pruneFocusAware`), pas par ce barème : le seul effet obtenu serait de
 * re-muter la Classe au cadrage initial, c'est-à-dire de rejouer exactement le défaut corrigé.
 */
const LEVEL_MIN_ZOOM: Record<number, number> = {
  0: 0, // Vivant (racine) — toujours
  1: 0, // Règne — toujours (vue d'ensemble)
  2: 0.35, // Phylum
  3: 0.5, // Classe — nommée au cadrage initial (z = 1) sur TOUT écran
  4: 0.75, // Ordre
  5: 0.85, // Famille
}

/**
 * Taille de police d'un label de l'Arbre, en **unités de CONTENU** (le `<Tree>` est rendu à taille
 * naturelle sous un viewport qui le scale) — revue navigateur du porteur, 2026-07-29 (2ᵉ passe) :
 * *« appliquer la couleur, la taille et le contour blanc des labels travaillés pour la Couronne »*.
 *
 * ```
 * fontContenu = min( MAX_FONT_SCREEN / scale , ESPECE_LEAF_PITCH × HEIGHT_FILL )
 *                    └─ taille écran constante ┘   └─ plafond de PLACE verticale ┘
 * ```
 *
 * ⚠️ **La Couronne, elle, impose une taille écran par RÔLE** (`fitRadialLabel`, story
 * `backlog-couronne-labels-2`) et masque ce qui n'a pas la place, sans ce second terme. L'Arbre ne peut pas la copier : ses feuilles sont espacées d'un pas
 * FIXE en unités de contenu (`ESPECE_LEAF_PITCH`), donc une police à taille écran constante grandit
 * *relativement au dessin* dès qu'on dézoome et fait **se chevaucher les noms**. Le `min` est ce qui
 * transpose l'intention (« des labels lisibles, à taille d'écran stable ») sous une contrainte que la
 * Couronne n'a pas. Divergence ASSUMÉE, pas un oubli de parité.
 *
 * ⭐ **Le régime nominal au cadrage initial est le PLAFOND DE PLACE**, pas le contre-scale : à
 * `scale ≈ 0,665`, la taille écran constante réclamerait ~22,6 unités pour un pas de 24. On y gagne
 * quand même ~×1,8 sur l'ancienne police en dur (11 unités ⇒ ~7 px à l'écran, sous le plancher de
 * lisibilité `MIN_FONT_SCREEN` du module).
 *
 * ⏳ **Valeur d'écran** : `HEIGHT_FILL` (0,82) est la constante maison de remplissage d'une boîte.
 * Si la densité paraît excessive en revue, c'est ce facteur — et non `ESPECE_LEAF_PITCH`, qui porte
 * la hauteur totale du dessin — qu'il faut baisser ici.
 */
export function especeTreeLabelFontSize(scale: number): number {
  const plafondDePlace = ESPECE_LEAF_PITCH * HEIGHT_FILL
  // `scale` non fini ou ≤ 0 ⇒ le contre-scale n'a pas de sens : on garde le seul terme défini.
  if (!Number.isFinite(scale) || scale <= 0) return plafondDePlace
  return Math.min(MAX_FONT_SCREEN / scale, plafondDePlace)
}

/** Options de révélation d'un label de l'Arbre. */
export interface LabelZoomOptions {
  /**
   * Le nœud appartient-il au sous-arbre FOCUS (lignée + descendance révélée) ? Si oui, son label
   * est écrit **quel que soit le zoom**.
   *
   * ⚠️ **Ce n'est pas une faveur, c'est la correction d'une double garde.** Un nœud n'est présent
   * sous focus que parce que `pruneFocusAware` l'a délibérément révélé (`focusRevealDepth`, story
   * 10-3) ; lui appliquer EN PLUS un seuil de zoom, c'est laisser deux gardes indépendantes décider
   * de la même chose — et elles se désaccordent, puisque le cadrage focus est à `scale` **absolu**
   * fixe (1,1) alors que le barème est relatif. Sur un petit arbre filtré (fit > 1,1), ce « focus »
   * est un DÉZOOM : le barème seul masquerait les familles à l'instant même où l'on vient de les
   * révéler. Verrouillé par deux tests jumeaux (constat + garantie).
   */
  dansFocus?: boolean
}

/**
 * `true` si le label d'un nœud de profondeur `level` doit être écrit au zoom **relatif au fit**
 * courant (`z`, cf. `PanZoomZoomContext`).
 *
 * Fonction pure — aucun effet de bord, testée unitairement.
 *
 * ⚠️ **`z = null` ou non fini → visible.** « Pas de mesure ⇒ pas de LOD ⇒ on ne masque rien » : même
 * patron que le défaut `null` du contexte (26-8 D3) et que `level` inconnu. Un défaut à `1`, ou un
 * `NaN` laissé passer dans la comparaison, ferait disparaître des noms hors viewport et dans les
 * tests de fit — silencieusement.
 */
export function labelVisibleAtRelativeZoom(
  level: number | undefined,
  z: number | null,
  opts?: LabelZoomOptions
): boolean {
  if (opts?.dansFocus) return true
  if (level === undefined) return true
  if (z === null || !Number.isFinite(z)) return true
  const min = LEVEL_MIN_ZOOM[level]
  if (min === undefined) return true
  return z >= min
}

// ─────────────────────────────────────────────────────────────────────────────
// 2b. Cohérence de PARENTÉ — les 4 SVG maison. Story 26-13 (AC-7)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Story 26-13 (AC-7) — **aucun nœud n'est étiqueté si son parent, présent à l'écran, ne l'est pas.**
 *
 * ⭐ **C'est la SEULE garde de cohérence qui reste** après le retrait du LOD par rang, et elle
 * n'existait pas avant : le barème la fournissait *gratuitement et par accident*. `nodeDepth <=
 * depth` est monotone en profondeur — refuser un parent refusait forcément ses enfants. En le
 * retirant on perd cette implication, et le mode d'échec est visuel, pas technique : une famille
 * riche est jugée sur son CARREAU ENTIER (`w × h`) là où son ordre parent l'est sur son seul
 * BANDEAU (`w × headerH ≤ w × 18`) — `Syrphidae` peut donc s'écrire dans un ordre resté anonyme.
 * Une précision sans repère : le lecteur voit un nom qu'il ne sait pas rattacher.
 *
 * ⚠️ **ZÉRO PARAMÈTRE, et ce n'est pas une coquetterie.** La règle est structurelle : elle se lit
 * entièrement dans l'ordre de la liste et les profondeurs. Un « plancher de parenté paramétré » (ne
 * contraindre qu'à partir de tel rang, tolérer tel écart) a été écarté et consigné en
 * `deferred-work.md` (`→ dette acceptée`) — il rouvrirait exactement le genre de curseur que cette
 * story ferme.
 *
 * ⚠️ **« Présent à l'écran » est essentiel.** Un parent ABSENT de la liste n'impose rien : la
 * racine `Vivant` est omise de tous les layouts, et un drill re-root renormalise la surface. Sans
 * cette clause, les nœuds de plus haut rang monté seraient tous masqués — un écran vide, en
 * silence. En pré-ordre DFS, « absent » se lit exactement `pile[d-1] === undefined`.
 *
 * @param depths profondeurs DANS LA VUE (`node.depth`), **dans l'ordre DFS PRÉ-ORDRE du layout** —
 *   c'est ce qui permet de retrouver le parent sans référence : le parent d'un nœud est le dernier
 *   nœud vu à `depth - 1`. Les 4 layouts (`buildTreemap`, `buildPartition`, `radialTreeLayout`)
 *   produisent cet ordre, et le documentent comme la clé de leur golden.
 * @param geometrique verdict de la garde A pour chaque nœud (le nom tient-il dans sa case ?).
 * @returns le verdict FINAL, même longueur, même ordre.
 */
export function appliquerParente(
  depths: ReadonlyArray<number | undefined>,
  geometrique: ReadonlyArray<boolean>
): boolean[] {
  const out: boolean[] = new Array(depths.length)
  // Dernier verdict rendu à chaque profondeur. `undefined` ⇒ aucun nœud vu à cette profondeur ⇒
  // parent absent de la vue ⇒ aucune contrainte.
  const pile: (boolean | undefined)[] = []
  for (let i = 0; i < depths.length; i++) {
    const d = depths[i]
    // Profondeur inutilisable : on ne fabrique pas de contrainte sur une donnée qu'on n'a pas. Même
    // discipline que `labelVisibleAtRelativeZoom(undefined) → true` — on ne masque jamais par défaut.
    //
    // ⚠️ **`Number.isInteger(d) && d >= 0`, pas `Number.isFinite(d)`.** Une profondeur fractionnaire
    // ou négative franchissait la garde `isFinite` puis atteignait `pile.length = d + 1`, qui exige
    // un entier non négatif : `appliquerParente([1, 1.5], …)` levait `RangeError: Invalid array
    // length` et faisait tomber la représentation entière dans son `DashboardErrorBoundary` — un
    // crash de carte pour une donnée que la branche voisine, elle, se contentait d'ignorer. Non
    // atteignable depuis d3 aujourd'hui (`node.depth` est toujours un entier ≥ 0), mais l'incohérence
    // entre les deux traitements était le vrai défaut. Trouvé en revue adverse (26-13).
    if (d === undefined || !Number.isInteger(d) || d < 0) {
      out[i] = geometrique[i]
      continue
    }
    const parent = pile[d - 1]
    out[i] = geometrique[i] && parent !== false
    pile[d] = out[i]
    // ⚠️ **Purger les profondeurs PLUS PROFONDES que `d`.** Sans ça, la pile garderait l'état d'une
    // branche précédente : un nœud à `depth 5` de la branche B lirait le verdict d'un `depth 4` de
    // la branche A, qui n'est pas son parent. Le pré-ordre garantit que tout ce qui est sous `d`
    // appartient à une branche déjà close.
    pile.length = d + 1
  }
  return out
}

// ─────────────────────────────────────────────────────────────────────────────
// SUPPRIMÉ EN 26-13 — le barème de profondeur des reprs `partition`
//
// `ZOOM_DEPTH_STEPS` · `ZOOM_DEPTH_HYSTERESIS` · `BASE_VISIBLE_DEPTH` · `MAX_VISIBLE_DEPTH` ·
// `stepForDepth` · `visibleDepth` · `nextVisibleDepth` · `labelAllowedAtDepth` ·
// `VERTICAL_MIN_DEPTH` · `verticalAllowedAtDepth` vivaient ici (26-8, 26-4).
//
// ⛔ **Ne pas les rétablir, même « au cas où ».** Un export mort dans un module pur partagé n'est
// pas neutre : il est découvrable, il est testé, donc il a l'air sain — et le prochain qui pave une
// surface l'importe parce qu'il est là, réintroduisant le proxy cassé sans qu'aucun test ne
// rougisse. Motif complet dans l'en-tête du fichier ; `git log` porte le code.
// ─────────────────────────────────────────────────────────────────────────────
