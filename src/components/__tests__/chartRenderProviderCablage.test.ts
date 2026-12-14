// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-2.3 (AC4/AC5) — GARDE STATIQUE : aucun `value` littéral sur `ChartRenderProvider`.
 *
 * ⚠️ **Le mode d'échec est MUET, et il ne se voit qu'un an plus tard.** Un
 * `<ChartRenderProvider value={{ mode: … }}>` construit un objet NEUF à chaque rendu du
 * parent. Rien ne casse : la page se rend, les tests restent verts, le compte de rendus ne
 * bouge même pas tant qu'aucun consommateur n'est mémoïsé. Puis quelqu'un pose un
 * `React.memo` sur un graphique (28-5.1), constate que « la mémoïsation ne change rien », et
 * n'a aucune raison de soupçonner un Provider écrit dix lignes plus haut par quelqu'un
 * d'autre. Le rideau existe pour que le QUATRIÈME fournisseur ne naisse pas fautif.
 *
 * ⛔ **La garde vise `ChartRenderProvider` NOMMÉMENT, jamais « tout Provider à valeur
 * littérale » (D2).** Beaucoup de `value={{ … }}` sont parfaitement légitimes dans ce dépôt :
 * un contexte dont tous les consommateurs se re-rendent de toute façon, un provider de test,
 * un contexte à valeur primitive. Élargie, elle rougirait LE JOUR DE SA NAISSANCE, serait
 * mise en `skip`, et mourrait — c'est le mode d'échec nommé par 28-3.0/F8. Un rideau à faux
 * positifs se fait désarmer, et un rideau désarmé ne protège plus rien.
 *
 * ⛔ **Le rideau lit du CODE, jamais des commentaires** (D4, `stripComments` du module partagé
 * `src/test/`). Ce n'est pas cosmétique : la docstring du fournisseur corrigé cite
 * `value={{ mode: renderMode }}` en toutes lettres pour expliquer pourquoi il ne s'écrit plus
 * ainsi. Sans le découpage, la garde tirerait sur la mémoire qu'elle est censée protéger —
 * précédent exact : revue adverse de 28-2.1, constat « R1 lisait les commentaires ».
 * ⛔ Ne pas ré-inliner un découpage local : le registre des invariants documente sept copies
 * maison, toutes aveugles au même endroit, dont le gardien d'INV-003 sur 89 lignes de code.
 *
 * ⚠️ **DEUX choses que la garde NE prouve PAS, et il faut les lire ensemble.**
 * 1. **Elle ne voit pas la dépendance.** `useMemo(() => ({ mode: renderMode }), [])` passe ce
 *    rideau et fige le mode. C'est la sonde `chartRenderProviderIdentite.test.tsx` (AC3, les deux
 *    sens) qui le couvre — vérifié par mutation : sur la dépendance vide, R1 reste **verte** et la
 *    sonde rouge.
 * 2. **Elle ne voit que l'objet LITTÉRAL, pas toute identité neuve.** `value={fabriqueCtx(mode)}`,
 *    `value={cond ? { mode: 'a' } : { mode: 'b' }}` ou `value={Object.assign({}, base)}` produisent
 *    exactement le défaut visé et passent le rideau. ⛔ **Aucune garde textuelle ne peut trancher**
 *    « cette expression rend-elle un objet neuf ? » — il y faudrait une analyse de types. L'écart
 *    entre ce que la garde prouve (« aucun littéral ») et ce que la story vend (« aucune identité
 *    neuve ») est donc **réel et consigné** (`deferred-work.md`, 28-2.3-B), pas refermé. Relevé en
 *    revue adverse le 2026-09-05, par les trois couches à la fois.
 *
 * ⚠️ **R2 existe parce que R1 est indexée sur un NOM.** `BALISE` est la chaîne `'<ChartRenderProvider'`
 * : un `import { ChartRenderProvider as CRP }` puis `<CRP value={{ mode }}>` échappait à R1 **et** au
 * verrou d'inventaire de R3, qui continuait de trouver ses trois fichiers et restait vert. Le
 * quatrième fournisseur naissait fautif sans qu'aucun test ne rougisse — c'est-à-dire exactement la
 * promesse que ce fichier existe pour tenir. R2 ferme les **deux** portes du renommage : l'alias
 * d'import, et l'export du contexte lui-même (qui rouvrirait `<ChartRenderContext.Provider>`).
 *
 * Valve : `chart-render-value-exempt: <raison>` **sur la ligne** (patron `gabarit-exempt:` /
 * `mobile-min-width-exempt:` / `espece-key-exempt:`). Elle exempte UNE ligne, jamais un
 * fichier. Elle n'a aucun bénéficiaire aujourd'hui, et c'est voulu : un rideau sans valve se
 * fait supprimer au premier cas légitime, au lieu d'être documenté.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

/** Racine `src/` — ce fichier vit dans `src/components/__tests__/`. */
const RACINE_SRC = path.join(__dirname, '..', '..')

const BALISE = '<ChartRenderProvider'
/** L'objet littéral inline : `value={{`, avec la tolérance d'espace entre les accolades. */
const MOTIF_VALUE_LITTERAL = /\bvalue\s*=\s*\{\s*\{/
const VALVE = /chart-render-value-exempt:/
/** R2 — le renommage, sous ses deux formes. */
const MOTIF_IMPORT_ALIASE = /\bChartRenderProvider\s+as\s+[A-Za-z_$][\w$]*/
/** ⚠️ Le suffixe compte : `ChartRenderContextValue` est un TYPE légitimement exporté, et
 *  `ChartRenderContext.Provider` est l'usage interne. Seul l'objet NU (`= …`, `, `, `}`) mord. */
const MOTIF_CONTEXTE_EXPORTE = /\bexport\b[^\n]*\bChartRenderContext\s*(?:=|,|\}|$)/

interface Fichier {
  chemin: string
  contenu: string
}

interface Balise {
  ligneDebut: number
  ligneFin: number
  texte: string
}

/**
 * Découpe le source en **balises `<ChartRenderProvider …>` COMPLÈTES**, quel que soit le nombre de
 * lignes et d'attributs qu'elles portent.
 *
 * ⚠️ **La première version lisait « la ligne de la balise, ou la suivante », et elle se trompait
 * des DEUX côtés** (relevé en revue adverse le 2026-09-05, par les trois couches) :
 *  - **faux positif** — elle prenait toute la fin de ligne après la balise, donc
 *    `<ChartRenderProvider value={ctxValue}><Autre value={{ a: 1 }}>` accusait un fournisseur
 *    **déjà mémoïsé**. Or son voisin immédiat dans le code réel est précisément un autre Provider
 *    à `value` ;
 *  - **faux négatif** — une ligne de commentaire glissée entre la balise et son `value` (idiome
 *    `// eslint-disable-next-line`) est **blanchie par `stripComments`**, donc la ligne `i+1`
 *    devenait vide et la faute, deux lignes plus bas, n'était plus vue. La garde se rendait
 *    aveugle avec son propre outil.
 *
 * Le découpage par balise ferme les deux : on s'arrête au `>` de la balise (jamais avant, jamais
 * après), et on lit tout ce qu'elle contient. Il rend du même coup caduc l'angle mort « plusieurs
 * attributs avant le `value` » qui était consigné en dette.
 *
 * ⚠️ La profondeur d'accolades est suivie : le `>` d'un `value={a > b}` ne ferme pas la balise.
 */
function balises(contenu: string): Balise[] {
  const src = stripComments(contenu)
  const out: Balise[] = []
  const ligneDe = (idx: number): number => {
    let n = 1
    for (let k = 0; k < idx; k++) if (src[k] === '\n') n++
    return n
  }
  let i = 0
  while ((i = src.indexOf(BALISE, i)) !== -1) {
    // `<ChartRenderProviderBis` n'est pas `<ChartRenderProvider` : l'identifiant doit se clore.
    const apres = src[i + BALISE.length]
    if (apres !== undefined && /[A-Za-z0-9_$]/.test(apres)) {
      i += BALISE.length
      continue
    }
    let depth = 0
    let j = i + BALISE.length
    for (; j < src.length; j++) {
      const c = src[j]
      if (c === '{') depth++
      else if (c === '}') depth--
      else if (c === '>' && depth === 0) break
    }
    const fin = Math.min(j, src.length - 1)
    out.push({ ligneDebut: ligneDe(i), ligneFin: ligneDe(fin), texte: src.slice(i, fin + 1) })
    i = fin + 1
  }
  return out
}

/**
 * Forme PURE — la même fonction sert le disque et les témoins injectés en mémoire.
 *
 * ⚠️ La valve se lit sur les lignes BRUTES : elle vit dans un commentaire, que `stripComments`
 * vient précisément d'effacer. Elle est acceptée sur **n'importe quelle ligne couverte par la
 * balise, plus celle juste au-dessus** : l'idiome réflexe de l'écosystème
 * (`// eslint-disable-next-line`) pose l'exemption **avant** la ligne fautive, et une valve qui
 * rate son idiome le plus probable produit le même effet qu'une valve absente — le premier cas
 * légitime la trouve inopérante et désarme le rideau. Les sauts de ligne étant préservés à
 * l'identique par `stripComments`, le numéro rapporté reste juste.
 */
function violations(fichiers: Fichier[]): string[] {
  const out: string[] = []
  for (const f of fichiers) {
    const brutes = f.contenu.split('\n')
    for (const b of balises(f.contenu)) {
      const m = MOTIF_VALUE_LITTERAL.exec(b.texte)
      if (!m) continue
      const ligneFaute = b.ligneDebut + b.texte.slice(0, m.index).split('\n').length - 1
      let exempte = false
      for (let l = b.ligneDebut - 1; l <= b.ligneFin; l++) {
        if (VALVE.test(brutes[l - 1] ?? '')) exempte = true
      }
      if (!exempte) out.push(`${f.chemin}:${ligneFaute}`)
    }
  }
  return out
}

/** R2, forme PURE — les deux portes du renommage. */
function renommages(fichiers: Fichier[]): string[] {
  const out: string[] = []
  for (const f of fichiers) {
    const brutes = f.contenu.split('\n')
    stripComments(f.contenu)
      .split('\n')
      .forEach((l, i) => {
        if (VALVE.test(brutes[i] ?? '')) return
        if (MOTIF_IMPORT_ALIASE.test(l) || MOTIF_CONTEXTE_EXPORTE.test(l)) out.push(`${f.chemin}:${i + 1}`)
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

function sourcesSrc(): Fichier[] {
  return fichiersTs(RACINE_SRC).map((f) => ({
    chemin: path.relative(RACINE_SRC, f),
    contenu: fs.readFileSync(f, 'utf8'),
  }))
}

describe('28-2.3 / AC4 — aucun `value` littéral sur `ChartRenderProvider`', () => {
  it('src/** (hors __tests__) ne contient AUCUN objet littéral inline', () => {
    const fautifs = violations(sourcesSrc())
    expect(
      fautifs,
      `\`<ChartRenderProvider>\` reçoit un objet LITTÉRAL, donc une identité neuve à chaque rendu :\n  ` +
        `${fautifs.join('\n  ')}\n` +
        `→ mémoïser la valeur (\`useMemo\`, dépendance sur ce dont le mode dépend), ou la ` +
        `déclarer HORS du composant si elle est constante (patron \`CTX_FULLSCREEN\` de ` +
        `ChartFullscreenDialog.tsx). Un objet neuf rend inopérante, EN SILENCE, toute ` +
        `mémoïsation posée en dessous.\n` +
        `→ cas légitime : valve \`chart-render-value-exempt: <raison>\` sur la ligne.`,
    ).toEqual([])
  })

  it('témoin de périmètre : le marcheur voit des fichiers ET les vrais fournisseurs', () => {
    // Sans ce témoin, un marcheur qui ne parcourt rien rend la garde verte à vide.
    const src = sourcesSrc()
    expect(src.length, 'le marcheur doit voir des fichiers de src/**').toBeGreaterThan(100)
    const vues = src.flatMap((f) => balises(f.contenu).map((b) => `${f.chemin}:${b.ligneDebut}`))
    expect(
      vues.length,
      `la garde doit VOIR les fournisseurs réels du dépôt, sinon elle scanne à côté :\n  ${vues.join('\n  ')}`,
    ).toBeGreaterThanOrEqual(3)
  })

  it('R3 — les trois fournisseurs connus sont bien ceux que la garde voit (F1)', () => {
    const src = sourcesSrc()
    const fichiers = [...new Set(src.filter((f) => balises(f.contenu).length > 0).map((f) => f.chemin))].sort()
    const attendus = [
      'components/ChartRenderStoreBridge.tsx',
      'components/export/ChartFullscreenDialog.tsx',
      'components/fiche-taxon/FicheCrossFilterBindingBase.tsx',
    ].sort()
    expect(
      fichiers,
      `L'inventaire des fournisseurs de \`ChartRenderContext\` a changé :\n  attendus : ${attendus.join(', ')}\n` +
        `  trouvés  : ${fichiers.join(', ')}\n` +
        `→ ce n'est PAS un interdit, c'est une DÉCLARATION. Un quatrième fournisseur est légitime ; ` +
        `il doit seulement s'inscrire ici, pour que la prochaine personne sache où le mode est publié ` +
        `et que R1 le tienne à l'œil. Ajouter (ou retirer) la ligne, sciemment.`,
    ).toEqual(attendus)
  })
})

describe('28-2.3 / AC4 — R2 : le renommage ne doit pas rouvrir la porte', () => {
  // ⛔ R1 est indexée sur le NOM de la balise. Sans R2, `import { ChartRenderProvider as CRP }`
  // puis `<CRP value={{ mode }}>` échappe à R1 ET laisse R3 verte (trois fichiers, toujours les
  // mêmes) : le quatrième fournisseur naît fautif, en silence. Relevé par les trois couches de la
  // revue adverse du 2026-09-05 — c'est le constat sur lequel elles ont convergé.
  it("aucun alias d'import de `ChartRenderProvider`, et le contexte reste PRIVÉ", () => {
    const fautifs = renommages(sourcesSrc())
    expect(
      fautifs,
      `Une porte dérobée vers le \`ChartRenderProvider\` a été ouverte :\n  ${fautifs.join('\n  ')}\n` +
        `→ soit un ALIAS d'import (\`ChartRenderProvider as X\`), soit un EXPORT de ` +
        `\`ChartRenderContext\` (qui rendrait \`<ChartRenderContext.Provider>\` atteignable ailleurs). ` +
        `Les deux rendent R1 aveugle, puisqu'elle cherche la balise par son nom.\n` +
        `→ importer \`ChartRenderProvider\` sous son nom. Cas légitime : valve ` +
        `\`chart-render-value-exempt: <raison>\` sur la ligne.`,
    ).toEqual([])
  })

  it("témoin : `ChartRenderContext` n'est PAS exporté aujourd'hui (c'est ce qui rend R1 suffisante)", () => {
    const source = fs.readFileSync(path.join(RACINE_SRC, 'contexts', 'ChartRenderContext.tsx'), 'utf8')
    expect(source).toMatch(/^const ChartRenderContext = createContext/m)
    expect(source, "un `export const ChartRenderContext` rouvrirait <ChartRenderContext.Provider>").not.toMatch(
      /export\s+const\s+ChartRenderContext\b/,
    )
  })
})

describe('28-2.3 / AC5 — anti-tautologie : la garde mord, et seulement où il faut', () => {
  it.each([
    ['<ChartRenderProvider value={{ mode: m }}>', true, 'littéral sur la ligne de la balise'],
    ['      <ChartRenderProvider value={{ mode: renderMode }}>', true, 'la faute réelle, fiche (:572 avant patch)'],
    ["<ChartRenderProvider value={{ mode: 'export-fullscreen' }}>", true, 'la faute réelle, plein écran (:73 avant patch)'],
    ['<ChartRenderProvider value={{mode:m}}>', true, 'sans espaces'],
    ['<ChartRenderProvider value={ { mode: m } }>', true, 'espace entre les accolades'],
    ['<ChartRenderProvider value={ctxValue}>', false, 'identifiant mémoïsé — le remède'],
    ['<ChartRenderProvider value={CTX_FULLSCREEN}>', false, 'constante de module — le remède'],
    ['<AutreProvider value={{ a: 1 }}>', false, 'AUTRE contexte : hors périmètre (D2)'],
    ['<ChartActionsHostProvider value={{ world: "fiche" }}>', false, 'le fournisseur frère'],
    ['const ChartRenderProvider = Ctx.Provider', false, "la définition, pas une balise (aucun `<`)"],
    ['<ChartRenderProviderBis value={{ a: 1 }}>', false, "identifiant PLUS LONG : ce n'est pas notre balise"],
    ['<ChartRenderProvider value={ctxValue}><Autre value={{ a: 1 }}>', false, 'DEUX providers sur UNE ligne ⇠ faux positif de la v1'],
    ['<ChartRenderProvider value={{ a: 1 > 0 }}>', true, "un `>` DANS le value ne ferme pas la balise"],
  ])('%s ⇒ violation=%s (%s)', (ligne, attendu) => {
    expect(violations([{ chemin: 'x.tsx', contenu: `${ligne}\n` }]).length > 0).toBe(attendu)
  })

  it('mord sur la forme COUPÉE PAR LE FORMATEUR (balise et `value` sur deux lignes)', () => {
    // C'est le format que Prettier produira le jour de la vraie violation : une garde qui ne
    // lit que la ligne de la balise serait verte dessus.
    const src = '      <ChartRenderProvider\n        value={{ mode: renderMode }}\n      >\n'
    expect(violations([{ chemin: 'a.tsx', contenu: src }])).toEqual(['a.tsx:2'])
  })

  it('ne mord PAS sur la forme coupée dont le `value` est un identifiant', () => {
    const src = '      <ChartRenderProvider\n        value={ctxValue}\n      >\n'
    expect(violations([{ chemin: 'a.tsx', contenu: src }])).toEqual([])
  })

  it("ne confond pas la ligne suivante d'une AUTRE balise", () => {
    // La balise porte déjà son `value` : la ligne d'en dessous ne la concerne plus.
    const src = '<ChartRenderProvider value={ctxValue}>\n  <Autre value={{ a: 1 }} />\n'
    expect(violations([{ chemin: 'a.tsx', contenu: src }])).toEqual([])
  })

  it('le numéro de ligne rapporté est juste (stripComments préserve les sauts)', () => {
    const src = '// entete\n/* bloc\n   suite */\n<ChartRenderProvider value={{ mode: m }}>\n'
    expect(violations([{ chemin: 'a.tsx', contenu: src }])).toEqual(['a.tsx:4'])
  })

  it('une faute CITÉE EN COMMENTAIRE ne compte pas (D4)', () => {
    // Le contre-exemple existe pour de bon : les docstrings des deux fichiers corrigés citent
    // la forme fautive mot pour mot, pour dire pourquoi elle ne s'écrit plus.
    const cites: Fichier[] = [
      { chemin: 'a.tsx', contenu: "/**\n * S'écrivait `<ChartRenderProvider value={{ mode: renderMode }}>`.\n */\n" },
      { chemin: 'b.tsx', contenu: '// ⛔ jamais <ChartRenderProvider value={{ mode: m }}>\n' },
      { chemin: 'c.tsx', contenu: '/* <ChartRenderProvider\n     value={{ mode: m }}\n   > */\n' },
    ]
    expect(violations(cites)).toEqual([])
  })

  it('la valve libère UNE ligne, et elle seule', () => {
    const avec = '<ChartRenderProvider value={{ mode: m }}> {/* chart-render-value-exempt: raison */}\n'
    expect(violations([{ chemin: 'a.tsx', contenu: avec }])).toEqual([])
    const sans = '<ChartRenderProvider value={{ mode: m }}>\n'
    expect(violations([{ chemin: 'a.tsx', contenu: sans }])).toEqual(['a.tsx:1'])
  })

  it('la valve fonctionne aussi sur la forme coupée, posée sur la ligne de la balise', () => {
    const src = '      <ChartRenderProvider // chart-render-value-exempt: raison\n        value={{ mode: m }}\n      >\n'
    expect(violations([{ chemin: 'a.tsx', contenu: src }])).toEqual([])
  })

  it("la valve est lue AU-DESSUS de la balise (idiome `eslint-disable-next-line`)", () => {
    // Une valve qui rate son idiome le plus probable produit le même effet qu'une valve absente :
    // le premier cas légitime la trouve inopérante, et désarme le rideau.
    const src = '  // chart-render-value-exempt: raison\n  <ChartRenderProvider value={{ mode: m }}>\n'
    expect(violations([{ chemin: 'a.tsx', contenu: src }])).toEqual([])
  })

  it("mord malgré un COMMENTAIRE glissé entre la balise et son `value`", () => {
    // ⛔ Faux négatif de la v1, et le plus retors du lot : `stripComments` BLANCHIT la ligne
    // intercalée, donc « la ligne suivante » devenait vide et la faute passait. La garde se
    // rendait aveugle avec son propre outil.
    const src = '<ChartRenderProvider\n  // eslint-disable-next-line quelque-chose\n  value={{ mode: m }}\n>\n'
    expect(violations([{ chemin: 'a.tsx', contenu: src }])).toEqual(['a.tsx:3'])
  })

  it('mord malgré PLUSIEURS attributs avant le `value` (angle mort de la v1, refermé)', () => {
    const src = '<ChartRenderProvider\n  key={k}\n  data-x="y"\n  value={{ mode: m }}\n>\n'
    expect(violations([{ chemin: 'a.tsx', contenu: src }])).toEqual(['a.tsx:4'])
  })

  it("ne mord PAS sur le `value` d'un enfant écrit sous une balise déjà refermée", () => {
    const src = '<ChartRenderProvider value={ctxValue}>\n  <Autre\n    value={{ a: 1 }}\n  />\n'
    expect(violations([{ chemin: 'a.tsx', contenu: src }])).toEqual([])
  })
})

describe('28-2.3 / AC5 — anti-tautologie : R2 mord, et seulement où il faut', () => {
  it.each([
    ["import { ChartRenderProvider as CRP } from '@/contexts/ChartRenderContext'", true, "alias d'import"],
    ['export { ChartRenderProvider as Provider }', true, 'alias de ré-export'],
    ['export const ChartRenderContext = createContext<X>({ mode: m })', true, 'contexte EXPORTÉ'],
    ["import { ChartRenderProvider } from '@/contexts/ChartRenderContext'", false, 'import nominal — le remède'],
    ['const ChartRenderContext = createContext<X>({ mode: m })', false, 'contexte privé, état actuel'],
    ['export type ChartRenderContextValue = { mode: ChartRenderMode }', false, 'le TYPE, légitimement exporté'],
    ['export const ChartRenderProvider = ChartRenderContext.Provider', false, "l'export réel du fichier"],
    ["import { ChartActionsHostProvider as H } from '@/x'", false, "l'alias d'un AUTRE provider (D2)"],
  ])('%s ⇒ renommage=%s (%s)', (ligne, attendu) => {
    expect(renommages([{ chemin: 'x.tsx', contenu: `${ligne}\n` }]).length > 0).toBe(attendu)
  })

  it("un alias CITÉ EN COMMENTAIRE ne compte pas, et la valve libère la ligne", () => {
    expect(renommages([{ chemin: 'a.tsx', contenu: '// jamais ChartRenderProvider as CRP\n' }])).toEqual([])
    const avec = "import { ChartRenderProvider as CRP } from '@/x' // chart-render-value-exempt: raison\n"
    expect(renommages([{ chemin: 'a.tsx', contenu: avec }])).toEqual([])
  })
})
