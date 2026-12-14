// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-3-ouverture` (BAS-3) — **T8 : les deux AC NÉGATIFS
 * statiques (AC7 et AC10).**
 *
 * Un AC négatif ne se prouve pas en relisant le diff : il se prouve par une garde qui mord sur
 * un site **NEUF**, celui que personne n'a encore écrit. Les deux fautes visées sont muettes,
 * et l'une d'elles est la pire du lot.
 *
 *  - **AC7** — trois des quinze pages admin (`securite`, `analytics`, `operator/reset-password`)
 *    restent fermées **sans qu'on ait écrit une ligne** : elles portent déjà leur garde `auth()`
 *    propre (G1). C'est une chance, et c'est une chance **fragile** : le prochain développeur
 *    qui verra `const session = await auth(); if (!session) redirect(…)` en tête d'une page
 *    admin la lira comme une redondance du middleware et la retirera « au passage ». Ce qu'un
 *    retrait sur `/admin/securite` publierait : le changement du mot de passe admin, le
 *    formulaire `site_access` qui **éteint le site public entier**, et la zone dangereuse.
 *  - **AC10** — une session FABRIQUÉE ferait passer les trois portes d'un coup, sans toucher
 *    une seule route, et ouvrirait du même geste les quatre écrans qu'on veut fermer. C'est le
 *    raccourci le plus tentant du lot, et la pire décision possible (D10).
 *
 * ⚠️ Le découpage de commentaires est le module PARTAGÉ `src/test/stripComments` : sept copies
 * maison ont déjà rendu six gardiens aveugles dans ce dépôt. Ne pas en écrire une huitième.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'
import { CHEMINS_ADMIN_FERMES_EN_SANDBOX } from '../sandboxAdmin'

const SRC = path.join(__dirname, '..', '..')
const RACINE_ADMIN = path.join(SRC, 'app', 'admin')

/** Toutes les pages `src/app/admin/**\/page.tsx`, en chemins de ROUTE (`/admin/...`). */
function pagesAdmin(): string[] {
  const out: string[] = []
  const parcourir = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name === '__tests__') continue
        parcourir(p)
      } else if (e.name === 'page.tsx') {
        const rel = path.relative(RACINE_ADMIN, path.dirname(p)).split(path.sep).filter(Boolean)
        out.push(['/admin', ...rel].join('/'))
      }
    }
  }
  parcourir(RACINE_ADMIN)
  return out.sort()
}

const lire = (route: string) => {
  const sousChemin = route.replace(/^\/admin\/?/, '')
  const f = path.join(RACINE_ADMIN, sousChemin, 'page.tsx')
  return stripComments(fs.readFileSync(f, 'utf8'))
}

/**
 * ⛔ **Le CLASSEMENT, exigé page par page (AC7).**
 *
 * Trois régimes, et un seul est « ça marche tout seul » :
 *  - `ouverte-gardee` : garde `auth()` propre, LEVÉE pour le bac à sable. Une seule page —
 *    l'accueil, qui est la porte d'entrée de la démonstration.
 *  - `fermee` : garde `auth()` propre, MAINTENUE. Le bac à sable ne doit jamais l'ouvrir.
 *  - `ouverte-sans-garde` : aucune garde propre, la page dépend du seul middleware (11 pages).
 *  - `publique` : `login` / `change-password`, publiques par construction.
 *
 * ⚠️ **Une page admin NEUVE doit forcer un classement** : la garde de complétude ci-dessous
 * rougit tant que son auteur ne s'est pas prononcé. C'est tout l'objet de ce test — décider
 * « ouverte ou fermée ? » est une question de produit, jamais un défaut de compilation.
 */
const CLASSEMENT: Record<string, 'ouverte-gardee' | 'fermee' | 'ouverte-sans-garde' | 'publique'> = {
  '/admin': 'ouverte-gardee',
  '/admin/analytics': 'fermee',
  '/admin/carte': 'ouverte-sans-garde',
  '/admin/change-password': 'publique',
  '/admin/couleurs': 'ouverte-sans-garde',
  // Story backlog-admin-14a (AC-BAS-1) — la navigation par monde : quatre pages disparaissent
  // (`fonctionnalites`, `statistiques`, `arbre-vivant`, `editorial`, redirigées en 308), dix
  // arrivent, toutes sans garde propre (aucune n'appelle `auth()` elle-même).
  '/admin/especes': 'ouverte-sans-garde',
  '/admin/especes/fiche': 'ouverte-sans-garde',
  '/admin/especes/graphiques': 'ouverte-sans-garde',
  '/admin/fiches': 'ouverte-sans-garde',
  '/admin/fonctions-en-test': 'ouverte-sans-garde',
  '/admin/identite': 'ouverte-sans-garde',
  '/admin/login': 'publique',
  '/admin/operator/reset-password': 'fermee',
  '/admin/partage': 'ouverte-sans-garde',
  '/admin/perimetre': 'ouverte-sans-garde',
  '/admin/securite': 'fermee',
  '/admin/territoires': 'ouverte-sans-garde',
  '/admin/territoires/boutons-et-filtres': 'ouverte-sans-garde',
  '/admin/territoires/carte-accueil': 'ouverte-sans-garde',
  '/admin/territoires/graphiques': 'ouverte-sans-garde',
  '/admin/textes': 'ouverte-sans-garde',
}

describe('BAS-3 / AC7 — toute page admin est CLASSÉE, ouverte ou fermée', () => {
  it('la découverte voit bien des pages (sinon tout ce fichier passerait à vide)', () => {
    expect(pagesAdmin().length).toBeGreaterThanOrEqual(15)
  })

  it('⛔ aucune page NEUVE non classée (c’est ce test qui force la décision)', () => {
    const nonClassees = pagesAdmin().filter((r) => !(r in CLASSEMENT))
    expect(
      nonClassees,
      'Page(s) admin sans classement bac à sable :\n  ' + nonClassees.join('\n  ') +
        '\n→ ajouter chacune à CLASSEMENT en répondant : cette page doit-elle être atteignable ' +
        'SANS authentification sur l’instance de démonstration ? Si oui, vérifier qu’elle ne ' +
        'publie ni secret, ni action à effet.'
    ).toEqual([])
  })

  it('⛔ aucune entrée de CLASSEMENT ne désigne une page DISPARUE (sinon la garde ment)', () => {
    const fantomes = Object.keys(CLASSEMENT).filter((r) => !pagesAdmin().includes(r))
    expect(fantomes, `Entrées orphelines :\n  ${fantomes.join('\n  ')}`).toEqual([])
  })

  it('les 3 écrans FERMÉS du classement sont EXACTEMENT ceux de `CHEMINS_ADMIN_FERMES_EN_SANDBOX`', () => {
    // ⛔ Deux listes divergeraient en silence : celle-ci décide de la GARDE, l'autre du
    // MASQUAGE de l'entrée de sidebar (AC18). Un écran fermé mais toujours lié, ou lié mais
    // ouvert, sont les deux moitiés de la même faute.
    const fermees = Object.entries(CLASSEMENT).filter(([, r]) => r === 'fermee').map(([p]) => p)
    expect(fermees.sort()).toEqual([...CHEMINS_ADMIN_FERMES_EN_SANDBOX].sort())
  })
})

describe('les trois pages fermées gardent leur garde de session et ne connaissent pas le bac à sable', () => {
  const fermees = Object.entries(CLASSEMENT).filter(([, r]) => r === 'fermee').map(([p]) => p)

  // La garde est `sessionAdmin()` : elle appelle `auth()` puis refuse une session révoquée.
  it.each(fermees)('%s appelle `sessionAdmin()` et redirige vers /admin/login', (route) => {
    const code = lire(route)
    expect(code, `${route} a perdu son appel à sessionAdmin()`).toMatch(/await\s+sessionAdmin\s*\(\s*\)/)
    expect(code, `${route} lit la session sans la garde unique`).not.toMatch(/await\s+auth\s*\(\s*\)/)
    expect(code, `${route} ne redirige plus vers la connexion`).toMatch(/redirect\(\s*['"]\/admin\/login/)
  })

  it.each(fermees)('⛔ %s n’ouvre AUCUNE porte au bac à sable', (route) => {
    // La faute visée : « harmoniser » ces trois pages avec l'accueil, par symétrie apparente.
    const code = lire(route)
    expect(code, `${route} a été ouverte au bac à sable`).not.toMatch(/estSandboxAnonyme|isSandboxAdminEnabled|SANDBOX_ADMIN/)
  })
})

describe('BAS-3 / AC7 — l’accueil est la SEULE page à garde propre qui s’ouvre', () => {
  it('/admin appelle `sessionAdmin()` ET consulte le bac à sable', () => {
    const code = lire('/admin')
    expect(code).toMatch(/await\s+sessionAdmin\s*\(\s*\)/)
    expect(code, 'l’accueil ne consulte plus le bac à sable : /admin redirigerait encore').toMatch(
      /estSandboxAnonyme/
    )
  })

  it('les pages sans garde propre n’en ont toujours pas (elles dépendent du middleware)', () => {
    // Contrôle de l'hypothèse G1 : si l'une d'elles se met à rediriger vers /admin/login, le
    // bac à sable perd un écran SANS que rien ne casse — la page part, simplement.
    const fautives = Object.entries(CLASSEMENT)
      .filter(([, r]) => r === 'ouverte-sans-garde')
      .map(([p]) => p)
      .filter((route) => /redirect\(\s*['"]\/admin\/login/.test(lire(route)))
    expect(
      fautives,
      'Ces pages ont acquis une garde qui les FERME au bac à sable :\n  ' + fautives.join('\n  ') +
        '\n→ soit la lever comme sur l’accueil (`estSandboxAnonyme`), soit les reclasser `fermee`.'
    ).toEqual([])
  })
})

// ─── AC10 : ⛔ AUCUNE session fabriquée ──────────────────────────────────────

/**
 * Les formes qu'une session fabriquée prendrait.
 *
 * ⛔ **Les trois premiers motifs ont été mesurés AVEUGLES à la faute exacte de D10** (revue
 * adverse, 2026-09-03). La sonde qui l'a prouvé, écrite comme un
 * développeur l'écrirait vraiment, laissait la suite ENTIÈREMENT VERTE :
 *
 * ```ts
 * export async function sessionOuSandbox() {
 *   const s = await auth()
 *   if (s) return s
 *   return isSandboxAdminEnabled() ? { user: { name: 'demo', isOperator: true } } : null
 * }
 * ```
 *
 * C'est mot pour mot l'usurpation que D10 interdit, et aucun des trois motifs ne la voyait :
 * le premier exige une variable **littéralement nommée `session`**, et un `return { user: … }`
 * (ou un `?? { user: … }`, ou une branche de ternaire) n'est couvert par aucun. Un contrôle
 * anti-tautologie dont les cas sont choisis pour matcher les motifs qu'il vérifie ne prouve
 * rien : il faut y écrire la faute telle qu'elle serait écrite, pas telle que la regex l'attend.
 *
 * ⇒ Le 4ᵉ motif est **délibérément LARGE** : tout objet littéral portant une clé `user`, où
 * qu'il soit. Coût mesuré sur l'arbre réel : **1 seule occurrence**, le fichier d'augmentation
 * de types `src/types/next-auth.d.ts` — d'où l'exclusion des déclarations (voir `fichiersSrc`).
 */
const MOTIFS_SESSION_FABRIQUEE: [string, RegExp][] = [
  ['littéral affecté à une variable `session`', /\bsession\s*(?::[^=\n]*)?=\s*\{/i],
  ['assertion `as Session`', /\bas\s+Session\b/],
  ['`auth` redéfini en fabrique locale', /\bauth\s*[:=]\s*(?:async\s*)?\([^)]*\)\s*=>/],
  ['objet littéral portant une clé `user` (return / ?? / ternaire — la forme NATURELLE)', /\{\s*user\s*:/],
]

/** Valve bornée À LA LIGNE, raison obligatoire (patron `espece-key-exempt`). */
const VALVE = /sandbox-session-exempt:/

function fichiersSrc(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules' || e.name === 'test') continue
      fichiersSrc(p, acc)
      // ⚠️ Les fichiers de DÉCLARATION sont écartés : ils ne portent aucun code exécutable,
      // donc ils ne peuvent pas fabriquer de session — et `src/types/next-auth.d.ts` est la
      // SEULE occurrence légitime du 4ᵉ motif dans tout l'arbre (mesuré).
    } else if (/\.tsx?$/.test(e.name) && !/\.d\.ts$/.test(e.name)) acc.push(p)
  }
  return acc
}

describe('BAS-3 / AC10 (négatif) — aucune session n’est FABRIQUÉE dans `src/**`', () => {
  const fichiers = fichiersSrc(SRC)

  it('le scan voit bien des fichiers (sinon la garde passerait à vide)', () => {
    expect(fichiers.length).toBeGreaterThan(100)
  })

  it('⛔ aucun fichier de production ne construit d’objet de session ni ne redéfinit `auth`', () => {
    const fautifs: string[] = []
    for (const f of fichiers) {
      const brut = fs.readFileSync(f, 'utf8')
      const lignesBrutes = brut.split('\n')
      const lignes = stripComments(brut).split('\n')
      lignes.forEach((ligne, i) => {
        if (VALVE.test(lignesBrutes[i])) return // valve bornée à CETTE ligne
        for (const [nom, motif] of MOTIFS_SESSION_FABRIQUEE) {
          if (motif.test(ligne)) {
            fautifs.push(`${path.relative(SRC, f)}:${i + 1} (${nom}) :: ${ligne.trim().slice(0, 100)}`)
          }
        }
      })
    }
    expect(
      fautifs,
      'Session FABRIQUÉE (D10) — le raccourci qui ouvre les quatre écrans fermés d’un coup :\n  ' +
        fautifs.join('\n  ') +
        '\n→ `auth()` répond à « QUI écrit » ; une session factice répondrait « l’administrateur » ' +
        'à une question posée par un inconnu, et ferait passer `generateTempPassword`, les deux ' +
        'Server Actions de /admin/securite, et toute garde future écrite par quelqu’un qui ignore ' +
        'ce chantier. Le bac à sable est un SECOND PRÉDICAT, EN OU. ' +
        '\n→ Valve bornée à la ligne si le cas est légitime : `sandbox-session-exempt: <raison>`.'
    ).toEqual([])
  })

  it('⚠️ contrôle anti-tautologie : la garde MORD sur une fausse session écrite pour l’occasion', () => {
    // Sans ce contrôle, les assertions ci-dessus seraient décoratives — c'est exactement ce
    // qui est arrivé à d'autres gardiens de ce dépôt.
    const fautes = [
      'const session = { user: { name: "admin", isOperator: true } }',
      'const session: Session = { user: {} }',
      'return sandbox ? ({ user: { name: "demo" } } as Session) : await auth()',
      'const auth = async () => ({ user: { name: "demo" } })',
      // ⛔ Les quatre formes que les trois premiers motifs laissaient passer (sonde de revue
      // adverse, 2026-09-03). Elles ne nomment jamais de variable `session`, n'assertent rien
      // et ne redéfinissent pas `auth` — ce sont pourtant EXACTEMENT les usurpations de D10.
      "return isSandboxAdminEnabled() ? { user: { name: 'demo', isOperator: true } } : null",
      'return sandbox ? { user: { name: "demo" } } : await auth()',
      'const s = (await auth()) ?? { user: { isOperator: true } }',
      'if (!s) return { user: {} }',
    ]
    for (const faute of fautes) {
      const vue = MOTIFS_SESSION_FABRIQUEE.some(([, m]) => m.test(faute))
      expect(vue, `motif NON détecté : ${faute}`).toBe(true)
    }
  })

  it('⚠️ …et elle ne CRIE PAS sur les formes légitimes', () => {
    // Une garde qui accuse un innocent finit désactivée « parce qu'elle crie tout le temps ».
    const innocents = [
      'const session = await auth()',
      'const sandbox = estSandboxAnonyme(session)',
      'if (!session) redirect("/admin/login")',
      'const isOperator = session?.user?.isOperator === true',
      'const sandbox = estSandboxAnonyme(session)',
      'return Boolean(session)',
      'if (session) return null',
    ]
    for (const ok of innocents) {
      const vue = MOTIFS_SESSION_FABRIQUEE.some(([, m]) => m.test(ok))
      expect(vue, `faux positif sur : ${ok}`).toBe(false)
    }
  })
})
