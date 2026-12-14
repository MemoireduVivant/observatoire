// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — réducteur d'état de la légende choroplèthe (story
 * `backlog-choropleth-g1-legende-dit-vrai`, AC1 / AC-NEG-1 / AC-NEG-2).
 *
 * ⚠️ **Ce que ce fichier verrouille, c'est la NON-CONFUSION**, pas six branches d'un
 * `switch`. Trois causes produisaient le même écran (opacité, seuil de zoom, données
 * absentes) et la légende n'en distinguait aucune : elle affichait des seuils justes
 * au-dessus d'une carte fausse, ou se taisait complètement sur un vrai zéro. Les tests
 * qui comptent ici sont donc les **croisements** (deux états vrais en même temps), pas
 * les cas nominaux.
 */
import { describe, it, expect } from 'vitest'
import {
  resolveChoroplethLegendState,
  nextZoomMasked,
  CHOROPLETH_ZOOM_UNMASK,
  type ChoroplethLegendInput,
} from '@/lib/choroplethLegendState'
import { CHOROPLETH_MAX_ZOOM } from '@/lib/choroplethConstants'

/** État nominal « la carte est peinte » — chaque test ne surcharge que ce qu'il teste. */
const READY: ChoroplethLegendInput = {
  enabled: true,
  loading: false,
  error: null,
  values: [12, 0, 40],
  zoomMasked: false,
  paintSuppressed: false,
}

const etat = (patch: Partial<ChoroplethLegendInput> = {}) =>
  resolveChoroplethLegendState({ ...READY, ...patch })

describe('resolveChoroplethLegendState — les six états', () => {
  it('analyse éteinte → hidden', () => {
    expect(etat({ enabled: false })).toBe('hidden')
  })

  it('chargement en vol → loading', () => {
    expect(etat({ loading: true, values: null })).toBe('loading')
  })

  it('données peintes → ready', () => {
    expect(etat()).toBe('ready')
  })

  it('⭐ réponse reçue mais aucune valeur positive → empty, JAMAIS le silence', () => {
    // Le `return null` d'avant la story rendait ce cas indistinguable de « analyse
    // éteinte ». C'est le vrai zéro : la requête a réussi, il n'y a simplement rien.
    expect(etat({ values: [0, 0, 0] })).toBe('empty')
    expect(etat({ values: [] })).toBe('empty')
  })

  it('échec de chargement → error', () => {
    expect(etat({ values: null, error: 'boom' })).toBe('error')
  })

  it('au-delà du seuil de zoom → zoom-masked', () => {
    expect(etat({ zoomMasked: true })).toBe('zoom-masked')
  })
})

describe('resolveChoroplethLegendState — priorités croisées (AC-NEG-2)', () => {
  it('⭐ le message zoom prime sur le chargement, l’échec et le vide', () => {
    // Le plus ACTIONNABLE gagne : dézoomer répare l'écran, réessayer ne le répare pas
    // tant qu'on est au-delà du seuil.
    expect(etat({ zoomMasked: true, loading: true })).toBe('zoom-masked')
    expect(etat({ zoomMasked: true, values: null, error: 'boom' })).toBe('zoom-masked')
    expect(etat({ zoomMasked: true, values: [0, 0] })).toBe('zoom-masked')
  })

  it('⭐ mais une analyse ÉTEINTE ne parle jamais de zoom', () => {
    // Sans cette précédence, éteindre le choroplèthe puis zoomer afficherait un bandeau
    // expliquant le masquage d'une couche que l'utilisateur a lui-même coupée.
    expect(etat({ enabled: false, zoomMasked: true })).toBe('hidden')
  })

  it('⭐⭐ une donnée REÇUE l’emporte sur une erreur résiduelle — empty ≠ error', () => {
    // Cicatrice : le vrai zéro était posé dans `choroplethError` par le fetch filtré
    // (« Aucune observation de … »). Un réducteur qui lirait `error` en premier
    // rebaptiserait donc en PANNE un résultat parfaitement légitime — la confusion même
    // que cette story supprime. Tout fetch en échec passe par `setChoroplethData(null)` :
    // lire la donnée d'abord ne masque donc aucune panne réelle.
    expect(etat({ values: [0, 0], error: 'Aucune observation de « Amphibiens »' })).toBe('empty')
    expect(etat({ values: [3], error: 'résidu' })).toBe('ready')
  })

  it('le chargement prime sur une erreur du fetch précédent', () => {
    expect(etat({ loading: true, values: null, error: 'ancien échec' })).toBe('loading')
  })

  it('activée mais rien reçu, sans erreur ni loading → loading (une requête va partir)', () => {
    // Fenêtre entre `setChoroplethEnabled(true)` et le premier tick de l'effet de fetch.
    // « ça arrive » est la seule lecture vraie ; « il n'y a rien » serait un mensonge.
    expect(etat({ loading: false, values: null, error: null })).toBe('loading')
  })
})

describe('resolveChoroplethLegendState — peinture supprimée de l’extérieur (AC5)', () => {
  it('⭐ territoire sélectionné : la carte retire le layer → la légende se tait', () => {
    // AC5 : « la légende ne décrit jamais une rampe qui n'est pas appliquée ». La garde
    // de peinture de `Map.tsx` retire le layer dès qu'un territoire est sélectionné —
    // sans cette entrée, la légende continuait d'afficher seuils et rampe au-dessus
    // d'une carte qui ne les applique plus.
    expect(etat({ paintSuppressed: true })).toBe('hidden')
  })

  it('⭐⭐ et il PRIME sur le zoom — sinon le clic le plus banal explique la mauvaise cause', () => {
    // Correctif de revue. `zoomMasked` était évalué en premier, et ce croisement n'est pas
    // théorique : sélectionner un territoire déclenche `zoomToCommune`, qui cadre à
    // `maxZoom: 14` — au-delà de `CHOROPLETH_MAX_ZOOM` (11). Les deux drapeaux sont donc
    // vrais ENSEMBLE après un simple clic sur une commune, et la légende annonçait
    // « Choroplèthe masqué à ce niveau de zoom » alors que la cause est la SÉLECTION.
    // Pire : la seule action que ce bandeau suggère (dézoomer) ne ramenait rien, puisque
    // la garde de peinture de `Map.tsx` retient le layer tant que la sélection dure.
    expect(etat({ paintSuppressed: true, zoomMasked: true })).toBe('hidden')
  })

  it('⭐ mais le zoom garde son rang FACE AUX ÉTATS DE DONNÉES (AC-NEG-2 intact)', () => {
    // Contre-épreuve du correctif ci-dessus : abaisser `zoomMasked` sous `paintSuppressed`
    // ne devait PAS l'abaisser sous `loading`/`error`/`empty`. AC-NEG-2 arbitrait entre le
    // zoom et les états de données — il n'a jamais arbitré entre le zoom et une peinture
    // supprimée pour une raison étrangère au zoom.
    expect(etat({ zoomMasked: true, loading: true, paintSuppressed: false })).toBe('zoom-masked')
    expect(etat({ zoomMasked: true, values: null, error: 'boom', paintSuppressed: false })).toBe('zoom-masked')
  })
})

describe('resolveChoroplethLegendState — valeurs non finies (garde jumelle de la carte)', () => {
  it('⭐ une analyse servie sans sa colonne ne devient jamais `ready`', () => {
    // `analyse.valeur(row)` vaut `undefined` quand une analyse est déployée avant son SQL
    // (le cas que `Map.tsx` garde explicitement par `Number.isFinite(v) ? v : 0`). La carte
    // peint alors tout au gris d'absence : la légende ne doit surtout pas décrire des seuils.
    expect(etat({ values: [undefined as unknown as number, NaN] })).toBe('empty')
    expect(etat({ values: [Number.NaN, Number.POSITIVE_INFINITY] })).toBe('empty')
  })

  it('une valeur finie positive au milieu de valeurs mortes suffit à peindre', () => {
    expect(etat({ values: [NaN, 12, undefined as unknown as number] })).toBe('ready')
  })
})

describe('nextZoomMasked — hystérésis (AC6b)', () => {
  it('sous le seuil, non masqué', () => {
    expect(nextZoomMasked(false, CHOROPLETH_MAX_ZOOM - 1)).toBe(false)
  })

  it('⭐ le seuil est FERMÉ : à `CHOROPLETH_MAX_ZOOM` pile, le layer est déjà éteint', () => {
    // `maxzoom` MapLibre est exclusif — le layer n'est pas rendu à `zoom >= maxzoom`.
    // Un `>` ici laisserait une bande de zoom où la carte est grise et la légende bavarde.
    expect(nextZoomMasked(false, CHOROPLETH_MAX_ZOOM)).toBe(true)
  })

  it('⭐⭐ une fois masqué, on ne démasque QU’EN redescendant sous le point de retour', () => {
    // C'est tout l'objet de l'hystérésis : sans elle, un tremblement de trackpad autour
    // du seuil fait clignoter le bandeau — livrer ça, c'est livrer un nouveau défaut.
    expect(nextZoomMasked(true, CHOROPLETH_MAX_ZOOM)).toBe(true)
    expect(nextZoomMasked(true, CHOROPLETH_MAX_ZOOM - 0.1)).toBe(true)
    expect(nextZoomMasked(true, CHOROPLETH_ZOOM_UNMASK)).toBe(false)
    expect(nextZoomMasked(true, CHOROPLETH_ZOOM_UNMASK - 0.01)).toBe(false)
  })

  it('le point de retour est STRICTEMENT sous le seuil (sinon il n’y a pas d’hystérésis)', () => {
    expect(CHOROPLETH_ZOOM_UNMASK).toBeLessThan(CHOROPLETH_MAX_ZOOM)
  })

  it('⭐ un franchissement lent dans les deux sens ne produit AUCUN clignotement', () => {
    // Simulation d'un trackpad : montée puis descente par pas de 0,05 autour du seuil.
    const pas: number[] = []
    for (let z = CHOROPLETH_MAX_ZOOM - 0.3; z <= CHOROPLETH_MAX_ZOOM + 0.3; z += 0.05) pas.push(z)
    for (let z = CHOROPLETH_MAX_ZOOM + 0.3; z >= CHOROPLETH_MAX_ZOOM - 0.3; z -= 0.05) pas.push(z)

    let masked = false
    let bascules = 0
    for (const z of pas) {
      const suivant = nextZoomMasked(masked, z)
      if (suivant !== masked) bascules += 1
      masked = suivant
    }
    // Exactement deux : une à la montée, une au retour. Trois ou plus = clignotement.
    expect(bascules).toBe(2)
  })

  it('un aller-retour DANS la zone morte ne bascule rien', () => {
    // Entre le point de retour et le seuil, l'état ne dépend que de son passé.
    let masked = nextZoomMasked(false, CHOROPLETH_MAX_ZOOM - 0.1)
    expect(masked).toBe(false)
    masked = nextZoomMasked(masked, CHOROPLETH_ZOOM_UNMASK + 0.01)
    expect(masked).toBe(false)
  })

  it('un zoom non fini ne fait jamais basculer l’état (garde de robustesse)', () => {
    expect(nextZoomMasked(false, Number.NaN)).toBe(false)
    expect(nextZoomMasked(true, Number.NaN)).toBe(true)
  })
})

// ─── Story backlog-choropleth-g2 (AC1 / AC-NEG-1 / AC-NEG-2) — l'opacité 0 ───

describe('resolveChoroplethLegendState — opacité 0, le SEPTIÈME état', () => {
  it('opacité 0 → opacity-masked', () => {
    expect(etat({ opacityMasked: true })).toBe('opacity-masked')
  })

  it('⭐ AC-NEG-1 — les QUATRE causes de « rien n’est peint » restent distinctes', () => {
    // C'est l'assertion centrale de la story, et la seule qui casse si un futur état est
    // ajouté au mauvais rang : quatre entrées, quatre verdicts, aucun doublon. Un état
    // absorbé par un autre (opacité rebaptisée « vide », par exemple) rendrait le message
    // actionnable faux — le visiteur remonterait un curseur en croyant recharger des données.
    const causes = {
      opacite: etat({ opacityMasked: true }),
      zoom: etat({ zoomMasked: true }),
      vide: etat({ values: [0, 0] }),
      echec: etat({ values: null, error: 'boom' }),
    }
    expect(causes).toEqual({
      opacite: 'opacity-masked',
      zoom: 'zoom-masked',
      vide: 'empty',
      echec: 'error',
    })
    expect(new Set(Object.values(causes)).size).toBe(4)
  })

  it('⭐⭐ AC-NEG-2 — opacité 0 ET zoom au-delà du seuil : le ZOOM prime', () => {
    // Le zoom est le plus actionnable des deux : remonter le curseur d'opacité pendant qu'on
    // est au-delà du seuil ne peint toujours rien. Dire « analyse masquée (opacité) » là
    // enverrait le visiteur régler la mauvaise chose — la faute exacte que `-g1` a corrigée
    // en descendant `zoomMasked` sous `paintSuppressed`.
    expect(etat({ opacityMasked: true, zoomMasked: true })).toBe('zoom-masked')
  })

  it('⭐ l’opacité prime sur les états de DONNÉES, comme le zoom', () => {
    // Même raison exactement : réessayer ne montre rien tant que la peinture est à 0 %.
    // Le rang est donc celui de `zoomMasked`, juste en dessous.
    expect(etat({ opacityMasked: true, loading: true, values: null })).toBe('opacity-masked')
    expect(etat({ opacityMasked: true, values: null, error: 'boom' })).toBe('opacity-masked')
    expect(etat({ opacityMasked: true, values: [0, 0] })).toBe('opacity-masked')
  })

  it('⭐⭐ mais une analyse ÉTEINTE ou une peinture supprimée ne parlent jamais d’opacité', () => {
    // Une carte dont le layer est retiré (territoire sélectionné) n'est pas « masquée par
    // l'opacité » : le curseur du visiteur n'y peut rien, et l'y renvoyer serait le même
    // mensonge déplacé d'un cran.
    expect(etat({ opacityMasked: true, enabled: false })).toBe('hidden')
    expect(etat({ opacityMasked: true, paintSuppressed: true })).toBe('hidden')
  })

  it('l’absence du champ vaut « non masqué » — aucun appelant existant ne change de verdict', () => {
    // Les call-sites de `-g1` ne passaient pas ce champ. S'il basculait un état par défaut,
    // la story rendrait « analyse masquée » sur des cartes parfaitement peintes.
    expect(resolveChoroplethLegendState({ ...READY })).toBe('ready')
  })
})
