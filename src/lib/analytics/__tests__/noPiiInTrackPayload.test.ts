// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, relative } from 'node:path'

/**
 * ANCRE-TEST **INV-006** — « aucune URL ni contenu rédigé par l'utilisateur dans un payload
 * analytics » (énoncé canonique : `docs/invariants/README.md`).
 *
 * ⚠️ **Pourquoi une garde TEXTUELLE et pas (seulement) un test de comportement.**
 * `shareClick.analytics.test.tsx` prouve que les call-sites d'AUJOURD'HUI n'émettent pas
 * d'URL. Il est aveugle au call-site de DEMAIN : un développeur qui ajoute une 8ᵉ surface de
 * partage — ou qui glisse `meta: { url: enrichedUrl }` « pour le debug » — ne fait rougir
 * aucun test comportemental, parce qu'aucun test n'exerce son code. Or c'est exactement le
 * scénario de violation : silencieux, plausible, bien intentionné.
 *
 * Ce que la violation coûte : le produit est vendu **cookieless, sans donnée nominative,
 * exemption CNIL de mesure d'audience** (donc sans bandeau consentement) — un argument
 * DPO / marché public. L'URL enrichie de partage porte `?meta=` = du **texte libre rédigé
 * par l'utilisateur** (« rendez-vous chez … ») plus l'UUID d'une image uploadée. La stocker
 * dans `analytics_events` ne casse rien à l'écran : elle transforme silencieusement la
 * promesse contractuelle d'un tenant payant en non-conformité.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────
 * **ALLOW-LIST, PAS DENY-LIST — et c'est tout le sujet.** (refonte post-revue adverse)
 *
 * La première version listait 10 noms interdits (`enrichedUrl`, `snippet`, `url`…). Trois
 * revues indépendantes ont montré qu'elle ne mordait pas là où ça compte :
 *   - `meta: { apercu: tiptapContent }` — le texte Tiptap EST le « contenu rédigé par
 *     l'utilisateur » de l'énoncé, il est dans la même fonction que l'émission, et aucun
 *     token interdit n'y figure ⇒ **vert** ;
 *   - `meta: { lien: serializeLink({}) }` — l'API canonique d'obtention de l'URL ⇒ **vert** ;
 *   - `meta: { u: pageUrl }` — `\burl\b` ne matche pas un composé camelCase ⇒ **vert** ;
 *   - `const meta = {...}; track(t, { target, meta })` — payload monté en variable ⇒ **vert** ;
 *   - `import { track as emit }` — le fichier entre dans le scan, zéro appel extrait ⇒ **vert**.
 *
 * Une deny-list ne peut pas énumérer ce qu'un futur développeur nommera. La garde exige donc
 * l'inverse : **tout argument d'un appel `track()` doit appartenir à une grammaire fermée**
 * (littéral de chaîne, ou identifiant explicitement whitelisté ci-dessous). Tout le reste —
 * y compris parfaitement innocent — rougit, et son ajout à la whitelist est une **décision
 * consciente** : c'est le seul moment où quelqu'un relit INV-006.
 *
 * Portée réelle, à ne pas surestimer : c'est une analyse **statique et textuelle** des
 * call-sites de `src/**`. Elle ne valide RIEN à l'exécution (`track()` et `/api/track`
 * sérialisent ce qu'on leur donne) et ne voit pas ce qui n'est pas dans le dépôt. Elle
 * garantit qu'aucune valeur non whitelistée n'ATTEINT le payload depuis le code source,
 * pas qu'aucune PII n'entre en base.
 */

const HERE = dirname(fileURLToPath(import.meta.url))
const SRC = join(HERE, '..', '..', '..')
const REPO = join(SRC, '..')

/** Le module d'émission, quel que soit le style d'import (alias `@/`, ou relatif). */
const TRACK_MODULE = /['"](?:@\/lib\/analytics\/track|(?:\.{1,2}\/)[\w./-]*\/?track)['"]/

/**
 * Grammaire fermée du `target`. Un `target` est soit un littéral de chaîne, soit l'un de ces
 * identifiants — dont on sait, à la lecture, qu'ils ne peuvent porter ni URL ni saisie.
 * ⚠️ Élargir cette liste = décider que la nouvelle valeur n'est pas de la PII. Le faire
 * sans y penser est exactement la faute qu'INV-006 existe pour rendre coûteuse.
 */
const TARGET_ALLOWED = [
  'target', // relais typé `ShareClickTarget` (SocialShareButtons)
  'pathname', // chemin de route normalisé (AnalyticsPageView)
  'path',
  'String(cdRef)', // identifiant TaxRef (useTrackFicheView)
  // ── Élargissement CONSCIENT, story analytics-4 (interactions internes) ──────────────────
  // Ces trois-là sont des **clés de vocabulaire fermé issues du CODE**, jamais une saisie ni
  // une VALEUR de filtre :
  //   `filterKey` → clé d'axe de `FilterState` territoire (`selectedMois`, `selectedRegne`…) ;
  //   `axis`      → axe de `FicheFilterEvent` (`temporal`, `taxo`, `listeRouge`…) ;
  //   `statKey`   → clé de registre de visu (`STATS_REGISTRY` / `FICHE_VISU_REGISTRY`).
  // ⚠️ La VALEUR du filtre (`event.value` : nom d'espèce, territoire, année) n'est JAMAIS
  // émise — elle n'a aucun nom whitelisté, et c'est ce qui l'en empêche mécaniquement.
  // ⚠️ `key` reste HORS liste, volontairement : le fossile de mutation-check
  // `track('filter_apply', { target: key, meta })` doit continuer de rougir (c'est la preuve
  // que la garde mord). C'est pourquoi `ficheStore.toggleStat` renomme son paramètre local
  // en `statKey` au lieu d'ajouter `key` ici.
  'filterKey',
  'axis',
  'statKey',
]

/**
 * Grammaire fermée des VALEURS de `meta`. Clés libres (elles ne portent pas de donnée),
 * valeurs strictement whitelistées. Le shorthand `{ rang }` est la forme attendue.
 */
const META_VALUE_ALLOWED = ['rang', 'type', 'mode', 'surface']

const IDENT = /^[A-Za-z_$][\w$]*$/
const STRING_LITERAL = /^'[^'\\]*'$|^"[^"\\]*"$/
const SCALAR_LITERAL = /^(?:true|false|null|-?\d+(?:\.\d+)?)$/

/** Retire commentaires de ligne et de bloc SANS toucher au contenu des chaînes. */
function stripComments(src: string): string {
  let out = ''
  let mode: 'code' | 'line' | 'block' | "'" | '"' | '`' = 'code'
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    const n = src[i + 1]
    if (mode === 'code') {
      if (c === '/' && n === '/') { mode = 'line'; i++; continue }
      if (c === '/' && n === '*') { mode = 'block'; i++; continue }
      if (c === "'" || c === '"' || c === '`') mode = c
      out += c
      continue
    }
    if (mode === 'line') { if (c === '\n') { mode = 'code'; out += c } ; continue }
    if (mode === 'block') { if (c === '*' && n === '/') { mode = 'code'; i++ } ; continue }
    // à l'intérieur d'une chaîne
    if (c === '\\') { out += c + (src[i + 1] ?? ''); i++; continue }
    if (c === mode) mode = 'code'
    out += c
  }
  return out
}

/** Découpe une liste d'arguments/propriétés au premier niveau de profondeur. */
function splitTopLevel(inner: string): string[] {
  const parts: string[] = []
  let depth = 0
  let quote: string | null = null
  let buf = ''
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i]
    if (quote) {
      buf += c
      if (c === '\\') { buf += inner[i + 1] ?? ''; i++ }
      else if (c === quote) quote = null
      continue
    }
    if (c === "'" || c === '"' || c === '`') { quote = c; buf += c; continue }
    if ('([{'.includes(c)) depth++
    if (')]}'.includes(c)) depth--
    if (c === ',' && depth === 0) { parts.push(buf.trim()); buf = ''; continue }
    buf += c
  }
  if (buf.trim()) parts.push(buf.trim())
  return parts
}

interface Emitter {
  path: string
  rel: string
  /** Noms locaux sous lesquels `track` est appelé dans ce fichier (alias inclus). */
  localNames: string[]
  /** Formes d'import que la garde ne sait PAS suivre (namespace, import dynamique). */
  opaqueImports: string[]
  source: string
}

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      if (entry === '__tests__' || entry === 'node_modules') continue
      walk(full, out)
    } else if (/\.tsx?$/.test(entry)) {
      out.push(full)
    }
  }
  return out
}

/**
 * Découverte des émetteurs. On ne cherche PAS une sous-chaîne d'import figée (la v1 le
 * faisait : `from "…"` en guillemets doubles ou un import relatif lui échappaient) mais
 * toute citation du module — puis on résout le **nom local** réellement appelé.
 */
function readEmitter(path: string): Emitter | null {
  const raw = readFileSync(path, 'utf-8')
  const source = stripComments(raw)
  if (!TRACK_MODULE.test(source)) return null

  const localNames: string[] = []
  const opaqueImports: string[] = []

  // import { track } / { track as emit } / { a, track as t } from '…track'
  for (const m of source.matchAll(
    new RegExp(String.raw`import\s*\{([^}]*)\}\s*from\s*${TRACK_MODULE.source}`, 'g')
  )) {
    for (const spec of m[1].split(',')) {
      const [orig, alias] = spec.split(/\s+as\s+/).map((s) => s.trim())
      if (orig === 'track') localNames.push(alias || 'track')
    }
  }
  // import * as ns from '…track'  /  await import('…track')  ⇒ non suivables : on refuse.
  for (const m of source.matchAll(
    new RegExp(String.raw`import\s*\*\s*as\s*([\w$]+)\s*from\s*${TRACK_MODULE.source}`, 'g')
  )) opaqueImports.push(`import * as ${m[1]}`)
  if (new RegExp(String.raw`import\s*\(\s*${TRACK_MODULE.source}`).test(source)) {
    opaqueImports.push('import() dynamique')
  }

  if (localNames.length === 0 && opaqueImports.length === 0) return null // le module lui-même
  return { path, rel: relative(REPO, path), localNames, opaqueImports, source }
}

/** Extrait le texte de chaque appel d'émission (parenthèses équilibrées), hors commentaires. */
function extractCalls(e: Emitter): string[] {
  const calls: string[] = []
  for (const name of e.localNames) {
    const re = new RegExp(String.raw`\b${name}\s*\(`, 'g')
    let m: RegExpExecArray | null
    while ((m = re.exec(e.source)) !== null) {
      let depth = 1
      let i = m.index + m[0].length
      while (i < e.source.length && depth > 0) {
        if (e.source[i] === '(') depth++
        else if (e.source[i] === ')') depth--
        i++
      }
      calls.push(e.source.slice(m.index, i))
    }
  }
  return calls
}

/**
 * Valide UN appel contre la grammaire fermée. Retourne la liste des motifs de refus
 * (vide = conforme).
 */
export function violationsOf(call: string): string[] {
  const open = call.indexOf('(')
  const args = splitTopLevel(call.slice(open + 1, call.lastIndexOf(')')))
  if (args.length <= 1) return [] // `track('page_view')` — aucun payload, rien à fuiter

  const payload = args[1]
  if (!payload.startsWith('{') || !payload.endsWith('}')) {
    return [`payload non littéral (\`${payload}\`) : la garde ne peut pas l'inspecter`]
  }

  /** `'lien' satisfies ShareClickTarget` — l'annotation ne change pas la valeur émise. */
  const unwrap = (v: string) => v.replace(/\s+satisfies\s+[\w.<>[\]|]+$/, '').trim()

  const bad: string[] = []
  for (const prop of splitTopLevel(payload.slice(1, -1))) {
    const sep = prop.indexOf(':')
    const key = (sep === -1 ? prop : prop.slice(0, sep)).trim()
    const value = unwrap((sep === -1 ? prop : prop.slice(sep + 1)).trim())

    if (key === 'target') {
      if (STRING_LITERAL.test(value) || TARGET_ALLOWED.includes(value)) continue
      bad.push(`target = \`${value}\` (ni littéral, ni identifiant whitelisté : ${TARGET_ALLOWED.join(', ')})`)
      continue
    }
    if (key === 'meta') {
      if (!value.startsWith('{') || !value.endsWith('}')) {
        bad.push(`meta = \`${value}\` : doit être un objet littéral, sinon rien n'est inspectable`)
        continue
      }
      for (const entry of splitTopLevel(value.slice(1, -1))) {
        const s = entry.indexOf(':')
        const v = unwrap((s === -1 ? entry : entry.slice(s + 1)).trim())
        if (STRING_LITERAL.test(v) || SCALAR_LITERAL.test(v)) continue
        if (IDENT.test(v) && META_VALUE_ALLOWED.includes(v)) continue
        bad.push(`meta.${(s === -1 ? entry : entry.slice(0, s)).trim()} = \`${v}\` (valeur hors vocabulaire fermé : ${META_VALUE_ALLOWED.join(', ')})`)
      }
      continue
    }
    bad.push(`clé de payload inconnue \`${key}\` (seuls \`target\` et \`meta\` existent)`)
  }
  return bad
}

const EMITTERS = walk(SRC)
  .map(readEmitter)
  .filter((e): e is Emitter => e !== null)

describe('INV-006 — aucun payload analytics ne transporte d’URL ni de contenu utilisateur', () => {
  it('la garde ne passe pas à vide (des émetteurs existent et sont scannés)', () => {
    // Sans ce contrôle, renommer/déplacer le module d'émission ferait passer la garde en ne
    // testant plus rien — le mode d'échec classique d'une garde par analyse statique.
    // Le comptage porte sur les appels RÉELS : `stripComments` a retiré la prose, où
    // « appelle donc `track()` » gonflait le total de la v1.
    // ⚠️ **Planchers RELEVÉS avec le dépôt (analytics-4 : 6→9 fichiers, 7→11 appels).** Les
    // laisser à leur valeur d'analytics-2 aurait laissé une marge de 3 fichiers / 4 appels —
    // c'est-à-dire EXACTEMENT la contribution des 4 nouveaux émetteurs : si les 3 fichiers de
    // store devenaient invisibles au scan (import déplacé, barrel, ré-export), leurs `it.each`
    // cesseraient simplement d'exister, cette garde resterait verte, et INV-006 ne couvrirait
    // plus aucun des call-sites d'interaction interne. Un plancher qui ne suit pas le dépôt est
    // un plancher qui cesse d'être un plancher.
    expect(EMITTERS.length).toBeGreaterThanOrEqual(9)
    const totalCalls = EMITTERS.reduce((n, e) => n + extractCalls(e).length, 0)
    expect(totalCalls).toBeGreaterThanOrEqual(11)
  })

  it.each(EMITTERS.map((e) => [e.rel, e] as const))(
    '%s — tout payload track() reste dans le vocabulaire fermé',
    (rel, e) => {
      // Un import namespace ou dynamique rend les appels introuvables : la v1 laissait
      // passer un tel fichier en silence. Ici il rougit — l'angle mort devient visible.
      expect(
        e.opaqueImports,
        `INV-006 : ${rel} importe le client d'émission sous une forme que la garde ne sait pas ` +
          `suivre (${e.opaqueImports.join(', ')}). Utiliser \`import { track } from '@/lib/analytics/track'\`.`
      ).toEqual([])

      const offenders = extractCalls(e).flatMap((call) => {
        const v = violationsOf(call)
        return v.length ? [`${call.replace(/\s+/g, ' ')} → ${v.join(' ; ')}`] : []
      })

      expect(
        offenders,
        `INV-006 : ${rel} passe au payload analytics une valeur hors vocabulaire fermé. ` +
          `Un \`target\`/\`meta\` est un littéral ou un identifiant whitelisté (clé, cd_ref, chemin ` +
          `normalisé, type de partage), JAMAIS un lien de partage (\`?meta=\` porte du texte rédigé ` +
          `par l'utilisateur), du HTML, ni une saisie. Si la valeur est légitime, l'ajouter à ` +
          `TARGET_ALLOWED / META_VALUE_ALLOWED est une décision consciente — c'est le moment de ` +
          `relire INV-006. Appel(s) fautif(s) : ${offenders.join(' | ')}`
      ).toEqual([])
    }
  )
})

describe('INV-006 — la garde elle-même mord (mutation-check fossilisé)', () => {
  // Une garde jamais rougie ne vaut rien. Ces cas sont les violations RÉELLES qu'un développeur
  // bien intentionné écrirait — et que la deny-list de la v1 laissait toutes passer.
  it.each([
    ["track('share_click', { target: 'lien', meta: { apercu: tiptapContent } })", 'texte Tiptap rédigé par l’utilisateur'],
    ["track('share_click', { target: 'lien', meta: { lien: serializeLink({}) } })", 'URL enrichie via l’API canonique'],
    ["track('page_view', { target: pageUrl })", 'composé camelCase que /\\burl\\b/ ne voyait pas'],
    ["track('filter_apply', { target: key, meta })", 'payload monté en variable'],
    ["track('share_click', { target: enrichedUrl })", 'la violation historique, toujours attrapée'],
    ["track('page_view', payload)", 'payload entier non littéral'],
    ["track('share_click', { target: 'lien', debug: snippet })", 'clé de payload inventée'],
  ])('rougit sur %s (%s)', (call) => {
    expect(violationsOf(call)).not.toEqual([])
  })

  it.each([
    "track('page_view', { target: pathname })",
    "track('fiche_view', { target: String(cdRef), meta: { rang } })",
    "track('share_click', { target: 'lien' })",
    "track('share_click', { target })",
    "track('page_view')",
    // Story analytics-4 — les 4 choke-points d'interaction interne.
    "track('filter_apply', { target: filterKey })",
    "track('filter_apply', { target: axis })",
    "track('stat_toggle', { target: statKey })",
  ])('reste vert sur %s (les émissions légitimes d’aujourd’hui)', (call) => {
    expect(violationsOf(call)).toEqual([])
  })
})

describe('INV-006 — l’élargissement d’analytics-4 n’a pas ouvert la porte', () => {
  // L'élargissement de `TARGET_ALLOWED` (filterKey/axis/statKey) est la partie DANGEREUSE de
  // la story : trois noms de plus, et la garde perd sa morsure si on y ajoute le nom
  // « évident » (`key`) ou si on laisse passer la VALEUR d'un filtre. Ces trois assertions
  // sont l'ancrage de ce refus — sans elles, l'élargissement serait indistinguable d'un
  // relâchement.
  it('`key` n’est PAS whitelisté (son fossile de mutation-check doit rester rouge)', () => {
    expect(TARGET_ALLOWED).not.toContain('key')
    expect(violationsOf("track('filter_apply', { target: key })")).not.toEqual([])
  })

  it('la garde mord encore sur un target au nom non whitelisté', () => {
    // Le mode d'échec réel : un 5ᵉ choke-point instrumenté avec une variable au nom local
    // quelconque. Rien ne casse à l'écran ; c'est ce test qui doit le voir.
    for (const nom of ['k', 'valeur', 'value', 'filtre', 'chart']) {
      expect(
        violationsOf(`track('filter_apply', { target: ${nom} })`),
        `un target nommé \`${nom}\` doit rougir`,
      ).not.toEqual([])
    }
  })

  it('les formes NAÏVES d’émission d’une valeur de filtre rougissent', () => {
    // `event.value` porte un nom d'espèce, un code territoire, une année : seule la CLÉ est
    // mesurée (AC3).
    // ⚠️ **Portée exacte, à ne pas surestimer** : cette garde inspecte le NOM de l'identifiant
    // placé en `target`, pas la valeur qu'il contient. `const filterKey = String(event.value)`
    // resterait donc VERT — le nom est whitelisté, et `SAFE_TOKEN` accepte `Vulpes` à
    // l'ingestion. Ce que la garde rend coûteux, c'est d'écrire une émission de valeur **sans y
    // penser** : les trois formes ci-dessous sont celles qui viennent naturellement sous les
    // doigts. Le reste tient au sens des noms whitelistés (`filterKey` DOIT contenir une clé),
    // qui est une convention portée par la revue — pas par le test. La dire ici évite qu'un
    // lecteur croie la garde plus forte qu'elle n'est et arrête d'y penser.
    expect(violationsOf("track('filter_apply', { target: event.value })")).not.toEqual([])
    expect(violationsOf("track('filter_apply', { target: String(event.value) })")).not.toEqual([])
    expect(violationsOf("track('filter_apply', { target: filterKey, meta: { valeur } })")).not.toEqual([])
  })
})
