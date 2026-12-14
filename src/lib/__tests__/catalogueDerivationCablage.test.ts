// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story B3 (`backlog-perf-gel-muet-filtres-catalogue`, AC10) — **GARDE STATIQUE de la
 * dérivation partagée du catalogue.**
 *
 * ## Le défaut, et pourquoi c'est une CLASSE
 *
 * `/especes` monte **trois** instances de `useCatalogueEspeces` et garde **deux** branches
 * de gabarit dans le DOM (D6 de 28-4.3a interdit d'en démonter une). Un clic de filtre
 * change l'identité de `filters`, donc invalide tous les mémos qui en dépendent. Avant B3,
 * chaque consommateur refaisait le même facettage : **13 balayages complets du catalogue**
 * overlay ouvert (mesuré le 2026-09-20), pour trois résultats identiques.
 *
 * ⛔ **Le jour où quelqu'un ajoute un quatrième consommateur** — un compteur, un panneau,
 * une carte — et écrit `facetCatalogue(catalogue, taxo)` ou `facet(taxoFilters)` parce que
 * c'est ce que font ses voisins, il rétablit un balayage complet **sans rien casser de
 * visible** : l'écran est juste, les tests passent, la page répond un peu moins vite. C'est
 * l'échec le plus discret possible, et c'est pourquoi le livrable durable de cette story est
 * **la garde, pas la correction**.
 *
 * C'est la **quatrième occurrence de la même famille** dans ce dépôt, après les hooks de
 * fiche (AC16 d'A6), la barre oblique de B2, et la forme du catalogue de B4. À chaque fois,
 * on avait corrigé l'exemplaire signalé, jamais la classe.
 *
 * ## Le périmètre, et pourquoi `e2e/**` en fait partie
 *
 * `src/**` **et** `e2e/**` — leçon de B4 §F9 : un call-site qui vit dans un helper E2E ne
 * casse rien de visible, et son échec se manifeste loin de sa cause.
 *
 * ## La valve
 *
 * `catalogue-facet-exempt: <raison>`, **bornée à la ligne** (ou au commentaire qui la
 * précède immédiatement) — jamais en tête de fichier, qui exempterait aussi ce qu'on y
 * ajoutera demain.
 *
 * ⚠️ `stripComments` est **indispensable** : cette famille est expliquée en toutes lettres
 * dans plusieurs en-têtes de module, à commencer par celui-ci. Une garde qui `grep` le
 * fichier brut tire sur sa propre documentation, ce qui pousse à retirer l'explication pour
 * faire taire le test — le remède aggrave exactement ce qu'il protège (leçon AC14 de B12b).
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const RACINE = path.resolve(__dirname, '..', '..', '..')
const SRC = path.join(RACINE, 'src')
const E2E = path.join(RACINE, 'e2e')

const VALVE = /catalogue-facet-exempt:/

/**
 * ⛔ **Les SEULS fichiers autorisés à appeler le facettage nu**, et la raison de chacun.
 */
const AUTORISES = new Set([
  // Le siège de `facetCatalogue` : c'est lui qui la définit, et son `facet` est l'API
  // publique du hook — conservée pour les consommateurs qui ne sont pas sur `/especes`.
  'src/hooks/useCatalogueEspeces.ts',
  // La dérivation partagée elle-même : le seul appelant légitime en production.
  'src/lib/especes/catalogueDerivation.ts',
])

/**
 * Les deux façons de dériver, et une troisième que le dépôt **n'utilise pas encore**.
 *
 * ⚠️ L'inventaire par la forme d'aujourd'hui est structurellement aveugle à celle de demain
 * (leçon B11 / BAS-1bis, rejouée par B4). `facetCatalogue`, `facet(` et `.facet(` couvrent
 * l'appel direct et l'appel par l'API du hook ; le rideau reste posé sur les trois.
 */
const APPELS_FACETTAGE = [/\bfacetCatalogue\s*\(/, /(?<![A-Za-z0-9_.])facet\s*\(/, /\.facet\s*\(/]

/**
 * ⛔ **SECOND RIDEAU — recalculer les options d'un menu SANS jamais nommer le facettage.**
 *
 * Le premier rideau cherche un appel au facettage. Il est donc aveugle à un call-site qui
 * reconstruirait la liste d'options d'un menu autrement — en balayant le catalogue à la main
 * pour en tirer les valeurs distinctes d'une colonne taxonomique. C'est exactement ce que
 * faisait `dropdownOptions` avant B3, et c'est la forme qu'un copier-coller prendrait.
 *
 * Le motif est **conjonctif** : un `new Set` **et** un tri `localeCompare('fr')` sur la même
 * ligne ou à deux lignes d'écart. Pris séparément ils remontent des dizaines de lignes
 * légitimes ; ensemble ils ne décrivent qu'une chose.
 */
const MOTIF_SET = /new Set\s*</
const MOTIF_TRI_FR = /localeCompare\s*\(\s*[a-zA-Z0-9_.]+\s*,\s*'fr'\s*\)/

function fichiers(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name === '.next') continue
      // ⛔ `__tests__` / `__meta__` hors périmètre — idiome du dépôt (`catalogueFormeCablage`).
      // Ce ne sont pas des call-sites de production, et les tests de la dérivation appellent
      // délibérément le facettage nu pour s'y comparer (AC17). Les inclure rendrait la garde
      // impossible à satisfaire sans valves, et une garde qu'on désarme le premier jour est
      // une garde que personne ne rallume.
      if (e.name === '__tests__' || e.name === '__meta__') continue
      fichiers(p, acc)
    } else if (/\.(ts|tsx)$/.test(e.name)) acc.push(p)
  }
  return acc
}

interface Atteinte {
  fichier: string
  ligne: number
  texte: string
  rideau: string
}

function atteintes(): Atteinte[] {
  const out: Atteinte[] = []
  for (const abs of [...fichiers(SRC), ...fichiers(E2E)]) {
    const rel = path.relative(RACINE, abs)
    if (AUTORISES.has(rel)) continue
    const brut = fs.readFileSync(abs, 'utf8')
    const brutLignes = brut.split('\n')
    const codeLignes = stripComments(brut).split('\n')
    // La valve est cherchée sur la ligne BRUTE (elle vit dans un commentaire, que
    // `stripComments` a blanchi) et sur celle juste au-dessus.
    const exempte = (i: number) => VALVE.test(brutLignes[i]) || (i > 0 && VALVE.test(brutLignes[i - 1]))

    for (let i = 0; i < codeLignes.length; i++) {
      const code = codeLignes[i]
      if (APPELS_FACETTAGE.some((r) => r.test(code))) {
        if (!exempte(i)) out.push({ fichier: rel, ligne: i + 1, texte: brutLignes[i].trim(), rideau: 'facettage' })
        continue
      }
      // Second rideau : `new Set<` et un tri `localeCompare(x, 'fr')` à deux lignes d'écart.
      if (!MOTIF_SET.test(code)) continue
      const fenetre = codeLignes.slice(i, i + 4).join('\n')
      if (!MOTIF_TRI_FR.test(fenetre)) continue
      if (exempte(i)) continue
      out.push({ fichier: rel, ligne: i + 1, texte: brutLignes[i].trim(), rideau: 'options-de-menu' })
    }
  }
  return out
}

describe('B3 / AC10 — la dérivation du catalogue a UN point de calcul, et la garde le tient', () => {
  it('aucun facettage ni recalcul d’options hors de la dérivation partagée', () => {
    const rendu = atteintes()
      .map((a) => `[${a.rideau}] ${a.fichier}:${a.ligne} — ${a.texte}`)
      .join('\n')
    expect(rendu).toBe('')
  })

  it('les fichiers autorisés EXISTENT (une allow-list qui pointe dans le vide ne garde rien)', () => {
    for (const rel of AUTORISES) {
      expect(fs.existsSync(path.join(RACINE, rel))).toBe(true)
    }
  })

  /**
   * ⛔ **CONTRÔLE ANTI-TAUTOLOGIE** — le défaut que la couche adverse cherche en premier :
   * une garde qui rougit si on la casse, mais qui n'aurait jamais pu rougir sur une VRAIE
   * violation. On rejoue ici les deux formes exactes que B3 a retirées du code et on exige
   * que chaque rideau les voie ; puis on vérifie que la valve les éteint, et elle seule.
   */
  it('les deux rideaux MORDENT sur le code que B3 a retiré', () => {
    const voitFacettage = (l: string) => APPELS_FACETTAGE.some((r) => r.test(l))
    // Les trois formes réellement présentes dans le dépôt avant B3.
    expect(voitFacettage('      const subset = facetCatalogue(catalogue, others)')).toBe(true)
    expect(voitFacettage('  const faceted = useMemo(() => facet(taxoFilters), [facet, taxoFilters])')).toBe(true)
    expect(voitFacettage('  const kpi = deriveCatalogueKpi(source.facet(taxoFilters))')).toBe(true)

    // …et le rideau des options, sur le corps du mémo tel qu'il était écrit.
    const ancienMemo = [
      "      const set = new Set<string>()",
      "      subset.forEach((e) => { const v = e[col]; if (typeof v === 'string' && v) set.add(v) })",
      "      out[key] = Array.from(set)",
      "        .sort((a, b) => a.localeCompare(b, 'fr'))",
    ].join('\n')
    expect(MOTIF_SET.test(ancienMemo.split('\n')[0])).toBe(true)
    expect(MOTIF_TRI_FR.test(ancienMemo)).toBe(true)
  })

  /** ⚠️ Un rideau qui tire sur tout est un rideau qu'on désarme. On vérifie qu'il ne mord
   *  PAS sur les formes voisines et légitimes du dépôt. */
  it('les rideaux ne mordent PAS sur les formes voisines légitimes', () => {
    const voitFacettage = (l: string) => APPELS_FACETTAGE.some((r) => r.test(l))
    expect(voitFacettage('  const options = optionsMenusPartage(catalogue, taxo, menus)')).toBe(false)
    expect(voitFacettage('  const faceted = facetPartage(catalogue, taxoFilters)')).toBe(false)
    // Un `new Set` sans tri français n'est pas une liste d'options de menu.
    expect(MOTIF_TRI_FR.test('  const vus = new Set<number>()\n  vus.add(cd_ref)')).toBe(false)
    // …ni un tri français sans ensemble de valeurs distinctes.
    expect(MOTIF_SET.test("  lignes.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))")).toBe(false)
  })

  /** ⛔ La valve doit être BORNÉE À LA LIGNE : posée en tête de fichier, elle exempterait
   *  aussi ce qu'on y ajoutera demain. */
  it('la valve est bornée à la ligne et à celle qui la précède', () => {
    const lignes = [
      'const a = 1',
      '// catalogue-facet-exempt: raison',
      'const subset = facetCatalogue(c, f)',
      'const autre = facetCatalogue(c, f)',
    ]
    const exempte = (i: number) => VALVE.test(lignes[i]) || (i > 0 && VALVE.test(lignes[i - 1]))
    expect(exempte(2)).toBe(true)
    expect(exempte(3)).toBe(false)
  })
})
