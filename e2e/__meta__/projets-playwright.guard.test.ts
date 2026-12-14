// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde des deux projets Playwright et des jobs E2E (story 28-0.1, T5 / AC9 ;
 * structure en jobs : story backlog-ci-e2e-suite-verte, AC6).
 *
 * ── Pourquoi ? ───────────────────────────────────────────────────────────────
 * `tsconfig.json` exclut NOMMÉMENT `playwright.config.ts` et tout `e2e` : rien de ce que
 * cette story écrit n'est typé. Et les deux pannes qui coûtent le plus cher ne vivent même
 * pas dans du TypeScript, elles vivent dans un fichier YAML :
 *
 *   1. `--project=chromium` disparaît de la commande de la suite principale ⇒ elle rejoue le
 *      projet `mobile` déjà exécuté par son propre job. **Rien ne rougit.** Ça coûte, tous les
 *      jours, et ça rend le budget publié faux d'un facteur deux.
 *   2. Une preuve est logée là où elle ne tourne jamais. Jusqu'au 2026-10-04 c'était une étape
 *      placée après la suite principale d'un job UNIQUE : coupée à 29 min par son
 *      `timeout-minutes: 30`, celle-ci laissait `skipped` tout ce qui la suivait, et `garde-mode`
 *      comme `beta-on` n'ont jamais tourné de juin à octobre 2026. Depuis la story
 *      `backlog-ci-e2e-suite-verte`, chaque preuve a son JOB ; la même panne revient par un
 *      `needs:`, par un job neutralisé, par un lot oublié dans la matrice, ou par une config
 *      dédiée qu'aucun job n'exécute.
 *
 * Les deux sont SILENCIEUSES. C'est la définition même de ce qu'une garde statique doit
 * attraper, là où ni le compilateur, ni Playwright, ni un test de comportement ne voient rien.
 *
 * ── Ce qu'il surveille (9 rideaux, chacun strictement à zéro violation) ──────
 *   R1 · `playwright.config.ts` déclare EXACTEMENT deux projets : `chromium` et `mobile`.
 *   R2 · le projet `mobile` porte `isMobile`, `hasTouch` ET `viewport: { width: 390` —
 *        les trois, parce qu'une clé inconnue de `use` est ignorée EN SILENCE par Playwright.
 *   R3 · dans `e2e.yml`, la commande de l'étape principale porte `--project=chromium`.
 *   R4 · dans `e2e.yml`, l'étape mobile vit dans SON PROPRE JOB (pas celui de la suite
 *        principale), porte `MOBILE_BUDGET_SECONDS`, PLAFONNE EFFECTIVEMENT (`-gt
 *        "$MOBILE_BUDGET_SECONDS"` + `exit 1`) et n'est NEUTRALISÉE ni au niveau de l'étape ni
 *        au niveau du job (`continue-on-error:`, `if:`).
 *        (Réécrit le 2026-10-04. Sa forme d'origine exigeait l'étape mobile AVANT la suite
 *        principale dans le job unique : l'intention, « jamais une preuve logée là où elle ne
 *        tourne pas », est désormais portée par R4 + R7.)
 *   R5 · le `testIgnore` du projet `chromium` porte `...HORS_SUITE` ET le motif de segment
 *        `mobile` (non écrit ici : la séquence fermerait ce bloc de commentaire) — la panne
 *        la plus longuement documentée du lot, et celle qu'aucun rideau ne couvrait.
 *   R6 · la commande de l'étape mobile porte `--project=mobile` ET `--output=test-results-mobile`.
 *   R7 · aucun job de `e2e.yml` ne porte `needs:`, et chacun porte son `timeout-minutes`.
 *   R8 · chaque config Playwright dédiée (`playwright.<nom>.config.ts`, AUTO-DÉCOUVERTE) est
 *        exécutée par un job, sauf exemption NOMMÉE avec sa raison (`halo`).
 *   R9 · les lots de la suite principale sont COMPLETS : `--shard=${{ matrix.lot }}/N`, et la
 *        matrice `lot` vaut exactement `[1, …, N]`.
 *
 * ⛔ **R4, R5 et R6 ont été ajoutés en revue adverse le 2026-09-04, et les quatre rideaux d'origine
 *    étaient VERTS sur les mutants suivants, tous mesurés** : `continue-on-error: true` sur l'étape
 *    mobile ; `if: false` sur l'étape mobile ; suppression du bloc `if [ "$duree" -gt … ]` en
 *    gardant l'entrée `env:` ; `MOBILE_BUDGET_SECONDS: '9000'` ; un `testIgnore` réduit au seul
 *    motif `mobile` sur le projet `chromium`. Un rideau qui prouve la PRÉSENCE D'UN MOT ne prouve pas
 *    l'existence du MÉCANISME que ce mot nomme — c'est la forme la plus confortable de garde
 *    décorative, puisqu'elle est verte.
 *
 * ── En cas d'échec ───────────────────────────────────────────────────────────
 * Le message de chaque rideau dit quoi faire. Ne jamais « réparer » un rideau en assouplissant
 * son motif : c'est la panne qu'il décrit qui doit être corrigée, pas lui.
 *
 * ⛔ Les deux fichiers scannés sont d'abord DÉBARRASSÉS DE LEURS COMMENTAIRES. Sans ça la
 *    garde serait tautologique : `e2e.yml` mentionne `--project=chromium` dans le commentaire
 *    même que la story demande d'écrire au-dessus de la commande, et `playwright.config.ts`
 *    mentionne le motif de R5 dans le sien — chaque rideau resterait vert grâce
 *    au commentaire qui explique la panne qu'il est censé attraper.
 *    ⚠️ La rédaction d'origine citait ici « `playwright.config.ts` mentionne `hasTouch` dans un
 *    commentaire » : c'est FAUX sur le fichier livré (aucun de ses commentaires ne porte ce mot),
 *    et le découpage TS reste néanmoins nécessaire — pour R5, lui, dont le motif EST cité en
 *    commentaire. Corrigé en revue adverse le 2026-09-04 : une garde ne se justifie pas par un
 *    fait qu'on n'a pas vérifié.
 *    Le dernier `describe` le prouve, rideau par rideau, sur des chaînes fautives injectées
 *    en mémoire (doctrine G2 de l'Epic 28, AC7 de 28-1.4).
 */
import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stripComments } from '@/test/stripComments'

const HERE = dirname(fileURLToPath(import.meta.url)) // e2e/__meta__
const REPO_ROOT = join(HERE, '..', '..')
const CONFIG_PATH = join(REPO_ROOT, 'playwright.config.ts')
const WORKFLOW_PATH = join(REPO_ROOT, '.github', 'workflows', 'e2e.yml')

const NOM_ETAPE_MOBILE = 'Run E2E mobile'
const NOM_ETAPE_SUITE = 'Run E2E suite'

// ── Découpage des commentaires YAML ──────────────────────────────────────────
// Pas de dépendance à un parseur YAML (aucun n'est une dépendance DIRECTE du dépôt : en
// ajouter une pour une garde serait payer un module de production pour un test). Automate
// ligne par ligne : un `#` n'ouvre un commentaire que HORS chaîne quotée. Les sauts de ligne
// sont préservés à l'identique, comme dans `stripComments`, pour que les index de ligne
// restent comparables entre source brute et source découpée.
//
// ⛔ Une quote n'OUVRE une chaîne qu'en DÉBUT DE SCALAIRE (début de ligne, ou précédée d'un
//    blanc / `:` / `,` / `[` / `{` / `-`). Relevé en revue adverse le 2026-09-04 : l'automate
//    d'origine ouvrait sur TOUTE apostrophe, donc sur l'apostrophe FRANÇAISE d'un scalaire non
//    quoté. Un libellé d'étape aussi banal que `- name: Run E2E suite (l'étape) # …` laissait
//    `quote` ouvert jusqu'à la fin de la ligne, le `#` n'était plus découpé, et le rideau
//    redevenait exactement la tautologie que ce découpage existe pour tuer — vert, et faux. Le
//    dépôt écrit son YAML en français : ce n'était pas un cas d'école.
// ⚠️ Limite ASSUMÉE et nommée : l'automate ne suit pas les scalaires de BLOC (`run: |`), où la
//    sémantique de quoting YAML ne s'applique plus. Un `#` précédé d'un blanc dans une future
//    ligne shell y serait tronqué — faux positif BRUYANT (le rideau rougit), jamais un faux vert.
//    C'est le bon sens de l'erreur pour une garde ; ne pas « réparer » en relâchant le motif.
function stripCommentsYaml(source: string): string {
  const OUVRE_SCALAIRE = /[\s:,[{-]/
  return source
    .split('\n')
    .map((ligne) => {
      let quote: "'" | '"' | null = null
      for (let i = 0; i < ligne.length; i++) {
        const c = ligne[i]
        if (quote) {
          if (c === quote) quote = null
          continue
        }
        if ((c === "'" || c === '"') && (i === 0 || OUVRE_SCALAIRE.test(ligne[i - 1]))) {
          quote = c
          continue
        }
        // `#` n'ouvre un commentaire YAML qu'en début de ligne ou précédé d'un blanc.
        if (c === '#' && (i === 0 || /\s/.test(ligne[i - 1]))) return ligne.slice(0, i)
      }
      return ligne
    })
    .join('\n')
}

// ── Extracteurs purs (paramétrés par la SOURCE, pour être testables sur eux-mêmes) ──

/** R1 — noms des projets déclarés dans le tableau `projects: [ … ]`, dans l'ordre. */
export function projetsDeclares(sourceTs: string): string[] {
  const bloc = blocProjects(sourceTs)
  return [...bloc.matchAll(/\bname:\s*'([^']+)'/g)].map((m) => m[1])
}

function blocProjects(sourceTs: string): string {
  const net = stripComments(sourceTs)
  const m = net.match(/\bprojects:\s*\[([\s\S]*?)\n {2}\],/)
  if (!m) {
    throw new Error(
      '🚨 Le tableau `projects: [ … ]` est INTROUVABLE dans playwright.config.ts (ou sa ' +
        'fermeture `  ],` a changé d’indentation). La garde des projets Playwright ne surveille ' +
        'plus rien. → Rétablis la forme du tableau, ou adapte le motif de `blocProjects`.',
    )
  }
  return m[1]
}

/** R2 — les trois options du projet `mobile` que Playwright ignorerait en silence si mal écrites. */
export function optionsDuProjetMobile(sourceTs: string): {
  isMobile: boolean
  hasTouch: boolean
  largeur390: boolean
} {
  const bloc = blocProjects(sourceTs)
  const debut = bloc.indexOf("name: 'mobile'")
  const sousBloc = debut === -1 ? '' : bloc.slice(debut)
  return {
    isMobile: /\bisMobile:\s*true/.test(sousBloc),
    hasTouch: /\bhasTouch:\s*true/.test(sousBloc),
    largeur390: /\bviewport:\s*\{\s*width:\s*390/.test(sousBloc),
  }
}

/**
 * R5 — le `testIgnore` du projet `chromium`. C'est la panne la plus longuement documentée du lot
 * (un paragraphe dans `playwright.config.ts`, un autre dans `e2e/README.md`) et elle n'était
 * couverte par AUCUN rideau : un `testIgnore` de projet réduit au seul motif `mobile` compile,
 * s'exécute, et
 * réintroduit `__meta__` / `garde-mode` / `beta-on` dans la suite principale — où `__meta__`
 * importe `vitest` et où les deux autres attendent un serveur qu'on ne leur donne pas.
 * Le seul témoin proposé était MANUEL (`--list | tail -1` doit dire `362 tests in 102 files`),
 * donc jamais exécuté par la CI.
 */
export function testIgnoreDuProjetChromium(sourceTs: string): {
  porteHorsSuite: boolean
  porteMobile: boolean
} {
  const bloc = blocProjects(sourceTs)
  const debut = bloc.indexOf("name: 'chromium'")
  const finMobile = bloc.indexOf("name: 'mobile'")
  const sousBloc =
    debut === -1 ? '' : bloc.slice(debut, finMobile > debut ? finMobile : undefined)
  const m = sousBloc.match(/\btestIgnore:\s*\[([^\]]*)\]/)
  const liste = m ? m[1] : ''
  return {
    porteHorsSuite: /\.\.\.HORS_SUITE/.test(liste),
    porteMobile: /['"`]\*\*\/mobile\/\*\*['"`]/.test(liste),
  }
}

/**
 * Corps d'une étape du workflow, du `- name: <libellé…>` jusqu'à l'étape suivante, ou jusqu'à la
 * fin de son JOB (ligne indentée de 4 espaces ou moins) — sans cette seconde borne, la dernière
 * étape d'un job déborderait sur l'en-tête du job suivant et lui emprunterait ses clés.
 */
function corpsEtape(sourceYml: string, prefixeNom: string): string | null {
  const net = stripCommentsYaml(sourceYml)
  const lignes = net.split('\n')
  const debut = lignes.findIndex((l) => l.trimStart().startsWith(`- name: ${prefixeNom}`))
  if (debut === -1) return null
  let fin = lignes.length
  for (let i = debut + 1; i < lignes.length; i++) {
    if (lignes[i].trimStart().startsWith('- name: ') || /^ {0,4}\S/.test(lignes[i])) {
      fin = i
      break
    }
  }
  return lignes.slice(debut, fin).join('\n')
}

/**
 * Les jobs de `jobs:` (clé indentée de 2 espaces), chacun avec son corps DÉBARRASSÉ de ses
 * commentaires. L'ordre est celui du fichier.
 */
export function jobsDuWorkflow(sourceYml: string): Map<string, string> {
  const lignes = stripCommentsYaml(sourceYml).split('\n')
  const jobs = new Map<string, string>()
  const debutJobs = lignes.findIndex((l) => /^jobs:\s*$/.test(l))
  if (debutJobs === -1) return jobs
  let courant: string | null = null
  let corps: string[] = []
  const clore = () => {
    if (courant !== null) jobs.set(courant, corps.join('\n'))
  }
  for (const l of lignes.slice(debutJobs + 1)) {
    if (/^\S/.test(l)) break // clé de premier niveau : fin de `jobs:`
    const m = l.match(/^ {2}([A-Za-z0-9_-]+):\s*$/)
    if (m) {
      clore()
      courant = m[1]
      corps = []
      continue
    }
    if (courant !== null) corps.push(l)
  }
  clore()
  return jobs
}

/** Identifiant du job qui porte une étape `- name: <prefixe…>`, `null` si aucun. */
function jobDeLEtape(sourceYml: string, prefixeNom: string): string | null {
  for (const [id, corps] of jobsDuWorkflow(sourceYml)) {
    if (corps.split('\n').some((l) => l.trimStart().startsWith(`- name: ${prefixeNom}`))) return id
  }
  return null
}

/** R3 — la commande de l'étape principale porte-t-elle `--project=chromium` ? */
export function etapePrincipalePorteProjetChromium(sourceYml: string): boolean {
  const corps = corpsEtape(sourceYml, NOM_ETAPE_SUITE)
  return corps !== null && corps.includes('--project=chromium')
}

/**
 * R4 (+ R6) — le job qui porte l'étape mobile et celui de la suite principale (`null` si absent),
 * et ce que l'étape mobile fait RÉELLEMENT.
 *
 * ⛔ `porteLeBudget` ne prouve QUE la présence d'un mot, et la revue adverse du 2026-09-04 a
 *    mesuré cinq mutants qui le laissaient vert en tuant le budget : `continue-on-error: true`,
 *    `if: false`, le bloc `if [ "$duree" -gt … ]` supprimé en gardant l'entrée `env:`, la valeur
 *    portée à `'9000'`, l'étape recopiée dans un job jamais exécuté. D'où les champs suivants,
 *    qui regardent le MÉCANISME et non son nom.
 * ⚠️ Depuis que l'étape vit dans un job à elle, la neutralisation a DEUX portes : la clé posée
 *    sur l'étape (8 espaces) et la clé posée sur le JOB (4 espaces). `if: false` au niveau du job
 *    retire la preuve de la CI exactement comme au niveau de l'étape.
 */
export function etapeMobile(sourceYml: string): {
  jobMobile: string | null
  jobSuite: string | null
  porteLeBudget: boolean
  plafonneEffectivement: boolean
  neutralisee: boolean
  porteProjetEtSortieDediee: boolean
} {
  const corps = corpsEtape(sourceYml, NOM_ETAPE_MOBILE)
  const c = corps ?? ''
  const jobMobile = jobDeLEtape(sourceYml, NOM_ETAPE_MOBILE)
  const corpsJob = jobMobile === null ? '' : (jobsDuWorkflow(sourceYml).get(jobMobile) ?? '')
  return {
    jobMobile,
    jobSuite: jobDeLEtape(sourceYml, NOM_ETAPE_SUITE),
    porteLeBudget: corps !== null && /MOBILE_BUDGET_SECONDS:\s*'?\d+'?/.test(c),
    // Le plafond EXISTE : une comparaison sur la durée, et une sortie non nulle derrière.
    plafonneEffectivement:
      corps !== null && /-gt\s+"\$MOBILE_BUDGET_SECONDS"/.test(c) && /exit\s+1/.test(c),
    // ⛔ Une clé `if:` ou `continue-on-error:` sur l'étape MOBILE, ou sur son JOB, la rend
    //    facultative : c'est le geste « naturel » le jour où le budget flappe, et il supprime la
    //    preuve sans un rouge.
    neutralisee:
      corps !== null &&
      (/^\s{8}(if:|continue-on-error:)/m.test(c) || /^ {4}(if:|continue-on-error:)/m.test(corpsJob)),
    // R6 — sans `--project=mobile`, l'étape rejoue TOUTE la suite dans son budget ;
    //      sans `--output=`, ses traces se mêlent à celles de la suite principale (AC7 de 28-0.1).
    porteProjetEtSortieDediee:
      corps !== null &&
      c.includes('--project=mobile') &&
      c.includes('--output=test-results-mobile'),
  }
}

/** R7 — pour chaque job : porte-t-il un `needs:` ? un `timeout-minutes` numérique ? */
export function structureDesJobs(
  sourceYml: string,
): { id: string; porteNeeds: boolean; porteTimeout: boolean }[] {
  return [...jobsDuWorkflow(sourceYml)].map(([id, corps]) => ({
    id,
    porteNeeds: /^ {4}needs:/m.test(corps),
    porteTimeout: /^ {4}timeout-minutes:\s*\d+\s*$/m.test(corps),
  }))
}

/**
 * R8 — configs Playwright DÉDIÉES (`playwright.<nom>.config.ts`) qu'AUCUN job n'exécute.
 *
 * ⛔ La liste des configs est AUTO-DÉCOUVERTE à la racine du dépôt, jamais recopiée ici : une liste
 *    littérale est exactement la panne du `exclude` de vitest.config.ts et de l'allowlist de
 *    branches de `e2e.yml` (elle ne suit pas la réalité, et l'échec est MUET). Un cinquième serveur
 *    dédié qui naîtrait sans job rougit ici le jour même.
 */
export const CONFIGS_HORS_CI: Readonly<Record<string, string>> = {
  halo:
    'trois moteurs (Chromium, WebKit, Firefox) que la CI n’installe pas, ~300 Mo de navigateurs ' +
    'en plus : décision nommée dans playwright.halo.config.ts, lancement local par ' +
    '`npm run test:e2e:halo`',
}

export function configsDedieesNonExecutees(sourceYml: string, noms: readonly string[]): string[] {
  const corpsJobs = [...jobsDuWorkflow(sourceYml).values()]
  return noms.filter(
    (nom) =>
      !(nom in CONFIGS_HORS_CI) &&
      !corpsJobs.some((c) => c.includes(`--config playwright.${nom}.config.ts`)),
  )
}

export function nomsDesConfigsDediees(fichiers: readonly string[]): string[] {
  return fichiers
    .map((f) => f.match(/^playwright\.([a-z0-9-]+)\.config\.ts$/)?.[1])
    .filter((n): n is string => n !== undefined)
    .sort()
}

/**
 * R9 — les lots de la suite principale sont-ils COMPLETS ? `--shard=${{ matrix.lot }}/N` et la
 * matrice `lot: [1, …, N]` doivent se répondre. Un lot oublié dans la matrice (`[1, 2]` pour `/3`)
 * est un tiers de la suite qui ne tourne plus, sans un rouge ; un dénominateur oublié en relevant
 * la matrice fait tourner deux fois les mêmes fichiers.
 * Sans `--shard` ni matrice, la suite tourne d'un bloc : c'est complet par construction.
 */
export function lotsDeLaSuite(sourceYml: string): {
  denominateur: number | null
  matrice: number[] | null
  complets: boolean
} {
  const id = jobDeLEtape(sourceYml, NOM_ETAPE_SUITE)
  const corpsJob = id === null ? '' : (jobsDuWorkflow(sourceYml).get(id) ?? '')
  const etape = corpsEtape(sourceYml, NOM_ETAPE_SUITE) ?? ''
  const d = etape.match(/--shard=\$\{\{\s*matrix\.lot\s*\}\}\/(\d+)/)
  const m = corpsJob.match(/^\s+lot:\s*\[([^\]]*)\]\s*$/m)
  const denominateur = d ? Number(d[1]) : null
  const matrice = m
    ? m[1]
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean)
        .map(Number)
    : null
  const shardBrut = /--shard/.test(etape)
  let complets: boolean
  if (!shardBrut && matrice === null) complets = true
  else if (denominateur === null || matrice === null) complets = false
  else
    complets =
      matrice.length === denominateur && matrice.every((v, i) => v === i + 1)
  return { denominateur, matrice, complets }
}

const CONFIG_SRC = readFileSync(CONFIG_PATH, 'utf8')
// Le flux E2E ne part pas avec le dépôt public : sans lui, les rideaux qui le lisent se taisent
// (ils sont comptés « ignorés »), au lieu de rougir sur un fichier qui n'a jamais existé.
const FLUX_E2E_PRESENT = existsSync(WORKFLOW_PATH)
const WORKFLOW_SRC = FLUX_E2E_PRESENT ? readFileSync(WORKFLOW_PATH, 'utf8') : ''

describe('28-0.1 / R1 — playwright.config.ts déclare exactement deux projets', () => {
  it('les projets sont `chromium` puis `mobile`, ni plus ni moins', () => {
    expect(
      projetsDeclares(CONFIG_SRC),
      'La liste des projets Playwright a changé. Un projet en TROP est exécuté par ' +
        '`npx playwright test` sans drapeau (donc par l’étape principale de la CI, qui paie ' +
        'sa durée) ; un projet MANQUANT retire silencieusement des specs de la CI. ' +
        '→ Rétablis `chromium` + `mobile` dans playwright.config.ts, ou mets cette garde à ' +
        'jour EN MÊME TEMPS que l’étape CI qui exécute le nouveau projet.',
    ).toEqual(['chromium', 'mobile'])
  })
})

describe('28-0.1 / R2 — le projet `mobile` a bien le doigt', () => {
  it('`isMobile`, `hasTouch` et `viewport: { width: 390` sont tous les trois présents', () => {
    const opts = optionsDuProjetMobile(CONFIG_SRC)
    const manquants = Object.entries(opts)
      .filter(([, present]) => !present)
      .map(([cle]) => cle)
    expect(
      manquants,
      `Le projet \`mobile\` a perdu : ${manquants.join(', ')}. Playwright IGNORE EN SILENCE ` +
        'une clé inconnue de `use`, et `tsconfig.json` exclut nommément playwright.config.ts : ' +
        'ni le compilateur ni le runner ne rougiront. Sans ces trois options, tous les AC ' +
        '[E2E] tactiles de l’Epic 28 deviennent non prouvables. ' +
        '→ Rétablis-les dans le projet `mobile` de playwright.config.ts.',
    ).toEqual([])
  })
})

describe('28-0.1 / R3 — l’étape principale ne rejoue pas le projet mobile', () => {
  it.runIf(FLUX_E2E_PRESENT)('la commande de « Run E2E suite » porte `--project=chromium`', () => {
    expect(
      etapePrincipalePorteProjetChromium(WORKFLOW_SRC),
      '`--project=chromium` a disparu de l’étape « Run E2E suite » (.github/workflows/e2e.yml). ' +
        '`npx playwright test` exécute TOUS les projets : l’étape principale rejoue donc le ' +
        'projet `mobile` déjà exécuté par son étape dédiée. Le double n’échoue pas — il coûte, ' +
        'et il rend le budget publié faux d’un facteur deux, sans rien faire rougir. ' +
        '→ Remets `--project=chromium` devant le `--grep-invert`.',
    ).toBe(true)
  })
})

describe('R4 — l’étape mobile a son propre job, et publie son budget', () => {
  it.runIf(FLUX_E2E_PRESENT)('elle vit dans un job DISTINCT de « Run E2E suite » et porte `MOBILE_BUDGET_SECONDS`', () => {
    const { jobMobile, jobSuite, porteLeBudget } = etapeMobile(WORKFLOW_SRC)
    expect(
      jobMobile,
      'L’étape « Run E2E mobile » a disparu de .github/workflows/e2e.yml : le projet `mobile` ' +
        'n’est plus exécuté par la CI. → Rétablis-la, dans son propre job.',
    ).not.toBeNull()
    expect(
      jobSuite,
      'L’étape « Run E2E suite » a disparu de .github/workflows/e2e.yml.',
    ).not.toBeNull()
    expect(
      jobMobile !== jobSuite,
      `L’étape « Run E2E mobile » a été remise dans le job \`${jobSuite}\` de la suite principale. ` +
        'C’est la structure d’avant la story backlog-ci-e2e-suite-verte : des étapes enchaînées ' +
        'sous un seul `timeout-minutes`, où la première qui déborde rend les suivantes `skipped`. ' +
        'Mesuré : de juin à octobre 2026, `garde-mode` et `beta-on` n’ont JAMAIS tourné ainsi, ' +
        'sans un rouge. → Rends-lui son job (sans `needs:`, voir R7).',
    ).toBe(true)
    expect(
      porteLeBudget,
      '`MOBILE_BUDGET_SECONDS` a disparu de l’étape mobile (ou sa valeur n’est plus un nombre). ' +
        '⛔ Mesuré : avec une valeur VIDE, le test devient `[ "$duree" -gt "" ]`, qui rend ' +
        '« integer expression expected » — et `bash -e` NE MORD PAS dans la condition d’un `if` : ' +
        'la branche n’est pas prise et l’étape sort VERTE, budget mort. → Rétablis-le.',
    ).toBe(true)
  })

  it.runIf(FLUX_E2E_PRESENT)('le plafond EXISTE : une comparaison sur la durée, et une sortie non nulle derrière', () => {
    expect(
      etapeMobile(WORKFLOW_SRC).plafonneEffectivement,
      'Le bloc `if [ "$duree" -gt "$MOBILE_BUDGET_SECONDS" ] … exit 1` a disparu de l’étape mobile. ' +
        'La variable peut très bien être encore là : ⛔ le rideau qui ne cherchait QUE son NOM ' +
        'restait vert sur ce mutant exact (mesuré le 2026-09-04). Un budget qu’on publie sans ' +
        'l’appliquer n’est plus un AC, c’est une ligne de résumé. → Rétablis le plafonnement.',
    ).toBe(true)
  })

  it.runIf(FLUX_E2E_PRESENT)('ni l’étape mobile ni son job ne sont NEUTRALISÉS par `continue-on-error:` ou `if:`', () => {
    expect(
      etapeMobile(WORKFLOW_SRC).neutralisee,
      'L’étape « Run E2E mobile », ou son job, porte un `if:` ou un `continue-on-error:` — c’est ' +
        'le geste naturel le jour où le budget flappe, et il RETIRE la preuve mobile de la CI sans ' +
        'un seul rouge (mutants `continue-on-error: true` et `if: false` mesurés VERTS le ' +
        '2026-09-04 sur les 4 rideaux d’origine). → Si le budget est trop serré, la question ' +
        'remonte au porteur (D5), on ne débranche pas l’étape.',
    ).toBe(false)
  })
})

describe('28-0.1 / R6 — l’étape mobile n’exécute que le projet mobile, et garde ses traces', () => {
  it.runIf(FLUX_E2E_PRESENT)('sa commande porte `--project=mobile` ET `--output=test-results-mobile`', () => {
    expect(
      etapeMobile(WORKFLOW_SRC).porteProjetEtSortieDediee,
      'La commande de l’étape mobile a perdu `--project=mobile` ou `--output=test-results-mobile` ' +
        '(.github/workflows/e2e.yml). Sans le premier, `npx playwright test` exécute TOUS les ' +
        'projets : la suite entière s’exécute dans un budget calibré pour le seul projet mobile, ' +
        'et l’étape rougit pour une raison qui n’a aucun rapport avec lui. Sans le second, ses ' +
        'traces se mêlent à celles de la suite principale. → Rétablis les deux drapeaux.',
    ).toBe(true)
  })
})

describe('R7 — aucun job n’en attend un autre, et chacun a son plafond', () => {
  it.runIf(FLUX_E2E_PRESENT)('aucun job de e2e.yml ne porte `needs:`', () => {
    const fautifs = structureDesJobs(WORKFLOW_SRC)
      .filter((j) => j.porteNeeds)
      .map((j) => j.id)
    expect(
      fautifs,
      `Job(s) avec \`needs:\` dans .github/workflows/e2e.yml : ${fautifs.join(', ')}. Un ` +
        '`needs:` rend le job `skipped` dès que celui qu’il attend est rouge, coupé ou annulé : ' +
        'c’est la panne du job unique d’avant, déplacée d’un cran. Une preuve logée derrière ' +
        'serait écrite, mergée, et jamais exécutée. → Retire le `needs:` ; chaque job E2E démarre ' +
        'seul, avec son serveur.',
    ).toEqual([])
  })

  it.runIf(FLUX_E2E_PRESENT)('chaque job de e2e.yml porte un `timeout-minutes` numérique', () => {
    const sansPlafond = structureDesJobs(WORKFLOW_SRC)
      .filter((j) => !j.porteTimeout)
      .map((j) => j.id)
    expect(
      sansPlafond,
      `Job(s) sans \`timeout-minutes\` : ${sansPlafond.join(', ')}. Le défaut de GitHub est de ` +
        '360 min : un serveur Next qui ne démarre pas, ou un test qui attend un élément absent, ' +
        'consommerait six heures de quota avant de rendre la main. → Pose un plafond, mesuré et ' +
        'justifié en commentaire.',
    ).toEqual([])
  })

  it.runIf(FLUX_E2E_PRESENT)('le workflow porte bien ses cinq jobs (sinon les rideaux ci-dessus passeraient à vide)', () => {
    expect(structureDesJobs(WORKFLOW_SRC).length).toBeGreaterThanOrEqual(5)
  })
})

describe('R8 — chaque config Playwright dédiée est exécutée par un job', () => {
  const noms = nomsDesConfigsDediees(readdirSync(REPO_ROOT))

  it.runIf(FLUX_E2E_PRESENT)('aucune config `playwright.<nom>.config.ts` n’est orpheline de job', () => {
    const orphelines = configsDedieesNonExecutees(WORKFLOW_SRC, noms)
    expect(
      orphelines,
      `Config(s) Playwright dédiée(s) qu’aucun job de e2e.yml n’exécute : ${orphelines.join(', ')}. ` +
        'Ses specs sont exclues de la suite principale (`HORS_SUITE`) : sans job, elles ne ' +
        'tournent NULLE PART en CI, et rien ne rougit. → Ajoute un job séparé (patron ' +
        '`e2e-garde-mode`), ou une exemption NOMMÉE et motivée dans `CONFIGS_HORS_CI`.',
    ).toEqual([])
  })

  it('chaque exemption de `CONFIGS_HORS_CI` désigne une config qui existe encore', () => {
    const fantomes = Object.keys(CONFIGS_HORS_CI).filter((n) => !noms.includes(n))
    expect(
      fantomes,
      `Exemption(s) sans config correspondante : ${fantomes.join(', ')}. Une exemption qui ne ` +
        'désigne plus rien est une ligne morte, et elle couvrirait en silence une future config ' +
        'du même nom. → Retire-la.',
    ).toEqual([])
  })

  it('l’auto-découverte voit bien les configs RÉELLES (sinon le rideau passerait à vide)', () => {
    expect(noms).toEqual(expect.arrayContaining(['bas', 'beta-on', 'garde-mode', 'halo']))
  })
})

describe('R9 — les lots de la suite principale sont complets', () => {
  it.runIf(FLUX_E2E_PRESENT)('`--shard=${{ matrix.lot }}/N` et la matrice `lot: [1, …, N]` se répondent', () => {
    const { denominateur, matrice, complets } = lotsDeLaSuite(WORKFLOW_SRC)
    expect(
      complets,
      `Lots incohérents dans le job de la suite principale : \`--shard=…/${denominateur}\` pour ` +
        `une matrice \`lot: ${JSON.stringify(matrice)}\`. Un lot absent de la matrice est une ` +
        'part de la suite qui ne tourne plus, sans un rouge ; un lot en trop rejoue des fichiers. ' +
        '→ Aligne la matrice sur le dénominateur (et le libellé `name:` du job).',
    ).toBe(true)
  })
})

describe('28-0.1 / R5 — le `testIgnore` du projet chromium est COMPLET', () => {
  it('il porte `...HORS_SUITE` ET `\'**/mobile/**\'`', () => {
    const { porteHorsSuite, porteMobile } = testIgnoreDuProjetChromium(CONFIG_SRC)
    expect(
      porteHorsSuite,
      '⛔ Le `testIgnore` du projet `chromium` ne porte plus `...HORS_SUITE`. Un `testIgnore` de ' +
        'PROJET **remplace** celui de la config, il ne s’y ajoute pas : écrire ' +
        '`testIgnore: [\'**/mobile/**\']` seul compile, s’exécute, et réintroduit silencieusement ' +
        '`__meta__` (qui importe `vitest`), `garde-mode` et `beta-on` (qui attendent un serveur ' +
        'dédié) dans la suite principale. C’est la panne la plus longuement DOCUMENTÉE du lot, et ' +
        'elle n’avait AUCUN rideau — son seul témoin était manuel. → Rétablis ' +
        '`[...HORS_SUITE, \'**/mobile/**\']`.',
    ).toBe(true)
    expect(
      porteMobile,
      '⛔ Le `testIgnore` du projet `chromium` ne porte plus `\'**/mobile/**\'` : la suite ' +
        'principale RÉEXÉCUTE les specs mobiles, sans le tactile ni les 390 px — elles y ' +
        'passeraient ou échoueraient pour de mauvaises raisons. → Rétablis-le. ⛔ Et le motif est ' +
        'un SEGMENT DE CHEMIN, jamais `\'**/*mobile*\'` : le dépôt porte des specs dont le NOM ' +
        'contient « mobile » (responsive-mobile, fil-ariane-mobile, especes-mobile-drawer) et qui ' +
        'doivent rester dans la suite principale.',
    ).toBe(true)
  })
})

describe('28-0.1 / G2 — la garde est testée sur elle-même (anti-tautologie)', () => {
  // ⛔ Sans ce bloc, un rideau dont le motif ne compile sur rien serait vert ET faux.
  // Chaque cas fautif est la panne RÉELLE que le rideau existe pour attraper.

  const CONFIG_FAUTIF_UN_PROJET = `
export default defineConfig({
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
})`

  const CONFIG_FAUTIF_SANS_TACTILE = `
export default defineConfig({
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile',
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        // hasTouch: true  <- retiré : commenté, donc invisible après découpage
      },
    },
  ],
})`

  const YAML_FAUTIF_SANS_DRAPEAU = `
    steps:
      - name: Run E2E mobile (projet mobile, budget CI)
        env:
          MOBILE_BUDGET_SECONDS: '90'
        run: npx playwright test --project=mobile

      - name: Run E2E suite (no database)
        # ⚠️ \`--project=chromium\` : sans lui l'étape rejoue le projet mobile.
        run: npx playwright test --grep-invert "POST-INTERACTION"
`

  // Le job UNIQUE d'avant la story backlog-ci-e2e-suite-verte : mobile et suite dans le même job.
  const YAML_FAUTIF_MEME_JOB = `
jobs:
  e2e:
    timeout-minutes: 30
    steps:
      - name: Run E2E mobile (projet mobile, budget CI)
        env:
          MOBILE_BUDGET_SECONDS: '90'
        run: npx playwright test --project=mobile

      - name: Run E2E suite (no database)
        run: npx playwright test --project=chromium --grep-invert "POST-INTERACTION"
`

  // Deux jobs, mais le mobile ATTEND la suite et est éteint au niveau du JOB : les deux portes
  // qu'un job séparé ouvre et qu'un job unique n'avait pas.
  const YAML_FAUTIF_NEEDS_ET_JOB_ETEINT = `
jobs:
  e2e:
    timeout-minutes: 20
    steps:
      - name: Run E2E suite (no database)
        run: npx playwright test --project=chromium --shard=\${{ matrix.lot }}/3
  e2e-mobile:
    needs: e2e
    if: false
    steps:
      - name: Run E2E mobile (projet mobile, budget CI)
        env:
          MOBILE_BUDGET_SECONDS: '600'
        run: |
          npx playwright test --project=mobile --output=test-results-mobile
          if [ "$duree" -gt "$MOBILE_BUDGET_SECONDS" ]; then exit 1; fi
`

  // Un lot oublié dans la matrice : un tiers de la suite ne tourne plus. La forme CORRECTE est en
  // commentaire, pour prouver que le découpage YAML mord aussi ici.
  const YAML_FAUTIF_LOTS_INCOMPLETS = `
jobs:
  e2e:
    timeout-minutes: 20
    strategy:
      matrix:
        # lot: [1, 2, 3]
        lot: [1, 2]
    steps:
      - name: Run E2E suite (no database)
        run: npx playwright test --project=chromium --shard=\${{ matrix.lot }}/3
`

  const YAML_FAUTIF_SANS_BUDGET = `
    steps:
      - name: Run E2E mobile (projet mobile, budget CI)
        run: npx playwright test --project=mobile

      - name: Run E2E suite (no database)
        run: npx playwright test --project=chromium
`

  // ⛔ Le commentaire fautif de `CONFIG_FAUTIF_SANS_TACTILE` vit DANS le bloc `use`, APRÈS
  //    `name: 'mobile'`. Il était placé AVANT dans la version d'origine, donc hors du `slice`
  //    d'`optionsDuProjetMobile` : le cas passait à l'identique avec ou sans `stripComments`, et
  //    son titre (« y compris quand un commentaire le mentionne encore ») était faux. Relevé en
  //    revue adverse le 2026-09-04 — un test anti-tautologie tautologique est le pire des deux.

  const CONFIG_FAUTIF_TESTIGNORE_INCOMPLET = `
export default defineConfig({
  testIgnore: HORS_SUITE,
  projects: [
    {
      name: 'chromium',
      // testIgnore: [...HORS_SUITE, '**/mobile/**']  <- la forme CORRECTE, ici en commentaire
      testIgnore: ['**/mobile/**'],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile',
      testMatch: /e2e\\/mobile\\/.*\\.spec\\.ts/,
      use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    },
  ],
})`

  const YAML_FAUTIF_SANS_PLAFOND = `
    steps:
      - name: Run E2E mobile (projet mobile, budget CI)
        env:
          MOBILE_BUDGET_SECONDS: '90'
        run: |
          npx playwright test --project=mobile --output=test-results-mobile

      - name: Run E2E suite (no database)
        run: npx playwright test --project=chromium
`

  const YAML_FAUTIF_NEUTRALISE = `
    steps:
      - name: Run E2E mobile (projet mobile, budget CI)
        continue-on-error: true
        env:
          MOBILE_BUDGET_SECONDS: '90'
        run: |
          npx playwright test --project=mobile --output=test-results-mobile
          if [ "$duree" -gt "$MOBILE_BUDGET_SECONDS" ]; then exit 1; fi

      - name: Run E2E suite (no database)
        run: npx playwright test --project=chromium
`

  const YAML_FAUTIF_SANS_DRAPEAU_PROJET = `
    steps:
      - name: Run E2E mobile (projet mobile, budget CI)
        env:
          MOBILE_BUDGET_SECONDS: '90'
        run: |
          npx playwright test --output=test-results-mobile
          if [ "$duree" -gt "$MOBILE_BUDGET_SECONDS" ]; then exit 1; fi

      - name: Run E2E suite (no database)
        run: npx playwright test --project=chromium
`

  // Le libellé porte une APOSTROPHE FRANÇAISE avant le `#` : c'est le cas qui rouvrait la
  // tautologie de R3 avant le durcissement de `stripCommentsYaml` (2026-09-04).
  const YAML_FAUTIF_APOSTROPHE = `
    steps:
      - name: Run E2E suite (no database, l'étape principale) # --project=chromium
        run: npx playwright test --grep-invert "POST-INTERACTION"
`

  it('R1 signale un `projects` réduit au seul chromium', () => {
    expect(projetsDeclares(CONFIG_FAUTIF_UN_PROJET)).toEqual(['chromium'])
  })

  it('R2 signale un `hasTouch` retiré — y compris quand un commentaire le mentionne encore', () => {
    const opts = optionsDuProjetMobile(CONFIG_FAUTIF_SANS_TACTILE)
    expect(opts.hasTouch).toBe(false)
    // Les deux autres restent vrais : le rideau nomme la bonne option, il ne dit pas « tout est cassé ».
    expect(opts.isMobile).toBe(true)
    expect(opts.largeur390).toBe(true)
  })

  it('R3 signale un `--project=chromium` absent de la COMMANDE, même présent en commentaire', () => {
    // La chaîne fautive contient bien `--project=chromium` dans un commentaire YAML : si le
    // découpage ne mordait pas, ce cas passerait à `true` et le rideau serait décoratif.
    expect(YAML_FAUTIF_SANS_DRAPEAU).toContain('--project=chromium')
    expect(etapePrincipalePorteProjetChromium(YAML_FAUTIF_SANS_DRAPEAU)).toBe(false)
  })

  it('R4 signale une étape mobile remise dans le job de la suite principale', () => {
    const { jobMobile, jobSuite } = etapeMobile(YAML_FAUTIF_MEME_JOB)
    expect(jobMobile).toBe('e2e')
    expect(jobSuite).toBe('e2e')
  })

  it.runIf(FLUX_E2E_PRESENT)('R4 : le workflow réel, lui, sépare l’étape mobile de la suite principale', () => {
    const reel = etapeMobile(WORKFLOW_SRC)
    expect(reel.jobMobile).not.toBe(reel.jobSuite)
  })

  it('R4 signale un job mobile éteint par `if: false` AU NIVEAU DU JOB', () => {
    // L'étape elle-même ne porte ni `if:` ni `continue-on-error:` : seule la porte du job mord.
    expect(etapeMobile(YAML_FAUTIF_NEEDS_ET_JOB_ETEINT).neutralisee).toBe(true)
  })

  it('R7 signale un `needs:` et un job sans `timeout-minutes`', () => {
    const jobs = structureDesJobs(YAML_FAUTIF_NEEDS_ET_JOB_ETEINT)
    expect(jobs).toEqual([
      { id: 'e2e', porteNeeds: false, porteTimeout: true },
      { id: 'e2e-mobile', porteNeeds: true, porteTimeout: false },
    ])
  })

  it('R8 signale une config dédiée qu’aucun job n’exécute, et pas une config exemptée', () => {
    expect(
      configsDedieesNonExecutees(YAML_FAUTIF_MEME_JOB, ['garde-mode', 'halo']),
    ).toEqual(['garde-mode'])
    expect(nomsDesConfigsDediees(['playwright.config.ts', 'playwright.bas.config.ts', 'x.ts'])).toEqual([
      'bas',
    ])
  })

  it('R9 signale un lot oublié dans la matrice, même avec la forme correcte en commentaire', () => {
    expect(YAML_FAUTIF_LOTS_INCOMPLETS).toContain('lot: [1, 2, 3]')
    expect(lotsDeLaSuite(YAML_FAUTIF_LOTS_INCOMPLETS)).toEqual({
      denominateur: 3,
      matrice: [1, 2],
      complets: false,
    })
    // Sans `--shard` ni matrice, la suite tourne d'un bloc : complet par construction.
    expect(lotsDeLaSuite(YAML_FAUTIF_MEME_JOB).complets).toBe(true)
    // Un `--shard` dont la matrice a disparu n'est PAS complet.
    expect(lotsDeLaSuite(YAML_FAUTIF_NEEDS_ET_JOB_ETEINT).complets).toBe(false)
  })

  it('R4 signale un `MOBILE_BUDGET_SECONDS` retiré', () => {
    expect(etapeMobile(YAML_FAUTIF_SANS_BUDGET).porteLeBudget).toBe(false)
  })

  it('R1/R2 rougissent bruyamment si le tableau `projects` devient introuvable', () => {
    expect(() => projetsDeclares('const x = 1')).toThrow(/projects/)
  })

  it('R4 signale un plafond RETIRÉ alors que la variable est encore là', () => {
    const m = etapeMobile(YAML_FAUTIF_SANS_PLAFOND)
    // Le mutant qui laissait les 4 rideaux d'origine verts : le nom subsiste, le mécanisme non.
    expect(m.porteLeBudget).toBe(true)
    expect(m.plafonneEffectivement).toBe(false)
  })

  it('R4 signale une étape mobile neutralisée par `continue-on-error:`', () => {
    expect(etapeMobile(YAML_FAUTIF_NEUTRALISE).neutralisee).toBe(true)
  })

  it.runIf(FLUX_E2E_PRESENT)('R4 : l’étape mobile réelle, elle, n’est pas neutralisée', () => {
    expect(etapeMobile(WORKFLOW_SRC).neutralisee).toBe(false)
  })

  it('R6 signale un `--project=mobile` absent de la commande de l’étape mobile', () => {
    expect(
      etapeMobile(YAML_FAUTIF_SANS_DRAPEAU_PROJET).porteProjetEtSortieDediee,
    ).toBe(false)
  })

  it('R5 signale un `testIgnore` de projet AMPUTÉ de `...HORS_SUITE`', () => {
    // La forme correcte figure dans un COMMENTAIRE de la fixture : si le découpage TS ne mordait
    // pas, `porteHorsSuite` passerait à `true` et le rideau serait décoratif.
    expect(CONFIG_FAUTIF_TESTIGNORE_INCOMPLET).toContain('...HORS_SUITE')
    const t = testIgnoreDuProjetChromium(CONFIG_FAUTIF_TESTIGNORE_INCOMPLET)
    expect(t.porteHorsSuite).toBe(false)
    expect(t.porteMobile).toBe(true)
  })

  it('R5 lit le `testIgnore` du projet CHROMIUM, pas celui d’un voisin', () => {
    // Contrôle de non-confusion : la config réelle porte les deux marqueurs, et le projet
    // `mobile` n'a pas de `testIgnore` du tout — le `slice` doit s'arrêter avant lui.
    expect(testIgnoreDuProjetChromium(CONFIG_SRC)).toEqual({
      porteHorsSuite: true,
      porteMobile: true,
    })
  })

  it('le découpage YAML ne se laisse plus ouvrir par une apostrophe française', () => {
    expect(YAML_FAUTIF_APOSTROPHE).toContain('--project=chromium')
    expect(etapePrincipalePorteProjetChromium(YAML_FAUTIF_APOSTROPHE)).toBe(false)
  })

  it('les extracteurs voient bien les fichiers RÉELS (sinon ils passeraient à vide)', () => {
    expect(CONFIG_SRC.length).toBeGreaterThan(1000)
    expect(projetsDeclares(CONFIG_SRC).length).toBe(2)
  })

  it.runIf(FLUX_E2E_PRESENT)('l’extracteur du workflow voit bien le fichier RÉEL', () => {
    expect(WORKFLOW_SRC.length).toBeGreaterThan(1000)
  })
})
