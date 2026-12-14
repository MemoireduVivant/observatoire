// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-4.5 (AC8) — **ce que la story ne doit PAS avoir touché.**
 *
 * ## Pourquoi des assertions négatives, et pourquoi ici
 *
 * Les six fichiers de cette story portent, à quelques lignes des contrôles corrigés, des
 * valeurs qui appartiennent à **d'autres stories** et dont le déplacement serait **muet** :
 * personne ne verrait rien casser, et l'inventaire d'une story non encore écrite serait
 * pourtant faux. C'est exactement la classe de faute qu'une assertion positive ne peut pas
 * attraper, puisqu'il n'y a rien à prouver — seulement quelque chose à ne pas faire.
 *
 * ⚠️ **`stripComments` est obligatoire** : sans lui, un commentaire de cette story qui *cite*
 * un `vh` suffirait à faire rougir la garde. Le contraire du problème habituel, la même cause.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { stripComments } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '..', '..')
const code = (rel: string) => stripComments(fs.readFileSync(path.join(SRC, rel), 'utf8'))

/** Les six fichiers du diff de la story. */
const FICHIERS = [
  'app/acces/page.tsx',
  'app/error.tsx',
  'app/not-found.tsx',
  'app/espece/[cd_ref]/not-found.tsx',
  'app/taxon/[rang]/[id]/not-found.tsx',
  'app/global-error.tsx',
] as const

describe('28-4.5 / AC8.1 — aucun littéral `vh` créé ni modifié', () => {
  /**
   * Les `min-h-[60vh]` d'`error.tsx` et des trois `not-found.tsx` sont les **exemptions
   * nommées de G4** (« min-height de centrage, ne clippe rien ») et appartiennent à **28-4.4**.
   * Toucher un `vh` ici casserait l'inventaire d'une story non encore écrite.
   */
  it('les quatre pages de cul-de-sac conservent leur `min-h-[60vh]` À L’IDENTIQUE', () => {
    for (const f of [
      'app/error.tsx',
      'app/not-found.tsx',
      'app/espece/[cd_ref]/not-found.tsx',
      'app/taxon/[rang]/[id]/not-found.tsx',
    ]) {
      expect(code(f), f).toContain('min-h-[60vh]')
    }
  })

  it('⛔ `global-error.tsx` conserve son `minHeight: 100vh` (même propriétaire, 28-4.4)', () => {
    expect(code('app/global-error.tsx')).toMatch(/minHeight:\s*'100vh'/)
  })

  it('⛔ `acces/page.tsx` conserve `min-h-screen` et ne gagne AUCUN `dvh`', () => {
    // R5 exempte les `min-h-*` de centrage des pages de service ; 28-4.4 est propriétaire de
    // la question `h-screen`/`min-h-screen` → `dvh` (14 sites que le motif de G4 ne voit pas).
    // ⛔ Et `dvh` ne réglerait PAS le défaut d'AC4 : il suit le chrome du navigateur, pas le
    // clavier virtuel. Ne pas rejouer cette confusion.
    expect(code('app/acces/page.tsx')).toContain('min-h-screen')
    expect(code('app/acces/page.tsx')).not.toMatch(/dvh/)
  })

  it('⛔ AUCUN des six fichiers n’introduit un `dvh`, `svh` ou `lvh`', () => {
    for (const f of FICHIERS) expect(code(f), f).not.toMatch(/\b\d*(d|s|l)vh\b/)
  })

  /**
   * ⛔ **Les quatre assertions ci-dessus gardent la DISPARITION d'un `vh`, jamais sa CRÉATION**
   * — et l'AC8.1 dit « aucun littéral `vh` **créé** ni modifié ». Le trou était exact et muet :
   * `/\b\d*(d|s|l)vh\b/` exige `d`, `s` ou `l` **immédiatement avant** `vh`, donc
   * `'h-[80vh]'.match(…)` rend `null`. Un `vh` NEUF passait vert et faussait l'inventaire de
   * **28-4.4**, qui est précisément l'échec silencieux que l'AC existe pour empêcher.
   * Relevé en revue adverse le 2026-09-06.
   *
   * ⇒ On ne cherche plus un motif interdit, on compare l'INVENTAIRE COMPLET à une liste nommée :
   * un `vh` ajouté rougit **quel que soit son nom**, et un `vh` retiré rougit aussi.
   */
  const VH_ATTENDUS: Readonly<Record<(typeof FICHIERS)[number], readonly string[]>> = {
    // Aucun : la coquille de `/acces` est en `min-h-screen` (AC4), pas en `vh`.
    'app/acces/page.tsx': [],
    // Les quatre `min-h-[60vh]` sont les exemptions NOMMÉES de G4 (« min-height de centrage,
    // ne clippe rien ») et appartiennent à 28-4.4.
    'app/error.tsx': ['60vh'],
    'app/not-found.tsx': ['60vh'],
    'app/espece/[cd_ref]/not-found.tsx': ['60vh'],
    'app/taxon/[rang]/[id]/not-found.tsx': ['60vh'],
    // Le `minHeight: '100vh'` inline du `<body>` — même propriétaire.
    'app/global-error.tsx': ['100vh'],
  }

  it.each(FICHIERS)('⛔ %s : l’inventaire des `vh` est EXACTEMENT celui d’avant la story', (f) => {
    const trouves = code(f).match(/\d+(?:\.\d+)?(?:d|s|l)?vh\b/g) ?? []
    expect(
      trouves,
      `${f} : l'inventaire des \`vh\` a bougé — 28-4.4 en est propriétaire, pas cette story`,
    ).toEqual([...VH_ATTENDUS[f]])
  })
})

describe('28-4.5 / AC8.4 — aucun seuil neuf : G2 reste à zéro', () => {
  /**
   * R1 : trois gabarits, exprimés par `sm:` et `lg:` seuls. Tout autre seuil est un
   * quatrième canal de décision — c'est ce que la garde `gabaritsCablage` compte, à égalité
   * STRICTE avec zéro hors ses valves existantes.
   */
  const AJOUTS: readonly string[] = [
    ...FICHIERS,
    'components/admin/NoteOrdinateur.tsx',
    // ⛔ Le SEPTIÈME fichier modifié par la story. Il manquait, et son absence était muette :
    // la File List en compte sept, `FICHIERS` en nomme six, et les quatre interdits ci-dessous
    // ne s'appliquaient donc pas au layout où la story a posé cinq rendus.
    // Relevé en revue adverse le 2026-09-06.
    'app/admin/layout.tsx',
  ]

  it('aucun `md:`, `lg:` hors `lg:hidden`, `xl:`/`2xl:` ni `min-[Npx]:` dans le diff', () => {
    for (const f of AJOUTS) {
      const s = code(f)
      expect(s, `${f} : \`md:\` interdit (R1)`).not.toMatch(/\bmd:/)
      // ⛔ `/\bxl:/` ne peut PAS attraper `2xl:` : `\b` exige une transition mot/non-mot, et
      // `2` comme `x` sont tous deux des caractères de mot. Le titre promettait `2xl:` depuis
      // le premier jour et le corps ne l'a jamais testé. Relevé en revue adverse le 2026-09-06.
      expect(s, `${f} : \`xl:\` / \`2xl:\` interdits (R1)`).not.toMatch(/\b\d*xl:/)
      expect(s, `${f} : seuil arbitraire interdit (R1)`).not.toMatch(/min-\[\d+px\]:/)
      // ⛔ `lg:` n'était PAS testé du tout, alors que le titre l'annonçait. Seul `lg:hidden`
      // est autorisé (AC7) : tout autre usage de `lg:` serait de la mise en page admin, que R7
      // interdit — et le retirer de la chaîne AVANT le test est ce qui rend l'exception lisible.
      expect(
        s.replace(/lg:hidden/g, ''),
        `${f} : seul \`lg:hidden\` est autorisé (R1, R7)`,
      ).not.toMatch(/\blg:/)
    }
  })

  it('⛔ aucun `matchMedia` neuf (R2 : la réponse est CSS)', () => {
    for (const f of AJOUTS) expect(code(f), f).not.toMatch(/matchMedia/)
  })

  it('⛔ aucun `@media (pointer: coarse)` : refus nommé, pas oubli', () => {
    // Le dépôt n'en a AUCUNE occurrence, et TROIS items différés l'appellent déjà
    // (`28-1.4-A`, `28-4.1-A`, plus le report de `touchTargets.ts`). En introduire la
    // première ici ouvrirait un troisième canal de décision à côté des trois gabarits.
    for (const f of AJOUTS) expect(code(f), f).not.toMatch(/pointer:\s*coarse/)
  })

  it('⛔ aucune constante de 44 px locale : le vocabulaire de 28-1.6 est le seul', () => {
    // « Ne pas créer un `serviceMinWidth`, un token de page de service, ni une constante de
    // 44 px locale. » La seule occurrence légitime d'un 44 en dur est le `minHeight` inline
    // de `global-error.tsx`, où une classe Tailwind ne s'appliquerait pas (AC6).
    for (const f of AJOUTS) {
      if (f === 'app/global-error.tsx') continue
      // ⛔ `=\s*44\b` exigeait le nombre NU immédiatement après le `=` — or le geste interdit
      // s'écrit naturellement entre guillemets (`= '44px'`, `minHeight: '44px'`) ou en rem
      // (`min-h-[2.75rem]`), c'est-à-dire précisément les formes que le motif ne voyait pas.
      // Relevé en revue adverse le 2026-09-06.
      expect(code(f), f).not.toMatch(
        /min-[hw]-\[44(\.\d+)?px\]|min-[hw]-\[2\.75rem\]|=\s*44\b|['"`]44px['"`]/,
      )
    }
  })
})

describe('28-4.5 / AC8 — hors périmètre : les voisins ne sont pas touchés', () => {
  it('⛔ `PinModal` n’est PAS cette page et reste intacte', () => {
    // C'est le code PIN de la modale Partager : une modale CENTRÉE, qui ne touche aucun bord,
    // et un faux positif NOMMÉ de la garde des zones sûres.
    expect(code('components/export/PinModal.tsx')).not.toMatch(/env\(safe-area-inset/)
  })

  it('les quatre liens de retour pointent TOUJOURS vers `/territoires` (report `28-4.5-B`)', () => {
    // Le fait qu'ils pointent en dur vers une route que `assertMondeActif('territoire')` peut
    // couper est un défaut RÉEL — mais faux à TOUTE largeur, donc hors de la frontière D2 de
    // l'Epic. Le corriger en passant toucherait `homeFor`, dont l'arité est figée à 1 et
    // gardée par `appMode.test.ts`. ⇒ Cette assertion fige l'état, elle ne l'approuve pas.
    for (const f of [
      'app/error.tsx',
      'app/not-found.tsx',
      'app/espece/[cd_ref]/not-found.tsx',
      'app/taxon/[rang]/[id]/not-found.tsx',
    ]) {
      expect(code(f), f).toMatch(/href="\/territoires"/)
    }
  })

  it('⛔ `global-error.tsx` n’a toujours AUCUN lien de retour (report `28-4.5-A`)', () => {
    // Décision de PRODUIT, pas de responsive : la page existe quand la racine elle-même a
    // échoué, et un lien vers `/` peut soit sauver, soit rejouer la panne. Elle appartient au
    // porteur. ⛔ Ne pas trancher en passant.
    expect(code('app/global-error.tsx')).not.toMatch(/<a\b|LienInterne|next\/link/)
  })
})
