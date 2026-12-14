// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Comparateur de rapports JSON de Playwright, test par test (story
 * `backlog-publication-3b-playwright-e2e`, D6, AC-4 à AC-7).
 *
 * Pourquoi il existe : une montée de Playwright, de MapLibre ou de Next peut changer le statut d'un
 * test sans que le total bouge (un vert devient rouge pendant qu'un rouge devient vert). Les
 * comptes globaux ne disent donc rien ; seule la comparaison test par test, et fichier par fichier
 * pour la collecte, le montre. Les stories 3b, 5 (MapLibre 6) et 6 (Next 16) passent toutes par ici,
 * sur des rapports produits par `scripts/e2e/mesurer-suite.sh`.
 *
 * Usage :
 *   npx tsx scripts/e2e/comparerRapports.ts <rapport.json>                 résumé d'un passage
 *   npx tsx scripts/e2e/comparerRapports.ts <avant.json> <apres.json>      comparaison
 *
 * Lit aussi les rapports de `--list` (tests sans résultats, classés « jamais joués ») : leur
 * comparaison ne porte alors que sur la collecte.
 *
 * Forme lue (identique en 1.59 et 1.65, relue sur un vrai rapport le 2026-11-27) : `config.version`,
 * `suites[]` récursives (une suite racine par fichier, dont le titre est le nom du fichier),
 * `specs[].tests[]` avec `projectName`, `status` (`expected`, `unexpected`, `flaky`, `skipped`) et
 * `results[]`. ⛔ Toute autre forme est REFUSÉE (`ErreurFormeRapport`) : un rapport mal lu
 * rendrait une comparaison vide, c'est-à-dire « rien n'a changé », le pire mensonge ici.
 *
 * Champ `mesure`, ajouté par `mesurer-suite.sh` : `verdict` (`valide`, `invalide`, `sans-serveur`,
 * `interrompu`) et `selection` (configuration, projet, motifs). Le nom du fichier n'est pas une
 * garantie : un rapport renommé à la main, ou écrit hors de l'outil, se lit quand même, mais le
 * comparateur AVERTIT quand le verdict n'est pas `valide`, quand le champ manque, ou quand les deux
 * sélections diffèrent (Playwright range `--grep` et `--grep-invert` hors de `config`).
 *
 * Cœur pur (aucun accès disque) ; la lecture des fichiers est la seule affaire de `main()`.
 * ⛔ Aucun import de `@playwright/test` : ce module est importé par un test vitest.
 */
import fs from 'fs'

// ── Types ────────────────────────────────────────────────────────────────────

/**
 * Statut d'un test dans un passage.
 *  - `reussi` : conforme du premier coup (`expected`, y compris un `test.fail()` qui échoue).
 *  - `instable` : en échec puis réussi après relance (`flaky`).
 *  - `echec` : en échec après toutes ses relances (`unexpected`).
 *  - `ignore` : sauté par la spec (`test.skip`, `test.fixme`, condition de saut).
 *  - `nonJoue` : aucun résultat (rapport `--list`, ou passage interrompu avant lui).
 */
export type Statut = 'reussi' | 'instable' | 'echec' | 'ignore' | 'nonJoue'

export const STATUTS: readonly Statut[] = ['reussi', 'instable', 'echec', 'ignore', 'nonJoue']

const LIBELLES: Record<Statut, string> = {
  reussi: 'réussi',
  instable: 'instable',
  echec: 'en échec',
  ignore: 'ignoré',
  nonJoue: 'jamais joué',
}

export interface TestLu {
  /** `projet › fichier › titre › … › titre`, suivi de ` #n` pour le n-ième titre identique. */
  cle: string
  projet: string
  /** Chemin relatif au `testDir` de la configuration, tel que Playwright l'écrit. */
  fichier: string
  titres: string[]
  statut: Statut
  /** Nombre d'essais joués (relances comprises). */
  essais: number
  premiereLigneErreur?: string
}

/** Ce que la configuration du passage dit de chaque projet (sélection comparable ou non). */
export interface ProjetLu {
  nom: string
  relances?: number
  repetitions?: number
}

/** Ce que `mesurer-suite.sh` écrit dans le rapport (champ `mesure`), quand il y est. */
export interface MesureLue {
  verdict?: string
  selection?: string
}

export interface RapportLu {
  nom: string
  version: string
  dureeMs?: number
  /** Absent : rapport écrit hors de `mesurer-suite.sh`, ou avant la seconde revue de la story 3b. */
  mesure?: MesureLue
  projets: ProjetLu[]
  /** Erreurs hors test (fichier qui ne se charge pas, serveur qui ne démarre pas) : première ligne. */
  erreurs: string[]
  tests: TestLu[]
}

export type Comptes = Record<Statut, number> & { total: number }

export interface Resume {
  nom: string
  version: string
  dureeMs?: number
  comptes: Comptes
  parProjet: Record<string, Comptes>
  collecte: { fichiers: number; tests: number }
  echecs: { cle: string; erreur?: string }[]
  instables: string[]
  erreurs: string[]
  avertissements: string[]
}

export interface Changement {
  cle: string
  avant: Statut
  apres: Statut
  erreurApres?: string
}

export interface Comparaison {
  versions: { avant: string; apres: string }
  comptes: { avant: Comptes; apres: Comptes }
  collecte: {
    identique: boolean
    /** `projet › fichier (n)` */
    fichiersAjoutes: string[]
    fichiersRetires: string[]
    nombreChange: { fichier: string; avant: number; apres: number }[]
  }
  changements: Changement[]
  /** En échec des deux côtés, mais la première ligne d'erreur a changé (chiffres neutralisés). */
  causesChangees: { cle: string; avant: string; apres: string }[]
  /** Ce qui rend la comparaison douteuse : rapport vide, collecte contre passage, sélections différentes. */
  avertissements: string[]
  seulementAvant: string[]
  seulementApres: string[]
  erreurs: { avant: string[]; apres: string[] }
}

export class ErreurFormeRapport extends Error {
  constructor(nom: string, detail: string) {
    super(`${nom} : forme de rapport inconnue, ${detail}. Rien n'est comparé sur un rapport mal lu.`)
    this.name = 'ErreurFormeRapport'
  }
}

// ── Lecture ──────────────────────────────────────────────────────────────────

const STATUTS_PLAYWRIGHT: Record<string, Statut> = {
  expected: 'reussi',
  flaky: 'instable',
  unexpected: 'echec',
  skipped: 'ignore',
}

function estObjet(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;]*m/g

function premiereLigne(texte: unknown): string | undefined {
  if (typeof texte !== 'string') return undefined
  const ligne = texte.replace(ANSI, '').split('\n').find((l) => l.trim() !== '')
  return ligne?.trim()
}

function messageErreur(resultat: Record<string, unknown>): string | undefined {
  const erreur = resultat.error
  if (estObjet(erreur)) {
    const l = premiereLigne(erreur.message) ?? premiereLigne(erreur.value)
    if (l) return l
  }
  const erreurs = resultat.errors
  if (Array.isArray(erreurs)) {
    for (const e of erreurs) {
      if (estObjet(e)) {
        const l = premiereLigne(e.message)
        if (l) return l
      }
    }
  }
  return undefined
}

/**
 * Lit un rapport JSON déjà analysé. Lève `ErreurFormeRapport` sur toute forme inattendue, en
 * nommant l'endroit : un champ absent n'est jamais remplacé par une valeur par défaut.
 */
export function lireRapport(brut: unknown, nom: string): RapportLu {
  if (!estObjet(brut)) throw new ErreurFormeRapport(nom, "la racine n'est pas un objet")
  const config = brut.config
  if (!estObjet(config) || typeof config.version !== 'string' || config.version === '') {
    throw new ErreurFormeRapport(nom, 'config.version absent')
  }
  if (!Array.isArray(brut.suites)) throw new ErreurFormeRapport(nom, 'suites absent ou pas un tableau')

  const tests: TestLu[] = []
  const vus = new Map<string, number>()

  const parcourir = (suite: unknown, fichier: string | undefined, titres: string[], ou: string) => {
    if (!estObjet(suite)) throw new ErreurFormeRapport(nom, `${ou} : suite qui n'est pas un objet`)
    if (typeof suite.title !== 'string') throw new ErreurFormeRapport(nom, `${ou} : suite sans title`)
    // La suite racine est celle du fichier : son titre est le nom du fichier, pas un `describe`.
    const racine = fichier === undefined
    const fichierCourant = racine ? suite.file : fichier
    if (typeof fichierCourant !== 'string' || fichierCourant === '') {
      throw new ErreurFormeRapport(nom, `${ou} : suite racine sans file`)
    }
    const titresCourants = racine ? titres : [...titres, suite.title]
    const ici = `${fichierCourant}${titresCourants.length ? ` › ${titresCourants.join(' › ')}` : ''}`

    const specs = suite.specs ?? []
    if (!Array.isArray(specs)) throw new ErreurFormeRapport(nom, `${ici} : specs n'est pas un tableau`)
    for (const spec of specs) {
      if (!estObjet(spec) || typeof spec.title !== 'string' || !Array.isArray(spec.tests)) {
        throw new ErreurFormeRapport(nom, `${ici} : spec sans title ou sans tests`)
      }
      const titresSpec = [...titresCourants, spec.title]
      for (const t of spec.tests) {
        const lieu = `${fichierCourant} › ${titresSpec.join(' › ')}`
        if (!estObjet(t)) throw new ErreurFormeRapport(nom, `${lieu} : test qui n'est pas un objet`)
        if (typeof t.projectName !== 'string') {
          throw new ErreurFormeRapport(nom, `${lieu} : test sans projectName`)
        }
        // Sans lui, un saut voulu (`test.skip`) se lirait « jamais joué » : refusé, jamais deviné.
        if (typeof t.expectedStatus !== 'string') {
          throw new ErreurFormeRapport(nom, `${lieu} : test sans expectedStatus`)
        }
        const statutPw = t.status
        if (typeof statutPw !== 'string' || !(statutPw in STATUTS_PLAYWRIGHT)) {
          throw new ErreurFormeRapport(nom, `${lieu} : statut « ${String(statutPw)} » inconnu`)
        }
        if (!Array.isArray(t.results)) throw new ErreurFormeRapport(nom, `${lieu} : results absent`)
        const resultats = t.results.filter(estObjet)
        let statut = STATUTS_PLAYWRIGHT[statutPw]
        // `skipped` recouvre deux choses. Ignoré : la spec l'a sauté (`test.skip`, `test.fixme`,
        // condition de saut), et Playwright pose alors `expectedStatus: 'skipped'`. Jamais joué :
        // aucun résultat (`--list`), ou un résultat sans que la spec l'ait voulu (interruption,
        // `beforeAll` en échec, suite en série après un échec). Les confondre ferait lire une casse
        // de la montée comme un `test.skip`.
        if (statut === 'ignore' && (resultats.length === 0 || t.expectedStatus !== 'skipped')) statut = 'nonJoue'

        const base = `${t.projectName} › ${fichierCourant} › ${titresSpec.join(' › ')}`
        const rang = (vus.get(base) ?? 0) + 1
        vus.set(base, rang)
        // En échec : le message du DERNIER essai (celui qui fait le statut), à défaut le premier
        // trouvé. Instable : celui de l'essai raté. Sinon : aucun.
        const messages = resultats.map(messageErreur)
        const premiereLigneErreur =
          statut === 'echec'
            ? messages[messages.length - 1] ?? messages.find((m) => m !== undefined)
            : statut === 'instable'
              ? messages.find((m) => m !== undefined)
              : undefined
        tests.push({
          cle: rang === 1 ? base : `${base} #${rang}`,
          projet: t.projectName,
          fichier: fichierCourant,
          titres: titresSpec,
          statut,
          essais: resultats.length,
          premiereLigneErreur,
        })
      }
    }
    const enfants = suite.suites ?? []
    if (!Array.isArray(enfants)) throw new ErreurFormeRapport(nom, `${ici} : suites n'est pas un tableau`)
    enfants.forEach((e, i) => parcourir(e, fichierCourant, titresCourants, `${ici} › suite ${i}`))
  }

  brut.suites.forEach((s, i) => parcourir(s, undefined, [], `suites[${i}]`))

  if (!Array.isArray(brut.errors)) throw new ErreurFormeRapport(nom, 'errors absent ou pas un tableau')
  const erreurs = brut.errors.map((e, i) => {
    const m = estObjet(e) ? premiereLigne(e.message) ?? premiereLigne(e.value) : undefined
    return m ?? `(erreur ${i} sans message)`
  })
  const brutMesure = brut.mesure
  if (brutMesure !== undefined && !estObjet(brutMesure)) {
    throw new ErreurFormeRapport(nom, "mesure n'est pas un objet")
  }
  const mesure: MesureLue | undefined = brutMesure
    ? {
        verdict: typeof brutMesure.verdict === 'string' ? brutMesure.verdict : undefined,
        selection: typeof brutMesure.selection === 'string' ? brutMesure.selection : undefined,
      }
    : undefined
  const stats = brut.stats
  const dureeMs = estObjet(stats) && typeof stats.duration === 'number' ? stats.duration : undefined
  const projets: ProjetLu[] = Array.isArray(config.projects)
    ? config.projects.filter(estObjet).map((pr) => ({
        nom: typeof pr.name === 'string' ? pr.name : '(sans nom)',
        relances: typeof pr.retries === 'number' ? pr.retries : undefined,
        repetitions: typeof pr.repeatEach === 'number' ? pr.repeatEach : undefined,
      }))
    : []

  return { nom, version: config.version, dureeMs, mesure, projets, erreurs, tests }
}

// ── Résumé et comparaison ────────────────────────────────────────────────────

function comptesVides(): Comptes {
  return { reussi: 0, instable: 0, echec: 0, ignore: 0, nonJoue: 0, total: 0 }
}

function compter(tests: TestLu[]): Comptes {
  const c = comptesVides()
  for (const t of tests) {
    c[t.statut] += 1
    c.total += 1
  }
  return c
}

/** Nombre de tests par `projet › fichier`. */
function collecteParFichier(tests: TestLu[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const t of tests) {
    const k = `${t.projet} › ${t.fichier}`
    m.set(k, (m.get(k) ?? 0) + 1)
  }
  return m
}

export function resumer(r: RapportLu): Resume {
  const parProjet: Record<string, Comptes> = {}
  for (const projet of [...new Set(r.tests.map((t) => t.projet))].sort()) {
    parProjet[projet] = compter(r.tests.filter((t) => t.projet === projet))
  }
  const fichiers = new Set(r.tests.map((t) => t.fichier))
  return {
    nom: r.nom,
    version: r.version,
    dureeMs: r.dureeMs,
    comptes: compter(r.tests),
    parProjet,
    collecte: { fichiers: fichiers.size, tests: r.tests.length },
    echecs: r.tests.filter((t) => t.statut === 'echec').map((t) => ({ cle: t.cle, erreur: t.premiereLigneErreur })),
    instables: r.tests.filter((t) => t.statut === 'instable').map((t) => t.cle),
    erreurs: r.erreurs,
    avertissements: [...(r.tests.length === 0 ? [`${r.nom} ne contient aucun test`] : []), ...avertirMesure(r)],
  }
}

/** Ce que le champ `mesure` dit d'un rapport : absent, ou passage que l'outil n'a pas jugé valide. */
function avertirMesure(r: RapportLu): string[] {
  if (!r.mesure) {
    return [`${r.nom} : aucun champ mesure (rapport écrit hors de mesurer-suite.sh, ou avant sa seconde revue) : verdict et sélection inconnus`]
  }
  if (r.mesure.verdict === undefined) return [`${r.nom} : verdict absent du champ mesure (outil d'avant la seconde revue)`]
  if (r.mesure.verdict !== 'valide') return [`${r.nom} : passage ${r.mesure.verdict} selon mesurer-suite.sh : il ne compte pas`]
  return []
}

/** Première ligne d'erreur sans ses nombres : « 4 débordements » et « 21 débordements » sont la même cause. */
function cause(ligne: string | undefined): string {
  return (ligne ?? '').replace(/\d+(?:[.,]\d+)?/g, 'N')
}

function avertir(avant: RapportLu, apres: RapportLu): string[] {
  const a: string[] = []
  for (const r of [avant, apres]) if (r.tests.length === 0) a.push(`${r.nom} ne contient aucun test`)
  for (const r of [avant, apres]) a.push(...avertirMesure(r))
  const sa = avant.mesure?.selection
  const sb = apres.mesure?.selection
  if (sa !== undefined && sb !== undefined && sa !== sb) {
    a.push(`sélections différentes : avant « ${sa} », après « ${sb} » : un test absent d'un côté peut venir du motif, pas de la montée`)
  }
  const collecteSeule = (r: RapportLu) => r.tests.length > 0 && r.tests.every((t) => t.statut === 'nonJoue')
  if (collecteSeule(avant) !== collecteSeule(apres)) {
    a.push('une collecte (--list, aucun test joué) est comparée à un passage : seule la collecte se compare')
  }
  const pa = new Map(avant.projets.map((p) => [p.nom, p]))
  const pb = new Map(apres.projets.map((p) => [p.nom, p]))
  for (const nom of [...new Set([...pa.keys(), ...pb.keys()])].sort()) {
    const x = pa.get(nom)
    const y = pb.get(nom)
    if (!x || !y) {
      a.push(`projet ${nom} présent d'un seul côté`)
      continue
    }
    const ecarts: string[] = []
    if (x.relances !== y.relances) ecarts.push(`relances ${x.relances ?? '?'} → ${y.relances ?? '?'}`)
    if (x.repetitions !== y.repetitions) ecarts.push(`répétitions ${x.repetitions ?? '?'} → ${y.repetitions ?? '?'}`)
    if (ecarts.length) a.push(`projet ${nom} : ${ecarts.join(', ')}`)
  }
  return a
}

export function comparer(avant: RapportLu, apres: RapportLu): Comparaison {
  const fa = collecteParFichier(avant.tests)
  const fb = collecteParFichier(apres.tests)
  const fichiersAjoutes = [...fb].filter(([k]) => !fa.has(k)).map(([k, n]) => `${k} (${n})`)
  const fichiersRetires = [...fa].filter(([k]) => !fb.has(k)).map(([k, n]) => `${k} (${n})`)
  const nombreChange = [...fa]
    .filter(([k, n]) => fb.has(k) && fb.get(k) !== n)
    .map(([k, n]) => ({ fichier: k, avant: n, apres: fb.get(k) as number }))

  const ta = new Map(avant.tests.map((t) => [t.cle, t]))
  const tb = new Map(apres.tests.map((t) => [t.cle, t]))
  const changements: Changement[] = []
  const causesChangees: Comparaison['causesChangees'] = []
  for (const [cle, a] of ta) {
    const b = tb.get(cle)
    if (b && b.statut !== a.statut) {
      changements.push({ cle, avant: a.statut, apres: b.statut, erreurApres: b.premiereLigneErreur })
    } else if (b && a.statut === 'echec' && cause(a.premiereLigneErreur) !== cause(b.premiereLigneErreur)) {
      causesChangees.push({ cle, avant: a.premiereLigneErreur ?? '(aucun message)', apres: b.premiereLigneErreur ?? '(aucun message)' })
    }
  }

  return {
    versions: { avant: avant.version, apres: apres.version },
    comptes: { avant: compter(avant.tests), apres: compter(apres.tests) },
    collecte: {
      identique: fichiersAjoutes.length === 0 && fichiersRetires.length === 0 && nombreChange.length === 0,
      fichiersAjoutes,
      fichiersRetires,
      nombreChange,
    },
    changements,
    causesChangees,
    avertissements: avertir(avant, apres),
    seulementAvant: avant.tests.filter((t) => !tb.has(t.cle)).map((t) => t.cle),
    seulementApres: apres.tests.filter((t) => !ta.has(t.cle)).map((t) => t.cle),
    erreurs: { avant: avant.erreurs, apres: apres.erreurs },
  }
}

// ── Formatage ────────────────────────────────────────────────────────────────

function ligneComptes(c: Comptes): string {
  return (
    `réussis ${c.reussi} · instables ${c.instable} · en échec ${c.echec} · ` +
    `ignorés ${c.ignore} · jamais joués ${c.nonJoue} · total ${c.total}`
  )
}

function duree(ms: number | undefined): string {
  return ms === undefined ? 'durée inconnue' : `${Math.round(ms / 1000)} s`
}

export function formaterResume(r: Resume): string {
  const l: string[] = []
  l.push(`${r.nom} : Playwright ${r.version}, ${duree(r.dureeMs)}`)
  l.push(`  ${ligneComptes(r.comptes)}`)
  const projets = Object.keys(r.parProjet)
  if (projets.length > 1) {
    for (const p of projets) l.push(`  ${p} : ${ligneComptes(r.parProjet[p])}`)
  }
  l.push(`  collecte : ${r.collecte.tests} tests dans ${r.collecte.fichiers} fichiers`)
  for (const a of r.avertissements) l.push(`  ⚠️ ${a}`)
  if (r.erreurs.length) {
    l.push(`  erreurs hors test (${r.erreurs.length}) :`)
    for (const e of r.erreurs) l.push(`    ${e}`)
  }
  if (r.echecs.length) {
    l.push(`  en échec (${r.echecs.length}) :`)
    for (const e of r.echecs) l.push(`    ${e.cle}\n      ${e.erreur ?? '(aucun message)'}`)
  }
  if (r.instables.length) {
    l.push(`  instables (${r.instables.length}) :`)
    for (const k of r.instables) l.push(`    ${k}`)
  }
  return l.join('\n')
}

export function formaterComparaison(c: Comparaison): string {
  const l: string[] = []
  l.push(`Playwright ${c.versions.avant} → ${c.versions.apres}`)
  l.push(`  avant : ${ligneComptes(c.comptes.avant)}`)
  l.push(`  après : ${ligneComptes(c.comptes.apres)}`)
  if (c.avertissements.length) {
    l.push(`Avertissements (${c.avertissements.length}) :`)
    for (const a of c.avertissements) l.push(`  ⚠️ ${a}`)
  }
  if (c.collecte.identique) {
    l.push('Collecte : identique (mêmes fichiers, même nombre de tests par fichier et par projet)')
  } else {
    l.push('Collecte : DIFFÉRENTE')
    for (const f of c.collecte.fichiersAjoutes) l.push(`  + ${f}`)
    for (const f of c.collecte.fichiersRetires) l.push(`  - ${f}`)
    for (const f of c.collecte.nombreChange) l.push(`  ≠ ${f.fichier} : ${f.avant} → ${f.apres}`)
  }
  if (c.changements.length === 0) {
    l.push('Statuts changés : aucun')
  } else {
    l.push(`Statuts changés (${c.changements.length}) :`)
    for (const ch of c.changements) {
      l.push(`  ${LIBELLES[ch.avant]} → ${LIBELLES[ch.apres]}  ${ch.cle}`)
      if (ch.erreurApres) l.push(`      ${ch.erreurApres}`)
    }
  }
  if (c.causesChangees.length) {
    l.push(`Causes changées (${c.causesChangees.length}), en échec des deux côtés :`)
    for (const k of c.causesChangees) l.push(`  ${k.cle}\n      avant : ${k.avant}\n      après : ${k.apres}`)
  }
  if (c.seulementAvant.length) {
    l.push(`Seulement avant (${c.seulementAvant.length}) :`)
    for (const k of c.seulementAvant) l.push(`  ${k}`)
  }
  if (c.seulementApres.length) {
    l.push(`Seulement après (${c.seulementApres.length}) :`)
    for (const k of c.seulementApres) l.push(`  ${k}`)
  }
  for (const cote of ['avant', 'apres'] as const) {
    if (c.erreurs[cote].length) {
      l.push(`Erreurs hors test, ${cote === 'avant' ? 'avant' : 'après'} (${c.erreurs[cote].length}) :`)
      for (const e of c.erreurs[cote]) l.push(`  ${e}`)
    }
  }
  return l.join('\n')
}

// ── Point d'entrée ───────────────────────────────────────────────────────────

function lireFichier(chemin: string): RapportLu {
  let brut: unknown
  try {
    brut = JSON.parse(fs.readFileSync(chemin, 'utf8'))
  } catch (e) {
    throw new ErreurFormeRapport(chemin, `JSON illisible (${(e as Error).message})`)
  }
  return lireRapport(brut, chemin)
}

function main(): void {
  const args = process.argv.slice(2)
  if (args.length < 1 || args.length > 2) {
    console.error('Usage : npx tsx scripts/e2e/comparerRapports.ts <rapport.json> [<apres.json>]')
    process.exit(2)
  }
  try {
    if (args.length === 1) {
      console.log(formaterResume(resumer(lireFichier(args[0]))))
    } else {
      console.log(formaterComparaison(comparer(lireFichier(args[0]), lireFichier(args[1]))))
    }
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e))
    process.exit(2)
  }
}

if (process.argv[1] && /comparerRapports\.ts$/.test(process.argv[1])) main()
