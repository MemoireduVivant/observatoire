// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-1-surfaces` (BAS-1) — **GARDE STATIQUE du câblage preview.**
 *
 * ## Le mode d'échec, écrit une fois pour ne plus le redécouvrir
 *
 * Une surface publique ajoutée demain qui appelle `getAdminConfigCached()` **ne casse rien** :
 * la page s'affiche, les tests passent, le lint passe, le build passe. Elle sert simplement la
 * configuration de la base à un visiteur qui en demandait une autre, et le curseur est mort
 * dans la démonstration commerciale. TypeScript ne peut rien voir : les deux fonctions ont la
 * même signature et le même type de retour — c'est tout le problème.
 *
 * ⇒ Même famille que `perimetreRegnesCablage.test.ts` et `especeComptable.test.ts` : garde
 * statique, valve nommée, contrôle anti-vide.
 *
 * ## Trois rideaux, parce qu'une seule porte ne suffit pas
 *
 * 1. **AC5** — aucun appel hors de la porte unique `getAdminConfigForRequest()`.
 * 2. **AC5bis** — `getAdminConfig` n'est PAS la seule porte : **neuf** résolveurs lisent
 *    `admin_config` par leur propre SQL, et **aucun** ne contient la chaîne
 *    `getAdminConfigCached()`. Le rideau 1 ne les verra jamais. Chacun doit être **classé**.
 * 3. **AC5ter** — quatre de ces résolveurs portent un cache **module-level à TTL**, partagé
 *    par tous les visiteurs du process : un `unstable_cache` sans le nom, que la garde AC3 de
 *    BAS-0 n'inspecte pas. Y faire entrer un preview sert la configuration d'un visiteur à
 *    tous les autres pendant 30 secondes, **garde AC3 au vert**.
 *
 * ⚠️ **Le découpage de commentaires est OBLIGATOIRE ici** (module partagé `@/test/stripComments`,
 * jamais une copie) : `getAdminConfig(` apparaît **neuf fois en commentaire** dans ce dépôt.
 * Sans lui, cette garde serait rouge dès sa première exécution, donc contournée par des valves
 * posées par lassitude, donc morte.
 *
 * Valve : `preview-cablage-exempt: <raison>`, **sur la ligne de l'appel**, jamais en tête de
 * fichier — une valve de fichier exempterait aussi les appels ajoutés demain.
 */
import { vi, describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

// ⚠️ **Ce fichier était une analyse statique PURE** (aucun import de `src/lib` hors
// `stripComments`). Les deux tests de cohérence de BAS-5 ci-dessous ont besoin des DEUX
// structures réelles, et `CLES_JAMAIS_PREVISUALISABLES` vit dans `adminConfigEffective.ts`, dont
// la fermeture transitive atteint `src/lib/db.ts` — lequel fait `new Pool(…)` **au chargement du
// module**. D'où ces deux mocks (idiome du dépôt). ⛔ Ne PAS recopier la liste pour éviter
// l'import : ce serait la quatrième liste du dépôt sur le sujet, et la première à diverger.
// `adminSchemas.ts` est pur (zod seul), il s'importe sans précaution.
vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => Promise<unknown>) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}))

import { previewAdminConfigSchema } from '@/lib/adminSchemas'
import { CLES_JAMAIS_PREVISUALISABLES } from '@/lib/adminConfigEffective'

const RACINE = path.join(__dirname, '..', '..')
const APP = path.join(RACINE, 'app')
const VALVE = /preview-cablage-exempt:/
const PORTE = 'getAdminConfigForRequest'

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

const lire = (rel: string) => fs.readFileSync(path.join(RACINE, rel), 'utf8')

// ─── AC5 — la porte unique ───────────────────────────────────────────────────

/**
 * Un APPEL des deux fonctions d'origine, jamais un import ni une mention.
 *
 * ⚠️ `\s*\(\s*\)` (parenthèses vides) : `getAdminConfigForRequest()` ne matche pas
 * `getAdminConfig(` — le mot continue. Vérifié par le contrôle anti-tautologie ci-dessous.
 */
const APPEL = /\bgetAdminConfig(?:Cached)?\s*\(\s*\)/

interface CallSite {
  fichier: string
  ligne: number
  texte: string
}

/**
 * Les appels, détectés sur la source **strippée** (sinon 9 faux positifs en commentaire),
 * mais dont la valve est lue sur la ligne **brute** — `stripComments` préserve les sauts de
 * ligne à l'identique, donc les deux vues ont le même numérotage. Un décalage ferait accuser
 * un innocent.
 */
function callSites(): CallSite[] {
  const out: CallSite[] = []
  for (const f of fichiersTs(RACINE)) {
    const brut = fs.readFileSync(f, 'utf8').split('\n')
    stripComments(brut.join('\n'))
      .split('\n')
      .forEach((l, i) => {
        if (APPEL.test(l)) {
          out.push({ fichier: path.relative(RACINE, f), ligne: i + 1, texte: brut[i] })
        }
      })
  }
  return out
}

describe('BAS-1 / AC5 — toute surface publique lit la config par la PORTE UNIQUE', () => {
  it('aucun appel de `src/**` hors porte unique, sauf valve explicite', () => {
    const fautifs = callSites()
      .filter((cs) => !VALVE.test(cs.texte))
      .map((cs) => `${cs.fichier}:${cs.ligne}  ${cs.texte.trim()}`)
    expect(
      fautifs,
      'Ces surfaces lisent la configuration SANS voir le preview du visiteur :\n  ' +
        fautifs.join('\n  ') +
        `\n→ remplacer par \`${PORTE}()\` (@/lib/adminConfigEffective), ou poser la valve ` +
        '`preview-cablage-exempt: <raison>` SUR LA LIGNE de l’appel.\n' +
        '⚠️ Échec MUET si on l’ignore : la page s’affiche, et le réglage du visiteur ne bouge pas.'
    ).toEqual([])
  })

  it('la garde voit bien des call-sites (sinon elle passerait à vide)', () => {
    // ⚠️ On compte les occurrences SCANNÉES (valves comprises), jamais les violations :
    // une assertion sur les violations serait rouge par construction une fois l'AC2 satisfaite.
    expect(callSites().length).toBeGreaterThanOrEqual(5)
  })

  it('⚠️ contrôle anti-tautologie : le motif reconnaît la faute et épargne la porte', () => {
    expect(APPEL.test('const c = await getAdminConfigCached()')).toBe(true)
    expect(APPEL.test('const c = await getAdminConfig()')).toBe(true)
    // La porte elle-même ne doit JAMAIS matcher, sinon les 19 fichiers câblés seraient
    // 19 violations et la garde serait désarmée le jour de sa naissance.
    expect(APPEL.test('const c = await getAdminConfigForRequest()')).toBe(false)
    // Un import n'est pas un appel.
    expect(APPEL.test("import { getAdminConfigCached } from '@/lib/adminConfig'")).toBe(false)
  })

  it('les valves posées portent toutes une RAISON écrite', () => {
    // Une valve sans raison est un `// eslint-disable` : elle traverse les revues sans qu'on
    // sache ce qu'elle protège.
    const sansRaison = callSites()
      .filter((cs) => VALVE.test(cs.texte))
      .filter((cs) => (cs.texte.split('preview-cablage-exempt:')[1] ?? '').trim().length < 15)
      .map((cs) => `${cs.fichier}:${cs.ligne}`)
    expect(sansRaison, `Valves sans raison :\n  ${sansRaison.join('\n  ')}`).toEqual([])
  })
})

// ─── AC6 — l'écran admin ne consomme JAMAIS de preview ────────────────────────

/**
 * Les 5 fichiers admin connus au 2026-09-03 — gardés **nommément** pour que le contrôle
 * anti-vide « ils portent bien leur valve » ait une cible stable.
 *
 * ⛔ **Mais la garde d'AC6, elle, est AUTO-DÉCOUVRANTE — correctif de revue adverse du
 * 2026-09-03.** La version d'origine bornait AC6 à cette liste, alors que la garde beta, vingt
 * lignes plus bas, écrit la doctrine inverse : « ⚠️ **Découverte, jamais une liste en dur.**
 * Une liste figée serait verte sur exactement le cas qui compte. » La même phrase s'applique
 * ici mot pour mot : un 6ᵉ écran `/admin/*` créé demain et important la porte passait **AC5**
 * (usage légitime de la porte) **et AC6** (absent de la liste).
 *
 * L'impact est nul AUJOURD'HUI — `porterPreview` ne tourne jamais sur la branche admin, qui
 * efface le header. C'est précisément le raisonnement que **BAS-3 invalidera** en
 * court-circuitant `authMiddleware` : le trou s'ouvre à l'instant où il compte.
 */
const FICHIERS_ADMIN = [
  'app/admin/layout.tsx',
  'app/admin/page.tsx',
  'app/admin/login/page.tsx',
  'app/admin/analytics/page.tsx',
  'app/api/admin/config/route.ts',
]

/** TOUT fichier d'un écran admin, découvert et non listé. */
function fichiersAdminDecouverts(): string[] {
  return fichiersTs(APP)
    .map((f) => path.relative(RACINE, f))
    .filter((rel) => rel.startsWith('app/admin') || rel.startsWith('app/api/admin'))
}

describe('BAS-1 / AC6 — ⛔ aucun écran admin ne lit un preview', () => {
  it('AUCUN écran admin du dépôt n’importe la porte — y compris un NEUF', () => {
    const fautifs = fichiersAdminDecouverts().filter((rel) => stripComments(lire(rel)).includes(PORTE))
    expect(
      fautifs,
      'Écrans admin qui consomment un preview :\n  ' +
        fautifs.join('\n  ') +
        '\n→ l’admin lit la config RÉELLE de la base (`getAdminConfigCached()` + valve). Un ' +
        'admin qui lirait son propre preview afficherait les réglages choisis comme s’ils ' +
        'étaient ENREGISTRÉS — le mensonge exact que le bandeau d’aveu de BAS-4 doit éviter.'
    ).toEqual([])
  })

  it('la garde admin voit bien des fichiers (anti-vide)', () => {
    expect(fichiersAdminDecouverts().length).toBeGreaterThanOrEqual(FICHIERS_ADMIN.length)
  })

  it('les 5 fichiers admin connus n’importent PAS la porte', () => {
    // Décision 5 de BAS-0, lue à l'envers : le visiteur manipule l'admin RÉEL, donc l'admin
    // doit lui montrer l'état RÉEL. Un admin qui lirait son propre preview afficherait les
    // réglages choisis comme s'ils étaient enregistrés — le mensonge exact que le bandeau
    // d'aveu de BAS-4 existe pour éviter.
    const fautifs = FICHIERS_ADMIN.filter((rel) => stripComments(lire(rel)).includes(PORTE))
    expect(fautifs, `Écrans admin qui consomment un preview :\n  ${fautifs.join('\n  ')}`).toEqual([])
  })

  it('⚠️ la garde porte sur l’import DIRECT, jamais sur la fermeture transitive', () => {
    // `/admin/especes/fiche` importe `getInventaireStatuts` depuis `statutsConfigServer.ts`,
    // le module même que T7 câble. Une garde écrite sur la fermeture serait ROUGE À TORT, et
    // la « correction » serait de décâbler un module public. On fige donc la propriété.
    const admin = stripComments(lire('app/admin/especes/fiche/page.tsx'))
    expect(admin).toContain('statutsConfigServer')
    expect(stripComments(lire('lib/statutsConfigServer.ts'))).toContain(PORTE)
  })

  it('les 5 fichiers admin portent bien leur valve (sinon l’AC5 les compterait fautifs)', () => {
    const sansValve = FICHIERS_ADMIN.filter((rel) => !VALVE.test(lire(rel)))
    expect(sansValve).toEqual([])
  })
})

// ─── AC3 / AC14 — les deux call-sites historiques ─────────────────────────────

const PAGES_HISTORIQUES = ['app/territoires/page.tsx', 'app/territoire/[type]/[code]/page.tsx']

describe('BAS-1 / AC3 — les 2 call-sites historiques sont MIGRÉS', () => {
  it.each(PAGES_HISTORIQUES)('%s lit le header, plus `searchParams.preview`', (rel) => {
    const code = stripComments(lire(rel))
    expect(code).toContain(PORTE)
    // Les trois traces de l'ancien chemin. Les laisser donnerait DEUX portes : une gatée,
    // une non gatée sur la même page — le verrou de l'AC4 aurait une fenêtre à côté.
    expect(code).not.toContain('parsePreviewParam')
    expect(code).not.toContain('DEFAULT_ADMIN_CONFIG')
    expect(code).not.toMatch(/searchParams[\s\S]{0,40}preview/)
  })

  it('AC14 — le retrait est ÉNONCÉ, pas subi : sans le flag, ces pages n’ont plus de preview', () => {
    // Ces deux pages avaient un preview admin qui marchait sur toute instance. Il ne marche
    // plus sans `SANDBOX_ADMIN_ENABLED`. C'est délibéré (arbitrage A : 0 producteur de liens
    // mesuré), et c'est écrit ici pour qu'une revue future ne le lise pas comme une régression.
    const mw = stripComments(lire('proxy.ts'))
    expect(mw).toContain('isSandboxAdminEnabled()')
    // Le gate est DANS `porterPreview`, après l'effacement — jamais avant (cf. AC4).
    //
    // ⛔ **Les quatre assertions de présence ci-dessous ne sont PAS de la ceinture-bretelles.**
    // Correctif de revue adverse du 2026-09-03 : la version d'origine comparait directement
    // deux `indexOf`, et `String.indexOf` rend **-1** quand la chaîne est absente. Supprimer
    // `requestHeaders.delete(PREVIEW_HEADER)` — c'est-à-dire commettre exactement la faute que
    // le commentaire ⛔ du middleware décrit comme rouvrant la faille de BAS-0 — donnait
    // `-1 < 200`, donc **vrai**, donc test VERT. La garde présentée comme le verrou de l'AC4
    // ne verrouillait rien dans le seul sens dangereux. Idem si `const authMiddleware` est
    // renommé : la borne de `slice` devient -1 et le corps inspecté n'a plus de rapport.
    const debut = mw.indexOf('function porterPreview')
    const fin = mw.indexOf('const authMiddleware')
    expect(debut, 'borne de découpe introuvable : la garde inspecterait autre chose').toBeGreaterThanOrEqual(0)
    expect(fin, 'borne de découpe introuvable : la garde inspecterait autre chose').toBeGreaterThan(debut)
    const corps = mw.slice(debut, fin)
    const iDelete = corps.indexOf('delete(PREVIEW_HEADER)')
    const iGate = corps.indexOf('isSandboxAdminEnabled()')
    expect(iDelete, "l'effacement INCONDITIONNEL du header forgé a disparu de `porterPreview`").toBeGreaterThanOrEqual(0)
    expect(iGate, 'le gate `SANDBOX_ADMIN_ENABLED` a disparu de `porterPreview`').toBeGreaterThanOrEqual(0)
    expect(iDelete).toBeLessThan(iGate)
  })

  it('⚠️ contrôle anti-tautologie : la garde d’ordre rougit sur les DEUX suppressions', () => {
    // Rejoue les deux mutations sur des silhouettes, pour prouver que les assertions
    // ci-dessus mordent — et pas seulement qu'elles sont vertes sur le code actuel.
    const ordre = (corps: string) => {
      const d = corps.indexOf('delete(PREVIEW_HEADER)')
      const g = corps.indexOf('isSandboxAdminEnabled()')
      return d >= 0 && g >= 0 && d < g
    }
    expect(ordre('a delete(PREVIEW_HEADER) b isSandboxAdminEnabled() c')).toBe(true)
    // Mutation 1 — l'effacement supprimé : c'est ELLE que l'ancienne garde laissait passer.
    expect(ordre('a b isSandboxAdminEnabled() c')).toBe(false)
    // Mutation 2 — le gate déplacé AVANT l'effacement (la faute que l'AC4 nomme).
    expect(ordre('a isSandboxAdminEnabled() b delete(PREVIEW_HEADER) c')).toBe(false)
  })
})

// ─── AC5bis — les résolveurs à SQL propre ────────────────────────────────────

/**
 * ⛔ **Le second rideau, et c'est lui qui ferme le trou trouvé en revue adverse.**
 *
 * Chaque clé lue par un SQL propre doit être classée ici. Trois verdicts seulement :
 *  - `hors-schema`  : la clé n'est pas dans `previewAdminConfigSchema` ⇒ rien à câbler ;
 *  - `retiree`      : elle y est, mais l'aiguillage la retire EXPRÈS (`site_access`) ;
 *  - `traite`       : elle est prévisualisable ET son résolveur a été traité.
 *
 * Un 10ᵉ résolveur ajouté demain force un classement, sinon ce test rougit. Sans lui, l'AC2
 * et l'AC5 sont toutes deux satisfaisables **tout en livrant un bac à sable partiellement
 * inerte** — Zod vert, page normale, curseur mort.
 */
const CLASSEMENT: Record<string, { verdict: 'hors-schema' | 'retiree' | 'traite'; note: string }> = {
  // ⚠️ Découvert PAR CETTE GARDE, pas par l'inventaire de la story, qui en comptait neuf.
  // C'est précisément ce qu'elle existe pour faire : `getAdminAuthHash` /
  // `getAdminAuthUpdatedAt` lisent `admin_config` par leur propre SQL, sans jamais nommer
  // `getAdminConfig`. La clé est exclue du schéma preview DÉLIBÉRÉMENT (un `?preview=` ne
  // doit évidemment jamais toucher au hash du mot de passe admin) — et `getAdminConfig`
  // la supprime en plus de sa sortie (`delete merged['admin_auth']`).
  admin_auth: { verdict: 'hors-schema', note: 'hash du mot de passe admin — exclu du schéma preview, et supprimé de la sortie de getAdminConfig' },
  // Story `backlog-admin-04a` (2026-10-02) — anciennement `hors-schema`.
  app_mode: { verdict: 'traite', note: '`getAppMode(apercu?)` : valeur prévisualisée EN ARGUMENT, tirée de `getMondesPrevisualises()` par la racine et les 5 pages gardées ; jamais dans le cache de module' },
  default_world: { verdict: 'traite', note: '`getDefaultWorld(apercu?)` : même patron, la 307 de `/` lit le monde prévisualisé' },
  // Story `backlog-admin-04b` (2026-10-04, décision du 2026-10-02) — anciennement `hors-schema`.
  // Story `backlog-embed-sites-autorises` (D5) — REFUS : un lien ne doit jamais élargir le cadrage
  // des pages `/embed/*`. Absente de `previewAdminConfigSchema`, lue par le middleware.
  embed_config: { verdict: 'hors-schema', note: 'sites autorisés à encadrer /embed/* : un lien ne doit jamais élargir le cadrage (clickjacking) ; rien à prévisualiser, le cadrage se joue chez le site parent' },
  // Story `backlog-zones-vides-1-reglage` (AC3) — REFUS pour l'instant : aucune surface ne la lit avant
  // la story `backlog-zones-vides-2-communes`, qui tranchera (le cache des géométries de l'accueil
  // devra alors séparer les deux modes). Prévisualisable aujourd'hui, elle le serait SANS EFFET.
  zones_affichees: { verdict: 'hors-schema', note: '`getZonesAffichees()` : aucune surface ne la lit avant la story zones-vides-2 ; prévisualisable aujourd’hui, elle le serait sans effet' },
  perimetre_regnes: { verdict: 'traite', note: '`getPerimetreRegnes(apercu?)` : valeur prévisualisée EN ARGUMENT, tirée de `getPerimetrePrevisualise()` par chaque route et chaque service qui filtre (rideau de `perimetreRegnesCablage.test.ts`) ; jamais dans le cache de module' },
  seuil_emprise: { verdict: 'traite', note: '`getSeuilEmprise(apercu?)` : valeur prévisualisée EN ARGUMENT, tirée de `getSeuilEmprisePrevisualise()` par la page d’accueil et par `filtreAccueilDeRequete` (routes de l’accueil, `?accueil=1` seulement) ; jamais dans le cache de module' },
  // ⛔ **REFUS, pas report** (BAS-5, D2) — deux raisons INDÉPENDANTES, chacune suffisante.
  // (1) Un lien ne doit pas pouvoir allumer la mesure d'audience : `analytics_events` n'a AUCUNE
  //     purge et `POST /api/track` AUCUNE limite de débit — `docs/runbooks/12-prerequis-sql-par-objet.md` qualifie la combinaison de
  //     « seul mode de panne du lot qui soit IRRÉVERSIBLE sans intervention manuelle en base ».
  //     Ce qui la rend tenable est EXACTEMENT que l'admin doit l'avoir activée ; un paramètre
  //     d'URL qui l'active retire ce garde-fou, sur une instance dont l'adresse est distribuée.
  // (2) Et c'est elle qui clôt le débat : la clé serait prévisualisable **ET SANS EFFET**. Le
  //     gate autoritatif des écritures est SERVEUR — `POST /api/track` appelle
  //     `getAnalyticsEnabled()` (SQL propre, cache module-level à TTL) et répond 204 sans rien
  //     écrire quand c'est faux. Le `enabled` descendu au client ne fait que court-circuiter
  //     l'émission : un preview ferait donc émettre des beacons tous jetés. L'AC12 de BAS-1
  //     interdit cette classe de cas (« une clé prévisualisable sans effet »).
  // ⛔ Ne pas « réparer » en câblant `getAnalyticsEnabled` sur le preview : ce serait résoudre la
  // raison 2 en réalisant la raison 1.
  analytics_config: { verdict: 'hors-schema', note: 'un lien ne doit pas pouvoir allumer la mesure d’audience — ET la clé serait prévisualisable SANS EFFET (le gate autoritatif des écritures est serveur : getAnalyticsEnabled)' },
  enrichment_config: { verdict: 'hors-schema', note: 'licence des photos, hors périmètre preview' },
  // ⛔ **REFUS argumenté** (BAS-5, D2) — la clé est **coupée en deux**, et une seule moitié
  // passerait par la porte : `optin_interactivite_masque` est lu par la porte
  // (`taxon/[rang]/[id]/page.tsx`) mais ne fait que **masquer un bouton** ;
  // `donnees_volumineuses_threshold` est lu par `getDonneesVolumineusesThreshold()`
  // (`adminConfig.ts`), **son propre SQL**, depuis 3 call-sites API que le preview n'atteint
  // pas. L'ajouter livrerait une clé à moitié morte, pour une valeur de démonstration nulle :
  // un nombre et un bouton caché. Le câblage de la seconde moitié coûterait un résolveur ; il
  // n'achèterait rien de démontrable.
  fiche_config: { verdict: 'hors-schema', note: 'clé COUPÉE EN DEUX : `optin_interactivite_masque` (masque un bouton) via la porte, `donnees_volumineuses_threshold` via getDonneesVolumineusesThreshold (SQL propre, 3 call-sites) — une moitié morte pour une valeur de démonstration nulle' },
  site_access: { verdict: 'retiree', note: 'RETIRÉE À L’AIGUILLAGE (CLES_JAMAIS_PREVISUALISABLES) : un preview ne doit pas pouvoir ouvrir un site protégé' },
  beta_features: { verdict: 'traite', note: 'AC12 — `resolveBetaFeatures(rawOverride?)`, alimenté par les 4 pages, cascade BETA_* par-dessus' },
  features: { verdict: 'traite', note: 'AC13 — `adminConfig.features` descend en prop ; `features.default_year_start` des fiches se lit dans la même configuration effective (`normaliserAnneeDebut`, backlog-admin-03)' },
}

/** Une lecture `SELECT … FROM admin_config WHERE key = $1` et la clé qu'elle demande. */
function lecturesSqlPropres(): { fichier: string; ligne: number; cle: string }[] {
  const out: { fichier: string; ligne: number; cle: string }[] = []
  for (const f of fichiersTs(RACINE)) {
    const brut = fs.readFileSync(f, 'utf8')
    const code = stripComments(brut)
    const lignes = code.split('\n')
    // ⚠️ Les lignes BRUTES servent UNIQUEMENT à lire la valve : `stripComments` a évidemment
    // effacé les commentaires, donc la chercher dans `lignes` ne trouverait jamais rien.
    const lignesBrutes = brut.split('\n')
    // Les constantes de clé du fichier (`const PERIMETRE_REGNES_KEY = 'perimetre_regnes'`).
    const constantes = new Map<string, string>()
    for (const m of code.matchAll(/const\s+([A-Z0-9_]+)\s*=\s*'([a-z0-9_]+)'/g)) constantes.set(m[1], m[2])

    lignes.forEach((l, i) => {
      // ⚠️ **Fenêtre MULTI-LIGNE, pas la ligne seule** — correctif de revue adverse du
      // 2026-09-03. Le motif d'origine exigeait `admin_config` ET `WHERE key = $1` sur la MÊME
      // ligne, alors que le style multi-ligne est dominant dans le dépôt : `adminConfig.ts`
      // porte déjà une lecture ainsi écrite, restée INVISIBLE au rideau. Un 11ᵉ résolveur
      // ajouté demain dans ce style, lisant une clé prévisualisable, n'aurait jamais été forcé
      // à se classer — la garde verte, le curseur mort dans la démonstration.
      const fenetreSql = lignes.slice(i, i + 4).join('\n')
      if (!/admin_config/.test(l)) return
      if (!/WHERE\s+key\s*=\s*\$1/.test(fenetreSql)) return
      // La clé est passée en paramètre, sur la même ligne ou dans les 3 suivantes.
      const fenetre = lignes.slice(i, i + 4).join('\n')
      const litteral = fenetre.match(/\[\s*'([a-z0-9_]+)'/)
      const constante = fenetre.match(/\[\s*\n?\s*([A-Z0-9_]{4,})\s*,?\s*\n?\s*\]/)
      const cle = litteral?.[1] ?? (constante ? constantes.get(constante[1]) : undefined)
      // ⚠️ **Valve, et pourquoi ce rideau en avait besoin** (story `backlog-images-admin-config`).
      // Le modèle de ce rideau est « une lecture SQL propre demande UNE clé, qu'il faut classer
      // vis-à-vis du preview ». Ce modèle ne couvre pas une lecture **GÉNÉRIQUE**, dont la clé
      // est une VARIABLE parce qu'elle lit celle qu'on est en train d'écrire : le plafond
      // d'images de `saveAdminSection` relit la valeur stockée pour accorder le droit
      // d'antériorité. Une telle ligne n'a aucune clé à classer, et rendait donc « ??? » —
      // c'est-à-dire un ÉCHEC de la garde, pas une faute du code.
      // ⛔ La valve exige une raison (≥ 15 caractères, vérifié plus bas comme pour l'autre
      // rideau) et vit SUR LA LIGNE : une valve de fichier exempterait la lecture ajoutée demain.
      //
      // ⛔ **Elle vivait en réalité sur une FENÊTRE DE 4 LIGNES, ce qui contredisait le
      //    paragraphe ci-dessus dans le fichier même d'une garde dont toute la valeur est de
      //    ne pas être contournable par accident** : une lecture non classée située jusqu'à
      //    trois lignes sous une valve — typiquement celle qu'on ajoutera juste en dessous —
      //    était exemptée sans un mot. Et `raison` n'était pas la raison : c'était TOUT le
      //    reste de la fenêtre, code compris, si bien qu'une valve suivie de deux lignes de
      //    SQL franchissait le seuil des 15 caractères sans qu'aucune justification n'ait
      //    été écrite. Relevé en revue adverse le 2026-09-13 (deux couches sur trois).
      //
      // ⇒ **C'est la DIRECTION qui porte la correction, pas la taille de la fenêtre.** La
      //    valve est cherchée sur la ligne de la lecture et sur les lignes qui la PRÉCÈDENT
      //    (l'appel `pool.query(` et son commentaire vivent au-dessus du template SQL) —
      //    jamais sur celles qui la suivent : au-dessus, c'est la justification de CETTE
      //    lecture ; en dessous, c'est le code qu'on n'a pas encore écrit, et c'est lui que
      //    l'ancienne fenêtre exemptait. La raison, elle, s'arrête à la fin de SA PROPRE
      //    ligne — sinon du code compté comme justification franchit le seuil tout seul.
      const AVANT = 3
      const porteuses = lignesBrutes.slice(Math.max(0, i - AVANT), i + 1)
      const valvee = porteuses.some((ligne) => {
        if (!VALVE.test(ligne)) return false
        const raison = (ligne.split('preview-cablage-exempt:')[1] ?? '').trim()
        return raison.length >= 15
      })
      if (valvee) return
      out.push({ fichier: path.relative(RACINE, f), ligne: i + 1, cle: cle ?? '???' })
    })
  }
  return out
}

describe('BAS-1 / AC5bis — ⛔ `getAdminConfig` n’est PAS la seule porte', () => {
  it('la garde découvre bien les résolveurs à SQL propre (anti-vide)', () => {
    // 9 annoncés par la story + `admin_auth` (2 lectures), trouvé par cette garde même ;
    // moins `getAnneeDebut` (lecture de `features`), retiré par backlog-admin-03.
    expect(lecturesSqlPropres().length).toBeGreaterThanOrEqual(10)
  })

  it('chaque clé est EXTRAITE (une clé `???` veut dire que la garde est devenue aveugle)', () => {
    const illisibles = lecturesSqlPropres()
      .filter((r) => r.cle === '???')
      .map((r) => `${r.fichier}:${r.ligne}`)
    expect(
      illisibles,
      'Clé non extraite — la garde ne sait plus ce que ces lignes lisent, donc elle ne peut ' +
        `plus les classer :\n  ${illisibles.join('\n  ')}`
    ).toEqual([])
  })

  it('chaque clé lue par un SQL propre est CLASSÉE', () => {
    const nonClassees = [...new Set(lecturesSqlPropres().map((r) => r.cle))]
      .filter((cle) => cle !== '???' && !(cle in CLASSEMENT))
    expect(
      nonClassees,
      'Ces clés sont lues par un résolveur à SQL propre, que la garde de l’AC5 ne voit PAS ' +
        `(il ne contient ni \`getAdminConfigCached()\` ni \`getAdminConfig()\`) :\n  ${nonClassees.join('\n  ')}\n` +
        '→ se prononcer dans `CLASSEMENT` : hors-schema / retiree / traite. Une clé PRÉVISUALISABLE ' +
        'lue par une porte parallèle non traitée donne un curseur MORT dans la démonstration : ' +
        'Zod vert, page normale, suite verte.'
    ).toEqual([])
  })

  it('les clés classées `traite` le sont RÉELLEMENT', () => {
    // Sans cette vérification, `CLASSEMENT` serait une déclaration d'intention : il suffirait
    // d'écrire `traite` pour éteindre le rideau.
    expect(stripComments(lire('lib/betaFeatures.ts'))).toMatch(
      /resolveBetaFeatures\s*=\s*cache\(async\s*\(\s*rawOverride\?/
    )
    // backlog-admin-04a — les deux résolveurs de l'Accueil prennent la valeur prévisualisée en
    // argument, et la racine la leur passe (sinon le schéma l'accepte et rien ne bouge).
    const appMode = stripComments(lire('lib/appMode.ts'))
    expect(appMode).toMatch(/getAppMode\s*=\s*cache\(async\s*\(\s*apercu\?/)
    expect(appMode).toMatch(/getDefaultWorld\s*=\s*cache\(async\s*\(\s*apercu\?/)
    const racine = stripComments(lire('app/page.tsx'))
    expect(racine).toMatch(/getAppMode\(\s*apercu\.appMode\s*\)/)
    expect(racine).toMatch(/getDefaultWorld\(\s*apercu\.defaultWorld\s*\)/)
    // backlog-admin-04b — le résolveur du périmètre prend la valeur en argument, la porte la
    // fournit, et le catalogue (preuve de route de l'AC6) la lui passe.
    expect(stripComments(lire('lib/perimetreRegnes.ts'))).toMatch(
      /getPerimetreRegnes\s*=\s*cache\(\s*async\s*\(\s*apercu\?/
    )
    expect(stripComments(lire('lib/adminConfigEffective.ts'))).toMatch(/export const getPerimetrePrevisualise\s*=\s*cache\(/)
    expect(stripComments(lire('app/api/especes/catalogue/route.ts'))).toMatch(
      /getPerimetreRegnes\(\s*await getPerimetrePrevisualise\(\)\s*\)/
    )
  })

  it('backlog-admin-04a — les 5 pages gardées et leurs 3 layouts passent le mode prévisualisé à `assertMondeActif`', () => {
    const pagesGardees = fichiersTs(APP)
      .filter((f) => /assertMondeActif\(/.test(stripComments(fs.readFileSync(f, 'utf8'))))
      .map((f) => path.relative(RACINE, f))
    // Anti-vide : les cinq pages connues (territoire/[type]/[code], territoires, especes,
    // espece/[cd_ref], taxon/[rang]/[id]), plus les layouts de especes, espece/[cd_ref] et
    // taxon/[rang]/[id] qui redirigent AVANT le streaming de `loading.tsx` (story
    // `backlog-e2e-reprise-4-faux-404`). Un layout sans aperçu redirigerait le prospect avant
    // que la page ne lise son `?preview=` : le layout décide le premier.
    expect(pagesGardees.length).toBe(8)
    const sansApercu = pagesGardees.filter(
      (rel) => !/assertMondeActif\(\s*'(?:territoire|espece)'\s*,\s*apercuMode\s*\)/.test(stripComments(lire(rel)))
    )
    expect(sansApercu, 'Ces pages gardent leur monde SANS le mode prévisualisé : le bac à sable y est inerte').toEqual([])
  })

  /**
   * ⛔ **Le trou trouvé en vérifiant BAS-5 avant de l'écrire, et il retournait le mot d'ordre de
   * ce fichier contre lui.** Le rideau se méfie explicitement du `CLASSEMENT` comme déclaration
   * d'intention (« il suffirait d'écrire `traite` pour éteindre le rideau ») — mais la
   * vérification n'existait que pour `traite`. **`hors-schema` et `retiree` n'étaient gardés par
   * RIEN.**
   *
   * Conséquence mesurée : un développeur qui ajouterait `analytics_config` ou `fiche_config` à
   * `previewAdminConfigSchema` **ne faisait rougir aucun test**. La note « un lien ne doit pas
   * pouvoir allumer la mesure d'audience » restait dans le fichier, désormais FAUSSE, et le lien
   * pouvait l'allumer.
   *
   * ⚠️ Ces deux tests lisent le `shape` **à l'exécution**, ce qui est légitime ici et ne
   * contredit pas l'interdit de `docs/admin-config/share-config.md` : ils vérifient la **cohérence entre deux structures
   * de données** (une table de verdicts contre le schéma réel), pas l'appartenance d'une clé à
   * une whitelist par grep d'un littéral de source. La portée `preview` de chaque clé, elle,
   * reste prouvée par COMPORTEMENT dans `admin-config-portees.test.ts`.
   */
  const CLES_DU_SCHEMA_PREVIEW = Object.keys(previewAdminConfigSchema.shape)

  /**
   * ⛔ **LES DEUX PRÉDICATS SONT NOMMÉS ICI, ET C'EST TOUT LE CONTRAT DU CONTRÔLE
   * ANTI-TAUTOLOGIE PLUS BAS.** Sa première version (BAS-5) réécrivait des COPIES locales de
   * ces filtres puis les mutait : elle acquittait donc un clone, pas l'original. Mesuré en
   * revue adverse : casser le vrai prédicat (`c.verdict === 'hors-schemaZZZ'`) **et** ajouter
   * `analytics_config` au schéma laissait le fichier 39/39 **vert**. Le contrôle validait
   * exactement le mode d'échec que ce fichier existe pour dénoncer.
   *
   * ⇒ Les deux tests réels et le contrôle appellent désormais LES MÊMES fonctions. Une dérive
   * du prédicat casse les deux d'un coup, ce qui est la seule façon qu'un contrôle
   * anti-tautologie ait une valeur.
   */
  const verdictsMenteursHorsSchema = (
    table: Record<string, { verdict: string; note: string }>,
    shape: readonly string[]
  ) =>
    Object.entries(table)
      .filter(([cle, c]) => c.verdict === 'hors-schema' && shape.includes(cle))
      .map(([cle, c]) => `${cle} : la note dit « ${c.note} »`)

  const verdictsRetireeIncoherents = (
    table: Record<string, { verdict: string; note: string }>,
    shape: readonly string[],
    retirees: readonly string[]
  ) =>
    Object.entries(table)
      .filter(([, c]) => c.verdict === 'retiree')
      .filter(([cle]) => !shape.includes(cle) || !retirees.includes(cle))
      .map(
        ([cle]) =>
          `${cle} : dans le schéma = ${shape.includes(cle)} · retirée à ` +
          `l’aiguillage = ${retirees.includes(cle)}`
      )

  it('les clés classées `hors-schema` sont RÉELLEMENT absentes du schéma preview', () => {
    const menteuses = verdictsMenteursHorsSchema(CLASSEMENT, CLES_DU_SCHEMA_PREVIEW)
    expect(
      menteuses,
      'Ces clés sont classées `hors-schema` ET présentes dans `previewAdminConfigSchema` : le ' +
        'verdict est devenu FAUX, et la note qui l’accompagne MENT désormais au lecteur.\n  ' +
        menteuses.join('\n  ') +
        '\n→ soit l’ajout au schéma est une erreur (la retirer), soit le classement doit changer ' +
        'EN CONNAISSANCE DE CAUSE — et alors sa portée `preview` doit aussi bouger dans ' +
        '`admin-config-portees.test.ts`, et son résolveur à SQL propre être traité, sans quoi ' +
        'la clé est prévisualisable et INERTE (AC12 de BAS-1).'
    ).toEqual([])
  })

  it('les clés classées `retiree` sont RÉELLEMENT dans le schéma ET retirées à l’aiguillage', () => {
    // Le verdict `retiree` a DEUX conditions, et les deux comptent : dans le schéma (sinon
    // `.strict()` rejette en bloc les liens historiques qui la portent) ET dans
    // `CLES_JAMAIS_PREVISUALISABLES` (sinon elle n'est pas retirée du tout — pour `site_access`,
    // c'est un site protégé par mot de passe qui s'ouvre à quiconque).
    const incoherentes = verdictsRetireeIncoherents(
      CLASSEMENT,
      CLES_DU_SCHEMA_PREVIEW,
      CLES_JAMAIS_PREVISUALISABLES as readonly string[]
    )
    expect(
      incoherentes,
      'Le verdict `retiree` exige les DEUX conditions à la fois :\n  ' +
        incoherentes.join('\n  ') +
        '\n→ absente du schéma : `.strict()` rejette EN BLOC tout lien la portant (panne muette). ' +
        '\n→ absente de `CLES_JAMAIS_PREVISUALISABLES` : elle n’est plus retirée du tout, et pour ' +
        '`site_access` cela signifie qu’un `?preview=` OUVRE un observatoire protégé par mot de passe.'
    ).toEqual([])
  })

  it('⚠️ contrôle anti-tautologie : les deux gardes de verdict rougissent sur une table fautive', () => {
    // ⛔ Rejoue les mutations SUR LES PRÉDICATS RÉELS (jamais sur une copie locale : voir leur
    // docstring). C'est ce qui rend ce contrôle capable de détecter une dérive des deux tests
    // ci-dessus, et pas seulement de constater qu'ils sont verts sur le classement du jour.
    const bidon = { verdict: 'hors-schema', note: 'clé de test' }
    expect(verdictsMenteursHorsSchema({ analytics_config: bidon }, ['theme'])).toEqual([])
    // La faute : la clé refusée a été ajoutée au schéma, la note ment désormais.
    expect(
      verdictsMenteursHorsSchema({ analytics_config: bidon }, ['theme', 'analytics_config'])
    ).toHaveLength(1)

    const retiree = { verdict: 'retiree', note: 'clé de test' }
    const table = { site_access: retiree }
    expect(verdictsRetireeIncoherents(table, ['site_access'], ['site_access'])).toEqual([])
    // Faute 1 : retirée du schéma « pour harmoniser », les liens historiques sautent en bloc.
    expect(verdictsRetireeIncoherents(table, ['theme'], ['site_access'])).toHaveLength(1)
    // Faute 2 : sortie de `CLES_JAMAIS_PREVISUALISABLES`, le site protégé s'ouvre.
    expect(verdictsRetireeIncoherents(table, ['site_access'], [])).toHaveLength(1)
  })

  it('⛔ RÉCIPROQUE : toute clé retirée à l’aiguillage est classée `retiree`', () => {
    // Sans elle, la garde ne marche que dans un sens : une clé ajoutée demain à
    // `CLES_JAMAIS_PREVISUALISABLES` sans ligne de `CLASSEMENT` n'est gardée par RIEN, et la
    // prochaine « harmonisation » qui la retire du schéma ne rougit nulle part.
    const orphelines = (CLES_JAMAIS_PREVISUALISABLES as readonly string[]).filter(
      (cle) => CLASSEMENT[cle]?.verdict !== 'retiree'
    )
    expect(
      orphelines,
      'Ces clés sont retirées à l’aiguillage sans être classées `retiree` dans CLASSEMENT :\n  ' +
        orphelines.join('\n  ') +
        '\n→ leur double condition (présente dans le schéma ET retirée) n’est donc vérifiée ' +
        'par aucun test.'
    ).toEqual([])
  })

  it('⛔ toute surface publique qui résout la beta lui passe le preview — y compris une NEUVE', () => {
    // ⚠️ **Découverte, jamais une liste en dur.** Une liste figée serait verte sur exactement
    // le cas qui compte : la 5ᵉ page, ajoutée demain, qui appelle `resolveBetaFeatures()` sans
    // argument. L'argument étant optionnel, elle compilerait, s'afficherait normalement, et
    // servirait au visiteur une beta qu'il n'a pas demandée — ou lui refuserait celle qu'il
    // vient d'activer dans le bac à sable. Même figure que le 3ᵉ argument de `classifyStatuts`
    // (INV-007, 5ᵉ volet) : le gardien est cette garde, pas le compilateur.
    // ⛔ **Deux corrections de revue adverse, 2026-09-03, et les deux sont des angles morts
    // que le dépôt a DÉJÀ payés ailleurs (INV-007, 5ᵉ volet).**
    //
    // 1. **Le scan était LIGNE À LIGNE avec `[^)]*`** : un appel formaté sur plusieurs lignes
    //    (ce que Prettier fait dès que la ligne est longue) n'était **jamais inspecté**, ni
    //    comme fautif ni comme correct. Exactement le compteur-de-virgules de
    //    `statutsPreferenceCablage.test.ts`, qui laissait filer la faute qu'il gardait.
    // 2. **Le seul motif fautif reconnu était la PARENTHÈSE VIDE.** Or `resoudreSource` teste
    //    `rawOverride !== undefined` : `resolveBetaFeatures(undefined)` — ce qu'un développeur écrit
    //    mécaniquement en propageant une valeur optionnelle —, `resolveBetaFeatures(config)`
    //    (le mauvais niveau, erreur naturelle vu `resolveStatutsConfig(config.statuts_config)`)
    //    ou `resolveBetaFeatures(config.betaFeatures)` (mauvaise propriété, donc `undefined`)
    //    passaient tous au VERT, en retombant dans la panne exacte que la garde décrit. Le
    //    deuxième est le pire : `unknown` l'accepte, `coerceBetaFeatures` ne reconnaît aucun
    //    flag dans un `AdminConfig`, et **les trois betas s'éteignent pour TOUS les visiteurs,
    //    preview ou pas**.
    // ⇒ On exige donc la FORME attendue : un accès terminant par `.beta_features`.
    const FORME_ATTENDUE = /^[A-Za-z_$][\w$]*(?:\.[\w$]+)*\.beta_features$/
    const fautifs: string[] = []
    for (const f of fichiersTs(APP)) {
      const rel = path.relative(RACINE, f)
      if (rel.startsWith('app/admin') || rel.startsWith('app/api/admin')) continue // l'admin lit le RÉEL
      const brut = fs.readFileSync(f, 'utf8').split('\n')
      const code = stripComments(brut.join('\n'))
      // Scan MULTI-LIGNE : `[\s\S]` et non `[^)]`, sur la source entière et non ligne à ligne.
      for (const m of code.matchAll(/resolveBetaFeatures\(([\s\S]*?)\)/g)) {
        const ligne = code.slice(0, m.index).split('\n').length
        if (VALVE.test(brut[ligne - 1] ?? '')) continue
        // La virgule finale du style multi-ligne de Prettier n'est pas un argument.
        const argument = m[1].replace(/\s+/g, '').replace(/,$/, '')
        if (!FORME_ATTENDUE.test(argument)) {
          fautifs.push(`${rel}:${ligne}  resolveBetaFeatures(${argument || '∅'})`)
        }
      }
    }
    expect(
      fautifs,
      'Ces surfaces publiques résolvent la beta SANS le preview du visiteur :\n  ' +
        fautifs.join('\n  ') +
        '\n→ passer `adminConfig.beta_features` (AC12). L’argument est optionnel : l’oubli ne ' +
        'casse rien et ne rougit nulle part ailleurs qu’ici.'
    ).toEqual([])
  })

  it('⚠️ contrôle anti-tautologie : la garde beta reconnaît les QUATRE formes fautives', () => {
    const FORME_ATTENDUE = /^[A-Za-z_$][\w$]*(?:\.[\w$]+)*\.beta_features$/
    const accepte = (arg: string) => FORME_ATTENDUE.test(arg.replace(/\s+/g, '').replace(/,$/, ''))
    expect(accepte('adminConfig.beta_features')).toBe(true)
    expect(accepte('config.beta_features')).toBe(true)
    // Les quatre fautes, dont TROIS passaient au vert avant le 2026-09-03.
    expect(accepte('')).toBe(false) // parenthèse vide (seule attrapée par la version d'origine)
    expect(accepte('undefined')).toBe(false) // propagation mécanique d'un optionnel
    expect(accepte('adminConfig')).toBe(false) // mauvais niveau ⇒ les 3 betas s'éteignent
    expect(accepte('DEFAULT_BETA_FEATURES')).toBe(false) // constante figée, jamais le visiteur
    // …et la virgule finale du style multi-ligne ne doit PAS faire accuser un innocent.
    expect(accepte('adminConfig.beta_features,')).toBe(true)
  })

  it('⚠️ contrôle anti-tautologie : le scan voit un appel formaté sur PLUSIEURS lignes', () => {
    // Le style de Prettier dès que la ligne dépasse la largeur. La version ligne-à-ligne du
    // scan était structurellement aveugle dessus — verte sur la faute comme sur le correct.
    const src = 'const b = await resolveBetaFeatures(\n  adminConfig,\n)\n'
    const trouves = [...src.matchAll(/resolveBetaFeatures\(([\s\S]*?)\)/g)].map((m) =>
      m[1].replace(/\s+/g, '')
    )
    expect(trouves).toEqual(['adminConfig,'])
  })

  it('la garde beta voit bien des appels (sinon elle passerait à vide)', () => {
    const appels = fichiersTs(APP).filter((f) =>
      /resolveBetaFeatures\(/.test(stripComments(fs.readFileSync(f, 'utf8')))
    )
    expect(appels.length).toBeGreaterThanOrEqual(4)
  })

  it('`site_access` est bien RETIRÉE à l’aiguillage, pas seulement déclarée telle', () => {
    // ⚠️ **La DÉCLARATION a déménagé en BAS-4** (`previewClesInterdites.ts`), et pour une raison
    // qui n'affaiblit rien : le producteur de liens du bac à sable en a besoin dans un Client
    // Component, or `adminConfigEffective.ts` importe `pool`. ⛔ La liste n'a pas été RECOPIÉE —
    // `adminConfigEffective` la ré-exporte, de sorte qu'aucun call-site ne bouge.
    expect(stripComments(lire('lib/previewClesInterdites.ts'))).toMatch(
      /CLES_JAMAIS_PREVISUALISABLES\s*=\s*\[\s*'site_access'/
    )
    // ⛔ **Et surtout : elle est CONSOMMÉE, pas seulement déclarée.** C'est le renforcement que
    // le déménagement rendait nécessaire — une garde qui ne vérifie qu'un littéral resterait
    // verte si l'aiguillage cessait d'appeler `retirerClesInterdites`, c'est-à-dire au moment
    // précis où `?preview=` rouvrirait un observatoire protégé par mot de passe.
    const aiguillage = stripComments(lire('lib/adminConfigEffective.ts'))
    expect(aiguillage).toMatch(/for\s*\(const cle of CLES_JAMAIS_PREVISUALISABLES\)\s*delete/)
    expect(aiguillage).toMatch(/retirerClesInterdites\(preview\)/)
  })
})

// ─── AC5ter — aucun preview dans un cache dont la portée dépasse la requête ───

/** Un cache de MODULE (partagé par tous les visiteurs du process), pas un `cache()` React. */
// ⚠️ **Élargi en revue adverse le 2026-09-03.** Le motif d'origine (`let` + un nom contenant
// « cache ») ne reconnaissait qu'une seule forme : un `let memoBeta = null`, un
// `const store = new Map()` ou un `let resolu: X | null = null` au niveau module lui étaient
// invisibles — donc exemptés de la vérification « ne lit pas le preview ». Or ce qui rend un
// cache dangereux n'est pas son NOM, c'est sa PORTÉE : toute variable mutable de module est
// partagée par tous les visiteurs du process. On dépiste donc les deux familles.
// ⚠️ **Colonne 0 obligatoire** : c'est ce qui distingue la portée MODULE d'un `let` local.
// Le `^\s*` d'origine tolérait l'indentation, donc n'aurait attrapé un `let` de fonction que
// s'il portait « cache » dans son nom ; l'élargir sans retirer le `\s*` accusait cinq
// fichiers innocents (mesuré).
const CACHE_MODULE = /^(?:let\s+\w+\s*(?::|=)|const\s+\w+\s*=\s*new\s+(?:Map|Set|WeakMap)\b)/m

describe('BAS-1 / AC5ter — ⛔ aucun preview dans un cache à portée > requête', () => {
  const porteursDeCacheModule = fichiersTs(RACINE)
    .filter((f) => CACHE_MODULE.test(stripComments(fs.readFileSync(f, 'utf8'))))
    .map((f) => path.relative(RACINE, f))

  it('la garde voit bien les caches module-level (anti-vide)', () => {
    // Les quatre connus : betaFeatures, appMode (×2), perimetreRegnes, analyticsConfig.
    expect(porteursDeCacheModule.length).toBeGreaterThanOrEqual(4)
  })

  it('aucun d’eux ne lit le preview (ni la porte, ni le header, ni `next/headers`)', () => {
    // Le mode d'échec : la configuration d'un visiteur servie à TOUS les autres pendant 30 s.
    // La garde AC3 de BAS-0 reste VERTE dessus — elle n'inspecte que les `unstable_cache`
    // littéraux, et ces caches-ci sont des variables de module : un `unstable_cache` sans le nom.
    // C'est pourquoi `beta_features` est traité par un ARGUMENT de court-circuit (AC12) et non
    // par une lecture du header dans le résolveur : l'argument ne rentre jamais dans le cache.
    const fautifs: string[] = []
    for (const rel of porteursDeCacheModule) {
      const code = stripComments(lire(rel))
      if (code.includes(PORTE) || code.includes('PREVIEW_HEADER') || code.includes("from 'next/headers'")) {
        fautifs.push(rel)
      }
    }
    expect(
      fautifs,
      'Ces modules portent un cache PARTAGÉ par tous les visiteurs ET lisent le preview :\n  ' +
        fautifs.join('\n  ') +
        '\n→ passer la valeur en ARGUMENT (patron `resolveBetaFeatures(rawOverride?)`), jamais ' +
        'lire le header dans un résolveur caché.'
    ).toEqual([])
  })

  it('⚠️ contrôle anti-tautologie : le motif reconnaît un cache de module', () => {
    expect(CACHE_MODULE.test('let betaFeaturesCache: { value: X; expiry: number } | null = null')).toBe(true)
    expect(CACHE_MODULE.test('let appModeCache = null')).toBe(true)
    // …et les formes que le motif d'origine laissait passer (revue adverse 2026-09-03).
    expect(CACHE_MODULE.test('let memoBeta = null')).toBe(true)
    expect(CACHE_MODULE.test('const store = new Map()')).toBe(true)
    // …et un `let` LOCAL (indenté) n'est pas un cache de module : l'accuser rendrait la
    // garde rouge sur cinq fichiers innocents, donc désarmée.
    expect(CACHE_MODULE.test('  let dataProvider = null')).toBe(false)
    // …et n'attrape pas le `cache()` de React, qui est PAR REQUÊTE et parfaitement légitime.
    expect(CACHE_MODULE.test('export const getStatutsConfig = cache(async () => {')).toBe(false)
  })
})

// ─── AC7 / AC8 — le rendu reste DYNAMIQUE, et pas de `Vary` décoratif ─────────

/**
 * ⛔ **Le pilier de l'arbitrage B, et il est fragile.**
 *
 * On ne pose ni `Vary: x-preview-config` ni `Cache-Control` particulier, parce qu'il n'y a
 * aujourd'hui **aucun cache partagé à empoisonner** : `npm run build` rend **97 routes `ƒ`,
 * zéro route statique** (le RootLayout appelle déjà `headers()` dans son `generateMetadata`),
 * et l'instance de démonstration sert `no-store`.
 *
 * Ce raisonnement tient ENTIÈREMENT à « toutes les routes sont dynamiques ». Un
 * `export const revalidate = 3600` posé demain pour une raison de performance parfaitement
 * légitime rendrait sa surface cachable **et servirait le preview d'un visiteur à tous les
 * autres** — le mode d'échec exact que ce lot existe pour empêcher, par une autre porte, et
 * il est MUET.
 *
 * ⚠️ **La portée est TOUTES les surfaces, pas les 19 câblées**, et c'est le point : le fichier
 * le plus exposé est `layout.tsx`, rendu dans l'arbre de CHAQUE page. Une page non câblée, qui
 * ne lit aucune configuration, mise en `force-static`, rendrait statiquement le RootLayout avec
 * elle, thème preview compris. Une garde bornée à la liste des 19 serait verte sur ce cas-là.
 */
const DIRECTIVES_INTERDITES: { motif: RegExp; pourquoi: string }[] = [
  { motif: /export\s+const\s+revalidate\s*=/, pourquoi: 'ISR : la réponse est mise en cache et REJOUÉE pour d’autres visiteurs' },
  { motif: /export\s+const\s+dynamic\s*=\s*['"]force-static['"]/, pourquoi: 'rendu statique : le thème du premier visiteur est figé dans la page' },
  { motif: /export\s+const\s+fetchCache\s*=\s*['"](force-cache|default-cache|only-cache)['"]/, pourquoi: 'cache de fetch forcé côté serveur' },
  { motif: /export\s+(?:async\s+)?function\s+generateStaticParams|export\s+const\s+generateStaticParams/, pourquoi: 'pré-rendu au build : la page ne verra jamais le header du visiteur' },
]

describe('BAS-1 / AC7 — ⛔ aucune surface ne redevient cachable', () => {
  const fichiersApp = fichiersTs(APP)

  it('la garde voit bien des fichiers (anti-vide)', () => {
    expect(fichiersApp.length).toBeGreaterThanOrEqual(20)
  })

  it('aucun `revalidate` / `force-static` / `fetchCache` / `generateStaticParams` dans `src/app/**`', () => {
    const fautifs: string[] = []
    for (const f of fichiersApp) {
      const code = stripComments(fs.readFileSync(f, 'utf8'))
      for (const { motif, pourquoi } of DIRECTIVES_INTERDITES) {
        if (motif.test(code)) fautifs.push(`${path.relative(RACINE, f)} — ${pourquoi}`)
      }
    }
    expect(
      fautifs,
      'Ces surfaces peuvent redevenir cachables, donc servir le preview d’un visiteur à tous ' +
        `les autres :\n  ${fautifs.join('\n  ')}\n` +
        '→ le dépôt part de ZÉRO occurrence (mesuré au 2026-09-03). Si une de ces directives ' +
        'devient réellement nécessaire, ce n’est pas cette garde qu’il faut assouplir : c’est ' +
        'l’arbitrage B qu’il faut rouvrir (Cache-Control / clé de cache par URL).'
    ).toEqual([])
  })

  it('⚠️ contrôle anti-tautologie : les motifs reconnaissent bien la faute', () => {
    const rejoue = (src: string) => DIRECTIVES_INTERDITES.some((d) => d.motif.test(src))
    expect(rejoue('export const revalidate = 3600')).toBe(true)
    expect(rejoue("export const dynamic = 'force-static'")).toBe(true)
    expect(rejoue("export const fetchCache = 'force-cache'")).toBe(true)
    expect(rejoue('export async function generateStaticParams() {}')).toBe(true)
    // …et épargnent la forme LÉGITIME, omniprésente dans le dépôt.
    expect(rejoue("export const dynamic = 'force-dynamic'")).toBe(false)
  })
})

describe('BAS-1 / AC8 — ⛔ aucun `Vary: x-preview-config`', () => {
  it('ni le middleware ni la config Next ne posent ce `Vary`', () => {
    // Il serait INOPÉRANT, et il vaut mieux ne pas l'écrire que l'écrire faux :
    // `x-preview-config` est un header de REQUÊTE INTERNE, forgé par le middleware. Le
    // navigateur ne l'envoie jamais — il envoie `?preview=` dans l'URL. Un CDN qui varierait
    // dessus varierait sur une valeur qu'il ne voit pas : une seule clé de cache, celle du
    // chemin nu. La seule clé qui discrimine, c'est l'URL, et elle diffère déjà.
    const sources = [stripComments(lire('proxy.ts')), fs.readFileSync(path.join(RACINE, '..', 'next.config.js'), 'utf8')]
    for (const src of sources) expect(src).not.toMatch(/Vary[^\n]*x-preview-config/i)
  })

  it('le point où l’on serait tenté de l’écrire porte l’explication', () => {
    // Sans ce commentaire, le prochain lecteur « corrigera » l'oubli apparent, et le dépôt
    // gagnera un faux sentiment de sécurité — pire que rien.
    expect(lire('proxy.ts')).toMatch(/Vary/)
  })
})

// ─── AC1 — ⛔ aucun `catch` nu n'enveloppe la porte ───────────────────────────

/**
 * ⛔ **La garde qui manquait, et son absence a coûté deux fuites réelles** (revue adverse du
 * 2026-09-03, relevé indépendamment par deux couches).
 *
 * L'AC1 est catégorique : « aucun `catch` nu autour de `headers()` », parce que le
 * `DynamicServerError` de Next est le signal qui marque la route dynamique — avalé, la route
 * est rendue statiquement, avec le thème du premier visiteur figé dedans. La porte
 * (`adminConfigEffective.ts`) respecte la règle. **Mais rien ne l'imposait à ses APPELANTS**,
 * et deux d'entre eux (`regionRef.ts`, `statutsConfigServer.ts`) portaient un `try/catch` nu
 * PRÉEXISTANT — légitime tant qu'il n'enveloppait que `getAdminConfigCached()`, qui ne lève
 * jamais. Le câblage y a glissé un `headers()`, et l'interdiction s'est contournée d'un cran
 * au-dessus **sans qu'une ligne de la porte ne bouge**.
 *
 * Le repli devenait en plus **indiscernable d'un vrai fail-open DB** : `[]` pour la région de
 * référence (⇒ classement des Listes rouges rebattu pour tous les visiteurs), statu quo pour
 * les statuts. Muet de bout en bout.
 */
const CATCH_NU = /catch\s*(?:\(\s*[\w$]*\s*\))?\s*\{/g

/**
 * Les couples `try { … } catch { … }` d'une source, corps équilibrés.
 *
 * ⚠️ **On ne compte PAS les `catch` du fichier entier** : `statutsConfigServer.ts` en porte
 * trois, dont deux enveloppent un `pool.query` dans `getInventaireStatuts` et n'ont rien à
 * voir avec la porte. Une garde au grain du fichier serait rouge à tort, donc désarmée par
 * lassitude — le mode d'échec que l'en-tête de l'AC5 décrit. Le grain juste est le **bloc**.
 */
function blocsTryCatch(code: string): { essai: string; rattrapage: string }[] {
  const out: { essai: string; rattrapage: string }[] = []
  const corpsDepuis = (i: number): { texte: string; fin: number } | null => {
    if (code[i] !== '{') return null
    let profondeur = 0
    for (let j = i; j < code.length; j++) {
      if (code[j] === '{') profondeur++
      else if (code[j] === '}' && --profondeur === 0) return { texte: code.slice(i + 1, j), fin: j + 1 }
    }
    return null
  }
  for (const m of code.matchAll(/\btry\s*\{/g)) {
    const essai = corpsDepuis(m.index! + m[0].length - 1)
    if (!essai) continue
    const suite = code.slice(essai.fin)
    const cm = suite.match(/^\s*catch\s*(?:\(\s*[\w$]*\s*\))?\s*\{/)
    if (!cm) continue
    const rattrapage = corpsDepuis(essai.fin + cm[0].length - 1)
    if (rattrapage) out.push({ essai: essai.texte, rattrapage: rattrapage.texte })
  }
  return out
}

describe('BAS-1 / AC1 — ⛔ aucun appelant n’avale le signal de rendu dynamique', () => {
  /** Les fichiers de `src/**` qui appellent la porte (ou le prédicat) hors de `src/app/**`. */
  const appelantsHorsApp = fichiersTs(RACINE)
    .map((f) => path.relative(RACINE, f))
    .filter((rel) => !rel.startsWith('app/') && rel !== 'lib/adminConfigEffective.ts')
    .filter((rel) => {
      const code = stripComments(lire(rel))
      return code.includes(`${PORTE}(`) || code.includes('requetePorteUnPreview(')
    })

  it('la garde voit bien des appelants (anti-vide)', () => {
    // `regionRef.ts` + `statutsConfigServer.ts` au minimum.
    expect(appelantsHorsApp.length).toBeGreaterThanOrEqual(2)
  })

  it('tout `catch` ENVELOPPANT la porte relaisse le `DynamicServerError`', () => {
    const fautifs: string[] = []
    for (const rel of appelantsHorsApp) {
      const code = stripComments(lire(rel))
      for (const { essai, rattrapage } of blocsTryCatch(code)) {
        // Seuls comptent les `try` dont le corps appelle réellement la porte ou le prédicat :
        // ce sont les seuls où un `DynamicServerError` peut naître.
        const toucheLaPorte = essai.includes(`${PORTE}(`) || essai.includes('requetePorteUnPreview(')
        if (!toucheLaPorte) continue
        if (!rattrapage.includes('estSignalDeRenduDynamique(')) {
          fautifs.push(`${rel} — un \`catch\` avale le signal : ${rattrapage.trim().slice(0, 60)}…`)
        }
      }
    }
    expect(
      fautifs,
      'Ces modules appellent la porte DANS un `catch` qui avale tout :\n  ' +
        fautifs.join('\n  ') +
        '\n→ `if (estSignalDeRenduDynamique(erreur)) throw erreur` en tête du `catch` ' +
        '(`@/lib/adminConfigEffective`). Sans lui, le signal que Next attend pour marquer la ' +
        'route dynamique est mangé, et le repli du `catch` se fait passer pour un fail-open DB.'
    ).toEqual([])
  })

  it('⚠️ contrôle anti-tautologie : la garde mord sur la faute et épargne l’innocent', () => {
    const compte = (s: string) => [...s.matchAll(CATCH_NU)].length
    expect(compte('} catch {')).toBe(1)
    expect(compte('} catch (e) {')).toBe(1)
    expect(compte('} catch(err){')).toBe(1)
    expect(compte('const catchphrase = 1')).toBe(0)
    expect(compte('promesse.catch(() => null)')).toBe(0)

    // La FAUTE réelle, telle qu'elle était écrite avant le 2026-09-03.
    const fautif = blocsTryCatch('try { const c = await getAdminConfigForRequest() } catch { return [] }')
    expect(fautif).toHaveLength(1)
    expect(fautif[0].rattrapage.includes('estSignalDeRenduDynamique(')).toBe(false)

    // Le correctif.
    const corrige = blocsTryCatch(
      'try { const c = await getAdminConfigForRequest() } catch (e) { if (estSignalDeRenduDynamique(e)) throw e; return [] }'
    )
    expect(corrige[0].rattrapage.includes('estSignalDeRenduDynamique(')).toBe(true)

    // ⚠️ L'INNOCENT : un `catch` autour d'un `pool.query`, comme les deux de
    // `getInventaireStatuts`. Une garde au grain du FICHIER les accusait — donc serait
    // désarmée par lassitude. Le grain juste est le bloc.
    const innocent = blocsTryCatch('try { const r = await pool.query(sql) } catch { return VIDE }')
    expect(innocent[0].essai.includes('getAdminConfigForRequest(')).toBe(false)

    // …et l'imbrication ne trompe pas le compteur d'accolades.
    const imbrique = blocsTryCatch('try { if (a) { b() } await getAdminConfigForRequest() } catch { c() }')
    expect(imbrique).toHaveLength(1)
    expect(imbrique[0].essai.includes('getAdminConfigForRequest(')).toBe(true)
  })

  it('la porte elle-même n’a toujours AUCUN `catch` autour de `headers()`', () => {
    // Le cœur de l'AC1 : c'est ici que l'interdiction est née, elle doit y rester vraie.
    const porte = stripComments(lire('lib/adminConfigEffective.ts'))
    const corps = porte.slice(porte.indexOf('export const getAdminConfigForRequest'))
    expect(corps).toContain('await headers()')
    expect([...corps.matchAll(CATCH_NU)].length).toBe(0)
  })
})

// ─── AC5ter (2ᵉ volet) — le preview n'entre pas non plus dans un cache CROSS-MODULE ───

/**
 * ⛔ **La faute est À CHEVAL SUR DEUX MODULES, et c'est pour cela qu'aucune des trois gardes
 * ne la voyait** (revue adverse du 2026-09-03, cas mesuré dans le dépôt).
 *
 * `region_ref` est une clé PRÉVISUALISABLE. `getRegionRefCdSig()` lit la porte. Son résultat
 * était passé en **argument** à `getCatalogueCached(...)` (`api/especes/catalogue`), un
 * `unstable_cache` dont la clé inclut ses arguments, `revalidate` 24 h. C'est mot pour mot la
 * variante que l'aiguillage qualifie de « pire » : un cache à **cardinalité non bornée**, une
 * entrée par lien partagé, pour un usage à un seul visiteur.
 *
 * ⚠️ La garde AC3 de BAS-0 cherche le mot « preview » **DANS** l'appel `unstable_cache(…)` :
 * ici la valeur arrive par un helper, trois modules plus loin. Elle était verte.
 *
 * Règle imposée ici : **tout fichier qui porte un `unstable_cache` ET lit une clé
 * prévisualisable doit consulter `requetePorteUnPreview()`** — pour s'écarter du cache
 * partagé, jamais pour y entrer.
 */
const LECTEURS_DE_CLES_PREVISUALISABLES = ['getRegionRefCdSig', 'getAdminConfigForRequest']

describe('BAS-1 / AC5ter — ⛔ le preview n’entre pas dans un cache partagé par un DÉTOUR', () => {
  const suspects = fichiersTs(RACINE)
    .map((f) => path.relative(RACINE, f))
    .filter((rel) => {
      const code = stripComments(lire(rel))
      return (
        /\bunstable_cache\s*\(/.test(code) &&
        LECTEURS_DE_CLES_PREVISUALISABLES.some((n) => code.includes(`${n}(`))
      )
    })

  it('la garde voit bien le cas connu (anti-vide) : le catalogue d’espèces', () => {
    // Si ce fichier cesse de matcher, c'est que le motif est devenu aveugle — pas que le
    // problème a disparu.
    expect(suspects).toContain('app/api/especes/catalogue/route.ts')
  })

  it('chacun consulte `requetePorteUnPreview()` pour s’écarter du cache partagé', () => {
    const fautifs = suspects.filter((rel) => !stripComments(lire(rel)).includes('requetePorteUnPreview('))
    expect(
      fautifs,
      'Ces fichiers alimentent un `unstable_cache` avec une valeur qui peut venir du ' +
        `visiteur :\n  ${fautifs.join('\n  ')}\n` +
        '→ consulter `requetePorteUnPreview()` et CONTOURNER le cache en preview. L’y faire ' +
        'entrer remplit un cache partagé d’entrées à cardinalité non bornée, une par lien — ' +
        'et la garde AC3 de BAS-0 reste VERTE dessus (elle n’inspecte que le texte de l’appel).'
    ).toEqual([])
  })
})
