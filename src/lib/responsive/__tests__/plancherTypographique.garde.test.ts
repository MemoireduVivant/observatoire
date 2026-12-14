// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-1.6 (V1) — **AC1/AC2/AC3, garde du PLANCHER TYPOGRAPHIQUE du chrome DOM.**
 *
 * ## La règle défendue (D1)
 *
 * > **Tout texte de chrome DOM des surfaces visiteur est à 12 px minimum.**
 *
 * Les tailles **calculées** par un algorithme d'ajustement (`labelFit`, D3) et les tailles
 * **internes aux graphiques SVG** sont hors de cette règle : elles ont leur propre plancher,
 * que cette story ne pose pas.
 *
 * ## Pourquoi la formulation du cadrage a été REMPLACÉE (F2)
 *
 * Le cadrage tolérait « 11 px pour les seuls ticks d'axe ». Mesuré le 2026-09-05 : **zéro** des
 * 43 `text-[11px]` du dépôt ne rend un tick d'axe ni un libellé SVG. Nivo ne consomme pas de
 * `className` — ses tailles passent par `theme={{ axis: { ticks: { text: { fontSize } } } }}`
 * en JavaScript. Une exemption écrite sur la classe Tailwind n'aurait donc exempté **AUCUNE
 * occurrence réelle**, tout en laissant l'intégralité des vrais ticks hors du champ de la
 * garde : verte, avec un inventaire faux, et la conviction que le sujet est traité.
 *
 * ## Deux canaux, parce qu'un seul en raterait huit sur quarante-sept (D2)
 *
 * 1. **classes Tailwind** — `text-[Npx]` sous 12, et `text-[Xrem]` sous 0.75 (sans quoi
 *    `text-[0.65rem]`, seule occurrence de sa forme, passerait).
 * 2. **`fontSize` en DOM** — en lisant un **NOMBRE**, jamais une suite de chiffres : un motif
 *    `\d+` sur `fontSize: 11.5` capture « 11 » et le juge conforme à un seuil « ≥ 11 ».
 *    Sept sites de chrome de représentation vivent exclusivement dans ce canal (F4).
 *
 * ## ⚠️ ANGLES MORTS — consignés, jamais masqués (doctrine INV-003/INV-007)
 *
 * - **Le défaut Nivo implicite à 11 px** (F3). ~20 graphiques passent `axisBottom`/`axisLeft`
 *   sans aucun prop `theme` et héritent de `fontSize: 11`. Le dépôt n'a **aucun thème Nivo
 *   partagé** : la tolérance est l'état de fait, elle n'est écrite nulle part, et un `theme`
 *   posé demain à `fontSize: 9` ne ferait rougir personne. Report : `28-1.6-B`.
 * - **Les tailles CALCULÉES** — `ObsMapLayers.ts` (`label.length > 3 ? 10 : 12`) : invisible à
 *   tout grep littéral.
 * - **Les chaînes HTML** — `ObsMapLayers.ts` (`font-size="9"` dans un marqueur construit).
 * - **Les six classes SURCHARGEANTES de `globals.css`** (F6). Le bloc `@layer utilities` de
 *   `globals.css:660+` est émis APRÈS les utilitaires Tailwind : à spécificité égale (0-1-0),
 *   `.data-label-unified` (14 px), `.data-label` (16), `.data-label-selected` (12),
 *   `.nav-button-label` (14), `.species-count-title` (`1.1em`) **battent** un `text-xs`
 *   co-présent. Symétriquement, les classes du bloc `@layer components` (`.badge-modern` 12 px,
 *   `.btn-modern` 14, `.input-modern` 14) **perdent** contre les utilitaires : deux blocs, deux
 *   comportements OPPOSÉS, et le grep ne voit ni l'un ni l'autre. ⚠️ Bonne nouvelle mesurée :
 *   aucune règle de `globals.css` ne descend SOUS 12 px — le CSS global n'est donc pas une
 *   source de violation, seulement un **masque** sur des violations apparentes.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const RACINE_SRC = path.join(__dirname, '..', '..', '..')

/** Le plancher, en pixels CSS. `text-xs` **est** 12 px — et c'est le vocabulaire du dépôt
 *  (485 occurrences). ⛔ Pas de `text-[12px]` : ce serait un second vocabulaire. */
const PLANCHER_PX = 12

/**
 * **Hors périmètre par la SURFACE** (D2). Ces chemins ne sont pas des exemptions de règle :
 * la règle n'y a pas de sens.
 * - `/admin/*` : R7 de l'Epic, « ni corrigé, ni gardé, ni mesuré ».
 * - `dashboards/presentation/` : l'intérieur des graphiques SVG (D1).
 *
 * ⛔ **`components/export/` N'EST PLUS exclu en bloc, et c'était un trou réel** (revue
 * adverse, 2026-09-05). §Hors périmètre de la story le demandait pourtant noir sur blanc :
 * les fichiers de capture y sont « **nommés** pour que la garde les exempte **explicitement
 * et non par accident de chemin** ». Le préfixe de dossier emportait en réalité tout le
 * chrome à l'écran du même répertoire — `ShareExportModal`, `ChartDataTable`, `PinModal`,
 * `PartagerTab` —, c'est-à-dire des modales que le visiteur LIT, conformes aujourd'hui et
 * que plus rien n'y tenait. L'exclusion est donc redescendue au FICHIER (ci-dessous).
 */
const HORS_PERIMETRE: readonly string[] = [
  'app/admin/',
  'components/admin/',
  'app/api/territoires/badge/',
  'components/dashboards/presentation/',
]

/**
 * **Hors périmètre par la SURFACE, fichier par fichier** : la chaîne de CAPTURE. Ces
 * composants ne sont pas lus à l'écran, ils sont peints dans une image (PDF, PNG) : un
 * plancher exprimé en pixels d'écran n'y a pas de sens, et leurs `fontSize` sont des points
 * de rendu.
 *
 * ⚠️ **`BadgeTerritoireCard` est le cas limite, et il est ASSUMÉ, pas ignoré.** Contrairement
 * aux `*PDFDocument`, il a **deux** usages : il peint le PNG de `/api/territoires/badge`,
 * **et** il est rendu en aperçu, à l'écran, dans la modale Partager (`AutresFacons.tsx:124`),
 * sous un `transform: scale(0.9)` qui porte ses `fontSize: 9` et `8` à **8,1 et 7,2 px
 * effectifs**. C'est bien une violation du plancher, sur une surface visiteur. Elle n'est pas
 * corrigée ici parce que le remède changerait **l'image produite** pour tout tenant ayant déjà
 * embarqué le badge — décision de produit, pas de développement. ⇒ Consignée en `deferred-work.md`
 * (`28-1.6-E`) plutôt que tue, et l'aperçu reste la seule surface concernée.
 */
const CHAINE_DE_CAPTURE: readonly string[] = [
  'components/export/BadgeTerritoireCard.tsx',
  'components/export/ExportFooter.tsx',
  'components/export/ChartExportCard.tsx',
]

/**
 * **Le reste de la chaîne de capture se reconnaît à sa NATURE, pas à son chemin ni à son nom.**
 *
 * Un composant `@react-pdf/renderer` ne produit pas de DOM : son `fontSize` est un **point de
 * rendu** dans un document PDF, et un plancher exprimé en pixels d'écran n'y veut rien dire.
 * Le prédicat porte donc sur l'IMPORT, seul fait qui distingue les deux mondes.
 *
 * ⛔ **Pourquoi un prédicat et pas la liste des huit fichiers d'aujourd'hui.** Une liste se
 * périme au neuvième `*PDFDocument`, et son échec est du **mauvais côté** : la garde rougirait
 * sur un fichier sans faute, l'auteur ajouterait une ligne d'exclusion sans réfléchir, et
 * l'exclusion par accident reviendrait par la porte de service. Le prédicat, lui, ne peut pas
 * se tromper de monde : un composant DOM qui n'importe pas `@react-pdf/renderer` reste gardé,
 * **où qu'il vive** — y compris dans `components/export/`, ce que la première version de cette
 * garde ne faisait pas.
 */
const IMPORTE_REACT_PDF = /from\s+['"]@react-pdf\/renderer['"]/

/**
 * **Exemptions NOMMÉES de D3** — les tailles produites par l'ajustement de label.
 *
 * ⛔ **Ce n'est pas un renoncement.** `MIN_FONT_SCREEN = 7` produit une taille **calculée pour
 * qu'un label tienne dans une case**, dont la surface dépend de la donnée du tenant et du zoom
 * du visiteur. Lui imposer 12 px ne rend rien lisible : cela fait **déborder** le label de sa
 * case, c'est-à-dire réintroduire, à l'intérieur du graphique, exactement le défaut que la
 * Phase 1 vient de fermer à l'échelle de la page. Et cela casserait ~40 tests livrés.
 *
 * ⛔ **Par NOM DE FICHIER, jamais par motif de chemin large** (un `dashboards` nu) : la moitié
 * des sites de chrome de F4 y vit et doit rester gardée. Un test négatif plus bas le verrouille.
 */
const EXEMPTIONS_LABELFIT: readonly string[] = [
  'lib/especes/labelFit.ts',
  'components/dashboards/representations/TreemapChart.tsx',
  'components/dashboards/representations/PartitionChart.tsx',
  'components/dashboards/representations/SunburstChart.tsx',
  'components/dashboards/representations/RadialTreeChart.tsx',
  'components/dashboards/TreeTaxonomique.tsx',
]

/** Valve de ligne, lue sur la ligne **BRUTE** : elle vit dans le commentaire que
 *  `stripComments` vient précisément d'effacer. */
const VALVE = /plancher-typo-exempt:/

/**
 * ⚠️ **Le groupe capturant lit un NOMBRE, pas une suite de chiffres** (piège décimal, F4).
 * `(\d+(?:\.\d+)?)` capture `11.5` en entier ; un `\d+` nu en aurait tiré « 11 ».
 */
const MOTIF_TW = /text-\[(\d+(?:\.\d+)?)(px|rem)\]/g
/** Les deux formes du canal DOM : objet `style` et prop JSX. */
const MOTIF_FONTSIZE = /fontSize\s*[:=]\s*\{?\s*(\d+(?:\.\d+)?)\s*[},;\s]/g
/**
 * ⛔ **Troisième forme, et elle était un angle mort MUET** (revue adverse, 2026-09-05) :
 * `fontSize: '10px'` — la valeur entre quotes. Le motif ci-dessus exige un chiffre juste
 * après `:` ou `=` ; un `'` ne matche pas, donc aucune violation n'était rapportée. La forme
 * n'est pas hypothétique : `app/global-error.tsx` l'utilise **exclusivement** (`'1.25rem'`,
 * `'0.875rem'`, `'0.75rem'`), et ce fichier est DANS le périmètre gardé. Un `'10px'` y aurait
 * été posé sans un mot. On accepte `px` et `rem` — les autres unités restent consignées comme
 * angle mort en tête de fichier, faute d'occurrence à mesurer.
 */
const MOTIF_FONTSIZE_CHAINE = /fontSize\s*[:=]\s*\{?\s*['"`](\d+(?:\.\d+)?)(px|rem)['"`]/g

type Violation = { site: string; valeur: number; extrait: string }

/** Forme PURE — la MÊME fonction sert le disque et le témoin injecté en mémoire (AC2d). */
export function violations(fichiers: { chemin: string; contenu: string }[]): Violation[] {
  const out: Violation[] = []
  for (const f of fichiers) {
    const brutes = f.contenu.split('\n')
    stripComments(f.contenu)
      .split('\n')
      .forEach((ligne, i) => {
        if (VALVE.test(brutes[i] ?? '')) return
        for (const m of ligne.matchAll(MOTIF_TW)) {
          const px = m[2] === 'rem' ? Number(m[1]) * 16 : Number(m[1])
          if (px < PLANCHER_PX) out.push({ site: `${f.chemin}:${i + 1}`, valeur: px, extrait: m[0] })
        }
        for (const m of ligne.matchAll(MOTIF_FONTSIZE)) {
          const px = Number(m[1])
          if (px < PLANCHER_PX) out.push({ site: `${f.chemin}:${i + 1}`, valeur: px, extrait: m[0].trim() })
        }
        for (const m of ligne.matchAll(MOTIF_FONTSIZE_CHAINE)) {
          const px = m[2] === 'rem' ? Number(m[1]) * 16 : Number(m[1])
          if (px < PLANCHER_PX) out.push({ site: `${f.chemin}:${i + 1}`, valeur: px, extrait: m[0].trim() })
        }
      })
  }
  return out
}

function fichiersTs(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      fichiersTs(p, acc)
    } else if (/\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

const EXCLUS = [...HORS_PERIMETRE, ...CHAINE_DE_CAPTURE, ...EXEMPTIONS_LABELFIT]
const CORPUS = fichiersTs(RACINE_SRC)
  .map((abs) => ({ chemin: path.relative(RACINE_SRC, abs).split(path.sep).join('/'), abs }))
  .filter(({ chemin }) => !EXCLUS.some((x) => chemin === x || chemin.startsWith(x)))
  .map(({ chemin, abs }) => ({ chemin, contenu: fs.readFileSync(abs, 'utf8') }))
  .filter(({ contenu }) => !IMPORTE_REACT_PDF.test(contenu))

describe('28-1.6 / AC1 — le plancher de 12 px est atteint sur les surfaces visiteur', () => {
  it('⛔ ZÉRO texte de chrome DOM sous 12 px, hors valve (égalité stricte)', () => {
    const v = violations(CORPUS)
    const rapport = v.map((x) => `${x.site}  ${x.extrait} (${x.valeur} px)`).join('\n')
    // Une garde qui démarre à 40 violations est un backlog déguisé : la valeur de départ EST 0.
    expect(v, `\n${v.length} violation(s) du plancher :\n${rapport}\n`).toHaveLength(0)
  })

  it('le corpus scanné n’est pas vide (une garde qui ne lit rien est verte et fausse)', () => {
    expect(CORPUS.length).toBeGreaterThan(300)
  })
})

describe('28-1.6 / AC2 — la garde couvre les deux canaux et ne se laisse pas berner', () => {
  const scan = (contenu: string) => violations([{ chemin: 'temoin.tsx', contenu }])

  it('(a) refuse `fontSize: 11.5` — le piège décimal ne la fait pas conclure « ≥ 11 »', () => {
    const v = scan('const s = { fontSize: 11.5 }\n')
    expect(v).toHaveLength(1)
    expect(v[0].valeur).toBe(11.5)
  })

  it('(a bis) refuse aussi la forme JSX `fontSize={9}`', () => {
    expect(scan('<text fontSize={9} />\n')).toHaveLength(1)
  })

  it('(b) refuse `text-[0.7rem]` — le canal `rem` n’est pas un oubli', () => {
    const v = scan('<p className="text-[0.7rem]" />\n')
    expect(v).toHaveLength(1)
    expect(v[0].valeur).toBeCloseTo(11.2)
  })

  it('(b bis) accepte `text-xs`, `text-[12px]` et `text-[0.75rem]` — 12 px EST conforme', () => {
    expect(scan('<p className="text-xs text-[12px] text-[0.75rem]" />\n')).toHaveLength(0)
  })

  it('(c) IGNORE une occurrence en COMMENTAIRE (aucune valve requise)', () => {
    expect(scan('// la primitive rend en `text-[11px]`, fontSize: 9\n')).toHaveLength(0)
    expect(scan('/* h-6, text-[10px] */\nconst a = 1\n')).toHaveLength(0)
  })

  it('(c bis) la valve libère une ligne, et SEULEMENT la sienne', () => {
    const v = scan(
      'const a = { fontSize: 9 } // plancher-typo-exempt: témoin\nconst b = { fontSize: 9 }\n'
    )
    expect(v).toHaveLength(1)
    expect(v[0].site).toBe('temoin.tsx:2')
  })

  it('(d) anti-tautologie — le rideau MORD sur un témoin, avec la même fonction pure', () => {
    // Rétro Epic 25, B2 : une assertion d'absence exige une assertion-témoin. Sans elle, un
    // motif qui ne compile sur rien est vert et faux le jour de sa naissance.
    const temoin = [
      '<span className="text-[9px]">a</span>',
      '<span className="text-[10px]">b</span>',
      '<span className="text-[11px]">c</span>',
      '<span className="text-[0.65rem]">d</span>',
      '<span style={{ fontSize: 10.5 }}>e</span>',
    ].join('\n')
    expect(violations([{ chemin: 't.tsx', contenu: temoin }])).toHaveLength(5)
  })

  it('(d bis) le numéro de ligne rapporté est JUSTE malgré le découpage des commentaires', () => {
    const v = scan('/* bloc\n   sur trois\n   lignes */\n<p className="text-[9px]" />\n')
    expect(v[0].site).toBe('temoin.tsx:4')
  })
})

/**
 * **Le troisième canal, celui que la story a failli manquer** (F6, T3).
 *
 * `globals.css` ouvre QUATRE blocs de couche, et deux d'entre eux se comportent à l'INVERSE
 * l'un de l'autre. Les classes du second bloc `@layer utilities` (`:657+`) sont émises APRÈS
 * les utilitaires Tailwind : à spécificité égale (0-1-0), la plus tardive gagne, donc
 * `.data-label-unified` (14 px) **bat** un `text-xs` co-présent. Celles du bloc
 * `@layer components` (`:217`), elles, **perdent** contre le même utilitaire.
 *
 * ⚠️ **C'est cette asymétrie qui rendait FAUSSE l'explication de `28-1.1-B`** — laquelle
 * attribuait le défaut à un `@layer components` qui aurait gagné, c'est-à-dire l'inverse de la
 * réalité mesurée. Sa MESURE (14 px rendus au lieu de 12) était juste ; sa CAUSE ne l'était pas.
 *
 * Aujourd'hui aucune règle de `globals.css` ne descend sous 12 px : le CSS global n'est donc
 * pas une source de violation, seulement un **masque** sur des violations apparentes. Ce
 * rideau défend ce fait, parce qu'il n'est vrai que jusqu'à la prochaine règle ajoutée : un
 * `.x { font-size: 10px }` posé demain dans le bloc `utilities` battrait `text-xs` **sans que
 * le canal Tailwind ni le canal DOM ne voient quoi que ce soit**.
 */
describe('28-1.6 / AC1 — le CSS global ne peut pas passer SOUS le plancher par la bande', () => {
  const CSS = fs.readFileSync(path.join(RACINE_SRC, 'styles', 'globals.css'), 'utf8')

  /** ⚠️ `em` est volontairement hors du rideau : la valeur est relative au parent, donc
   *  indécidable statiquement. Angle mort borné et consigné, jamais masqué. */
  function declarationsSousPlancher(css: string): string[] {
    const out: string[] = []
    css.split('\n').forEach((ligne, i) => {
      const m = /font-size:\s*(\d+(?:\.\d+)?)(px|rem)\b/.exec(ligne)
      if (!m) return
      const px = m[2] === 'rem' ? Number(m[1]) * 16 : Number(m[1])
      if (px < PLANCHER_PX) out.push(`globals.css:${i + 1}  ${m[0]} (${px} px)`)
    })
    return out
  }

  it('⛔ aucune règle de `globals.css` ne déclare une taille sous 12 px', () => {
    const v = declarationsSousPlancher(CSS)
    expect(v, `\n${v.join('\n')}\n`).toHaveLength(0)
  })

  it('anti-tautologie — le rideau mord sur un témoin, avec la même fonction pure', () => {
    expect(declarationsSousPlancher('.x { font-size: 10px }')).toHaveLength(1)
    expect(declarationsSousPlancher('.y { font-size: 0.65rem }')).toHaveLength(1)
    expect(declarationsSousPlancher('.z { font-size: 0.75rem }')).toHaveLength(0)
  })

  it('les six classes surchargeantes de F6 sont toujours celles que la garde documente', () => {
    // Si une septième naît, ce test ne rougit pas : il n'y a pas de prédicat pour « une classe
    // du bloc `utilities` déclare une font-size ». Ce qui la rattrape est le rideau ci-dessus,
    // qui ne se soucie pas de leur NOMBRE mais de leur VALEUR — le seul angle qui compte.
    for (const c of ['.data-label', '.data-label-selected', '.data-label-unified', '.nav-button-label', '.species-count-title']) {
      expect(CSS, c).toContain(c)
    }
  })
})

describe('28-1.6 / AC3 — les exemptions sont nommées, motivées, et ne s’élargissent pas', () => {
  it('⛔ AUCUNE exemption `labelFit` n’est un motif de chemin LARGE', () => {
    for (const e of EXEMPTIONS_LABELFIT) {
      expect(e, `${e} doit être un fichier nommé`).toMatch(/\.tsx?$/)
      // `components/`, `dashboards/`, `representations/` nus emporteraient les 7 sites de
      // chrome DOM de F4, qui vivent dans les MÊMES dossiers et doivent rester gardés.
      expect(['components/', 'components/dashboards/', 'components/dashboards/representations/']).not.toContain(e)
    }
  })

  it('les six fichiers exemptés existent réellement (une exemption morte masque un trou)', () => {
    for (const e of EXEMPTIONS_LABELFIT) {
      expect(fs.existsSync(path.join(RACINE_SRC, e)), e).toBe(true)
    }
  })

  it('⛔ le chrome DOM des représentations reste GARDÉ malgré l’exemption de ses voisins', () => {
    const gardes = [
      'components/dashboards/representations/RepresentationTooltip.tsx',
      // `RepresentationBreadcrumb.tsx` a quitté la liste avec le fichier : le fil secondaire a été
      // supprimé par `backlog-especes-vue-derivee-du-filtre-2` (M7, un seul fil d'Ariane).
      'components/dashboards/representations/RepresentationZoomCluster.tsx',
      'components/dashboards/representations/RepresentationGestureHint.tsx',
      'components/dashboards/representations/TaxoTreeTable.tsx',
    ]
    for (const g of gardes) {
      expect(CORPUS.some((f) => f.chemin === g), `${g} doit être dans le corpus scanné`).toBe(true)
    }
  })

  it('`MIN_FONT_SCREEN` vaut toujours 7 — l’exemption n’a rien déplacé', () => {
    const src = fs.readFileSync(path.join(RACINE_SRC, 'lib/especes/labelFit.ts'), 'utf8')
    expect(src).toMatch(/export const MIN_FONT_SCREEN = 7\b/)
  })
})

describe('28-1.6 / AC2 — les deux rideaux ajoutés en revue mordent, et n’exemptent que ce qu’ils disent', () => {
  const t = (contenu: string) => violations([{ chemin: 't.tsx', contenu }])

  it('⛔ la forme CHAÎNE du canal DOM est vue — `fontSize: \'10px\'` ne passe plus', () => {
    // Angle mort muet de la première version : le motif exigeait un chiffre après `:`,
    // donc une quote suffisait à rendre la violation invisible.
    expect(t("<p style={{ fontSize: '10px' }} />\n")).toHaveLength(1)
    expect(t("<p style={{ fontSize: '0.65rem' }} />\n")).toHaveLength(1)
    expect(t('<p style={{ fontSize: "11.5px" }} />\n')).toHaveLength(1)
  })

  it('… et elle n’invente pas de violation sur une valeur conforme', () => {
    expect(t("<p style={{ fontSize: '12px' }} />\n")).toHaveLength(0)
    expect(t("<p style={{ fontSize: '0.875rem' }} />\n")).toHaveLength(0)
    // `global-error.tsx` n'écrit QUE cette forme : il doit rester vert sans valve.
    expect(CORPUS.some((f) => f.chemin === 'app/global-error.tsx')).toBe(true)
  })

  it('⛔ le chrome à l’écran de `components/export/` est GARDÉ — l’exclusion n’est plus le dossier', () => {
    // C'est tout l'objet de la correction : ces quatre-là sont des modales que le visiteur
    // LIT, elles vivaient hors du champ « par accident de chemin », et §Hors périmètre de la
    // story demandait explicitement que l'exemption soit nommée plutôt que déduite du dossier.
    for (const f of [
      'components/export/ShareExportModal.tsx',
      'components/export/ChartDataTable.tsx',
      'components/export/PinModal.tsx',
      'components/export/partager/AutresFacons.tsx',
    ]) {
      expect(CORPUS.some((x) => x.chemin === f), `${f} doit être dans le corpus scanné`).toBe(true)
    }
  })

  it('… tandis que la chaîne de CAPTURE en sort, par sa nature et non par son chemin', () => {
    for (const f of ['components/export/SynthesePDFDocument.tsx', 'components/export/charts/PhenoBarsSVG.tsx']) {
      expect(CORPUS.some((x) => x.chemin === f), `${f} ne doit pas être scanné`).toBe(false)
    }
    // Le prédicat porte sur l'import, donc il ne peut pas exempter un composant DOM.
    expect(IMPORTE_REACT_PDF.test("import { Text } from '@react-pdf/renderer'")).toBe(true)
    expect(IMPORTE_REACT_PDF.test("import { X } from 'lucide-react'")).toBe(false)
  })

  it('⚠️ `BadgeTerritoireCard` reste exempté NOMMÉMENT, et sa violation est consignée', () => {
    // Il peint le PNG du badge ET s'affiche en aperçu à l'écran (`AutresFacons.tsx`), sous
    // un `scale(0.9)` qui porte ses `fontSize: 9|8` à 8,1 et 7,2 px effectifs. Corriger
    // changerait l'image produite pour les tenants qui l'ont embarquée : décision de
    // produit, reportée en `28-1.6-E`, pas tue.
    expect(CHAINE_DE_CAPTURE).toContain('components/export/BadgeTerritoireCard.tsx')
    expect(CORPUS.some((x) => x.chemin === 'components/export/BadgeTerritoireCard.tsx')).toBe(false)
  })
})
