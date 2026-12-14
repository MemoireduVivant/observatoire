// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story B7 (`backlog-perf-depart-anticipe-ronde-1`) — **GARDE STATIQUE de la famille
 * « annonce de préchargement »** (AC13, AC14).
 *
 * ## Pourquoi une garde de plus, et pourquoi elle ne pouvait pas être l'ancienne
 *
 * ⛔ **`previewFetchCablage.test.ts` est structurellement AVEUGLE à cette famille.** Il
 * scanne `fetch(`, `sendBeacon(`, `EventSource`, `XMLHttpRequest` et `axios`. Ni
 * `preload(` de `react-dom`, ni un `<link rel="preload">`, ni un en-tête `Link:` n'est
 * **aucun** de ces motifs. C'est mot pour mot la leçon que son propre rideau R3 énonce —
 * « ne jamais inventorier une famille d'appels par le seul moyen qu'elle emploie
 * aujourd'hui » — et B7 est le premier cas où elle se réalise.
 *
 * ## ⚠️ Ce que ce rideau exige n'est PAS une décoration, c'est une ABSTENTION
 *
 * La garde sœur demande d'envelopper toute URL par `avecPreviewFetch`. **Ici c'est
 * l'inverse** : sous `?preview=`, la réponse est `no-store` (`entetesSelonPreview`), donc
 * **non réutilisable** — une annonce y produirait DEUX téléchargements au lieu d'un, et
 * de façon hétérogène d'une route à l'autre de la même page (`territoires/` ne pose pas
 * ce gate et reste en `max-age=86400`). Un rideau qui vérifierait une décoration
 * prescrirait donc **le contraire** de ce que la story décide.
 *
 * ⇒ La règle est : **toute annonce d'une URL de `/api/` passe par le producteur unique**,
 * et c'est lui, en un seul endroit, qui se tait sous preview.
 *
 * ## Trois rideaux, et le DEUXIÈME ne mord sur rien — c'est sa fonction
 *
 * | Rideau | Ce qu'il scanne | Ce que coûterait son absence |
 * |---|---|---|
 * | R1 | `preload(` / `preinit(` hors du producteur | une annonce émise sous preview ⇒ 1,09 Mo au lieu de 544 Ko sur la démonstration |
 * | R2 | `rel="preload"` en JSX, en-tête `Link:` | ⛔ **rien aujourd'hui, et c'est le sujet** |
 * | R3 | le CÂBLAGE et la POSITION dans les deux `page.tsx` | la fenêtre reste ouverte, la page reste normale, la suite reste verte |
 *
 * ⛔ **R3 est le rideau qui garde le gain lui-même.** Un maillon coupé — l'appel retiré, ou
 * simplement DÉPLACÉ sous les cinq lectures de configuration — laisse la page parfaitement
 * fonctionnelle et ne fait rougir aucun test de rendu : le seul symptôme est une
 * milliseconde, c'est-à-dire rien qu'un humain remarque sans instrument.
 *
 * Valve : `annonce-ronde1-exempt: <raison>`, sur la ligne de l'appel **ou dans le
 * commentaire qui la précède immédiatement** — jamais en tête de fichier (une valve de
 * fichier exempterait aussi ce qu'on y ajoutera demain).
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '..', '..')
const VALVE = /annonce-ronde1-exempt:/

/** Le producteur unique — le seul fichier autorisé à appeler `preload` sur une URL d'API. */
const PRODUCTEUR = path.join('lib', 'fiches', 'annoncerRonde1.ts')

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

const ligneDe = (src: string, index: number) => src.slice(0, index).split('\n').length

/** Les lignes de commentaire **contiguës** immédiatement au-dessus de `index` (0-basé). */
function commentaireAttenant(lignes: string[], index: number): string[] {
  const out: string[] = []
  for (let i = index - 1; i >= 0 && /^\s*(\/\/|\*|\/\*|\{\/\*)/.test(lignes[i]); i--) out.unshift(lignes[i])
  return out
}

interface Occurrence {
  fichier: string
  ligne: number
  extrait: string
  valve: boolean
}

/**
 * Scanne `src/**` pour un motif, sur la source **strippée de ses commentaires** — mais la
 * valve est lue sur les lignes **BRUTES** (`stripComments` préserve les sauts de ligne,
 * donc les deux vues ont le même numérotage).
 */
function occurrences(motif: RegExp, ignorer: string[] = []): Occurrence[] {
  const out: Occurrence[] = []
  for (const f of fichiersTs(SRC)) {
    const rel = path.relative(SRC, f)
    if (ignorer.includes(rel)) continue
    const brut = fs.readFileSync(f, 'utf8')
    const lignesBrutes = brut.split('\n')
    const propre = stripComments(brut)
    const re = new RegExp(motif.source, 'g')
    let m: RegExpExecArray | null
    while ((m = re.exec(propre)) !== null) {
      const ligne = ligneDe(propre, m.index)
      const contexte = [...commentaireAttenant(lignesBrutes, ligne - 1), lignesBrutes[ligne - 1] ?? ''].join('\n')
      out.push({
        fichier: rel,
        ligne,
        extrait: propre.slice(m.index, m.index + 110).replace(/\s+/g, ' '),
        valve: VALVE.test(contexte),
      })
    }
  }
  return out
}

const rapport = (o: Occurrence[]) => o.map((x) => `${x.fichier}:${x.ligne}  ${x.extrait}`)

// ─── R1 — les APIs de préchargement de react-dom ─────────────────────────────

describe('B7 / AC13 · R1 — seul le producteur annonce une URL d’API', () => {
  /** `preload(` / `preinit(` / `preloadModule(` / `preinitModule(`, hors appartenance à un nom plus long. */
  const PRECHARGE = /(?<![.\w])(?:preload|preloadModule|preinit|preinitModule)\s*\(/

  it('aucun appel de préchargement hors `annoncerRonde1.ts`, sauf valve', () => {
    const fautifs = rapport(occurrences(PRECHARGE, [PRODUCTEUR]).filter((o) => !o.valve))
    expect(
      fautifs,
      'Ces annonces court-circuitent le producteur unique :\n  ' +
        fautifs.join('\n  ') +
        '\n→ passer par `annoncerRonde1Espece` / `annoncerRonde1Taxon` ' +
        '(@/lib/fiches/annoncerRonde1), ou poser la valve `annonce-ronde1-exempt: <raison>`.\n' +
        '⚠️ Échec MUET : sous `?preview=` la réponse est `no-store`, donc NON réutilisable — ' +
        'le navigateur télécharge DEUX fois (1,09 Mo au lieu de 544 Ko sur `territoires/`), ' +
        'la page reste normale et rien ne rougit.',
    ).toEqual([])
  })

  it('le producteur, lui, appelle bien `preload` — la garde ne garde pas le vide', () => {
    // ⛔ Contrôle ANTI-VIDE : sans lui, retirer l'appel du producteur rendrait R1 vert
    // (plus aucune occurrence à juger) au moment précis où la story cesse d'exister.
    const src = fs.readFileSync(path.join(SRC, PRODUCTEUR), 'utf8')
    expect(/(?<![.\w])preload\s*\(/.test(stripComments(src))).toBe(true)
  })
})

// ─── R2 — les canaux que le dépôt n'emploie PAS encore ───────────────────────

describe('B7 / AC13 · R2 — les annonces que le dépôt n’écrit pas encore', () => {
  /**
   * ⛔ **Ce rideau ne mord sur RIEN aujourd'hui, et c'est exactement sa fonction.** Les
   * deux autres formes d'annonce d'une URL sont une balise `<link rel="preload">` écrite à
   * la main dans du JSX, et un en-tête HTTP `Link: <…>; rel=preload` posé depuis le
   * middleware (la voie « b′ » que la story garde en réserve). Ni l'une ni l'autre n'est un
   * appel `preload(`, donc R1 ne les verrait jamais.
   *
   * ⚠️ Le jour où l'une des deux est écrite, ce test rougit et impose une décision
   * explicite — ce qui est précisément ce qu'on veut, puisque l'abstention sous preview
   * devra y être recâblée à la main.
   */
  const BALISE = /rel\s*=\s*["'{]?\s*["']?preload/
  const ENTETE_LINK = /['"`]\s*[Ll]ink\s*['"`]\s*,\s*['"`][^'"`]*rel=preload/

  it('aucune balise `rel="preload"` écrite à la main, sauf valve', () => {
    const fautifs = rapport(occurrences(BALISE).filter((o) => !o.valve))
    expect(
      fautifs,
      'Une balise de préchargement écrite à la main échappe au producteur ET à son ' +
        'abstention sous preview :\n  ' + fautifs.join('\n  '),
    ).toEqual([])
  })

  it('aucun en-tête `Link: …; rel=preload` posé à la main, sauf valve', () => {
    const fautifs = rapport(occurrences(ENTETE_LINK).filter((o) => !o.valve))
    expect(fautifs, 'En-tête `Link:` hors producteur :\n  ' + fautifs.join('\n  ')).toEqual([])
  })

  it('⚠️ contrôle ANTI-TAUTOLOGIE : les deux motifs détectent bien ce qu’ils prétendent', () => {
    // ⛔ Un rideau qui ne mord sur rien est indiscernable d'un rideau CASSÉ. On lui donne
    // donc à manger les deux formes qu'il existe pour attraper.
    expect(BALISE.test('<link rel="preload" href="/api/especes/1/stats/" as="fetch" />')).toBe(true)
    expect(BALISE.test("<link rel='preload' as='fetch' />")).toBe(true)
    expect(ENTETE_LINK.test("headers.set('Link', '</api/especes/1/stats/>; rel=preload; as=fetch')")).toBe(true)
    // …et qu'ils ne mordent pas sur ce qui n'est pas une annonce.
    expect(BALISE.test('<link rel="stylesheet" href="/a.css" />')).toBe(false)
    expect(ENTETE_LINK.test("headers.set('Link', '</a>; rel=canonical')")).toBe(false)
  })
})

// ─── R3 — le câblage ET la position dans les deux Server Components ──────────

/** Les lectures que l'annonce ne doit JAMAIS attendre (elles touchent la base ou la config). */
const LECTURES_A_NE_PAS_ATTENDRE = [
  'getEspeceIdentite(',
  'getTaxonIdentite(',
  'getAdminConfigForRequest(',
  'resolveBetaFeatures(',
  'getStatInfoOverrides(',
  // L'année de début n'est plus une lecture : elle se tire de la configuration déjà lue
  // (`normaliserAnneeDebut`, story backlog-admin-03).
]

const PAGES: ReadonlyArray<{ fichier: string; appel: string }> = [
  { fichier: path.join('app', 'espece', '[cd_ref]', 'page.tsx'), appel: 'annoncerRonde1Espece(' },
  { fichier: path.join('app', 'taxon', '[rang]', '[id]', 'page.tsx'), appel: 'annoncerRonde1Taxon(' },
]

/** Le corps du composant de page, `generateMetadata` exclue (elle lit l'identité, légitimement). */
function corpsDeLaPage(rel: string): string {
  const propre = stripComments(fs.readFileSync(path.join(SRC, rel), 'utf8'))
  const i = propre.indexOf('export default async function')
  expect(i, `pas de composant de page par défaut dans ${rel}`).toBeGreaterThan(-1)
  return propre.slice(i)
}

describe('B7 / AC14 · R3 — les deux fiches MONTENT le producteur', () => {
  for (const { fichier, appel } of PAGES) {
    it(`${fichier} appelle \`${appel}\``, () => {
      expect(
        corpsDeLaPage(fichier).includes(appel),
        `${fichier} n'annonce plus sa ronde 1.\n` +
          '⚠️ Échec MUET : la page reste NORMALE, la suite reste VERTE, et la fenêtre ' +
          'document → première donnée (1 707 à 1 726 ms sous 4×/4g) se rouvre en entier.',
      ).toBe(true)
    })
  }
})

describe('B7 / AC05 · R3 — la POSITION de l’annonce est le remède, pas un détail', () => {
  for (const { fichier, appel } of PAGES) {
    it(`${fichier} : l’annonce précède TOUTE lecture de base`, () => {
      const corps = corpsDeLaPage(fichier)
      const iAnnonce = corps.indexOf(appel)
      expect(iAnnonce, `${fichier} : appel introuvable`).toBeGreaterThan(-1)
      const tardives = LECTURES_A_NE_PAS_ATTENDRE
        .map((l) => ({ l, i: corps.indexOf(l) }))
        .filter((x) => x.i > -1 && x.i < iAnnonce)
        .map((x) => x.l)
      expect(
        tardives,
        `${fichier} : l'annonce part APRÈS ${tardives.join(', ')}.\n` +
          '⛔ Elle arrive alors une fois la course déjà lancée, et ampute son propre gain du ' +
          'temps de ces lectures. Les 3 URL ne dépendent que de `(rang, cdRef)` : rien ' +
          "n'oblige à attendre.\n" +
          '⚠️ Aucun test de rendu ne peut voir ce déplacement — la page est identique.',
      ).toEqual([])
    })

    it(`${fichier} : l’annonce suit la garde de périmètre et la validation`, () => {
      // ⛔ Le sens INVERSE, et il compte autant. Annoncer avant `assertMondeActif` ferait
      // télécharger 544 Ko de `territoires/` à chaque visiteur d'un tenant dont le monde
      // Espèces est coupé — sur une page qui ne fait que rediriger. Annoncer avant
      // `parseCdRef` viserait une URL construite sur une entrée non validée.
      const corps = corpsDeLaPage(fichier)
      const iAnnonce = corps.indexOf(appel)
      for (const prealable of ['assertMondeActif(', 'parseCdRef(']) {
        const i = corps.indexOf(prealable)
        expect(i, `${fichier} : \`${prealable}\` introuvable`).toBeGreaterThan(-1)
        expect(
          i < iAnnonce,
          `${fichier} : l'annonce part AVANT \`${prealable}\`.`,
        ).toBe(true)
      }
    })
  }
})

describe('B7 / AC14 — la VALVE elle-même est bornée', () => {
  it('⚠️ une ligne de code entre le commentaire et l’appel COUPE la valve', () => {
    const lignes = [
      '// annonce-ronde1-exempt: raison légitime',
      "preload('/api/a', { as: 'fetch' })",
      "preload('/api/b', { as: 'fetch' })",
    ]
    expect(commentaireAttenant(lignes, 1)).toEqual(['// annonce-ronde1-exempt: raison légitime'])
    expect(commentaireAttenant(lignes, 2)).toEqual([])
  })
})
