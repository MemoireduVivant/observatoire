// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le marqueur que la carte d'accueil pose sur la zone sélectionnée (`showInfoMarker`,
 * `src/components/Map.tsx`). À ne pas confondre avec le « i » d'attribution de MapLibre.
 *
 * Story `backlog-zones-vides-2-communes` (AC5) : une zone sans observation (propriété `sans_obs`,
 * posée par les routes de contours en `zones_affichees = referentiel`) n'a pas de fiche. Le bouton
 * « i » y laisse la place à une étiquette « 0 observation », qui n'est ni un bouton ni un lien :
 * elle ne prend pas le focus et laisse passer le clic à la carte.
 */

/** La zone est-elle servie comme sans observation ? */
export function zoneSansObservation(feature: { properties?: Record<string, unknown> | null } | null | undefined): boolean {
  return feature?.properties?.sans_obs === true
}

const STYLE_COMMUN = [
  'background:linear-gradient(135deg, var(--color-accent), var(--color-primary))',
  'border:none', 'color:white',
  'box-shadow:0 3px 10px rgba(0,0,0,0.35)',
]

/**
 * L'élément DOM du marqueur. `ouvrirFiche` n'est branché que sur le bouton d'une zone observée.
 */
export function creerElementMarqueur(
  feature: { properties?: Record<string, unknown> | null },
  ouvrirFiche: () => void,
): HTMLElement {
  if (zoneSansObservation(feature)) {
    const etiquette = document.createElement('div')
    etiquette.style.cssText = [
      ...STYLE_COMMUN,
      'padding:6px 12px', 'border-radius:9999px',
      'font-size:13px', 'font-weight:600', 'line-height:1', 'white-space:nowrap',
      'cursor:default', 'pointer-events:none',
    ].join(';')
    etiquette.textContent = '0 observation'
    return etiquette
  }

  const el = document.createElement('button')
  el.style.cssText = [
    'width:38px', 'height:38px',
    ...STYLE_COMMUN,
    'border-radius:50%',
    'font-size:20px', 'font-weight:bold', 'font-style:italic',
    'font-family:Georgia,serif', 'cursor:pointer',
    'display:flex', 'align-items:center', 'justify-content:center',
    'transition:box-shadow 0.15s,opacity 0.15s',
    'line-height:1'
  ].join(';')
  el.textContent = 'i'
  el.title = 'Ouvrir la fiche'
  el.addEventListener('mouseenter', () => { el.style.boxShadow = '0 5px 16px rgba(0,0,0,0.55)'; el.style.opacity = '0.85' })
  el.addEventListener('mouseleave', () => { el.style.boxShadow = '0 3px 10px rgba(0,0,0,0.35)'; el.style.opacity = '1' })
  el.addEventListener('click', (e) => { e.stopPropagation(); ouvrirFiche() })
  return el
}
