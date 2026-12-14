// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-11-capture-par-geste` (BAS-11) — **GARDES STATIQUES de la
 * capture par geste** (T6 : AC11, AC12, AC13, D6, D7).
 *
 * ## ⛔ Pourquoi une garde de CLASSE et pas un correctif d'écran
 *
 * Le retour terrain du 2026-09-12 signalait `/admin/carte`. L'inventaire mené pour l'instruire a
 * trouvé **une seconde surface atteinte du même défaut** (`saveStatInfo`, sur
 * `/admin/statistiques`) que personne n'avait signalée, et **une troisième** classée par la
 * fermeture de son écran. Corriger l'exemplaire signalé aurait donc corrigé un tiers d'un défaut
 * de famille — et **le prochain bouton multi-écritures rejouerait la même vérité partielle,
 * sans que personne ne le voie.**
 *
 * ## Les trois rideaux, et ce que coûterait leur absence
 *
 * | Rideau | Ce qu'il scanne | Ce que coûterait son absence |
 * |---|---|---|
 * | H1 | le **motif d'écriture** (`method: POST/PUT/DELETE/PATCH`, `sendBeacon`) hors `useAdminConfig.save` | une écriture ajoutée demain serait refusée proprement, jamais capturée, **jamais nommée** — décompte rassurant, réglage jeté, aucun bruit |
 * | H2 | le **classement** de chaque route d'écriture (mappée, ou valve motivée) | ⛔ le plus discret : une route non mappée produit `null`, donc un no-op — c'est-à-dire le **silence d'origine**, obtenu sans rien casser |
 * | H3 | l'**unicité de la porte** : qui déclare, et qui publie | deux déclarations recopiées dans deux écrans divergeraient au troisième (D2), et le rideau D de BAS-4 interdit déjà aux écrans de toucher l'accumulateur |
 *
 * ## ⛔ La garde s'ancre sur le MOTIF D'ÉCRITURE, jamais sur un grep de `Promise.all` (D6)
 *
 * Deux raisons, et chacune suffit :
 *
 * - Un bouton peut lancer deux écritures **séquentielles** — `PartagePageClient.tsx` en est déjà
 *   un cas, avec un commentaire qui explique pourquoi il n'utilise pas `Promise.all`. Une garde
 *   sur `Promise.all` serait aveugle à lui.
 * - `docs/admin-config/bac-a-sable-et-preview.md` consigne déjà la leçon dans les deux sens : *« l'inventaire d'origine avait été
 *   établi par `grep "from 'next/link'"`, méthode structurellement aveugle aux ancres et aux
 *   redirections. Ne jamais inventorier une famille de liens par le seul import qu'elle utilise
 *   aujourd'hui. »*
 *
 * ⚠️ **Et le motif mord sur ce que le dépôt n'utilise pas encore** (`DELETE`, `PATCH`,
 * `sendBeacon`), sur le patron du rideau de `previewFetchCablage.test.ts` : *« ce rideau-là ne
 * mord sur rien et c'est sa fonction »*. L'inventaire par la primitive d'aujourd'hui est
 * structurellement aveugle au canal de demain.
 *
 * ## ⚠️ Ce que ces rideaux NE couvrent pas, écrit pour ne pas le croire couvert
 *
 * Une **Server Action** n'est pas un `fetch` : elle ne porte aucun `method:`, et aucun rideau ici
 * ne la voit. Les deux du dépôt vivent sur `/admin/securite`, écran nommément fermé en bac à
 * sable (`CHEMINS_ADMIN_FERMES_EN_SANDBOX`) et portant sa propre garde `auth()`. Le jour où une
 * Server Action écrirait de la configuration depuis un écran OUVERT, il faudrait un quatrième
 * rideau — ce n'est pas une omission, c'est une frontière.
 *
 * Valve : `capture-geste-exempt: <raison>`, sur la ligne ou dans le commentaire attenant.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'
import { MARQUEUR_PAR_ROUTE, marqueurDeLaRoute } from '@/lib/sandboxNonPortable'
import { CHEMINS_ADMIN_FERMES_EN_SANDBOX } from '@/lib/sandboxAdmin'

const SRC = path.resolve(__dirname, '..', '..')
const VALVE = /capture-geste-exempt:\s*\S/

/** Le point d'accrochage UNIQUE : l'helper d'échec de la couche de données (T1, AC10). */
const HELPER = 'rejeterEchecEcritureAdmin('
const COUCHE_DE_DONNEES = 'lib/data/admin.ts'
/** Le second point de capture, celui de BAS-4 : il porte sa propre collecte, pas de marqueur. */
const CAPTEUR = 'hooks/useAdminConfig.ts'

const lire = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8')
/** ⚠️ `stripComments` préserve les OFFSETS à l'identique : ligne N brute ↔ ligne N propre. */
const propre = (rel: string) => stripComments(lire(rel))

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

/**
 * **Le motif d'ÉCRITURE**, et il est délibérément plus large que ce que le dépôt écrit (AC12).
 *
 * ⛔ Il ne cherche pas `fetch(` : une écriture peut passer par un wrapper, un client HTTP, ou
 * `sendBeacon`. Ce qui la caractérise est la **méthode** — ou la primitive de transport.
 */
const MOTIF_ECRITURE = /method:\s*['"](?:POST|PUT|DELETE|PATCH)['"]|\bsendBeacon\s*\(/

/**
 * La valve vaut sur la ligne, ou n'importe où dans le **bloc de commentaire ATTENANT**.
 *
 * ⛔ **Attenant, jamais une fenêtre de N lignes** (corrigé à l'écriture du rideau, et la faute
 * était instructive) : une fenêtre de trois lignes ne voyait pas la valve de
 * `resetAdminConfig`, dont la justification en prend cinq — c'est-à-dire qu'elle punissait la
 * valve la MIEUX motivée du dépôt, et aurait poussé à l'écrire courte. Or la valve de D7 doit
 * **citer une constante et expliquer** ; une garde qui récompense le laconisme obtient des
 * valves qui n'expliquent rien.
 */
function valveAutour(brutes: string[], index: number): boolean {
  if (VALVE.test(brutes[index] ?? '')) return true
  for (let i = index - 1; i >= 0; i -= 1) {
    const ligne = (brutes[i] ?? '').trim()
    // On remonte tant qu'on est dans le commentaire COLLÉ à la ligne : une ligne de code, ou
    // une ligne vide, ferme le bloc — sinon la valve d'une écriture voisine libérerait celle-ci.
    if (!ligne.startsWith('//') && !ligne.startsWith('*') && !ligne.startsWith('/*')) break
    if (VALVE.test(ligne)) return true
  }
  return false
}

// ─── H1 — toute écriture admin emprunte le point d'accrochage, ou se déclare ──

describe('BAS-11 / AC11 · H1 — ⛔ aucune écriture admin ne peut rester non capturée', () => {
  /**
   * Les **unités d'écriture** de la couche de données : ses fonctions de premier niveau.
   *
   * ⛔ **Par unité, jamais par fichier ni par comptage.** « Le fichier appelle le helper quelque
   * part » resterait vert sur une quatrième fonction de mutation qui ne l'appellerait pas ; et un
   * comptage (`appels >= écritures`) se laisserait berner par deux appels dans une même fonction.
   * C'est la leçon du compteur de virgules de `statutsPreferenceCablage` : une garde qui compte
   * au lieu de délimiter laisse filer exactement ce qu'elle existe pour attraper.
   *
   * ⛔ **Et la borne reconnaît la DÉCLARATION, pas le mot-clé `function`** (correctif de revue
   * adverse, 2026-09-12 — sonde exécutée, VERTE avant le correctif). La première écriture ne
   * bornait que sur `function NOM` : une quatrième mutation écrite
   * `export const saveX = async () => { fetch(…, { method: 'PUT' }) }` n'était donc **pas une
   * unité**, son corps était absorbé dans celui de la déclaration `function` PRÉCÉDENTE — et
   * comme cette voisine, elle, appelle le helper, le filtre `corps.includes(HELPER)` l'absolvait.
   * ⚠️ C'est la faute du compteur de virgules dans sa forme exacte, un cran plus haut : la garde
   * délimitait bien, mais sur une silhouette syntaxique au lieu de la frontière réelle. Le style
   * fléché est majoritaire dans la moitié du dépôt ; l'écriture qui traversait les trois rideaux
   * sans un mot était donc à une convention d'écriture près.
   */
  function unitesDEcriture(rel: string): { nom: string; corps: string; premiereLigne: number }[] {
    const src = propre(rel)
    const bornes: { nom: string; index: number }[] = []
    // Toute déclaration de PREMIER NIVEAU (`(?:^|\n)` sans indentation possible) : `function`,
    // mais aussi `const`/`let`/`var` — fléchée, `function` anonyme, ou n'importe quelle valeur.
    const MOTIF_BORNE =
      /(?:^|\n)(?:export\s+)?(?:(?:async\s+)?function\s+([A-Za-z_$][\w$]*)|(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*[:=])/g
    for (const m of src.matchAll(MOTIF_BORNE)) {
      bornes.push({ nom: m[1] ?? m[2], index: m.index! })
    }
    return bornes.map((b, i) => ({
      nom: b.nom,
      corps: src.slice(b.index, bornes[i + 1]?.index ?? src.length),
      premiereLigne: src.slice(0, b.index).split('\n').length - 1,
    }))
  }

  it(`chaque fonction d’écriture de ${COUCHE_DE_DONNEES} passe par le point d’accrochage`, () => {
    const brutes = lire(COUCHE_DE_DONNEES).split('\n')
    const fautives = unitesDEcriture(COUCHE_DE_DONNEES)
      .filter((u) => MOTIF_ECRITURE.test(u.corps))
      .filter((u) => {
        if (u.corps.includes(HELPER)) return false
        const lignes = u.corps.split('\n').length
        for (let i = u.premiereLigne; i < u.premiereLigne + lignes; i += 1) {
          if (VALVE.test(brutes[i] ?? '')) return false
        }
        return true
      })
      .map((u) => `${COUCHE_DE_DONNEES}  ${u.nom}()`)

    expect(
      fautives,
      'Ces fonctions écrivent sans passer par le point d’accrochage unique :\n  ' +
        fautives.join('\n  ') +
        `\n→ terminer par \`await ${HELPER}res, <route>)\`, ou poser la valve ` +
        '`capture-geste-exempt: <raison>`.\n' +
        '⛔ Une écriture non capturée est refusée proprement, jamais nommée, et le bandeau ' +
        'annonce un décompte RASSURANT pour un réglage jeté. C’est la vérité partielle que ' +
        'BAS-11 répare, et elle ne fait aucun bruit.'
    ).toEqual([])
  })

  it('⛔ aucun ÉCRAN admin n’écrit en direct (les deux points de capture sont ailleurs)', () => {
    // Un écran qui poste lui-même contourne les DEUX points de capture : ni
    // `useAdminConfig.save` (qui capture la section), ni l'helper de la couche de données (qui
    // pose le marqueur). C'est la sonde de l'AC11 — et elle vaut pour une écriture
    // SÉQUENTIELLE autant que pour un `Promise.all`, puisque le motif ne regarde ni l'un ni
    // l'autre.
    const fautifs: string[] = []
    for (const racine of ['app/admin', 'components/admin']) {
      for (const f of fichiersTs(path.join(SRC, racine))) {
        const rel = path.relative(SRC, f)
        const brutes = lire(rel).split('\n')
        propre(rel)
          .split('\n')
          .forEach((l, i) => {
            if (MOTIF_ECRITURE.test(l) && !valveAutour(brutes, i)) {
              fautifs.push(`${rel}:${i + 1}  ${l.trim().slice(0, 80)}`)
            }
          })
      }
    }
    expect(
      fautifs,
      'Ces écrans admin écrivent EN DIRECT, donc hors des deux points de capture :\n  ' +
        fautifs.join('\n  ') +
        '\n→ passer par `useAdminConfig.save` (section capturée) ou par une fonction de ' +
        '`@/lib/data/admin` (marqueur posé), jamais par un `fetch` inliné.'
    ).toEqual([])
  })

  it('⛔ NULLE PART ailleurs dans `src/**` : toute écriture vers `/api/admin` est capturée', () => {
    // ⛔ **Le troisième rideau de H1, et il ferme la porte par laquelle les deux premiers
    // laissaient sortir** (correctif de revue adverse, 2026-09-12, relevé par les deux couches).
    // Les deux assertions ci-dessus scannent TROIS zones : `lib/data/admin.ts`, `app/admin/**`,
    // `components/admin/**`. Une écriture admin posée AILLEURS n'était vue par personne — et la
    // preuve que la zone est atteignable vivait déjà dans le dépôt : `hooks/useAdminConfig.ts`
    // poste `/api/admin/config/`, et il n'était dispensé par AUCUNE règle, seulement par
    // l'absence de scan. ⚠️ Le docstring de tête déclarait une seule frontière non couverte (les
    // Server Actions), ce qui rendait celle-ci d'autant plus facile à croire fermée.
    //
    // ⚠️ **Le critère est la CIBLE `/api/admin`, pas la méthode** : `src/**` porte des `POST` de
    // DONNÉES parfaitement légitimes (`useFicheJournalierBySet` envoie un lot de `cd_ref`,
    // `data/share.ts` téléverse une image). Les punir aurait obtenu ce qu'obtient toute garde
    // bruyante : une valve posée par lassitude, sur du code qui n'a jamais eu de marqueur à poser.
    //
    // ⛔ **L'exemption est un FAIT, pas une déclaration** : une unité est dispensée si elle
    // appelle l'helper (marqueur posé) ou si elle capture elle-même (`enregistrerDansCharge`,
    // le point de capture de BAS-4). Le jour où `useAdminConfig` cesserait de capturer, ce
    // rideau rougit — là où une valve écrite à côté serait restée vraie à l'œil et fausse au
    // produit, exactement ce que D7 reproche aux valves qui affirment au lieu de citer.
    const DEJA_SCANNE = [
      COUCHE_DE_DONNEES,
      ...['app/admin', 'components/admin'].map((r) => r + path.sep),
    ]
    const fautifs: string[] = []
    for (const f of fichiersTs(SRC)) {
      const rel = path.relative(SRC, f)
      if (DEJA_SCANNE.some((z) => rel === z || rel.startsWith(z))) continue
      const brutes = lire(rel).split('\n')
      for (const u of unitesDEcriture(rel)) {
        if (!MOTIF_ECRITURE.test(u.corps)) continue
        if (!u.corps.includes('/api/admin')) continue
        if (u.corps.includes(HELPER) || u.corps.includes('enregistrerDansCharge(')) continue
        const lignes = u.corps.split('\n').length
        let valvee = false
        for (let i = u.premiereLigne; i < u.premiereLigne + lignes; i += 1) {
          if (VALVE.test(brutes[i] ?? '')) valvee = true
        }
        if (!valvee) fautifs.push(`${rel}  ${u.nom}()`)
      }
    }
    expect(
      fautifs,
      'Ces unités écrivent vers `/api/admin` hors des deux points de capture :\n  ' +
        fautifs.join('\n  ') +
        '\n→ passer par une fonction de `@/lib/data/admin` (marqueur posé), capturer la section ' +
        'comme `useAdminConfig` (`enregistrerDansCharge`), ou poser la valve ' +
        '`capture-geste-exempt: <raison>`.'
    ).toEqual([])
  })

  it('⚠️ contrôle anti-vide du 3ᵉ rideau : le point de capture de BAS-4 est bien VU', () => {
    // Sans ce contrôle, l'assertion ci-dessus serait verte pour la mauvaise raison — un balayage
    // qui ne trouve aucune unité, ou un critère `/api/admin` qui ne reconnaît rien.
    const unites = unitesDEcriture(CAPTEUR).filter(
      (u) => MOTIF_ECRITURE.test(u.corps) && u.corps.includes('/api/admin')
    )
    expect(
      unites.length,
      '`useAdminConfig` n’écrit plus vers `/api/admin` — le 3ᵉ rideau ne regarde plus rien.'
    ).toBeGreaterThanOrEqual(1)
    // …et c'est bien la CAPTURE qui l'exempte, pas une valve ni un hasard de découpage.
    expect(unites.some((u) => u.corps.includes('enregistrerDansCharge('))).toBe(true)
  })

  it('⚠️ contrôle anti-vide : les écritures du dépôt sont bien VUES', () => {
    // Sans ce contrôle, les deux assertions ci-dessus seraient vraies pour la mauvaise raison
    // (un motif qui ne reconnaît rien) et resteraient vertes pour toujours.
    const vues = propre(COUCHE_DE_DONNEES)
      .split('\n')
      .filter((l) => MOTIF_ECRITURE.test(l))
    // Deux écritures depuis la story backlog-admin-05 (`postAdminMutation`, `resetAdminConfig`) :
    // le `PUT` de l'ex-`saveChoroplethAdminConfig` a quitté le module, le style de la carte est
    // une clé `admin_config` capturée par `useAdminConfig`.
    expect(vues.length).toBeGreaterThanOrEqual(2)
    expect(propre(COUCHE_DE_DONNEES).split(HELPER).length - 1).toBeGreaterThanOrEqual(2)
    // …et le SECOND point de capture existe toujours, celui de BAS-4 : c'est lui qui dispense
    // `useAdminConfig` d'un marqueur (il capture la section elle-même).
    expect(propre(CAPTEUR)).toMatch(/enregistrerDansCharge\(/)
  })

  it('⚠️ contrôle anti-tautologie : les quatre formes de faute seraient vues (AC12)', () => {
    // ⛔ Les trois dernières ne mordent sur RIEN dans le dépôt d'aujourd'hui, et c'est leur
    // fonction : `DELETE`, `PATCH` et `sendBeacon` sont les canaux de demain.
    for (const faute of [
      "await fetch('/api/admin/x', { method: 'POST', body })",
      "await fetch('/api/admin/x', { method: 'PUT' })",
      "await fetch('/api/admin/x', { method: 'DELETE' })",
      "await fetch('/api/admin/x', { method: 'PATCH' })",
      "navigator.sendBeacon('/api/admin/x', corps)",
      'sendBeacon(url, corps)',
    ]) {
      expect(MOTIF_ECRITURE.test(faute), faute).toBe(true)
    }
    // …et les LECTURES sont épargnées : une garde qui rougit sur un `GET` serait désarmée par
    // lassitude avant d'avoir servi une fois.
    for (const innocent of [
      "await fetch('/api/admin/config')",
      "fetchAdminJson('/api/admin/stat-info?world=fiche')",
      "const method = 'POST-mortem'",
    ]) {
      expect(MOTIF_ECRITURE.test(innocent), innocent).toBe(false)
    }
    // …et la valve libère bien, sur la ligne comme dans le commentaire attenant.
    const attenant = [
      '// capture-geste-exempt: écran fermé en bac à sable',
      '// (deuxième ligne de la même justification)',
      "await fetch('/x', { method: 'POST' })",
    ]
    expect(valveAutour(attenant, 2)).toBe(true)
    expect(valveAutour(["await fetch('/x', { method: 'POST' })"], 0)).toBe(false)
    // ⛔ …et un commentaire DÉTACHÉ ne libère pas : une ligne vide ferme le bloc, sinon la valve
    // d'une écriture voisine couvrirait celle-ci sans que personne ne l'ait décidé.
    const detache = ['// capture-geste-exempt: autre chose', '', "fetch('/x', { method: 'POST' })"]
    expect(valveAutour(detache, 2)).toBe(false)
  })
})

// ─── H2 — toute route d'écriture est CLASSÉE (D2, D7, AC13) ──────────────────

describe('BAS-11 / AC13 · H2 — ⛔ aucune route d’écriture ne reste non classée', () => {
  /**
   * Les routes LITTÉRALES qui atteignent une écriture : celles passées à l'helper d'échec, et
   * celles passées à `postAdminMutation` (qui relaie la route de son appelant).
   *
   * ⚠️ **Un PARAMÈTRE est ignoré, délibérément** : `rejeterEchecEcritureAdmin(res, path)` dans
   * `postAdminMutation` ne connaît pas sa route, c'est son appelant qui la nomme — et c'est
   * précisément le littéral de cet appelant que le second motif attrape. Classer un paramètre
   * aurait exigé un suivi de flot pour une information déjà disponible un cran plus haut.
   *
   * ⛔ **Mais une CONSTANTE DE MODULE est résolue, et ne pas le faire rendait le rideau aveugle
   * au remède qu'il appelle lui-même** (correctif de revue adverse, 2026-09-12). La revue a
   * relevé que le littéral de route était **recopié** à côté du `fetch` dans deux fonctions —
   * deux copies sans lien, dont l'une pouvait être renommée sans l'autre. Le remède est une
   * constante lue par les deux… que la première version de ce motif ne voyait plus, puisqu'elle
   * n'acceptait qu'un littéral : corriger le doublon **désarmait la garde**. Une garde qui punit
   * le code qui la satisfait le mieux se fait contourner, pas respecter.
   */
  function routesDEcriture(): { ligne: number; route: string; valve: boolean }[] {
    const src = propre(COUCHE_DE_DONNEES)
    const brutes = lire(COUCHE_DE_DONNEES).split('\n')
    const out: { ligne: number; route: string; valve: boolean }[] = []
    // Les constantes de route de PREMIER NIVEAU du fichier, pour résoudre `helper(r, ROUTE_X)`.
    const constantes = new Map<string, string>()
    for (const m of src.matchAll(
      /(?:^|\n)(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*['"`]([^'"`]+)['"`]/g
    )) {
      constantes.set(m[1], m[2])
    }
    // ⛔ **Les TROIS façons d'écrire un littéral, jamais la seule que Prettier produit
    // aujourd'hui** (correctif de revue adverse, 2026-09-12 — sonde exécutée, VERTE avant le
    // correctif : une route neuve non classée écrite `"/api/admin/ramp-presets/"` n'était vue
    // par aucun motif, donc jamais signalée comme orpheline). ⚠️ C'est la faute que ce rideau
    // existe précisément pour interdire, obtenue à une paire de guillemets près : une route non
    // mappée rend `null`, donc un no-op, donc **le silence d'origine, sans rien casser**.
    // ⚠️ Un gabarit INTERPOLÉ (`/api/admin/x/${id}`) reste hors de portée d'une garde de texte ;
    // il est attrapé un cran plus loin, par le contrôle anti-tautologie qui exige que
    // l'inventaire des routes vues soit EXACTEMENT celui du dépôt.
    // Un littéral (les trois orthographes), OU un identifiant résolu par la table ci-dessus.
    const CIBLE = String.raw`(?:['"\`]([^'"\`]+)['"\`]|([A-Za-z_$][\w$]*))`
    const motifs = [
      new RegExp(`${HELPER.replace('(', '\\(')}\\s*[A-Za-z_$][\\w$]*\\s*,\\s*${CIBLE}`, 'g'),
      new RegExp(`\\bpostAdminMutation\\s*\\(\\s*${CIBLE}`, 'g'),
    ]
    src.split('\n').forEach((l, i) => {
      for (const motif of motifs) {
        motif.lastIndex = 0
        for (const m of l.matchAll(motif)) {
          // m[1] = littéral ; m[2] = identifiant. Un identifiant INCONNU de la table est un
          // paramètre (`path`), pas une route : ignoré, comme le dit le docstring.
          const route = m[1] ?? (m[2] ? constantes.get(m[2]) : undefined)
          if (route === undefined) continue
          out.push({ ligne: i + 1, route, valve: valveAutour(brutes, i) })
        }
      }
    })
    return out
  }

  it('chaque route littérale est soit MAPPÉE sur un marqueur, soit valvée', () => {
    const orphelines = routesDEcriture()
      .filter((r) => marqueurDeLaRoute(r.route) === null && !r.valve)
      .map((r) => `${COUCHE_DE_DONNEES}:${r.ligne}  ${r.route}`)
    expect(
      orphelines,
      'Ces routes d’écriture ne désignent aucun marqueur et ne se déclarent pas :\n  ' +
        orphelines.join('\n  ') +
        '\n→ ajouter une entrée à `MARQUEUR_PAR_ROUTE` (@/lib/sandboxNonPortable) avec son nom ' +
        'PRODUIT dans `LIBELLE_SECTION`, ou poser la valve `capture-geste-exempt: <raison>`.\n' +
        '⛔ Une route non mappée rend `null`, donc un no-op : c’est le SILENCE D’ORIGINE, obtenu ' +
        'sans rien casser et sans rien faire rougir.'
    ).toEqual([])
  })

  it('AC13 — la valve de `/api/admin/reset/` CITE `CHEMINS_ADMIN_FERMES_EN_SANDBOX`', () => {
    const brutes = lire(COUCHE_DE_DONNEES).split('\n')
    const reset = routesDEcriture().find((r) => r.route.startsWith('/api/admin/reset'))
    expect(reset, 'la route de réinitialisation a disparu — la valve n’a plus d’objet').toBeDefined()
    expect(reset!.valve).toBe(true)

    const voisinage = brutes.slice(Math.max(0, reset!.ligne - 8), reset!.ligne).join('\n')
    expect(
      voisinage,
      '⛔ La valve doit CITER la constante, pas AFFIRMER la fermeture (D7) : le jour où cet ' +
        'écran s’ouvrirait, c’est la liste qui change — et une valve qui se contente de dire ' +
        '« écran fermé » resterait vraie à l’œil et fausse au produit.'
    ).toContain('CHEMINS_ADMIN_FERMES_EN_SANDBOX')
  })

  it('⚠️ …et la constante citée nomme bien l’écran de cette écriture', () => {
    // ⛔ C'est la moitié EXÉCUTABLE de l'AC13 : citer une constante ne prouve rien si la
    // constante ne dit plus ce que la valve lui fait dire. Le jour où `/admin/securite` sort de
    // cette liste, l'écran s'ouvre au bac à sable et la valve devient fausse — ici, et rouge.
    expect(CHEMINS_ADMIN_FERMES_EN_SANDBOX as readonly string[]).toContain('/admin/securite')
  })

  it('⚠️ contrôle anti-vide ET anti-tautologie : les routes de la COUCHE DE DONNÉES', () => {
    // ⚠️ **« de la couche de données », jamais « du dépôt »** (précision de revue adverse) : le
    // dépôt en porte une QUATRIÈME, `/api/admin/config/`, écrite par `useAdminConfig` — elle n'a
    // pas de marqueur parce qu'elle est capturée par l'autre porte (BAS-4), pas parce qu'elle
    // n'existe pas. Un titre qui l'oublie fait lire cet inventaire comme exhaustif et invite à
    // chercher ailleurs le jour où une route manquera.
    // ⚠️ **B2 — elles portent leur barre finale** (`trailingSlash: true` : sans elle,
    // `PUT /api/admin/choropleth-config` répondait 308 avant d'atteindre sa route, et donc avant
    // son propre `403 sandbox_lecture_seule`). ⛔ `marqueurDeLaRoute()` normalise la barre
    // finale — c'est exactement l'usage pour lequel cette normalisation a été écrite.
    // ✅ Story backlog-admin-05 : `/api/admin/choropleth-config/` n'est plus écrite par la couche de
    // données (le style de la carte est la clé `choropleth_style`). Trois routes à l'origine, deux.
    const routes = routesDEcriture().map((r) => r.route).sort()
    expect(routes).toEqual(['/api/admin/reset/', '/api/admin/stat-info/'])
    // Une mappée, une valvée : la partition est exactement celle de l'inventaire.
    expect(routes.filter((r) => marqueurDeLaRoute(r) !== null)).toHaveLength(1)
    // …et une route NEUVE non classée serait bien vue par le prédicat de production.
    expect(marqueurDeLaRoute('/api/admin/quelque-chose-de-neuf')).toBeNull()
  })
})

// ─── H3 — la porte est UNIQUE, dans les deux sens (D2, D3) ───────────────────

describe('BAS-11 / D2, D3 · H3 — ⛔ une seule déclaration, une seule publication', () => {
  const TOUT_SRC = fichiersTs(SRC).map((f) => path.relative(SRC, f))

  it('`declarerNonPortable` n’est appelé QUE par la couche de données', () => {
    // ⛔ Pas dans les écrans : BAS-4 a établi que la source de la charge est le point
    // d'écriture, et le rideau D de `previewChargeCablage.test.ts` interdit aux écrans de
    // toucher l'accumulateur. Deux déclarations recopiées dans deux écrans divergeraient au
    // troisième — c'est le reproche exact que cette story adresse aux écrans (D2).
    const appelants = TOUT_SRC.filter(
      (rel) => rel !== 'lib/sandboxNonPortable.ts' && /\bdeclarerNonPortable\s*\(/.test(propre(rel))
    )
    expect(
      appelants,
      'Seule la couche de données déclare un marqueur — là où le refus est DÉTECTÉ ET TYPÉ :\n  ' +
        appelants.join('\n  ')
    ).toEqual([COUCHE_DE_DONNEES])
  })

  it('`publierCollecteNonPortable` n’est appelé QUE par le provider', () => {
    const publieurs = TOUT_SRC.filter(
      (rel) =>
        rel !== 'lib/sandboxNonPortable.ts' &&
        /\bpublierCollecteNonPortable\s*\(/.test(propre(rel))
    )
    expect(publieurs).toEqual(['components/admin/SandboxChargeProvider.tsx'])
  })

  it('⛔ la publication est dans le CORPS DE RENDU, pas dans un `useEffect` (AC9)', () => {
    // ⚠️ Garde STATIQUE en plus du test de rendu, et les deux sont nécessaires : le test de
    // rendu prouve l'ORDRE observable, celui-ci prouve la FORME — un `useEffect` introduit par
    // réflexe d'hygiène (« un effet de bord pendant le rendu, ça ne se fait pas ») serait
    // attrapé ici même si un futur harnais de test n'exerçait plus l'ordonnancement.
    const src = propre('components/admin/SandboxChargeProvider.tsx')
    expect(src).toMatch(/\n\s*publierCollecteNonPortable\(enregistrer\)/)
    // ⛔ `[\s\S]*?` et non `[^)]*` (correctif de revue adverse, 2026-09-12) : une classe qui
    // exclut `)` ne peut franchir AUCUNE forme réelle — `useEffect(() =>` referme sa première
    // parenthèse au deuxième caractère. Le motif ne matchait donc jamais, quelle que soit la
    // faute : il était vert par construction, et seule l'interdiction globale de la ligne
    // suivante mordait. Le jour où ce provider aurait légitimement besoin d'un `useEffect` pour
    // autre chose, on aurait levé l'interdiction globale en croyant que ce motif-ci prend le
    // relais — il n'aurait rien pris.
    expect(src).not.toMatch(/useEffect\([\s\S]*?publierCollecteNonPortable/)
    // …et le module n'importe `useEffect` nulle part : il n'en a aucun besoin.
    expect(src).not.toMatch(/\buseEffect\b/)
  })

  it('⛔ la valeur publiée est une référence STABLE (`useCallback` sans dépendance)', () => {
    // ⛔ **C'est ICI que la stabilité est gardée, et nulle part ailleurs** (correctif de revue
    // adverse, 2026-09-12). Le test de rendu voisin l'ANNONÇAIT dans son commentaire sans
    // pouvoir la vérifier : retirez le `[]` du `useCallback`, et il reste vert — toutes les
    // fonctions publiées écrivent dans le state de la même instance, donc rien ne bouge à
    // l'observation. Une garde statique, elle, mord sur la FORME.
    //
    // ⚠️ Et l'enjeu n'est pas théorique : republier à chaque rendu est sans conséquence tant
    // que le point de collecte est sans état — mais `save` de `useAdminConfig` prend
    // `enregistrer` en dépendance de son propre `useCallback`, donc une identité qui change à
    // chaque rendu ferait boucler les écrans qui mettent `save` en dépendance d'un `useEffect`.
    const src = propre('components/admin/SandboxChargeProvider.tsx')
    expect(
      src,
      '`enregistrer` doit rester un `useCallback` à dépendances VIDES : c’est la valeur publiée ' +
        'dans le `let` de module, et `useAdminConfig.save` la prend en dépendance.'
    ).toMatch(/const enregistrer = useCallback\([\s\S]*?\n\s*\[\]\s*\n\s*\)/)
  })

  it('⛔ le module de publication porte ZÉRO import — il descend dans le bundle PUBLIC', () => {
    // ⚠️ Ce n'est pas de l'hygiène de dépendances, c'est un coût mesurable sur un tenant
    // PAYANT : `src/lib/data/admin.ts` importe ce module, et son ex-`loadChoroplethAdminConfig`
    // était appelée depuis l'ACCUEIL PUBLIC (`useChoroplethData`) jusqu'à la story
    // backlog-admin-05. Le lien est coupé ; la garde reste, il suffit d'un import pour le recréer.
    // Un `import { LIBELLE_SECTION } from '@/lib/previewCharge'` posé ici par commodité — le
    // geste le plus naturel du monde, puisque les libellés y vivent — ferait descendre
    // `previewAdminConfigSchema`, donc Zod et les 32 sections du schéma d'écriture, dans le
    // bundle de la page d'accueil d'un observatoire, pour un aveu qui ne s'affiche que sur
    // l'instance de démonstration. ⇒ La flèche va dans l'AUTRE sens, et elle est de TYPE.
    const src = propre('lib/sandboxNonPortable.ts')
    const imports = [...src.matchAll(/^\s*import\b[^\n]*/gm)].map((m) => m[0].trim())
    expect(
      imports,
      'Ce module est importé par la couche de données, elle-même chargée par l’accueil ' +
        'PUBLIC : tout ce qui entre ici entre dans le bundle d’un tenant payant.\n  ' +
        imports.join('\n  ')
    ).toEqual([])
    // …et le sens de la flèche est bien celui-là : c'est le producteur qui importe le TYPE.
    expect(propre('lib/previewCharge.ts')).toMatch(
      /import type \{ MarqueurNonPortable \} from '@\/lib\/sandboxNonPortable'/
    )
  })

  it('⚠️ contrôle anti-vide : le scan voit bien tout `src/**`', () => {
    expect(TOUT_SRC.length).toBeGreaterThan(300)
    expect(TOUT_SRC).toContain(COUCHE_DE_DONNEES)
    expect(TOUT_SRC).toContain('components/admin/SandboxChargeProvider.tsx')
  })

  it('⚠️ la table des routes ne porte que des chemins d’API admin (pas de chemin d’écran)', () => {
    // Un chemin d'écran (`/admin/carte`) dans cette table serait inerte : l'helper ne voit que
    // des routes d'API. L'erreur est plausible — le marqueur PARLE d'un écran — et muette.
    for (const route of Object.keys(MARQUEUR_PAR_ROUTE)) {
      expect(route.startsWith('/api/admin/'), route).toBe(true)
    }
  })
})
