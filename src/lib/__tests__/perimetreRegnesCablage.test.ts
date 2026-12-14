// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perimetre-regnes-admin` — GARDE STATIQUE du câblage runtime.
 *
 * Le périmètre de règnes est réglé dans `/admin`, mais il ne vaut que par ses
 * call-sites. Les observations sont lues EN DIRECT par les requêtes grain-point/jour (celles
 * que les VMs n'agrègent pas), et depuis la story `backlog-sensibilite-5b` elles ne le sont
 * plus que dans la couche de diffusion, par l'accesseur : la source (`gn_synthese`) n'a plus
 * AUCUN lecteur dans `src/` (D-R16, INV-012). Un call-site ajouté demain sans filtre ne
 * casserait RIEN de visible : il servirait simplement des observations hors périmètre, sur une
 * carte dont les compteurs les ignorent. Échec MUET ⇒ garde statique, même famille que
 * `especeComptable.test.ts` pour `cd_ref_sp`.
 *
 * Deux helpers valent câblage, selon que la requête a déjà la double jointure
 * TaxRef (`sqlFiltreRegne`) ou non (`sqlPerimetreRegne`, qui l'ajoute).
 *
 * Valve : `perimetre-regne-exempt: <raison>` sur la ligne du `FROM`, pour une
 * requête qui ne porte aucun taxon (un comptage de zones, par exemple).
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

const RACINE = path.join(__dirname, '..', '..')
const VALVE = /perimetre-regne-exempt:/
/** Les deux helpers de filtre — l'un OU l'autre suffit. */
const HELPERS = ['sqlFiltreRegne', 'sqlPerimetreRegne']

/**
 * **Ce fichier APPELLE-t-il l'un des deux helpers ?**
 *
 * ⛔ **Deux corrections au test d'origine, et la seconde le rendait aveugle à la faute même
 * qu'il existe pour attraper** (mesurées par mutation le 2026-09-16, story B12b) :
 *
 * 1. **Sur la source DÉCOUPÉE, jamais brute.** L'original faisait `src.includes('sqlFiltreRegne')`
 *    sur le fichier entier. Or ce dépôt **cite abondamment ses helpers en prose** : l'en-tête de
 *    `territoireMaillesQuery.ts` explique sur six lignes pourquoi `sqlPerimetreRegne` ne suffit
 *    pas et comment `sqlFiltreRegne` est appelé. **Retirer l'appel et garder l'en-tête laissait
 *    la garde verte** — c'est-à-dire exactement le scénario qu'elle surveille, rendu invisible
 *    par le commentaire qui le décrit.
 * 2. **Un APPEL, pas une mention** : `sqlFiltreRegne(` avec sa parenthèse. Un `import` isolé, ou
 *    un nom cité dans une chaîne, ne filtre rien.
 *
 * ⚠️ C'est la même famille que le faux négatif d'INV-003 et celui d'INV-007 : un gardien aveuglé
 * par son propre découpage de commentaires est **muet par construction** — il rend la suite verte
 * à l'instant précis où elle devrait mordre.
 */
function appelleUnHelper(cheminAbsolu: string): boolean {
  const code = stripComments(fs.readFileSync(cheminAbsolu, 'utf8'))
  return HELPERS.some((h) => new RegExp(`\\b${h}\\s*\\(`).test(code))
}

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
 * **Les DEUX ancrages d'un call-site d'observations**, et le second a été ajouté par la story
 * `backlog-perf-carte-mailles-territoire` (B12b, AC12) parce que le premier était
 * **structurellement aveugle** à la forme de requête qu'elle introduit.
 *
 * ⛔ **Le mode d'échec, écrit pour ne plus le redécouvrir.** La carte de mailles du territoire
 * part de `ref_geo.bib_areas_types` et atteint les observations par **auto-jointure de
 * `gn_synthese.cor_area_synthese`** : elle ne fait aucun `FROM gn_synthese.synthese`. Le motif
 * d'origine ne mordait donc pas, la suite restait verte, et la carte aurait compté des
 * observations que **tous les autres compteurs de la page ignorent** — un écart entre la carte
 * et les chiffres qui l'entourent, sans erreur, sans log, sans test rouge.
 *
 * ⚠️ **C'est la leçon de B11 et de BAS-1bis, mot pour mot** : *un inventaire de call-sites bâti
 * sur le seul canal qu'ils utilisent aujourd'hui est structurellement aveugle au canal de
 * demain*. Dans BAS-1bis, l'inventaire par `grep "from 'next/link'"` avait **deux fuites réelles
 * dans son angle mort au moment du merge, suite verte**.
 *
 * ⛔ **`JOIN` compte autant que `FROM`**, et pas seulement pour la nouvelle table : le motif
 * d'origine ne voyait pas non plus `JOIN gn_synthese.synthese`, c'est-à-dire la forme qu'emploie
 * toute requête entrant par la géographie plutôt que par l'observation.
 *
 * ⚠️ **Atteindre `cor_area_synthese` ne veut pas toujours dire remonter un taxon** : un `EXISTS`
 * qui teste la seule présence d'observations dans une zone n'en porte aucun. Ces lignes prennent
 * la valve — c'est exactement le cas qu'elle a été écrite pour couvrir, et sa raison reste
 * obligatoire.
 */
const ANCRAGES_GN = [
  /(?:FROM|JOIN)\s+gn_synthese\.synthese\b/,
  /(?:FROM|JOIN)\s+gn_synthese\.cor_area_synthese\b/,
]

/**
 * **Le troisième canal : la couche de diffusion** (story `backlog-sensibilite-5a`, AC2, D-R16).
 * Les lecteurs fins y lisent les observations, et le périmètre de règnes s'y applique à la
 * lecture, jamais dans la couche figée. ⛔ On ancre sur l'APPEL `diffusion('obs_diffusion')`, pas
 * sur le littéral `diffusion.obs_diffusion` : celui-ci est interdit dans `src/`
 * (`dbSchema.noHardcodedSchema.test.ts`), l'ancrer compterait toujours zéro et la garde serait
 * aveugle au canal même qu'elle doit voir (leçon B12b, ci-dessus).
 */
const ANCRAGES_COUCHE = [/\bdiffusion\(\s*['"](?:obs_diffusion|obs_zone_publique)['"]\s*\)/]

const ANCRAGES: { source: 'gn' | 'couche'; re: RegExp }[] = [
  ...ANCRAGES_GN.map((re) => ({ source: 'gn' as const, re })),
  ...ANCRAGES_COUCHE.map((re) => ({ source: 'couche' as const, re })),
]

/**
 * Fichiers dont une requête SQL lit la table d'observations en direct.
 *
 * ⛔ **Les commentaires sont DÉCOUPÉS avant le scan** (`stripComments`, le module partagé — leçon
 * d'INV-003 et d'INV-007), et ce n'est pas un confort : ce dépôt **cite abondamment en prose le
 * SQL qu'il interdit ou qu'il explique**. Sans découpage, l'en-tête d'une route qui écrit
 * « cette forme ne fait aucun `FROM gn_synthese.synthese` » **fait rougir la garde** — mesuré le
 * 2026-09-16 sur `territoires/mailles/route.ts`, dont le commentaire explique justement pourquoi
 * l'ancrage a dû être élargi. Un faux positif est bruyant, donc réparable, mais il pousse à
 * poser des valves : c'est-à-dire à désarmer le rideau pour le faire taire.
 *
 * ⚠️ **La VALVE se lit sur la ligne BRUTE**, elle, puisqu'elle vit dans un commentaire que le
 * découpage vient d'effacer. Deux sources, une seule numérotation — `stripComments` remplace les
 * commentaires par des espaces **en préservant les sauts de ligne**, ce qui garantit
 * l'alignement.
 */
function callSitesSynthese(): { fichier: string; ligne: number; texte: string; source: 'gn' | 'couche' }[] {
  const out: { fichier: string; ligne: number; texte: string; source: 'gn' | 'couche' }[] = []
  for (const f of fichiersTs(RACINE)) {
    const brutes = fs.readFileSync(f, 'utf8').split('\n')
    stripComments(brutes.join('\n'))
      .split('\n')
      .forEach((l, i) => {
        // Le FROM/JOIN d'une requête (ou l'appel qui nomme la couche), pas une mention en commentaire.
        const a = ANCRAGES.find((x) => x.re.test(l))
        if (a) {
          out.push({ fichier: path.relative(RACINE, f), ligne: i + 1, texte: (brutes[i] ?? l).trim(), source: a.source })
        }
      })
  }
  return out
}

describe('backlog-perimetre-regnes-admin — garde statique du front runtime', () => {
  it('story backlog-sensibilite-5b : AUCUN site ne lit la source (l’ancrage `gn` est une interdiction)', () => {
    // ⛔ La valve `perimetre-regne-exempt` ne vaut plus pour la source : une lecture de
    // `gn_synthese`, même sans taxon, rouvre la lecture que le compte applicatif refuse.
    const gn = callSitesSynthese().filter((c) => c.source === 'gn').map((c) => `${c.fichier}:${c.ligne}`)
    expect(gn, 'lire les observations par l’accesseur de la couche (src/lib/sensibilite/lectureObservations.ts)').toEqual([])
  })

  it('tout site qui lit les observations vit dans un fichier qui applique le périmètre', () => {
    const manquants: string[] = []
    for (const cs of callSitesSynthese()) {
      if (VALVE.test(cs.texte)) continue
      if (!appelleUnHelper(path.join(RACINE, cs.fichier))) manquants.push(`${cs.fichier}:${cs.ligne}`)
    }
    expect(
      manquants,
      `Ces requêtes lisent gn_synthese.synthese sans filtre de périmètre :\n  ${manquants.join('\n  ')}\n` +
        `→ importer ${HELPERS.join(' ou ')} de @/lib/perimetreRegnes, ou poser la valve ` +
        `\`perimetre-regne-exempt: <raison>\` sur la ligne du FROM.`,
    ).toEqual([])
  })

  it('la garde voit la couche de diffusion (D-R16) : le seuil porte sur les sites `couche`', () => {
    // ⛔ Les lecteurs ont QUITTÉ `gn_synthese` : sans cet ancrage ils sortiraient de l'inventaire
    // en silence, et un oubli du filtre y passerait. Les deux objets d'observations sont nommés
    // une fois chacun, dans l'accesseur (garde `diffusionCablage.test.ts`).
    const couche = callSitesSynthese().filter((c) => c.source === 'couche')
    expect(couche.length).toBeGreaterThanOrEqual(2)
    expect([...new Set(couche.map((c) => c.fichier))]).toEqual([path.join('lib', 'sensibilite', 'lectureObservations.ts')])
    for (const c of couche) expect(appelleUnHelper(path.join(RACINE, c.fichier)), c.fichier).toBe(true)
  })

  it('⚠️ ANTI-TAUTOLOGIE — l’ancrage de couche mord sur l’appel, ni sur le littéral ni sur la prose', () => {
    const mord = (l: string) => ANCRAGES_COUCHE.some((re) => re.test(l))
    expect(mord("const obs = () => diffusion('obs_diffusion')")).toBe(true)
    expect(mord('FROM ${diffusion("obs_zone_publique")} z')).toBe(true)
    expect(mord('FROM diffusion.obs_diffusion o')).toBe(false)
    expect(mord("diffusion('resume_couche')")).toBe(false)
    expect(stripComments("// diffusion('obs_diffusion') en prose\n").split('\n').some(mord)).toBe(false)
  })

  it('les 3 résolveurs d’identité/périmètre de fiche filtrent aussi', () => {
    // Une fiche hors périmètre doit être INTROUVABLE (404), pas juste vide : sinon une
    // URL partagée avant le réglage continue de servir un taxon retiré. Les trois :
    // `_queryEspeceIdentiteDB`, `_queryTaxonIdentiteDB`, `getTaxonLbNom`.
    // ⚠️ Sur la source DÉCOUPÉE, pour la même raison que ci-dessus : trois mentions en prose ne
    // filtrent aucun taxon.
    const src = stripComments(fs.readFileSync(path.join(RACINE, 'lib', 'especeServerData.ts'), 'utf8'))
    expect((src.match(/sqlFiltreRegne\(/g) ?? []).length).toBeGreaterThanOrEqual(3)
  })

  /**
   * ⛔ **Anti-tautologie du SECOND ancrage** (B12b/AC12), patron de `lrSelectionSourceUnique`.
   *
   * Une garde qu'on n'a pas vue rougir n'est pas une garde — c'est la leçon que B13' a écrite
   * noir sur blanc. Ici le risque est précis : le second ancrage a été ajouté pour une forme de
   * requête qui **n'existait pas** quand le motif d'origine a été écrit, et rien ne garantirait
   * qu'il la voie vraiment si on ne le lui présentait pas.
   */
  it('le second ancrage MORD sur la forme neuve, que le premier ne voyait pas', () => {
    const formeNeuve =
      '  JOIN gn_synthese.cor_area_synthese cas_m ON cas_m.id_synthese = cas_t.id_synthese'
    // Le motif D'ORIGINE, tel qu'il était avant B12b — il ne voit rien ici, et c'est le fait.
    expect(/FROM\s+gn_synthese\.synthese\b/.test(formeNeuve)).toBe(false)
    expect(ANCRAGES_GN.some((re) => re.test(formeNeuve))).toBe(true)

    // ⚠️ Et le `JOIN` de `synthese` elle-même, que le motif d'origine manquait AUSSI.
    const jointureSynthese = '  JOIN gn_synthese.synthese s ON s.id_synthese = cas_m.id_synthese'
    expect(/FROM\s+gn_synthese\.synthese\b/.test(jointureSynthese)).toBe(false)
    expect(ANCRAGES_GN.some((re) => re.test(jointureSynthese))).toBe(true)
  })

  it('la carte de mailles du territoire délègue ses comptes à l’accesseur, qui filtre', () => {
    // ⛔ Depuis la story `backlog-sensibilite-5b`, `territoireMaillesQuery.ts` ne nomme plus aucune
    // table d'observations : ses comptes sont ceux de l'accesseur. On vérifie l'APPEL (source
    // découpée), pas une mention : l'en-tête explique la délégation en prose.
    const code = stripComments(fs.readFileSync(path.join(RACINE, 'lib', 'territoireMaillesQuery.ts'), 'utf8'))
    expect(code).toMatch(/\bsqlComptesMaillesZone\s*\(/)
    expect(code).toMatch(/\bsqlNonRepresenteesMailles\s*\(/)
    expect(appelleUnHelper(path.join(RACINE, 'lib', 'sensibilite', 'lectureObservations.ts'))).toBe(true)
  })

  it('le noyau PUR ne tire jamais `pool` (il est importé par un Client Component)', () => {
    const core = fs.readFileSync(path.join(RACINE, 'lib', 'perimetreRegnesCore.ts'), 'utf8')
    expect(core).not.toMatch(/from '@?\.?\/?lib\/db'|from '\.\/db'/)
  })
})

// ─── backlog-admin-04b — aucun appel du résolveur SANS la valeur prévisualisée ───

/**
 * **Le rideau de la story `backlog-admin-04b` (AC8).** Le périmètre de règnes est prévisualisable :
 * `getPerimetreRegnes(apercu)` reçoit la valeur du lien en argument, tirée de
 * `getPerimetrePrevisualise()`. Un appel NU (`getPerimetreRegnes()`), ou qui passe `null` /
 * `undefined` en dur, ignore le lien : le schéma accepte la clé, le producteur l'emporte, et cette
 * route-là sert la base. C'est la panne « acceptée par le schéma et sans effet » qu'AC-BAS-6
 * interdit, et elle ne fait aucun bruit.
 *
 * Portée : tout `src/**` hors tests (routes, pages ET services : la moitié des lectures passe par un
 * service, `getTaxonLbNom` en tête). Seul le module qui DÉFINIT le résolveur est hors champ.
 *
 * Valve : `perimetre-apercu-exempt: <raison>` sur la ligne de l'appel ou la précédente. Elle n'est
 * légitime que pour l'admin, où le middleware efface le header de preview : la liste des fichiers
 * valvés est donc FIGÉE ci-dessous, et une nouvelle valve fait rougir la garde.
 */
const VALVE_APERCU = /perimetre-apercu-exempt:/
const APPEL_NU = /\bgetPerimetreRegnes\s*\(\s*(?:null|undefined)?\s*\)/
// L'argument (parenthèses équilibrées, éventuellement sur plusieurs lignes) doit nommer la valeur
// prévisualisée : `getPerimetrePrevisualise()` ou une variable `apercu*`. Toute autre expression
// (`x ?? null`, valeur de la base) est un appel non câblé.
const ARGUMENT_CABLE = /getPerimetrePrevisualise|apercu/i

function argumentDuAppel(source: string, debut: number): string {
  const ouvrante = source.indexOf('(', debut)
  let profondeur = 0
  for (let k = ouvrante; k < source.length; k++) {
    if (source[k] === '(') profondeur++
    else if (source[k] === ')' && --profondeur === 0) return source.slice(ouvrante + 1, k)
  }
  return source.slice(ouvrante + 1)
}

function appelNonCable(source: string, debut: number): boolean {
  return !ARGUMENT_CABLE.test(argumentDuAppel(source, debut))
}
const APPEL = /\bgetPerimetreRegnes\s*\(/
const DEFINITION = path.join('lib', 'perimetreRegnes.ts')

interface AppelPerimetre {
  fichier: string
  ligne: number
  nu: boolean
  valve: boolean
}

function appelsDuResolveur(): AppelPerimetre[] {
  const out: AppelPerimetre[] = []
  for (const f of fichiersTs(RACINE)) {
    const rel = path.relative(RACINE, f)
    if (rel === DEFINITION || rel.startsWith('test' + path.sep)) continue
    const brut = fs.readFileSync(f, 'utf8')
    const brutes = brut.split('\n')
    const sansCommentaires = stripComments(brut)
    let decalage = 0
    sansCommentaires
      .split('\n')
      .forEach((l, i) => {
        const debutLigne = decalage
        decalage += l.length + 1
        const m = APPEL.exec(l)
        if (!m) return
        out.push({
          fichier: rel,
          ligne: i + 1,
          nu: appelNonCable(sansCommentaires, debutLigne + m.index),
          valve: VALVE_APERCU.test(brutes[i]) || (i > 0 && VALVE_APERCU.test(brutes[i - 1])),
        })
      })
  }
  return out
}

describe('backlog-admin-04b — le résolveur reçoit TOUJOURS la valeur prévisualisée', () => {
  it('aucun appel nu de `getPerimetreRegnes` hors valve', () => {
    const fautifs = appelsDuResolveur()
      .filter((a) => a.nu && !a.valve)
      .map((a) => `${a.fichier}:${a.ligne}`)
    expect(
      fautifs,
      `Ces appels ignorent le périmètre prévisualisé par le bac à sable :\n  ${fautifs.join('\n  ')}\n` +
        '→ `getPerimetreRegnes(await getPerimetrePrevisualise())` (@/lib/adminConfigEffective), et le ' +
        'gate de cache de la route (`entetesSelonPreview`).'
    ).toEqual([])
  })

  it('la valve reste réservée à l’écran admin (liste figée)', () => {
    const valves = [...new Set(appelsDuResolveur().filter((a) => a.valve).map((a) => a.fichier))]
    expect(valves).toEqual([path.join('lib', 'raccourcisServer.ts')])
  })

  it('anti-vide : la garde voit les appels réels, routes ET services', () => {
    const appels = appelsDuResolveur()
    const fichiers = new Set(appels.map((a) => a.fichier))
    // 9 routes directes + 3 services (especeServerData ×3, groupeEspece, journalierService) + l'admin.
    expect(appels.length).toBeGreaterThanOrEqual(15)
    expect(fichiers).toContain(path.join('lib', 'especeServerData.ts'))
    expect(fichiers).toContain(path.join('app', 'api', 'especes', 'catalogue', 'route.ts'))
  })

  it('⚠️ ANTI-TAUTOLOGIE — le motif attrape les trois formes nues, pas la forme câblée', () => {
    expect(APPEL_NU.test('const p = await getPerimetreRegnes()')).toBe(true)
    expect(APPEL_NU.test('sqlFiltreRegne(\'tx\', 2, await getPerimetreRegnes( null ))')).toBe(true)
    expect(APPEL_NU.test('await getPerimetreRegnes(undefined)')).toBe(true)
    expect(APPEL_NU.test('await getPerimetreRegnes(await getPerimetrePrevisualise())')).toBe(false)
    expect(APPEL_NU.test('await getPerimetreRegnes(apercu)')).toBe(false)
    // Formes que la regex seule laisse passer : l'argument doit nommer la valeur prévisualisée.
    expect(appelNonCable('getPerimetreRegnes(x ?? null)', 0)).toBe(true)
    expect(appelNonCable('getPerimetreRegnes(\n)', 0)).toBe(true)
    expect(appelNonCable('getPerimetreRegnes(await getPerimetreRegnesStored())', 0)).toBe(true)
    expect(appelNonCable('getPerimetreRegnes(\n  await getPerimetrePrevisualise(),\n)', 0)).toBe(false)
    expect(appelNonCable('getPerimetreRegnes(apercu)', 0)).toBe(false)
    // `getPerimetreRegnesStored()` (écran admin) n'est pas le résolveur filtrant.
    expect(APPEL.test('await getPerimetreRegnesStored()')).toBe(false)
  })

  it('⚠️ ANTI-TAUTOLOGIE — un appel nu mentionné en commentaire n’accuse personne', () => {
    const source = '  // avant la story : getPerimetreRegnes()\n  const p = await getPerimetreRegnes(apercu)\n'
    const lignes = stripComments(source).split('\n')
    expect(lignes.some((l) => APPEL_NU.test(l))).toBe(false)
    expect(source.split('\n').some((l) => APPEL_NU.test(l))).toBe(true)
  })
})
