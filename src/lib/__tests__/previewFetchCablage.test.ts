// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-2-routes-api` (BAS-2) — **GARDE STATIQUE du câblage des
 * APPELS DE DONNÉES** (AC5, AC6).
 *
 * ## Le mode d'échec, écrit une fois pour ne plus le redécouvrir
 *
 * **Un `fetch` ajouté demain ne casse rien.** La page s'affiche, les données arrivent, les tests
 * passent, le build passe. Le graphique montre simplement la configuration de la BASE au lieu de
 * celle que le prospect vient de régler — au milieu d'une page dont le reste, lui, est
 * prévisualisé. TypeScript ne peut rien voir : `fetch(url)` et `fetch(avecPreviewFetch(url))`
 * ont exactement la même signature.
 *
 * ⇒ Même famille que `previewLiensCablage.test.ts` (BAS-1bis), dont ce fichier reprend le
 * squelette : garde statique auto-découvrante, valve nommée, contrôle anti-vide, contrôle
 * anti-tautologie.
 *
 * ## Trois rideaux, et le TROISIÈME est le plus important bien qu'il ne morde sur rien
 *
 * | Rideau | Ce qu'il scanne | Ce que coûterait son absence |
 * |---|---|---|
 * | R1 | `fetch(` dans `src/**`, hors `src/app/api/**` | des données non prévisualisées au milieu d'une page qui l'est |
 * | R2 | `navigator.sendBeacon(` | idem, sur un canal que R1 ne voit pas |
 * | R3 | `new EventSource(` · `new XMLHttpRequest(` · `axios` | ⛔ **rien aujourd'hui, et c'est le sujet** |
 *
 * ⛔ **R3 est le rideau que la leçon de BAS-1bis impose.** L'inventaire de cette story-là avait
 * été établi par `grep "from 'next/link'"`, méthode **structurellement aveugle** au canal que le
 * dépôt n'utilise pas encore — et **deux fuites réelles vivaient dans cet angle mort au moment
 * du merge**, sous dix tests verts. Ne jamais inventorier une famille d'appels par le seul
 * moyen qu'elle emploie aujourd'hui.
 *
 * ## Ce qui est CLASSÉ, et pourquoi ce n'est pas « oublié » (D10)
 *
 * Trois canaux du dépôt ne sont **pas** des `fetch` décorables, chacun pour sa raison :
 * `navigator.sendBeacon('/api/track')` (la route ne lit aucune config, et la mesure d'audience
 * n'a pas à distinguer un visiteur de démonstration) ; les tuiles raster injectées dans un
 * StyleSpec MapLibre (ce n'est pas un `fetch` JS, et décorer chaque tuile fragmenterait le cache
 * navigateur) ; le GeoJSON monde (asset statique, hors `/api`). Ils portent une valve, pas un
 * silence — sinon le premier canal ajouté demain passerait pour l'un d'eux.
 *
 * Valve : `preview-fetch-exempt: <raison>`, sur les lignes de l'appel **ou dans le commentaire
 * qui le précède immédiatement** — jamais en tête de fichier (une valve de fichier exempterait
 * aussi ce qu'on y ajoutera demain).
 *
 * ## Les deux angles morts HÉRITÉS, qu'il ne ferme pas
 *
 * Communs à toutes les gardes statiques du dépôt, consignés en dette acceptée : `finAppel`
 * compte les parenthèses vues **dans un littéral de chaîne**, et un alias d'import contourne le
 * motif. La garde couvre la faute **naturelle**, celle qu'on commet par copier-coller.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '..', '..')
const VALVE = /preview-fetch-exempt:/

interface Occurrence {
  fichier: string
  ligne: number
  extrait: string
  argument: string
  valve: boolean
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

/** Fin de l'expression parenthésée ouverte à `debut` (index du `(`), parenthèses équilibrées. */
function finAppel(src: string, debut: number): number {
  let profondeur = 0
  for (let i = debut; i < src.length; i++) {
    if (src[i] === '(') profondeur++
    else if (src[i] === ')') {
      profondeur--
      if (profondeur === 0) return i
    }
  }
  return src.length - 1
}

const ligneDe = (src: string, index: number) => src.slice(0, index).split('\n').length

/** Les lignes de commentaire **contiguës** immédiatement au-dessus de `index` (0-basé). */
function commentaireAttenant(lignes: string[], index: number): string[] {
  const out: string[] = []
  for (let i = index - 1; i >= 0 && /^\s*(\/\/|\*|\/\*|\{\/\*)/.test(lignes[i]); i--) out.unshift(lignes[i])
  return out
}

/**
 * Scanne pour un motif d'APPEL, en multi-ligne, sur la source **strippée** de ses commentaires —
 * mais la valve est lue sur les lignes **BRUTES** couvertes par l'appel (`stripComments` préserve
 * les sauts de ligne, donc les deux vues ont le même numérotage).
 *
 * ⚠️ `exclus` retire les **répertoires** hors périmètre. `src/app/api/**` en fait partie : une
 * route handler qui appelle un tiers (un proxy de tuiles, par exemple) n'a rien à
 * décorer, et son URL n'est même pas une URL de cette application.
 */
function appels(motif: RegExp, exclus: string[] = ['app/api']): Occurrence[] {
  const out: Occurrence[] = []
  for (const f of fichiersTs(SRC)) {
    const rel = path.relative(SRC, f)
    if (exclus.some((d) => rel.startsWith(d + path.sep))) continue
    const brut = fs.readFileSync(f, 'utf8')
    const lignesBrutes = brut.split('\n')
    const propre = stripComments(brut)
    const re = new RegExp(motif.source, 'g')
    let m: RegExpExecArray | null
    while ((m = re.exec(propre)) !== null) {
      const ouvrante = propre.indexOf('(', m.index + m[0].length - 1)
      const fin = finAppel(propre, ouvrante)
      const debutLigne = ligneDe(propre, m.index)
      const finLigne = ligneDe(propre, fin)
      const brutesDeLAppel = [
        ...commentaireAttenant(lignesBrutes, debutLigne - 1),
        ...lignesBrutes.slice(debutLigne - 1, finLigne),
      ].join('\n')
      out.push({
        fichier: rel,
        ligne: debutLigne,
        extrait: propre.slice(m.index, fin + 1).replace(/\s+/g, ' ').slice(0, 120),
        argument: propre.slice(ouvrante + 1, fin),
        valve: VALVE.test(brutesDeLAppel),
      })
    }
  }
  return out
}

/** La porte des appels de données, reconnue par son NOM (convention du lot). */
const PORTE = /avecPreviewFetch/

const rapport = (o: Occurrence[]) => o.map((x) => `${x.fichier}:${x.ligne}  ${x.extrait}`)

describe('BAS-2 / AC5 — la VALVE elle-même est bornée', () => {
  it('⚠️ une ligne de code entre le commentaire et l’appel COUPE la valve', () => {
    const lignes = [
      '// preview-fetch-exempt: raison légitime',
      "fetch('/api/a')",
      "fetch('/api/b')",
    ]
    expect(commentaireAttenant(lignes, 1)).toEqual(['// preview-fetch-exempt: raison légitime'])
    expect(commentaireAttenant(lignes, 2)).toEqual([])
  })
})

// ─── R1 — les `fetch` ────────────────────────────────────────────────────────

describe('BAS-2 / AC5 · R1 — tout appel de données passe par `avecPreviewFetch`', () => {
  /**
   * ⚠️ Le lookbehind `(?<![.\w])` est ce qui distingue `fetch(` de ses homonymes : `fetchApi(`,
   * `fetchSilent(` (les deux hubs de F1, décorés à l'intérieur), `prefetch(` et
   * `avecPreviewFetch(` lui-même. La seconde alternative rattrape les formes qualifiées
   * (`window.fetch(`), que le lookbehind aurait sinon écartées.
   */
  const FETCH = /(?<![.\w])fetch\s*\(|\b(?:window|globalThis|self)\.fetch\s*\(/

  it('aucun `fetch` nu, sauf valve explicite', () => {
    const fautifs = rapport(appels(FETCH).filter((o) => !o.valve && !PORTE.test(o.argument)))
    expect(
      fautifs,
      'Ces appels de données IGNORENT le réglage du visiteur :\n  ' +
        fautifs.join('\n  ') +
        '\n→ envelopper l’URL par `avecPreviewFetch()` (@/lib/previewFetch), ou poser la valve ' +
        '`preview-fetch-exempt: <raison>`.\n' +
        '⚠️ Échec MUET : la page s’affiche, les données arrivent, et le graphique montre la ' +
        'configuration de la BASE au milieu d’une page qui, elle, est prévisualisée.'
    ).toEqual([])
  })

  it('la garde voit bien des `fetch` (sinon elle passerait à vide)', () => {
    // ⚠️ Occurrences SCANNÉES (valves comprises), jamais les violations : sinon l'assertion
    // devient rouge par construction une fois l'AC satisfaite.
    expect(appels(FETCH).length).toBeGreaterThanOrEqual(25)
  })

  it('⚠️ contrôle anti-tautologie : la faute rougit, y compris en MULTI-LIGNE', () => {
    const faute = "const r = await fetch(\n  `/api/especes/${cdRef}/stats/`,\n  { signal }\n)"
    const correct = "const r = await fetch(\n  avecPreviewFetch(`/api/especes/${cdRef}/stats/`),\n  { signal }\n)"
    const argumentDe = (s: string) => {
      const i = s.indexOf('(')
      return s.slice(i + 1, finAppel(s, i))
    }
    expect(FETCH.test(faute)).toBe(true)
    expect(PORTE.test(argumentDe(faute))).toBe(false) // ⇒ violation
    expect(PORTE.test(argumentDe(correct))).toBe(true) // ⇒ épargné
    // ⛔ Une garde ligne à ligne verrait `fetch(` sans jamais voir l'argument de la ligne
    // suivante, et déclarerait vert le code fautif.
    expect(faute.split('\n')[0]).not.toMatch(PORTE)
    expect(correct.split('\n')[0]).not.toMatch(PORTE)
  })

  it('⚠️ le motif épargne les HOMONYMES : `fetchApi(`, `prefetch(`, `avecPreviewFetch(`', () => {
    expect(FETCH.test('return fetchApi<T>(url, signal)')).toBe(false)
    expect(FETCH.test('router.prefetch(href)')).toBe(false)
    expect(FETCH.test('return avecPreviewFetch(url)')).toBe(false)
    expect(FETCH.test('const p = fetchSilent(url)')).toBe(false)
    // …et attrape les formes qualifiées, que le lookbehind aurait écartées.
    expect(FETCH.test('await window.fetch(url)')).toBe(true)
    expect(FETCH.test('await globalThis.fetch(url)')).toBe(true)
  })

  it('⚠️ une MENTION en commentaire ne compte jamais (trois vivent dans `src/**`)', () => {
    // `regionRef.ts` et `adminSchemas.ts` citent le mot en annonçant cette story ; sans
    // `stripComments` la garde serait rouge sur du texte, donc désarmée par lassitude.
    expect(stripComments("// atteinte par un `fetch()` client qui ne lit rien").includes('fetch(')).toBe(false)
  })
})

// ─── R2 — `sendBeacon` ───────────────────────────────────────────────────────

describe('BAS-2 / AC5 · R2 — `navigator.sendBeacon` est un appel réseau que R1 ne voit pas', () => {
  const BEACON = /\bnavigator\.sendBeacon\s*\(|\bsendBeacon\s*\(/

  it('aucun `sendBeacon` non classé', () => {
    const fautifs = rapport(appels(BEACON).filter((o) => !o.valve && !PORTE.test(o.argument)))
    expect(
      fautifs,
      'Ces envois réseau ne sont ni décorés ni classés :\n  ' +
        fautifs.join('\n  ') +
        '\n→ décorer par `avecPreviewFetch()`, ou poser la valve `preview-fetch-exempt: <raison>`.'
    ).toEqual([])
  })

  it('la garde voit bien l’émetteur d’analytics (sinon elle passerait à vide)', () => {
    expect(appels(BEACON).length).toBeGreaterThanOrEqual(1)
  })

  it('⚠️ contrôle anti-tautologie', () => {
    expect(BEACON.test("navigator.sendBeacon('/api/track', blob)")).toBe(true)
    expect(BEACON.test('const ok = sendBeacon(url, body)')).toBe(true)
    expect(BEACON.test('// on n’utilise pas beacon ici')).toBe(false)
  })
})

// ─── R3 — les primitives que le dépôt n'utilise PAS ENCORE ───────────────────

describe('BAS-2 / AC5 · R3 — ⛔ le canal ajouté DEMAIN', () => {
  /**
   * ⛔ **Ce rideau ne mord sur rien aujourd'hui, et c'est exactement sa raison d'être.** Un
   * inventaire établi par l'import utilisé *aujourd'hui* est structurellement aveugle au canal
   * ajouté *demain* — la leçon coûteuse de BAS-1bis, où deux fuites réelles vivaient dans cet
   * angle mort au moment du merge, avec dix rideaux au vert au-dessus.
   *
   * Le jour où quelqu'un ajoute un `EventSource`, un `XMLHttpRequest` ou `axios`, ce test rougit
   * et l'oblige à se prononcer : décorer, ou classer avec une raison.
   */
  const AUTRES = /new\s+EventSource\s*\(|new\s+XMLHttpRequest\s*\(|\baxios\s*\.\s*\w+\s*\(/

  it('aucune primitive réseau alternative non classée', () => {
    const fautifs = rapport(appels(AUTRES).filter((o) => !o.valve && !PORTE.test(o.argument)))
    expect(
      fautifs,
      'Une primitive réseau NOUVELLE est apparue, et rien ne dit si elle porte le réglage du ' +
        'visiteur :\n  ' +
        fautifs.join('\n  ') +
        '\n→ décorer son URL par `avecPreviewFetch()`, ou poser la valve ' +
        '`preview-fetch-exempt: <raison>`.\n' +
        '⛔ Ne PAS retirer ce rideau au motif qu’il ne mordait sur rien : c’est sa fonction.'
    ).toEqual([])
  })

  it('⚠️ contrôle anti-tautologie : le motif reconnaîtrait les trois formes', () => {
    const argumentDe = (s: string) => {
      const i = s.indexOf('(')
      return s.slice(i + 1, finAppel(s, i))
    }
    for (const faute of [
      "const es = new EventSource('/api/flux')",
      "const x = new XMLHttpRequest()",
      "const r = await axios.get('/api/especes/catalogue')",
    ]) {
      expect(AUTRES.test(faute), faute).toBe(true)
      expect(PORTE.test(argumentDe(faute)), faute).toBe(false)
    }
    expect(AUTRES.test("const r = await axios.get(avecPreviewFetch('/api/x'))")).toBe(true)
    expect(PORTE.test(argumentDe("axios.get(avecPreviewFetch('/api/x'))"))).toBe(true)
    // Une mention nue du mot ne suffit pas : il faut un APPEL.
    expect(AUTRES.test("import axios from 'axios'")).toBe(false)
  })
})

// ─── AC6 (clause négative) — aucune concaténation nue de `?preview=` ─────────

describe('BAS-2 / AC6 — ⛔ aucun `?preview=${…}` concaténé dans une URL d’API', () => {
  /**
   * Reprise **verbatim** de la clause négative de `previewLiensCablage.test.ts`, et elle est
   * plus mordante ici : la charge est du base64 **standard**, son alphabet contient `+`, et dans
   * une query string `+` signifie ESPACE. `sanitizePreviewParam` répare aujourd'hui à la lecture,
   * mais un producteur qui s'appuie sur la réparation de son consommateur est un producteur qui
   * ment — et c'est justement cette story qui fait changer la lecture de main (des `searchParams`
   * de Next vers des `fetch`).
   *
   * ⛔ Motif interdit **sans valve possible**.
   */
  const CONCAT = /[?&]preview=\$\{|['"][?&]preview=['"]\s*\+/

  it('aucun fichier ne fabrique le paramètre à la main', () => {
    const fautifs: string[] = []
    for (const f of fichiersTs(SRC)) {
      const propre = stripComments(fs.readFileSync(f, 'utf8'))
      propre.split('\n').forEach((l, i) => {
        if (CONCAT.test(l)) fautifs.push(`${path.relative(SRC, f)}:${i + 1}  ${l.trim().slice(0, 120)}`)
      })
    }
    expect(
      fautifs,
      'Ces sites fabriquent `?preview=` à la main :\n  ' +
        fautifs.join('\n  ') +
        '\n→ passer par `avecPreviewFetch()` (@/lib/previewFetch), qui percent-encode la charge.'
    ).toEqual([])
  })

  it('⚠️ contrôle anti-tautologie : le motif reconnaît les deux formes de la faute', () => {
    expect(CONCAT.test('const u = `${endpoint}?preview=${preview}`')).toBe(true)
    expect(CONCAT.test("const u = endpoint + '?preview=' + preview")).toBe(true)
    expect(CONCAT.test('const u = `${endpoint}&preview=${preview}`')).toBe(true)
    expect(CONCAT.test('return avecPreviewFetch(url)')).toBe(false)
  })
})

// ─── R4 — les écrans ADMIN qui appellent une route PUBLIQUE décorée ──────────

describe('BAS-2 / AC5 · R4 — ⛔ un écran de configuration ne lit JAMAIS une donnée prévisualisée', () => {
  /**
   * ⛔ **Le rideau que la revue adverse du 2026-09-04 a rendu nécessaire, et il ne ressemble à
   * aucun des trois autres** : ici la faute n'est pas un `fetch` oublié, c'est un `fetch`
   * CORRECTEMENT décoré, appelé depuis le mauvais endroit.
   *
   * `src/app/admin/arbre-vivant/ArbreVivantComposer.tsx` appelle `loadCatalogueEspeces()`, donc
   * `fetchApi`, donc la porte. La route qu'il atteint, `/api/especes/catalogue`, **varie** sous
   * preview (`getRegionRefCdSig`, `getListeLrPreferee`). Or `/admin/arbre-vivant` est l'un des
   * 10 écrans **ouverts** par BAS-3 en bac à sable, et un écran de configuration doit montrer la
   * base RÉELLE (BAS-0, décision 5) — sinon l'admin règle son arbre sur un catalogue qui n'est
   * pas le sien, sans qu'aucune ligne ne paraisse fautive.
   *
   * ⚠️ **Aujourd'hui INERTE, et la raison est fragile** : `_previewCourant` n'est publié qu'au
   * rendu du `RootLayout`, c'est-à-dire au chargement COMPLET du document. Aucun lien interne du
   * dépôt ne mène du public vers `/admin` (seule `AdminSidebar` en porte un, déjà dans l'admin),
   * donc on n'y arrive qu'en tapant l'URL — rechargement complet, `valeur` à `null`, publication
   * remise à zéro. **Le jour où un lien « Configurer » apparaît sur une surface publique de
   * l'instance de démonstration** (le geste même que BAS-4 rend probable), la navigation devient
   * douce, le layout n'est pas re-rendu, et l'écran admin part chercher ses données avec le
   * preview du visiteur. Échec parfaitement muet.
   *
   * ⇒ Le rideau exige donc une décision ÉCRITE sur chaque import de loader décoré fait depuis un
   * écran admin. Valve : `preview-fetch-exempt: <raison>`.
   */
  const LOADERS_DECORES =
    /from\s+['"]@\/utils\/(?:csvLoader|orgName|mapCapture)['"]|from\s+['"]@\/lib\/data\/(?!admin)[\w-]+['"]/

  function fichiersAdmin(): string[] {
    const out: string[] = []
    for (const racine of [path.join(SRC, 'app', 'admin'), path.join(SRC, 'components', 'admin')]) {
      if (fs.existsSync(racine)) fichiersTs(racine, out)
    }
    return out
  }

  it('aucun écran admin n’importe un loader décoré sans décision écrite', () => {
    const fautifs: string[] = []
    for (const f of fichiersAdmin()) {
      const brut = fs.readFileSync(f, 'utf8')
      const propre = stripComments(brut)
      propre.split('\n').forEach((l, i) => {
        if (!LOADERS_DECORES.test(l)) return
        // La valve est lue sur les lignes BRUTES : la ligne d'import et son commentaire attenant.
        const lignes = brut.split('\n')
        const contexte = [...commentaireAttenant(lignes, i), lignes[i]].join('\n')
        if (!VALVE.test(contexte)) {
          fautifs.push(`${path.relative(SRC, f)}:${i + 1}  ${l.trim().slice(0, 120)}`)
        }
      })
    }
    expect(
      fautifs,
      'Ces écrans de CONFIGURATION appellent une route publique par une porte DÉCORÉE :\n  ' +
        fautifs.join('\n  ') +
        '\n⛔ Un écran admin doit lire la base RÉELLE (BAS-0, décision 5) — sinon l’admin règle ' +
        'son observatoire sur la prévisualisation d’un visiteur.\n' +
        '→ poser `preview-fetch-exempt: <raison>` sur l’import, après avoir vérifié que la route ' +
        'appelée ne varie pas sous preview (et le dire dans la raison).'
    ).toEqual([])
  })

  it('la garde voit bien des fichiers admin (sinon elle passerait à vide)', () => {
    expect(fichiersAdmin().length).toBeGreaterThanOrEqual(10)
  })

  it('⚠️ contrôle anti-tautologie : le motif attrape les loaders, épargne la porte admin', () => {
    expect(LOADERS_DECORES.test("import { loadCatalogueEspeces } from '@/utils/csvLoader'")).toBe(true)
    expect(LOADERS_DECORES.test("import { resolveOrgName } from '@/utils/orgName'")).toBe(true)
    expect(LOADERS_DECORES.test("import { loadChoroplethUiConfig } from '@/lib/data/choropleth'")).toBe(true)
    // ⛔ `@/lib/data/admin` est la porte NON décorée (D13) : l'écran admin doit l'utiliser.
    expect(LOADERS_DECORES.test("import { loadStatInfo } from '@/lib/data/admin'")).toBe(false)
  })
})
