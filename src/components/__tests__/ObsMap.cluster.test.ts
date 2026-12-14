// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde du CLIC SUR UN CLUSTER territoire — story `backlog-clic-cluster-territoire` (AC-4).
 *
 * Le territoire était le seul des deux mondes à répondre à un clic sur un amas par un
 * INVENTAIRE (`getClusterLeaves(id, Infinity, 0)` → panneau) au lieu d'un ZOOM. C'est
 * l'**inversion de parité n° 1** (`docs/parite-fiche-territoire.md`) : ici, c'est l'espèce
 * qui portait le comportement correct, et c'est le territoire qui s'aligne.
 *
 * ⚠️ **Pourquoi une garde STATIQUE et pas un test de rendu.** `ObsMap` n'a aucun harnais de
 * rendu : ses markers de cluster sont des `<div>` créés impérativement dans une boucle pilotée
 * par l'événement `render` de MapLibre, et le handler vit sur `el.addEventListener`. Un mock
 * capable de faire naître ce div coûterait plus que le code qu'il garde — et il testerait
 * surtout le mock. Même parti pris, pour la même raison, que `ObsMap.panneauPartage.test.ts`
 * (« garde de CÂBLAGE, pas de rendu ») et que `carte/__tests__/obsPointTooltip.garde.test.ts`.
 *
 * ⚠️ Ce que ces assertions verrouillent n'est PAS une propreté : c'est le fait qu'aucun chemin
 * cluster ne rouvre le panneau. Depuis que la story `backlog-popup-points-obs-cachees` a
 * supprimé la prop `total`, le panneau **compte lui-même** les features qu'il reçoit. Un
 * `getClusterLeaves` de retour, borné « défensivement », ferait donc annoncer « 20 observations »
 * sur un amas qui en porte 4 704 : le mensonge d'en-tête que ces deux stories existent pour
 * tuer, réintroduit par la porte de la garde. Rien ne casserait, rien ne se verrait.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const source = readFileSync(join(process.cwd(), 'src/components/ObsMap.tsx'), 'utf-8')

/**
 * Retire les commentaires : une décision est souvent CITÉE dans le commentaire qui l'interdit.
 *
 * ⚠️ Les commentaires de FIN DE LIGNE comptent autant que les lignes entières, et c'est le cas
 * qui mordait : `m.easeTo({…})  // remplace l'ancien getClusterLeaves(id, Infinity, 0)` faisait
 * rougir les gardes d'absence de ce fichier sans qu'une ligne de comportement ait bougé. On
 * exige un blanc avant le `//` — sans quoi le `//` de `https://` serait pris pour un
 * commentaire et amputerait la ligne.
 */
function codeSeul(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((l) => !l.trim().startsWith('//'))
    .map((l) => l.replace(/\s+\/\/.*$/, ''))
    .join('\n')
}

const code = codeSeul(source)

/**
 * Le handler de clic du marker de cluster, isolé. On l'extrait plutôt que d'interroger le
 * fichier entier : `easeTo` et `setObsPanel` vivent tous deux ailleurs dans `ObsMap` (recadrage
 * sur le territoire, clic sur point isolé), donc une assertion posée sur la source globale
 * serait verte pour de mauvaises raisons.
 */
const handlerCluster = /el\.addEventListener\('click',[\s\S]*?\n {12}\}\)/.exec(code)

describe('AC-4 — le clic sur un cluster territoire ZOOME, il ne déverse plus', () => {
  it('le handler du marker de cluster est isolé EN ENTIER', () => {
    expect(handlerCluster).not.toBeNull()

    // ⚠️ L'assertion la plus importante du fichier, et la moins évidente. Toutes les gardes
    // ci-dessous sont NÉGATIVES et portent sur cette capture : une capture TRONQUÉE les rend
    // toutes vraies — non par absence du code interdit, mais par absence de code tout court.
    // Or la regex est non-gourmande et s'arrête au premier `})` à 12 espaces : la première
    // closure interne (`.then`, `setTimeout`, callback) refermée à cette colonne couperait
    // la capture en silence, et la suite resterait verte sur un revert complet.
    // On ancre donc la capture sur la DERNIÈRE ligne connue du handler.
    expect(handlerCluster![0]).toContain('Cluster click error')
  })

  it('fait `easeTo` sur le zoom d’expansion, sans AUCUNE condition de seuil', () => {
    // Parité avec `EspeceMap` (`getClusterExpansionZoom().then(zoom => easeTo(…))`).
    expect(handlerCluster![0]).toContain('getClusterExpansionZoom')
    expect(handlerCluster![0]).toContain('easeTo')

    // ⚠️ Le comportement supprimé n'était pas `getClusterLeaves` en soi : c'était la BRANCHE
    // `if (expansionZoom <= CLUSTER_MAX_ZOOM)` qui lui donnait son `else`.
    expect(handlerCluster![0]).not.toContain('CLUSTER_MAX_ZOOM')

    // …et interdire l'IDENTIFIANT ne suffit pas : `if (expansionZoom <= 14) easeTo(…)`
    // rejouerait le seuil avec un littéral, passerait toutes les assertions ci-dessus, et
    // rendrait à nouveau le clic mort au-delà. Le handler ne doit porter AUCUNE branche
    // conditionnelle sur le zoom — la seule garde `if` admise est celle du démontage
    // (`if (destroyed) return`), qui ne parle pas de zoom.
    const conditions = handlerCluster![0].match(/\bif\s*\(/g) ?? []
    expect(conditions).toHaveLength(1)
    expect(handlerCluster![0]).toContain('if (destroyed) return')
  })

  it('n’OUVRE aucun panneau depuis un cluster (il a le droit de le fermer)', () => {
    expect(handlerCluster![0]).not.toContain('getClusterLeaves')
    // ⚠️ `setObsPanel({` et non `setObsPanel` : le handler DOIT pouvoir fermer le panneau
    // (`setObsPanel(null)`), puisque son `stopPropagation()` le prive du handler de
    // fermeture posé sur la carte. Ce qui est interdit, c'est de le REMPLIR.
    expect(handlerCluster![0]).not.toContain('setObsPanel({')
    expect(handlerCluster![0]).toContain('setObsPanel(null)')
  })

  it('AC-2 (a fortiori) — `getClusterLeaves` a disparu du fichier, borné ou non', () => {
    // AC-1/AC-2/AC-3 portaient sur le BORNAGE de cet appel ; le lot complet les rend sans
    // objet en supprimant l'appel. La garde de bornage est donc remplacée par une garde
    // d'absence, strictement plus forte : elle interdit aussi le `(id, 20, 0)`.
    //
    // ⛔ Ne pas y adjoindre un `not.toContain('Infinity')` de fichier entier, comme une
    // première version le faisait : `ObsMap` calcule des emprises, et `let min = Infinity`
    // est un idiome légitime qui rougirait sous un `it` parlant de clusters. La garde utile
    // est le nom de l'appel, pas un mot-clé du langage.
    expect(code).not.toContain('getClusterLeaves')
  })
})

describe('un amas doit TOUJOURS pouvoir se désagréger (revue de code)', () => {
  it('`clusterMaxZoom` est borné sous le plafond de zoom de la carte, jamais figé', () => {
    // ⚠️ La faute que cette garde attrape est celle que la story a INTRODUITE, et elle est
    // silencieuse et tenant-dépendante : depuis que le clic sur un amas ne fait plus que
    // zoomer, un amas qui ne peut pas se scinder est un geste MORT — et les observations
    // qu'il couvre deviennent inatteignables, le territoire n'ayant pas de vue mailles de
    // repli (AC-13). Or `maxZoom` est administrable et descend jusqu'à 10
    // (`max_zoom`, `adminSchemas.ts`) : avec un `clusterMaxZoom: 14` en dur, tout amas
    // visible au zoom maximal a un zoom d'expansion au-delà du plafond, `easeTo` est clampé
    // par MapLibre, et la carte ne bouge plus jamais. Aucune erreur, aucun log, aucun test.
    //
    // La carte fiche (`EspeceMap`), dont ce handler tient sa parité, ne pose AUCUN `maxZoom` :
    // elle n'a jamais porté ce risque. La parité a importé le comportement, pas sa condition
    // de sûreté — c'est précisément ce que cette garde retient.
    expect(code).toContain('clusterMaxZoom: Math.min(CLUSTER_MAX_ZOOM, m.getMaxZoom() - 1)')
    expect(code).not.toMatch(/clusterMaxZoom:\s*\d/)
  })

  it('le zoom demandé progresse toujours et respecte le plafond admin', () => {
    // `getClusterExpansionZoom` ne REJETTE PAS sur un id périmé (supercluster rend
    // `(id - points.length) % 32`, négatif compris) : sans plancher, un clic sur un marker
    // survivant à un `setData` dézoomerait la carte au minimum. Sans plafond, le `easeTo`
    // viserait au-delà de la contrainte admin.
    expect(handlerCluster![0]).toContain('m.getZoom() + 1')
    expect(handlerCluster![0]).toContain('m.getMaxZoom()')
  })
})

describe('non-régression — le panneau garde son unique ouvreur', () => {
  it('exactement UN site ouvre le panneau : le clic sur un point non clusterisé', () => {
    // Le compte est l'assertion : un second ouvreur, c'est un second contrat d'en-tête à
    // tenir. `setObsPanel(null)` (fermetures) n'est pas compté — seul l'appel qui construit
    // un état l'est.
    const ouvertures = code.match(/setObsPanel\(\{/g) ?? []
    expect(ouvertures).toHaveLength(1)

    const handlerPoint = /m\.on\('click', 'unclustered-point',[\s\S]*?\n {6}\}\)/.exec(code)
    expect(handlerPoint).not.toBeNull()
    expect(handlerPoint![0]).toContain('setObsPanel({')
    // `pointExact: true` reste passé EXPLICITEMENT alors qu'il est désormais la seule valeur
    // émise : la prop plafonne l'affirmation « à ce point exact » du panneau, et son défaut
    // (`true`) ment par omission pour tout appelant futur qui l'oublierait.
    expect(handlerPoint![0]).toContain('pointExact: true')
  })
})
