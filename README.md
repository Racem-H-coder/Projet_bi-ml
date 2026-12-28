# VIGIE — Road Safety Intelligence
## Business Intelligence & Machine Learning Platform

![Statut](https://img.shields.io/badge/statut-en_d%C3%A9veloppement-orange)
![SQL Server](https://img.shields.io/badge/SQL_Server-2022-CC2927?logo=microsoftsqlserver&logoColor=white)
![SSIS](https://img.shields.io/badge/ETL-SSIS-5E5E5E)
![Power BI](https://img.shields.io/badge/BI-Power_BI-F2C811?logo=powerbi&logoColor=black)
![Python](https://img.shields.io/badge/Python-%E2%89%A53.11-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/API-FastAPI-009688?logo=fastapi&logoColor=white)
![Next.js](https://img.shields.io/badge/Web-Next.js_15-000000?logo=nextdotjs&logoColor=white)
![Docker](https://img.shields.io/badge/conteneurs-Docker-2496ED?logo=docker&logoColor=white)

VIGIE est une plateforme pédagogique d'intelligence routière qui réunit un entrepôt de données SQL Server, des flux ETL, un rapport Power BI, des notebooks de Machine Learning et une application web de démonstration. Elle couvre plusieurs périmètres : sécurité routière britannique, accidents de Chicago et trafic autoroutier Metro Interstate.

> **État du dépôt.** Le dépôt contient les scripts, notebooks, artefacts de modèles, sorties agrégées et applications nécessaires à la démonstration. Les fichiers de données brutes ne sont pas versionnés. Une reconstruction intégrale sur une nouvelle machine exige donc de fournir ces données et de reconfigurer plusieurs chemins locaux. Les éléments signalés « à vérifier » ci-dessous ne doivent pas être considérés comme déployés en production.

## 1. Présentation du projet

Le projet transforme des données de mobilité et de sécurité routière en trois formes de valeur complémentaires :

- une chaîne décisionnelle pour consolider et analyser les collisions britanniques ;
- des expérimentations de Machine Learning supervisé et non supervisé ;
- l'application **VIGIE**, qui rend accessibles les indicateurs, visualisations, clusters et prédictions produites par le projet.

Le dépôt conserve également `Power BI for Everyone - Fork.pbix`, un fichier de référence graphique distinct du rapport métier `PowerBI_RoadSafety/TP_RappRoadSafety.pbix`.

## 2. Contexte et problématique

Les données routières sont volumineuses, hétérogènes et réparties entre collisions, véhicules, victimes, contexte routier et séries de trafic. Leur exploitation pose plusieurs problèmes :

- harmoniser les schémas et les types de données ;
- conserver une traçabilité des chargements ;
- construire des indicateurs lisibles pour la décision ;
- identifier des profils récurrents sans cible connue ;
- prédire des classes ou des valeurs numériques avec une évaluation reproductible ;
- exposer les résultats dans une interface commune sans confondre démonstration et service de production.

## 3. Objectifs métier

| Objectif | Réponse apportée dans le dépôt | État |
|---|---|---|
| Suivre les collisions, véhicules et victimes | Data Warehouse, requêtes de contrôle et rapport Power BI | Implémenté ; alimentation complète à vérifier |
| Étudier les facteurs de gravité et les profils | Notebooks de préparation, classification et clustering | Implémenté |
| Estimer des quantités utiles | Notebooks et artefacts de régression | Implémenté |
| Comparer plusieurs territoires ou contextes | UK STATS19, Chicago et Metro Interstate | Implémenté côté ML/VIGIE |
| Centraliser l'exploration et la prédiction | Interface Next.js et API FastAPI | Implémenté en local |
| Publier le rapport Power BI dans VIGIE | Modes public, sécurisé, images ou attente | Configuration présente ; publication à vérifier |
| Industrialiser le déploiement | Dockerfiles et `docker-compose.yml` | Configuration présente ; déploiement de production à vérifier |

## 4. Architecture globale

```mermaid
flowchart LR
    subgraph S[Sources]
        UK[UK STATS19<br/>collisions, véhicules, victimes]
        CHI[Chicago Traffic Crashes 2024]
        MET[Metro Interstate Traffic Volume<br/>2012-2018]
    end

    subgraph BI[Chaîne Business Intelligence]
        SA[SA_RoadSafety<br/>staging SQL Server]
        ETL[SSIS et T-SQL<br/>contrôle, audit, chargement]
        DW[DW_RoadSafety<br/>10 dimensions et 1 fait]
        PBI[Power BI<br/>TP_RappRoadSafety.pbix]
    end

    subgraph DS[Chaîne Machine Learning]
        NOTE[Notebooks<br/>préparation et exploration]
        UNSUP[Clustering<br/>K-Means, DBSCAN, GMM]
        SUP[Supervisé<br/>classification et régression]
        ART[Artefacts versionnés<br/>modèles, cartes, métriques]
    end

    subgraph APP[Application VIGIE]
        PIPE[Pipelines Python<br/>agrégations et registre]
        API[API FastAPI<br/>13 modèles]
        WEB[Site Next.js<br/>exploration et prédiction]
    end

    UK --> SA --> ETL --> DW --> PBI
    UK --> NOTE
    CHI --> NOTE
    MET --> NOTE
    NOTE --> UNSUP --> ART
    NOTE --> SUP --> ART
    ART --> PIPE --> API --> WEB
    ART --> WEB
    PBI -. intégration configurable .-> WEB
```

Les deux chaînes ne partagent pas un stockage opérationnel unique : la partie BI s'appuie sur SQL Server et le fichier PBIX, tandis que VIGIE consomme principalement des fichiers JSON et des artefacts `joblib` déjà générés. L'API VIGIE ne requête pas actuellement le Data Warehouse en direct.

## 5. Sources de données et périmètres

| Source ou périmètre | Période constatée | Volume constaté dans le dépôt | Usage | Disponibilité des données brutes |
|---|---:|---:|---|---|
| UK STATS19 — collisions | 2019-2025 | 722 536 lignes dans `VIGIE/web/public/data/kpis_uk.json` | KPI, cartes, ML | Non versionnées |
| UK STATS19 — victimes | 2019-2025 | 921 563 lignes dans le même artefact | KPI et ML | Non versionnées |
| UK STATS19 — véhicules | 2019-2025 | 1 321 021 lignes dans le même artefact | KPI et ML | Non versionnées |
| Sous-ensemble historique UK | 2021-2025 | 513 801 collisions, somme des années de l'artefact KPI | Documentation et travaux antérieurs | Non versionné comme CSV |
| Modèle embarqué dans le PBIX analysé par VIGIE | 2021-2025 | 500 000 lignes dans `FACT_COLLISION` | Rapport Power BI | PBIX versionné |
| Chicago Traffic Crashes | 2024 | À vérifier depuis la source brute | ML et visualisation VIGIE | Non versionnée |
| Metro Interstate Traffic Volume, I-94 | 2012-2018 | À vérifier depuis la source brute | ML et visualisation VIGIE | Non versionnée |

Ces chiffres décrivent **des périmètres distincts**. Les valeurs 722 536, 513 801 et 500 000 ne sont donc pas interchangeables et ne doivent pas être présentées comme le nombre de lignes d'un même chargement. Les sources britanniques relèvent des données ouvertes DfT/STATS19 ; les mentions de licence et de provenance sont conservées dans les artefacts et configurations VIGIE.

## 6. Méthodologie

```mermaid
flowchart TD
    A[Comprendre le besoin et les sources] --> B[Auditer les schémas, périodes et volumes]
    B --> C[Nettoyer, typer et préparer]
    C --> D[Construire les dimensions et les variables]
    D --> E1[Analyse décisionnelle]
    D --> E2[Apprentissage non supervisé]
    D --> E3[Apprentissage supervisé]
    E1 --> F[Contrôler les KPI]
    E2 --> G[Évaluer les clusters]
    E3 --> H[Évaluer sur un jeu de test]
    F --> I[Restituer dans Power BI et VIGIE]
    G --> I
    H --> I
```

La partie décisionnelle suit une modélisation dimensionnelle en étoile. La partie ML sépare préparation, entraînement et évaluation. Les sorties destinées à VIGIE sont générées par les scripts de `VIGIE/pipelines/`, puis consommées par le site ou l'API. Les graines, cibles, découpages et métriques doivent rester documentés dans chaque notebook ou carte de modèle.

## 7. Data Warehouse et modélisation dimensionnelle

Les scripts créent deux bases :

- `SA_RoadSafety`, zone de staging avec `SA_Collision`, `SA_Vehicle` et `SA_Casualty` ;
- `DW_RoadSafety`, modèle en étoile centré sur `FACT_COLLISION`.

| Table du Data Warehouse | Rôle principal |
|---|---|
| `DIM_TEMPS` | Calendrier, heure, période, week-end et heure de pointe |
| `DIM_CONDITIONS` | Météo, luminosité, surface et danger particulier |
| `DIM_ROAD` | Type et classe de route, limitation de vitesse |
| `DIM_LIEU` | Coordonnées et découpage géographique |
| `DIM_VEHICULE` | Type, catégorie et propulsion du véhicule |
| `DIM_VICTIME` | Profil, rôle et gravité de la victime |
| `DIM_CONDUCTEUR` | Profil du conducteur et motif de trajet |
| `DIM_JONCTION` | Type et contrôle de la jonction |
| `DIM_MANOEUVRE` | Manœuvre, impact, dérapage ou tonneau |
| `DIM_POLICE` | Force de police et contexte de signalement |
| `FACT_COLLISION` | Mesures de collision et clés vers les dix dimensions |

`03_GENERATE_DIM_TEMPS_CALENDAR_SSMS.sql` génère actuellement un calendrier **2018-2030**. La table de faits contient notamment le nombre de véhicules, le nombre de victimes, la gravité, un indicateur KSI, un coût sociétal estimé et un score de point noir.

Limites connues : `04_POPULATE_DIRECT_TSQL.sql` utilise par défaut `@MaxFactRows = 50000`, plusieurs sélections dimensionnelles sont limitées à 10 000 lignes et certaines clés de dimensions sont encore alimentées avec la clé inconnue. Le chargement direct fourni est donc un scénario partiel à paramétrer et contrôler, pas la preuve d'un chargement exhaustif à 513 801 lignes.

## 8. ETL avec SSIS et SQL Server

### Composants

| Élément | Rôle |
|---|---|
| `SQL_Scripts/01_CREATE_DATABASE_SA_RoadSafety.sql` | Crée la staging area et sa procédure de remise à zéro |
| `SQL_Scripts/02_CREATE_DATABASE_DW_RoadSafety.sql` | Crée le Data Warehouse dimensionnel |
| `SQL_Scripts/03_AUDIT_LOGGING_ETL.sql` | Crée le journal et les procédures d'audit ETL |
| `SQL_Scripts/03_GENERATE_DIM_TEMPS_CALENDAR_SSMS.sql` | Peuple la dimension temps |
| `SQL_Scripts/00_INGEST_CSV_TO_SA.ps1` | Charge les CSV dans la staging area via `SqlBulkCopy` |
| `SQL_Scripts/04_POPULATE_DIRECT_TSQL.sql` | Propose un chargement direct SA vers DW |
| `SQL_Scripts/05_VERIFICATION_ET_KPIS_SSMS.sql` | Contrôle les volumes, clés et indicateurs |
| `SSIS_RoadSafety/EL_CSV_SA.dtsx` | Flux CSV vers staging |
| `SSIS_RoadSafety/ETL_SA_DW.dtsx` | Flux staging vers Data Warehouse |
| `SSIS_RoadSafety/ETL_SA_DW_Distrisys.dtsx` | Variante du chargement dimensionnel |

Le projet SSIS cible SQL Server 2022. Les gestionnaires de connexion et les fichiers plats contiennent encore des chemins ou paramètres locaux : ils doivent être adaptés avant exécution. Les packages appliquent aussi des limites de lignes dans plusieurs sources. Le script d'orchestration racine contient des chemins absolus et un chemin `DTExec.exe` propres à une machine ; son exécution directe sur un clone propre n'est pas portable sans correction.

Ordre manuel recommandé : créer les deux bases, installer l'audit, générer la dimension temps, configurer les sources, charger la staging area, charger le Data Warehouse, puis lancer le script de vérification. Le journal d'audit doit être installé avant `00_INGEST_CSV_TO_SA.ps1`, car ce dernier appelle ses procédures stockées.

## 9. Business Intelligence avec Power BI

Le rapport métier se trouve dans `PowerBI_RoadSafety/TP_RappRoadSafety.pbix`. Les quatre pages analytiques documentées sont :

- `Home` : synthèse et KPI ;
- `Collision` : caractéristiques routières et environnementales ;
- `Vehicle` : types de véhicules et motorisations ;
- `Casualty` : profils et gravité des victimes.

L'inspection du package PBIX révèle aussi une page visible nommée `Page 1`, qui reste à qualifier. La configuration VIGIE prévoit en outre une entrée Conducteur dont la correspondance avec le rapport actuel doit être vérifiée. Les pages Power BI Chicago et Metro sont déclarées indisponibles dans l'application.

L'intégration web accepte les modes `public`, `secure`, `images` ou attente. Par défaut, le site affiche le rapport Power BI de l'équipe : chaque visiteur se connecte avec un compte Microsoft autorisé à le consulter. `NEXT_PUBLIC_PBI_REPORT_URL` permet d'afficher un autre rapport.

## 10. Machine Learning

Le dépôt contient 62 notebooks répartis principalement entre :

- `ML/All/` : préparation des données UK et clustering par domaine ;
- `ML/new data/` : préparation, clustering, travaux supervisés et notebooks de laboratoire pour UK, Chicago et Metro ;
- `ML/Supervised/` : structure collaborative par domaine. La partie Driver contient désormais six notebooks déposés par **Rana Miled** ; les autres domaines conservent leurs emplacements réservés. Aucun notebook historique n'a été déplacé.

### Data Understanding

Les notebooks inspectent les schémas, valeurs manquantes, distributions, cardinalités et déséquilibres de classes. Les trois périmètres ne partagent pas la même granularité : collision, véhicule, victime ou observation horaire de trafic.

### Data Preparation

Les notebooks `preparation_*.ipynb` et les notebooks Driver préfixés `01a`, `01b` et `01c` réalisent selon le domaine la sélection, le nettoyage, l'encodage et la constitution des jeux d'analyse. Les CSV intermédiaires sont volontairement exclus de Git ; les notebooks qui y font référence nécessitent donc de rétablir les données localement.

### Feature Engineering

Les variables dérivées observées incluent notamment les indicateurs KSI ou collision grave, jeune conducteur, sortie de chaussée, accident avec blessé, classe de charge du trafic, transformations logarithmiques des caractéristiques d'assurance et mesures de comportement de conduite. La définition exacte de chaque cible reste celle du notebook et de sa carte de modèle.

### Unsupervised Learning

Les domaines UK, Chicago et Metro possèdent des expérimentations de clustering avec **K-Means**, **DBSCAN** et **Gaussian Mixture Models**. Des projections et résumés de clusters sont exportés vers VIGIE. Ces groupes sont exploratoires : ils ne représentent pas automatiquement des catégories métier officielles.

### Supervised Learning

| Domaine | Objectif de classification | Objectif de régression |
|---|---|---|
| Driver | Modèle VIGIE historique : jeune conducteur ; contribution Rana Miled : conduite agressive, occurrence et gravité d'un sinistre | Modèle VIGIE historique : âge du conducteur ; contribution Rana Miled : prime annuelle d'assurance |
| Vehicle | Détecter une sortie de chaussée | Estimer l'âge du véhicule |
| Collision | Détecter une collision grave ou mortelle | Estimer le nombre de victimes |
| Casualty | Détecter une victime KSI | Estimer l'âge de la victime |
| Chicago | Détecter un accident avec blessé | Estimer le nombre total de blessés |
| Metro | Classer la charge de trafic | Estimer le volume de trafic |

Les notebooks historiques restent dans `ML/new data/`. Le dossier `ML/Supervised/` sert de point d'accueil aux contributions organisées par domaine et par type de tâche ; voir `ML/Supervised/README.md` pour l'inventaire détaillé des notebooks Driver.

### Classification

Les tâches binaires UK et Chicago privilégient des métriques adaptées au déséquilibre, notamment PR-AUC et ROC-AUC. Metro est une classification multiclasse évaluée notamment avec le F1 macro. Les artefacts servis utilisent principalement `HistGradientBoostingClassifier` avec pondération ou équilibrage documenté dans les cartes de modèles.

Les nouveaux notebooks Driver comparent KNN, régression logistique, SVM, arbre de décision, Random Forest, AdaBoost et XGBoost. La classification binaire cible `aggressive_driving` et sélectionne Random Forest par F1 moyen en validation croisée groupée. La classification multiclasse cible `insurance_claim_severity` et sélectionne XGBoost par F1 macro. Le notebook de préparation d'assurance construit également la cible binaire `insurance_claim`, mais aucun notebook d'entraînement dédié à cette cible n'est encore présent dans `ML/Supervised/Driver/`.

### Régression

Les régressions de comptage utilisent selon le cas une perte de Poisson. Les autres tâches estiment des âges ou le volume de trafic. Les métriques disponibles incluent MAE et R². Le modèle Vehicle servi par VIGIE est un `RandomForestRegressor`; les autres artefacts principaux utilisent un gradient boosting sur histogrammes.

La contribution Driver estime `annual_insurance_premium_gbp` avec régression linéaire et polynomiale, Ridge, Lasso, ElasticNet, arbre de décision, Random Forest, AdaBoost et XGBoost. ElasticNet est sélectionné sur le R² de validation.

### Évaluation des modèles

Les valeurs suivantes sont lues dans les cartes de modèles versionnées sous `VIGIE/api/artifacts/`. Elles décrivent les jeux de test consignés lors de la génération des artefacts ; elles ne prouvent pas une performance en production.

| Domaine | Tâche | Modèle servi | Résultat de test consigné |
|---|---|---|---:|
| Collision | Classification | HistGradientBoosting | PR-AUC 0,340535 |
| Collision | Régression | HistGradientBoosting, Poisson | MAE 0,400760 ; R² 0,090569 |
| Casualty | Classification | HistGradientBoosting | PR-AUC 0,391489 |
| Casualty | Régression | HistGradientBoosting | MAE 14,059860 ; R² 0,166723 |
| Driver | Classification | HistGradientBoosting | PR-AUC 0,422846 |
| Driver | Régression | HistGradientBoosting | MAE 12,466279 ; R² 0,168043 |
| Vehicle | Classification | HistGradientBoosting | PR-AUC 0,473250 |
| Vehicle | Régression | Random Forest | MAE 3,171352 ; R² 0,447719 |
| Chicago | Classification | HistGradientBoosting | PR-AUC 0,557200 |
| Chicago | Régression | HistGradientBoosting, Poisson | MAE 0,293891 ; R² 0,170019 |
| Metro | Classification | HistGradientBoosting | F1 macro 0,916607 |
| Metro | Régression | HistGradientBoosting | MAE 235,91 ; R² 0,960700 |

Résultats exécutés dans les nouveaux notebooks Driver :

| Tâche Driver | Modèle sélectionné | Métriques disponibles | Résultat consigné |
|---|---|---|---|
| Conduite agressive, binaire | Random Forest | Accuracy, précision, rappel, F1, ROC-AUC, balanced accuracy, validation croisée groupée | F1 CV 0,8148 ; accuracy test 0,8033 ; F1 test 0,7273 ; ROC-AUC test 0,8660 |
| Gravité du sinistre, multiclasse | XGBoost | Accuracy, précision/rappel/F1 macro, ROC-AUC OvR, validation croisée stratifiée | Tableau exécuté : F1 CV 0,7886 ; F1 test 0,7914 ; ROC-AUC test 0,9227 |
| Prime annuelle, régression | ElasticNet | R², MAE, MSE, RMSE, validation croisée | R² validation 0,8245 ; R² test 0,8278 ; MAE 79,36 GBP ; RMSE 102,52 GBP ; R² CV 0,8206 |

La conclusion textuelle du notebook multiclasse affiche des valeurs légèrement différentes de son tableau exécuté (F1 CV 0,7907, F1 test 0,7919 et ROC-AUC 0,9229). Cette divergence doit être réconciliée lors d'une prochaine exécution avant d'utiliser ces résultats comme référence officielle. Les résultats Driver sont des expériences de cours et ne sont pas servis par l'API VIGIE actuelle.

## 11. Application VIGIE

`VIGIE/` rassemble trois couches :

| Couche | Fonctionnement | État |
|---|---|---|
| `pipelines/` | Audit des sources, extraction PBIX/DAX, génération des KPI, cartes 3D, clusters, registre et artefacts | Code et sorties présents ; reconstruction dépendante de sources externes |
| `api/` | API FastAPI qui charge 13 artefacts `joblib`, valide les entrées et sert prédictions, comparaisons, lots, KPI, clusters et copilote | Implémenté localement |
| `web/` | Application Next.js : accueil, exploration UK/Chicago/Metro, prédiction, copilote, méthodologie et équipe | Implémenté localement |

Fonctionnalités constatées :

- registre et fiches de 13 modèles supervisés, dont deux issus des ateliers (collisions par heure au Royaume-Uni en 2024, usager blessé ou indemne en France en 2023) : `python -m pipelines.export_ateliers --sources <dossier des ateliers>` ;
- prédiction par questions en langage courant (`web/src/config/questions.ts`) ;
- formulaires de prédiction unitaire et traitement CSV par lot ;
- comparaison de scénarios ;
- visualisations cartographiques/3D et vues de clusters à partir des fichiers statiques ;
- copilote avec questions guidées en mode démonstration ;
- réponses libres optionnelles via Groq (ou l'API Anthropic) lorsqu'une clé est fournie : la question, l'historique et les résultats d'outils sont alors envoyés à ce service ;
- flux de réponse en Server-Sent Events ;
- intégration Power BI configurable.

Les routes principales de l'API incluent `/health`, `/models`, `/models/{id}`, `/predict/{id}`, `/predict/{id}/compare`, les traitements par lot, les KPI, les clusters et le copilote. L'API s'appuie sur les artefacts committés et non sur une connexion SQL Server temps réel.

Les chemins sources par défaut de `VIGIE/pipelines/config.yaml` sont absolus et propres à la machine d'origine. Ils peuvent être surchargés avec `DATA_DW`, `ML_ALL`, `ML_NEW` et `PBIX`. Sans données brutes externes, l'application peut exploiter les sorties déjà versionnées, mais les pipelines ne sont pas intégralement reproductibles.

## 12. Technologies utilisées

| Domaine | Technologies et outils constatés |
|---|---|
| Base et modélisation | SQL Server 2022, T-SQL, SQL Server Management Studio |
| ETL | SSIS/SSDT, Visual Studio, PowerShell, `SqlBulkCopy`, `DTExec` |
| Business Intelligence | Power BI Desktop, DAX, PBIX/VertiPaq |
| Data Science | Python, Jupyter, pandas, NumPy, SciPy, scikit-learn, imbalanced-learn, Matplotlib, Seaborn, joblib |
| Modèles complémentaires | LightGBM, XGBoost dans l'environnement VIGIE |
| API | FastAPI, Uvicorn, Pydantic, PyYAML, HTTPX, SDK Anthropic |
| Données/pipelines | DuckDB, PyArrow, PBIXRay |
| Front-end | Next.js 15, React 19, TypeScript 5, Tailwind CSS 4, ECharts, Three.js, deck.gl, MapLibre GL |
| Tests et qualité | pytest, Ruff, ESLint, Prettier, Playwright |
| Déploiement | Docker, Docker Compose, Node.js 24 dans les images du projet |
| Versionnement | Git et GitHub |

`VIGIE/pyproject.toml` déclare Python `>=3.11`. Les Dockerfiles et la documentation de lancement utilisent Python 3.14 comme environnement de référence pour les dépendances épinglées et les artefacts actuels.

## 13. Arborescence actualisée

```text
Projet_bi-ml/
├── Docs/                              # Rapports, schéma et documents académiques
├── ML/
│   ├── All/                           # Préparation UK et clustering historique
│   ├── new data/                      # Notebooks ML existants et dépendances
│   └── Supervised/                    # Espace collaboratif supervisé
│       ├── README.md
│       ├── Driver/
│       │   ├── Classification/         # 4 notebooks : préparation et classifications
│       │   └── Regression/             # 2 notebooks : préparation et régression
│       ├── Vehicle/                   # Même couple Classification/Regression
│       ├── Collision/                 # Même couple Classification/Regression
│       ├── Casualty/                  # Même couple Classification/Regression
│       ├── Chicago/                   # Même couple Classification/Regression
│       └── Metro/                     # Même couple Classification/Regression
├── PowerBI_RoadSafety/
│   └── TP_RappRoadSafety.pbix         # Rapport métier principal
├── SQL_Scripts/                       # DDL, ingestion, chargement et contrôles
├── SSIS_RoadSafety/                   # Solution SSDT et packages SSIS
├── VIGIE/
│   ├── api/                           # API, tests, registre et modèles
│   ├── pipelines/                     # Génération des données de restitution
│   ├── web/                           # Application Next.js et tests E2E
│   ├── docker-compose.yml
│   └── pyproject.toml
├── Power BI for Everyone - Fork.pbix  # Référence graphique séparée
├── PROJECT_HISTORY.md                 # Historique du projet BI initial
├── Run_Pipeline_Automation.ps1        # Orchestrateur BI à rendre portable
└── README.md
```

`Docs/` contient actuellement des fichiers DOCX, PDF et PNG. Les anciens chemins Markdown cités dans une version précédente du README n'existent pas dans le dépôt actuel.

## 14. Installation et exécution

### Prérequis communs

- Git avec la prise en charge des chemins longs sous Windows : `git config core.longpaths true` si nécessaire ;
- données sources disponibles localement pour reconstruire le BI, les notebooks ou les pipelines ;
- espace disque suffisant pour les CSV, environnements Python, dépendances Node et fichiers PBIX.

### Chaîne SQL Server, SSIS et Power BI

1. Installer SQL Server 2022, SSMS, Visual Studio avec SSDT/SSIS et Power BI Desktop.
2. Fournir les trois CSV STATS19 attendus et adapter `-DataDir` ou les gestionnaires de connexion SSIS.
3. Exécuter dans SSMS, dans cet ordre :
   1. `SQL_Scripts/01_CREATE_DATABASE_SA_RoadSafety.sql` ;
   2. `SQL_Scripts/02_CREATE_DATABASE_DW_RoadSafety.sql` ;
   3. `SQL_Scripts/03_AUDIT_LOGGING_ETL.sql` ;
   4. `SQL_Scripts/03_GENERATE_DIM_TEMPS_CALENDAR_SSMS.sql`.
4. Charger la staging area avec le script PowerShell paramétré ou `EL_CSV_SA.dtsx`.
5. Charger le Data Warehouse avec un package SSIS ou `04_POPULATE_DIRECT_TSQL.sql`, après avoir contrôlé les limites de lignes.
6. Exécuter `05_VERIFICATION_ET_KPIS_SSMS.sql`.
7. Ouvrir `PowerBI_RoadSafety/TP_RappRoadSafety.pbix` et vérifier les connexions.

Exemple d'ingestion limitée, à adapter :

```powershell
.\SQL_Scripts\00_INGEST_CSV_TO_SA.ps1 `
  -ServerInstance "." `
  -DataDir "C:\chemin\vers\Data 5years" `
  -MaxRows 50000
```

### Notebooks Machine Learning

```powershell
py -3.14 -m venv ML\.venv
ML\.venv\Scripts\python.exe -m pip install -r "ML\new data\requirements.txt"
```

Ouvrir ensuite les notebooks avec VS Code/Jupyter en sélectionnant ce noyau. Restaurer les données aux emplacements attendus ou rendre les chemins configurables avant exécution. Les versions épinglées sont récentes ; si Python 3.14 n'est pas disponible, vérifier leur compatibilité avec la version Python choisie.

### Application VIGIE en local

Depuis `VIGIE/` :

```powershell
py -3.14 -m venv .venv
.venv\Scripts\python.exe -m pip install -r pipelines\requirements.txt
Copy-Item .env.example .env
Set-Location web
npm ci
Set-Location ..
```

Lancer l'API :

```powershell
$env:PYTHONUTF8 = "1"
.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir api --port 8000
```

Puis, dans un autre terminal ouvert à la racine du dépôt :

```powershell
Set-Location VIGIE\web
npm run build
npm run start
```

- site : `http://localhost:3000` ;
- documentation API : `http://localhost:8000/docs`.

Variables principales :

| Variable | Usage |
|---|---|
| `GROQ_API_KEY` | Facultative ; clé Groq du copilote (`VIGIE/.env`). Sans aucune clé : mode démonstration guidée |
| `GROQ_MODEL` | Modèle Groq, `openai/gpt-oss-120b` par défaut |
| `ANTHROPIC_API_KEY` | Facultative ; Claude au lieu de Groq, utilisée seulement sans clé Groq |
| `NEXT_PUBLIC_API_URL` | URL publique de l'API |
| `NEXT_PUBLIC_PBI_MODE` | `public`, `secure`, `images` ou `attente` ; vide = `secure` |
| `NEXT_PUBLIC_PBI_REPORT_URL` | Autre rapport Power BI ; vide = rapport de l'équipe |
| `DATA_DW`, `ML_ALL`, `ML_NEW`, `PBIX` | Surcharge des chemins sources des pipelines |

Les variables `NEXT_PUBLIC_*` sont intégrées lors du build : reconstruire le front-end après modification.

### Tests disponibles

```powershell
# Depuis VIGIE/
.venv\Scripts\python.exe -m pytest pipelines api
.venv\Scripts\python.exe -m ruff check pipelines api

# Depuis VIGIE/web/
npm run lint
npm run typecheck
npx playwright test
```

Ces commandes documentent les contrôles prévus ; leur réussite sur toute nouvelle machine dépend de l'installation complète des prérequis.

## 15. Déploiement avec Docker

Depuis `VIGIE/` :

```powershell
Copy-Item .env.example .env
docker compose up --build
```

Compose construit deux services : `api` sur le port 8000 et `web` sur le port 3000. Le dossier `web/public/data` est monté en lecture seule dans l'API. Le service web attend la réussite du contrôle de santé de l'API.

Points à vérifier avant un déploiement réel : secrets, CORS, URL publique de l'API, intégration Power BI, persistance/actualisation des artefacts, observabilité, terminaison TLS et compatibilité des modèles sérialisés. La présence des Dockerfiles ne constitue pas une preuve de déploiement de production.

## 16. Guide de contribution

1. Synchroniser sa branche sans écraser les travaux locaux d'autres contributeurs.
2. Créer une branche dédiée et limiter chaque contribution à un périmètre clair.
3. Pour le supervisé, déposer le notebook dans `ML/Supervised/<Domaine>/<Classification|Regression>/` et suivre `ML/Supervised/README.md`.
4. Utiliser des chemins relatifs ou configurables ; ne jamais versionner de données personnelles, clés, `.env`, CSV bruts ou artefacts volumineux non validés.
5. Documenter la cible, les variables, le découpage d'entraînement/test, les traitements, la graine et les métriques.
6. Exécuter les contrôles adaptés à la zone modifiée.
7. Mettre à jour la documentation et le tableau de suivi.
8. Ajouter explicitement les fichiers concernés, par exemple `git add README.md ML/Supervised/...` ; éviter `git add .` dans ce dépôt qui contient des PBIX et de nombreux artefacts.

Ne pas écraser les notebooks ou PBIX d'un autre contributeur. Les résultats de notebooks doivent rester lisibles et exempts de secrets ou de chemins personnels lorsque cela est possible.

## 17. Équipe du projet

Les noms ne sont pas encore renseignés dans `VIGIE/web/src/config/team.ts`. La documentation identifie toutefois **Rana Miled** comme responsable de la partie Driver ; les autres responsabilités restent à compléter.

| Périmètre configuré | Responsable | Contributions prévues dans l'application |
|---|---|---|
| Collision UK | À compléter | Carte UK, Power BI Home/Collision, modèles Collision |
| Driver | Rana Miled | Notebooks supervisés Driver et modèle Driver historique de VIGIE |
| Véhicule UK | À compléter | Power BI Vehicle et modèles Vehicle |
| Victimes UK | À compléter | Power BI Casualty, modèles Casualty |
| Chicago | À compléter | Carte Chicago, modèles Chicago |
| Metro Interstate | À compléter | Carte Metro, modèles Metro |

---

Pour toute conclusion chiffrée, vérifier le périmètre, la période et l'artefact source : le dépôt juxtapose volontairement plusieurs jeux de données et plusieurs états de préparation.
