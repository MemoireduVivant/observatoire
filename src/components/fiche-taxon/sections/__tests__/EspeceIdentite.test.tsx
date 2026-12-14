// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests Story 8-5 AC8 — cartes de TITRE des fiches taxon (AC1-AC2, AC4).
 *
 * ⚠️ Le volet AC3 (« bandeau statuts ») a disparu le 2026-08-06 avec sa surface — voir la note
 * du describe de verrouillage, plus bas. Le fichier garde son nom : il suit son module.
 */
import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { EspeceTitreCard, TaxonTitreCard } from '../EspeceIdentite'
import * as EspeceIdentiteModule from '../EspeceIdentite'
import type { EspeceIdentiteTaxRef } from '@/types/fiche-espece'

const IDENTITE_VERN: EspeceIdentiteTaxRef = {
  cd_ref: '60630',
  lb_nom: 'Lutra lutra',
  nom_complet: 'Lutra lutra (Linnaeus, 1758)',
  nom_vern: "Loutre d'Europe",
  lb_auteur: '(Linnaeus, 1758)',
  group1_inpn: 'Vertébrés',
  group2_inpn: 'Mammifères',
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Mammalia',
  ordre: 'Carnivora',
  famille: 'Mustelidae',
  genre: 'Lutra',
  cdRefAncetres: { regne: null, phylum: null, classe: null, ordre: null, famille: null },
}

const IDENTITE_NO_VERN: EspeceIdentiteTaxRef = {
  cd_ref: '12345',
  lb_nom: 'Cicindela campestris',
  nom_complet: 'Cicindela campestris (Linnaeus, 1758)',
  nom_vern: null,
  lb_auteur: '(Linnaeus, 1758)',
  group1_inpn: 'Invertébrés',
  group2_inpn: 'Insectes',
  regne: 'Animalia',
  phylum: 'Arthropoda',
  classe: 'Insecta',
  ordre: 'Coleoptera',
  famille: 'Cicindelidae',
  genre: 'Cicindela',
  cdRefAncetres: { regne: null, phylum: null, classe: null, ordre: null, famille: null },
}

describe('<EspeceTitreCard> — surtitre/titre (AC2)', () => {
  it('vern présent → surtitre = nom_complet (italique) + titre = nom_vern (text-gradient)', () => {
    render(<EspeceTitreCard identite={IDENTITE_VERN} />)

    const titreEl = screen.getByRole('heading', { level: 1 })
    expect(titreEl).toHaveTextContent("Loutre d'Europe")
    expect(titreEl.className).not.toMatch(/italic/)

    const gradientSpan = within(titreEl).getByText("Loutre d'Europe")
    expect(gradientSpan.className).toContain('text-gradient')

    const surtitre = screen.getByText('Lutra lutra (Linnaeus, 1758)')
    expect(surtitre.className).toContain('italic')
    expect(surtitre.className).toContain('data-label-unified')
  })

  it('vern absent → surtitre = group2_inpn (non-italic) + titre = lb_nom (italique, text-gradient)', () => {
    render(<EspeceTitreCard identite={IDENTITE_NO_VERN} />)

    const titreEl = screen.getByRole('heading', { level: 1 })
    expect(titreEl).toHaveTextContent('Cicindela campestris')
    expect(titreEl.className).toMatch(/italic/)

    const gradientSpan = within(titreEl).getByText('Cicindela campestris')
    expect(gradientSpan.className).toContain('text-gradient')

    const surtitre = screen.getByText('Insectes')
    expect(surtitre.className).not.toMatch(/italic/)
  })

  // Le dégradé découpé au texte ne se peint que dans la boîte de l'élément ; la dernière lettre
  // italique déborde de sa chasse et perdait son bout (« Aeolosoma headleyi », 2026-09-30).
  it('tout texte italique en dégradé porte `degrade-italique`, le romain non', () => {
    const { unmount } = render(<EspeceTitreCard identite={IDENTITE_NO_VERN} />)
    const titreLatin = within(screen.getByRole('heading', { level: 1 })).getByText('Cicindela campestris')
    expect(titreLatin.className).toContain('degrade-italique')
    expect(screen.getByText('Insectes').className).not.toContain('degrade-italique')
    unmount()

    render(<EspeceTitreCard identite={IDENTITE_VERN} />)
    const titreVern = within(screen.getByRole('heading', { level: 1 })).getByText("Loutre d'Europe")
    expect(titreVern.className).not.toContain('degrade-italique')
    expect(screen.getByText('Lutra lutra (Linnaeus, 1758)').className).toContain('degrade-italique')
  })

  it('nom_vern chaîne vide est traité comme null', () => {
    const identite = { ...IDENTITE_VERN, nom_vern: '' }
    render(<EspeceTitreCard identite={identite} />)

    const titreEl = screen.getByRole('heading', { level: 1 })
    expect(titreEl).toHaveTextContent('Lutra lutra')
    expect(titreEl.className).toMatch(/italic/)
    expect(screen.getByText('Mammifères')).toBeInTheDocument()
  })

  it('le surtitre conserve l\'auteur (nom_complet complet, pas juste lb_nom)', () => {
    render(<EspeceTitreCard identite={IDENTITE_VERN} />)
    expect(screen.getByText('Lutra lutra (Linnaeus, 1758)')).toBeInTheDocument()
  })

  // mobile-4 (T7) : l'intention d'origine (un gabarit de titre commun aux rangs, portant le <h1>)
  // est gardée ; le titre n'a plus de cadre propre, il est le contenu du cadre de tête `FicheTete`.
  it('rend le contenu de titre SANS cadre propre, aligné à gauche (mobile-4, D4/D5)', () => {
    const { container } = render(
      <EspeceTitreCard identite={IDENTITE_VERN} />
    )
    expect(container.querySelector('.modern-card')).toBeNull()
    const racine = container.firstElementChild as HTMLElement
    expect(racine.querySelector('h1')).not.toBeNull()
    expect(racine.className).toContain('text-left')
    expect(racine.className).not.toContain('text-center')
  })

  it('exactement un <h1> rendu (notes de développement §10 — sémantique unique)', () => {
    render(<EspeceTitreCard identite={IDENTITE_VERN} />)
    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
  })

  it('trim() les espaces autour de nom_vern avant rendu titre', () => {
    const identite = { ...IDENTITE_VERN, nom_vern: "  Loutre d'Europe  " }
    render(<EspeceTitreCard identite={identite} />)
    const titreEl = screen.getByRole('heading', { level: 1 })
    expect(titreEl.textContent).toBe("Loutre d'Europe")
  })
})

/* ────────────────────────────────────────────────────────────────────────────
 * Story `backlog-titre-fiche-nom-vernaculaire` — le H1 affichait la LISTE
 * concaténée des noms français TaxRef. AC3 · AC4 · AC5.
 * ──────────────────────────────────────────────────────────────────────────── */

/** Le cas déclencheur : `/espece/54417`, 51 caractères en `text-4xl` sur 2 lignes. */
const IDENTITE_CITRON: EspeceIdentiteTaxRef = {
  ...IDENTITE_VERN,
  cd_ref: '54417',
  lb_nom: 'Gonepteryx rhamni',
  nom_complet: 'Gonepteryx rhamni (Linnaeus, 1758)',
  nom_vern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)',
}

describe('<EspeceTitreCard> — nettoyage du nom vernaculaire', () => {
  it('AC1/AC3 — le H1 porte le SEUL premier nom, article retiré', () => {
    render(<EspeceTitreCard identite={IDENTITE_CITRON} />)
    const titreEl = screen.getByRole('heading', { level: 1 })
    expect(titreEl.textContent).toBe('Citron')
    expect(titreEl.textContent).not.toMatch(/Piéride/)
  })

  it('AC3 — la ligne « Aussi appelé » porte les segments 2..N nettoyés', () => {
    render(<EspeceTitreCard identite={IDENTITE_CITRON} />)
    // Contrat non négociable : AUCUN nom vernaculaire ne quitte la page.
    expect(
      screen.getByText('Aussi appelé : Limon, Piéride du Nerprun'),
    ).toBeInTheDocument()
  })

  it('la ligne « Aussi appelé » est rendue en couleur ACCENT DU TENANT', () => {
    // Le gris neutre la faisait lire comme une mention légale. C'est une ligne
    // de contenu (les autres noms de l'espèce) : elle porte l'accent, au même
    // titre que le surtitre latin juste au-dessus (`data-label-unified`).
    // ⚠️ Le token, jamais le hex : `--color-accent` est injecté par tenant
    // (adminConfig.theme.accent_color → layout.tsx). Un `#a76528` en dur
    // rendrait le brun d'un tenant sur une instance à charte différente.
    // `toHaveStyle` lit le style CALCULÉ. Depuis jsdom 31, il résout les variables CSS comme un
    // navigateur : une variable non définie retombe sur la couleur héritée (noir), là où jsdom 27
    // rendait le texte `var(...)` tel quel (mesuré le 2026-11-26). On définit donc le jeton sur la
    // racine avec une valeur témoin : un hex en dur ne la prendrait pas. La ligne la prend si elle,
    // ou un de ses ancêtres dans le composant, est peinte par ce jeton (jsdom 27 propageait déjà la
    // couleur d'un parent : même portée qu'avant, vérifié le 2026-11-26).
    const racine = document.documentElement
    const avant = racine.style.getPropertyValue('--color-accent-ink-site')
    racine.style.setProperty('--color-accent-ink-site', 'rgb(1, 2, 3)')
    try {
      render(<EspeceTitreCard identite={IDENTITE_CITRON} />)
      const ligne = screen.getByText('Aussi appelé : Limon, Piéride du Nerprun')
      expect(ligne).toHaveStyle({ color: 'rgb(1, 2, 3)' })
      expect(ligne.className).not.toMatch(/text-gray-/)
    } finally {
      if (avant) racine.style.setProperty('--color-accent-ink-site', avant)
      else racine.style.removeProperty('--color-accent-ink-site')
    }
  })

  it('AC3 — pas de ligne « Aussi appelé » quand il n’y a qu’un seul nom', () => {
    render(<EspeceTitreCard identite={IDENTITE_VERN} />)
    expect(screen.queryByText(/Aussi appelé/)).not.toBeInTheDocument()
  })

  it('AC3 — pas de ligne « Aussi appelé » sur une fiche sans vernaculaire', () => {
    render(<EspeceTitreCard identite={IDENTITE_NO_VERN} />)
    expect(screen.queryByText(/Aussi appelé/)).not.toBeInTheDocument()
  })

  it('AC2 — une parenthèse discriminante reste dans le titre', () => {
    // Sans ça, `Phalacrocorax carbo carbo` et `carbo sinensis` porteraient le même H1.
    const identite = {
      ...IDENTITE_VERN,
      nom_vern: 'Grand Cormoran (continental)',
    }
    render(<EspeceTitreCard identite={identite} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Grand Cormoran (continental)',
    )
  })

  it('AC5 — nom_vern réduit à un article seul → repli sur le nom latin', () => {
    const identite = { ...IDENTITE_VERN, nom_vern: '(Le)' }
    render(<EspeceTitreCard identite={identite} />)
    const titreEl = screen.getByRole('heading', { level: 1 })
    expect(titreEl.textContent).toBe('Lutra lutra')
    expect(titreEl.className).toMatch(/italic/)
    expect(screen.getByText('Mammifères')).toBeInTheDocument()
  })

  it('AC4 — le <h1> espèce n’a plus de line-clamp (plus de troncature muette)', () => {
    // Le clamp coupait sans `title=` ni tooltip : le lecteur d'écran lisait un
    // texte que l'écran ne montrait pas.
    render(<EspeceTitreCard identite={IDENTITE_CITRON} />)
    expect(screen.getByRole('heading', { level: 1 }).className).not.toMatch(
      /line-clamp/,
    )
  })

  it('AC1 hors-scope — l’échelle de titre est INCHANGÉE (aucun palier livré)', () => {
    // Décision PO 2 du 2026-08-04 : la story est purement du contenu.
    render(<EspeceTitreCard identite={IDENTITE_CITRON} />)
    const cls = screen.getByRole('heading', { level: 1 }).className
    expect(cls).toContain('text-2xl')
    expect(cls).toContain('sm:text-3xl')
    expect(cls).toContain('lg:text-4xl')
  })
})

/**
 * ⛔ Le describe « bandeau statuts (AC3) » a été SUPPRIMÉ avec sa surface (retrait PO du
 * 2026-08-06). Il tenait les 3 badges consolidés — LR / Protection / ZNIEFF — leur ordre DOM,
 * leur couleur UICN, leur `aria-hidden` et l'unicité du bloc (16-9 AC1). Tout cela était rendu
 * par `EspeceStatutsBar`, mort avec la clé `fiche.statutLr` : pierre tombale dans
 * `sections/EspeceIdentite.tsx`.
 *
 * ⚠️ Ce que ces tests protégeaient n'est PAS orphelin : l'information (Listes rouges,
 * protection, ZNIEFF) vit dans « Détail des statuts », couvert par
 * `sections/__tests__/BlocStatutsEspece.test.tsx`. Ne pas les y ré-écrire en badges.
 *
 * Reste ici le verrou de SURFACE DU MODULE, et c'est le seul des deux qui morde vraiment.
 */
describe('⛔ le module ne peut plus produire de badge de statut (retrait 2026-08-06)', () => {
  it('la carte de titre ne rend aucun `[data-badge]`', () => {
    // ⚠️ Test de RÉGRESSION FAIBLE, et il faut le savoir : les badges vivaient dans
    // `EspeceStatutsBar`, composant FRÈRE de celui-ci — `EspeceTitreCard` n'en a jamais rendu,
    // donc cette assertion était déjà verte avant le retrait. Elle ne vaut que contre une
    // reconstitution du badge DANS la carte de titre. Le verrou réel est le test suivant.
    const { container } = render(<EspeceTitreCard identite={IDENTITE_VERN} />)
    expect(container.querySelectorAll('[data-badge]')).toHaveLength(0)
    expect(screen.queryByLabelText(/Statuts de conservation/i)).not.toBeInTheDocument()
  })

  it('le module n’exporte plus ni `EspeceStatutsBar` ni `EspeceIdentite`', () => {
    // Une ré-exportation ressuscitée re-câblerait le badge sans toucher au binding — la seule
    // porte que les gardes statiques du binding ne regardent pas.
    // ⚠️ Égalité EXHAUSTIVE, assumée : elle attrape aussi le retour sous un AUTRE nom, que deux
    // `not.toHaveProperty` laisseraient passer. Prix à payer : ajouter un export légitime ici
    // rougit ce test — c'est voulu, ce fichier n'a plus vocation à grossir.
    expect(Object.keys(EspeceIdentiteModule).sort()).toEqual(['EspeceTitreCard', 'TaxonTitreCard'])
  })
})

/* ───────────────────────── Mode supra (Story 9-7) ───────────────────────── */

describe('<TaxonTitreCard> — identité supra (AC4)', () => {
  it('surtitre = libellé du rang (Famille), titre = nom FRANÇAIS non-italique (harmonisation 18-43)', () => {
    render(<TaxonTitreCard rang="famille" lbNom="Paridae" />)

    const titreEl = screen.getByRole('heading', { level: 1 })
    // Story 18-43 — le titre affiche le nom français de l'arbre du vivant.
    expect(titreEl).toHaveTextContent('Mésanges')
    // Un nom de famille n'est pas un binôme → JAMAIS italique (U4)
    expect(titreEl.className).not.toMatch(/italic/)

    const gradientSpan = within(titreEl).getByText('Mésanges')
    expect(gradientSpan.className).toContain('text-gradient')

    const surtitre = screen.getByText('Famille')
    expect(surtitre.closest('p')!.className).toContain('data-label-unified')
    expect(surtitre.className).toContain('uppercase')
    expect(surtitre.closest('p')!.className).not.toMatch(/italic/)
  })

  // ⚠️ CONTRAT INVERSÉ par la série `backlog-noms-fr` (story 4, D-N1) : 18-43 retirait le latin de
  // l'en-tête (« exposé ailleurs ») ; or le fil d'Ariane qui le portait, l'admin peut le déplacer.
  // Le latin revient en second, dans le surtitre, en ROMAIN (rang supra, D-N10), hors du `<h1>`.
  it('titre = français ; le latin en second dans le surtitre, en romain, hors du H1 (noms-fr)', () => {
    render(<TaxonTitreCard rang="phylum" lbNom="Mollusca" />)

    const h1 = screen.getByRole('heading', { level: 1 })
    expect(h1).toHaveTextContent(/^Mollusques$/)
    const latin = screen.getByTestId('taxon-titre-latin')
    expect(latin.textContent).toBe('Mollusca')
    expect(h1.contains(latin)).toBe(false)
    expect(latin.className).not.toMatch(/italic/)
    expect(latin.closest('p')!.textContent).toBe('Embranchement · Mollusca')
  })

  it('Aves : « Oiseaux » en titre, « Aves » en surtitre romain (noms-fr)', () => {
    render(<TaxonTitreCard rang="classe" lbNom="Aves" />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Oiseaux$/)
    expect(screen.getByTestId('taxon-titre-latin').textContent).toBe('Aves')
  })

  it('taxon absent du seed → fallback latin = titre (une seule occurrence)', () => {
    // "Xyzidae" absent de TAXON_LABELS_FR → français === latin, aucune ligne secondaire.
    render(<TaxonTitreCard rang="famille" lbNom="Xyzidae" />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Xyzidae')
    expect(screen.getAllByText('Xyzidae')).toHaveLength(1)
    expect(screen.queryByTestId('taxon-titre-latin')).toBeNull()
  })

  it('libellé phylum = Embranchement (terme français, UX §3.3)', () => {
    render(<TaxonTitreCard rang="phylum" lbNom="Chordata" />)
    expect(screen.getByText('Embranchement')).toBeInTheDocument()
  })

  // mobile-4 (T7) : même réécriture que pour l'espèce, gabarit identique entre rangs conservé.
  it('rend le contenu de titre SANS cadre propre, aligné à gauche (gabarit identique espèce)', () => {
    const { container } = render(<TaxonTitreCard rang="classe" lbNom="Aves" />)
    expect(container.querySelector('.modern-card')).toBeNull()
    const racine = container.firstElementChild as HTMLElement
    expect(racine.querySelector('h1')).not.toBeNull()
    expect(racine.className).toContain('text-left')
  })

  it('story titre-fiche : la carte supra est HORS SCOPE et reste intacte', () => {
    // Son titre vient de `TAXON_LABELS_FR` (max 18 car.), jamais d'un `nom_vern`
    // multi-segments : y câbler le nettoyage produirait une branche morte.
    render(<TaxonTitreCard rang="classe" lbNom="Aves" />)
    expect(screen.queryByText(/Aussi appelé/)).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 }).className).toMatch(
      /line-clamp-2/,
    )
  })
})

/* ⛔ Story `backlog-statuts-s4` — les 8 tests de `<TaxonStatutsAgregesBar>` et de
 * `<TaxonIdentite>` ont été retirés AVEC les composants qu'ils couvraient : l'encart statuts
 * agrégé du bandeau d'identité supra est remplacé par la visu `fiche.repartitionLr`
 * (`BlocRepartitionLr`), dont les tests vivent dans
 * `src/components/fiche-taxon/__tests__/BlocRepartitionLr.test.tsx`.
 *
 * Ne PAS les « restaurer » : ils vérifiaient une phrase, une barre empilée et deux
 * micro-badges qui n'existent plus. `TaxonTitreCard` (l'en-tête supra) reste couvert
 * ci-dessus, lui.
 */
