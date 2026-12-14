// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-1-surfaces` (BAS-1) — **les deux tests de RENDU du
 * `RootLayout`**, exigés nommément par la spec (§Tests attendus) et absents à la livraison.
 * Relevé en revue adverse le 2026-09-03.
 *
 * La spec les demande en toutes lettres, et donne pour chacun le sinistre qu'il empêche :
 *
 * | `Rendu layout.tsx avec preview theme`       | les variables CSS changent | *le câblage « marche » sans rien changer à l'écran* |
 * | `Rendu layout.tsx avec preview site_access` | la gate **ne bouge pas**   | *ouverture d'un observatoire protégé par mot de passe* |
 *
 * ⛔ **Pourquoi un test d'unité sur l'aiguillage ne suffisait pas, et la spec le dit** (§Dev
 * Notes : « **Écrire un test de rendu, pas seulement un test d'unité sur l'aiguillage.** »).
 * `adminConfigForRequest.test.ts` prouve que la porte rend le bon objet. Il ne prouve rien de
 * ce que `layout.tsx` en FAIT — or c'est là que vivent les deux enjeux :
 *
 *  - le thème n'est pas servi tel quel : il traverse un calcul (`primary_ramp` → sept
 *    variables CSS, `background_auto`, rampe de graphiques). Un câblage correct dont le
 *    résultat n'atteint pas `style` reste **invisible à l'écran**, et c'est tout ce que le
 *    visiteur du bac à sable regarde ;
 *  - la gate mot de passe est décidée **dans ce fichier**, à partir de `config.site_access`.
 *    C'est le seul endroit où « le preview ne peut pas ouvrir un site protégé » est une
 *    propriété observable plutôt qu'une propriété d'objet.
 *
 * `layout.tsx` est par ailleurs la surface **priorité 1** du lot : thème, favicon, footer,
 * `og:image`, et il est rendu dans l'arbre de CHAQUE page.
 *
 * ⚠️ Sous Vitest, `cache()` de React est un no-op : voir `src/test/reactRequestScope.ts`.
 */
import { describe, it, expect, beforeEach, afterEach, vi, afterAll } from 'vitest'

// L'en-tête d'aperçu n'est lu que sur une instance de démonstration : ces requêtes en sont.
vi.stubEnv('SANDBOX_ADMIN_ENABLED', 'true')
afterAll(() => vi.unstubAllEnvs())

vi.mock('react', async () => (await import('../../test/reactRequestScope')).chargerBuildReactServer())

/**
 * Story BAS-1bis — `<PreviewProvider>` est un **Client Component**, et le build `react-server`
 * chargé juste au-dessus n'exporte PAS `createContext` (les contextes n'existent pas dans le
 * runtime RSC). En production ce module n'est jamais évalué côté serveur : Next le remplace par
 * une référence client à la frontière `'use client'`. On reproduit donc cette frontière ici,
 * exactement comme le fait Next — le passage de la prop `valeur` n'est pas l'objet de ce
 * fichier, il est gardé par `layout.previewLiens.test.tsx` (garde statique d'imbrication).
 */
vi.mock('@/components/PreviewProvider', () => ({
  PreviewProvider: ({ children }: { children: React.ReactNode }) => children,
}))

// Story A5a — même frontière `'use client'` : `<ProvenanceProvider>` appelle `createContext`.
vi.mock('@/components/ProvenanceProvider', () => ({
  ProvenanceProvider: ({ children }: { children: React.ReactNode }) => children,
}))
// Story backlog-chargement-orbes : même frontière `'use client'` : `<ChargementProvider>` appelle
// `createContext`. Nommé, pour que le test de l'AC8 le retrouve dans l'arbre rendu.
vi.mock('@/components/ChargementProvider', () => ({
  ChargementProvider: function ChargementProvider({ children }: { children: React.ReactNode }) {
    return children
  },
}))
// Story backlog-arbre-couleurs-3 : même frontière `'use client'` ; nommé pour le test de l'AC9.
vi.mock('@/components/ReglagesArbreProvider', () => ({
  ReglagesArbreProvider: function ReglagesArbreProvider({ children }: { children: React.ReactNode }) {
    return children
  },
}))
// Série `backlog-visites` — même frontière `'use client'` : `<VisiteAmorce>` porte une barrière
// d'erreur (composant de classe), et le build `react-server` n'exporte pas `Component`.
vi.mock('@/components/visites/VisiteAmorce', () => ({ default: () => null }))

/** La gate est ACTIVE sur l'instance : c'est le seul régime où le test #2 a un sens. */
const GATE = { enabled: true, hash: 'hash-instance', version: 9 }
const THEME_INSTANCE = { primary_ramp: ['#2d5016', '#4a7c59', '#8fbc8f'], accent_color: '#a76528' }
const CONFIG_INSTANCE = {
  theme: THEME_INSTANCE,
  seo: { title: 'Observatoire', subtitle: '', lang: 'fr' },
  logo: { data: '', alt: '' },
  editorial: { footer: 'pied de page' },
  site_access: GATE,
  analytics_config: { enabled: false },
}

/**
 * Story backlog-acces-instance-privee-1 — la barrière ne lit plus `config.site_access` (la porte
 * de configuration, prévisualisable) mais l'état en base, par `siteAccessEtat` : un preview ne
 * peut plus l'atteindre du tout. Le test garde son intention ; seule la SOURCE de l'état a bougé.
 */
const etatAcces = vi.hoisted(() => ({ courant: { kind: 'activee', version: 9 } as { kind: string; version?: number } }))
vi.mock('@/lib/siteAccessEtat', () => ({
  lireEtatSiteAccess: async () => etatAcces.courant,
  invalidateSiteAccessCache: () => {},
}))

vi.mock('@/lib/adminConfig', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfig')>()),
  getAdminConfig: vi.fn(async () => CONFIG_INSTANCE),
  getAdminConfigCached: vi.fn(async () => CONFIG_INSTANCE),
}))

const enTete = { preview: null as string | null, pathname: '/territoires' as string | null }
vi.mock('next/headers', () => ({
  headers: vi.fn(async () => {
    const h = new Headers(enTete.pathname === null ? {} : { 'x-pathname': enTete.pathname })
    if (enTete.preview !== null) h.set('x-preview-config', enTete.preview)
    return h
  }),
  cookies: vi.fn(async () => ({ get: () => undefined })), // aucun cookie d'accès : la gate doit mordre
}))

/** `redirect()` lève un sentinelle repérable, comme le vrai `NEXT_REDIRECT` de Next. */
class RedirectionSentinelle extends Error {
  constructor(public cible: string) {
    super(`REDIRECT:${cible}`)
  }
}
vi.mock('next/navigation', () => ({
  redirect: (cible: string) => {
    throw new RedirectionSentinelle(cible)
  },
}))

// Polices Next : inertes en test, elles ne portent aucune logique du lot.
vi.mock('next/font/google', () => ({
  Inter: () => ({ className: 'inter' }),
  Sora: () => ({ className: 'sora', variable: 'sora-var' }),
}))
vi.mock('../../styles/globals.css', () => ({}))

const { dansUnScopeDeRequete } = await import('../../test/reactRequestScope')
const RootLayout = (await import('../layout')).default

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64')

/** Les variables CSS que le layout pose sur `<html style={…}>` — la seule chose que le visiteur voit. */
async function variablesCssRendues(): Promise<Record<string, string>> {
  const arbre = await dansUnScopeDeRequete(() => RootLayout({ children: null }) as Promise<React.ReactElement>)
  return (arbre.props as { style: Record<string, string> }).style
}

beforeEach(() => {
  enTete.preview = null
  enTete.pathname = '/territoires'
  etatAcces.courant = { kind: 'activee', version: 9 }
})

describe('BAS-1 / AC10 — RENDU : un preview de thème change les variables CSS', () => {
  it('sans preview, le layout rend le thème de l’INSTANCE', async () => {
    // On l'affirme d'abord, sinon le test suivant ne prouverait pas que quelque chose a BOUGÉ.
    enTete.pathname = '/acces' // chemin exclu de la gate : on veut le rendu, pas la redirection
    expect(await variablesCssRendues()).toMatchObject({
      '--color-primary': '#2d5016',
      '--color-accent': '#a76528',
    })
  })

  it('⛔ avec un preview de thème, les variables CSS portent la couleur du VISITEUR', async () => {
    // Le sinistre que ce test empêche, verbatim de la spec : « le câblage “marche” sans rien
    // changer à l'écran ». Un preview accepté par Zod, mergé par l'aiguillage, et dont le
    // résultat n'atteint pas `style` est un curseur MORT dans la démonstration commerciale —
    // page normale, suite verte, prospect qui conclut que l'autonomie annoncée est du vent.
    enTete.pathname = '/acces'
    enTete.preview = b64({ theme: { primary_ramp: ['#ff00ff', '#ff44ff'], accent_color: '#00ffff' } })
    const vars = await variablesCssRendues()
    expect(vars['--color-primary']).toBe('#ff00ff')
    expect(vars['--color-accent']).toBe('#00ffff')
    // …et le calcul du layout traverse bien, il ne recopie pas la rampe telle quelle.
    expect(vars['--color-primary-light']).toBe('#ff44ff')
  })
})

describe('BAS-1 / AC10 — RENDU : ⛔ un preview n’ouvre JAMAIS un site protégé', () => {
  it('la gate mord sur une page protégée quand l’instance l’a activée (référence)', async () => {
    // Contrôle POSITIF. Sans lui, le test suivant passerait à vide sur une gate qui ne mord
    // plus du tout — et il conclurait « le preview n'ouvre rien » pour la mauvaise raison.
    await expect(
      dansUnScopeDeRequete(() => RootLayout({ children: null }) as Promise<React.ReactElement>)
    ).rejects.toThrow(/REDIRECT:\/acces/)
  })

  it('⛔ `?preview={"site_access":{"enabled":false}}` redirige TOUJOURS vers /acces', async () => {
    // Le sinistre, verbatim de la spec : « ouverture d'un observatoire protégé par mot de
    // passe ». `site_access` figure dans `previewAdminConfigSchema` depuis une époque où le
    // preview ne servait que deux pages territoire, qui ne portent aucune gate. Le premier
    // consommateur de la porte est désormais CE fichier. Sans
    // `CLES_JAMAIS_PREVISUALISABLES`, un lien suffirait — sur TOUTE instance portant le flag,
    // pas seulement celle de démonstration.
    enTete.preview = b64({
      site_access: { enabled: false, hash: '', version: 1 },
      theme: { primary_ramp: ['#ff00ff'] },
    })
    await expect(
      dansUnScopeDeRequete(() => RootLayout({ children: null }) as Promise<React.ReactElement>)
    ).rejects.toThrow(/REDIRECT:\/acces/)
  })

  it('⚠️ …et le RESTE du même preview a bien été appliqué (le filtre est CHIRURGICAL)', async () => {
    // Contre-épreuve indispensable : sans elle, un aiguillage qui rejetterait le lien EN BLOC
    // passerait les deux tests ci-dessus tout en cassant la démonstration. Ce qu'on veut est
    // plus fin — la seule clé interdite tombe, les autres passent.
    enTete.pathname = '/acces'
    enTete.preview = b64({
      site_access: { enabled: false, hash: '', version: 1 },
      theme: { primary_ramp: ['#ff00ff'] },
    })
    expect((await variablesCssRendues())['--color-primary']).toBe('#ff00ff')
  })
})

/**
 * Story backlog-admin-20 (AC-BAS-6, gabarit du lot 20, 18, 19 : un test de preview par champ).
 * Le champ est prévisualisable dès sa création : `themeSchema` sert l'écriture ET le preview.
 * Sans variable sur `<html>`, les cases décochées d'une fiche ouverte par le lien gardent le gris
 * de `@theme` : le réglage serait muet dans la démonstration, sans erreur.
 */
describe('Story 20 / AC-BAS-6 — RENDU : `stat_inactive_color` dans un preview', () => {
  it('un preview portant le champ pose `--color-stat-inactive` sur `<html>`', async () => {
    enTete.pathname = '/acces'
    enTete.preview = b64({ theme: { stat_inactive_color: '#374151' } })
    expect((await variablesCssRendues())['--color-stat-inactive']).toBe('#374151')
  })

  it('champ absent (instance comme preview) : aucune variable émise, le défaut de `@theme` s’applique', async () => {
    enTete.pathname = '/acces'
    expect(await variablesCssRendues()).not.toHaveProperty('--color-stat-inactive')
    enTete.preview = b64({ theme: { accent_color: '#00ffff' } })
    expect(await variablesCssRendues()).not.toHaveProperty('--color-stat-inactive')
  })
})

/**
 * Story backlog-admin-18 (AC-BAS-6, même gabarit) : `spinner_color` prévisualisable dès sa création.
 * Sans variable sur `<html>`, les roues d'une page ouverte par le lien resteraient ambrées.
 */
describe('Story 18 / AC-BAS-6, rendu : `spinner_color` dans un preview', () => {
  it('un preview portant le champ pose `--color-spinner` sur `<html>`', async () => {
    enTete.pathname = '/acces'
    enTete.preview = b64({ theme: { spinner_color: '#1d4ed8' } })
    expect((await variablesCssRendues())['--color-spinner']).toBe('#1d4ed8')
  })

  it('champ absent (instance comme preview) : aucune variable émise, le défaut de `@theme` s’applique', async () => {
    enTete.pathname = '/acces'
    expect(await variablesCssRendues()).not.toHaveProperty('--color-spinner')
    enTete.preview = b64({ theme: { accent_color: '#00ffff' } })
    expect(await variablesCssRendues()).not.toHaveProperty('--color-spinner')
  })
})

/**
 * Story backlog-admin-19 (AC-BAS-6, même gabarit) : `field_border_color` prévisualisable dès sa
 * création. Sans variable sur `<html>`, les champs d'une page ouverte par le lien resteraient dorés.
 */
describe('Story 19 / AC-BAS-6, rendu : `field_border_color` dans un preview', () => {
  it('un preview portant le champ pose `--color-field-border` sur `<html>`', async () => {
    enTete.pathname = '/acces'
    enTete.preview = b64({ theme: { field_border_color: '#1d4ed8' } })
    expect((await variablesCssRendues())['--color-field-border']).toBe('#1d4ed8')
  })

  it('champ absent (instance comme preview) : aucune variable émise, le défaut de `@theme` s’applique', async () => {
    enTete.pathname = '/acces'
    expect(await variablesCssRendues()).not.toHaveProperty('--color-field-border')
    enTete.preview = b64({ theme: { accent_color: '#00ffff' } })
    expect(await variablesCssRendues()).not.toHaveProperty('--color-field-border')
  })
})

/**
 * Story backlog-admin-34 (AC8, même gabarit) : `muted_text_color` prévisualisable dès sa création,
 * fusionné champ par champ avec le thème de l'instance. Sans variable sur `<html>`, les phrases
 * d'aide et crédits d'une fiche ouverte par le lien resteraient en gris clair.
 */
describe('Story 34 / AC8, rendu : `muted_text_color` dans un preview', () => {
  it('un preview portant le champ pose `--color-muted-text` sur `<html>`', async () => {
    enTete.pathname = '/acces'
    enTete.preview = b64({ theme: { muted_text_color: '#374151' } })
    expect((await variablesCssRendues())['--color-muted-text']).toBe('#374151')
  })

  it('champ absent (instance comme preview) : aucune variable émise, le défaut de `@theme` s’applique', async () => {
    enTete.pathname = '/acces'
    expect(await variablesCssRendues()).not.toHaveProperty('--color-muted-text')
    enTete.preview = b64({ theme: { accent_color: '#00ffff' } })
    expect(await variablesCssRendues()).not.toHaveProperty('--color-muted-text')
  })
})

/**
 * Story backlog-sommaire-3b (AC7, même gabarit) : les deux couleurs du sommaire, prévisualisables dès
 * leur création, un test par champ. Champ absent (instance comme preview, et preview qui ne porte que
 * l'accent) : aucune variable du sommaire, le défaut de `@theme` (`var(--color-*-ink-site)`) suit
 * les encres du preview. Ce suivi se prouve au gate visuel : jsdom ne résout pas `var()`.
 */
describe.each([
  ['toc_text_color', '--color-toc-text', '#1e3a8a'],
  ['toc_accent_color', '--color-toc-accent', '#7c2d12'],
] as const)('Story backlog-sommaire-3b / AC7, rendu : `%s` dans un preview', (champ, variable, valeur) => {
  it(`un preview portant le champ pose \`${variable}\` sur \`<html>\``, async () => {
    enTete.pathname = '/acces'
    enTete.preview = b64({ theme: { [champ]: valeur } })
    expect((await variablesCssRendues())[variable]).toBe(valeur)
  })

  it('champ absent (instance comme preview, preview d’accent seul) : aucune variable du sommaire émise', async () => {
    enTete.pathname = '/acces'
    const sansPreview = await variablesCssRendues()
    expect(sansPreview).not.toHaveProperty('--color-toc-text')
    expect(sansPreview).not.toHaveProperty('--color-toc-accent')
    enTete.preview = b64({ theme: { accent_color: '#ffe600' } })
    const accentSeul = await variablesCssRendues()
    expect(accentSeul).not.toHaveProperty('--color-toc-text')
    expect(accentSeul).not.toHaveProperty('--color-toc-accent')
    // Témoin : le preview d'accent est bien appliqué, les encres que le défaut suit ont bougé.
    expect(accentSeul['--color-accent-ink-site']).not.toBe(sansPreview['--color-accent-ink-site'])
  })
})

/**
 * Story backlog-admin-29 (AC4, même gabarit) : `on_accent_text` prévisualisable dès sa création,
 * fusionné champ par champ avec le thème de l'instance. Contrairement aux couleurs d'interface,
 * `--color-on-accent` est toujours émise : sans le champ, c'est l'automatique.
 */
describe('Story 29 / AC4, rendu : `on_accent_text` dans un preview', () => {
  it('un preview portant le champ pose le texte choisi, sans toucher à l’accent de l’instance', async () => {
    enTete.pathname = '/acces'
    // Instance au défaut (#a76528) : l'automatique y donne le blanc ; le preview force le foncé.
    expect((await variablesCssRendues())['--color-on-accent']).toBe('#ffffff')
    enTete.preview = b64({ theme: { on_accent_text: 'dark' } })
    const vars = await variablesCssRendues()
    expect(vars['--color-on-accent']).toBe('#1a1a1a')
    expect(vars['--color-accent']).toBe('#a76528')
  })

  it('fusionné avec un accent prévisualisé : biodivhdf (#cd853f) en blanc forcé', async () => {
    enTete.pathname = '/acces'
    enTete.preview = b64({ theme: { accent_color: '#cd853f' } })
    expect((await variablesCssRendues())['--color-on-accent']).toBe('#1a1a1a')
    enTete.preview = b64({ theme: { accent_color: '#cd853f', on_accent_text: 'white' } })
    expect((await variablesCssRendues())['--color-on-accent']).toBe('#ffffff')
  })

  it('story backlog-bac-a-sable-admin-13 (D) : `on_accent_text: null` retire le blanc STOCKÉ, l’automatique revient', async () => {
    // Instance au blanc forcé sur un accent clair : sans le retrait, le preview ne pouvait pas
    // dire « Automatique » et la page gardait `#ffffff` quoi que l'écran annonce.
    const instance = { ...CONFIG_INSTANCE, theme: { ...THEME_INSTANCE, accent_color: '#cd853f', on_accent_text: 'white' } }
    const { getAdminConfig, getAdminConfigCached } = await import('@/lib/adminConfig')
    vi.mocked(getAdminConfig).mockImplementation(async () => instance as never)
    vi.mocked(getAdminConfigCached).mockImplementation(async () => instance as never)
    try {
      enTete.pathname = '/acces'
      expect((await variablesCssRendues())['--color-on-accent']).toBe('#ffffff')
      enTete.preview = b64({ theme: { on_accent_text: null } })
      const vars = await variablesCssRendues()
      expect(vars['--color-on-accent']).toBe('#1a1a1a')
      expect(vars['--color-accent']).toBe('#cd853f')
    } finally {
      vi.mocked(getAdminConfig).mockImplementation(async () => CONFIG_INSTANCE as never)
      vi.mocked(getAdminConfigCached).mockImplementation(async () => CONFIG_INSTANCE as never)
    }
  })
})

/**
 * Story backlog-acces-instance-privee-1, AC6 et D10 : le RootLayout passe par le noyau.
 */
describe('Barrière d’accès — AC6 / D4 / D10 : rendu du RootLayout', () => {
  const AccesPage = async () => (await import('../acces/page')).default
  const ContenuReserve = async () => (await import('@/components/ContenuReserve')).default

  /** Le contenu rendu dans `<div className="flex-1">`. */
  function contenuDe(arbre: React.ReactElement): React.ReactNode {
    let trouve: React.ReactNode = undefined
    const parcourir = (n: unknown): void => {
      if (!n || typeof n !== 'object') return
      if (Array.isArray(n)) return n.forEach(parcourir)
      const el = n as { props?: { className?: string; children?: unknown } }
      if (el.props?.className === 'flex-1') {
        // Le layout écrit `{remplacement ?? <>{children}</>}` : on déballe le fragment.
        const c = el.props.children as { props?: { children?: unknown }; type?: unknown } | string
        trouve = (typeof c === 'object' && c?.type === Symbol.for('react.fragment') ? c.props?.children : c) as React.ReactNode
        return
      }
      parcourir(el.props?.children)
    }
    parcourir(arbre)
    return trouve
  }

  async function rendre(children: React.ReactNode = 'PAGE') {
    return dansUnScopeDeRequete(() => RootLayout({ children }) as Promise<React.ReactElement>)
  }

  it('x-pathname absent, barrière activée : le formulaire d’accès se rend EN PLACE (fermé, sans boucle)', async () => {
    enTete.pathname = null
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const contenu = contenuDe(await rendre()) as React.ReactElement
    expect(contenu).not.toBe('PAGE')
    expect(contenu.type).toBe(await AccesPage())
  })

  it('/embed, barrière activée : « Contenu réservé », jamais la page ni une redirection (D10)', async () => {
    enTete.pathname = '/embed/com/80021/kpi'
    const contenu = contenuDe(await rendre()) as React.ReactElement
    expect(contenu.type).toBe(await ContenuReserve())
  })

  it('/embed n’est plus dans les exclusions : barrière désactivée, la page embed se rend telle quelle', async () => {
    etatAcces.courant = { kind: 'desactivee' }
    enTete.pathname = '/embed/com/80021/kpi'
    expect(contenuDe(await rendre())).toBe('PAGE')
  })

  it('état illisible : la page protégée redirige (D4)', async () => {
    etatAcces.courant = { kind: 'illisible' }
    await expect(rendre()).rejects.toThrow(/REDIRECT:\/acces\?from=%2Fterritoires/)
  })

  it('base jamais lue (inconnu) : les pages passent, les données ferment ailleurs', async () => {
    etatAcces.courant = { kind: 'inconnu' }
    expect(contenuDe(await rendre())).toBe('PAGE')
  })

  it('barrière désactivée : contenu inchangé, aucun garde client rendu (D7)', async () => {
    etatAcces.courant = { kind: 'desactivee' }
    const arbre = await rendre()
    expect(contenuDe(arbre)).toBe('PAGE')
    expect(JSON.stringify(arbre, (_k, v) => (typeof v === 'function' ? v.name : v))).not.toContain('GardeAccesSite')
  })

  it('barrière activée : le garde client est rendu (contre-épreuve du cas précédent)', async () => {
    enTete.pathname = '/acces'
    const arbre = await rendre()
    expect(JSON.stringify(arbre, (_k, v) => (typeof v === 'function' ? v.name : v))).toContain('GardeAccesSite')
  })

  it('/admin reste hors barrière', async () => {
    enTete.pathname = '/admin/securite'
    expect(contenuDe(await rendre())).toBe('PAGE')
  })
})

const { getAdminConfigCached } = await import('@/lib/adminConfig')
const { generateMetadata } = await import('../layout')

describe('Story backlog-admin-33 : métadonnées de partage et langue du RootLayout', () => {
  const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8]).toString('base64')}`
  let baseUrlSauvee: string | undefined

  /** Une ligne `seo` écrite avant la story : elle porte encore les champs retirés de l'écran. */
  const configHeritee = {
    ...CONFIG_INSTANCE,
    seo: {
      title: 'Observatoire des Hauts',
      subtitle: 'Au territoire',
      description: 'Les observations du territoire',
      og_title: 'Mon Observatoire',
      og_description: 'Visualisation des données naturalistes',
      og_url: 'https://ailleurs.example',
      lang: 'en',
      robots: 'index',
    },
    og_image: { data: JPEG },
    favicon: { data: '' },
  }

  beforeEach(() => {
    baseUrlSauvee = process.env.NEXT_PUBLIC_BASE_URL
    process.env.NEXT_PUBLIC_BASE_URL = 'https://obs.example'
    vi.mocked(getAdminConfigCached).mockResolvedValue(configHeritee as never)
    etatAcces.courant = { kind: 'desactivee' }
  })
  afterEach(() => {
    if (baseUrlSauvee === undefined) delete process.env.NEXT_PUBLIC_BASE_URL
    else process.env.NEXT_PUBLIC_BASE_URL = baseUrlSauvee
    vi.mocked(getAdminConfigCached).mockResolvedValue(CONFIG_INSTANCE as never)
  })

  const meta = () => dansUnScopeDeRequete(() => generateMetadata())

  it('AC2 : og:title et og:description valent le titre et la description, jamais og_title ni og_description', async () => {
    const m = await meta()
    expect(m.openGraph?.title).toBe('Observatoire des Hauts')
    expect(m.openGraph?.description).toBe('Les observations du territoire')
  })

  it('AC3 : aucune og:url, même quand la ligne en porte une', async () => {
    expect((m => (m.openGraph as { url?: unknown }).url)(await meta())).toBeUndefined()
  })

  it('AC7 : le titre d’onglet sépare titre et sous-titre par un deux-points', async () => {
    expect((await meta()).title).toBe('Observatoire des Hauts : Au territoire')
  })

  it('AC1 : l’image envoyée par l’admin (data URI) est publiée par la route', async () => {
    const images = (await meta()).openGraph?.images as { url: string }[]
    expect(images).toHaveLength(1)
    expect(images[0].url).toMatch(/^https:\/\/obs\.example\/api\/og-image\/\?v=[0-9a-f]{12}$/)
  })

  it('AC1, D11 : barrière activée, aucune image', async () => {
    etatAcces.courant = { kind: 'activee', version: 9 }
    expect((await meta()).openGraph?.images).toEqual([])
  })

  it('AC4 : `<html lang="fr">` même quand la ligne porte `lang: "en"`', async () => {
    enTete.pathname = '/admin'
    const arbre = await dansUnScopeDeRequete(() => RootLayout({ children: null }) as Promise<React.ReactElement>)
    expect((arbre.props as { lang: string }).lang).toBe('fr')
  })
})

/**
 * Story backlog-chargement-orbes (AC8, même gabarit) : les quatre champs du chargement sont
 * prévisualisables dès leur création. Ils ne posent aucune variable CSS : ils descendent par
 * `<ChargementProvider valeur={…}>`, dont on lit ici la valeur RÉSOLUE dans l'arbre rendu. Sans
 * elle, un lien `?preview=` montrerait la roue à un prospect à qui l'on vend l'orbe.
 */
describe('Chargement / AC8, rendu : `spinner_style` et ses voisins dans un preview', () => {
  /** La prop `valeur` du `<ChargementProvider>` de l'arbre rendu par le layout. */
  async function reglageChargementRendu(): Promise<Record<string, unknown>> {
    const arbre = await dansUnScopeDeRequete(() => RootLayout({ children: null }) as Promise<React.ReactElement>)
    const trouve = (n: unknown): Record<string, unknown> | null => {
      if (Array.isArray(n)) return n.map(trouve).find(Boolean) ?? null
      if (!n || typeof n !== 'object' || !('props' in n)) return null
      const el = n as { type: unknown; props: { valeur?: Record<string, unknown>; children?: unknown } }
      if (typeof el.type === 'function' && el.type.name === 'ChargementProvider') return el.props.valeur ?? null
      return trouve(el.props.children)
    }
    const valeur = trouve(arbre)
    if (!valeur) throw new Error('ChargementProvider absent de l’arbre du layout')
    return valeur
  }

  it('sans preview : la roue, la couleur de chargement partout (statu quo)', async () => {
    enTete.pathname = '/acces'
    expect(await reglageChargementRendu()).toMatchObject({ style: 'roue', teinte: 'unie', etat: 'breathing', hexSpinner: '#e17100' })
  })

  it('⛔ un preview `{ theme: { spinner_style: "orbe" } }` sert l’orbe, fusionné avec le thème de l’instance', async () => {
    enTete.pathname = '/acces'
    enTete.preview = b64({ theme: { spinner_style: 'orbe' } })
    expect(await reglageChargementRendu()).toMatchObject({ style: 'orbe', teinte: 'unie', etat: 'breathing' })
    // Fusion champ par champ : le reste du thème de l'instance tient.
    expect((await variablesCssRendues())['--color-primary']).toBe('#2d5016')
  })

  it('les quatre champs ensemble, avec la couleur de chargement du preview en hex', async () => {
    enTete.pathname = '/acces'
    enTete.preview = b64({ theme: { spinner_style: 'orbe', spinner_orbe_etat: 'weaving', spinner_teinte: 'rampe', spinner_color: '#1d4ed8' } })
    expect(await reglageChargementRendu()).toMatchObject({ style: 'orbe', etat: 'weaving', teinte: 'rampe', hexSpinner: '#1d4ed8' })
  })

  it('la taille de l’orbe des fiches passe par le preview', async () => {
    enTete.pathname = '/acces'
    enTete.preview = b64({ theme: { spinner_style: 'orbe', spinner_orbe_taille_fiche: 200 } })
    expect(await reglageChargementRendu()).toMatchObject({ style: 'orbe', tailleOrbeFiche: 200 })
  })
})

/**
 * Story backlog-arbre-couleurs-3 (AC9, même gabarit) : les trois champs `arbre_*` sont
 * prévisualisables dès leur création. Ils ne posent aucune variable CSS : ils descendent par
 * `<ReglagesArbreProvider valeur={…}>`, dont on lit ici la valeur RÉSOLUE dans l'arbre rendu.
 */
describe('Arbre du vivant / AC9, rendu : `arbre_mode` et ses voisins dans un preview', () => {
  async function reglagesArbreRendus(): Promise<Record<string, unknown>> {
    const arbre = await dansUnScopeDeRequete(() => RootLayout({ children: null }) as Promise<React.ReactElement>)
    const trouve = (n: unknown): Record<string, unknown> | null => {
      if (Array.isArray(n)) return n.map(trouve).find(Boolean) ?? null
      if (!n || typeof n !== 'object' || !('props' in n)) return null
      const el = n as { type: unknown; props: { valeur?: Record<string, unknown>; children?: unknown } }
      if (typeof el.type === 'function' && el.type.name === 'ReglagesArbreProvider') return el.props.valeur ?? null
      return trouve(el.props.children)
    }
    const valeur = trouve(arbre)
    if (!valeur) throw new Error('ReglagesArbreProvider absent de l’arbre du layout')
    return valeur
  }

  it('sans preview : une couleur par grand groupe (statu quo)', async () => {
    enTete.pathname = '/acces'
    expect(await reglagesArbreRendus()).toEqual({ mode: 'classe', tirage: 0, largeur: 'moyenne', epingles: new Map() })
  })

  it('⛔ un preview `{ theme: { arbre_mode: "lignee" } }` atteint le provider, fusionné avec le thème de l’instance', async () => {
    enTete.pathname = '/acces'
    enTete.preview = b64({ theme: { arbre_mode: 'lignee', arbre_tirage: 7, arbre_largeur: 'large' } })
    expect(await reglagesArbreRendus()).toEqual({ mode: 'lignee', tirage: 7, largeur: 'large', epingles: new Map() })
    expect((await variablesCssRendues())['--color-primary']).toBe('#2d5016')
  })

  it('backlog-arbre-couleurs-6 : les épingles d’un preview atteignent le provider, en `Map` cd_ref → couleur', async () => {
    enTete.pathname = '/acces'
    enTete.preview = b64({ theme: { arbre_epingles: [{ cd_ref: 185961, couleur: '#2f6fd0' }] } })
    expect(await reglagesArbreRendus()).toMatchObject({ mode: 'classe', epingles: new Map([[185961, '#2f6fd0']]) })
  })
})

const Footer = (await import('@/components/Footer')).default
const AccesPage = (await import('@/app/acces/page')).default

describe('barrière active : le pied et son lien « Code source » restent rendus', () => {
  const DEPOT = /^https:\/\/github\.com\/memoireduvivant\/observatoire\/tree\/v\d+\.\d+\.\d+/

  // Le lien attendu est le défaut : une variable posée sur le poste ne doit pas le changer.
  beforeEach(() => {
    vi.stubEnv('APP_SOURCE_CODE_URL', '')
  })

  /** Les éléments de l'arbre rendu par la mise en page, en profondeur, sans les rendre. */
  function elements(noeud: unknown, acc: React.ReactElement[] = []): React.ReactElement[] {
    if (Array.isArray(noeud)) noeud.forEach((n) => elements(n, acc))
    else if (noeud !== null && typeof noeud === 'object' && 'props' in noeud) {
      const e = noeud as React.ReactElement<{ children?: unknown }>
      acc.push(e)
      elements(e.props.children, acc)
    }
    return acc
  }

  async function piedsRendus() {
    const arbre = await dansUnScopeDeRequete(() => RootLayout({ children: null }) as Promise<React.ReactElement>)
    return elements(arbre).filter((e) => e.type === Footer) as React.ReactElement<{ lienCodeSource: string }>[]
  }

  it('sur la page d’accès', async () => {
    enTete.pathname = '/acces'
    const pieds = await piedsRendus()
    expect(pieds).toHaveLength(1)
    expect(pieds[0].props.lienCodeSource).toMatch(DEPOT)
  })

  it('quand le formulaire d’accès remplace la page, faute d’en-tête de chemin', async () => {
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      enTete.pathname = null
      const arbre = await dansUnScopeDeRequete(() => RootLayout({ children: null }) as Promise<React.ReactElement>)
      const tous = elements(arbre)
      expect(tous.some((e) => e.type === AccesPage)).toBe(true)
      const pieds = tous.filter((e) => e.type === Footer) as React.ReactElement<{ lienCodeSource: string }>[]
      expect(pieds).toHaveLength(1)
      expect(pieds[0].props.lienCodeSource).toMatch(DEPOT)
    } finally {
      erreur.mockRestore()
    }
  })
})
