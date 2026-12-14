// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * `RepartitionJauge` — jauge de position de l'étendue de répartition mondiale
 * (story backlog-repartition-B, décisions du 2026-07-24 DB1-DB8, **révisées
 * par le PO le 2026-07-26** — cf. les trois ⚠️ « révision » ci-dessous).
 *
 * ⚠️ **RÉVISION DB1 — le rail EST rempli** jusqu'au curseur, dans une teinte
 * *atténuée* de l'accent (`FILL_OPACITY`). Le curseur reste le repère de position
 * exact ; le remplissage n'est qu'un renfort visuel de lecture. DB1 refusait le
 * remplissage au motif qu'il « punirait » l'endémique — arbitrage PO inverse assumé,
 * atténué par l'échelle log qui place déjà N = 1 à `POS_MIN` (visible, pas un trou).
 *
 * ⚠️ **RÉVISION DB7 — le mot est « pays »**, pas « territoires » (arbitrage PO). Il
 * est **invariable** au pluriel : aucun accord à gérer. « observée » reste banni
 * (une occurrence GBIF n'est pas une observation directe). Le vocabulaire est aligné
 * sur tout le bloc, y compris l'`aria-label` de la carte (`RepartitionMondeMap`) —
 * sinon l'écran dirait « pays » et le lecteur d'écran « territoires ».
 *
 * ⚠️ **RÉVISION DB3/DB4 — bornes et phrase supprimées** : plus de « 1 territoire » /
 * « présence mondiale » aux extrémités, plus de phrase « Présente sur N … » sous le
 * rail. Ne restent que le rail rempli, le curseur, et le couple chiffre + « pays ».
 * DB3 tient toujours sur le fond : **aucun dénominateur** n'est affiché.
 *
 * ⚠️ **Échelle LOGARITHMIQUE** (DB2, inchangée) : l'écart 1↔5 pays est écologiquement
 * énorme (endémique strict → régional), 180↔190 ne veut rien dire. Le log étale la
 * zone basse (la plus signifiante) → l'endémique a une position LISIBLE à l'origine,
 * pas écrasée dans le coin (AC-B1). Ancre de droite `REF_MAX_TERRITOIRES` = **repère
 * interne du log JAMAIS AFFICHÉ** — pas un dénominateur (aucun « N/251 », aucun max
 * honnête n'existe, 251 est un artefact GBIF).
 *
 * ⚠️ **Accent-sur-neutre** (DB6) : rail neutre translucide sur la `.modern-card`
 * claire ; le remplissage, le curseur et le grand chiffre portent l'accent vert forêt
 * `var(--color-primary)` (#2d5016, contraste AA ≈ 8:1 sur clair). Anneau blanc
 * autour du curseur = séparation rail/curseur. *(Cette app est mono-thème clair :
 * pas de dark mode dans le codebase — aucun `dark:` actif, pas de `prefers-color-scheme`,
 * pas de `ThemeProvider`. La moitié « dark » de DB6 n'a pas de cible ici ; le principe
 * accent-sur-neutre + AA est honoré dans le thème réel.)*
 *
 * A11y (AC-B6) : la phrase-libellé ayant disparu, l'information quantitative est
 * portée par (1) le couple **chiffre + « pays »**, qui n'est PAS `aria-hidden`, et
 * (2) l'`aria-label` de la région carte (`formatPresencePays`). Seuls le rail, le
 * remplissage et le curseur sont décoratifs (`aria-hidden`) — l'info ne vit jamais
 * dans la seule couleur. Statique : aucune animation (reduced-motion trivialement
 * satisfait).
 */

/**
 * Repère interne du log pour l'extrémité droite « présence mondiale ». **Jamais
 * affiché** (DB3). Un taxon présent sur ≥ `REF_MAX_TERRITOIRES` territoires
 * coloriables se pose à droite (`POS_MAX`). ~200 = ordre de grandeur d'un taxon
 * cosmopolite (≈ tous les territoires ISO peignables), pas un dénominateur exact.
 */
export const REF_MAX_TERRITOIRES = 200

/**
 * Marges de position (fraction du rail). L'endémique (N = 1) se pose à `POS_MIN`
 * — visible à l'origine, JAMAIS écrasé au bord (AC-B1) ; le cosmopolite à `POS_MAX`
 * — proche du bord droit sans le toucher. Le curseur reste toujours dans le rail.
 */
const POS_MIN = 0.04
const POS_MAX = 0.96

/**
 * Position du curseur ∈ [POS_MIN, POS_MAX], échelle **log** (DB2). Pure, testable.
 *   - `n ≤ 1` (incl. 0) → `POS_MIN` (origine lisible, pas écrasée — AC-B1) ;
 *   - `n ≥ REF_MAX_TERRITOIRES` → `POS_MAX` (extrémité « présence mondiale ») ;
 *   - entre les deux : `POS_MIN + ln(n)/ln(REF_MAX) × (POS_MAX − POS_MIN)`.
 * Monotone croissante ⇒ l'ordre visuel reflète toujours l'ordre des étendues.
 */
export function jaugePosition(n: number): number {
  const clamped = Math.min(Math.max(n, 1), REF_MAX_TERRITOIRES)
  const raw = Math.log(clamped) / Math.log(REF_MAX_TERRITOIRES)
  return POS_MIN + raw * (POS_MAX - POS_MIN)
}

/** Unité affichée sous le chiffre et dans le libellé accessible. Invariable au pluriel. */
export const UNITE_PAYS = 'pays'

/**
 * Opacité du remplissage du rail — « version moins opaque » de l'accent (révision
 * DB1). Assez marquée pour lire la progression, assez basse pour que le **curseur**
 * (accent plein + anneau blanc) reste le repère de position dominant.
 */
export const FILL_OPACITY = 0.3

/**
 * Libellé accessible : « Présente sur {N} pays ». **N'est plus rendu visuellement**
 * (révision DB3/DB4) — il ne sert plus qu'à l'`aria-label` de la carte. « pays » est
 * invariable : aucun accord. « observée » reste **banni** (une occurrence GBIF n'est
 * pas une observation directe). N est déjà filtré de `ZZ`/`KNOWN_UNMAPPED` en amont
 * (`nbTerritoires`, DB8).
 */
export function formatPresencePays(n: number): string {
  const safe = Math.max(0, Math.floor(n))
  return `Présente sur ${safe.toLocaleString('fr-FR')} ${UNITE_PAYS}`
}

interface Props {
  /**
   * Nombre de zones **coloriées** sur la carte (dérivé via `nbTerritoires`, exclut
   * `ZZ`/`KNOWN_UNMAPPED` — DB8), affiché comme « N pays » (révision DB7). Le nom de
   * la prop reste `nbTerritoires` : il décrit la *source* (ce que la carte colorie),
   * pas le mot d'affichage. Peut valoir 0 (ex. taxon `{ZZ}` seul) : rendu robuste
   * (curseur à l'origine, « 0 pays »), jamais un crash.
   */
  nbTerritoires: number
}

export default function RepartitionJauge({ nbTerritoires }: Props) {
  const n = Math.max(0, Math.floor(nbTerritoires))
  const pos = jaugePosition(n)
  const posPct = `${(pos * 100).toFixed(2)}%`
  // Le couple « chiffre + pays » flottant est bien plus large que le curseur : on le
  // borne plus vers l'intérieur pour qu'il ne déborde jamais de la carte, sans bouger
  // le curseur (qui marque la position vraie). Divergence imperceptible aux extrémités.
  const labelLeft = Math.min(Math.max(pos, 0.12), 0.88)
  const labelLeftPct = `${(labelLeft * 100).toFixed(2)}%`
  const nFmt = n.toLocaleString('fr-FR')
  const accent = 'var(--color-primary)'

  return (
    <div className="mt-4 w-full" data-testid="repartition-jauge">
      <div className="relative w-full pt-8">
        {/*
          Chiffre + unité flottants au-dessus du curseur (« tile » DANS la jauge, DB4).
          NON `aria-hidden` : depuis la suppression de la phrase-libellé, ce couple est
          le porteur textuel de l'info quantitative dans le flux visible (AC-B6).
          ⚠️ `-top-1` respire au-dessus du rail SANS toucher au `pt-8` du conteneur ni
          au `mt-4` du wrapper : le bloc est `absolute` (hors flux), donc l'espacement
          carte↔jauge et la position du rail restent strictement inchangés. Pour
          re-régler cet écart, bouger CE décalage — jamais `pt-8`/`mt-4`.
        */}
        <div
          className="absolute -top-1 flex -translate-x-1/2 items-baseline gap-1 leading-none whitespace-nowrap"
          style={{ left: labelLeftPct, color: accent }}
        >
          <span className="text-2xl font-bold">{nFmt}</span>
          <span className="text-sm font-semibold">{UNITE_PAYS}</span>
        </div>
        {/*
          Rail neutre translucide (accent-sur-neutre, DB6), REMPLI jusqu'au curseur
          dans une teinte atténuée de l'accent (révision DB1) + curseur accent plein.
          Purement décoratif : l'info vit dans le couple chiffre + unité ci-dessus.
        */}
        <div aria-hidden="true" className="relative h-2 w-full rounded-full bg-black/10">
          <div
            data-testid="repartition-jauge-fill"
            className="absolute inset-y-0 left-0 rounded-full"
            style={{ width: posPct, backgroundColor: accent, opacity: FILL_OPACITY }}
          />
          <div
            className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white"
            style={{ left: posPct, backgroundColor: accent }}
          />
        </div>
      </div>
    </div>
  )
}
