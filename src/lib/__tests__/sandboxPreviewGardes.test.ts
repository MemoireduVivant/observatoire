// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-0-transport` (BAS-0) — les TROIS AC NÉGATIFS.
 *
 * Un AC négatif ne se prouve pas en relisant le diff : il se prouve par une garde qui
 * mord sur un site NEUF, celui que personne n'a encore écrit. Les trois fautes visées
 * sont **muettes** — aucune ne lève, aucune ne rougit naturellement, et chacune produit
 * un symptôme qui sera rapporté des semaines plus tard, loin d'ici.
 *
 *  - **AC3** : un preview qui entre dans `unstable_cache` sert la configuration d'un
 *    visiteur à **tous les autres**. Rien ne casse à la première requête.
 *  - **AC5** : une garde `NODE_ENV !== 'production'` sur le flag sandbox a l'air d'une
 *    correction évidente (c'est l'idiome des `BETA_*`) et rend le bac à sable inerte
 *    **exactement là où il doit vivre** : l'instance de démonstration tourne en prod.
 *  - **AC7** : un cookie sur le chemin preview crée un état invisible et indébogable.
 *
 * ⚠️ Le découpage de commentaires est le module PARTAGÉ `src/test/stripComments` : sept
 * copies maison ont déjà rendu six gardiens aveugles dans ce dépôt (dont une des cinq
 * graines). Ne pas le ré-inliner.
 */
import { describe, it, expect, vi } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

const RACINE = path.join(__dirname, '..', '..')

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

const lire = (rel: string) => stripComments(fs.readFileSync(path.join(RACINE, rel), 'utf8'))

// ─── AC3 ─────────────────────────────────────────────────────────────────────

/** Le texte complet d'un appel `unstable_cache(…)`, parenthèses équilibrées. */
function appelsUnstableCache(code: string): string[] {
  const out: string[] = []
  const RE = /\bunstable_cache\s*\(/g
  let m: RegExpExecArray | null
  while ((m = RE.exec(code)) !== null) {
    let prof = 1
    let i = m.index + m[0].length
    for (; i < code.length && prof > 0; i++) {
      if (code[i] === '(') prof++
      else if (code[i] === ')') prof--
    }
    out.push(code.slice(m.index, i))
  }
  return out
}

/** Vrai si un appel `unstable_cache(…)` mentionne le preview, sous quelque forme que ce soit. */
const laisseEntrerLePreview = (appel: string) => /preview/i.test(appel)

describe('BAS-0 / AC3 — aucun preview n’entre dans `unstable_cache`', () => {
  const cibles = fichiersTs(RACINE).filter((f) => appelsUnstableCache(stripComments(fs.readFileSync(f, 'utf8'))).length > 0)

  it('la garde voit bien des appels réels (sinon elle passerait à vide)', () => {
    // Sans ce contrôle, un renommage de `unstable_cache` rendrait la garde verte ET aveugle.
    expect(cibles.length).toBeGreaterThanOrEqual(2)
  })

  it('aucun appel `unstable_cache(…)` de `src/**` ne mentionne le preview', () => {
    const fautifs: string[] = []
    for (const f of cibles) {
      for (const appel of appelsUnstableCache(stripComments(fs.readFileSync(f, 'utf8')))) {
        if (laisseEntrerLePreview(appel)) fautifs.push(`${path.relative(RACINE, f)} :: ${appel.slice(0, 120)}`)
      }
    }
    expect(
      fautifs,
      'Un preview est entré dans un cache CROSS-REQUÊTE, partagé par tous les visiteurs :\n  ' +
        fautifs.join('\n  ') +
        '\n→ l’aiguillage est `getEffectiveAdminConfig` (src/lib/adminConfigEffective.ts). ' +
        'Si le coût de la lecture live devient visible, la réponse est `cache()` de React ' +
        '(mémoïsation PAR REQUÊTE), jamais `unstable_cache`.'
    ).toEqual([])
  })

  it('⚠️ contrôle anti-tautologie : le détecteur reconnaît bien la faute', () => {
    // On rejoue les deux formes de la faute. Si le détecteur les laisse passer, les
    // assertions ci-dessus sont décoratives.
    const parArgument = appelsUnstableCache("const c = unstable_cache(async (preview) => f(preview), ['admin-config'])")
    const parCle = appelsUnstableCache("const c = unstable_cache(async () => f(), ['admin-config', previewKey])")
    expect(parArgument).toHaveLength(1)
    expect(parCle).toHaveLength(1)
    expect(laisseEntrerLePreview(parArgument[0])).toBe(true)
    expect(laisseEntrerLePreview(parCle[0])).toBe(true)
    // …et qu'il ne crie pas sur la forme légitime.
    expect(laisseEntrerLePreview(appelsUnstableCache("unstable_cache(async () => getAdminConfig(), ['admin-config'])")[0])).toBe(false)
  })

  it('`getAdminConfigCached` reste une fabrique SANS argument (aucune clé par visiteur possible)', () => {
    const code = lire('lib/adminConfig.ts')
    // Une fabrique qui prendrait un argument est la porte par laquelle une clé de cache
    // à cardinalité non bornée entrerait — une entrée par lien partagé.
    expect(code).toMatch(/getAdminConfigCached\s*=\s*unstable_cache\(\s*async\s*\(\s*\)\s*=>/)
  })

  it('aucun call-site de `src/**` n’appelle `getAdminConfigCached` avec un argument', () => {
    const fautifs: string[] = []
    for (const f of fichiersTs(RACINE)) {
      const code = stripComments(fs.readFileSync(f, 'utf8'))
      const RE = /getAdminConfigCached\s*\(([^)]*)\)/g
      let m: RegExpExecArray | null
      while ((m = RE.exec(code)) !== null) {
        if (m[1].trim() !== '') fautifs.push(`${path.relative(RACINE, f)} :: ${m[0]}`)
      }
    }
    expect(fautifs, `Appels paramétrés du cache PARTAGÉ :\n  ${fautifs.join('\n  ')}`).toEqual([])
  })
})

// ─── AC5 ─────────────────────────────────────────────────────────────────────

describe('BAS-0 / AC5 — ⛔ AUCUNE garde `NODE_ENV` sur le flag sandbox', () => {
  it('`sandboxAdmin.ts` ne lit JAMAIS NODE_ENV', () => {
    // Ce n'est PAS un oubli, c'est la décision 4. Le réflexe du dépôt (envBetaFlag,
    // src/lib/betaFeatures.ts) est de rendre un override inerte en production. Ici ce
    // serait une erreur : **l'instance de démonstration tourne en production**. La
    // garde rendrait le bac à sable inerte exactement là où il doit vivre.
    expect(lire('lib/sandboxAdmin.ts')).not.toMatch(/NODE_ENV/)
  })

  /**
   * Bornage du CORPS d'`authMiddleware` — la fenêtre où la décision du bac à sable vit
   * depuis BAS-3 (D8).
   *
   * ⚠️ **La fenêtre a DÉMÉNAGÉ, l'intention non.** BAS-0 bornait « du début de la branche
   * `isAdminRoute` jusqu'à `authMiddleware` », parce que le flag y était lu sans effet.
   * BAS-3 a déplacé la décision DANS `authMiddleware`, seul endroit où `req.auth` est connu,
   * donc seul endroit où l'on peut distinguer « anonyme en bac à sable » d'« exploitant
   * connecté ». Ce test suit la décision ; il n'est ni supprimé, ni élargi au fichier entier
   * — `proxy.ts` ne contient aucun `NODE_ENV` aujourd'hui, une telle assertion serait
   * vraie par accident et morte demain.
   */
  const fenetreAuthMiddleware = (code: string): string => {
    const iDebut = code.indexOf('const authMiddleware')
    expect(iDebut, 'authMiddleware est introuvable : la garde ne borne plus rien').toBeGreaterThan(-1)
    const iFin = code.indexOf('export default function proxy', iDebut)
    expect(iFin, 'la fin d’authMiddleware est introuvable : la fenêtre couvrirait tout le fichier').toBeGreaterThan(iDebut)
    return code.slice(iDebut, iFin)
  }

  it('le CORPS d’`authMiddleware` lit le flag et ne le conditionne pas à NODE_ENV', () => {
    // ⚠️ Première version de cette garde, morte à la livraison (revue adverse 2026-09-03) :
    // elle cherchait `isSandboxAdminEnabled` par `findIndex` et tombait sur la ligne
    // d'IMPORT (l. 6), puis inspectait une fenêtre de ±6 lignes — c'est-à-dire le bloc
    // d'imports. Un `if (process.env.NODE_ENV !== 'production')` posé au vrai point
    // d'insertion, la « correction évidente » que l'AC5 existe pour empêcher, passait AU
    // VERT. On borne donc sur le CORPS d'une fonction nommée, jamais sur une distance.
    const corps = fenetreAuthMiddleware(lire('proxy.ts'))
    expect(corps, 'le flag n’est plus lu DANS `authMiddleware` (BAS-3, D8)').toMatch(
      /isSandboxAdminEnabled\(\)/
    )
    expect(corps).not.toMatch(/NODE_ENV/)
  })

  it('⚠️ contrôle anti-tautologie : la garde AC5 mord vraiment sur la faute', () => {
    // On rejoue la « correction évidente » DANS la nouvelle fenêtre et on exige que le
    // bornage la voie. Sans ce contrôle, un bornage qui rate sa cible resterait vert.
    const faute = [
      'const authMiddleware = auth((req) => {',
      '  if (!req.auth) {',
      "    if (process.env.NODE_ENV !== 'production' && isSandboxAdminEnabled()) return response",
      '  }',
      '})',
      '',
      'export default function proxy(req, event) {}',
    ].join('\n')
    const corps = fenetreAuthMiddleware(faute)
    expect(corps).toMatch(/isSandboxAdminEnabled\(\)/)
    expect(corps).toMatch(/NODE_ENV/)
    // …et la fenêtre s'ARRÊTE bien au middleware principal : un NODE_ENV posé APRÈS ne doit
    // pas la faire rougir par accident (sinon la garde accuserait un innocent et serait
    // désactivée « parce qu'elle crie tout le temps »).
    const innocent = faute + "\nconst x = process.env.NODE_ENV"
    expect(fenetreAuthMiddleware(innocent)).not.toMatch(/const x = process\.env\.NODE_ENV/)
  })

  it('⛔ le flag est lu par accès LITTÉRAL, jamais par indexation dynamique', () => {
    // `process.env[UNE_CONSTANTE]` n'est PAS substitué statiquement par les bundlers :
    // le flag rendrait `undefined` dans le bundle edge, c'est-à-dire en production sur
    // l'instance de démonstration — exactement là où il doit vivre. Muet, et invisible
    // aux tests Vitest, qui tournent en Node.
    const code = lire('lib/sandboxAdmin.ts')
    expect(code).toMatch(/process\.env\.SANDBOX_ADMIN_ENABLED\b/)
    expect(code).not.toMatch(/process\.env\s*\[/)
  })

  it('le flag est ACTIF quand NODE_ENV vaut production (c’est tout l’enjeu)', async () => {
    // Preuve de COMPORTEMENT, pas de forme : une garde statique seule serait
    // contournable par un `process.env['NODE' + '_ENV']`.
    const { isSandboxAdminEnabled } = await import('../sandboxAdmin')
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('SANDBOX_ADMIN_ENABLED', '1')
    try {
      expect(isSandboxAdminEnabled()).toBe(true)
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('une valeur inattendue ne l’allume pas (aucune coercition truthy)', async () => {
    const { isSandboxAdminEnabled } = await import('../sandboxAdmin')
    try {
      for (const v of ['oui', '0', 'false', 'yes', '', 'TRUE']) {
        vi.stubEnv('SANDBOX_ADMIN_ENABLED', v)
        expect(isSandboxAdminEnabled(), `valeur ${JSON.stringify(v)}`).toBe(false)
      }
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('⛔ le flag n’est JAMAIS préfixé NEXT_PUBLIC_ (il serait lisible par tous)', () => {
    expect(lire('lib/sandboxAdmin.ts')).not.toMatch(/NEXT_PUBLIC_/)
    expect(lire('proxy.ts')).not.toMatch(/NEXT_PUBLIC_SANDBOX/)
  })
})

// ─── AC7 ─────────────────────────────────────────────────────────────────────

describe('BAS-0 / AC7 — ⛔ aucun cookie sur la chaîne preview', () => {
  it.each(['lib/previewTransport.ts', 'lib/adminConfigEffective.ts', 'proxy.ts'])(
    '%s ne pose aucun cookie',
    (rel) => {
      // Décision 1 : le cookie est refusé parce qu'il est une ÉCRITURE et un état
      // INVISIBLE — le visiteur revient trois jours plus tard sur l'URL nue et voit
      // une instance déformée sans comprendre pourquoi.
      const code = lire(rel)
      expect(code).not.toMatch(/cookies\s*\(/)
      expect(code).not.toMatch(/\.cookies\.set\b/)
      expect(code).not.toMatch(/[Ss]et-[Cc]ookie/)
    }
  )
})

// ─── Discipline edge ─────────────────────────────────────────────────────────

describe('BAS-0 — `previewTransport.ts` reste edge-safe', () => {
  it.each([
    ['import statique', /^\s*import\s/m],
    ['import dynamique `import(`', /\bimport\s*\(/],
    ['re-export `export … from`', /\bexport\b[^\n]*\bfrom\s*['"]/],
    ['`require(`', /\brequire\s*\(/],
  ])('⛔ zéro dépendance (%s) : sa fermeture transitive entre dans le bundle du middleware', (_cas, motif) => {
    // Un seul lien de trop y ferait entrer `adminSchemas` → `adminConfig` → `pool`.
    // ⚠️ La garde d'origine ne testait que `/^\s*import\s/m` : `export { x } from './adminSchemas'`
    // et `await import('zod')` la traversaient au vert (revue adverse 2026-09-03), alors qu'ils
    // tirent exactement la même fermeture. L'échec réel serait un build edge cassé, « réparé »
    // par la mauvaise porte — en rendant `parsePreviewParam` edge-compatible, donc en repliant
    // tout `adminSchemas` dans le middleware.
    expect(lire('lib/previewTransport.ts')).not.toMatch(motif)
  })

  it('n’utilise ni `Buffer`, ni `pool`, ni Zod', () => {
    const code = lire('lib/previewTransport.ts')
    expect(code).not.toMatch(/\bBuffer\b/)
    expect(code).not.toMatch(/\bpool\b/)
    expect(code).not.toMatch(/\bz\./)
  })

  it('le middleware n’importe QUE des modules edge-safe', () => {
    // `parsePreviewParam` est Node-only (Buffer + Zod + chaîne vers `pool`) : l'importer
    // ici casserait le build edge — bruyamment, mais la réparation tentante serait de
    // « rendre parsePreviewParam edge-compatible », ce qui replierait tout adminSchemas
    // dans le middleware. La bonne réponse est ce module-ci.
    const code = lire('proxy.ts')
    expect(code).not.toMatch(/from\s+'@\/lib\/parsePreviewParam'/)
    expect(code).not.toMatch(/from\s+'@\/lib\/adminConfig/)
  })
})
