// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GARDIEN RITUEL — story 22-4 (Epic 22, « le grand nettoyage »).
 *
 * RÉGIME DIFF : il ne regarde pas l'arbre, il regarde ce que la PR AJOUTE.
 * Mécanisme : toute LIGNE AJOUTÉE portant une signature du LEXIQUE DU COÛT-DU-MENSONGE
 * exige une décision CONSCIENTE. Deux acquittements, et deux seulement :
 *   · une ligne de registre `INV-xxx` (ou toute ligne sous `docs/invariants/`) touchée
 *     par le diff — y compris un commentaire `INV-xxx` au point-of-bite ;
 *   · ou un `inv-none: <raison>` (raison OBLIGATOIRE) en message de commit / corps de PR.
 * Sinon → exit ≠ 0.
 *
 * ⚠️ CE GARDIEN NE DEMANDE PAS UN INVARIANT — il demande une DÉCISION. `inv-none:` est la
 * réponse attendue dans la majorité des cas (barre d'admission, décision 5 : anti-inflation).
 * Un rituel qui donne l'impression d'exiger une ligne de registre à chaque tir produit un
 * registre long et décoratif, c'est-à-dire un échec.
 *
 * ⚠️ AUCUN SKIP GLOBAL (régime commun 22-2). Pas de `--skip`, pas de `SKIP_INVARIANTS=1`,
 * pas de `[skip triggers]`. Un skip gratuit est un skip invisible — donc mort à l'usage.
 *
 * ⚠️ Ce script n'imprime JAMAIS le message de succès verbatim : sa source unique est
 * `check-anchors.ts` (le hard block). Voir `DEGRADED_PREFIX_RITUEL` ci-dessous.
 *
 * ⚠️ CE QUE LE VERT NE PROUVE PAS : que la PR ne contient aucun invariant. Le lexique est un
 * FILET À MAILLES CONNUES, pas un oracle (épic §Risques acceptés). Un invariant hors-lexique
 * passe sans bruit — c'est le prompt de reconnaissance forcée de fin de story qui le rattrape,
 * et lui n'est pas mécanique.
 *
 * Usage : npx tsx scripts/check-invariant-triggers.ts [--base <ref>]
 */
import { execFileSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import ts from 'typescript'
import { isExcluded } from './check-anchors'
import { resolveDiffBase, formatTraceRetro, type Release } from './check-doc-drift'

const REPO_ROOT = path.resolve(__dirname, '..')
const REGISTRY_PATH = 'docs/invariants/README.md'

// ── Contrat de sortie ────────────────────────────────────────────────────────

/**
 * En-tête du MODE DÉGRADÉ. Distinct — et volontairement PAS rassurant — du message de
 * succès de `check-anchors.ts` : un vert dégradé qui se déguiserait en vert plein
 * reproduirait exactement la faute logique « CI verte = docs vrais ».
 */
export const DEGRADED_PREFIX_RITUEL = 'Rituel des invariants NON EXÉCUTÉ (mode dégradé).'

export const FAILURE_HEADER =
  '✖ RITUEL — signature(s) du lexique coût-du-mensonge ajoutée(s) sans décision consciente :'

/**
 * ⚠️ Chaîne de contrat : c'est elle qui empêche l'inflation du registre. La retirer ou
 * l'adoucir transformerait le gardien en machine à fabriquer des invariants décoratifs.
 */
export const INV_NONE_EXPECTED =
  '⚠️ « inv-none: <raison> » est la réponse ATTENDUE DANS LA MAJORITÉ DES CAS. Ce gardien exige une DÉCISION, pas un invariant.'

export const INV_NONE_MISSING_REASON =
  '« inv-none: » sans raison ne libère RIEN : la raison est OBLIGATOIRE (convention 22-1).'

// ── Périmètre de scan ────────────────────────────────────────────────────────

/**
 * Extensions confrontées au lexique. Même liste que le walker de `check-anchors.ts`
 * (non exportée là-bas) : texte uniquement, jamais de binaire ni de lockfile.
 */
export const TRIGGER_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.md', '.sql', '.yml', '.yaml']

/**
 * AUTO-EXCLUSION — l'OUTILLAGE du dispositif d'invariants, dont les payloads citent le lexique
 * par construction.
 *
 * ⚠️ LA JUSTIFICATION A ÉTÉ CORRIGÉE EN 22-5, et c'est important. Elle disait : *« ce fichier
 * définit les signatures, il ne les emploie pas »* — vrai du seul `check-invariant-triggers.ts`.
 * Or `check-inv-mutation.ts` les **emploie** : ses payloads de mutation SONT `web.observatoire_*`,
 * `42P01`, `vm(`. Laisser la justification en l'état aurait déposé un mensonge documentaire dans
 * le commentaire du gardien anti-mensonge — l'exclusion serait restée juste, sa raison fausse.
 *
 * Entrée par entrée :
 *   · `check-invariant-triggers.ts` — contient le lexique EN TOUTES LETTRES : sans exclusion,
 *     toute édition future du lexique se déclencherait elle-même, à perpétuité.
 *   · `scripts/__tests__/` — fixtures citant le lexique.
 *   · `scripts/inv-metrics.ts` · `scripts/check-inv-mutation.ts` (22-5) ·
 *     `scripts/measure-trigger-rate.ts` (22-7) — outillage de mesure ; le deuxième porte les
 *     payloads de violation, le troisième rejoue le gardien et cite donc ses catégories.
 *   · `docs/invariants-metriques.md` (22-5, D7) — le journal : ses lignes auto-écrites portent
 *     des IDs `INV-xxx`, qui acquitteraient sinon le gardien pour TOUT le diff via
 *     `invCommentTouched`. Le déplacement hors `docs/invariants/` ferme l'autre chemin
 *     (`registryTouched`) ; il faut les DEUX.
 *
 * ⚠️ Ce n'est PAS une licence à écrire des marqueurs en clair : `check-anchors.ts`, lui, scanne
 * `scripts/` ET `docs/` — d'où les fixtures par CONCATÉNATION (piège n°2 de 22-2) et
 * l'assainissement des lignes auto-écrites (`sanitizeJournalField`).
 */
export const SELF_EXCLUDES = [
  'scripts/check-invariant-triggers.ts',
  'scripts/__tests__/',
  'scripts/inv-metrics.ts',
  'scripts/check-inv-mutation.ts',
  'scripts/measure-trigger-rate.ts',
  'docs/invariants-metriques.md',
]

export function isSelfExcluded(relPath: string): boolean {
  const p = relPath.replace(/\\/g, '/').replace(/^\.\//, '')
  return SELF_EXCLUDES.some((ex) => (ex.endsWith('/') ? p.startsWith(ex) : p === ex))
}

/**
 * TESTS APPLICATIFS — hors scan du rituel (story 22-7, AC3).
 *
 * ⚠️ MESURE, pas confort — et le chiffre est celui de l'INSTRUMENT VERSIONNÉ
 * (`npx tsx scripts/measure-trigger-rate.ts --n 60 --ref main`), pas d'un harnais reconstruit
 * de mémoire : sur les **205 extraits** du rejeu 60-commits au baseline `74b77571`,
 * **95 venaient de `__tests__/`** — près d'un sur deux. Ces fichiers *parlent* du lexique
 * (les fixtures de `src/lib/__tests__/dbSchema.noHardcodedSchema.test.ts` SONT
 * `web.observatoire_*`) sans l'*employer* au sens du coût-du-mensonge. Exactement le motif
 * de `SELF_EXCLUDES`, un cran plus loin. Après exclusion : **4**.
 *
 * ⚠️ Un chiffre « 27 sur 93 » a circulé ici et dans la story 22-7 : il venait d'un harnais
 * HORS DÉPÔT, il n'est reproductible par aucun outil de ce repo, et il était faux d'un
 * facteur ~2 (revue adversariale 22-7). Ne jamais réintroduire un chiffre que
 * `measure-trigger-rate.ts` ne rend pas — c'est la raison d'être de ce script.
 *
 * ⚠️ RISQUE ASSUMÉ DANS L'AUTRE SENS, écrit ici pour qu'il soit relu : **un vrai invariant
 * PEUT naître dans un test.** Un test est du code, et un test qui pose un défaut permissif
 * (`?? true` dans un helper de fixture réutilisé) est un mensonge comme un autre. La mesure
 * tranche en faveur de l'exclusion parce qu'un gardien qui tire une fois sur deux est
 * désactivé — mais c'est un arbitrage, pas une vérité.
 *
 * ⚠️ `e2e/` N'EST PAS exclu : ses specs pilotent des parcours réels (bypass signé, gates de
 * partage) et peuvent porter une décision de tenant.
 */
export const TEST_EXCLUDES = ['src/**/__tests__/']

/**
 * Hors scan du rituel : outillage du dispositif (`SELF_EXCLUDES`) OU tests applicatifs.
 *
 * ⚠️ LE MOTIF EST ANCRÉ SUR UN SEGMENT DE CHEMIN, jamais sur une sous-chaîne. La première
 * écriture testait `reste.includes('__tests__/')` : elle excluait aussi `src/lib/my__tests__/`,
 * c'est-à-dire du **vrai code applicatif**, en silence — une exclusion trop large ne fait
 * jamais de bruit, elle fait juste taire le gardien là où il devait mordre.
 */
export function isOutOfRitualScope(relPath: string): boolean {
  const p = relPath.replace(/\\/g, '/').replace(/^\.\//, '')
  if (isSelfExcluded(p)) return true
  return TEST_EXCLUDES.some((pattern) => {
    const [prefix, suffix] = pattern.split('**')
    const segment = suffix.replace(/^\//, '') // `__tests__/`
    return p.startsWith(prefix) && `/${p.slice(prefix.length)}`.includes(`/${segment}`)
  })
}

// ── Le lexique du coût-du-mensonge (AC1) ─────────────────────────────────────

export interface LexiqueEntry {
  /** Identifiant technique, stable, cité dans les messages d'erreur. */
  id: string
  /**
   * Token EXACT tel qu'il est cité par `docs/invariants/README.md` §« Le rituel (rappel) ».
   * ⚠️ CONTRAT DOCUMENTAIRE testé au runtime : README ≡ LEXIQUE, dans les deux sens.
   */
  readmeToken: string
  /** Ce que la signature signale — imprimé à l'auteur, pas au mainteneur du script. */
  label: string
  /**
   * `regex` : testé ligne à ligne, sur TOUS les types de fichier.
   * `ast`   : testé sur l'AST TypeScript, donc UNIQUEMENT sur `.ts`/`.tsx`.
   */
  kind: 'regex' | 'ast'
  /** `kind === 'regex'` — non globale (une regex `/g` serait STATEFUL entre les lignes). */
  re?: RegExp
  /**
   * `kind === 'regex'` — OPT-IN pour tester aussi les COMMENTAIRES et la prose.
   *
   * ⚠️ INVERSION DU DÉFAUT en 22-7 (AC2). Avant : `horsCommentaire`, opt-in, porté par
   * **une seule des 8** signatures — donc 7 signatures sur 8 tiraient sur de la prose.
   * Mesure de l'instrument versionné, rejeu 60-commits au baseline `74b77571` : **205
   * extraits, dont 7 dans des `.md`** (`ff5e67fe`/`7dba6799`/`a030712a` bloquaient tous
   * sur une même ligne de doc, la phrase qui *explique* `cd_ref_sp` ; `9a6b6b92` sur
   * `-- passe par vm() côté Node`, un commentaire SQL). Après AC2+AC3 : **0**.
   *
   * ⚠️ Le compteur `doc` de `measure-trigger-rate.ts` classe PAR EXTENSION : un commentaire
   * dans un `.ts` y est compté `code`. La part réelle de prose au baseline était donc
   * SUPÉRIEURE à 7 — non chiffrée, faute d'instrument qui la rende. Ne pas lui substituer
   * une estimation : c'est ainsi qu'un « 34 sur 93 » invérifiable était entré ici.
   *
   * ⚠️ Un commentaire ne peut pas mentir à l'exécution : il ne casse aucun tenant. Toute
   * signature qui active ce drapeau doit écrire ICI **pourquoi** sa prose coûte cher.
   * Aucune ne le fait aujourd'hui — c'est le résultat attendu, pas un oubli.
   */
  scanneCommentaires?: boolean
  /**
   * `kind === 'regex'` — restreint la signature à ces extensions. Absent = tous types.
   *
   * ⚠️ Sert à borner une signature au périmètre où la FAUTE EST ÉVITABLE. Cas d'usage
   * fondateur (`schema-dur`) : un `.sql` exécuté par `psql` ne peut pas appeler `vm()`.
   */
  extensions?: string[]
}

/**
 * ⚠️ L'ARBITRAGE grep/AST N'EST PAS UN GOÛT — il est mesuré (story 22-4 Task 2) :
 *   · `gate` en sous-chaîne = 823 lignes de ce repo, dont 234 `aggregate`/`mitigate`/
 *     `navigate`/`gateway` — et ce codebase parle sans arrêt de *VMs aggregates*.
 *     ⇒ AST, sur l'IDENTIFIANT, jamais en sous-chaîne.
 *   · `whitelist` = 174 lignes dont ~137 en commentaires ⇒ regex HORS COMMENTAIRE.
 *   · `?? true/false` peut être coupé par un retour à la ligne ⇒ AST.
 *   · catch-retournant-un-défaut n'est pas `catch` : c'est une STRUCTURE ⇒ AST.
 *   · `42P01`, `fail-open`, `vm(`, `COALESCE(…cd_ref` sont exacts et sans homonyme ⇒ regex.
 * Un gardien qui crie au loup est désactivé dans la semaine ; la calibration EST la story.
 */
export const LEXIQUE: LexiqueEntry[] = [
  {
    id: 'fail-open',
    readmeToken: 'fail-open',
    label: 'repli fail-open — la valeur de repli est-elle permissive ou fermée ?',
    kind: 'regex',
    re: /fail-open/i,
  },
  {
    id: '42P01',
    readmeToken: '42P01',
    label: 'fallback gracieux sur relation absente — et la VM ne doit jamais entrer dans HEALTH_EXPECTED_VMS',
    kind: 'regex',
    re: /42P01/,
  },
  {
    id: 'vm',
    readmeToken: 'vm(',
    label: 'résolution de schéma multi-tenant — un hardcode `web.` casse `mdv` en silence',
    kind: 'regex',
    re: /\bvm\(/,
  },
  {
    id: 'coalesce-cd-ref',
    readmeToken: 'COALESCE(...cd_ref',
    label: 'repli taxonomique infra-spécifique → espèce — comptage vs attribution de statut',
    kind: 'regex',
    re: /COALESCE\s*\([^)]*cd_ref/i,
  },
  {
    /**
     * INVERSION DE POLARITÉ — story 22-7 (AC1). LA signature qui manquait.
     *
     * ⚠️ CE QUE CETTE ENTRÉE CORRIGE. Le lexique avait `vm(`, qui ne tire QUE QUAND ON FAIT
     * BIEN LES CHOSES : rejoué sur `f104bdc2` — la violation d'INV-003 **partie en
     * production** (`web.share_images` en dur 3×, upload de partage cassé sur tenant `mdv`,
     * 503, **CI verte**) — le gardien bloquait bien… mais sur un `} catch {` sans rapport,
     * et son **fix** `3e22b614` déclenchait 3 triggers `vm(`. Friction sur la correction,
     * silence sur la faute. Un gardien sous-calibré se recalibre ; un gardien à l'envers se
     * jette. C'est cette entrée qui a justifié de ne pas le jeter.
     *
     * ⚠️ ET CE QU'ELLE NE CORRIGE PAS — à lire avant de croire le trou fermé. La faute
     * d'INV-003 est une **ABSENCE** (`vm()` non appelé), et une absence est invisible à un
     * lexique de **lignes ajoutées**. Cette regex attrape la forme *littérale* de la faute
     * historique (`web.` / `mdv.` collé à une table), pas sa classe : un schéma composé,
     * interpolé, ou nommé autrement passe. Le seul mécanisme qui couvre la CLASSE reste
     * `src/lib/__tests__/dbSchema.noHardcodedSchema.test.ts` (scan par familles de préfixes).
     * Ne jamais présenter cette signature comme le gardien d'INV-003 : elle en est l'alarme
     * de proximité.
     *
     * `(?<![\w./])` écarte les accès de propriété (`cfg.web.host`) et les URLs
     * (`https://web.dev/x`), qui ne sont pas des références de schéma.
     */
    id: 'schema-dur',
    readmeToken: 'web.',
    label:
      'schéma DB en dur (INV-003) — `web.`/`mdv.` collé à une table casse l’AUTRE tenant en SILENCE : passer par vm()',
    kind: 'regex',
    re: /(?<![\w./])(?:web|mdv)\.[a-z_]\w*/i,
    /**
     * ⚠️ BORNÉE AU CODE NODE, ET C'EST UNE MESURE, PAS UNE PRUDENCE. Premier rejeu 22-7 :
     * **32 tirs, dont 32 dans `scripts/create_web_mv_*.sql` et 0 dans `src/`**. Ces
     * scripts tournent sous `psql` : `vm()` y est INATTEIGNABLE, le schéma en dur y est la
     * seule écriture possible. Exiger une décision consciente là où aucune alternative
     * n'existe est la définition du cri au loup — et c'est ce qui fait désactiver un
     * gardien. La faute d'INV-003 n'existe que là où `vm()` existe.
     */
    extensions: ['.ts', '.tsx', '.js', '.jsx', '.mjs'],
  },
  {
    id: 'nullish-bool',
    readmeToken: '?? true/false',
    label: 'défaut booléen implicite — permissif par accident ?',
    kind: 'ast',
  },
  {
    id: 'gate',
    readmeToken: 'gate',
    label: 'gate de composition/beta — sens unique : un gate n’ALLUME jamais',
    kind: 'ast',
  },
  {
    id: 'whitelist',
    readmeToken: 'whitelist',
    label: 'whitelist — deux whitelists désynchronisables échouent l’une bruyamment, l’autre en SILENCE',
    kind: 'regex',
    re: /whitelist/i,
  },
  {
    id: 'catch-defaut',
    readmeToken: 'catch-retournant-un-défaut',
    label: 'catch retournant une valeur par défaut — quelle est la valeur de repli, et pourquoi celle-là ?',
    kind: 'ast',
  },
]

/**
 * Tokens cités par `docs/invariants/README.md` §« Le rituel (rappel) ». Lus AU RUNTIME :
 * le README est la source, `LEXIQUE` en est l'implémentation, et le test les confronte.
 * Sans cette confrontation, les deux divergent en silence et le README redevient un
 * mensonge — cette fois validé par une CI verte.
 */
export function extractReadmeLexiqueTokens(registrySource: string): string[] {
  const phrase = 'lexique du coût-du-mensonge**'
  const i = registrySource.indexOf(phrase)
  if (i === -1) return []
  const after = registrySource.slice(i + phrase.length)
  const colon = after.indexOf(':')
  if (colon === -1) return []
  const rest = after.slice(colon + 1)
  const end = rest.indexOf(', etc.')
  const segment = end === -1 ? rest.split('\n')[0] : rest.slice(0, end)

  return segment
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const m = p.match(/^`(.+)`$/)
      return m ? m[1] : p
    })
}

/** §Barre d'admission du registre, verbatim — imprimée au blocage (AC5). */
export function extractAdmissionBar(registrySource: string): string {
  const lines = registrySource.split('\n')
  const start = lines.findIndex((l) => /^##\s+Barre d['’]admission/.test(l))
  if (start === -1) return ''
  const out: string[] = []
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i]) || /^---\s*$/.test(lines[i])) break
    out.push(lines[i])
  }
  return out.join('\n').trim()
}

// ── Parsing du patch ─────────────────────────────────────────────────────────

export interface PatchFile {
  path: string
  /** Numéros de ligne 1-based dans la POST-image. */
  addedLines: number[]
  addedText: string[]
  /** Lignes ajoutées ET retirées : une SUPPRESSION est un toucher. */
  touchedText: string[]
}

/**
 * Découpe un `git diff <base>...HEAD` en fichiers, avec les numéros de ligne post-image.
 * Un fichier supprimé (`+++ /dev/null`) est ignoré : il ne peut plus rien ajouter.
 *
 * ⚠️ LES HUNKS SONT CONSOMMÉS PAR LEURS COMPTEURS (`@@ -a,b +c,d @@`), jamais « au préfixe ».
 * Dans un hunk, une ligne est du CONTENU quel que soit ce qu'elle contient : une ligne
 * ajoutée dont le texte commence par `+++ `, `--- ` ou `@@ ` (fixture de patch, doc sur les
 * diffs, test de ce script…) serait sinon lue comme un EN-TÊTE. Conséquences, toutes deux
 * MUETTES : un fichier fantôme apparaît, et surtout les lignes suivantes du VRAI fichier
 * sont perdues ou renumérotées — donc plus jamais confrontées au lexique. Un gardien qui
 * rate en silence est pire que pas de gardien : il produit un vert qui ne prouve rien.
 */
export function parsePatchFiles(patch: string): PatchFile[] {
  const files: PatchFile[] = []
  let cur: PatchFile | null = null
  let newLine = 0
  let oldRemaining = 0
  let newRemaining = 0

  for (const raw of patch.split('\n')) {
    // ── Corps de hunk : piloté par les compteurs, pas par le préfixe des en-têtes.
    if (oldRemaining > 0 || newRemaining > 0) {
      if (raw.startsWith('+')) {
        cur?.addedLines.push(newLine)
        cur?.addedText.push(raw.slice(1))
        cur?.touchedText.push(raw.slice(1))
        newLine++
        newRemaining--
      } else if (raw.startsWith('-')) {
        cur?.touchedText.push(raw.slice(1))
        oldRemaining--
      } else if (raw.startsWith('\\')) {
        // « \ No newline at end of file » — ni une ligne source, ni un déplacement.
      } else {
        // Ligne de contexte (préfixe espace ; git émet parfois une ligne VIDE
        // pour une ligne de contexte vide) : elle consomme des deux côtés.
        newLine++
        if (oldRemaining > 0) oldRemaining--
        if (newRemaining > 0) newRemaining--
      }
      continue
    }

    // ── Hors hunk : en-têtes uniquement.
    if (raw.startsWith('diff --git ')) {
      cur = null
      continue
    }
    if (raw.startsWith('+++ ')) {
      const p = raw.slice(4).trim()
      if (p === '/dev/null') {
        cur = null
        continue
      }
      cur = { path: p.replace(/^b\//, ''), addedLines: [], addedText: [], touchedText: [] }
      files.push(cur)
      continue
    }
    if (raw.startsWith('--- ')) continue

    const hunk = raw.match(/^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/)
    if (hunk) {
      oldRemaining = hunk[1] === undefined ? 1 : Number(hunk[1])
      newLine = Number(hunk[2])
      newRemaining = hunk[3] === undefined ? 1 : Number(hunk[3])
      continue
    }
    // Tout le reste (`index …`, `new file mode`, `Binary files … differ`) est ignoré.
  }
  return files
}

// ── Détection ────────────────────────────────────────────────────────────────

export interface DiffedFile {
  path: string
  /** Contenu POST-image entier : l'AST exige une structure, pas des lignes isolées. */
  content: string
  addedLines: number[]
}

export interface Trigger {
  path: string
  line: number
  lexiqueId: string
  readmeToken: string
  label: string
  /** La ligne fautive, tronquée (diagnostic). */
  extrait: string
}

/**
 * Neutralise les portions en commentaire d'une ligne. Volontairement SIMPLE — c'est le
 * chemin de repli pour les formats SANS parseur ici (`.sql`, `.yml`, `.yaml`, et le
 * CONTENU des blocs de code d'un `.md`, dont on ne connaît pas le langage), avec ses
 * fragilités connues et acceptées (`deferred-work.md` §22-3 : un `//` dans un littéral
 * chaîne tronque la ligne ⇒ faux négatif MUET).
 *
 * ⚠️ Ce n'est PLUS le chemin des `.ts`/`.tsx` depuis 22-7 : eux passent par l'AST
 * (`maskCommentaires`), qui n'a aucune de ces fragilités. Les TROIS `stripComments`
 * textuels du repo (ici · `dbSchema.noHardcodedSchema.test.ts` · `epic19-guards.test.ts`)
 * restent NON fusionnés — refactor transverse, item `deferred-work.md`, pas cette story.
 */
export function stripComments(line: string): string {
  const t = line.trim()
  if (
    t.startsWith('*') ||
    t.startsWith('/*') ||
    t.startsWith('//') ||
    t.startsWith('<!--') ||
    t.startsWith('#') ||
    t.startsWith('--')
  ) {
    return ''
  }
  // `[^:]` protège les URLs (`https://…`), qui ne sont pas des commentaires.
  return line.replace(/(^|[^:])\/\/.*$/, '$1').replace(/\/\*.*?\*\//g, '')
}

/**
 * LIGNES DU FICHIER, PORTIONS EN COMMENTAIRE BLANCHIES (story 22-7, AC2).
 *
 * Trois régimes, par famille d'extension — le choix n'est pas cosmétique :
 *
 *   · `.ts`/`.tsx`/`.js`/`.jsx`/`.mjs` → **AST TypeScript**. L'ironie relevée en 22-4
 *     (`deferred-work.md` : « l'AST est déjà construit ») est soldée ici : les plages de
 *     commentaires sont EXACTES, donc un `//` dans un littéral chaîne ne blanchit plus
 *     rien — le faux négatif muet du strip textuel disparaît sur ce périmètre.
 *   · `.md` → **toute ligne hors bloc ```…``` est de la prose**, donc masquée. C'est le
 *     poste de bruit n°1 mesuré (trois commits bloquant sur une même ligne de doc, la phrase qui
 *     EXPLIQUE la règle). Un `.md` ne s'exécute pas : seul son code d'exemple peut mentir.
 *     ⚠️ Et DANS la fence, `stripComments` s'applique encore : un bloc ```bash est
 *     majoritairement des lignes `#`. Sans ce second passage, le §« Commandes clés » de
 *     la doc racine restait le dernier nid de bruit documentaire — mesuré : les 2 derniers
 *     extraits `doc` du rejeu 60-commits étaient deux commentaires shell de ce bloc.
 *   · le reste (`.sql`, `.yml`, `.yaml`) → `stripComments` textuel, fragilités acceptées.
 *
 * ⚠️ Le masque BLANCHIT, il ne SUPPRIME pas : les numéros de ligne doivent rester
 * alignés sur `addedLines`, qui vient du patch. Décaler ici renverrait des lignes fausses
 * au rapport — en silence.
 *
 * ⚠️ L'AST N'EST PAS INFAILLIBLE, et l'écrire ici est le prix d'entrée dans ce fichier.
 * Il supprime les fragilités du strip textuel (un `//` en littéral chaîne ne blanchit plus
 * rien), il n'en crée pas moins la sienne : quand une expression JSX `{x}` est suivie de
 * `// …` dans du TEXTE JSX, TypeScript classe la suite en *trailing comment* et le masque
 * efface du contenu réel. Zéro occurrence dans `src/` aujourd'hui (scan exhaustif 22-7) —
 * donc une régression LATENTE, pas un bug actif. « L'AST n'a aucune de ces fragilités »
 * serait faux ; c'est « il n'a pas CELLES du strip textuel » qui est vrai.
 */
export function maskCommentaires(relPath: string, content: string): string[] {
  const lines = content.split('\n')
  const ext = path.extname(relPath)

  if (['.ts', '.tsx', '.js', '.jsx', '.mjs'].includes(ext)) {
    const sf = ts.createSourceFile(relPath, content, ts.ScriptTarget.Latest, true)
    const ranges: ts.CommentRange[] = []
    const collect = (node: ts.Node): void => {
      // ⚠️ LES DEUX FAMILLES SONT NÉCESSAIRES, et c'est un piège mesuré (un test a mordu) :
      // `getLeadingCommentRanges` ignore un commentaire placé APRÈS du code sur la MÊME
      // ligne — pour TypeScript c'est un *trailing*. Avec le seul `leading`,
      // `const whitelist = 1 // 42P01` laissait encore tirer `42P01`, soit exactement le
      // bruit de fin de ligne que l'AC2 retire.
      const leading = ts.getLeadingCommentRanges(content, node.getFullStart())
      if (leading) ranges.push(...leading)
      const trailing = ts.getTrailingCommentRanges(content, node.getEnd())
      if (trailing) ranges.push(...trailing)
      for (const child of node.getChildren(sf)) collect(child)
    }
    collect(sf)

    const chars = content.split('')
    for (const r of ranges) {
      for (let i = r.pos; i < r.end && i < chars.length; i++) {
        if (chars[i] !== '\n') chars[i] = ' '
      }
    }
    return chars.join('').split('\n')
  }

  if (ext === '.md') {
    let dansCode = false
    return lines.map((l) => {
      if (/^\s*(```|~~~)/.test(l)) {
        dansCode = !dansCode
        return ''
      }
      return dansCode ? stripComments(l) : ''
    })
  }

  return lines.map(stripComments)
}

/**
 * `gate` sur un IDENTIFIANT, jamais en sous-chaîne : découpe camelCase / snake_case puis
 * exige un MOT complet. `gateTabs`/`isGated`/`GATE_TABS` ✓ · `aggregate`/`gateway`/
 * `mitigate`/`navigate`/`delegate` ✗. C'est ce découpage qui rend le gardien survivable.
 */
export function identifierIsGate(name: string): boolean {
  return name
    .split(/[_$]+|(?<=[a-z0-9])(?=[A-Z])/)
    .some((w) => /^gate(d|s|ing)?$/i.test(w))
}

/** Un `catch` dont le bloc retourne une valeur (sans descendre dans les fonctions imbriquées). */
function catchReturnsDefault(clause: ts.CatchClause): boolean {
  let found = false
  const walk = (n: ts.Node): void => {
    if (found) return
    if (
      ts.isFunctionDeclaration(n) ||
      ts.isFunctionExpression(n) ||
      ts.isArrowFunction(n) ||
      ts.isClassDeclaration(n)
    ) {
      return // un `return` d'une closure interne n'est pas le repli du catch
    }
    if (ts.isReturnStatement(n) && n.expression) {
      found = true
      return
    }
    ts.forEachChild(n, walk)
  }
  ts.forEachChild(clause.block, walk)
  return found
}

const LEXIQUE_BY_ID = new Map(LEXIQUE.map((e) => [e.id, e]))

function makeTrigger(file: DiffedFile, line: number, id: string): Trigger {
  const entry = LEXIQUE_BY_ID.get(id) as LexiqueEntry
  const extrait = (file.content.split('\n')[line - 1] ?? '').trim()
  return {
    path: file.path,
    line,
    lexiqueId: entry.id,
    readmeToken: entry.readmeToken,
    label: entry.label,
    extrait: extrait.length > 120 ? `${extrait.slice(0, 117)}…` : extrait,
  }
}

/**
 * Signatures `regex` — tous types de fichier, ligne AJOUTÉE par ligne ajoutée.
 *
 * ⚠️ Le sujet par DÉFAUT est la ligne MASQUÉE (22-7, AC2) : une signature ne voit la prose
 * que si elle porte `scanneCommentaires`. Le masque est calculé UNE FOIS par fichier — le
 * recalculer par ligne reparserait l'AST à chaque ligne ajoutée.
 */
function detectRegex(file: DiffedFile, masked: string[]): Trigger[] {
  const lines = file.content.split('\n')
  const ext = path.extname(file.path)
  const out: Trigger[] = []
  for (const n of file.addedLines) {
    const raw = lines[n - 1]
    if (raw === undefined) continue
    for (const entry of LEXIQUE) {
      if (entry.kind !== 'regex' || !entry.re) continue
      if (entry.extensions && !entry.extensions.includes(ext)) continue
      const subject = entry.scanneCommentaires ? raw : (masked[n - 1] ?? '')
      if (entry.re.test(subject)) out.push(makeTrigger(file, n, entry.id))
    }
  }
  return out
}

/**
 * Signatures `ast` — `.ts`/`.tsx` UNIQUEMENT.
 *
 * ⚠️ `ts.createSourceFile` sur du SQL ne THROW PAS : il rend un AST silencieusement absurde.
 * C'est un faux négatif MUET, la pire espèce ici — d'où le routage par extension en amont.
 *
 * Un nœud est retenu si sa PLAGE recoupe les lignes ajoutées (pas seulement sa ligne de
 * départ) : un `??` coupé par un retour à la ligne, ou un `catch` multi-lignes dont seul le
 * corps est ajouté, échapperait sinon à la détection — c'est précisément pour eux qu'on parse.
 *
 * ⚠️ LE MASQUE SERT ICI AUSSI, mais PAS pour filtrer — pour VISER. Une signature AST porte
 * sur une STRUCTURE (un `catch`, un `??`), qui reste du code même quand la première ligne
 * ajoutée de sa plage est un commentaire interne. Sans arbitrage, le rapport pointait la
 * prose : mesuré sur `fa6afcbb`, un `catch-defaut` légitime était affiché à la ligne
 * `// Story 14-11 (AC2) — module natif …`. L'auteur allait alors chercher l'invariant à la
 * mauvaise ligne. On préfère donc la première ligne ajoutée qui porte du CODE, et on ne
 * retombe sur la première ligne ajoutée que si la plage n'en contient aucune.
 */
function detectAst(file: DiffedFile, masked: string[]): Trigger[] {
  const added = new Set(file.addedLines)
  if (!added.size) return []

  const sf = ts.createSourceFile(file.path, file.content, ts.ScriptTarget.Latest, true)
  const out: Trigger[] = []
  const vus = new Set<string>()
  const lineOf = (pos: number) => sf.getLineAndCharacterOfPosition(pos).line + 1

  const overlap = (node: ts.Node): number | null => {
    const from = lineOf(node.getStart(sf))
    const to = lineOf(node.getEnd())
    let repli: number | null = null
    for (let l = from; l <= to; l++) {
      if (!added.has(l)) continue
      if (repli === null) repli = l
      if ((masked[l - 1] ?? '').trim()) return l
    }
    return repli
  }

  /**
   * ⚠️ DÉDUPLICATION (path, ligne, signature). Deux identifiants `gate` sur la MÊME ligne
   * (un import `{ gateTabs, gateOptions }`) produisaient deux fois le même extrait : du
   * volume de rapport sans information, sur un gardien dont le procès est justement le
   * volume. La déduplication ne masque rien — les deux entrées étaient rigoureusement
   * identiques, extrait compris.
   */
  const pousser = (line: number, id: string): void => {
    const cle = `${line}:${id}`
    if (vus.has(cle)) return
    vus.add(cle)
    out.push(makeTrigger(file, line, id))
  }

  const visit = (node: ts.Node): void => {
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken &&
      (node.right.kind === ts.SyntaxKind.TrueKeyword || node.right.kind === ts.SyntaxKind.FalseKeyword)
    ) {
      const l = overlap(node)
      if (l !== null) pousser(l, 'nullish-bool')
    }
    if (ts.isCatchClause(node) && catchReturnsDefault(node)) {
      const l = overlap(node)
      if (l !== null) pousser(l, 'catch-defaut')
    }
    if (ts.isIdentifier(node) && identifierIsGate(node.text)) {
      const l = overlap(node)
      if (l !== null) pousser(l, 'gate')
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return out
}

/** Fonction PURE : aucun accès disque, aucun git, aucune horloge. */
export function detectTriggers(files: DiffedFile[]): Trigger[] {
  const out: Trigger[] = []
  for (const file of files) {
    const ext = path.extname(file.path)
    if (!TRIGGER_EXTENSIONS.includes(ext)) continue
    // Le masque est calculé UNE FOIS par fichier et partagé par les deux détecteurs :
    // il reparse l'AST, le refaire par détecteur doublait le coût de chaque rejeu.
    const masked = maskCommentaires(file.path, file.content)
    out.push(...detectRegex(file, masked))
    if (ext === '.ts' || ext === '.tsx') out.push(...detectAst(file, masked))
  }
  return out
}

// ── `inv-none: <raison>` ─────────────────────────────────────────────────────

export interface InvNone {
  reasons: string[]
  errors: string[]
}

/**
 * Acquittements `inv-none:` d'un texte (messages de commit + corps de PR).
 * La RAISON EST OBLIGATOIRE (convention 22-1) : un marqueur nu ne libère rien et produit
 * une erreur EXPLICITE — un silence donnerait l'illusion d'avoir acquitté.
 *
 * ⚠️ Aucune autre forme d'échappement n'est reconnue : ni `--skip`, ni `SKIP_INVARIANTS=1`,
 * ni `[skip triggers]`. Il n'y a pas de skip global sur ce régime (AC2, commun à 22-2).
 */
export function extractInvNone(text: string): InvNone {
  const reasons: string[] = []
  const errors: string[] = []
  for (const m of text.matchAll(/inv-none:[ \t]*(.*)$/gm)) {
    const raison = m[1].trim()
    if (raison) reasons.push(raison)
    else if (!errors.includes(INV_NONE_MISSING_REASON)) errors.push(INV_NONE_MISSING_REASON)
  }
  return { reasons, errors }
}

// ── La règle du rituel (AC2, AC5) ────────────────────────────────────────────

export interface EvaluateTriggersInput {
  /** Fichiers du diff (post-image + lignes ajoutées), déjà filtrés des exclusions. */
  addedByFile: DiffedFile[]
  /** Le diff touche-t-il une ligne sous `docs/invariants/` ? */
  registryTouched: boolean
  /** Le diff touche-t-il un commentaire `INV-xxx` (point-of-bite) ? */
  invCommentTouched: boolean
  invNoneReasons: InvNone
}

export interface TriggerResult {
  errors: string[]
  triggers: Trigger[]
  releases: Release[]
}

/** Fonction PURE : aucun accès disque, aucun git, aucune horloge (contrainte 22-2). */
export function evaluateTriggers(input: EvaluateTriggersInput): TriggerResult {
  const triggers = detectTriggers(input.addedByFile)
  const errors: string[] = []
  const releases: Release[] = []

  // Aucune signature ⇒ le gardien est INVISIBLE (9 fois sur 10). Un `inv-none:` malformé
  // sur un diff sans signature n'a rien à libérer : le signaler bloquerait pour du bruit.
  if (!triggers.length) return { errors, triggers, releases }

  // Acquittement par le diff lui-même : rien à tracer, la décision est DANS le code.
  if (input.registryTouched || input.invCommentTouched) return { errors, triggers, releases }

  errors.push(...input.invNoneReasons.errors)

  if (input.invNoneReasons.reasons.length && !errors.length) {
    for (const raison of input.invNoneReasons.reasons) {
      releases.push({ marker: 'inv-none', detail: raison })
    }
    return { errors, triggers, releases }
  }

  for (const t of triggers) {
    errors.push(`${t.path}:${t.line} — « ${t.readmeToken} » : ${t.label}\n      > ${t.extrait}`)
  }
  return { errors, triggers, releases }
}

/**
 * Message d'échec = LA BARRE D'ADMISSION, pas un reproche. La barre est lue au runtime dans
 * `docs/invariants/README.md` (source unique) : la recopier ici la ferait diverger — soit
 * exactement le mensonge documentaire que l'Epic 22 tue.
 */
export function formatFailure(errors: string[], admissionBar: string): string {
  return [
    FAILURE_HEADER,
    ...errors.map((e) => `  · ${e}`),
    '',
    'Deux acquittements, et deux seulement :',
    `  1. toucher la ligne de registre INV-xxx (${REGISTRY_PATH}) ou son commentaire au point-of-bite ;`,
    '  2. porter « inv-none: <raison> » dans un message de commit ou le corps de la PR.',
    '',
    INV_NONE_EXPECTED,
    '',
    `── BARRE D'ADMISSION (verbatim, ${REGISTRY_PATH}) ──`,
    admissionBar,
    '────────────────────────────────────────────────────────────────────',
  ].join('\n')
}

// ── Exécution ────────────────────────────────────────────────────────────────

function git(args: string[]): string {
  return execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
}

/**
 * POST-IMAGE du fichier, lue À HEAD — jamais dans l'arbre de travail.
 *
 * ⚠️ Les numéros de ligne de `addedLines` viennent du patch `<base>...HEAD` : ils
 * n'indexent la bonne ligne que dans le contenu À HEAD. Lire l'arbre de travail
 * (qui porte les modifications non commitées en local) décalerait les lignes en
 * SILENCE — donc signalerait des lignes qui n'ont pas été ajoutées, et en manquerait
 * qui l'ont été. En CI le checkout vaut HEAD et les deux coïncident : le bug ne se
 * serait manifesté qu'en local, c'est-à-dire là où on décide de faire confiance au vert.
 *
 * `null` = le chemin n'existe pas à HEAD (rien à confronter).
 */
function fileAtHead(relPath: string): string | null {
  try {
    return git(['show', `HEAD:${relPath}`])
  } catch {
    return null
  }
}

/** Corps de PR (GitHub Actions), s'il est disponible. */
function prBody(): string {
  const eventPath = process.env.GITHUB_EVENT_PATH
  if (!eventPath || !fs.existsSync(eventPath)) return ''
  try {
    const event = JSON.parse(fs.readFileSync(eventPath, 'utf8'))
    return typeof event?.pull_request?.body === 'string' ? event.pull_request.body : ''
  } catch {
    return ''
  }
}

/** Sortie en mode dégradé HONNÊTE — exit 0, et JAMAIS la chaîne de succès verbatim. */
function degraded(base: string, source: string, why: string): never {
  console.log(DEGRADED_PREFIX_RITUEL)
  console.log(
    `  Base de diff « ${base} » (${source}) : ${why} — aucune ligne ajoutée n'a été confrontée ` +
      `au lexique du coût-du-mensonge. Les hard blocks de check-anchors.ts, eux, ont bien tourné.`
  )
  process.exit(0)
}

function main(): void {
  const argIndex = process.argv.indexOf('--base')
  const argBase = argIndex !== -1 ? process.argv[argIndex + 1] : undefined
  const { base, source } = resolveDiffBase({ argBase, env: process.env })

  const registryAbs = path.join(REPO_ROOT, REGISTRY_PATH)
  if (!fs.existsSync(registryAbs)) {
    console.error(`✖ Registre introuvable : ${REGISTRY_PATH}`)
    process.exit(1)
  }

  try {
    git(['rev-parse', '--verify', base])
  } catch {
    degraded(base, source, 'ref introuvable')
  }

  let patch: string
  let commitMessages: string
  try {
    patch = git(['diff', `${base}...HEAD`])
    commitMessages = git(['log', '--format=%B', `${base}..HEAD`])
  } catch {
    degraded(base, source, 'aucun ancêtre commun avec HEAD (clone shallow ?)')
  }

  const patchFiles = parsePatchFiles(patch)
  const registryTouched = patchFiles.some((f) => f.path.startsWith('docs/invariants/'))

  const scannable = patchFiles.filter((f) => !isExcluded(f.path) && !isOutOfRitualScope(f.path))
  const invCommentTouched = scannable.some((f) => f.touchedText.some((t) => /INV-\d{3}/.test(t)))

  const addedByFile: DiffedFile[] = scannable
    .filter((f) => TRIGGER_EXTENSIONS.includes(path.extname(f.path)))
    .map((f) => ({ path: f.path, content: fileAtHead(f.path), addedLines: f.addedLines }))
    .filter((f): f is DiffedFile => f.content !== null)

  const result = evaluateTriggers({
    addedByFile,
    registryTouched,
    invCommentTouched,
    invNoneReasons: extractInvNone(`${commitMessages}\n${prBody()}`),
  })

  const trace = formatTraceRetro(result.releases)
  if (trace) console.log(trace)

  if (result.errors.length) {
    console.error(formatFailure(result.errors, extractAdmissionBar(fs.readFileSync(registryAbs, 'utf8'))))
    process.exit(1)
  }

  console.log(
    `Rituel vérifié sur ${addedByFile.length} fichier(s) du diff (base ${base}, ${source}) : ` +
      `${result.triggers.length} signature(s) du lexique, décision consciente présente. ` +
      `⚠️ Le lexique est un filet à mailles connues, pas un oracle.`
  )
}

// Garde d'entrée directe : `main()` ne tourne que sous
// `npx tsx scripts/check-invariant-triggers.ts`, jamais à l'import (tests).
if (process.argv[1] && /check-invariant-triggers\.ts$/.test(process.argv[1])) main()
