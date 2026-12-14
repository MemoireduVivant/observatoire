// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde de CÂBLAGE du module de sections (story 28-3.0, AC7/AC8).
 *
 * ⚠️ **Ce que cette garde protège, et pourquoi elle est statique.** La Phase 3 de l'Epic 28
 * repose sur une promesse : *« à quelle section appartient cette visualisation ? » a exactement
 * une réponse*. Le mode d'échec n'est pas un crash, c'est **deux sommaires qui divergent** —
 * l'un dans le chipset groupé, l'autre dans la barre de navigation. Deux sommaires qui
 * divergent ne cassent rien : **ils mentent**. Aucun test de comportement ne peut voir ça,
 * parce que chacun des deux est individuellement cohérent. Un importeur non déclaré, ou une
 * liste de sections recopiée localement, est donc le seul mode d'échec que la Phase 3 ne peut
 * pas se permettre.
 *
 * Patron repris de `src/lib/__tests__/appMode.test.ts` (whitelist de `landingFor`), avec deux
 * raffinements du dépôt :
 *  - le scan porte sur le **TOKEN** (`sectionOf`, `SECTION_ORDER`), pas sur la forme
 *    `import { … }` : une regex d'import ne voit ni `import * as s from '…/sections'` puis
 *    `s.sectionOf(…)`, ni un `const { sectionOf } = await import(…)` ;
 *  - le découpage de commentaires est le module **PARTAGÉ** `@/test/stripComments`, jamais une
 *    regex locale. Sept copies maison ont cohabité dans ce dépôt et partageaient toutes le
 *    même angle mort — un marqueur de commentaire vu DANS une chaîne — qui a rendu le gardien
 *    d'INV-003 aveugle sur 89 lignes de code dont un fichier de production. Un faux négatif de
 *    garde statique est **muet** : il rend la CI verte à l'instant précis où elle devrait mordre.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, statSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { stripComments } from '@/test/stripComments'

/**
 * Les sites d'ancre `data-section`. ⛔ **Depuis la story `backlog-sommaire-11a` (AC5), ils ne lisent
 * plus ce module** : leurs ancres portent l'`id` opaque de la section du LAYOUT qui contient la clé,
 * lu dans la table clé vers section du dispositif (`sectionDe`, dérivée une fois par monde). La
 * trajectoire de 28-3.0 (5 ancres, puis le sommaire, puis la primitive du chipset) s'arrête ici :
 * ces cinq fichiers sortent de la whitelist, et l'assertion d'émission les suit sur leur nouvelle
 * source (AC8 ci-dessous).
 */
const ANCRES = [
  'src/components/ZoneDashboards.tsx',
  'src/app/territoire/[type]/[code]/TerritoirePageClient.tsx',
  'src/components/fiche-taxon/FicheCrossFilterBindingBase.tsx',
  'src/components/fiche-taxon/FicheEspeceExplorable.tsx',
  'src/components/fiche-taxon/FicheTaxonSupraExplorable.tsx',
]

/**
 * Le SEUL consommateur du module : `proposerLayout` (`layoutConfig.ts`, story 4), qui part des
 * sept sections pour proposer un premier layout à l'admin. `sections.ts` n'est plus qu'une
 * proposition de départ (D6 annulée dans son application aux sections, ADR-SOMMAIRE-01).
 *
 * ⛔ `SectionTOC` et `ChipsetSections` en sont SORTIS par la story `backlog-sommaire-11a` : ils lisent
 * les sections du layout (titres, ordre, `id`), jamais les sept sections fixes. Les y remettre
 * ferait revenir, à côté des sections du tenant, des libellés qu'il n'a pas choisis.
 * Égalité stricte : y ajouter une entrée est une DÉCISION, justifiée en une phrase par sa story.
 */
const CONSOMMATEURS_AUTORISES = ['src/lib/layoutConfig.ts']

/** Les deux rideaux portent sur les référents, toujours en égalité stricte. */
const REFERENTS_AUTORISES = [...CONSOMMATEURS_AUTORISES]

/**
 * Ce qu'un CONSOMMATEUR doit prouver : qu'il consomme réellement la source unique.
 *
 * ⚠️ Quatre portes, pas une : `SectionTOC` n'appelle PAS `sectionOf(` — il appelle
 * `sectionsDuCatalogue(` et lit `SECTION_LABELS`. Exiger `sectionOf(` d'un consommateur
 * l'aurait poussé à un appel décoratif pour faire taire la garde.
 *
 * ⛔ **Le `\b` final a été RETIRÉ, et son ajout était une faute mesurée** (revue adverse
 * 2026-09-06). Un `\b` exige une frontière de MOT : placé après `\(`, il n'est satisfait que
 * si le caractère suivant est un caractère de mot. `sectionsDuCatalogue(catalogue)` matchait,
 * mais `sectionsDuCatalogue(\n  catalogue,\n)` — le style que Prettier impose dès que la ligne
 * est longue, et qui est majoritaire dans ce dépôt — **ne matchait pas**, pas plus que
 * `sectionOf()`. La garde ne tenait que parce que `SectionTOC.tsx` contient aussi
 * `SECTION_LABELS` : un reformatage suffisait à la rendre muette.
 *
 * ⚠️ C'est la MÊME faute que la garde de câblage de `backlog-statuts-s6`, qui comptait les
 * virgules et se laissait berner par un appel sur trois lignes. Une garde qui suppose une
 * mise en forme est une garde qui rend vert un dépôt formaté par un outil.
 */
const CONSOMMATION_REELLE = /\b(?:sectionOf\s*\(|sectionsDuCatalogue\s*\(|SECTION_LABELS\b|SECTION_ORDER\b)/

/** Le module qui DÉFINIT les symboles n'est pas un importeur. */
const MODULE_DEFINISSEUR = 'src/lib/charts/sections.ts'

/**
 * Chemin d'import du module, second rideau du scan par token.
 *
 * ⛔ La forme d'origine (`/charts\/sections['"]/`) était aveugle au voisin le PLUS probable :
 * un module frère créé dans `src/lib/charts/` qui écrirait `from './sections'`. Le rideau porte
 * donc sur tout spécificateur dont le DERNIER segment est `sections`, quelle que soit sa forme
 * (`@/lib/charts/sections`, `../lib/charts/sections`, `./sections`). Le répertoire
 * `src/components/fiche-taxon/sections/` ne collisionne pas : ses imports nomment toujours un
 * fichier (`../sections/EspeceKpiCards`), jamais le segment nu.
 */
const CHEMIN_MODULE = /['"][^'"]*\bsections['"]/

/**
 * Le spécificateur repéré par `CHEMIN_MODULE` désigne-t-il VRAIMENT le module ?
 *
 * ⚠️ Story backlog-admin-25 : `src/app/admin/couleurs/sections.ts` (rangement de la page Couleurs,
 * sans rapport avec les sections de lecture) est importé en `./sections` par sa page. Le motif
 * seul en faisait un importeur. Le spécificateur est donc RÉSOLU depuis le fichier qui l'écrit :
 * un voisin de `src/lib/charts/` qui écrit `./sections` reste vu, une homonymie de nom de fichier
 * ailleurs ne l'est plus. Un spécificateur ni relatif ni `@/` compte, dans le doute.
 */
// ⚠️ Story `backlog-sommaire-11a` : seulement en POSITION d'import (`from '…'`, `import('…')`,
// `import '…'`). Sortie de la whitelist, `ChipsetSections` a révélé le faux positif : son
// `data-testid="chipset-sections"` passait pour un spécificateur nu.
const SPECIFICATEURS = /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)['"]([^'"]*\bsections)['"]/g
const CIBLE_MODULE = MODULE_DEFINISSEUR.replace(/\.ts$/, '')
function importeLeModule(fichier: string, src: string): boolean {
  for (const [, spec] of src.matchAll(SPECIFICATEURS)) {
    if (spec.startsWith('@/')) {
      if (`src/${spec.slice(2)}` === CIBLE_MODULE) return true
    } else if (spec.startsWith('.')) {
      if (relative(process.cwd(), resolve(dirname(fichier), spec)).replace(/\\/g, '/') === CIBLE_MODULE) return true
    } else {
      return true
    }
  }
  return false
}

/**
 * ⛔ **Les SIX exports, pas deux.** La forme d'origine ne scannait que `sectionOf` et
 * `SECTION_ORDER` : un consommateur qui n'aurait importé que `sectionsDuCatalogue` (la fonction
 * même dont 28-3.2 a besoin pour son « k/N ») ou `CLES_HORS_SOMMAIRE` traversait le premier
 * rideau sans un bruit. La garde protège la SOURCE UNIQUE, donc toute sa surface publique.
 */
const TOKENS = /\b(?:sectionOf|SECTION_ORDER|SECTION_LABELS|CLES_HORS_SOMMAIRE|sectionsDuCatalogue|SectionId)\b/

/**
 * HOMONYMES LOCAUX — deux symboles du dépôt portent ces noms sans aucun rapport avec les
 * sections de lecture. Ils sont exemptés **NOMMÉMENT**, jamais par une heuristique « le fichier
 * déclare le symbole donc on passe » : une telle heuristique laisserait un futur fichier
 * s'exempter tout seul en déclarant une ombre.
 *
 * ⚠️ Chaque exemption est **VÉRIFIÉE** par le test qui suit : le fichier doit réellement
 * déclarer le homonyme ET n'importer nulle part le module de sections. Le jour où l'un des deux
 * se met à consommer la vraie source, son exemption cesse de tenir et la garde rougit.
 */
const HOMONYMES_LOCAUX: Record<string, { declaration: RegExp; raison: string }> = {
  'src/components/admin/SortableToggleList.tsx': {
    declaration: /function\s+sectionOf\b/,
    raison:
      "`sectionOf(item)` y range un filtre admin dans le bucket « par défaut » ou « avancés » — " +
      'rien à voir avec une section de lecture de page (et `/admin/*` est hors périmètre, R7).',
  },
  'src/lib/choropleth/rampLibrary.ts': {
    declaration: /const\s+SECTION_ORDER\b/,
    raison:
      "`SECTION_ORDER` y ordonne les familles de rampes de couleur (magnitude, cvd, divergence, " +
      'déconseillé) du sélecteur de palette.',
  },
}

const listerSources = (): string[] => {
  const fichiers: string[] = []
  const parcourir = (dir: string) => {
    for (const e of readdirSync(dir)) {
      const p = join(dir, e)
      if (statSync(p).isDirectory()) {
        // ⚠️ `src/test/` porte des FIXTURES de test (le layout proposé de `dispositifFixture.ts`) :
        // ce ne sont pas des lecteurs à l'exécution, exclus comme `__tests__`.
        if (e !== '__tests__' && chemin(p) !== 'src/test') parcourir(p)
      } else if (/\.(ts|tsx)$/.test(e)) {
        fichiers.push(p)
      }
    }
  }
  parcourir(join(process.cwd(), 'src'))
  return fichiers
}

const chemin = (f: string) => relative(process.cwd(), f).replace(/\\/g, '/')

/**
 * Les sept libellés visiteur, écrits ici À LA MAIN et volontairement : ce rideau doit rester
 * vrai même si `SECTION_LABELS` était vidé. L'importer ferait du détecteur de copie un miroir
 * de ce qu'il surveille.
 */
const LIBELLES = ['Espèces', 'Saisons', 'Conservation', 'Dans le temps', 'Carte', 'Liste', 'Présentation']

const compterLibellesRecopies = (src: string): number =>
  LIBELLES.filter((l) => src.includes(`'${l}'`) || src.includes(`"${l}"`)).length

describe('AC7 / 28-3.2 AC9, puis backlog-sommaire-11a AC5 : le seul référent de `src/**` est le consommateur de proposition', () => {
  it('les importeurs de `src/**` sont EXACTEMENT la whitelist', () => {
    const referents = listerSources()
      .filter((f) => TOKENS.test(stripComments(readFileSync(f, 'utf8'))))
      .map(chemin)
      .filter((f) => f !== MODULE_DEFINISSEUR)
      // ⚠️ `Object.hasOwn` et NON `f in HOMONYMES_LOCAUX` : `in` traverse `Object.prototype`,
      // c'est-à-dire EXACTEMENT la classe de défaut que `sections.ts` a dû corriger (revue du
      // 2026-09-05). Inexploitable ici — une clé est un chemin de fichier —, corrigé quand même :
      // la leçon n'avait pas franchi la frontière du fichier voisin, écrit dans le même commit.
      .filter((f) => !Object.hasOwn(HOMONYMES_LOCAUX, f))

    expect(referents.sort()).toEqual([...REFERENTS_AUTORISES].sort())
  })

  it('le CHEMIN du module n’est importé que par la whitelist (rideau orthogonal au token)', () => {
    // Un fichier qui déclarerait un homonyme ET importerait la vraie source échapperait au
    // premier rideau par son exemption. Celui-ci ne regarde que le chemin d'import, donc il
    // voit aussi `import * as s from '@/lib/charts/sections'`.
    const importeurs = listerSources()
      .filter((f) => importeLeModule(f, stripComments(readFileSync(f, 'utf8'))))
      .map(chemin)
      .filter((f) => f !== MODULE_DEFINISSEUR)

    expect(importeurs.sort()).toEqual([...REFERENTS_AUTORISES].sort())
  })

  it('les deux exemptions d’homonymie sont VÉRIFIÉES, pas accordées sur parole', () => {
    for (const [f, { declaration }] of Object.entries(HOMONYMES_LOCAUX)) {
      const src = stripComments(readFileSync(join(process.cwd(), f), 'utf8'))
      // 1. l'exemption est encore VIVANTE (sinon c'est un angle mort qui dort)
      expect(src, `${f} ne porte plus le homonyme — exemption périmée, à retirer`).toMatch(TOKENS)
      // 2. le symbole est bien DÉCLARÉ localement
      expect(src, `${f} ne déclare plus le homonyme localement`).toMatch(declaration)
      // 3. et le fichier ne consomme PAS la vraie source
      expect(src, `${f} importe désormais le module de sections — l'exemption ne tient plus`)
        .not.toMatch(CHEMIN_MODULE)
    }
  })

  it('aucune liste de libellés RECOPIÉE hors du module', () => {
    // ⛔ Ce rideau cherchait d'abord le token `SECTION_LABELS`, c'est-à-dire l'identifiant
    // EXPORTÉ — donc précisément le cas où le consommateur n'a rien recopié et s'est branché
    // sur la source. Il mordait sur l'innocent (il aurait interdit à `SectionTOC` de 28-3.2
    // d'afficher les libellés, chemin classique vers un `skip`) et ratait le coupable (sept
    // chaînes écrites à la main ne contiennent pas le token). La consommation de
    // `SECTION_LABELS` est désormais gouvernée par la whitelist du premier rideau, comme les
    // cinq autres exports ; ce rideau-ci ne cherche plus que la COPIE.
    //
    // Seuil à 4 sur 7 : mesuré le 2026-09-05, aucun fichier de `src/**` n'atteint 3 (le module
    // définisseur est le seul à 7). Une vraie recopie les porte toutes.
    const coupables = listerSources()
      .filter((f) => chemin(f) !== MODULE_DEFINISSEUR)
      .filter((f) => compterLibellesRecopies(stripComments(readFileSync(f, 'utf8'))) >= 4)
      .map(chemin)
    expect(coupables).toEqual([])
  })
})

describe('AC8 — anti-tautologie : le scan voit, et le découpage ne blanchit pas', () => {
  it('le marcheur traverse un volume réaliste', () => {
    expect(listerSources().length).toBeGreaterThan(100)
  })

  it('les cinq ANCRES émettent toujours, et lisent la table du layout, jamais ce module (AC5)', () => {
    // L'assertion d'ÉMISSION est conservée, reportée sur sa nouvelle source : chaque site émet
    // `data-section=`, lit `sectionDe.get(`, et ne nomme plus `sectionOf`.
    for (const f of ANCRES) {
      const src = stripComments(readFileSync(join(process.cwd(), f), 'utf8'))
      expect(src, `${f} n'émet plus d'attribut de section`).toMatch(/data-section=/)
      expect(src, `${f} ne lit plus la table clé vers section`).toMatch(/\bsectionDe\.get\(/)
      expect(src, `${f} relit encore les sept sections fixes`).not.toMatch(/\bsectionOf\s*\(/)
    }
  })

  it('les CONSOMMATEURS consomment réellement la source (un seul motif, jamais `data-section=`)', () => {
    for (const f of CONSOMMATEURS_AUTORISES) {
      const src = stripComments(readFileSync(join(process.cwd(), f), 'utf8'))
      expect(
        src,
        `${f} ne consomme plus le module — il recopie donc les libellés ou l'ordre quelque part, ` +
          'et deux sommaires qui divergent ne cassent rien : ils mentent.',
      ).toMatch(CONSOMMATION_REELLE)
    }
  })

  it('SONDE DE MUTATION — les deux rideaux voient un SEPTIÈME fichier, et le contrat consommateur mord', () => {
    // ⚠️ Une whitelist ne prouve rien si le DÉTECTEUR est aveugle. Ces quatre cas exercent les
    // prédicats sur du contenu NEUF, là où une comparaison de listes est tautologique.
    const septieme = "import { sectionOf } from '@/lib/charts/sections'\nconst s = sectionOf(k)"
    expect(TOKENS.test(stripComments(septieme)), 'le rideau par TOKEN ne verrait pas un fichier neuf').toBe(true)
    expect(CHEMIN_MODULE.test(stripComments(septieme)), 'le rideau par CHEMIN ne verrait pas un import neuf').toBe(true)
    const ici = (f: string) => join(process.cwd(), f)
    expect(importeLeModule(ici('src/components/Septieme.tsx'), septieme), 'import par alias').toBe(true)
    expect(importeLeModule(ici('src/lib/charts/voisin.ts'), "import { sectionOf } from './sections'"), 'voisin relatif').toBe(true)
    expect(importeLeModule(ici('src/lib/data/x.ts'), "import { sectionOf } from '../charts/sections'"), 'cousin relatif').toBe(true)
    expect(importeLeModule(ici('src/x.ts'), "import { sectionOf } from 'sections'"), 'spécificateur nu').toBe(true)
    // Story backlog-admin-25 : un autre fichier `sections.ts`, importé par son voisin, n'est pas le module.
    expect(importeLeModule(ici('src/app/admin/couleurs/Page.tsx'), "import { X } from './sections'")).toBe(false)
    // Story backlog-sommaire-11a : une chaîne hors position d'import n'est pas un import.
    expect(importeLeModule(ici('src/components/filters/X.tsx'), '<div data-testid="chipset-sections" />')).toBe(false)
    expect(importeLeModule(ici('src/x.ts'), "const m = await import('@/lib/charts/sections')")).toBe(true)
    // Un consommateur qui cesserait de référencer le module doit faire rougir SON assertion.
    expect(CONSOMMATION_REELLE.test('const x = 1'), 'le contrat consommateur est vide').toBe(false)
    expect(CONSOMMATION_REELLE.test('sectionsDuCatalogue(catalogue)')).toBe(true)
    // ⛔ **Le cas MULTI-LIGNE, et il n'était pas couvert** : la sonde d'origine ne testait que
    // la forme sur UNE ligne, donc elle ne pouvait pas voir que le `\b` final rendait le motif
    // aveugle au style que Prettier impose dès que l'appel est long. Une sonde qui n'exerce
    // que la forme heureuse valide le détecteur sur le seul cas où il fonctionne.
    expect(
      CONSOMMATION_REELLE.test('sectionsDuCatalogue(\n  catalogue,\n)'),
      'un appel formaté sur plusieurs lignes est une consommation réelle, pas une absence.',
    ).toBe(true)
    expect(CONSOMMATION_REELLE.test('sectionOf(\n  key,\n)')).toBe(true)
    // Et il ne doit PAS pouvoir se satisfaire d'un `data-section=` : les rôles sont disjoints.
    expect(CONSOMMATION_REELLE.test('<div data-section="liste" />')).toBe(false)
  })

  it('le détecteur de copie mord sur une vraie recopie et ignore un fichier innocent', () => {
    // Sans ces deux cas, un seuil mal placé ou une liste de libellés désynchronisée rendrait le
    // rideau muet, et il le resterait exactement le jour où un second sommaire naîtrait.
    const recopie = "const SOMMAIRE = ['Espèces', 'Saisons', 'Conservation', 'Dans le temps']"
    expect(compterLibellesRecopies(recopie)).toBeGreaterThanOrEqual(4)
    expect(compterLibellesRecopies("const t = 'Carte'; const u = \"Liste\"")).toBeLessThan(4)
    // Et le module définisseur les porte bien toutes les sept : si ce chiffre tombait, le
    // détecteur chercherait des chaînes qui n'existent plus.
    expect(
      compterLibellesRecopies(readFileSync(join(process.cwd(), MODULE_DEFINISSEUR), 'utf8')),
    ).toBe(7)
  })

  it('le découpage laisse passer un vrai appel et efface un appel commenté', () => {
    expect(stripComments("const a = 1 // x\n/* y */ const b = sectionOf(k)")).toMatch(TOKENS)
    expect(stripComments('// sectionOf(k)\n/* SECTION_ORDER */')).not.toMatch(TOKENS)
    // Et il n'est pas un `return ''` déguisé : les sauts de ligne sont préservés.
    expect(stripComments('a\nb\nc').split('\n')).toHaveLength(3)
  })
})
