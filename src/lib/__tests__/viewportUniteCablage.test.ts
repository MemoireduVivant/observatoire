// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-4.4 — GARDE STATIQUE **G4** : « une seule unité de hauteur de viewport, et elle
 * ne coupe pas le bas de l'écran ».
 *
 * ## Le mode d'échec, et il est MUET
 *
 * Sur iOS, `100vh` vaut la *large viewport* — la hauteur **barre d'URL rétractée**. Quand la
 * barre est déployée, un élément qui vaut `100vh` **dépasse par le bas**, et ce qui s'y trouve
 * devient inatteignable dès que le conteneur porte `overflow-hidden`. Rien ne casse : la page
 * se rend, tous les tests passent, et **aucun navigateur headless ne peut le voir** (sans barre
 * d'URL, `100vh == 100svh == 100dvh`). La preuve du correctif est un rituel sur appareil
 * physique ; cette garde ne prouve qu'une chose, mais elle la prouve à chaque exécution :
 * **l'unité écrite est la bonne**.
 *
 * ## D1 — la garde mord sur les PLAFONDS, jamais sur les planchers
 *
 * *Un plancher n'a jamais coupé personne.* Un `min-height` peut grandir : son seul effet quand
 * il est trop grand est une bande de fond en trop, cosmétique. Un `height` / `max-height`, lui,
 * **borne par le haut** : c'est la seule famille où le contenu disparaît.
 *
 * Les `min-h-*` sont donc **hors motif par construction, pas par exemption** — et c'est ce qui
 * permet à la garde de démarrer à ZÉRO plutôt qu'à dix-huit. Une garde qui démarre à dix-huit
 * violations est un backlog déguisé : on l'annote, puis on la met en `skip`.
 *
 * ## D2 — le motif couvre `h-screen`, qui compile en `height: 100vh`
 *
 * Sans ce second rideau, la garde serait **verte sur un dépôt qui garde `100vh` sur ses deux
 * plus grandes surfaces sous un autre nom**. C'est la question que l'Epic 28 posait
 * explicitement à cette story ; la réponse est oui, couvert.
 *
 * ## R1 procède par SOUSTRACTION, jamais par énumération de formes
 *
 * On relève **toute** occurrence de `\d+vh` en code, puis on **retire les planchers**. Ce qui
 * reste doit valoir zéro. Une liste de formes de plafond (`height:`, `max-h-[…]`, …) serait
 * aveugle à trois canaux réels du dépôt :
 *   - l'**attribut JSX** (`<X height="50vh" />` — la forme exacte que cette story a supprimée) ;
 *   - le **style inline calculé** (`style={{ height: h }}`, où `h` vaut `'50vh'` plus haut) ;
 *   - tout `vh` d'une **autre famille** (`top-[50vh]`, `translate-y-[50vh]`), qui ne clippe pas
 *     mais place un élément hors du viewport visuel sur iOS.
 * Une soustraction laisse mordre ce qu'on n'a pas prévu ; une énumération laisse **passer** ce
 * qu'on n'a pas prévu. Toute la différence est là, et elle est silencieuse.
 *
 * ## Périmètre
 *
 * `src/**` en `.ts`, `.tsx`, `.css`, hors `__tests__`, hors `admin/**` (R7 : le back-office
 * n'est ni migré, ni gardé, ni mesuré) et hors `embed/**` (la hauteur d'un embed est décidée
 * par le site hôte). Le marcheur **doit** inclure `.css` : `globals.css` porte un plafond
 * (`.presentation-mode [data-chart-key]`) et serait sinon un angle mort par construction —
 * c'est exactement ce qui était arrivé à la garde G2, qui ne lit que `.ts` / `.tsx`.
 *
 * ⛔ Les commentaires sont blanchis par `stripComments`, le module **partagé**, jamais par une
 * heuristique locale : le dépôt en portait sept copies maison, toutes avec le même angle mort
 * mesuré (INV-003). Et ce n'est pas cosmétique ici : **douze lignes de commentaire du dépôt
 * citent un `vh`**, et documentent toutes un refus ou un piège. Les réécrire pour faire taire
 * une garde serait détruire la mémoire que la garde protège (décision D9 de G2, verbatim).
 *
 * Valve : `viewport-exempt: <raison>` **sur la ligne**, jamais sur un fichier. Elle est lue sur
 * la ligne BRUTE (une valve est un commentaire, donc blanchie dans la ligne de code) — c'est
 * possible parce que `stripComments` préserve les sauts de ligne à l'identique.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { stripComments } from '@/test/stripComments'

const RACINE = path.resolve(__dirname, '..', '..')
// ⛔ La valve est ANCRÉE, et ce n'est pas une précaution de style : `/viewport-exempt:/` nu est
// un test de SOUS-CHAÎNE, donc `panzoom-viewport-exempt:` — une valve qui EXISTE déjà dans le
// dépôt (`PanZoomViewport.tsx`, garde `panzoomViewportContrat.test.ts`) — éteignait G4 sur sa
// ligne, sans qu'aucune raison n'ait jamais été écrite pour G4. Relevé en revue adverse le
// 2026-09-07. Deux valves voisines dont l'une avale l'autre est une exemption muette.
const VALVE = /(^|[^a-z-])viewport-exempt:/
const EXCLUS = new Set(['__tests__', 'node_modules', 'admin', 'embed'])

// ────────────────────────────────────────────────────────────────────────────
// Les deux rideaux, en prédicats PURS — testables sur une chaîne (AC6).
// ────────────────────────────────────────────────────────────────────────────

/**
 * Les segments PLANCHER d'une ligne : `min-h-[…vh]` (classe Tailwind) et
 * `min-height:` / `minHeight:` (propriété CSS ou style inline JS).
 *
 * ⛔ Le second motif est GOURMAND et s'arrête au `;`, au saut de ligne, à la `}` **ou au `:`
 * d'une déclaration suivante** — et c'est ce dernier caractère qui compte. Sa première version
 * (non gourmande jusqu'au premier `\d+vh`, bornée par `[^;\n}]`) ne comptait PAS la virgule,
 * or un objet de style JS sépare ses déclarations par des virgules et non par des `;` : sur
 * `style={{ minHeight: 0, maxHeight: '85vh' }}` le segment traversait `0, maxHeight: '` et
 * blanchissait le PLAFOND du voisin. Faux négatif muet, sur le canal que R1 revendique
 * nommément (« style inline calculé ») — mesuré en revue adverse le 2026-09-07.
 * ⚠️ Une déclaration CSS commence toujours par `nom:` : c'est donc le `:` qui borne, pas la
 * virgule — sans quoi `min-height: clamp(10px, 50vh, 90vh)`, un plancher légitime, deviendrait
 * un faux positif à sa seconde virgule.
 */
const SEGMENTS_PLANCHER: readonly RegExp[] = [
  /min-h-\[[^\]]*?\d+(?:\.\d+)?l?vh[^\]]*\]/gi,
  /min-?[Hh]eight\s*:\s*[^;\n}:]*/g,
]

/**
 * Une unité de viewport qui vaut la hauteur BARRE RÉTRACTÉE, donc le bug : `vh` **et `lvh`**.
 *
 * ⛔ `lvh` EST `100vh` sous un autre nom — *large viewport height*, la hauteur barre rétractée,
 * par définition. Il figurait parmi les innocents de la première version : la garde
 * *certifiait* la forme fautive, et un test rougissait si on la corrigeait. Relevé en revue
 * adverse le 2026-09-07. Seuls `dvh` (suit le chrome) et `svh` (hauteur barre déployée) sont
 * des corrections.
 * ⛔ La fin de motif est `(?![a-z])`, **jamais `\b`** : `_` est un caractère de mot, donc `\b`
 * ne trouvait aucune frontière dans `h-[calc(100vh_-_200px)]` — c'est-à-dire dans la SEULE
 * orthographe que la story prescrit (les valeurs arbitraires Tailwind n'admettent pas d'espace).
 * Le motif était aveugle à l'idiome qu'il existe pour surveiller.
 * ⚠️ Drapeau `i` : les unités CSS sont insensibles à la casse, `height: 100VH` est valide.
 */
const UNITE_HISTORIQUE = /\d+(?:\.\d+)?l?vh(?![a-z])/gi

/**
 * R1 — les `vh` de PLAFOND d'une ligne de code, par soustraction.
 * Renvoie les occurrences restantes une fois les segments plancher blanchis.
 */
export function plafondsVh(ligneDeCode: string): string[] {
  let reste = ligneDeCode
  for (const motif of SEGMENTS_PLANCHER) {
    // ⚠️ `motif.flags`, jamais `'g'` en dur : recopier le seul `g` perdait le `i` du premier
    // segment, donc `min-h-[60VH]` cessait d'être reconnu comme un plancher.
    reste = reste.replace(new RegExp(motif.source, motif.flags), (s) => ' '.repeat(s.length))
  }
  return reste.match(UNITE_HISTORIQUE) ?? []
}

/**
 * R2 — les utilitaires qui compilent en `height: 100vh` : `h-screen` **et `h-lvh`**
 * (plus leurs variantes `max-`).
 *
 * ⛔ `min-h-screen` est hors motif : le tiret qui le précède est écarté par `[^a-z0-9-]`. Un
 * motif naïf `/h-screen/` mordrait sur les douze planchers légitimes, la garde démarrerait à
 * douze violations, donc en `skip`, donc morte — l'inverse exact de la règle D1.
 * ⛔ `h-lvh` est ajouté pour la même raison que `lvh` dans R1 : *large viewport height* est la
 * hauteur barre RÉTRACTÉE, donc `h-screen` sous un troisième nom.
 * ⛔ `w-screen` est hors sujet : la largeur du viewport ne bouge pas avec la barre d'URL.
 */
export function plafondScreen(ligneDeCode: string): boolean {
  return /(^|[^a-z0-9-])(max-)?h-(screen|lvh)\b/.test(ligneDeCode)
}

// ────────────────────────────────────────────────────────────────────────────
// Marcheur
// ────────────────────────────────────────────────────────────────────────────

interface Ligne {
  fichier: string
  ligne: number
  code: string
  brut: string
}

function fichiers(dir: string, exclus: ReadonlySet<string>, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (exclus.has(e.name)) continue
      fichiers(p, exclus, acc)
    } else if (/\.(tsx?|css)$/.test(e.name)) acc.push(p)
  }
  return acc
}

function toutesLesLignes(): Ligne[] {
  const out: Ligne[] = []
  for (const f of fichiers(RACINE, EXCLUS)) {
    const rel = path.relative(RACINE, f).split(path.sep).join('/')
    const brut = fs.readFileSync(f, 'utf8')
    const lignesBrutes = brut.split('\n')
    stripComments(brut)
      .split('\n')
      .forEach((code, i) => out.push({ fichier: rel, ligne: i + 1, code, brut: lignesBrutes[i] }))
  }
  return out
}

const nommer = (l: Ligne, quoi: string) => `${l.fichier}:${l.ligne} → ${quoi} · ${l.brut.trim().slice(0, 110)}`

describe('28-4.4 / G4 — aucune hauteur de viewport qui borne par le haut', () => {
  it('R1 · aucun `vh` historique en PLAFOND (les `min-h-*` sont hors motif, pas exemptés)', () => {
    const v = toutesLesLignes()
      .filter((l) => !VALVE.test(l.brut))
      .flatMap((l) => plafondsVh(l.code).map((occ) => nommer(l, occ)))
    expect(
      v,
      "Sur iOS, `100vh` est la hauteur BARRE RÉTRACTÉE : ce qui la vaut dépasse par le bas " +
        "quand la barre est déployée. Utiliser `dvh` (suit le chrome) ou `svh` (constante, " +
        "pour ce qui héberge un viewport pan/zoom) :\n  " +
        v.join('\n  '),
    ).toEqual([])
  })

  it('R2 · aucun `h-screen` / `max-h-screen` — `100vh` déguisé en utilitaire', () => {
    const v = toutesLesLignes()
      .filter((l) => !VALVE.test(l.brut) && plafondScreen(l.code))
      .map((l) => nommer(l, 'h-screen'))
    expect(
      v,
      '`h-screen` compile en `height: 100vh` : même bug, invisible à tout motif `vh` littéral. ' +
        'Écrire `h-svh` ou `h-dvh`. ⛔ Ne PAS empiler `h-screen h-dvh` « pour le repli » : les ' +
        "deux utilitaires ont la même spécificité, c'est l'ordre de génération de la feuille qui " +
        'tranche, pas celui du `className`.' +
        `\n  ${v.join('\n  ')}`,
    ).toEqual([])
  })
})

describe('28-4.4 / G4 — la garde attrape ce qu’elle prétend attraper (anti-tautologie)', () => {
  // ⚠️ Sans ce bloc, un rideau dont le motif ne compile sur rien serait VERT et FAUX — le
  // mensonge le plus confortable du dispositif, puisqu'il est couvert par une CI verte.
  const MORDANTS_VH = [
    '<div className="h-[100vh]">',
    "<div style={{ height: '50vh' }}>",
    "  style={{ maxHeight: '85vh' }}",
    // La forme EXACTE que cette story a supprimée : un attribut JSX. Une énumération de
    // formes de plafond (`height:`, `max-h-[…]`) y est aveugle.
    '<ZoneSelector height="50vh" />',
    // Autre famille : ne clippe pas, mais place l'élément hors du viewport visuel sur iOS.
    '<div className="absolute top-[50vh]">',
    '<div className="translate-y-[50vh]">',
    // Les formes par lesquelles la régression revient réellement (mesurées en 28-1.5).
    '<div className="h-[calc(100vh-4rem)]">',
    // ⛔ La MÊME forme avec le tiret bas — la SEULE orthographe que la story prescrit, les
    // valeurs arbitraires Tailwind n'admettant pas d'espace. `\b` n'y trouvait aucune
    // frontière (`_` est un caractère de mot) : le motif était aveugle à son propre idiome.
    '<div className="h-[calc(100vh_-_200px)]">',
    '<div className="max-h-[90.5vh]">',
    '<div className="h-[min(90vh,600px)]">',
    '  height: 100vh !important;',
    // ⛔ `lvh` EST la hauteur barre rétractée, donc le bug. Il était classé innocent.
    // (L'utilitaire nu `h-lvh`, sans chiffre, relève de R2 : il est dans `MORDANTS_SCREEN`.)
    '<div className="h-[100lvh]">',
    '  height: 100lvh;',
    // ⚠️ Les unités CSS sont insensibles à la casse.
    '  height: 100VH;',
    // ⛔ Le plancher et le plafond dans le MÊME objet de style : la soustraction ne doit pas
    // traverser la virgule pour aller blanchir le voisin.
    "<div style={{ minHeight: 0, maxHeight: '85vh' }}>",
    "<div style={{ minHeight: '10px', height: '100vh' }}>",
    // Une valeur de hauteur qui transite par une variable : opaque au point d'usage, visible
    // à son point de DÉFINITION — c'est là que la soustraction la rattrape.
    "const HAUTEUR = '50vh'",
  ]

  const INNOCENTS_VH = [
    // Les dix-huit planchers du dépôt, sous leurs trois orthographes.
    '<main className="min-h-[60vh] flex items-center justify-center p-6">',
    "    minHeight: '100vh',",
    '  min-height: 60vh;',
    // La correction elle-même : un motif `vh` naïf rougirait sur ce qu'il demande.
    '<main className="h-svh flex flex-col overflow-hidden">',
    '<div className="max-h-[85dvh]">',
    '<div className="h-dvh">',
    '<div className="@2xl:h-[50dvh]">',
    '<div className="h-[calc(100dvh_-_200px)]">',
    // Un plancher qui vaut `lvh` reste un plancher : il ne coupe rien (D1).
    '<div className="min-h-[100lvh]">',
    '  min-height: 100lvh;',
    // Un plancher et un plafond DYNAMIQUE dans le même objet : rien à signaler.
    "<div style={{ minHeight: 0, maxHeight: '85dvh' }}>",
    // Un plancher CSS dont la valeur porte deux virgules : le segment va jusqu'au `;`.
    '  min-height: clamp(10px, 50vh, 90vh);',
    // ⛔ Une VARIABLE nommée `vh` — trois lignes réelles de `ChoroplethTaxoSearch.tsx`. Le
    // motif de `motifsHauteurViewport.ts` (`/(?<![dsl])vh\b/`, écrit pour du DOM rendu) mord
    // dessus ; celui d'ici exige le chiffre collé, parce qu'il lit du SOURCE.
    '  const vh = window.innerHeight',
    '  const spaceBelow = vh - rect.bottom - GAP',
    '    bottom: vh - (rect.top - GAP),',
    // La largeur n'est pas concernée : elle ne bouge pas avec la barre d'URL.
    '<div className="max-w-[90vw]">',
  ]

  const MORDANTS_SCREEN = [
    '<main className="h-screen flex flex-col overflow-hidden">',
    '<div className="w-screen h-screen p-4 flex flex-col">',
    '<div className="lg:h-screen">',
    '<div className="max-h-screen">',
    'h-screen',
    '<div className="h-lvh">',
    '<div className="max-h-lvh">',
  ]

  const INNOCENTS_SCREEN = [
    '<div className="flex min-h-screen">',
    '<div className="min-h-screen flex items-center justify-center">',
    '<body className="flex flex-col min-h-screen">',
    // La largeur : autre famille, hors sujet.
    '<div className="w-screen">',
    '<main className="h-svh flex flex-col overflow-hidden">',
    '<div className="h-dvh">',
    // Un plancher, sous les deux orthographes d'utilitaire.
    '<div className="min-h-lvh">',
  ]

  it('R1 · mord sur les chaînes fautives', () => {
    MORDANTS_VH.forEach((t) =>
      expect(plafondsVh(t).length, `R1 aurait dû signaler : ${t}`).toBeGreaterThan(0),
    )
  })

  it('R1 · laisse passer les planchers, les unités dynamiques et les faux positifs mesurés', () => {
    INNOCENTS_VH.forEach((t) => expect(plafondsVh(t), `R1 n'aurait pas dû signaler : ${t}`).toEqual([]))
  })

  it('R2 · mord sur les chaînes fautives', () => {
    MORDANTS_SCREEN.forEach((t) => expect(plafondScreen(t), `R2 aurait dû signaler : ${t}`).toBe(true))
  })

  it('R2 · laisse passer les douze `min-h-screen` légitimes', () => {
    INNOCENTS_SCREEN.forEach((t) =>
      expect(plafondScreen(t), `R2 n'aurait pas dû signaler : ${t}`).toBe(false),
    )
  })

  it('une ligne MIXTE : le plancher est soustrait, le plafond reste', () => {
    // ⛔ Le cas que la soustraction par SEGMENT gère et qu'une soustraction par LIGNE raterait :
    // blanchir la ligne entière parce qu'elle contient un `min-h-` laisserait passer le `85vh`.
    expect(plafondsVh('<div className="min-h-[60vh] max-h-[85vh]">')).toEqual(['85vh'])
  })

  it('la valve tait un rideau, et seulement sur sa ligne', () => {
    const fautif = '<main className="h-screen">'
    expect(plafondScreen(fautif)).toBe(true)
    expect(VALVE.test(fautif)).toBe(false)
    expect(VALVE.test(fautif + ' // viewport-exempt: raison')).toBe(true)
  })

  it('⛔ une valve VOISINE n’ouvre pas celle-ci', () => {
    // `panzoom-viewport-exempt:` existe dans le dépôt (`PanZoomViewport.tsx`, garde
    // `panzoomViewportContrat.test.ts`). Un `/viewport-exempt:/` nu est un test de
    // sous-chaîne : il l'acceptait, donc toute ligne valvée demain pour le contrat pan/zoom
    // sortait de G4 sans qu'une seule raison ait été écrite pour G4. Exemption MUETTE.
    expect(VALVE.test('/* Valve `panzoom-viewport-exempt: <raison>`. */')).toBe(false)
    expect(VALVE.test('const V = /panzoom-viewport-exempt:/')).toBe(false)
    // …et la valve propre continue de passer, en tête de ligne comme après un commentaire.
    expect(VALVE.test('viewport-exempt: raison')).toBe(true)
    expect(VALVE.test('  const X = 1 // viewport-exempt: raison')).toBe(true)
  })

  it('les commentaires qui documentent un refus ne sont jamais signalés', () => {
    // Verbatim du dépôt : douze lignes de commentaire citent un `vh`, toutes pour expliquer un
    // refus ou un piège. `stripComments` les blanchit AVANT lecture.
    const source = [
      "// ⚠️ Sans effet visuel tant que la feuille reste sous `max-h-[85dvh]`.",
      '/* un `h-screen` cité dans un commentaire de bloc */',
      'const ok = 1',
    ].join('\n')
    const lignes = stripComments(source).split('\n')
    expect(plafondsVh(lignes[0])).toEqual([])
    expect(plafondScreen(lignes[1])).toBe(false)
    // Le découpage préserve les sauts de ligne : la ligne 3 est toujours la ligne 3.
    expect(lignes[2]).toContain('const ok = 1')
  })
})

describe('28-4.4 / G4 — témoin de périmètre (AC7)', () => {
  // ⛔ Sans ce bloc, une faute de chemin rendrait la garde verte parce qu'elle ne lirait RIEN :
  // c'est le mode d'échec le moins visible d'une garde statique.
  it('la garde voit bien des fichiers, et le CSS en fait partie', () => {
    const f = fichiers(RACINE, EXCLUS)
    expect(f.length).toBeGreaterThan(200)
    expect(f.some((x) => x.endsWith('.css'))).toBe(true)
    expect(toutesLesLignes().length).toBeGreaterThan(10000)
  })

  it('`admin/**` et `embed/**` sont exclus — et ils EXISTENT, avec du code qui mordrait', () => {
    const reels = fichiers(RACINE, EXCLUS)
    expect(reels.some((f) => f.includes(`${path.sep}admin${path.sep}`))).toBe(false)
    expect(reels.some((f) => f.includes(`${path.sep}embed${path.sep}`))).toBe(false)

    // Assertion-témoin : sans l'exclusion, le marcheur les VOIT — et il y trouverait des
    // violations. Sans elle, « aucun fichier admin » pourrait juste vouloir dire
    // « le marcheur est cassé ».
    const sansExclusion = new Set(['__tests__', 'node_modules'])
    for (const dossier of [path.join(RACINE, 'app', 'admin'), path.join(RACINE, 'app', 'embed')]) {
      expect(fs.existsSync(dossier), dossier).toBe(true)
      expect(fichiers(dossier, sansExclusion).length).toBeGreaterThan(2)
    }
    // ⛔ Le témoin porte sur la STRUCTURE et sur le fait que le périmètre exclu contient bien
    // de la matière que les rideaux signaleraient — jamais sur une classe précise d'un écran
    // admin, que R7 autorise à changer demain.
    const matiereExclue = [
      ...fichiers(path.join(RACINE, 'app', 'admin'), sansExclusion),
      ...fichiers(path.join(RACINE, 'app', 'embed'), sansExclusion),
    ].flatMap((f) => stripComments(fs.readFileSync(f, 'utf8')).split('\n'))
    expect(
      matiereExclue.some((l) => plafondScreen(l) || plafondsVh(l).length > 0),
      'Le périmètre exclu ne contient plus aucune hauteur de viewport : le témoin ne prouve ' +
        "plus rien, et l'exclusion est peut-être devenue inutile.",
    ).toBe(true)
  })

  it('⛔ aucun `//` dans les feuilles de style scannées', () => {
    // `stripComments` traite `//` comme un commentaire de ligne. CSS n'en a pas — mais un
    // `url(https://…)` écrit demain blanchirait silencieusement la fin de sa ligne, et le
    // rideau y deviendrait aveugle. Ce témoin transforme un futur angle mort MUET en échec.
    for (const f of fichiers(RACINE, EXCLUS).filter((x) => x.endsWith('.css'))) {
      expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(/\/\//)
    }
  })
})

describe('28-4.4 / AC4 — les dix-huit planchers sont INTACTS, au caractère près', () => {
  /**
   * ⛔ On ne cherche pas un motif interdit, on compare un INVENTAIRE COMPLET à une liste
   * nommée : un plancher converti en `dvh` rougit, un plancher ajouté rougit, et un plancher
   * retiré rougit aussi. Patron repris de `pagesService.negatifs.28-4-5.test.ts`, dont la
   * revue adverse avait montré qu'un motif d'interdiction (`/\b\d*(d|s|l)vh\b/`) laisse passer
   * exactement ce qu'il prétend garder.
   *
   * ⚠️ `acces/page.tsx` et `global-error.tsx` sont EN OUTRE verrouillés par deux tests de
   * 28-4.5 qui interdisent nommément le `dvh`. Ils doivent rester verts sans être modifiés.
   */
  const PLANCHERS_VH: Readonly<Record<string, readonly string[]>> = {
    'app/error.tsx': ['60vh'],
    'app/not-found.tsx': ['60vh'],
    'app/espece/[cd_ref]/not-found.tsx': ['60vh'],
    'app/taxon/[rang]/[id]/not-found.tsx': ['60vh'],
    'components/fiche-taxon/FicheShell.tsx': ['60vh'],
    'app/global-error.tsx': ['100vh'],
  }

  /** Les onze `min-h-screen` de la surface visiteur, comptés PAR FICHIER. */
  const PLANCHERS_SCREEN: Readonly<Record<string, number>> = {
    'app/layout.tsx': 1,
    'app/acces/page.tsx': 1,
    'app/mentions-legales/page.tsx': 1,
    // 4 → 5 (backlog-zones-vides-2-communes, AC8) : l'écran « Aucune observation à … dans cette
    // base » reprend le gabarit de son voisin « Zone non trouvée », plancher compris.
    'app/territoire/[type]/[code]/TerritoirePageClient.tsx': 5,
    'app/territoire/[type]/[code]/comparaison/TerritoireComparisonClient.tsx': 3,
    'components/fiche-taxon/FicheLoadingScreen.tsx': 1,
  }

  const codeDe = (rel: string) => stripComments(fs.readFileSync(path.join(RACINE, rel), 'utf8'))

  it.each(Object.keys(PLANCHERS_VH))('%s : l’inventaire des `vh` est exactement celui d’avant', (rel) => {
    const trouves = codeDe(rel).match(/\d+(?:\.\d+)?(?:d|s|l)?vh\b/g) ?? []
    expect(trouves, `${rel} : l'inventaire des \`vh\` a bougé`).toEqual([...PLANCHERS_VH[rel]])
  })

  it.each(Object.keys(PLANCHERS_SCREEN))('%s : le compte de `min-h-screen` est inchangé', (rel) => {
    const trouves = codeDe(rel).match(/min-h-screen\b/g) ?? []
    expect(trouves.length, `${rel} : un \`min-h-screen\` a été ajouté ou retiré`).toBe(
      PLANCHERS_SCREEN[rel],
    )
  })

  /**
   * ⛔ Le rideau qui ferme le trou des deux `it.each` ci-dessus : ils n'itèrent que sur les
   * CLÉS de la carte, donc un plancher ajouté dans un fichier qui n'y figure pas n'est vu ni
   * par eux (le fichier est absent), ni par R1/R2 (un plancher est hors motif par
   * construction, D1). L'affirmation « un plancher ajouté rougit » était donc fausse pour
   * tout fichier neuf — relevé en revue adverse le 2026-09-07.
   *
   * ⛔ Et il remplace l'assertion « le total vaut DIX-HUIT », qui sommait les deux littéraux
   * déclarés vingt lignes plus haut et ne lisait AUCUN fichier : elle serait restée verte si
   * les dix-huit planchers avaient disparu du dépôt. Ici le compte vient du disque.
   */
  it('DIX-HUIT planchers dans TOUT le périmètre — et pas un de plus, ailleurs', () => {
    const parFichier = new Map<string, number>()
    for (const l of toutesLesLignes()) {
      const planchersVh = l.code.match(/min-h-\[[^\]]*?\d+(?:\.\d+)?[dsl]?vh[^\]]*\]/gi) ?? []
      const planchersCss = l.code.match(/min-?[Hh]eight\s*:\s*[^;\n}:]*\d+(?:\.\d+)?[dsl]?vh/g) ?? []
      const planchersScreen = l.code.match(/min-h-(screen|lvh)\b/g) ?? []
      const n = planchersVh.length + planchersCss.length + planchersScreen.length
      if (n > 0) parFichier.set(l.fichier, (parFichier.get(l.fichier) ?? 0) + n)
    }

    const attendu = new Map<string, number>()
    for (const [f, l] of Object.entries(PLANCHERS_VH)) attendu.set(f, l.length)
    for (const [f, n] of Object.entries(PLANCHERS_SCREEN)) attendu.set(f, (attendu.get(f) ?? 0) + n)

    expect(
      [...parFichier.entries()].sort(),
      "L'inventaire des PLANCHERS du dépôt a bougé. Un plancher ne coupe rien (D1) et reste " +
        'légitime, mais il entre dans le gel : ajouter sa ligne aux deux cartes ci-dessus est ' +
        'une décision, pas une formalité.',
    ).toEqual([...attendu.entries()].sort())

    // 18 → 17 (backlog-chargement-fiche-ecran-unique, D6) : la copie inline de l'écran de
    // chargement de la comparaison, qui portait un `min-h-screen`, est remplacée par
    // `<FicheLoadingScreen />` (dont le plancher est déjà compté ci-dessus). Décision consciente.
    // 17 → 18 (backlog-zones-vides-2-communes, AC8) : l'écran d'une zone sans observation, sur le
    // gabarit de « Zone non trouvée ». Décision consciente.
    expect([...attendu.values()].reduce((n, k) => n + k, 0)).toBe(18)
  })
})

describe('28-4.4 / AC10 — la story n’élargit rien', () => {
  /** Les quatre fichiers SOURCE du diff, plus `ZoneSelector.tsx` : backlog-smartphone-14 (D14-2)
   *  a sorti le sélecteur du corps de `TerritoireComparisonClient`, et les règles suivent le code. */
  const DIFF = [
    'app/HomePageClient.tsx',
    'app/especes/EspecesPageClient.tsx',
    'app/territoire/[type]/[code]/comparaison/TerritoireComparisonClient.tsx',
    'app/territoire/[type]/[code]/comparaison/ZoneSelector.tsx',
    'styles/globals.css',
  ] as const

  const codeDe = (rel: string) => stripComments(fs.readFileSync(path.join(RACINE, rel), 'utf8'))

  it('les deux shells sont en `h-svh` (D3), pas en `h-dvh`', () => {
    // ⛔ `svh` et non `dvh` : ces deux shells hébergent `usePanZoom`, dont l'effet de cadrage
    // est réactif à la hauteur MESURÉE. Le précédent est chiffré (`BreadcrumbTaxonomique.tsx`) :
    // 4 px de hauteur en moins faisaient passer le zoom de ×8 à ×1. La barre d'URL d'iOS Safari
    // vaut 60 à 100 px, soit 15 à 25 fois cette amplitude. `svh` est la hauteur barre déployée,
    // donc CONSTANTE : on échange une bande de fond contre un zoom qui ne saute pas.
    for (const f of ['app/HomePageClient.tsx', 'app/especes/EspecesPageClient.tsx']) {
      const s = codeDe(f)
      expect(s, f).toContain('h-svh flex flex-col overflow-hidden pt-[env(safe-area-inset-top)]')
      expect(s, `${f} : le cadrage de \`usePanZoom\` ne doit pas suivre la barre d'URL`).not.toMatch(
        /className="h-dvh/,
      )
    }
  })

  it('⛔ aucun empilement `h-screen h-dvh` / `h-screen h-svh`', () => {
    // Les deux utilitaires ont la même spécificité : c'est l'ordre de GÉNÉRATION de la feuille
    // qui tranche, pas celui du `className`. Un repli qui dépend de l'ordre de sortie d'un
    // compilateur est un repli qu'on ne peut pas prouver.
    for (const f of DIFF) expect(codeDe(f), f).not.toMatch(/h-screen\s+h-[dsl]vh|h-[dsl]vh\s+h-screen/)
  })

  it('⛔ `ZoneSelector` ne porte plus de hauteur en style inline (D5)', () => {
    const s = codeDe('app/territoire/[type]/[code]/comparaison/TerritoireComparisonClient.tsx')
    expect(s).not.toMatch(/style=\{\{\s*height/)
    expect(codeDe('app/territoire/[type]/[code]/comparaison/ZoneSelector.tsx')).not.toMatch(/style=\{\{\s*height/)
    // Gabarit large : inchangé depuis 28-4.4.
    expect(s).toContain('hauteurClasse="h-[calc(100dvh_-_200px)]"')
    // Gabarit étroit : backlog-smartphone-14 (D14-1) remplace `h-[50dvh]` par la hauteur de
    // l'écran, CONSTANTE. `dvh` suivait la barre d'URL d'une page qui défile (F2) : le cadre
    // changeait de hauteur sous le doigt. Repli écrit si le gate iPhone l'exige : `h-dvh`, à
    // poser ICI avec sa dette, jamais en relâchant ce motif.
    expect(s).toContain('hauteurClasse="h-svh"')
    expect(s).not.toContain('h-[50dvh]')
  })

  it('⛔ aucun seuil neuf, aucun `matchMedia`, aucun `pointer: coarse`', () => {
    // ⛔ L'assertion porte sur les LIGNES NON VALVÉES, pas sur le fichier entier — et la
    // nuance n'est pas une commodité. Les deux accueils portent depuis 28-4.3b un
    // `xl:w-80` **valvé `gabarit-exempt:`**, examiné et accepté par la revue de cette
    // story-là. Un test « aucun `xl:` dans le fichier » ne dirait donc pas « 28-4.4
    // n'élargit rien » : il rougirait sur le travail d'un voisin, et le remède naturel
    // serait de relâcher le motif — c'est-à-dire de perdre l'AC. La garde G2
    // (`gabaritsCablage.test.ts`) reste la source de vérité sur les seuils ; ici on
    // vérifie seulement que le diff n'a pas ajouté de seuil NON examiné.
    const VALVE_G2 = /gabarit-exempt:/
    for (const f of DIFF) {
      const lignes = codeDe(f).split('\n')
      const brutes = fs.readFileSync(path.join(RACINE, f), 'utf8').split('\n')
      lignes.forEach((t, i) => {
        if (VALVE_G2.test(brutes[i])) return
        const ou = `${f}:${i + 1}`
        expect(t, `${ou} : \`md:\` interdit (R1)`).not.toMatch(/\bmd:/)
        // ⛔ `/\bxl:/` n'attrape PAS `2xl:` : `2` et `x` sont tous deux des caractères de mot.
        // ⛔ Et `/\b\d*xl:/` mord sur `@2xl:`, c'est-à-dire sur une CONTAINER QUERY, qui n'est
        // pas un seuil de gabarit : le motif est aligné sur celui de G2 (`gabaritsCablage`),
        // dont la classe négative écarte nommément le `@`. Sans cet alignement, la garde de
        // 28-4.4 interdisait dans ces 4 fichiers ce que la garde des gabarits autorise —
        // et `@2xl:h-[50dvh]` figure trois blocs plus haut dans ce même fichier, en innocent.
        expect(t, `${ou} : \`xl:\` / \`2xl:\` interdits (R1)`).not.toMatch(/(^|[^a-z0-9@-])\d*xl:/)
        expect(t, `${ou} : seuil arbitraire interdit (R1)`).not.toMatch(/(min|max)-\[\d+px\]:/)
        expect(t, `${ou} : la réponse est CSS (R2)`).not.toMatch(/matchMedia/)
        expect(t, `${ou} : trois items différés appellent déjà cette media query`).not.toMatch(
          /pointer:\s*coarse/,
        )
      })
    }
  })

  it('⛔ le diff ne touche ni `embed/**` ni `admin/**` (D6)', () => {
    for (const f of DIFF) expect(f).not.toMatch(/(^|\/)(embed|admin)\//)
  })
})
