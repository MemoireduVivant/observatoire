// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LA carte de chiffre clé des trois fiches (espèce, taxon supra, territoire) et de la grille
 * de comparaison (story `backlog-mobile-5-kpi-fiches`, D1).
 *
 * ⚠️ **Pourquoi ce module existe.** Jusqu'à cette story, la fiche territoire avait sa PROPRE
 * `KpiCard`, recopiée de celle des fiches espèce et taxon, avec quatre écarts de détail sans
 * raison écrite (écart entre cartes, alignement vertical, contraste du sous-libellé, icônes
 * sans `aria-hidden`). Un fork de ce genre ne casse rien : il diverge, retouche après retouche,
 * et la même valeur finit peinte deux fois différemment selon la page.
 *
 * ⛔ **Ne pas recréer de carte KPI locale** dans un composant de fiche. Une surface qui a besoin
 * d'une autre peinture ajoute un variant à `KPI_VARIANT`, jamais un second composant. Seul le PDF
 * de synthèse a la sienne (`SynthesePDFDocument.tsx`) : c'est un composant `@react-pdf`, hors DOM.
 */

import React from 'react'

/**
 * Surface d'accueil des cartes KPI (story `backlog-cadre-2`, T1).
 *
 * ⛔ **`'fiche'` est le DÉFAUT** (AC-A4, « AC négatif de blast radius »). `/espece/[cd_ref]` et
 * `/taxon/[rang]/[id]` n'ont jamais à passer cette prop. Un test le vérifie NOMMÉMENT
 * (`EspeceKpiCards.variant.test.tsx`) en comparant le HTML « sans prop » au HTML
 * « `variant="fiche"` » — un défaut basculé par mégarde repeindrait **deux pages de
 * production** sans qu'aucun autre test ne rougisse.
 *
 * `'cadre'` = les cartes du « cadre 2 » de `/especes?repr=table`, dont la largeur est
 * celle d'un conteneur imbriqué, pas celle du viewport.
 */
export type KpiVariant = 'fiche' | 'cadre'

/**
 * ⚠️ **Un `Record` de classes, ZÉRO branche JSX** — la structure du DOM est la MÊME dans
 * les deux variants ; seule la peinture change. C'est ce qui rend AC-A4 vérifiable par une
 * comparaison de HTML plutôt que par une inspection à l'œil : deux arbres JSX divergeraient
 * en silence dès la première retouche apportée à un seul d'entre eux.
 *
 * ⚠️ **Plus AUCUN `order-*` — révision produit 2026-07-30.** `backlog-cadre-2` (AC-A3) faisait
 * remonter le libellé au-dessus de la valeur en `'cadre'` ; à l'écran, la rangée du cadre 2 se
 * lisait alors à l'envers de celle de la fiche pour les mêmes chiffres. Le chiffre repasse
 * **au-dessus** de son libellé : ordre visuel = ordre du DOM (`valeur → libellé`) dans les DEUX
 * variants. Ne pas réintroduire d'`order-*` ici « pour recentrer » : deux tests l'interdisent
 * nommément, un par variant.
 *
 * ⚠️ **`'cadre'` ne rend AUCUNE icône** (`icon: null`, décision PO 30/07/2026 : « elles ne sont
 * pas utiles »). Le retrait passe par la table, pas par une branche `variant === 'cadre'` au
 * rendu : `KpiCard` reçoit `undefined` et rend `{icon}` comme d'habitude, la structure du DOM
 * reste la même des deux côtés. `'fiche'` garde les siennes — le PO n'a demandé leur retrait
 * que sur le cadre, contrairement au sous-libellé, explicitement étendu aux deux fiches.
 *
 * ⚠️ **`justify-start` en `'cadre'` — c'est ce qui ALIGNE LES CHIFFRES entre eux.** La grille
 * étire les quatre cartes à la hauteur de la plus haute, et leurs libellés n'ont PAS la même
 * hauteur : « Communes » tient sur une ligne, « Période d'observation » et « Dernière
 * observation » sur deux. Centré (`justify-center`, cas de la fiche), chaque contenu se
 * recentrait sur sa propre hauteur — les quatre chiffres finissaient à quatre altitudes
 * différentes, ce que la capture du 30/07 montre. Aligné en haut, ils partagent la même ligne.
 * ⛔ **Ne pas « corriger » ça avec une hauteur fixe sur `.value` :** un libellé qui gagnerait
 * une troisième ligne rendrait la triche visible ailleurs.
 *
 * ⚠️ **`@2xl:` et non `md:` en `'cadre'`** (AC-A3) : le cadre 2 est un conteneur imbriqué
 * entre l'arbre et la sidebar ; sa largeur n'a **aucun rapport** avec celle de l'écran. Une
 * media query y ferait passer 4 colonnes dans un cadre de 450 px dès que la FENÊTRE dépasse
 * 768 px — exactement le bug corrigé en 26-12 sur la rangée haute. Le `@container` est posé
 * par `CadreTaxonInline`.
 */
interface KpiVariantClasses {
  grid: string
  card: string
  value: string
  labelRow: string
  label: string
  /**
   * Gabarit des icônes lucide de la rangée, ou **`null` pour n'en rendre aucune**.
   *
   * ⚠️ **Le `null` est le porteur du retrait**, et il est ici plutôt qu'au rendu pour la même
   * raison que les classes : les **8 call-sites** (4 par composant) lisent une source unique.
   * Un `<Eye>` oublié sur une seule carte donnerait une rangée dépareillée qu'aucun test de
   * libellé ne verrait — c'est le mode d'échec de cette table depuis le début.
   *
   * ⚠️ **`size` est une valeur, pas une classe** : lucide-react l'écrit dans les attributs
   * `width`/`height` du `<svg>`, qu'aucune classe utilitaire ne surcharge de façon fiable ici.
   * `16` sur la fiche (story `backlog-mobile-5`, D3) : la hauteur de ligne d'un libellé en
   * `text-xs`, l'icône et le texte font la même hauteur. Taille FIXE, jamais une largeur relative.
   *
   * ⚠️ **`className` porte `shrink-0`, et ce n'est pas décoratif.** Mesuré à 360 et 390 px avant
   * la story : sans lui, le `flex` de la rangée du libellé rognait la LARGEUR des icônes de
   * 14 px jusqu'à 8,6 px dès que le libellé passait à la ligne (T0). Une icône écrasée ne fait
   * aucun bruit : elle a toujours ses attributs `width`/`height`, seule sa boîte rendue ment.
   */
  icon: { size: number; className: string } | null
  /**
   * `true` ⇒ la valeur porte l'attribut de contrat `data-kpi-valeur`, celui par lequel les specs
   * E2E atteignent un chiffre clé (même attribut que les compteurs de l'en-tête des accueils,
   * `AxeBanner.tsx`), jamais par une classe de taille.
   *
   * ⚠️ Une valeur de la table, pas une branche : React n'écrit pas un attribut `undefined`, donc le
   * variant `'cadre'` garde un HTML identique à l'octet à celui d'avant la story (AC7,
   * `KpiCard.cadre.test.tsx`). Le cadre est l'affaire des stories 1 et 2 de la série.
   */
  valeurContrat: boolean
}

export const KPI_VARIANT: Record<KpiVariant, KpiVariantClasses> = {
  // ⚠️ **La règle du variant `'fiche'`** (story `backlog-mobile-5-kpi-fiches`) : « une
  // valeur de chiffre clé ne se coupe jamais. Si elle ne tient pas, c'est la rangée qui bouge,
  // pas la police. »
  //
  //  - `grid` (la rangée) : `flex flex-wrap`, plus une grille. Chaque carte part de la MOITIÉ de la rangée
  //    (du quart à partir de `lg:`, écart de `gap-3` déduit), grandit pour la remplir, et ne
  //    descend JAMAIS sous la largeur de sa valeur (taille minimale automatique d'un élément
  //    flex). Une carte trop large pour sa moitié passe donc seule sur sa ligne, pleine largeur.
  //    Quand tout tient, le rendu est celui d'une grille : deux par deux, puis quatre de front.
  //  - ⛔ **Aucun `min-w-0` sur la carte** : il lèverait ce plancher, et la valeur déborderait de
  //    sa carte au lieu de la faire passer à la ligne (leçon mesurée de 28-1.1).
  //  - ⛔ **Jamais une taille sous `text-lg` pour faire tenir une valeur** (D2) : « Septembre
  //    2026 » demanderait moins de 14 px à 360, pour un mois sur douze. `sm:` = 640, le seuil du
  //    gabarit moyen (`breakpoints.ts`) : deux paliers seulement, les colonnes y font 250 px et plus.
  //    Règle du variant `'fiche'`. Les chiffres compacts du bandeau latéral (`ChiffresCompacts`,
  //    story `backlog-bandeau-8`, D-S36) sont en `text-base` : écart voulu et borné à cette forme,
  //    qui n'est pas une carte `KpiCard`.
  //  - `justify-start` : les valeurs s'alignent sur une même ligne quand les libellés n'ont pas la
  //    même hauteur (même raison qu'en `'cadre'`, ci-dessus).
  //  - Libellé en casse de phrase (D6) : les capitales espacées à 12 px sont plus longues et plus
  //    lentes à lire. Il a le droit de passer à la ligne, la valeur non.
  //
  // ⚠️ Littéraux COMPLETS, jamais construits par gabarit : le moteur Oxide de Tailwind ne génère
  // que les classes qu'il lit telles quelles dans le source.
  fiche: {
    grid: 'flex flex-wrap gap-3',
    card: 'flex-1 basis-[calc(50%-0.375rem)] lg:basis-[calc(25%-0.5625rem)] flex flex-col items-center justify-start gap-1 py-4 px-3 cursor-default',
    value: 'text-lg sm:text-2xl font-bold tabular-nums whitespace-nowrap text-gradient fiche-coordinated-transition',
    labelRow: 'flex items-center gap-1.5',
    label: 'text-xs font-semibold leading-tight',
    icon: { size: 16, className: 'shrink-0' },
    valeurContrat: true,
  },
  cadre: {
    grid: 'grid grid-cols-2 @2xl:grid-cols-4 gap-3',
    card: 'flex flex-col items-center justify-start gap-1 py-4 px-3 cursor-default text-center',
    value: 'text-2xl font-bold tabular-nums text-gradient fiche-coordinated-transition',
    // Sans icône, `labelRow` n'a plus qu'un enfant : ni `items-*` ni `gap-*` n'y font quoi que
    // ce soit. Les laisser « au cas où » donnerait à lire un alignement qui n'aligne rien.
    labelRow: 'flex justify-center text-center',
    label: 'text-xs font-semibold uppercase tracking-wide',
    icon: null,
    valeurContrat: false,
  },
}

/**
 * Résout les classes d'un variant, avec **repli sur `'fiche'`** (correctif de code-review).
 * `KPI_VARIANT[variant].grid` nu levait `TypeError: Cannot read properties of undefined` pour
 * toute valeur hors union — appelant JS non typé, prop sérialisée, variant retiré d'un côté
 * seulement. C'est le seul chemin de ce composant qui CRASHE au lieu de dégrader, et il est
 * monté par DEUX pages de production. Le repli est le rendu historique : jamais un écran blanc.
 */
export function classesFor(variant: KpiVariant): KpiVariantClasses {
  return KPI_VARIANT[variant] ?? KPI_VARIANT.fiche
}

interface KpiCardProps {
  /**
   * ⚠️ **`false`/`null` autorisés, et c'est le mécanisme du variant sans icône** : l'appelant
   * écrit `icon={icons && <Eye … />}`, `KpiCard` rend `{icon}` sans jamais tester le variant.
   * Aucune branche ne s'ajoute ici — l'invariant « même arbre JSX des deux côtés » tient.
   */
  icon: React.ReactNode
  value: string
  label: string
  /** Surface d'accueil — défaut `'fiche'` = rendu historique (AC-A4). */
  variant?: KpiVariant
  /**
   * Qualificatif DÉCLARÉ d'un compteur d'espèces (story A5a, AC6), rendu SOUS le libellé.
   * ⚠️ Absent ⇒ aucun nœud : le HTML reste byte-identique au rendu historique (AC-A4, AC1).
   */
  sublabel?: string | null
}

export function KpiCard({ icon, value, label, variant = 'fiche', sublabel = null }: KpiCardProps) {
  const c = classesFor(variant)
  return (
    <div className={c.card}>
      <div className={c.value} data-kpi-valeur={c.valeurContrat ? '' : undefined}>
        {value}
      </div>
      <div className={c.labelRow}>
        {icon}
        <span
          className={c.label}
          style={{ color: 'var(--color-accent-ink-site)' }}
        >
          {label}
        </span>
      </div>
      {sublabel && <div className="text-xs text-gray-600 text-center leading-tight">{sublabel}</div>}
    </div>
  )
}
