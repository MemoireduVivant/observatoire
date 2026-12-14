// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Défaut choroplèthe par tenant (story backlog-choropleth-d) — quelle ANALYSE la carte
 * d'accueil ouvre par défaut : une métrique (`obs`|`species`) + un filtre taxo optionnel.
 *
 * ⚠️ Module **PUR** (aucun `pool`, aucune `process.env`) — patron `shareConfig.ts` /
 * `choroplethTaxo.ts`. Consommé côté serveur (résolution publique `/api/choropleth-ui`,
 * prefill admin) ET côté client (bootstrap accueil). Le `pool` n'entre jamais ici.
 *
 * ⚠️ **Composition, pas cycle de vie** (D1) : c'est exactement la nature de `share_config`.
 * Le projet a ce patron trois fois (`beta_features`, `share_config`, `enrichment_config`) —
 * on n'en invente pas un quatrième : clé `admin_config['choropleth_default']`, résolveur pur,
 * deep-merge sur des défauts EN DUR, AUCUNE ligne DB requise au bootstrap d'un tenant.
 *
 * ⚠️ **`null` = "aucun défaut configuré" ≠ "défaut obs/sans filtre"** (D2/D4/AC7). Une instance
 * vierge (pas de ligne DB) résout à `null` ⇒ le bootstrap accueil ne fait RIEN (choroplèthe OFF,
 * comportement actuel). Une instance qui a écrit `{}` résout à `{obs, null}` ⇒ auto-activation
 * obs/sans filtre. La distinction « ligne présente ou non » est portée par l'ABSENCE de la clé
 * dans `getAdminConfig` (comme `share_config`, qui se fait `delete` au merge) — pas par ce module.
 */
// ⚠️ Import de VALEUR assumé : `CHOROPLETH_RAMPS` est la whitelist d'ids SERVEUR-SAFE
// (`choroplethColors.ts` ne prend qu'un `import type` du registre d'analyses, il ne tire
// donc PAS `lucide-react`). C'est ce qui permet de tester l'appartenance d'un id ici sans
// importer le registre lui-même dans un module consommé côté serveur.
import { CHOROPLETH_RAMPS, type ChoroplethMetric } from './choroplethColors'
import { makeChoroplethFiltre, type ChoroplethDim, type ChoroplethFiltre } from './choroplethTaxo'

// ─── Forme STOCKÉE (admin_config['choropleth_default']) ──────────────────────

/**
 * Filtre stocké — un IDENTIFIANT taxo (D6), jamais un libellé d'affichage : `rang` whitelisté
 * + `valeur` (`cd_ref_sp` string pour une espèce, `lb_nom`/`group2_inpn` pour un supra). `label`
 * est cosmétique (chip) : il n'entre pas dans l'IDENTITÉ du filtre — pour une espèce il n'est
 * même pas reconstructible depuis l'id, donc on le conserve, mais le schéma Zod ne valide QUE
 * `rang`/`valeur` (AC8). Absent ⇒ replié sur `valeur`.
 */
export interface ChoroplethDefaultFiltreStored {
  rang: ChoroplethDim
  valeur: string
  label?: string
}

export interface ChoroplethDefaultStored {
  metric?: ChoroplethMetric
  filtre?: ChoroplethDefaultFiltreStored | null
}

// ─── Forme RÉSOLUE (métrique + ChoroplethFiltre validé) ──────────────────────

export interface ChoroplethDefaultResolved {
  metric: ChoroplethMetric
  /** `ChoroplethFiltre` validé (même modèle 1D que le store) ou `null` (métrique seule). */
  filtre: ChoroplethFiltre | null
}

/**
 * Défaut EN DUR = statu quo (`obs`, sans filtre). Gelé : c'est le repli partagé, un consommateur
 * qui le muterait corromprait le défaut de tout le process. Sert de socle au deep-merge et de
 * repli du prefill admin (jamais du bootstrap public, qui distingue `null`).
 */
export const CHOROPLETH_DEFAULT_HARD: ChoroplethDefaultResolved = Object.freeze({
  metric: 'obs',
  filtre: null,
})

/**
 * Résout le filtre stocké en `ChoroplethFiltre` via la SEULE fabrique validée
 * (`makeChoroplethFiltre`) : rang hors whitelist ou id espèce non entier ⇒ `null`, jamais un
 * throw ni un « filtre fantôme ». Absent/illisible ⇒ `null` (la métrique survit en amont).
 *
 * `label` est cosmétique (backlog-noms-fr-2, D2-5) : l'affichage d'un rang supra se recalcule
 * depuis `valeur` (`libelleFiltreChoroplethe`), un défaut enregistré « Amphibia » s'affiche
 * « Amphibiens » sans migration. Celui d'une espèce reste le libellé enregistré : un défaut posé
 * en latin avant la série le reste jusqu'au prochain enregistrement, qui écrit le nom français.
 */
function resolveStoredFiltre(f: ChoroplethDefaultFiltreStored | null | undefined): ChoroplethFiltre | null {
  if (!f || typeof f !== 'object') return null
  const label = typeof f.label === 'string' && f.label.trim() !== '' ? f.label : String(f.valeur)
  return makeChoroplethFiltre(f.rang, f.valeur, label)
}

/**
 * Résout le défaut stocké (D1). Retourne :
 *  - `null` si `raw` est absent / non-objet (vierge ⇒ comportement actuel, AC7) ;
 *  - sinon `{ metric, filtre }` deep-mergé sur les défauts en dur, `filtre` validé (D6).
 *
 * Ne throw JAMAIS (patron `resolveAllowedRanks`/`getShareConfig`) : une valeur illisible en base
 * dégrade proprement (metric → `obs`, filtre → `null`), jamais un crash de la home publique.
 */
export function resolveChoroplethDefault(
  raw: ChoroplethDefaultStored | null | undefined,
): ChoroplethDefaultResolved | null {
  if (!raw || typeof raw !== 'object') return null
  // ⚠️ APPARTENANCE au registre, et non le ternaire binaire `=== 'species' ? … : 'obs'`
  // qu'il remplace (story backlog-choroplethe-analyses-generiques, revue adverse). Ce
  // ternaire réécrivait TOUTE analyse inconnue en `'obs'` : un tenant qui pose une
  // troisième analyse par défaut voyait sa home s'ouvrir sur les observations ET
  // `/admin/carte` pré-cocher « Observations » — l'admin relisait un repli en croyant
  // relire son réglage. Pas « inaccessible » : FAUX, et silencieux.
  //
  // ⚠️ `CHOROPLETH_RAMPS` reste une whitelist EXPLICITE à élargir consciemment (le
  // compilateur l'exige : une analyse sans rampe par défaut ne compile plus) — on n'ouvre
  // donc rien ici, on cesse seulement de mentir sur ce qui n'y est pas.
  const brut = raw.metric
  const metric: ChoroplethMetric =
    typeof brut === 'string' && Object.hasOwn(CHOROPLETH_RAMPS, brut)
      ? (brut as ChoroplethMetric)
      : 'obs'
  return { metric, filtre: resolveStoredFiltre(raw.filtre) }
}

/**
 * Normalisation À LA LECTURE du couple `choropleth_default` × `layers_config.blocks`
 * (story `backlog-couches-composition-admin`, ADR-04).
 *
 * Scénario : l'admin retire `"choropleth"` de `blocks`, mais `choropleth_default` reste en
 * base. Sans rien faire, la carte s'auto-active et le visiteur voit un choroplèthe qu'il ne
 * peut **ni changer ni éteindre** — le panneau qui portait « Désactiver la carte
 * choroplèthe » a disparu. **Cul-de-sac d'interface.**
 *
 * ⚠️ **Pas de gate à l'ÉCRITURE**, et ce n'est pas un raccourci (ADR-04, sortie 2 rejetée) :
 * un gate d'écriture ne protège ni de l'**ordre** des changements, ni des écritures **hors
 * UI** (psql, seed, bootstrap tenant). Même raison que pour `app_mode`/`default_world`.
 * L'état `{blocks sans choropleth, default: species}` est donc **LÉGAL en base** et **jamais
 * réparé** (AC14) — la valeur stockée est une *intention*, la valeur résolue un *effet*.
 *
 * ⚠️ **Le second paramètre est un BOOLÉEN, pas le tableau `blocks`** — et c'est une correction
 * de la 2ᵉ revue adverse, pas un détail de style. Une signature `(resolu, blocks)` invitait
 * exactement la faute que cette fonction existe pour empêcher : le prochain appelant écrit
 * `gateChoroplethDefault(def, layers.blocks)`, ça compile, et sur un tenant `enabled: false`
 * — où `blocks` reste à son défaut de 5 blocs, l'admin n'ayant pas eu à vider le tableau — le
 * défaut repasse ⇒ carte peinte sans aucune affordance. Le cul-de-sac d'ADR-04, par la porte
 * que le TYPE laissait ouverte. Le prédicat qui répond à cette question est
 * `isLayerBlockVisible(layers, 'choropleth')`, et lui seul.
 *
 * ⚠️ Un booléen, et non `ResolvedLayersConfig` : ce module ne doit rien savoir de
 * `layersConfig.ts` (il est importé par le bootstrap client comme par la route publique). Un
 * import croisé ici n'apporterait qu'un cycle.
 */
export function gateChoroplethDefault(
  resolu: ChoroplethDefaultResolved | null,
  choroplethVisible: boolean,
): ChoroplethDefaultResolved | null {
  return choroplethVisible ? resolu : null
}
