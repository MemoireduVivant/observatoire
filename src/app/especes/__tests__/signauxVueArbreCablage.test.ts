// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-table-depliage-initial` — **garde STATIQUE du câblage
 * container → `TreeViewSignalsProvider` → `useTreeViewSignals`**, pour les deux signaux
 * (`selectedSpecies`, `resetNonce`).
 *
 * ⭐ **Pourquoi une analyse de source et pas un rendu.** Ce que la correction promet est une
 * propriété du DÉPÔT (« les signaux atteignent la table, sur les DEUX viewports »), pas d'un rendu
 * particulier : un test de rendu monté sur un viewport donné serait **aveugle à la disparition du
 * provider de l'autre** — le piège déjà rencontré ici même pour `ZoomBoundsProvider` (26-15) et pour
 * le gate « À propos ». Le comportement de la table sous provider, lui, est couvert par
 * `representations/__tests__/TaxoTreeTable.test.tsx`.
 *
 * ⚠️ Et l'E2E n'y peut rien : le serveur Playwright tourne sans base de données ⇒ catalogue vide,
 * aucune card d'espèce à cliquer, aucun filtre à vider. Même précédent que le shim `share_menu` :
 * la preuve est unitaire.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

const ESPECES = path.resolve(__dirname, '..')
const REPRS = path.resolve(__dirname, '../../../components/dashboards/representations')
const CLIENT = fs.readFileSync(path.join(ESPECES, 'EspecesPageClient.tsx'), 'utf8')
const TABLE = fs.readFileSync(path.join(REPRS, 'TaxoTreeTable.tsx'), 'utf8')
const ICICLE = fs.readFileSync(path.join(REPRS, 'IcicleRepresentation.tsx'), 'utf8')
const SUNBURST = fs.readFileSync(path.join(REPRS, 'SunburstRepresentation.tsx'), 'utf8')
const RADIAL = fs.readFileSync(path.join(REPRS, 'RadialTreeRepresentation.tsx'), 'utf8')

/** Lignes de code (les commentaires ont le droit de parler du câblage — c'est leur travail). */
const estCommentaire = (l: string) => /^\s*(\/?\*|\/\/|\{\/\*)/.test(l)
const codeDe = (src: string) => src.split('\n').filter((l) => !estCommentaire(l))

describe('le Provider enveloppe TOUS les montages, desktop ET mobile', () => {
  const lignes = codeDe(CLIENT)

  it('les deux surfaces de montage sont trouvées (sinon la garde ne mesure rien)', () => {
    expect(lignes.filter((l) => /<RepresentationHost\b/.test(l)).length).toBe(2)
  })

  it('⭐⭐ CHAQUE `<RepresentationHost>` est enveloppé par un `<TreeViewSignalsProvider>` ouvert', () => {
    // ⚠️ Compter les providers ne suffirait pas : deux providers posés au même endroit passeraient
    // le compte et laisseraient l'autre viewport nu. On vérifie l'IMBRICATION, pas le nombre.
    let profondeur = 0
    const nus: number[] = []
    lignes.forEach((l, i) => {
      if (/<TreeViewSignalsProvider\b/.test(l)) profondeur += 1
      if (/<RepresentationHost\b/.test(l) && profondeur === 0) nus.push(i + 1)
      if (/<\/TreeViewSignalsProvider>/.test(l)) profondeur -= 1
    })
    expect(nus).toEqual([])
    // …et tous les providers ouverts sont refermés (sinon la garde ci-dessus se laisse berner par
    // une balise fermante manquante qui garderait `profondeur` positive jusqu'à la fin du fichier).
    expect(profondeur).toBe(0)
  })

  it('⛔ le Provider est alimenté par la valeur MÉMOÏSÉE, jamais par un littéral inline', () => {
    // `signals={{ selectedSpecies: null, resetNonce: 0 }}` garderait la chaîne « branchée » à
    // l'œil nu tout en la rendant inerte — et un littéral inline changerait d'identité à chaque
    // rendu, re-rendant les deux consommateurs pour rien.
    const valeurs = [...CLIENT.matchAll(/<TreeViewSignalsProvider\s+signals=\{([^}]*)\}/g)].map((m) =>
      m[1].trim()
    )
    expect(valeurs).toEqual(['treeViewSignals', 'treeViewSignals'])
    expect(codeDe(CLIENT).join('\n')).toMatch(/const\s+treeViewSignals\s*=\s*useMemo</)
  })
})

describe('signal 1 — l’espèce sélectionnée', () => {
  it('⛔ la valeur est gardée au rang `espece` — un taxon supra ne passe JAMAIS par ce canal', () => {
    // Sans la garde de rang, un clic de nœud supra ferait chercher son `cd_ref` dans
    // `speciesData` (keyée par cd_ref d'ESPÈCE) : lookup vide, dépliage muet — et surtout deux
    // canaux racontant la même chose, alors que `activeSelection` fait déjà ce travail.
    expect(codeDe(CLIENT).join('\n')).toMatch(
      /const\s+selectedSpeciesCdRef[\s\S]{0,200}?activeNode\?\.rang === 'espece'/
    )
  })
})

describe('signal 2 — le retour à la position de base', () => {
  const code = codeDe(CLIENT).join('\n')

  it('⭐⭐ `handleClearAll` avance le nonce — sans ça, la poubelle vide les filtres et laisse la vue', () => {
    // La mutation à craindre : retirer cette seule ligne. Les filtres se videraient, le cadre 2
    // redeviendrait vide, et l'arbre resterait ouvert exactement où il était — l'écran à
    // mi-chemin entre deux états, sans erreur ni test rouge ailleurs.
    expect(code).toMatch(/const handleClearAll = useCallback\(\(\) => \{[\s\S]{0,240}?setResetVueNonce\(/)
  })

  it('⛔ le nonce n’est avancé QUE par la corbeille et son équivalent au Précédent : les gestes ordinaires ne replient pas l’arbre', () => {
    // Le toggle-off d'un nœud (`handleFilterNode(null)`) remet lui aussi `activeNode` à null.
    // L'avancer là replierait tout l'arbre sur un geste que personne n'a visé.
    // Second site ADMIS (revue de code de `backlog-especes-vue-derivee-du-filtre-2`, 2026-09-29) :
    // un Précédent qui RESTAURE une vue vide depuis une vue qui ne l'était pas est la corbeille
    // rejouée ; il est gardé par `estVueVide`, jamais inconditionnel.
    const avancees = [...code.matchAll(/setResetVueNonce\(/g)].length
    expect(avancees).toBe(2)
    expect(code).toMatch(/if \(estVueVide\(vue\) && !estVueVide\(avant\)\) setResetVueNonce\(/)
  })

  it('⛔ le nonce est un COMPTEUR monotone, jamais un booléen remis à zéro', () => {
    // Un `setResetVueNonce(0)` quelque part ferait « rejouer » un reset au prochain incrément
    // depuis la même valeur — et surtout, une valeur qui revient en arrière est indistinguable
    // d'un reset pour le `!==` de la table.
    expect(code).toMatch(/setResetVueNonce\(\(n\) => n \+ 1\)/)
  })
})

/**
 * ⛔ **RETOURNÉ par `backlog-especes-vue-derivee-du-filtre-1`** : le titre disait « le consommateur
 * est la TABLE, et personne d'autre ». Depuis, le canal porte aussi la racine de VUE et le geste qui
 * la pose : l'Empilement et le Rayonnement la lisent, et la table en lit le geste (Maj+Entrée). Ce
 * qui reste vrai et reste gardé : les deux signaux d'origine ne sont lus QUE par la table, et le host
 * ne forwarde rien.
 *
 * `backlog-especes-vue-derivee-du-filtre-2` : la COURONNE rejoint les lecteurs de la racine de vue,
 * avec la même lecture exacte que les deux autres.
 */
describe('les consommateurs sont nommés : la TABLE, l’EMPILEMENT, le RAYONNEMENT, la COURONNE', () => {
  const table = codeDe(TABLE).join('\n')

  it('`TaxoTreeTable` lit les deux signaux d’origine ET le geste de zoom (Maj+Entrée)', () => {
    expect(table).toMatch(/const \{ selectedSpecies, resetNonce, onZoomNode \} = useTreeViewSignals\(\)/)
  })

  it.each([
    ['IcicleRepresentation', ICICLE],
    ['SunburstRepresentation', SUNBURST],
    ['RadialTreeRepresentation', RADIAL],
  ])('`%s` lit la racine de vue et le geste, et RIEN d’autre du canal', (_nom, src) => {
    const code = codeDe(src).join('\n')
    expect(code).toMatch(/const \{ racineVue, onZoomNode \} = useTreeViewSignals\(\)/)
    // Les signaux de DÉPLIAGE sont l'affaire de la table : une repr à aire qui les lirait
    // replierait sa vue sur un geste qui ne la concerne pas.
    expect(code).not.toMatch(/selectedSpecies|resetNonce/)
  })

  it('⛔ le contexte porte la racine EFFECTIVE, jamais la racine stockée', () => {
    // `racineZoom` brute ferait dessiner une vue zoomée sous « Sélectionnez un taxon » : c'est
    // `racineEffective` (contrainte par le filtre) qui doit voyager, D1.
    const code = codeDe(CLIENT).join('\n')
    expect(code).toMatch(/const racineVue = useMemo\(\s*\(\) => racineEffective\(/)
    expect(code).toMatch(/racineVue,\s*\n\s*onZoomNode: handleZoomNode/)
    expect(code).not.toMatch(/racineVue: racineZoom/)
  })

  it('⭐ le reset REMPLACE le dépliage ; les trois autres FUSIONNENT', () => {
    // Le piège : router le reset par `deplier()` (la fusion) — il ne replierait alors rien, et le
    // geste n'aurait aucun effet visible. C'est exactement le bug d'origine, réintroduit.
    expect(table).toMatch(/setExpandedKeys\(new Set\(defaultExpandedKeys\(root\)\)\)/)
  })

  it('⛔ le host ne forwarde rien : zéro `if (repr === …)` ajouté (INV-A)', () => {
    const host = fs.readFileSync(path.join(REPRS, 'RepresentationHost.tsx'), 'utf8')
    expect(codeDe(host).join('\n')).not.toMatch(/TreeViewSignals|SelectedSpecies|racineVue|onZoomNode/)
  })

  it('⛔ le contrat des 7 représentations reste inchangé (axe INV-B)', () => {
    const types = fs.readFileSync(path.join(REPRS, 'types.ts'), 'utf8')
    // `activeSelection` reste `SupraCoord | null` : l'espèce ne peut pas y entrer, et c'est
    // précisément la raison d'être du canal séparé.
    expect(types).toMatch(/activeSelection:\s*SupraCoord \| null/)
    expect(types).not.toMatch(/selectedSpecies|resetNonce|racineVue|onZoomNode/i)
  })
})
