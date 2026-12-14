// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Non-régression TERRITOIRE — story backlog-popup-points-obs-cachees (D6).
 *
 * `ObsMapTooltip` est devenu le panneau COMMUN aux deux mondes : tout ce qu'on lui fait, le
 * territoire le reçoit. Ces changements sont ASSUMÉS, pas subis — mais aucun n'est invisible,
 * et l'un d'eux peut faire BAISSER un compte affiché sur territoire (la déduplication).
 *
 * Garde de CÂBLAGE, pas de rendu : le comportement du panneau est couvert à part
 * (`carte/__tests__/ObsPointTooltip.test.tsx`, 24 assertions). Ce qui est cassable ici, c'est
 * le fil entre la carte et le panneau — une prop oubliée laisse la page normale, la suite
 * verte, et le panneau ment en silence.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const source = readFileSync(join(process.cwd(), 'src/components/ObsMap.tsx'), 'utf-8')

/**
 * Source dépouillée des commentaires — obligatoire pour toute assertion NÉGATIVE.
 *
 * ⚠️ La discipline de ce dépôt est de CITER la décision interdite dans le commentaire qui
 * l'interdit (`ObsMap.tsx` en porte plusieurs, et `ObsPointTooltip.tsx` écrit littéralement
 * `pointExact: false` dans une prose explicative). Une garde d'absence posée sur la source
 * brute rougit donc le jour où quelqu'un DOCUMENTE l'interdit — CI rouge, zéro changement de
 * comportement. Le fichier frère `ObsMap.cluster.test.ts` porte le même helper, pour la même
 * raison ; il n'avait pas été rapatrié ici.
 */
const code = source
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .split('\n')
  .filter((l) => !l.trim().startsWith('//'))
  .map((l) => l.replace(/\s+\/\/.*$/, ''))
  .join('\n')

describe('ObsMap — câblage du panneau partagé', () => {
  it('monte le panneau partagé, plus un composant territoire dédié', () => {
    expect(source).toContain("import ObsPointTooltip from './carte/ObsPointTooltip'")
    expect(source).not.toContain('ObsMapTooltip')
  })

  it('AC-13 — passe `truncated` : le territoire N’A PAS de vue mailles de repli', () => {
    // Chez lui la troncature à 25 000 COEXISTE avec les points : le compte client cesse
    // alors d'être le compte réel. C'est la seule brèche que le partage du panneau ouvrait.
    expect(source).toMatch(/truncated=\{isTruncated\}/)
  })

  it('passe `pointExact` explicitement, jamais par défaut', () => {
    // ⚠️ Cette assertion a CHANGÉ avec `backlog-clic-cluster-territoire` : elle exigeait aussi
    // un `pointExact: false`, émis par le chemin cluster. Ce chemin n'existe plus (le clic sur
    // un amas zoome), donc `true` est désormais la seule valeur émise — mais elle reste passée
    // à la main. Le défaut de la prop est `true` : un appelant qui l'omettrait ferait écrire
    // « à ce point exact » à un panneau qui n'en sait rien, et personne ne le verrait.
    // La garde du chemin supprimé vit dans `ObsMap.cluster.test.ts`.
    //
    // Les trois assertions portent sur `code`, jamais sur `source` : la négative rougirait
    // sur un commentaire, et les positives seraient satisfaites par un commentaire seul —
    // c'est-à-dire vertes le jour où le vrai câblage disparaît.
    expect(code).toMatch(/pointExact:\s*true/)
    expect(code).not.toMatch(/pointExact:\s*false/)
    expect(code).toMatch(/pointExact=\{obsPanel\.pointExact\}/)
  })

  it('referme le panneau quand la DONNÉE change sous lui (revue de code)', () => {
    // Filtrer (un mois, une année, un groupe cliqué dans un graphique) remplace la source
    // sans toucher au panneau : il continuait d'annoncer un compte et de lister des
    // observations que la carte ne montre plus — le mensonge d'en-tête que la story répare,
    // réintroduit par la porte du filtre. Ferme aussi la ligne `deferred-work` « obsPanel non
    // clearé sur changement type/code » : `type`/`code` sont en amont de `filteredPoints`.
    const effetPoints = /source\.setData\(filteredPoints[\s\S]*?\n {2}\}, \[filteredPoints/.exec(source)
    expect(effetPoints).not.toBeNull()
    expect(effetPoints![0]).toContain('setObsPanel(null)')

    // Changer de fond de plan DÉTRUIT la carte (`setMapKey`) : un panneau laissé ouvert
    // flotterait au-dessus d'une carte neuve.
    const effetStyle = /setMapKey\(k => k \+ 1\)[\s\S]*?\n {2}\}, \[mapStyle\]/.exec(source)
    expect(effetStyle).not.toBeNull()
    expect(effetStyle![0]).toContain('setObsPanel(null)')
  })

  it('ne transmet plus de `total` — le panneau compte ce qu’il affiche', () => {
    // Deux sources de vérité pour un même nombre finissent toujours par diverger ; ici la
    // divergence serait précisément le défaut réparé (un en-tête qui annonce autre chose
    // que la liste).
    expect(source).not.toMatch(/total=\{/)
  })
})
