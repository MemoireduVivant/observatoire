// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests du RAPPORT DES 3 MÉTRIQUES — story 22-5 (Task 5).
 *
 * Fixtures 100 % EN MÉMOIRE (registre, journal, DRIFT-BUDGET, table de mutations) et `now`
 * INJECTÉ : sinon le test de fraîcheur des verdicts pourrirait tout seul dans 14 jours —
 * exactement la panne que la métrique qu'il couvre est censée détecter.
 *
 * ⚠️ Ces tests portent sur la RÈGLE DURE de la story : aucun `0` par défaut. Chaque cas
 * « preuve absente / preuve périmée » assert `null` (rendu « non mesuré »), jamais `0`.
 */
import { describe, it, expect } from 'vitest'
import {
  HORS_CI_MARKER,
  NON_MESURE,
  NON_RENSEIGNE,
  PERIMETRE_RAPPORT,
  VERDICT_TTL_DAYS,
  computeMetrics,
  countHorsCi,
  formatReport,
  parseBlocages,
  parseGraines,
  parseItemsOuverts,
  parseProchaineRevue,
  parseVerdicts,
  sectionLines,
  tableRows,
} from '../inv-metrics'
import { SUCCESS_MESSAGE } from '../check-anchors'
import type { Mutation } from '../check-inv-mutation'

// ── Fixtures ─────────────────────────────────────────────────────────────────

const NOW = new Date('2026-07-21T00:00:00Z')

/**
 * ⚠️ Marqueur construit PAR CONCATÉNATION (piège n°2 de 22-2) : une ancre écrite en toutes
 * lettres ici serait lue par `check-anchors.ts` — qui scanne `scripts/` — comme une VRAIE
 * ancre, donc une référence morte fantôme sur un repo sain.
 */
const anchor = (id: string) => `@invariant${':'}${id}`
const mutationMarker = `@inv${'-'}mutation`

function registry(...ids: string[]): string {
  return [
    '## Registre (table plate)',
    '',
    '| ID | Énoncé canonique | Home (point-of-bite) | Ancre-test |',
    '|---|---|---|---|',
    ...ids.map((id) => `| ${id} | Énoncé | \`src/lib/a.ts\` | \`src/lib/__tests__/a.test.ts\` · ${mutationMarker} |`),
    '',
    '## Mini-runbook',
  ].join('\n')
}

const EMPTY_REGISTRY = [
  '## Registre (table plate)',
  '',
  '| ID | Énoncé canonique | Home (point-of-bite) | Ancre-test |',
  '|---|---|---|---|',
  '<!-- Registre vide -->',
  '',
  '## Mini-runbook',
].join('\n')

interface JournalParts {
  graines?: string[]
  prochaineRevue?: string | null
  revues?: string[]
  items?: string[]
  blocages?: string[]
  verdicts?: string[]
}

function journal(p: JournalParts = {}): string {
  const graines = p.graines ?? ['INV-001', 'INV-002', 'INV-003', 'INV-004', 'INV-005']
  const revue = p.prochaineRevue === undefined ? '2026-10-01' : p.prochaineRevue
  return [
    '# Journal',
    '',
    '## En-tête — constantes lues au runtime',
    '',
    '```',
    `GRAINES: ${graines.join(', ')}`,
    ...(revue ? [`PROCHAINE-REVUE: ${revue}`] : []),
    '```',
    '',
    '## Revues',
    '',
    '| Date de revue | nb | M2 | Note |',
    '|---|---|---|---|',
    ...(p.revues ?? []),
    '',
    '## Items ouverts',
    '',
    ...(p.items ?? []),
    '',
    '## Blocages enregistrés',
    '',
    '| Date | Provenance | SHA | Fichiers | ID(s) | kind |',
    '|---|---|---|---|---|---|',
    ...(p.blocages ?? []),
    '',
    '## Verdicts de mutation',
    '',
    '| Date | ID | Mutation | Verdict |',
    '|---|---|---|---|',
    ...(p.verdicts ?? []),
  ].join('\n')
}

function mutation(id: string, why = 'mutation'): Mutation {
  return { id, file: 'src/lib/a.ts', find: 'a', replace: 'b', why, expectRedIn: 'src/lib/__tests__/a.test.ts' }
}

const FIVE = ['INV-001', 'INV-002', 'INV-003', 'INV-004', 'INV-005']
const FIVE_MUTATIONS = FIVE.map((id) => mutation(id))

function compute(over: Partial<Parameters<typeof computeMetrics>[0]> = {}) {
  return computeMetrics({
    registrySource: registry(...FIVE),
    journalSource: journal(),
    driftBudgetSource: 'BUDGET: 0',
    mutations: FIVE_MUTATIONS,
    ciBlocks: null,
    now: NOW,
    ...over,
  })
}

// ── Lecture du journal ───────────────────────────────────────────────────────

describe('lecture du journal (source unique lue au runtime — patron 22-4)', () => {
  it('parseGraines lit la constante gelée et ignore le bruit', () => {
    expect(parseGraines(journal())).toEqual(FIVE)
    expect(parseGraines(journal({ graines: ['INV-001', 'pas-un-id', 'INV-002'] }))).toEqual(['INV-001', 'INV-002'])
  })

  it('GRAINES absent ⇒ tableau vide (et non un défaut inventé)', () => {
    expect(parseGraines('# journal sans en-tête')).toEqual([])
  })

  it('parseProchaineRevue exige une date ISO', () => {
    expect(parseProchaineRevue(journal())).toBe('2026-10-01')
    expect(parseProchaineRevue(journal({ prochaineRevue: null }))).toBeNull()
    expect(parseProchaineRevue('PROCHAINE-REVUE: bientôt')).toBeNull()
  })

  it('sectionLines s’arrête au titre suivant', () => {
    expect(sectionLines(journal({ items: ['- un item'] }), 'Items ouverts').join('\n')).toContain('- un item')
    expect(sectionLines(journal({ items: ['- un item'] }), 'Items ouverts').join('\n')).not.toContain('Blocages')
  })

  it('tableRows écarte en-tête et séparateur', () => {
    const rows = tableRows(journal({ blocages: ['| 2026-07-01 | ci | abc | f.ts | INV-001 | drift |'] }), 'Blocages enregistrés')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toEqual(['2026-07-01', 'ci', 'abc', 'f.ts', 'INV-001', 'drift'])
  })

  it('parseItemsOuverts RECOLLE les puces multi-lignes (un item tronqué n’est pas statué)', () => {
    const src = journal({ items: ['- **Item A** — début de phrase', '  suite de la phrase.', '- **Item B**'] })
    expect(parseItemsOuverts(src)).toEqual(['**Item A** — début de phrase suite de la phrase.', '**Item B**'])
  })

  it('parseBlocages / parseVerdicts mappent les colonnes', () => {
    const src = journal({
      blocages: ['| 2026-07-01 | ci | abc1234 | src/a.ts | INV-001 | drift |'],
      verdicts: ['| 2026-07-20 | INV-001 | why | mordante |'],
    })
    expect(parseBlocages(src)[0]).toMatchObject({ provenance: 'ci', ids: 'INV-001', kind: 'drift' })
    expect(parseVerdicts(src)[0]).toMatchObject({ id: 'INV-001', verdict: 'mordante' })
  })
})

describe(`countHorsCi (proxy M3, marqueur « ${HORS_CI_MARKER} »)`, () => {
  it('compte les marqueurs des RANGÉES, pas la prose qui définit la convention', () => {
    const withProse = journal({ revues: [] }).replace(
      '## Revues',
      `## Revues\n\n> Convention : une violation hors CI s’écrit \`${HORS_CI_MARKER} …\` dans la Note.`
    )
    // Le paragraphe de convention contient le marqueur : il ne doit PAS être compté.
    expect(countHorsCi(withProse)).toBe(0)
  })

  it('compte une occurrence par cellule de Note', () => {
    const src = journal({ revues: [`| 2026-07-21 | 5 | non mesuré | ${HORS_CI_MARKER} web.share_images |`] })
    expect(countHorsCi(src)).toBe(1)
  })
})

// ── M1 ───────────────────────────────────────────────────────────────────────

describe('M1 — grandeurs observables restantes (sous-compteur « nés du rituel » ABANDONNÉ en 22-8)', () => {
  it('point zéro : nb_invariants et graines restent des grandeurs observables', () => {
    const m = compute()
    expect(m.m1.nbInvariants).toBe(5)
    expect(m.m1.graines).toEqual(FIVE)
  })

  it('`graines` reste lu à sa source (constante gelée), jamais dérivé du marqueur de mutation', () => {
    // Le registre marque 8 invariants @inv-mutation ; les graines restent les 5 du point zéro.
    const m = compute({
      registrySource: registry(...FIVE, 'INV-006', 'INV-007', 'INV-008'),
      journalSource: journal({ graines: FIVE }),
    })
    expect(m.m1.nbInvariants).toBe(8)
    expect(m.m1.graines).toHaveLength(5)
  })

  it('registre VIDE ⇒ rapport lisible, aucun crash', () => {
    const m = compute({ registrySource: EMPTY_REGISTRY })
    expect(m.m1.nbInvariants).toBe(0)
    expect(() => formatReport(m)).not.toThrow()
  })

  it('le sous-compteur « nés du rituel », son seuil `≥ 3` et le verdict « M1 ATTEINTE » ont DISPARU du rapport (22-8, Issue B)', () => {
    // C'est exactement la config (8 invariants dont 5 graines) qui imprimait « ⇒ M1 ATTEINTE ».
    const m = compute({
      registrySource: registry(...FIVE, 'INV-006', 'INV-007', 'INV-008'),
      journalSource: journal({ graines: FIVE }),
    })
    const rapport = formatReport(m)
    expect(rapport).not.toContain('nés du rituel')
    expect(rapport).not.toContain('M1 ATTEINTE')
    expect(rapport).not.toContain('≥ 3')
    // Ce qui reste (B2) : la valeur brute et la population gelée sont toujours affichées.
    expect(rapport).toContain('nb_invariants')
    expect(rapport).toContain('graines (gelées)')
    expect(rapport).toContain('falsifiables')
  })
})

describe('M1 — `falsifiables` = mutation DÉCLARÉE et PROUVÉE ROUGE (D5)', () => {
  const verdictsDu = (date: string, ...pairs: Array<[string, string]>) =>
    pairs.map(([id, v]) => `| ${date} | ${id} | mutation | ${v} |`)

  it('aucun verdict persisté ⇒ null (rendu « non mesuré »), JAMAIS 0', () => {
    const m = compute()
    expect(m.m1.falsifiables).toBeNull()
    expect(formatReport(m)).toContain(NON_MESURE)
  })

  it('verdicts frais et tous « mordante » ⇒ comptés', () => {
    const m = compute({
      journalSource: journal({ verdicts: verdictsDu('2026-07-20', ['INV-001', 'mordante'], ['INV-002', 'mordante']) }),
    })
    expect(m.m1.falsifiables).toBe(2)
  })

  it(`verdict vieux de 20 j (> ${VERDICT_TTL_DAYS}) ⇒ null : une preuve périmée n’est plus une preuve`, () => {
    const m = compute({ journalSource: journal({ verdicts: verdictsDu('2026-07-01', ['INV-001', 'mordante']) }) })
    expect(m.m1.falsifiables).toBeNull()
    expect(m.m1.falsifiablesRaison).toMatch(/20 j/)
  })

  it('entrée MUTATIONS présente mais dernier verdict « tautologique » ⇒ NON compté', () => {
    const m = compute({
      journalSource: journal({ verdicts: verdictsDu('2026-07-20', ['INV-001', 'tautologique'], ['INV-002', 'mordante']) }),
    })
    expect(m.m1.falsifiables).toBe(1)
  })

  it('append-only : c’est le DERNIER verdict qui fait foi, pas le premier', () => {
    const m = compute({
      journalSource: journal({
        verdicts: [
          '| 2026-07-14 | INV-001 | mutation | mordante |',
          '| 2026-07-20 | INV-001 | mutation | tautologique |',
        ],
      }),
    })
    expect(m.m1.falsifiables).toBe(0)
  })

  it('invariant à DEUX moitiés : une seule mordante ne suffit pas', () => {
    const m = compute({
      mutations: [mutation('INV-004', 'comptage'), mutation('INV-004', 'statut')],
      journalSource: journal({
        verdicts: [
          '| 2026-07-20 | INV-004 | comptage | mordante |',
          '| 2026-07-20 | INV-004 | statut | tautologique |',
        ],
      }),
    })
    expect(m.m1.falsifiables).toBe(0)
  })

  it('un verdict sans entrée MUTATIONS n’est pas compté (déclaré ≠ prouvé, et réciproquement)', () => {
    const m = compute({
      mutations: [],
      journalSource: journal({ verdicts: ['| 2026-07-20 | INV-001 | mutation | mordante |'] }),
    })
    expect(m.m1.falsifiables).toBe(0)
  })
})

// ── B3 — M2 et M3 ne dépendent pas de M1 (story 22-8, Issue B) ───────────────

describe('B3 — M2 et M3 sont calculées indépendamment de M1', () => {
  it('faire varier nb_invariants (registre) ne change NI M2 NI M3', () => {
    // Journal IDENTIQUE (mêmes lignes ci pour M2, même HORS-CI pour M3) ; seul le registre change,
    // donc seule la grandeur M1 `nbInvariants` bouge. `computeMetrics` calcule M2/M3 dans des blocs
    // séparés : le prouver par exécution, pas par lecture.
    const journalSource = journal({
      blocages: ['| 2026-07-10 | ci | abc1234 | src/a.ts | INV-001 | drift |'],
      revues: [`| 2026-04-01 | 5 | non mesuré | ${HORS_CI_MARKER} une violation |`],
    })
    const cinq = compute({ registrySource: registry(...FIVE), journalSource })
    const huit = compute({ registrySource: registry(...FIVE, 'INV-006', 'INV-007', 'INV-008'), journalSource })
    // M1 (grandeur observable) diffère bien…
    expect(cinq.m1.nbInvariants).toBe(5)
    expect(huit.m1.nbInvariants).toBe(8)
    // …M2 et M3, non.
    expect(cinq.m2.candidats).toBe(1)
    expect(huit.m2.candidats).toBe(1)
    expect(cinq.m3).toBe(1)
    expect(huit.m3).toBe(1)
  })
})

// ── M2 ───────────────────────────────────────────────────────────────────────

describe('M2 — deux sources, toutes deux des CANDIDATS', () => {
  const ligne = (over: Partial<{ prov: string; kind: string }> = {}) =>
    `| 2026-07-10 | ${over.prov ?? 'ci'} | abc1234 | src/a.ts | INV-001 | ${over.kind ?? 'drift'} |`

  it('--ci-blocks absent ET aucune ligne ci ⇒ null (« non mesuré »), JAMAIS 0', () => {
    const m = compute()
    expect(m.m2.candidats).toBeNull()
    expect(m.m2.source).toBeNull()
  })

  it('ligne de blocage `ci` ⇒ candidat, et TOUJOURS 0 confirmé', () => {
    const m = compute({ journalSource: journal({ blocages: [ligne()] }) })
    expect(m.m2.candidats).toBe(1)
    expect(m.m2.confirmes).toBe(0)
    expect(formatReport(m)).toContain('1 candidat(s) · 0 confirmé(s)')
  })

  it('ligne de provenance `local` ⇒ PAS comptée (M2 exige un log CI)', () => {
    const m = compute({ journalSource: journal({ blocages: [ligne({ prov: 'local' })] }) })
    expect(m.m2.candidats).toBeNull()
  })

  it("ligne de kind `ttl` ⇒ PAS comptée (un TTL qui périme un mardi n'est pas un mensonge attrapé)", () => {
    const m = compute({ journalSource: journal({ blocages: [ligne({ kind: 'ttl' })] }) })
    expect(m.m2.candidats).toBeNull()
  })

  it('--ci-blocks sert de FALLBACK quand le journal est muet — y compris à 0 (zéro MESURÉ)', () => {
    expect(compute({ ciBlocks: 3 }).m2.candidats).toBe(3)
    const zero = compute({ ciBlocks: 0 })
    expect(zero.m2.candidats).toBe(0)
    expect(zero.m2.source).toBe('--ci-blocks (runs en échec)')
  })

  it('le journal PRIME sur le fallback quand il a des lignes ci', () => {
    const m = compute({ journalSource: journal({ blocages: [ligne()] }), ciBlocks: 9 })
    expect(m.m2.candidats).toBe(1)
    expect(m.m2.source).toBe('journal (provenance ci)')
  })
})

// ── M3 ───────────────────────────────────────────────────────────────────────

describe('M3 — proxy explicite, pas un 0 non falsifiable', () => {
  it('journal sans ligne HORS-CI ⇒ null (« non renseigné »), JAMAIS 0', () => {
    const m = compute()
    expect(m.m3).toBeNull()
    expect(formatReport(m)).toContain(NON_RENSEIGNE)
  })

  it('deux violations consignées ⇒ 2', () => {
    const m = compute({
      journalSource: journal({
        revues: [
          `| 2026-04-01 | 5 | non mesuré | ${HORS_CI_MARKER} un cas |`,
          `| 2026-07-01 | 6 | 1 candidat | ${HORS_CI_MARKER} un autre |`,
        ],
      }),
    })
    expect(m.m3).toBe(2)
  })
})

// ── Drift-budget + revue en retard ───────────────────────────────────────────

describe('drift-budget — lu à sa source, seuil DÉRIVÉ de TTL_DAYS', () => {
  it('nomme les lignes proches du TTL (échéance dans < 15 j)', () => {
    // 2026-04-25 + 90 j = 2026-07-24 → 3 jours restants au 2026-07-21.
    const m = compute({ driftBudgetSource: 'BUDGET: 1\ndrift-allow: INV-001 — raison — 2026-04-25' })
    expect(m.drift.actives).toBe(1)
    expect(m.drift.expiringSoon).toHaveLength(1)
    expect(m.drift.expiringSoon[0].joursRestants).toBe(3)
    expect(formatReport(m)).toContain('proche(s) du TTL')
  })

  it('une ligne fraîche n’est pas signalée', () => {
    const m = compute({ driftBudgetSource: 'BUDGET: 1\ndrift-allow: INV-001 — raison — 2026-07-20' })
    expect(m.drift.expiringSoon).toHaveLength(0)
  })

  it('fichier absent ⇒ budget null, aucun crash', () => {
    expect(compute({ driftBudgetSource: null }).drift.budget).toBeNull()
  })
})

describe('revue en retard (D4) — avertir, jamais bloquer', () => {
  it('PROCHAINE-REVUE dépassée ⇒ avertissement EN TÊTE du rapport', () => {
    const m = compute({ journalSource: journal({ prochaineRevue: '2026-07-01' }) })
    expect(m.revue.enRetardDepuisJours).toBe(20)
    expect(formatReport(m).split('\n')[0]).toContain('REVUE EN RETARD depuis 20 jours')
  })

  it('revue à venir ⇒ aucun avertissement', () => {
    const m = compute()
    expect(m.revue.enRetardDepuisJours).toBeNull()
    expect(formatReport(m)).not.toContain('REVUE EN RETARD')
  })

  it('le retard ne change RIEN au contenu des métriques (il rapporte, il ne garde pas)', () => {
    const enRetard = compute({ journalSource: journal({ prochaineRevue: '2026-07-01' }) })
    expect(enRetard.m1.nbInvariants).toBe(5)
    expect(enRetard.m2.candidats).toBeNull()
  })
})

// ── Contrat de sortie ────────────────────────────────────────────────────────

describe('contrat de sortie du rapport', () => {
  it('le bloc de déclaration de périmètre est présent', () => {
    expect(formatReport(compute())).toContain(PERIMETRE_RAPPORT)
  })

  it('⚠️ le rapport NE réimprime PAS la chaîne de succès de check-anchors (source unique)', () => {
    expect(formatReport(compute())).not.toContain(SUCCESS_MESSAGE)
    expect(PERIMETRE_RAPPORT).not.toContain(SUCCESS_MESSAGE)
  })

  it('imprime le dernier run de mutation (sans lui, un cron mort est invisible au mois 4)', () => {
    const m = compute({ journalSource: journal({ verdicts: ['| 2026-07-20 | INV-001 | mutation | mordante |'] }) })
    expect(formatReport(m)).toContain('2026-07-20')
    expect(formatReport(m)).toContain('INV-001  mordante')
  })

  it('imprime les items ouverts littéralement (point 7 répondable sans ouvrir un fichier)', () => {
    const m = compute({ journalSource: journal({ items: ['- Candidat INV-006 bloqué'] }) })
    expect(formatReport(m)).toContain('Candidat INV-006 bloqué')
  })
})

// ── Régressions de la revue adversariale de 22-5 ─────────────────────────────
//
// ⚠️ Chacun de ces cas a été trouvé APRÈS le premier run réel, sur du code déjà vert et déjà
// couvert. Ils partagent une forme : un chiffre qui s'affiche alors que la mesure est absente.
// C'est le mode de dégradation nommé par la story — « la survie de l'affichage à la mort de la
// mesure » — et il a frappé l'outil de mesure lui-même.

describe('régressions — revue adversariale (chiffres verts et faux)', () => {
  it('GRAINES absent (journal vide) ⇒ rapport lisible, aucun verdict « M1 ATTEINTE » ressuscité', () => {
    // Historique : graines = [] ⇒ nesDuRituel = nbInvariants ⇒ « ⇒ M1 ATTEINTE » sur journal absent
    // (défaut n°4 de 22-5). Le sous-compteur entier est désormais retiré (22-8, Issue B) : plus aucun
    // verdict de seuil n'est calculé, a fortiori ce faux positif.
    const huit = ['INV-001', 'INV-002', 'INV-003', 'INV-004', 'INV-005', 'INV-006', 'INV-007', 'INV-008']
    const m = computeMetrics({
      registrySource: registry(...huit),
      journalSource: '',
      driftBudgetSource: 'BUDGET: 0',
      mutations: [],
      ciBlocks: null,
      now: NOW,
    })
    expect(m.m1.graines).toEqual([])
    expect(m.m1.nbInvariants).toBe(8)
    const rapport = formatReport(m)
    expect(rapport).not.toContain('M1 ATTEINTE')
    expect(rapport).not.toContain('nés du rituel')
  })

  it('une moitié DÉCLARÉE sans verdict frais fait tomber l’invariant (Completion Note 6 de 22-3)', () => {
    // INV-004 a deux mutations ; une seule a un verdict. Compter la moitié présente
    // reproduirait, dans l'outil, le trou qu'il est bâti pour attraper.
    const deuxMoities = [mutation('INV-004', 'comptage'), mutation('INV-004', 'statut')]
    const m = compute({
      mutations: deuxMoities,
      journalSource: journal({ verdicts: ['| 2026-07-20 | INV-004 | comptage | mordante |'] }),
    })
    expect(m.m1.falsifiables).toBe(0)
  })

  it('les DEUX moitiés prouvées mordantes ⇒ l’invariant est falsifiable', () => {
    const deuxMoities = [mutation('INV-004', 'comptage'), mutation('INV-004', 'statut')]
    const m = compute({
      mutations: deuxMoities,
      journalSource: journal({
        verdicts: [
          '| 2026-07-20 | INV-004 | comptage | mordante |',
          '| 2026-07-20 | INV-004 | statut | mordante |',
        ],
      }),
    })
    expect(m.m1.falsifiables).toBe(1)
  })

  it('la fraîcheur est évaluée RANGÉE PAR RANGÉE — un verdict récent ne rajeunit pas les vieux', () => {
    // Journal append-only : avec un `max` global, une preuve de mars restait « fraîche »
    // tant qu'une autre ligne de juillet existait.
    const deux = [mutation('INV-001', 'a'), mutation('INV-002', 'b')]
    const m = compute({
      mutations: deux,
      journalSource: journal({
        verdicts: [
          '| 2026-03-01 | INV-001 | a | mordante |', // périmé
          '| 2026-07-20 | INV-002 | b | mordante |', // frais
        ],
      }),
    })
    expect(m.m1.falsifiables).toBe(1)
  })

  it('une valve drift-allow d’ID INCONNU du registre n’est pas comptée active (même population que le gardien)', () => {
    const m = compute({
      driftBudgetSource: ['BUDGET: 5', 'drift-allow: INV-999 — raison — 2026-07-20'].join('\n'),
    })
    expect(m.drift.actives).toBe(0)
  })

  it('le JOUR MÊME de la revue n’est PAS un retard ; le lendemain, oui', () => {
    // « ⚠ REVUE EN RETARD depuis 0 jours » se déclenchait à 00:00 du jour dit — donc
    // systématiquement au cron de 08:00 UTC, pendant la revue qui est à l'heure.
    const jourJ = compute({ journalSource: journal({ prochaineRevue: '2026-07-21' }) })
    expect(jourJ.revue.enRetardDepuisJours).toBeNull()
    expect(formatReport(jourJ)).not.toContain('REVUE EN RETARD')

    const lendemain = compute({
      journalSource: journal({ prochaineRevue: '2026-07-20' }),
    })
    expect(lendemain.revue.enRetardDepuisJours).toBe(1)
    expect(formatReport(lendemain).split('\n')[0]).toContain('REVUE EN RETARD')
  })

  it('PROCHAINE-REVUE absente est SIGNALÉE dans le rapport (la source unique a disparu)', () => {
    const m = compute({ journalSource: journal({ prochaineRevue: null }) })
    expect(m.revue.prochaine).toBeNull()
    expect(formatReport(m)).toContain('PROCHAINE-REVUE ABSENTE')
  })

  it('une table SANS ligne d’en-tête ne perd pas sa première rangée de données', () => {
    // Édition humaine en revue ou conflit de merge : un verdict `mordante` disparaissait en
    // silence, et rien ne relit ces tables hors revue.
    const sansEntete = ['## Verdicts de mutation', '', '|---|---|---|---|', '| 2026-07-20 | INV-001 | m | mordante |'].join('\n')
    expect(tableRows(sansEntete, 'Verdicts de mutation')).toHaveLength(1)
  })
})
