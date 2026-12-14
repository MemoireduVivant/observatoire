// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-4` : un catalogue servi (`loadCatalogueEspeces`) de forme herpéto,
 * pour les aperçus de l'arbre de l'écran Couleurs.
 */
import type { EspeceCatalogue } from '@/types/espece-catalogue'

/** Une ligne du catalogue servi, rangs supra nommés et pourvus d'un `cd_ref`. */
export function espece(cd: number, rangs: Partial<Record<'classe' | 'ordre' | 'famille', string>>): EspeceCatalogue {
  return {
    cd_ref: cd,
    cd_ref_sp: cd,
    nom_valide: `Espece ${cd}`,
    nom_vern: null,
    group1_inpn: null,
    group2_inpn: null,
    regne: 'Animalia',
    phylum: 'Chordata',
    classe: rangs.classe ?? null,
    ordre: rangs.ordre ?? null,
    famille: rangs.famille ?? null,
    cd_ref_regne: 1,
    cd_ref_phylum: 2,
    cd_ref_classe: rangs.classe ? 3 : null,
    cd_ref_ordre: rangs.ordre ? 4 : null,
    cd_ref_famille: rangs.famille ? 5 : null,
    nb_obs: 1,
    nb_communes: 1,
  } as EspeceCatalogue
}

/** Herpéto : 3 amphibiens (la plus riche des ancres), 2 squamates sans classe. */
export const HERPETO: EspeceCatalogue[] = [
  espece(1, { classe: 'Amphibia', ordre: 'Anura', famille: 'Ranidae' }),
  espece(2, { classe: 'Amphibia', ordre: 'Anura', famille: 'Bufonidae' }),
  espece(3, { classe: 'Amphibia', ordre: 'Urodela', famille: 'Salamandridae' }),
  espece(4, { ordre: 'Squamata', famille: 'Lacertidae' }),
  espece(5, { ordre: 'Squamata', famille: 'Colubridae' }),
]
