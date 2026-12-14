// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-cadre-statuts-b` (T4/AC7) — **garde statique de câblage** de la composition
 * des statuts et de la région de référence jusqu'au cadre 2 de `/especes?repr=table`.
 *
 * ⚠️ **Pourquoi statique, et pourquoi pas un test de rendu.** Le maillon perdu ne produit ni
 * erreur ni différence de forme : chaque maillon a un défaut (`statutsConfig?`, `regionRef?`)
 * et l'absence retombe sur le statu quo — *tous* les statuts visibles, aucune priorisation
 * régionale, c'est-à-dire un écran parfaitement normal. Un tenant qui masque une famille depuis
 * `/admin` (S6) la verrait donc **disparaître de la fiche et rester dans le cadre**, sans
 * avertissement. C'est le précédent mesuré de `maxZoomCablage2615.test.ts` — et celui, bien
 * réel, de `statutsConfigCablageFiche.s6.test.ts` : sur la chaîne jumelle de la fiche, retirer
 * `statutsConfig={statutsConfig}` laissait **674 tests verts sur 49 fichiers**.
 *
 * ⚠️ Un test de rendu ne verrait pas davantage la perte d'un maillon EN AMONT : il monte le
 * composant final avec ses props, précisément ce que la coupure supprime.
 *
 * ⚠️ Le découpage des commentaires est **partagé** (`src/test/stripComments`) : une copie locale
 * rouvrirait l'angle mort mesuré sur INV-003 (un backtick dans une chaîne ouvrait un bloc
 * fantôme et rendait le gardien aveugle sur des dizaines de lignes).
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'
import { ficheVisuLabel } from '@/lib/fiches/registry'

const REPO_ROOT = path.resolve(__dirname, '../../..')
const lire = (rel: string): string =>
  stripComments(fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'))

/** Les deux valeurs voyagent ENSEMBLE : sans la seconde, la LRR du tenant se classe comme
 *  celle d'une autre région ; sans la première, ses masques sont ignorés. */
const PROPS = ['statutsConfig', 'regionRef'] as const

/**
 * Extrait la BALISE OUVRANTE complète des montages `<Tag …>` / `<Tag … />` — c'est-à-dire
 * l'endroit exact où vivent les props, et rien d'autre.
 *
 * ⛔ **Un `/<Tag\b[\s\S]*?\/>/` non gourmand NE SUFFIT PAS, et son échec est muet** : il
 * s'arrête au PREMIER `/>` rencontré — c'est-à-dire, ici, à celui de la `<LectureSeulePill />`
 * imbriquée dans la prop `chip`. La garde n'inspecterait alors qu'un préfixe du montage, et
 * tout ce qui suit la première balise imbriquée deviendrait invisible : une prop retirée en fin
 * de liste passerait verte. Même famille d'erreur que le compteur de virgules de
 * `statutsPreferenceCablage`, qui laissait filer précisément l'omission qu'il cherchait.
 *
 * On suit donc la profondeur d'accolades (`{}` des expressions JSX) et l'état de citation.
 *
 * ⛔ **Trois trous refermés en revue adverse (2026-08-06), et les trois étaient MUETS** :
 *  1. **La forme À ENFANTS** (`<Tag …>…</Tag>`) n'a pas de `/>`. La version d'origine continuait
 *     de balayer le reste du fichier et s'arrêtait sur le `/>` d'un composant auto-fermant
 *     rencontré des dizaines de lignes plus loin : elle poussait un blob qui « contenait »
 *     `statutsConfig=` par pur hasard, et toutes les assertions restaient vertes sur un montage
 *     dont on n'avait rien prouvé. On s'arrête donc AUSSI au `>` vu à la profondeur 0.
 *  2. **La profondeur NÉGATIVE** : un `}` fermant l'expression JSX englobante faisait passer
 *     `depth` à `-1`, et `depth === 0` n'était plus jamais vrai jusqu'à un rééquilibrage
 *     accidentel. On abandonne le montage plutôt que d'en inventer un.
 *  3. **Les CITATIONS** : un `>` dans une valeur d'attribut (`title="a > b"`) coupait la balise
 *     en plein milieu.
 */
function montagesDe(src: string, tag: string): string[] {
  const out: string[] = []
  const ouvre = new RegExp(`<${tag}\\b`, 'g')
  let m: RegExpExecArray | null
  while ((m = ouvre.exec(src)) !== null) {
    let depth = 0
    let quote: string | null = null
    for (let i = m.index; i < src.length; i++) {
      const c = src[i]
      if (quote !== null) {
        if (c === quote) quote = null
        continue
      }
      if (c === '"' || c === "'" || c === '`') quote = c
      else if (c === '{') depth++
      else if (c === '}') {
        depth--
        if (depth < 0) break // balise malformée : on n'invente pas un montage
      } else if (depth === 0 && c === '/' && src[i + 1] === '>') {
        out.push(src.slice(m.index, i + 2))
        break
      } else if (depth === 0 && c === '>') {
        out.push(src.slice(m.index, i + 1))
        break
      }
    }
  }
  return out
}

/**
 * Valeur d'une prop `nom={…}` DANS une balise ouvrante, bornée à sa propre accolade fermante.
 *
 * ⛔ **Sans ce bornage, un `not.toMatch(/chip=\{[\s\S]*\?/)` est le faux positif que son propre
 * commentaire jurait d'éviter** (relevé en revue adverse) : `[\s\S]*` est gourmand et n'est
 * borné par rien, donc le motif signifie littéralement « un `?` QUELQUE PART après `chip=` ».
 * Un `onSelect={handlers?.select}` ajouté plus loin dans le montage — parfaitement légitime —
 * faisait rougir la garde en accusant un ternaire conditionnel qui n'existe pas. Diagnostic
 * long, message trompeur, garde retirée : le pire des trois échecs possibles.
 */
function valeurDeProp(montage: string, prop: string): string | null {
  const debut = montage.indexOf(`${prop}={`)
  if (debut === -1) return null
  const ouvrante = debut + prop.length + 1
  let depth = 0
  for (let i = ouvrante; i < montage.length; i++) {
    if (montage[i] === '{') depth++
    else if (montage[i] === '}') {
      depth--
      if (depth === 0) return montage.slice(ouvrante + 1, i)
    }
  }
  return null
}

describe('B/AC7 — la composition des statuts atteint le cadre 2, maillon par maillon', () => {
  const page = lire('src/app/especes/page.tsx')
  const client = lire('src/app/especes/EspecesPageClient.tsx')

  it('la page résout la clé SERVEUR et passe les DEUX valeurs au loader', () => {
    expect(page).toContain('resolveStatutsConfig')
    // ⚠️ La valeur RÉSOLUE, pas le dérivé `statutsCarte` : celui-ci ne porte que
    // `{pilule, porteePreferee}` et AUCUN masque (réglages (c)/(d) de S6). Le confondre avec la
    // composition est exactement la fuite muette que cette garde existe pour fermer.
    expect(page).toContain('statutsConfig={statutsResolus}')
    // ⛔ **La valeur PASSÉE doit être celle qui est DÉRIVÉE — deux assertions indépendantes ne
    // le prouvent pas** (correctif de revue adverse, mutation exécutée). La version d'origine
    // écrivait `toContain('regionRef={')` + `toContain('config.region_ref?.cd_sig')` : or la
    // dérivation existe DÉJÀ pour `statutsCarte`, donc elle survit à la mutation. Remplacer le
    // passage par `regionRef={[]}` sortait **12/12 vert** — la LRR du tenant se classait alors
    // « Régionale (autre région) » dans le cadre pendant que la fiche l'affichait juste
    // (divergence de la famille INV-007, parfaitement muette). On lie donc les deux bouts.
    expect(page).toMatch(/const\s+regionRefCadre\s*=\s*config\.region_ref\?\.cd_sig/)
    expect(page).toContain('regionRef={regionRefCadre}')
  })

  it('le loader forwarde toutes ses props (aucun maillon ne filtre)', () => {
    const loader = lire('src/app/especes/EspecesPageClientLoader.tsx')
    expect(loader).toContain('{...props}')
  })

  it.each(PROPS)('`EspecesPageClient` reçoit `%s` ET le repasse au cadre', (prop) => {
    // ⚠️ On compte les occurrences : un fichier qui DÉCLARE la prop dans son type sans jamais
    // la transmettre contiendrait quand même le mot. C'est la faute exacte qu'on cherche —
    // déclarée, typée, et jamais passée. Déclaration (type + destructuration) + passage ⇒ ≥ 3.
    const occurrences = (client.match(new RegExp(`\\b${prop}\\b`, 'g')) ?? []).length
    expect(
      occurrences,
      `EspecesPageClient mentionne \`${prop}\` sans le transmettre : le cadre retombera sur le ` +
        `statu quo (tous les statuts visibles, aucune région de référence) sans qu'aucun test ne rougisse.`
    ).toBeGreaterThanOrEqual(3)
    expect(client).toContain(`${prop}={${prop}}`)
  })

  it('le montage de `CadreTaxonInline` reçoit les deux valeurs', () => {
    // ⚠️ On lit le MONTAGE, pas le fichier : `EspecesPageClient` cite `statutsCarte` à quatre
    // endroits pour `Zone5Especes`, un `toContain` global serait donc vert sans rien prouver.
    const montages = montagesDe(client, 'CadreTaxonInline')
    expect(montages.length, 'CadreTaxonInline doit être monté (site desktop, mode Tableau)').toBe(1)
    for (const m of montages) {
      for (const prop of PROPS) {
        expect(m, `ce montage du cadre ignore \`${prop}\` : ${m}`).toContain(`${prop}=`)
      }
    }
  })

  /**
   * ⛔ **AC-N6 — le mobile ne reçoit rien.** Le cadre 2 est mesuré à ~1250 px, la card arbre
   * mobile à ~330 : un split y donnerait deux colonnes de 160 px. La prop `detailPanel` n'est
   * donc câblée qu'au site DESKTOP, et c'est le gate `isTable && Boolean(detailPanel)` de
   * `RepresentationHost` qui rend ce choix effectif. Un second `detailPanel` ajouté « par
   * symétrie » avec les deux `ZoomBoundsProvider` / les deux `Zone5Especes` casserait le mobile
   * sans rien casser en test de rendu desktop.
   */
  it('AC-N6 — un SEUL `detailPanel`, jamais un second sur le jumeau mobile', () => {
    const montages = client.match(/detailPanel=/g) ?? []
    expect(montages).toHaveLength(1)
  })

  it('le scan MORD réellement (contrôle anti-tautologie)', () => {
    // Faute n°1 — le montage amputé d'une des deux valeurs.
    const m = montagesDe('<CadreTaxonInline node={n} statutsConfig={c} />', 'CadreTaxonInline')
    expect(m).toHaveLength(1)
    expect(m[0].includes('statutsConfig=')).toBe(true)
    expect(m[0].includes('regionRef=')).toBe(false)

    // Faute n°2 — le montage écrit sur PLUSIEURS LIGNES, style réel du dépôt (Prettier). Le
    // compteur de virgules de la garde S6 s'était fait avoir exactement là.
    const multi = montagesDe('<X\n  node={n}\n  statutsConfig={c}\n  regionRef={r}\n/>', 'X')
    expect(multi).toHaveLength(1)
    expect(multi[0]).toContain('regionRef=')

    // ⛔ **Faute n°3 — LA raison d'être de `montagesDe`.** Une prop placée APRÈS une balise
    // imbriquée : un `[\s\S]*?\/>` s'arrête à la fermeture de l'enfant et ne la voit jamais.
    const imbrique = '<X chip={<Pill />} regionRef={r} />'
    expect(montagesDe(imbrique, 'X')[0]).toContain('regionRef=')
    expect(imbrique.match(/<X\b[\s\S]*?\/>/g)![0]).not.toContain('regionRef=')

    // ⛔ **Faute n°4 — la forme À ENFANTS.** Sans arrêt sur le `>` de profondeur 0, le scan
    // dévorait le reste du fichier jusqu'au `/>` d'un composant sans rapport, et poussait un
    // blob qui contenait les props recherchées **par accident**. On borne à la balise ouvrante.
    const enfants = montagesDe('<X a={1}>\n  <Y b={2} />\n</X>\n<Z c={3} />', 'X')
    expect(enfants).toHaveLength(1)
    expect(enfants[0]).toBe('<X a={1}>')
    expect(enfants[0]).not.toContain('b={2}')
    expect(enfants[0]).not.toContain('c={3}')

    // ⛔ **Faute n°5 — la profondeur NÉGATIVE.** Une accolade fermante orpheline ne doit pas
    // faire ramasser un montage arbitraire : on abandonne plutôt que d'inventer.
    expect(montagesDe('{cond && <X a={1}} ceci est cassé', 'X')).toHaveLength(0)

    // ⛔ **Faute n°6 — un `>` DANS une valeur d'attribut** ne ferme pas la balise.
    const cite = montagesDe('<X title="a > b" regionRef={r} />', 'X')
    expect(cite).toHaveLength(1)
    expect(cite[0]).toContain('regionRef=')

    // ⛔ **Le bornage de `valeurDeProp` MORD** : sans lui, un `?` légitime ailleurs dans le
    // montage était compté comme un ternaire dans `chip` (faux positif mesuré).
    const avecOptionnel = '<X chip={<Pill />} onSelect={h?.select} />'
    expect(valeurDeProp(avecOptionnel, 'chip')).toBe('<Pill />')
    expect(avecOptionnel).toMatch(/chip=\{[\s\S]*\?/) // …ce que l'ancien motif accusait à tort
    const ternaire = '<X chip={etat === "nonFiltre" ? <Pill /> : null} />'
    expect(valeurDeProp(ternaire, 'chip')).toMatch(/\?/)
  })
})

/**
 * Le bout de chaîne que la garde ci-dessus ne voit pas : `CadreTaxonInline` reçoit-il ces
 * valeurs pour LES DONNER au bloc ? Sans ces deux lignes, la chaîne serait vérifiée jusqu'à
 * l'avant-dernier maillon — et le dernier est celui qui compte.
 */
describe('B/AC7 — le cadre transmet au bloc, et monte les composants de FICHE (AC-N1)', () => {
  const cadre = lire('src/components/especes/CadreTaxonInline.tsx')

  it('`BlocStatutsEspece` reçoit la composition ET la région de référence', () => {
    const montages = montagesDe(cadre, 'BlocStatutsEspece')
    expect(montages.length, 'le bloc statuts espèce doit être monté dans le cadre').toBe(1)
    expect(montages[0]).toContain('statutsConfig={statutsConfig}')
    expect(montages[0]).toContain('regionRef={regionRef}')
    // Le variant sans titre — AC1. Sans lui, le cadre remonterait le `<h3>` de la fiche.
    expect(montages[0]).toContain('variant="cadre"')
  })

  it('`BlocRepartitionLr` est monté en variant `cadre`, AVEC une pastille inconditionnelle', () => {
    const montages = montagesDe(cadre, 'BlocRepartitionLr')
    expect(montages.length, 'le bloc répartition doit être monté dans le cadre').toBe(1)
    expect(montages[0]).toContain('variant="cadre"')
    expect(montages[0]).toContain('chip={<LectureSeulePill')
    // ⛔ **AC3 — INCONDITIONNELLE.** Le binding de fiche monte la pastille selon
    // `etatPiluleFor(...) === 'nonFiltre'`, parce que la fiche filtre *parfois*. Le cadre ne
    // filtre *jamais* : y recopier la condition la ferait dépendre d'un état qui n'existe pas
    // ici, et sa première valeur par défaut la ferait disparaître EN SILENCE — un bloc de
    // pourcentages sans son avertissement, dans un écran qui filtre (D9).
    expect(montages[0]).not.toContain('etatPiluleFor')
    // ⚠️ Ciblé sur un ternaire DANS la valeur de `chip`, et BORNÉ à elle (cf. `valeurDeProp`) :
    // un `?` cherché « quelque part après `chip=` » rougirait au premier `foo?.bar` ajouté
    // ailleurs dans le montage — un faux positif coûteux à diagnostiquer, donc une garde qu'on
    // finit par retirer. C'était exactement le cas de la version d'origine.
    const chip = valeurDeProp(montages[0], 'chip')
    expect(chip, 'la prop `chip` doit être passée au bloc taxon').not.toBeNull()
    expect(chip).not.toMatch(/\?/)
  })

  it('AC-N1 — aucun composant de statuts NEUF : ce sont les blocs de fiche qui sont montés', () => {
    // La doctrine du 2026-06-30 (parité stricte + code partagé) a déjà coûté la suppression de
    // `FicheChartActions`/`FicheChartExportCard`. Un `CadreStatutsBar` serait le signal qu'on
    // s'est trompé de story — on vérifie donc l'IMPORT, pas seulement le montage.
    expect(cadre).toContain("from '@/components/fiche-taxon/sections/BlocStatutsEspece'")
    expect(cadre).toContain("from '@/components/fiche-taxon/sections/BlocRepartitionLr'")
    expect(cadre).not.toMatch(/CadreStatuts|StatutsBar/)
  })

  it('AC-N2 — aucune règle de statut réécrite : tout passe par les fonctions pures', () => {
    // ⚠️ Un second exemplaire d'une règle de statut est EXACTEMENT ce que C2 a payé (111 espèces
    // dont la pilule contredisait le badge de leur propre fiche) — INV-007.
    expect(cadre).toContain('construireRepartitionLr')
    expect(cadre).not.toMatch(/classifyStatuts|lrSeverityRank|PRIORITE_SELECTION_PORTEE/)
  })

  it('AC-N4 — le cadre ne lit toujours AUCUN store de filtres', () => {
    expect(cadre).not.toMatch(/useAppStore|useFiltersStore|applyFilterEvent|setActiveNode/)
  })

  /**
   * ⛔ **AC10 n'était asserté qu'au TIERS** (relevé en revue adverse, mutations exécutées) :
   * supprimer le `DashboardErrorBoundary` du bloc 5 sortait **237/237 vert**, supprimer son
   * `BlocSkeleton` **63/63 vert**. Seul le `BlocErreur` mordait. Or la boundary est précisément
   * ce qui empêche un `throw` de l'un des deux blocs — tous deux nourris par un payload réseau —
   * d'emporter le cadre ENTIER (identité, photos, KPI, liste d'espèces).
   */
  it('AC10 — le bloc 5 a sa boundary, son squelette ET son message d’erreur', () => {
    expect(cadre, 'le bloc statuts doit être borné par sa propre boundary').toContain(
      'statKey="cadreTaxonStatuts"'
    )
    expect(cadre, 'AC10 exige un squelette pendant le chargement').toContain(
      'label="Chargement des statuts"'
    )
    expect(cadre).toContain('Statuts momentanément indisponibles')
  })

  /**
   * ⛔ **Le drapeau de chargement est PAR ROUTE, comme les drapeaux d'erreur.** Servir le bloc 5
   * avec le `loading` commun faisait attendre les KPI (et, côté taxon, la liste d'espèces) sur
   * une route qu'ils n'ont jamais demandée — une régression de latence qu'aucun test de rendu ne
   * voit, puisque tous attendent la fin de tout.
   */
  it('AC-12h — le squelette des statuts est piloté par `loadingStatuts`, jamais par `loading`', () => {
    expect(cadre).toMatch(/\{loadingStatuts \?[\s\S]{0,200}Chargement des statuts/)
    expect(cadre).toContain('loadingStatuts: especeLoadingStatuts')
    expect(cadre).toContain('loadingStatuts: taxonLoadingStatuts')
  })
})

/**
 * **AC5 — le nom accessible est DÉRIVÉ du registre, et cette moitié-là n'était pas exécutable.**
 *
 * ⛔ Relevé en revue adverse (2026-08-06), mutation exécutée : remplacer
 * `ficheVisuLabel(STAT_KEY)` par le littéral `'Détail des statuts'` — strictement égal au défaut
 * du registre — sortait **237/237 vert**. Tous les tests de rendu calculent leur attendu avec
 * `ficheVisuLabel(...)` : un littéral égal au défaut les satisfait exactement. Le risque n'est
 * pas théorique — `ficheVisuLabel` = `ficheVisuLabelOverride(key) ?? ficheVisuRegistryLabel(key)`,
 * et l'override est le RENOMMAGE PAR TENANT de l'écran admin. Un littéral rend le nom accessible
 * sourd à ce renommage, et la divergence est invisible (seul un lecteur d'écran l'entend).
 *
 * C'est le patron exact d'`ancreStatutsFiche.test.ts` : ce qui garde une valeur dérivée, c'est
 * une lecture de SOURCE, jamais un rendu.
 */
describe('B/AC5 — le nom accessible est dérivé du registre, jamais recopié', () => {
  const BLOCS = [
    {
      fichier: 'src/components/fiche-taxon/sections/BlocStatutsEspece.tsx',
      label: ficheVisuLabel('fiche.statutsDetail'),
    },
    {
      fichier: 'src/components/fiche-taxon/sections/BlocRepartitionLr.tsx',
      label: ficheVisuLabel('fiche.repartitionLr'),
    },
  ]

  it.each(BLOCS)('$fichier dérive son `aria-label` et n’en recopie pas le libellé', ({ fichier, label }) => {
    const src = lire(fichier)
    expect(src, "l'`aria-label` du variant `cadre` doit être dérivé du registre").toMatch(
      /'aria-label':\s*ficheVisuLabel\(STAT_KEY\)/
    )
    // …et le libellé n'est écrit NULLE PART en dur (le titre visible le dérive aussi).
    for (const forme of [`'${label}'`, `"${label}"`, `\`${label}\``, `>${label}<`]) {
      expect(src, `libellé recopié en dur : ${forme}`).not.toContain(forme)
    }
  })
})
