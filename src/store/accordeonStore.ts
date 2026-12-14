// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'ACCORDÉON DES SECTIONS (story `backlog-bandeau-4-accordeon-sections`, D4-3).
 *
 * En disposition `lateral`, une seule section est ouverte à la fois. La page (qui monte ou cache
 * ses groupes), le sommaire et le menu (qui marquent la section ouverte), le partage (qui porte son
 * fragment) et l'export (qui monte tout avant la capture) lisent le **même** état : d'où un store,
 * comme l'étiquette tactile, et pas un contexte de rendu.
 *
 * ⛔ **Ce store n'appartient à aucun monde** : il ne porte ni filtre, ni `visibleStats`, ni
 * `statsOrder`. Replier n'est pas masquer : ouvrir une autre section ne change ni `?stats=` ni ce
 * que le visiteur a allumé. L'interrupteur « Une à la fois / Toutes » ne se partage pas (D-S20).
 *
 * La décision (actif ou non, section à l'arrivée, voisines) vit dans le noyau pur
 * `src/lib/charts/accordeonSections.ts` ; l'hôte de la page (`useAccordeonSections`) publie ici ce
 * qu'il a décidé.
 */
import { create } from 'zustand'

interface EtatAccordeon {
  /** L'accordéon est-il actif sur la page montée ? Publié par l'hôte, lu par le partage. */
  actif: boolean
  /** La section ouverte, ou `null`. Survit à une navigation client (règle 6). */
  ouverte: string | null
  /** Les sections déjà ouvertes une fois sur cette page : elles restent montées (D4-7). */
  montees: ReadonlySet<string>
  /** L'interrupteur du visiteur ; la page s'ouvre en « Une à la fois » (D-S25). */
  uneALaFois: boolean
  /** Export en cours : toutes les sections montées et visibles (D4-13). */
  toutMonter: boolean
  /** Exports en cours : un compteur, pour que la fin du premier ne relâche pas le second. */
  exports: number
  /**
   * La section de chaque clé de la page (`dispositif.sectionDe`), publiée avec `actif` : un lien
   * interne vers une carte d'une section fermée l'ouvre d'abord (story `backlog-bandeau-5`, D5-12).
   */
  sectionDe: ReadonlyMap<string, string>
  publier: (actif: boolean, sectionDe?: ReadonlyMap<string, string>) => void
  ouvrir: (id: string) => void
  /**
   * Arrivée sur une page : la section ouverte, l'interrupteur remis ; parmi les sections déjà
   * montées, seules restent celles qui sont encore des sections de la page (`garder`) : une section
   * montée n'est jamais démontée tant qu'elle existe (MapLibre se réinitialiserait).
   */
  initialiser: (ouverte: string | null, garder?: readonly string[]) => void
  /** Retient comme montées des sections rendues hors accordéon (« Toutes », export). */
  marquerMontees: (ids: readonly string[]) => void
  basculerInterrupteur: () => void
  monterTout: () => void
  relacher: () => void
}

const AUCUNE: ReadonlySet<string> = new Set()
const AUCUNE_SECTION: ReadonlyMap<string, string> = new Map()

export const useAccordeonStore = create<EtatAccordeon>((set) => ({
  actif: false,
  ouverte: null,
  montees: AUCUNE,
  uneALaFois: true,
  toutMonter: false,
  exports: 0,
  sectionDe: AUCUNE_SECTION,
  publier: (actif, sectionDe = AUCUNE_SECTION) =>
    set((s) => (s.actif === actif && s.sectionDe === sectionDe ? s : { actif, sectionDe })),
  ouvrir: (id) => set((s) => ({ ouverte: id, montees: s.montees.has(id) ? s.montees : new Set([...s.montees, id]) })),
  initialiser: (ouverte, garder = []) =>
    set((s) => {
      const montees = new Set([...s.montees].filter((id) => garder.includes(id)))
      if (ouverte !== null) montees.add(ouverte)
      return { ouverte, montees: montees.size === 0 ? AUCUNE : montees, uneALaFois: true }
    }),
  marquerMontees: (ids) =>
    set((s) => (ids.every((id) => s.montees.has(id)) ? s : { montees: new Set([...s.montees, ...ids]) })),
  basculerInterrupteur: () => set((s) => ({ uneALaFois: !s.uneALaFois })),
  monterTout: () => set((s) => ({ exports: s.exports + 1, toutMonter: true })),
  relacher: () =>
    set((s) => {
      const exports = Math.max(0, s.exports - 1)
      return { exports, toutMonter: exports > 0 }
    }),
}))

/**
 * Le fragment de la section ouverte, pour un lien de partage (D4-10) : `#<id>` quand l'accordéon
 * est actif, qu'une section est ouverte et que le lien vise la page affichée (`chemin`), `''` sinon.
 * Jamais l'interrupteur.
 */
export function fragmentSectionOuverte(chemin?: string): string {
  const { actif, ouverte } = useAccordeonStore.getState()
  if (!actif || ouverte === null) return ''
  // Un lien vers une AUTRE page (autre zone, comparaison) n'emporte pas la section de celle-ci.
  if (chemin !== undefined && typeof window !== 'undefined' && sansBarre(window.location.pathname) !== sansBarre(chemin)) return ''
  return `#${ouverte}`
}

const sansBarre = (chemin: string) => chemin.replace(/\/+$/, '')

/**
 * Ouvre la section qui porte la carte d'une clé (story `backlog-bandeau-5`, D5-12) : pour un lien
 * interne (« voir les N espèces », `#especes-du-taxon`) dont la carte est rangée dans une section
 * fermée, donc absente du DOM. Rend `true` si une section vient de s'ouvrir : l'appelant fait alors
 * le saut lui-même, une fois la section montée. `false` hors accordéon, pour une clé de racine ou
 * déjà ouverte : le lien garde son comportement natif.
 */
export function ouvrirSectionDeLaCle(cle: string): boolean {
  const s = useAccordeonStore.getState()
  if (!s.actif) return false
  const id = s.sectionDe.get(cle)
  if (id === undefined || id === s.ouverte) return false
  s.ouvrir(id)
  return true
}
