// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC12 — route /api/especes/[cd_ref]/identite (Story 8-1).
 *
 * Mock `pool.query` via `vi.mock('@/lib/db')`. Vérifie validation cd_ref,
 * codes HTTP 400/404/200, paramétrage SQL, et structure du payload.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
// Story `backlog-sensibilite-5a` (B9) : la route décide l'existence par la règle de la page,
// `getEspeceIdentite` (TaxRef, périmètre de règnes, observation diffusée). Doublée ici : la règle
// a ses tests (`especeServerData.test.ts`) et sa preuve sur base (`harnais_routes.ts`, AC4) ; ce
// fichier vérifie la route au-delà de cette porte.
const existence = vi.hoisted(() => ({ getEspeceIdentite: vi.fn() }))
vi.mock('@/lib/especeServerData', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/especeServerData')>()),
  getEspeceIdentite: existence.getEspeceIdentite,
}))
vi.mock('@/lib/adminConfigEffective', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfigEffective')>()),
  requetePorteUnPreview: async () => false,
}))

import pool from '@/lib/db'
import { GET as getIdentite } from '../[cd_ref]/identite/route'

const mockQuery = vi.mocked(pool.query)

beforeEach(() => {
  mockQuery.mockReset()
  existence.getEspeceIdentite.mockReset()
  existence.getEspeceIdentite.mockResolvedValue({ cdRef: 1, nomValide: 'x', nomVern: null, group2Inpn: null, cdRefAncetres: { regne: null, phylum: null, classe: null, ordre: null, famille: null } })
})

const identiteRow = {
  cd_ref: '60630',
  lb_nom: 'Lutra lutra',
  nom_complet: 'Lutra lutra (Linnaeus, 1758)',
  nom_vern: "Loutre d'Europe",
  lb_auteur: 'Linnaeus, 1758',
  group1_inpn: 'Vertébrés',
  group2_inpn: 'Mammifères',
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Mammalia',
  ordre: 'Carnivora',
  famille: 'Mustelidae',
  genre: 'Lutra',   // ajouté Story 8-4 — split_part(lb_nom, ' ', 1)
}

const statutRow = {
  cd_type_statut: 'LRN',
  code_statut: 'VU',
  label_statut: 'Vulnérable',
  cd_sig: 'TER000',
  lb_type_statut: 'Liste Rouge nationale',
  regroupement_type: 'Liste rouge',
}

const callRoute = (cdRef: string) =>
  getIdentite(new Request(`http://localhost/api/especes/${cdRef}/identite`), {
    params: Promise.resolve({ cd_ref: cdRef }),
  })

describe('GET /api/especes/[cd_ref]/identite', () => {
  it('retourne 400 quand cd_ref est non numérique', async () => {
    const res = await callRoute('abc')
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('cd_ref invalide')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 400 quand cd_ref est négatif', async () => {
    const res = await callRoute('-1')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 400 quand cd_ref dépasse la borne haute', async () => {
    const res = await callRoute('10000000')
    expect(res.status).toBe(400)
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 404 quand cd_ref valide mais inconnu en TaxRef', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)

    const res = await callRoute('9999998')
    expect(res.status).toBe(404)
    const body = await res.json()
    expect(body.error).toBe('Espèce inconnue')
  })

  // Story `backlog-sensibilite-5a` (B9) : la règle de la page décide AVANT toute lecture.
  it('espèce sans observation diffusée (règle de la page : null) : le 404 d’un inconnu, à l’octet, sans lire les statuts', async () => {
    existence.getEspeceIdentite.mockResolvedValue(null)
    const nonDiffusee = await callRoute('60630')
    const inconnue = await callRoute('9999998')
    expect(nonDiffusee.status).toBe(404)
    expect(Object.fromEntries(nonDiffusee.headers)).toEqual(Object.fromEntries(inconnue.headers))
    expect(await nonDiffusee.text()).toBe(await inconnue.text())
    expect(mockQuery).not.toHaveBeenCalled()
    expect(existence.getEspeceIdentite).toHaveBeenCalledWith(60630, expect.anything())
  })

  it('couche de diffusion absente : 503 nommé, no-store (B7)', async () => {
    const { CoucheIndisponibleError } = await import('@/lib/sensibilite/lectureObservations')
    existence.getEspeceIdentite.mockRejectedValue(new CoucheIndisponibleError('42P01'))
    const res = await callRoute('60630')
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'diffusion_indisponible' })
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('retourne 200 avec identité + statuts pour un cd_ref valide', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [identiteRow] } as never)
      .mockResolvedValueOnce({ rows: [statutRow] } as never)

    const res = await callRoute('60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.identite).toMatchObject({
      cd_ref: '60630',
      lb_nom: 'Lutra lutra',
      nom_vern: "Loutre d'Europe",
      genre: 'Lutra',  // AC7 Story 8-4 — champ obligatoire dans le payload
    })
    expect(body.statuts).toHaveLength(1)
    expect(body.statuts[0]).toMatchObject({
      cd_type_statut: 'LRN',
      code_statut: 'VU',
    })
  })

  it('utilise des requêtes paramétrées ($1) sur cd_ref', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [identiteRow] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)

    await callRoute('60630')
    expect(mockQuery).toHaveBeenCalledTimes(2)
    const [identiteSql, identiteParams] = mockQuery.mock.calls[0]
    const [statutsSql, statutsParams] = mockQuery.mock.calls[1]
    expect(identiteSql).toContain('taxonomie.taxref')
    expect(identiteSql).toContain('cd_nom = cd_ref')
    expect(identiteSql).toContain('$1')
    expect(identiteParams).toEqual([60630])
    expect(statutsSql).toContain('taxonomie.v_bdc_status')
    expect(statutsSql).toContain('$1')
    expect(statutsParams).toEqual([60630])
  })

  it('retourne 500 générique sans fuiter le détail SQL', async () => {
    mockQuery.mockRejectedValue(new Error('DB connection refused: secret-host:5432'))
    const res = await callRoute('60630')
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Erreur serveur interne')
    expect(JSON.stringify(body)).not.toContain('secret-host')
    expect(JSON.stringify(body)).not.toContain('DB connection')
  })

  it('le payload identite contient le champ genre non vide (AC7 Story 8-4)', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [identiteRow] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)

    const res = await callRoute('60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.identite).toHaveProperty('genre')
    expect(body.identite.genre).toBeTruthy()
  })

  it('9-3 AC4 — le payload identite expose cdRefAncetres (champs Epic 8 intacts)', async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{
          ...identiteRow,
          cd_ref_regne: '183716',
          cd_ref_phylum: '183717',
          cd_ref_classe: '359',
          cd_ref_ordre: '2621',
          cd_ref_famille: '187088',
        }],
      } as never)
      .mockResolvedValueOnce({ rows: [] } as never)

    const res = await callRoute('60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    // enrichissement 9-3
    expect(body.identite.cdRefAncetres).toEqual({
      regne: 183716, phylum: 183717, classe: 359, ordre: 2621, famille: 187088,
    })
    // champs Epic 8 intacts (non-régression)
    expect(body.identite).toMatchObject({
      cd_ref: '60630',
      lb_nom: 'Lutra lutra',
      nom_vern: "Loutre d'Europe",
      genre: 'Lutra',
      group2_inpn: 'Mammifères',
    })
    // les colonnes plates SQL ne fuient pas dans le payload
    expect(body.identite).not.toHaveProperty('cd_ref_regne')
  })

  it('9-3 AC4 — cdRefAncetres tous null quand les jointures ne remontent rien', async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{
          ...identiteRow,
          cd_ref_regne: null,
          cd_ref_phylum: null,
          cd_ref_classe: null,
          cd_ref_ordre: null,
          cd_ref_famille: null,
        }],
      } as never)
      .mockResolvedValueOnce({ rows: [] } as never)

    const res = await callRoute('60630')
    const body = await res.json()
    expect(body.identite.cdRefAncetres).toEqual({
      regne: null, phylum: null, classe: null, ordre: null, famille: null,
    })
  })

  it('renvoie un tableau vide de statuts quand v_bdc_status ne remonte rien', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [identiteRow] } as never)
      .mockResolvedValueOnce({ rows: [] } as never)

    const res = await callRoute('60630')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.statuts).toEqual([])
  })

  /**
   * Story `backlog-statuts-s3` — le bloc statuts a besoin de six colonnes de plus, dans la
   * MÊME requête (l'index `(cd_ref, id_value_text)` la tient à ~1-5 ms warm).
   *
   * ⚠️ **Garde sur le SQL, pas sur le payload** : un test qui n'inspecte que le corps de la
   * réponse reste VERT si le `SELECT` perd une colonne, puisque `pool.query` est mocké et
   * rend ce qu'on lui donne. La colonne disparaîtrait alors en production seulement — et
   * silencieusement : `undefined` traverse tous les helpers du bloc, qui rendent `null` par
   * contrat. Résultat : plus de millésime, plus de source, plus de population, aucune erreur.
   */
  describe('S3 — colonnes du bloc statuts', () => {
    const COLONNES_S3 = [
      'rq_statut',
      'cd_doc',
      'full_citation',
      'doc_url',
      'niveau_admin',
      'cd_iso3166_2',
    ] as const

    /**
     * ⚠️ **Les COMMENTAIRES sont retirés avant l'assertion, et sans ça la garde ne mordait pas.**
     * Le SQL porte un commentaire `-- … cd_doc est un integer …` DANS le template literal :
     * supprimer `cd_doc::text AS cd_doc` de la projection laissait le test VERT, puisque la
     * chaîne survivait dans le commentaire. Une garde sur le SQL qui lit aussi la prose du SQL
     * garde la prose. Même famille de faux négatif qu'INV-003/INV-007 (blocs de commentaires
     * mal découpés), relevée en revue adverse.
     */
    const sansCommentaires = (sql: string): string => sql.replace(/--[^\n]*/g, '')

    it.each(COLONNES_S3)('le SELECT de v_bdc_status remonte %s', async (colonne) => {
      mockQuery
        .mockResolvedValueOnce({ rows: [identiteRow] } as never)
        .mockResolvedValueOnce({ rows: [] } as never)

      await callRoute('60630')
      const sqlStatuts = sansCommentaires(String(mockQuery.mock.calls[1][0]))
      expect(sqlStatuts).toContain(colonne)
    })

    it('… et cette garde MORD : la colonne retirée de la projection est détectée', () => {
      const ampute = sansCommentaires(
        `SELECT DISTINCT cd_type_statut,
            -- Cast en texte OBLIGATOIRE : cd_doc est un integer et sert de segment d'identité
            full_citation
           FROM taxonomie.v_bdc_status`
      )
      expect(ampute).not.toContain('cd_doc')
    })

    /**
     * ⚠️ **Sans ce repli, l'ajout de 6 colonnes rendait la route entière 500** sur tout tenant
     * dont `v_bdc_status` est plus ancienne ou custom (mdv-pipeline, AuRA, Couesnon, base
     * belge) : pas seulement le bloc neuf, mais l'identité, le fil d'Ariane et les badges —
     * c'est-à-dire la fiche. `v_bdc_status` appartient à un référentiel EXTERNE dont le schéma
     * n'est pas sous notre contrôle ; la doctrine maison est le repli gracieux (INV-005).
     */
    it('colonne S3 absente (42703) ⇒ repli sur la projection historique, jamais 500', async () => {
      const undefinedColumn = Object.assign(new Error('column "niveau_admin" does not exist'), {
        code: '42703',
      })
      mockQuery
        .mockResolvedValueOnce({ rows: [identiteRow] } as never)
        .mockRejectedValueOnce(undefinedColumn as never)
        .mockResolvedValueOnce({ rows: [statutRow] } as never)

      const res = await callRoute('60630')
      expect(res.status).toBe(200)
      const body = await res.json()
      expect(body.statuts).toHaveLength(1)
      // La projection de repli ne demande AUCUNE des colonnes S3.
      const sqlRepli = sansCommentaires(String(mockQuery.mock.calls[2][0]))
      for (const colonne of COLONNES_S3) expect(sqlRepli).not.toContain(colonne)
    })

    it('… mais une VRAIE erreur SQL reste un 500 : un bug ne doit pas être masqué', async () => {
      const boom = Object.assign(new Error('deadlock detected'), { code: '40P01' })
      mockQuery
        .mockResolvedValueOnce({ rows: [identiteRow] } as never)
        .mockRejectedValueOnce(boom as never)

      const res = await callRoute('60630')
      expect(res.status).toBe(500)
    })

    it('les colonnes S3 traversent la route jusqu au payload', async () => {
      const ligneRiche = {
        ...statutRow,
        rq_statut: 'D1 - Nicheur',
        cd_doc: '165208',
        full_citation: 'UICN Comité français. 2016. <em>La Liste rouge…</em>',
        doc_url: 'https://inpn.mnhn.fr/docs-web/docs/download/165208',
        niveau_admin: 'Territoire',
        cd_iso3166_2: null,
      }
      mockQuery
        .mockResolvedValueOnce({ rows: [identiteRow] } as never)
        .mockResolvedValueOnce({ rows: [ligneRiche] } as never)

      const res = await callRoute('60630')
      const body = await res.json()
      expect(body.statuts[0]).toMatchObject({
        rq_statut: 'D1 - Nicheur',
        cd_doc: '165208',
        niveau_admin: 'Territoire',
      })
    })

    /**
     * ⚠️ `cd_doc` est un `integer` en base et sert de segment d'IDENTITÉ (S1,
     * `cleLigneStatut`). Le laisser sortir en nombre ferait produire `'165208'` par un
     * feed et `165208` par l'autre : deux clés distinctes pour une même ligne, donc un
     * statut compté deux fois — sans que rien ne casse.
     */
    /**
     * ⛔ **Le SQL ne trie PAS, et c'est la bonne réponse** (INV-007). Le verdict de
     * `classifyStatuts` dépendait de l'ordre d'arrivée à égalité de portée ET de gravité :
     * 38 fiches d'une base réelle nommaient leur Liste rouge au hasard du plan PostgreSQL (mesuré).
     * Trier ici aurait réglé le symptôme en réinstallant un second lieu de décision de
     * sélection dans le SQL — celui que C2 a supprimé. Le remède vit dans `cleDepartage`
     * (`especeStatuts.ts`), sous test dans `especeStatuts.test.ts`.
     */
    it('le SELECT ne trie PAS sur le code UICN (la sélection reste dans classifyStatuts)', async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [identiteRow] } as never)
        .mockResolvedValueOnce({ rows: [] } as never)

      await callRoute('60630')
      const sqlStatuts = sansCommentaires(String(mockQuery.mock.calls[1][0]))
      // ⚠️ **Aucun `ORDER BY`, pas seulement aucun tri « sur `code_statut` ».** Le motif
      // d'origine ne pouvait échouer que sur une régression qui aurait nommé cette colonne :
      // un `ORDER BY cd_type_statut, cd_sig` passait, alors qu'il fait renaître le second lieu
      // de décision de sélection exactement de la même façon (INV-007).
      expect(sqlStatuts).not.toMatch(/ORDER\s+BY/i)
    })

    it('cd_doc est projeté en texte', async () => {
      mockQuery
        .mockResolvedValueOnce({ rows: [identiteRow] } as never)
        .mockResolvedValueOnce({ rows: [] } as never)

      await callRoute('60630')
      expect(String(mockQuery.mock.calls[1][0])).toMatch(/cd_doc::text/)
    })
  })
})
