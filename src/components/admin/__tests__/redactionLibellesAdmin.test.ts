// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde statique : les libellés de l'admin suivent le guide de rédaction
 * (`docs/conventions/guide-de-redaction-admin.md`, story `backlog-admin-12-guide-redaction`).
 *
 * ⚠️ **Pourquoi l'AST, et pas une regex de ligne.** Un tiret cadratin dans un commentaire JSX
 * multi-lignes n'est pas un libellé ; un `/` dans `className="bg-white/10"` n'est pas une barre
 * oblique entre deux verbes ; `console.error('a — b')` n'est vu par aucun visiteur. Un scan par
 * ligne ne sépare aucun de ces cas (cf. l'en-tête de `src/test/stripComments.ts`, qui renvoie
 * lui-même vers `ts.createSourceFile` quand la fidélité doit être totale).
 *
 * Ce que la garde lit, le **texte visible** :
 *   - les nœuds `JsxText` ;
 *   - les chaînes et gabarits littéraux en enfant JSX ou en valeur d'attribut JSX ;
 *   - les chaînes et gabarits en valeur de propriété d'objet (`{ label: '…' }`) ;
 *   - et, au-delà de l'AC4 parce que la mesure l'a exigé : la valeur d'un `return` ou d'une
 *     fonction fléchée concise (`mentionInactif()`), et l'argument d'un setter d'état
 *     (`setError('…')`), l'idiome qui porte les messages d'erreur de l'admin.
 * Angle mort accepté : une chaîne rangée dans une constante (`const msg = '…'`) puis affichée
 * n'est pas lue, faute de savoir sans typage si la constante finit à l'écran ou dans un
 * `className`.
 *
 * Une chaîne traverse les ternaires, `&&`, `||`, `??`, `+`, les parenthèses et les `${}` d'un
 * gabarit avant d'atteindre l'un de ces contextes : `{ok ? 'a' : 'b'}` est du texte visible.
 *
 * Ce qu'elle écarte : arguments de `console.*`, valeurs des attributs (ou propriétés)
 * techniques (`className`, `style`, `href`, `key`, `id`, `data-testid`, `role`, `type`), et
 * chaînes sans espace ni lettre non ASCII qui ressemblent à un identifiant (`'beta_pdf'`,
 * `'bg-white/10'`).
 *
 * Ce qu'elle NE vérifie PAS (revue humaine, cf. le guide) : qu'une action commence par un
 * verbe, qu'un titre nomme ce que voit le visiteur, la phrase-contrat. Ni le texte vivant hors
 * de `src/app/admin/**` et `src/components/admin/**` (`LIBELLE_SECTION`, `MESSAGE_REFUS_SANDBOX`).
 */

import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'

const RACINE = join(__dirname, '..', '..', '..', '..')
const GUIDE = 'docs/conventions/guide-de-redaction-admin.md'

// ─── Le gel ──────────────────────────────────────────────────────────────────

/**
 * Cliquets gelés sur le compte MESURÉ à l'écriture du test (2026-10-03), jamais sur une cible.
 * ⚠️ Un cliquet se gèle au plus bas atteint : une story qui fait descendre un compte rabaisse
 * la constante dans le même diff. Le test échoue s'il monte, et aussi s'il descend sans que la
 * constante suive, sinon la marge gratuite profiterait à la story suivante.
 * Les stories 10, 13a, 13b et 13c font descendre `ENREGISTRER_COMPLEMENT` et
 * `DATE_MODIFICATION` à 0 ; la story 14a fait descendre `JARGON` (renommages S3-D5).
 */
const CLIQUETS = {
  // Story backlog-admin-14a : 10 → 8 (« Code embed graphique » devient « Intégrer un graphique sur
  // un autre site », et sa description ne dit plus « iframe »).
  JARGON: 8,
  // Story backlog-admin-13a : 9 → 4 (les cinq « Enregistrer le logo / le favicon / l’image de
  // partage / le SEO » d'Identité visuelle cèdent la place à la barre d'enregistrement).
  // Story backlog-admin-13b : 4 → 3 (« Enregistrer les infos », dans le panneau déplié des
  // Graphiques, rejoint la barre). Story backlog-admin-13c : 3 → 2 (« Enregistrer le panneau » de
  // Cartes rejoint la barre) ; puis 2 → 0 (« Enregistrer les rampes » et « Enregistrer le défaut »
  // de Carte d'accueil).
  ENREGISTRER_COMPLEMENT: 0,
  // Story backlog-admin-13b : 2 → 1 (« Dernière modification le » de l'Accueil devient le
  // « Modifié le » du kit, par le formateur unique). Story backlog-admin-13c : 1 → 0 (« Dernière
  // sauvegarde : » de Textes et messages).
  DATE_MODIFICATION: 0,
} as const

/** Liste fermée (AC6) : y ajouter un terme est une décision du mainteneur, jamais un ajout en passant. */
const JARGON = ['iframe', 'embed', 'modal', 'dashboard'] as const

const VALVE = 'redaction-exempt:'

// ─── L'extracteur ────────────────────────────────────────────────────────────

/** Attributs JSX (ou propriétés d'objet) dont la valeur n'est jamais lue par un visiteur. */
const NOMS_TECHNIQUES = new Set([
  'className',
  'style',
  'href',
  'key',
  'id',
  'data-testid',
  'role',
  'type',
])

export interface Segment {
  /** Texte tel que le visiteur le lit (échappements résolus). */
  texte: string
  /** Ligne (1-based) où commence le segment dans la source. */
  ligne: number
  /** Texte source brut du segment, pour retrouver la ligne exacte d'un motif. */
  brut: string
}

function nomDe(nom: ts.PropertyName | ts.JsxAttributeName): string | null {
  if (ts.isIdentifier(nom) || ts.isStringLiteral(nom) || ts.isPrivateIdentifier(nom)) return nom.text
  if (ts.isJsxNamespacedName(nom)) return `${nom.namespace.text}:${nom.name.text}`
  return null
}

function estDansConsole(n: ts.Node): boolean {
  for (let p: ts.Node | undefined = n.parent; p; p = p.parent) {
    if (
      ts.isCallExpression(p) &&
      ts.isPropertyAccessExpression(p.expression) &&
      ts.isIdentifier(p.expression.expression) &&
      p.expression.expression.text === 'console'
    ) {
      return true
    }
  }
  return false
}

/** Remonte les expressions qui transportent une chaîne sans la consommer. */
function remonte(n: ts.Node): ts.Node {
  let courant = n
  for (;;) {
    const p = courant.parent
    if (!p) return courant
    if (ts.isParenthesizedExpression(p) || ts.isAsExpression(p) || ts.isTemplateSpan(p)) {
      courant = ts.isTemplateSpan(p) ? p.parent : p
      continue
    }
    if (ts.isConditionalExpression(p) && p.condition !== courant) {
      courant = p
      continue
    }
    if (
      ts.isBinaryExpression(p) &&
      [
        ts.SyntaxKind.AmpersandAmpersandToken,
        ts.SyntaxKind.BarBarToken,
        ts.SyntaxKind.QuestionQuestionToken,
        ts.SyntaxKind.PlusToken,
      ].includes(p.operatorToken.kind)
    ) {
      courant = p
      continue
    }
    return courant
  }
}

/** La chaîne atteint-elle un contexte de texte visible ? */
function estVisible(n: ts.Node): boolean {
  if (estDansConsole(n)) return false
  const haut = remonte(n)
  const p = haut.parent
  if (!p) return false
  if (ts.isJsxAttribute(p)) return !NOMS_TECHNIQUES.has(nomDe(p.name) ?? '')
  if (ts.isJsxExpression(p)) {
    const pp = p.parent
    if (ts.isJsxAttribute(pp)) return !NOMS_TECHNIQUES.has(nomDe(pp.name) ?? '')
    return ts.isJsxElement(pp) || ts.isJsxFragment(pp)
  }
  if (ts.isPropertyAssignment(p) && p.initializer === haut) {
    return !NOMS_TECHNIQUES.has(nomDe(p.name) ?? '')
  }
  // Extensions mesurées le 2026-10-03 : sans elles, 5 libellés visibles échappaient à la garde
  // (`mentionInactif` d'AdminMondeTabs, `titreCiblesInternes`, `setImageError('…')`…).
  if (ts.isReturnStatement(p)) return true
  if (ts.isArrowFunction(p) && p.body === haut) return true
  if (ts.isCallExpression(p) && p.arguments.some((a) => a === haut)) {
    return ts.isIdentifier(p.expression) && /^set[A-Z]/.test(p.expression.text)
  }
  return false
}

/** Un identifiant : un seul jeton, sans espace, sans lettre non ASCII (`beta_pdf`, `bg-white/10`). */
function ressembleIdentifiant(texte: string): boolean {
  return !/\s/.test(texte) && !/[^\x00-\x7F]/.test(texte)
}

const ENTITES: Record<string, string> = {
  mdash: '—', ndash: '–', apos: "'", quot: '"', amp: '&', nbsp: ' ',
  rsquo: '’', lsquo: '‘', laquo: '«', raquo: '»', hellip: '…',
}

/**
 * Texte d'un `JsxText` tel que React le rend. ⚠️ TypeScript ne décode pas les entités : sans
 * ce décodage, `&mdash;` passerait la garde que `—` fait rougir. Le blanc suit la règle JSX :
 * un texte sans saut de ligne est rendu tel quel (`<> — <span>` garde ses espaces, c'est un
 * séparateur), un texte multi-lignes perd ses lignes vides et le blanc de bord de ligne
 * (`<td>\n  —\n</td>` rend « — », une valeur absente).
 */
function rendreJsxText(brut: string): string {
  const decode = brut.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (tout, nom: string) => {
    if (nom.startsWith('#x') || nom.startsWith('#X')) return String.fromCodePoint(parseInt(nom.slice(2), 16))
    if (nom.startsWith('#')) return String.fromCodePoint(Number(nom.slice(1)))
    return ENTITES[nom] ?? tout
  })
  if (!decode.includes('\n')) return decode
  return decode
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join(' ')
}

export function extraireSegments(source: string, chemin = 'x.tsx'): Segment[] {
  const sf = ts.createSourceFile(
    chemin,
    source,
    ts.ScriptTarget.Latest,
    true,
    chemin.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )
  const segments: Segment[] = []
  const ligneDe = (pos: number) => sf.getLineAndCharacterOfPosition(pos).line + 1
  const ajoute = (texte: string, debut: number, brut: string) => {
    if (texte.trim() === '' || ressembleIdentifiant(texte)) return
    segments.push({ texte, ligne: ligneDe(debut), brut })
  }

  const visite = (n: ts.Node) => {
    if (ts.isJsxText(n)) {
      ajoute(rendreJsxText(n.text), n.getStart(sf), n.getText(sf))
    } else if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && estVisible(n)) {
      ajoute(n.text, n.getStart(sf), n.getText(sf))
    } else if (ts.isTemplateExpression(n) && estVisible(n)) {
      ajoute(n.head.text, n.head.getStart(sf), n.head.getText(sf))
      for (const span of n.templateSpans) {
        ajoute(span.literal.text, span.literal.getStart(sf), span.literal.getText(sf))
      }
    }
    ts.forEachChild(n, visite)
  }
  visite(sf)
  return segments
}

// ─── Les règles ──────────────────────────────────────────────────────────────

export type Regle = 'TIRET' | 'BARRE_OBLIQUE' | 'JARGON' | 'ENREGISTRER_COMPLEMENT' | 'DATE_MODIFICATION'

const MOTIFS: Record<Regle, RegExp> = {
  // Tiret cadratin (U+2014) ou demi-cadratin (U+2013). La chaîne réduite à « — » est admise
  // comme marque de valeur absente (filtrée avant, cf. `constats`).
  TIRET: /[–—]/gu,
  BARRE_OBLIQUE: /\p{L}+(?:er|ir|re)\s?\/\s?\p{L}+(?:er|ir|re)\b/gu,
  JARGON: new RegExp(`(?<!\\p{L})(?:${JARGON.join('|')})s?(?!\\p{L})`, 'giu'),
  ENREGISTRER_COMPLEMENT: /Enregistrer (?:le|la|les)\s|Enregistrer l['’]/gu,
  DATE_MODIFICATION: /Derni[èe]re (?:sauvegarde|modification)/gu,
}

export interface Constat {
  regle: Regle
  fichier: string
  ligne: number
  extrait: string
}

/** Les constats d'une source. `lignesSource` sert à lire la valve sur la ligne brute. */
export function constats(source: string, fichier = 'x.tsx'): Constat[] {
  const lignesSource = source.split('\n')
  const out: Constat[] = []
  for (const seg of extraireSegments(source, fichier)) {
    for (const regle of Object.keys(MOTIFS) as Regle[]) {
      if (regle === 'TIRET' && seg.texte === '—') continue
      for (const m of seg.texte.matchAll(MOTIFS[regle])) {
        // Ligne exacte du motif dans un segment multi-lignes : on le retrouve dans le brut.
        const idxBrut = seg.brut.indexOf(m[0])
        const decalage = idxBrut === -1 ? 0 : seg.brut.slice(0, idxBrut).split('\n').length - 1
        const ligne = seg.ligne + decalage
        if (regle === 'JARGON') {
          const ici = lignesSource[ligne - 1] ?? ''
          const avant = lignesSource[ligne - 2] ?? ''
          if (ici.includes(VALVE) || avant.includes(VALVE)) continue
        }
        out.push({ regle, fichier, ligne, extrait: seg.texte.trim().replace(/\s+/g, ' ').slice(0, 90) })
      }
    }
  }
  return out
}

// ─── Le périmètre ────────────────────────────────────────────────────────────

function fichiersAdmin(): string[] {
  const out: string[] = []
  const parcourir = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name !== '__tests__') parcourir(p)
      } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
        out.push(p)
      }
    }
  }
  parcourir(join(RACINE, 'src/app/admin'))
  parcourir(join(RACINE, 'src/components/admin'))
  return out
}

const FICHIERS = fichiersAdmin()
const SEGMENTS_PAR_FICHIER = FICHIERS.map((f) => ({
  fichier: relative(RACINE, f),
  segments: extraireSegments(readFileSync(f, 'utf8'), f),
}))
const TOUS = FICHIERS.flatMap((f) => constats(readFileSync(f, 'utf8'), relative(RACINE, f)))
const par = (regle: Regle) => TOUS.filter((c) => c.regle === regle)
const liste = (cs: Constat[]) =>
  cs.map((c) => `  ${c.fichier}:${c.ligne} [${c.regle}] « ${c.extrait} »`).join('\n')

// ─── Contrôle positif (AC5) ──────────────────────────────────────────────────

describe('rédaction admin, extracteur', () => {
  it('découvre des fichiers et du texte (sinon la garde passerait à vide)', () => {
    expect(FICHIERS.length).toBeGreaterThan(30)
    const nbSegments = SEGMENTS_PAR_FICHIER.reduce((s, f) => s + f.segments.length, 0)
    expect(nbSegments).toBeGreaterThan(500)
  })

  const cas: { nom: string; source: string; regles: Regle[] }[] = [
    { nom: 'un tiret dans un commentaire JSX n’est pas compté', source: 'const a = <p>{/* a — b */}Texte</p>', regles: [] },
    { nom: 'un tiret dans un commentaire de ligne n’est pas compté', source: '// a — b\nconst a = <p>Texte</p>', regles: [] },
    { nom: 'un tiret dans un label="…" est compté', source: 'const a = <X label="Inactif — votre application" />', regles: ['TIRET'] },
    { nom: 'un tiret en texte JSX est compté', source: 'const a = <p>Toujours actif — fonction de base</p>', regles: ['TIRET'] },
    { nom: 'un demi-cadratin séparateur est compté', source: 'const a = <p>Actif – fonction de base</p>', regles: ['TIRET'] },
    { nom: '« — » seul (valeur absente) n’est pas compté', source: "const a = <td>{v ?? '—'}</td>", regles: [] },
    { nom: '« — » seul en texte JSX multi-lignes n’est pas compté', source: 'const a = <td>\n  —\n</td>', regles: [] },
    { nom: '« <> — <span> » en texte JSX est un séparateur', source: 'const a = <>Tous — <span>x</span></>', regles: ['TIRET'] },
    { nom: 'l’entité &mdash; est décodée, donc comptée', source: 'const a = <p>Actif &mdash; fonction de base</p>', regles: ['TIRET'] },
    { nom: '« {\' — \'} » entre deux nœuds est un séparateur', source: "const a = <span>{' — '}{n} espèces</span>", regles: ['TIRET'] },
    { nom: 'console.error(\'a — b\') n’est pas compté', source: "console.error('erreur a — b', e)", regles: [] },
    { nom: 'un className contenant / n’est pas une barre oblique entre verbes', source: 'const a = <p className="bg-white/10 hover:bg-white/20 text-sm">Ok</p>', regles: [] },
    { nom: 'une barre oblique entre deux infinitifs est comptée', source: 'const a = <p>Activer/désactiver les types</p>', regles: ['BARRE_OBLIQUE'] },
    { nom: 'une barre oblique entre deux noms ne l’est pas', source: 'const a = <p>Lien filtré / Lien entier</p>', regles: [] },
    { nom: 'une valeur de propriété d’objet est lue', source: "const L = [{ key: 'x', label: 'Code embed graphique' }]", regles: ['JARGON'] },
    { nom: 'une propriété technique n’est pas lue', source: "const s = { className: 'modal embed' }", regles: [] },
    { nom: 'un argument de fonction n’est pas lu', source: "track('embed copié', x)", regles: [] },
    { nom: 'l’argument d’un setter d’état est lu', source: "setError('Copie impossible — réessayer')", regles: ['TIRET'] },
    { nom: 'la valeur d’un return est lue', source: 'function f(m) { return `Inactif — mode ${m}` }', regles: ['TIRET'] },
    { nom: 'une constante n’est pas lue (angle mort accepté)', source: "const MSG = 'a — b'", regles: [] },
    { nom: 'un ternaire en enfant JSX est lu', source: "const a = <p>{ok ? 'Inactif — rien' : 'Actif'}</p>", regles: ['TIRET'] },
    { nom: 'un gabarit en enfant JSX est lu, segment par segment', source: 'const a = <p>{`Inclure ${an} — par défaut`}</p>', regles: ['TIRET'] },
    { nom: 'un identifiant (sans espace, ASCII) n’est pas lu', source: "const L = [{ label: 'modal' }]", regles: [] },
    { nom: '« modale » (mot français) n’est pas du jargon', source: 'const a = <p>la fenêtre modale</p>', regles: [] },
    { nom: 'les pluriels du jargon sont comptés', source: 'const a = <p>Les iframes et les Dashboards</p>', regles: ['JARGON', 'JARGON'] },
    { nom: 'la valve de ligne écarte un terme de jargon', source: "const a = <p>Format embed {/* redaction-exempt: nom du format */}</p>", regles: [] },
    { nom: 'la valve n’écarte pas un tiret', source: "const a = <p>a — b {/* redaction-exempt: essai */}</p>", regles: ['TIRET'] },
    { nom: '« Enregistrer le logo » est compté', source: 'const a = <button>Enregistrer le logo</button>', regles: ['ENREGISTRER_COMPLEMENT'] },
    { nom: '« Enregistrer » seul ne l’est pas', source: 'const a = <button>Enregistrer</button>', regles: [] },
    { nom: '« Dernière sauvegarde » est compté', source: 'const a = <p>Dernière sauvegarde : {d}</p>', regles: ['DATE_MODIFICATION'] },
  ]

  it.each(cas)('$nom', ({ source, regles }) => {
    expect(constats(source).map((c) => c.regle).sort()).toEqual([...regles].sort())
  })

  it('rapporte la ligne exacte d’un tiret dans un texte JSX multi-lignes', () => {
    const source = 'const a = (\n  <p>\n    Première ligne\n    seconde — ligne\n  </p>\n)'
    expect(constats(source).map((c) => c.ligne)).toEqual([4])
  })
})

// ─── Les plafonds et les cliquets (AC4) ──────────────────────────────────────

const pointeur = `Règles et exemples : ${GUIDE}.`

describe('rédaction admin, libellés visibles', () => {
  it('aucun tiret cadratin ni demi-cadratin séparateur (plafond 0, sans valve)', () => {
    expect(
      par('TIRET'),
      `Tiret séparateur dans un libellé admin. Remplacer par une virgule, un deux-points, un ` +
        `point, ou rien si une conjonction suit (« — » seul reste admis comme valeur absente). ` +
        `${pointeur}\n${liste(par('TIRET'))}`,
    ).toEqual([])
  })

  it('aucune barre oblique entre deux verbes (plafond 0)', () => {
    expect(
      par('BARRE_OBLIQUE'),
      `Barre oblique entre deux infinitifs : écrire les deux verbes (« Activer ou désactiver »). ` +
        `${pointeur}\n${liste(par('BARRE_OBLIQUE'))}`,
    ).toEqual([])
  })

  it.each([
    ['JARGON', 'Anglicisme ou jargon (iframe, embed, modal, dashboard) : écrire le mot français, ou poser la valve « redaction-exempt: <raison> » si le terme technique est exigé.'],
    ['ENREGISTRER_COMPLEMENT', '« Enregistrer » prend un complément : le bouton s’écrit « Enregistrer », seul.'],
    ['DATE_MODIFICATION', 'Date de modification : une seule forme, « Modifié le JJ/MM/AAAA à HH:MM ».'],
  ] as const)('cliquet %s : le compte ne monte pas, et la constante suit quand il descend', (regle, conseil) => {
    const trouves = par(regle)
    const gel = CLIQUETS[regle]
    expect(
      trouves.length,
      trouves.length > gel
        ? `${conseil} ${pointeur}\nCompte ${trouves.length} > gel ${gel} :\n${liste(trouves)}`
        : `Le compte est descendu à ${trouves.length} (gel ${gel}) : rabaisser CLIQUETS.${regle} ` +
          `à ${trouves.length} dans ce diff (un cliquet se gèle au plus bas atteint).`,
    ).toBe(gel)
  })
})
