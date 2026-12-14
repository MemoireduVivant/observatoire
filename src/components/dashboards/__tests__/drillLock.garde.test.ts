// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Verrou de la vue figée (`?lock=1`) sur les dashboards à drill LOCAL — story
 * `spec-vue-figee-drilldown-inerte`.
 *
 * ## Ce que cette garde attrape, et pourquoi un test de rendu ne suffit pas
 * La garde de la vue figée vit dans le store : elle n'attrape que ce qui passe PAR le store.
 * Un dashboard qui maintient son cadrage dans un `useState` parallèle échappe au verrou, et
 * l'échec est MUET — la page reste normale, le clic « marche », c'est la promesse du lien
 * partagé qui se rompt. Un test de rendu ne mord que sur les composants qu'il rend ; il est
 * aveugle au dashboard ajouté demain. D'où cette moitié STATIQUE.
 *
 * ## Le critère est NOMINAL + FORMEL, et sa limite est assumée
 * On repère un état de drill local à son nommage ET à sa forme de pile (initialisation en
 * tableau). Un futur composant qui appellerait son état `zoomPath` passerait entre les mailles. Le
 * critère structurel qu'on aurait préféré — « appelle `onDrillChange` en direct » — produit
 * un FAUX POSITIF documenté : `SankeyGroupesStatuts` l'appelle aussi, mais son `onBack`
 * délègue à `removeFilter`, donc son drill dérive des FILTRES et se trouve déjà gardé en
 * amont (comme les 10 autres qui passent par `useDrillBack`). Flagger Sankey aurait poussé
 * à lui ajouter une garde inutile — et à croire le problème plus large qu'il n'est.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'

const DASHBOARDS = path.join(__dirname, '..')

/**
 * Dossiers exclus du scan.
 *
 * ⚠️ `representations/` n'est PAS un oubli : ce sont les représentations de `/especes`, un monde
 * que `setIsViewLocked` n'atteint jamais (call-site unique dans `TerritoirePageClient`) et que la
 * spec met explicitement hors périmètre. Leur re-root vit désormais à la PAGE
 * (`backlog-especes-vue-derivee-du-filtre-1` et `-2` : `racineVue`, `onZoomNode`), et aucun ne
 * matche aujourd'hui, par accident de nommage, mais un futur re-root baptisé
 * `drillPath` y rougirait, et la « réparation » serait d'importer une garde INERTE sur une page
 * jamais verrouillée. Exactement le faux positif qu'on a écarté pour `TreeRepresentation`.
 */
const DOSSIERS_EXCLUS = new Set(['__tests__', 'node_modules', 'presentation', 'representations'])

function fichiersSource(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (DOSSIERS_EXCLUS.has(e.name)) continue
      fichiersSource(p, acc)
    } else if (/\.tsx?$/.test(e.name)) {
      acc.push(p)
    }
  }
  return acc
}

/**
 * Le détecteur, extrait pour être exerçable sur un répertoire ARBITRAIRE.
 * C'est ce qui permet au fossile négatif de traverser le parcours de fichiers réel — sans quoi
 * une rupture de l'énumération (mauvaise racine, récursion perdue) laisserait la garde verte À
 * VIDE, précisément le risque qu'un fossile existe pour écarter.
 */
function fautes(racine: string): string[] {
  const out: string[] = []
  for (const f of fichiersSource(racine)) {
    const brut = fs.readFileSync(f, 'utf8')
    if (VALVE.test(brut)) continue
    const code = lignesDeCode(brut).join('\n')
    if (MOTIF_DRILL_LOCAL.test(code) && !CONSOMME_LA_GARDE.test(code)) {
      out.push(path.relative(racine, f))
    }
  }
  return out
}

/**
 * Déclaration d'un état de drill LOCAL — le cadrage vit hors du store.
 *
 * ⚠️ Deux exigences, et la seconde n'est pas cosmétique : le nom évoque le drill ET
 * l'état s'initialise en TABLEAU (une pile de chemin). Sans la seconde, la garde flaggeait
 * `TreeRepresentation` (`const [drillBack, setDrillBack] = useState<{…}|null>(null)`), qui
 * n'est pas un cadrage mais un MIROIR d'affichage du couple `{label,onBack}` remonté par
 * l'enfant — il ne pilote rien, et sa page (`/especes`) n'est de toute façon jamais
 * verrouillée. Un faux positif ici aurait fait ajouter une garde inerte à un composant sain.
 */
const MOTIF_DRILL_LOCAL = /const\s*\[\s*drill\w*\s*,\s*set\w+\s*\]\s*=\s*useState[^(\n]*\(\s*\[/

/** Le passage obligé. On teste l'IMPORT, pas l'appel : un import mort rougirait au lint. */
const CONSOMME_LA_GARDE = /useDrillLock/

/**
 * Valve — au niveau FICHIER (la faute est une propriété du fichier, pas d'une ligne), raison
 * obligatoire. Un état nommé `drill…` peut légitimement ne rien cadrer : c'est la raison
 * écrite qui rend la décision relisible, pas la valve seule.
 */
const VALVE = /drill-lock-exempt\s*:\s*\S/

/** Ne scanne que du CODE : un commentaire qui cite le motif pour l'expliquer ne doit pas rougir. */
function lignesDeCode(contenu: string): string[] {
  const out: string[] = []
  let dansBloc = false
  for (const brute of contenu.split('\n')) {
    let l = brute
    if (dansBloc) {
      const fin = l.indexOf('*/')
      if (fin === -1) continue
      l = l.slice(fin + 2)
      dansBloc = false
    }
    const debut = l.indexOf('/*')
    if (debut !== -1) {
      const fin = l.indexOf('*/', debut)
      if (fin === -1) {
        l = l.slice(0, debut)
        dansBloc = true
      } else {
        l = l.slice(0, debut) + l.slice(fin + 2)
      }
    }
    const ligne = l.indexOf('//')
    if (ligne !== -1) l = l.slice(0, ligne)
    if (l.trim()) out.push(l)
  }
  return out
}

describe('garde statique : un drill local ne contourne pas la vue figée', () => {
  it('tout dashboard à état de drill local consomme `useDrillLock`', () => {
    expect(
      fautes(DASHBOARDS),
      `Ces dashboards cadrent leur vue depuis un \`useState\` que le store ne voit pas : en vue ` +
        `figée (\`?lock=1\`) leur clic re-roote la visualisation malgré le verrou, et le bouton ` +
        `« ← retour » étant masqué, le visiteur descend sans pouvoir remonter. Consommer ` +
        `\`useDrillLock()\` et sortir en tête du HANDLER (jamais autour du setter : les écritures ` +
        `dérivées rendent la vue figée). Fichiers :\n` +
        fautes(DASHBOARDS).join('\n')
    ).toEqual([])
  })

  it('la surface connue est bien couverte (le scan ne regarde pas dans le vide)', () => {
    // Depuis `backlog-vue-tableau-6` (D6-4), `TreemapTaxonomique` n'a plus de drill local : son
    // nœud affiché se déduit des filtres. `TreeTaxonomique` reste la surface à pile locale.
    for (const nom of ['TreeTaxonomique.tsx']) {
      const code = lignesDeCode(fs.readFileSync(path.join(DASHBOARDS, nom), 'utf8')).join('\n')
      expect(MOTIF_DRILL_LOCAL.test(code), `${nom} devrait déclarer un drill local`).toBe(true)
      expect(CONSOMME_LA_GARDE.test(code), `${nom} devrait consommer useDrillLock`).toBe(true)
    }
    const treemap = lignesDeCode(fs.readFileSync(path.join(DASHBOARDS, 'TreemapTaxonomique.tsx'), 'utf8')).join('\n')
    expect(MOTIF_DRILL_LOCAL.test(treemap), 'TreemapTaxonomique : le drill dérive des filtres (D6-4)').toBe(false)
  })

  it('FOSSILE NÉGATIF — le DÉTECTEUR COMPLET voit une fuite réintroduite, et la nomme', () => {
    // ⚠️ Le fossile traverse `fautes()` → `fichiersSource()` → lecture disque, pas seulement les
    // regex. Exercer les regex seules laisserait une rupture de l'ÉNUMÉRATION (mauvaise racine,
    // récursion perdue, exclusion trop large) rendre la garde verte À VIDE — soit exactement
    // l'échec silencieux qu'un fossile existe pour écarter.
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'drill-lock-fossile-'))
    try {
      fs.mkdirSync(path.join(tmp, 'sous-dossier'))
      fs.writeFileSync(
        path.join(tmp, 'sous-dossier', 'FauxDashboard.tsx'),
        "'use client'\nconst [drillStack, setDrillStack] = useState<string[]>([])\n"
      )
      // Détecté, nommé, et trouvé EN PROFONDEUR (la récursion est exercée).
      expect(fautes(tmp)).toEqual([path.join('sous-dossier', 'FauxDashboard.tsx')])

      // Le même fichier, une fois la garde consommée, ne rougit plus.
      fs.writeFileSync(
        path.join(tmp, 'sous-dossier', 'FauxDashboard.tsx'),
        "import { useDrillLock } from '@/hooks/useDrillLock'\nconst [drillStack, setDrillStack] = useState<string[]>([])\n"
      )
      expect(fautes(tmp)).toEqual([])

      // La valve exempte le fichier — et le test précédent prouve qu'il rougissait sans elle.
      fs.writeFileSync(
        path.join(tmp, 'sous-dossier', 'FauxDashboard.tsx'),
        "// drill-lock-exempt: fixture de test, ne cadre rien\nconst [drillStack, setDrillStack] = useState<string[]>([])\n"
      )
      expect(fautes(tmp)).toEqual([])
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  })

  it('un commentaire qui CITE le motif ne rougit pas', () => {
    const commente = lignesDeCode('// ancien code : const [drillPath, setDrillPath] = useState([])\n').join('\n')
    expect(MOTIF_DRILL_LOCAL.test(commente)).toBe(false)
  })

  it('un MIROIR de bouton retour n’est pas flaggé (anti-faux-positif TreeRepresentation)', () => {
    // `const [drillBack, setDrillBack] = useState<{label,onBack}|null>(null)` porte le nom du
    // drill sans en être un : il reflète ce que l'enfant remonte, il ne cadre rien. C'est la
    // forme TABLEAU du motif qui fait la différence — sans elle, garde inerte sur code sain.
    const miroir = lignesDeCode(
      'const [drillBack, setDrillBack] = useState<{ label: string; onBack: () => void } | null>(null)\n'
    ).join('\n')
    expect(MOTIF_DRILL_LOCAL.test(miroir)).toBe(false)

    const reel = lignesDeCode('const [drillPath, setDrillPath] = useState<string[]>([])\n').join('\n')
    expect(MOTIF_DRILL_LOCAL.test(reel)).toBe(true)
  })

  it('un drill DÉRIVÉ des filtres n’est pas flaggé (anti-faux-positif Sankey)', () => {
    // `SankeyGroupesStatuts` appelle `onDrillChange` en direct comme les deux surfaces
    // fautives, mais son `onBack` passe par `removeFilter` : le store refuse déjà le geste en
    // vue figée. Le flagger aurait fait ajouter une garde inutile — et surestimer le défaut.
    const code = lignesDeCode(
      fs.readFileSync(path.join(DASHBOARDS, 'SankeyGroupesStatuts.tsx'), 'utf8')
    ).join('\n')
    expect(MOTIF_DRILL_LOCAL.test(code)).toBe(false)
    expect(code).toMatch(/removeFilter\(/)
  })

  it('la valve exige une raison', () => {
    expect(VALVE.test('// drill-lock-exempt: état de tri, ne cadre rien')).toBe(true)
    expect(VALVE.test('// drill-lock-exempt:')).toBe(false)
  })
})
