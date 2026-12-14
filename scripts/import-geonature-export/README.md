# Import d'un export de synthèse GeoNature

Remplit `gn_synthese.synthese` d'une base d'instance à partir de l'**export de synthèse** qu'une base GeoNature publie (GeoPackage, une ligne par observation, nomenclatures en libellés). C'est l'étape 9 du [guide d'installation](../../docs/installation.md#9-importer-les-observations), qui décrit aussi ce qui précède et ce qui suit.

Le rattachement aux zones, la couche de diffusion et les vues restent ceux du kit d'import (`scripts/import-gbif/vues.sh`), avec le même fichier d'instance.

## Les quatre gestes

```bash
# 1. l'extraction : sqlite3 suffit, aucun GDAL
scripts/import-geonature-export/extraire.sh export.gpkg <couche> export.csv.gz

# 2. l'import, depuis le dossier de l'outil, avec le fichier d'instance du kit
cd scripts/import-geonature-export
E=../import-gbif/instances/<slug>.env
./run.sh $E charger export.csv.gz   # table de travail
./run.sh $E preparer                # écarts motivés, bilan fermé, compte exact exigé
./run.sh $E importer                # insertion, insérées = gardées
./run.sh $E g2                      # BLOQUANTE avant toute vue

# 3. le rattachement, la déclaration des sources, la couche et les vues : guide d'installation, étapes 11 à 15
```

Les étapes longues se lancent sous `nohup`, jamais par une connexion qui peut se couper. ⛔ `./vues.sh <fichier> all` enchaîne le rattachement, la couche et les vues sans s'arrêter pour la déclaration des sources : la couche refuserait alors de se construire. Suivre l'ordre du guide.

## Le fichier d'instance

Celui du kit GBIF (`scripts/import-gbif/instances/<slug>.env`), avec `PREDICAT=aucun`, plus :

| Variable | Rôle |
|---|---|
| `COUCHE` | nom de la couche du GeoPackage, pour mémoire : aucun script ne le lit, `extraire.sh` le reçoit en argument |
| `VOLUME_ATTENDU` | nombre de lignes de l'export, **compté dans le fichier** : la préparation exige l'égalité |
| `SOURCE_CODE`, `SOURCE_NOM`, `SOURCE_URL` | la ligne de `gn_synthese.t_sources`. L'URL sert aussi d'espace de noms aux identifiants SINP fabriqués |
| `BBOX` | `lon_min,lat_min,lon_max,lat_max` : une observation dont la forme déborde est écartée (motif `hors_emprise`). Absente : le monde entier |

## Ce que l'import décide, et où c'est écrit

| Cas | Traitement | Où |
|---|---|---|
| Colonnes de personnes (`observateurs`, `determinateur`, `validateur`) | jamais extraites | `extraire.sh` |
| `cd_nom` absent du TaxRef de la base | remplacé par le `cd_ref` de l'export s'il existe ici (`via_cd_ref`, gardé dans `additional_data.export_cd_nom`), sinon écarté (`cd_nom_inconnu`) | `20-preparer.sql` |
| Identifiant SINP vide | fabriqué, déterministe (uuid v5) | `20-preparer.sql` |
| Libellé de sensibilité | traduit en code SINP par une table **fermée**. Un libellé inconnu arrête tout | `20-preparer.sql` |
| Géométrie invalide | réparée (`ST_MakeValid`), comptée | `20-preparer.sql` |
| Observation floutée par le producteur (sensibilité `1` à `4`) | rattachée par **contenance** | `scripts/import-gbif/sql/A4-10-rattachement.sql` |
| Statut de validation | non lu : `STATUT_VALID` `0` (« en attente de validation »), comme un import GBIF. Les vues servent donc aussi les observations que la base source tient pour douteuses ou invalides : filtrer l'export en amont | `40-import.sql` |

⛔ Chaque ligne écartée l'est avec son motif et le bilan se ferme : chargées = gardées + écartées, insérées = gardées. Une autre valeur fait lever l'étape.
