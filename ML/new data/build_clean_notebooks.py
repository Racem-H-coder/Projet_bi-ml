# -*- coding: utf-8 -*-
"""
Script de génération des 6 notebooks de clustering simplifiés
Conformes aux TP universitaires (Lab 1 K-Means & CAH, Lab 2 DBSCAN, Lab 3 GMM)
Avec visualisations complètes de TOUTES les variables (ACP 2D, Pairplot, Subplots, Heatmap de profils)
"""
import nbformat as nbf
import os

def create_nb(cells_data, output_path):
    nb = nbf.v4.new_notebook()
    nb['cells'] = []
    for c_type, content in cells_data:
        if c_type == 'markdown':
            nb['cells'].append(nbf.v4.new_markdown_cell(content))
        elif c_type == 'code':
            nb['cells'].append(nbf.v4.new_code_cell(content))
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    with open(output_path, 'w', encoding='utf-8') as f:
        nbf.write(nb, f)
    print(f'Généré avec succès : {output_path}')

# ==============================================================================
# 1. CHICAGO - K-MEANS (Structure Lab 1 avec toutes les variables)
# ==============================================================================
chicago_kmeans = [
    ('markdown', """# Workshop - Clustering K-Means : Chicago Traffic Crashes (2024)

Ce notebook applique l'algorithme de clustering **K-Means** sur les accidents de la circulation à Chicago, en suivant rigoureusement la démarche pédagogique du **Lab 1**.

### Objectifs :
1. Charger et explorer les données d'accidents
2. Sélectionner les caractéristiques numériques contextuelles
3. Mettre à l'échelle les variables avec `StandardScaler`
4. Visualiser les distributions (Boxplot) et corrélations (Heatmap)
5. Déterminer le nombre optimal de clusters $k$ (Méthode du coude et KneeLocator)
6. Entraîner le modèle K-Means final et analyser les centroïdes
7. **Visualiser TOUTES les variables** :
   - Projection globale sur le plan factoriel ACP 2D (PC1 vs PC2)
   - Pairplot multi-variables (Lab 1)
   - Grille de sous-graphiques des croisements clés
   - Heatmap et tableau des profils moyens de chaque cluster
8. Analyser la table croisée avec les conséquences réelles (accidents avec/sans blessé)
9. Visualiser le dendrogramme de classification hiérarchique (CAH)"""),

    ('code', """# 1. Import des bibliothèques nécessaires
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
import seaborn as sns

from sklearn.preprocessing import StandardScaler
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from kneed import KneeLocator
import scipy.cluster.hierarchy as hac

%matplotlib inline"""),

    ('markdown', """## 2. Chargement et Exploration des Données"""),

    ('code', """# Chargement des données préparées (compatible exécution depuis racine ou sous-dossier)
import os
file_path = '../data_after_preparation/chicago_ml_ready.csv' if os.path.exists('../data_after_preparation/chicago_ml_ready.csv') else 'data_after_preparation/chicago_ml_ready.csv'
df = pd.read_csv(file_path)

# Échantillon représentatif de 5 000 lignes pour une exécution fluide et interactive
data = df.sample(n=5000, random_state=42).reset_index(drop=True)
data.head(5)"""),

    ('code', """# Dimensions et caractéristiques
print("Dimensions de l'échantillon :", data.shape)
print("Colonnes disponibles :", data.columns.tolist())
data.describe()"""),

    ('markdown', """## 3. Sélection des Variables et Séparation"""),

    ('code', """# Sélection des variables numériques représentatives du contexte de l'accident
features = ['posted_speed_limit', 'num_units', 'hour', 'weekday', 'month']
data_WithoutLabels = data[features]

# Variable cible (étiquette) pour évaluer a posteriori les profils
data_Labels = data['target_classification'].fillna(0).map({0.0: 'Sans blessé', 1.0: 'Avec blessé'})

print("Aperçu des variables de clustering :")
data_WithoutLabels.head()"""),

    ('markdown', """## 4. Normalisation (StandardScaler)"""),

    ('code', """# Centrage et réduction des variables
sc = StandardScaler()
Z = sc.fit_transform(data_WithoutLabels)
print("Données normalisées Z (5 premières lignes) :\\n", Z[:5])"""),

    ('markdown', """## 5. Visualisations Exploratoires Initiales"""),

    ('code', """# Boxplot des variables standardisées (Lab 1)
sns.set(style='whitegrid')
plt.figure(figsize=(10, 5))
sns.boxplot(data=Z)
plt.xticks(ticks=range(len(features)), labels=features)
plt.title("Boxplot des variables normalisées")
plt.show()"""),

    ('code', """# Matrice de corrélation de Pearson et Heatmap
correlations = data_WithoutLabels.corr()
plt.figure(figsize=(8, 6))
sns.heatmap(correlations, annot=True, cmap="Blues", fmt=".2f")
plt.title("Matrice de Corrélation entre les variables")
plt.show()"""),

    ('markdown', """## 6. Recherche du Nombre Optimal de Clusters $k$ (Méthode du Coude)"""),

    ('code', """# Calcul de l'inertie intra-cluster pour k variant de 2 à 9
inertias = []
for i in range(2, 10):
    kmeans = KMeans(n_clusters=i, init='random', n_init=5, random_state=42).fit(Z)
    inertias.append(kmeans.inertia_)

plt.figure(figsize=(8, 6))
plt.plot(range(2, 10), inertias, 'bx-')
plt.xlabel('Nombre de clusters k')
plt.ylabel('Inertie intra-classe')
plt.title('Méthode du Coude (Elbow Method)')
plt.grid(True)
plt.show()"""),

    ('code', """# Détection automatique du coude avec KneeLocator
k = KneeLocator(range(2, 10), inertias, curve="convex", direction="decreasing")
optimal_k = k.elbow if k.elbow is not None else 6
print("Nombre optimal de clusters identifié par KneeLocator :", optimal_k)

k.plot_knee()
plt.title("Détection automatique du coude")
plt.show()"""),

    ('markdown', """## 7. Entraînement du Modèle K-Means Final et Centroïdes"""),

    ('code', """# Entraînement final avec k optimal
model = KMeans(n_clusters=optimal_k, init='random', n_init=10, random_state=42).fit(Z)
data['KMeans_cluster'] = model.labels_

# Coordonnées des centroïdes dans l'espace normalisé
print("Centres des clusters :")
display(pd.DataFrame(model.cluster_centers_, columns=features))"""),

    ('markdown', """## 8. Visualisations Complètes de TOUTES les Variables des Clusters"""),

    ('code', """# 1. Projection globale de TOUTES les variables par ACP (PCA 2D)
pca = PCA(n_components=2)
Z_pca = pca.fit_transform(Z)
pca_centers = pca.transform(model.cluster_centers_)

plt.figure(figsize=(10, 6))
scatter = plt.scatter(Z_pca[:, 0], Z_pca[:, 1], c=model.labels_, cmap='viridis', alpha=0.5, s=30)
plt.scatter(pca_centers[:, 0], pca_centers[:, 1], c='red', marker='h', s=180, edgecolors='black', label='Centroïdes (synthèse de toutes les variables)')
plt.xlabel(f'Composante Principale 1 ({pca.explained_variance_ratio_[0]*100:.1f} % variance)')
plt.ylabel(f'Composante Principale 2 ({pca.explained_variance_ratio_[1]*100:.1f} % variance)')
plt.title(f'Projection globale des clusters sur TOUTES les variables (ACP 2D - k={optimal_k})')
plt.legend()
plt.colorbar(scatter, label='Cluster K-Means')
plt.grid(True, linestyle='--', alpha=0.5)
plt.show()"""),

    ('code', """# 2. Grille de sous-graphiques multi-variables (croisements de toutes les variables)
fig, axes = plt.subplots(2, 2, figsize=(14, 10))

# Vitesse vs Unités
axes[0, 0].scatter(data['posted_speed_limit'], data['num_units'], c=model.labels_, cmap='viridis', alpha=0.4, s=25)
axes[0, 0].set_xlabel("Limitation de vitesse (normalisée)")
axes[0, 0].set_ylabel("Nombre d'unités impliquées")
axes[0, 0].set_title("1. Vitesse autorisée vs Nombre de véhicules")

# Heure vs Vitesse
axes[0, 1].scatter(data['hour'], data['posted_speed_limit'], c=model.labels_, cmap='viridis', alpha=0.4, s=25)
axes[0, 1].set_xlabel("Heure de l'accident (0 - 23h)")
axes[0, 1].set_ylabel("Limitation de vitesse")
axes[0, 1].set_title("2. Heure de l'accident vs Vitesse")

# Jour vs Heure
axes[1, 0].scatter(data['weekday'], data['hour'], c=model.labels_, cmap='viridis', alpha=0.4, s=25)
axes[1, 0].set_xlabel("Jour de la semaine (0=Dimanche, 6=Samedi)")
axes[1, 0].set_ylabel("Heure de l'accident")
axes[1, 0].set_title("3. Jour de semaine vs Heure")

# Mois vs Heure
axes[1, 1].scatter(data['month'], data['hour'], c=model.labels_, cmap='viridis', alpha=0.4, s=25)
axes[1, 1].set_xlabel("Mois de l'accident (1 - 12)")
axes[1, 1].set_ylabel("Heure de l'accident")
axes[1, 1].set_title("4. Mois vs Heure")

plt.suptitle("Croisements des variables d'accidents de Chicago selon les clusters", fontsize=15, y=0.99)
plt.tight_layout()
plt.show()"""),

    ('code', """# 3. Pairplot complet de TOUTES les variables (Lab 1 cellule 21)
sample_pair = data[features + ['KMeans_cluster']].sample(n=800, random_state=42)
sns.pairplot(sample_pair, hue='KMeans_cluster', palette='viridis', corner=True, plot_kws={'alpha': 0.6, 's': 20})
plt.suptitle('Pairplot complet de TOUTES les variables de Chicago par Cluster', y=1.02)
plt.show()"""),

    ('code', """# 4. Profils moyens complets de TOUTES les variables par cluster
cluster_profiles = data.groupby('KMeans_cluster')[features].mean()
cluster_counts = data['KMeans_cluster'].value_counts().sort_index()
cluster_profiles['Nombre_lignes'] = cluster_counts

print("--- Profils moyens de chaque cluster sur TOUTES les variables ---")
display(cluster_profiles)

# Heatmap des profils moyens normalisés
plt.figure(figsize=(10, 4))
sns.heatmap(cluster_profiles[features].apply(lambda x: (x - x.mean()) / x.std()), annot=True, cmap="coolwarm", fmt=".2f")
plt.title("Heatmap comparative des profils de clusters sur TOUTES les variables")
plt.xlabel("Variables")
plt.ylabel("Cluster K-Means")
plt.show()"""),

    ('markdown', """## 9. Table Croisée Métier (Validation a posteriori)"""),

    ('code', """# Tableau croisé entre les clusters obtenus et la présence effective de blessés
cross = pd.crosstab(data_Labels, data['KMeans_cluster'], rownames=['Réalité'], colnames=['Cluster KMeans'])
print("Tableau croisé :")
display(cross)"""),

    ('markdown', """## 10. Classification Ascendante Hiérarchique (CAH / Dendrogramme)"""),

    ('code', """# Dendrogramme sur sous-échantillon (Lab 1)
plt.figure(figsize=(10, 6))
ward_data = hac.linkage(Z[:300], method='ward', metric='euclidean')
plt.title('Dendrogramme de Classification Hiérarchique (Méthode de Ward)')
hac.dendrogram(ward_data, truncate_mode='lastp', p=20)
plt.xlabel('Index ou taille du groupe')
plt.ylabel('Distance euclidienne')
plt.show()""")
]

# ==============================================================================
# 2. METRO - K-MEANS (Structure Lab 1 avec toutes les variables)
# ==============================================================================
metro_kmeans = [
    ('markdown', """# Workshop - Clustering K-Means : Metro I-94 Traffic Volume

Ce notebook applique l'algorithme de clustering **K-Means** sur les relevés de trafic horaire de l'autoroute I-94, en suivant rigoureusement la démarche pédagogique du **Lab 1**.

### Objectifs :
1. Charger et explorer les données de trafic et météo
2. Sélectionner l'ensemble des caractéristiques temporelles et météorologiques
3. Normaliser les données avec `StandardScaler`
4. Visualiser les distributions (Boxplot) et corrélations (Heatmap)
5. Déterminer le nombre optimal de clusters $k$ (Méthode du coude et KneeLocator)
6. Entraîner le modèle K-Means final et analyser les centroïdes
7. **Visualiser TOUTES les variables du dataset** :
   - Projection globale sur le plan factoriel ACP 2D (PC1 vs PC2)
   - Pairplot multi-variables complet (Lab 1)
   - Grille de sous-graphiques multi-axes (Heure, Température, Pluie, Nuages, Jour)
   - Tableau et Heatmap des profils moyens complets
   - Boxplots comparatifs de toutes les variables par cluster
8. Analyser la correspondance avec la charge réelle de trafic (Faible, Moyen, Élevé)
9. Visualiser le dendrogramme de classification hiérarchique (CAH)"""),

    ('code', """# 1. Import des bibliothèques nécessaires
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
import seaborn as sns

from sklearn.preprocessing import StandardScaler
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from kneed import KneeLocator
import scipy.cluster.hierarchy as hac

%matplotlib inline"""),

    ('markdown', """## 2. Chargement et Exploration des Données"""),

    ('code', """# Chargement des données préparées
import os
file_path = '../data_after_preparation/metro_ml_ready.csv' if os.path.exists('../data_after_preparation/metro_ml_ready.csv') else 'data_after_preparation/metro_ml_ready.csv'
df = pd.read_csv(file_path)

# Échantillon de 5 000 lignes pour une exécution fluide et interactive
data = df.sample(n=5000, random_state=42).reset_index(drop=True)
data.head(5)"""),

    ('code', """# Dimensions et exploration
print("Dimensions de l'échantillon :", data.shape)
print("Colonnes disponibles :", data.columns.tolist())
data.describe()"""),

    ('markdown', """## 3. Sélection des Variables et Séparation"""),

    ('code', """# Sélection de l'ensemble des variables numériques de météo et d'horaire
features = ['temp_c', 'rain_log1p', 'clouds_all', 'hour', 'weekday', 'month']
data_WithoutLabels = data[features]

# Variable cible (étiquette de charge de trafic) pour évaluation métier
data_Labels = data['target_classification'].map({0: 'Trafic Faible', 1: 'Trafic Moyen', 2: 'Trafic Élevé'})

print("Aperçu des variables de clustering :")
data_WithoutLabels.head()"""),

    ('markdown', """## 4. Normalisation (StandardScaler)"""),

    ('code', """# Standardisation des données
sc = StandardScaler()
Z = sc.fit_transform(data_WithoutLabels)
print("Données normalisées Z (5 premières lignes) :\\n", Z[:5])"""),

    ('markdown', """## 5. Visualisations Exploratoires Initiales"""),

    ('code', """# Boxplot des variables normalisées (Lab 1)
sns.set(style='whitegrid')
plt.figure(figsize=(10, 5))
sns.boxplot(data=Z)
plt.xticks(ticks=range(len(features)), labels=features)
plt.title("Boxplot des variables de trafic normalisées")
plt.show()"""),

    ('code', """# Matrice de corrélation de Pearson et Heatmap
correlations = data_WithoutLabels.corr()
plt.figure(figsize=(8, 6))
sns.heatmap(correlations, annot=True, cmap="Blues", fmt=".2f")
plt.title("Matrice de Corrélation entre les variables de trafic")
plt.show()"""),

    ('markdown', """## 6. Recherche du Nombre Optimal de Clusters $k$ (Méthode du Coude)"""),

    ('code', """# Calcul de l'inertie intra-cluster pour k variant de 2 à 9
inertias = []
for i in range(2, 10):
    kmeans = KMeans(n_clusters=i, init='random', n_init=5, random_state=42).fit(Z)
    inertias.append(kmeans.inertia_)

plt.figure(figsize=(8, 6))
plt.plot(range(2, 10), inertias, 'bx-')
plt.xlabel('Nombre de clusters k')
plt.ylabel('Inertie intra-classe')
plt.title('Méthode du Coude (Elbow Method) - Metro')
plt.grid(True)
plt.show()"""),

    ('code', """# Localisation automatique du coude via KneeLocator
k = KneeLocator(range(2, 10), inertias, curve="convex", direction="decreasing")
optimal_k = k.elbow if k.elbow is not None else 5
print("Nombre optimal de clusters identifié par KneeLocator :", optimal_k)

k.plot_knee()
plt.title("Détection automatique du coude optimal")
plt.show()"""),

    ('markdown', """## 7. Entraînement du Modèle K-Means Final et Centroïdes"""),

    ('code', """# Entraînement final avec le k optimal
model = KMeans(n_clusters=optimal_k, init='random', n_init=10, random_state=42).fit(Z)
data['KMeans_cluster'] = model.labels_

# Coordonnées des centroïdes dans l'espace des 6 variables
print("Centres des clusters :")
display(pd.DataFrame(model.cluster_centers_, columns=features))"""),

    ('markdown', """## 8. Visualisations Complètes de TOUTES les Variables du Dataset Metro"""),

    ('code', """# 1. Projection globale de TOUTES les variables par ACP (PCA 2D)
pca = PCA(n_components=2)
Z_pca = pca.fit_transform(Z)
pca_centers = pca.transform(model.cluster_centers_)

plt.figure(figsize=(10, 6))
scatter = plt.scatter(Z_pca[:, 0], Z_pca[:, 1], c=model.labels_, cmap='viridis', alpha=0.5, s=30)
plt.scatter(pca_centers[:, 0], pca_centers[:, 1], c='red', marker='h', s=180, edgecolors='black', label='Centroïdes (synthèse de toutes les variables)')
plt.xlabel(f'Composante Principale 1 ({pca.explained_variance_ratio_[0]*100:.1f} % variance)')
plt.ylabel(f'Composante Principale 2 ({pca.explained_variance_ratio_[1]*100:.1f} % variance)')
plt.title(f'Projection globale des clusters sur TOUTES les variables (Plan factoriel ACP - k={optimal_k})')
plt.legend()
plt.colorbar(scatter, label='Cluster K-Means')
plt.grid(True, linestyle='--', alpha=0.5)
plt.show()"""),

    ('code', """# 2. Grille de sous-graphiques multi-variables (croisements de toutes les variables)
fig, axes = plt.subplots(2, 2, figsize=(14, 10))

# 1. Heure vs Température
axes[0, 0].scatter(data['hour'], data['temp_c'], c=model.labels_, cmap='viridis', alpha=0.4, s=20)
axes[0, 0].set_xlabel('Heure de la journée (0 - 23h)')
axes[0, 0].set_ylabel('Température (°C)')
axes[0, 0].set_title('1. Heure vs Température')

# 2. Heure vs Pluie
axes[0, 1].scatter(data['hour'], data['rain_log1p'], c=model.labels_, cmap='viridis', alpha=0.4, s=20)
axes[0, 1].set_xlabel('Heure de la journée (0 - 23h)')
axes[0, 1].set_ylabel('Précipitations (log1p pluie)')
axes[0, 1].set_title('2. Heure vs Précipitations')

# 3. Jour de semaine vs Heure
axes[1, 0].scatter(data['weekday'], data['hour'], c=model.labels_, cmap='viridis', alpha=0.4, s=20)
axes[1, 0].set_xlabel('Jour de la semaine (0=Lundi, 6=Dimanche)')
axes[1, 0].set_ylabel('Heure de la journée')
axes[1, 0].set_title('3. Jour de semaine vs Heure')

# 4. Température vs Nébulosité
axes[1, 1].scatter(data['temp_c'], data['clouds_all'], c=model.labels_, cmap='viridis', alpha=0.4, s=20)
axes[1, 1].set_xlabel('Température (°C)')
axes[1, 1].set_ylabel('Couverture nuageuse (%)')
axes[1, 1].set_title('4. Température vs Nuages')

plt.suptitle('Croisements des variables du dataset Metro selon les clusters', fontsize=15, y=0.99)
plt.tight_layout()
plt.show()"""),

    ('code', """# 3. Pairplot complet de TOUTES les variables (comme dans Lab 1 cellule 21)
sample_pair = data[features + ['KMeans_cluster']].sample(n=800, random_state=42)
sns.pairplot(sample_pair, hue='KMeans_cluster', palette='viridis', corner=True, plot_kws={'alpha': 0.6, 's': 20})
plt.suptitle('Pairplot complet de TOUTES les variables de Metro par Cluster (Lab 1)', y=1.02)
plt.show()"""),

    ('code', """# 4. Profils moyens de TOUTES les variables par cluster (Tableau + Heatmap)
cluster_profiles = data.groupby('KMeans_cluster')[features].mean()
cluster_counts = data['KMeans_cluster'].value_counts().sort_index()
cluster_profiles['Nombre_lignes'] = cluster_counts

print("--- Profils moyens de chaque cluster sur TOUTES les variables ---")
display(cluster_profiles)

# Heatmap des profils moyens normalisés pour visualiser d'un coup d'œil toutes les variables
plt.figure(figsize=(10, 4))
sns.heatmap(cluster_profiles[features].apply(lambda x: (x - x.mean()) / x.std()), annot=True, cmap="coolwarm", fmt=".2f")
plt.title("Heatmap comparative des profils de clusters sur TOUTES les variables")
plt.xlabel("Variables")
plt.ylabel("Cluster K-Means")
plt.show()"""),

    ('code', """# 5. Boxplots comparatifs de TOUTES les variables selon les clusters
fig, axes = plt.subplots(2, 3, figsize=(15, 8))
for i, feat in enumerate(features):
    ax = axes[i // 3, i % 3]
    sns.boxplot(x='KMeans_cluster', y=feat, data=data, palette='viridis', ax=ax, hue='KMeans_cluster', legend=False)
    ax.set_title(f'Distribution de {feat} par Cluster')
    ax.set_xlabel('Cluster K-Means')
plt.suptitle('Boxplots de TOUTES les variables par Cluster K-Means', fontsize=14)
plt.tight_layout()
plt.show()"""),

    ('markdown', """## 9. Table Croisée (Interprétation Métier de la Charge)"""),

    ('code', """# Tableau croisé entre les clusters obtenus et la charge réelle de trafic
cross = pd.crosstab(data_Labels, data['KMeans_cluster'], rownames=['Charge Réelle'], colnames=['Cluster KMeans'])
print("Tableau croisé :")
display(cross)"""),

    ('markdown', """## 10. Classification Ascendante Hiérarchique (CAH / Dendrogramme)"""),

    ('code', """# Dendrogramme sur sous-échantillon (démarche Lab 1)
plt.figure(figsize=(10, 6))
ward_data = hac.linkage(Z[:300], method='ward', metric='euclidean')
plt.title('Dendrogramme de Classification Hiérarchique (Méthode de Ward) - Metro')
hac.dendrogram(ward_data, truncate_mode='lastp', p=20)
plt.xlabel('Index ou taille du groupe')
plt.ylabel('Distance euclidienne')
plt.show()""")
]

# ==============================================================================
# 3. METRO - DBSCAN (Structure Lab 2 avec toutes les variables)
# ==============================================================================
metro_dbscan = [
    ('markdown', """# Workshop - Clustering DBSCAN : Metro I-94 Traffic Volume

Ce notebook applique l'algorithme **DBSCAN** sur les données de trafic horaire de l'autoroute I-94 selon la structure exacte du **Lab 2**.

### Objectifs :
1. Charger les données et préparer l'ensemble des variables numériques
2. Normaliser avec `StandardScaler`
3. Déterminer Epsilon via le graphe des $k$-plus proches voisins ($k$-NN distance)
4. Entraîner DBSCAN et identifier les régimes denses ainsi que le bruit (-1)
5. **Visualiser TOUTES les variables du dataset** :
   - Projection globale ACP 2D (PC1 vs PC2) isolant le bruit (-1)
   - Grille de sous-graphiques multi-axes (Heure, Température, Pluie, Nuages)
   - Tableau des profils de chaque groupe de densité
6. Analyser la correspondance avec la charge réelle de circulation"""),

    ('code', """# 1. Import des bibliothèques nécessaires
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
import seaborn as sns

from sklearn.preprocessing import StandardScaler
from sklearn.cluster import DBSCAN
from sklearn.decomposition import PCA
from sklearn.neighbors import NearestNeighbors

%matplotlib inline"""),

    ('markdown', """## 2. Chargement et Préparation des Données"""),

    ('code', """# Chargement des données
import os
file_path = '../data_after_preparation/metro_ml_ready.csv' if os.path.exists('../data_after_preparation/metro_ml_ready.csv') else 'data_after_preparation/metro_ml_ready.csv'
df = pd.read_csv(file_path)

# Échantillon de 5 000 lignes
data = df.sample(n=5000, random_state=42).reset_index(drop=True)
data.head(5)"""),

    ('code', """# Sélection des variables numériques
features = ['temp_c', 'rain_log1p', 'clouds_all', 'hour', 'weekday', 'month']
data_WithoutLabels = data[features]
data_Labels = data['target_classification'].map({0: 'Trafic Faible', 1: 'Trafic Moyen', 2: 'Trafic Élevé'})

# Standardisation
sc = StandardScaler()
Z = sc.fit_transform(data_WithoutLabels)
print("Dimensions de la matrice Z :", Z.shape)"""),

    ('markdown', """## 3. Détermination d'Epsilon via le Graphe des $k$-NN Distances"""),

    ('code', """# Estimation d'Epsilon (Lab 2)
min_samples = 2 * len(features)
neighbors = NearestNeighbors(n_neighbors=min_samples)
neighbors_fit = neighbors.fit(Z)
distances, indices = neighbors_fit.kneighbors(Z)

distances = np.sort(distances[:, -1])
plt.figure(figsize=(8, 5))
plt.plot(distances)
plt.title(f'Graphe k-NN Distance (k={min_samples}) pour estimer Epsilon')
plt.xlabel('Points triés par distance croissante')
plt.ylabel('Distance au k-ième plus proche voisin')
plt.grid(True)
plt.show()"""),

    ('markdown', """## 4. Entraînement de DBSCAN et Détection du Bruit"""),

    ('code', """# Entraînement de DBSCAN
eps_val = float(np.percentile(distances, 85))
dbscan = DBSCAN(eps=eps_val, min_samples=min_samples)
dbscan.fit(Z)

# Ajout des labels
data['DBSCAN_labels'] = dbscan.labels_
print("Répartition des clusters DBSCAN (-1 = Bruit / Conditions atypiques) :")
print(data['DBSCAN_labels'].value_counts())"""),

    ('markdown', """## 5. Visualisations Complètes de TOUTES les Variables"""),

    ('code', """# 1. Projection globale de TOUTES les variables par ACP (PCA 2D)
pca = PCA(n_components=2)
Z_pca = pca.fit_transform(Z)

plt.figure(figsize=(10, 6))
scatter = plt.scatter(Z_pca[:, 0], Z_pca[:, 1], c=data['DBSCAN_labels'], cmap='rainbow', alpha=0.6, s=25)
plt.xlabel(f'Composante Principale 1 ({pca.explained_variance_ratio_[0]*100:.1f} % variance)')
plt.ylabel(f'Composante Principale 2 ({pca.explained_variance_ratio_[1]*100:.1f} % variance)')
plt.title('Projection globale DBSCAN sur TOUTES les variables (Points gris = Bruit -1)')
plt.colorbar(scatter, label='Cluster ID')
plt.grid(True, linestyle='--', alpha=0.5)
plt.show()"""),

    ('code', """# 2. Grille multi-axes de TOUTES les variables (Heure, Température, Pluie, Nuages)
fig, axes = plt.subplots(2, 2, figsize=(14, 10))

axes[0, 0].scatter(data['hour'], data['temp_c'], c=data['DBSCAN_labels'], cmap='rainbow', alpha=0.4, s=20)
axes[0, 0].set_xlabel('Heure de la journée')
axes[0, 0].set_ylabel('Température (°C)')
axes[0, 0].set_title('1. Heure vs Température')

axes[0, 1].scatter(data['hour'], data['rain_log1p'], c=data['DBSCAN_labels'], cmap='rainbow', alpha=0.4, s=20)
axes[0, 1].set_xlabel('Heure de la journée')
axes[0, 1].set_ylabel('Pluie (log1p)')
axes[0, 1].set_title('2. Heure vs Précipitations')

axes[1, 0].scatter(data['weekday'], data['hour'], c=data['DBSCAN_labels'], cmap='rainbow', alpha=0.4, s=20)
axes[1, 0].set_xlabel('Jour de la semaine')
axes[1, 0].set_ylabel('Heure')
axes[1, 0].set_title('3. Jour vs Heure')

axes[1, 1].scatter(data['temp_c'], data['clouds_all'], c=data['DBSCAN_labels'], cmap='rainbow', alpha=0.4, s=20)
axes[1, 1].set_xlabel('Température (°C)')
axes[1, 1].set_ylabel('Nuages (%)')
axes[1, 1].set_title('4. Température vs Nuages')

plt.suptitle('DBSCAN : Cartographie sur toutes les variables du dataset Metro', fontsize=15, y=0.99)
plt.tight_layout()
plt.show()"""),

    ('markdown', """## 6. Table Croisée Métier"""),

    ('code', """# Tableau croisé DBSCAN vs Charge de trafic
cross_db = pd.crosstab(data_Labels, data['DBSCAN_labels'], rownames=['Charge Réelle'], colnames=['Cluster DBSCAN'])
print("Tableau croisé DBSCAN :")
display(cross_db)""")
]

# ==============================================================================
# 4. METRO - GMM (Structure Lab 3 avec toutes les variables)
# ==============================================================================
metro_gmm = [
    ('markdown', """# Workshop - Clustering GMM : Metro I-94 Traffic Volume

Ce notebook applique l'algorithme des **Modèles de Mélanges Gaussiens (GMM)** sur le trafic horaire de l'autoroute I-94 selon la structure exacte du **Lab 3**.

### Objectifs :
1. Charger les données et préparer les variables météo et temporelles
2. Standardiser les variables avec `StandardScaler`
3. Sélectionner $k$ optimal par les critères BIC et AIC
4. Ajuster le modèle `GaussianMixture`
5. **Visualiser TOUTES les variables du dataset** :
   - Projection globale par ACP 2D (PC1 vs PC2) selon les lois normales
   - Grille multi-axes des composantes gaussiennes
   - Tableau des paramètres complets (moyennes et covariances)
6. Analyser la correspondance avec la charge réelle de trafic"""),

    ('code', """# 1. Import des bibliothèques nécessaires
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
import seaborn as sns

from sklearn.preprocessing import StandardScaler
from sklearn.mixture import GaussianMixture
from sklearn.decomposition import PCA

%matplotlib inline"""),

    ('markdown', """## 2. Chargement et Préparation des Données"""),

    ('code', """# Chargement des données
import os
file_path = '../data_after_preparation/metro_ml_ready.csv' if os.path.exists('../data_after_preparation/metro_ml_ready.csv') else 'data_after_preparation/metro_ml_ready.csv'
df = pd.read_csv(file_path)

# Échantillon de 5 000 lignes
data = df.sample(n=5000, random_state=42).reset_index(drop=True)
data.head(5)"""),

    ('code', """# Sélection des variables numériques
features = ['temp_c', 'rain_log1p', 'clouds_all', 'hour', 'weekday', 'month']
data_WithoutLabels = data[features]
data_Labels = data['target_classification'].map({0: 'Trafic Faible', 1: 'Trafic Moyen', 2: 'Trafic Élevé'})

# Standardisation
sc = StandardScaler()
Z = sc.fit_transform(data_WithoutLabels)
print("Données normalisées Z :\\n", Z[:5])"""),

    ('markdown', """## 3. Critères d'Information BIC et AIC pour le Choix de $k$"""),

    ('code', """# Recherche de k optimal par BIC et AIC
n_components_range = range(2, 8)
bics = []
aics = []

for n in n_components_range:
    gmm_temp = GaussianMixture(n_components=n, random_state=42).fit(Z)
    bics.append(gmm_temp.bic(Z))
    aics.append(gmm_temp.aic(Z))

plt.figure(figsize=(8, 5))
plt.plot(n_components_range, bics, 'o-', label='BIC')
plt.plot(n_components_range, aics, 's--', label='AIC')
plt.xlabel('Nombre de composantes gaussiennes (k)')
plt.ylabel('Score (plus bas = meilleur)')
plt.title('Sélection de n_components par BIC / AIC - Metro')
plt.legend()
plt.grid(True)
plt.show()"""),

    ('markdown', """## 4. Entraînement du Modèle GMM"""),

    ('code', """# Entraînement avec k=3 composantes
optimal_k = 3
gmm = GaussianMixture(n_components=optimal_k, random_state=42)
gmm.fit(Z)

# Prédictions
labels = gmm.predict(Z)
frame = pd.DataFrame(Z, columns=features)
frame['cluster'] = labels
data['GMM_cluster'] = labels

frame.head()"""),

    ('markdown', """## 5. Visualisations Complètes de TOUTES les Variables"""),

    ('code', """# 1. Projection globale de TOUTES les variables par ACP (PCA 2D)
pca = PCA(n_components=2)
Z_pca = pca.fit_transform(Z)

color = ['blue', 'green', 'red', 'cyan', 'purple']
plt.figure(figsize=(10, 6))
for k in range(optimal_k):
    sub = Z_pca[labels == k]
    plt.scatter(sub[:, 0], sub[:, 1], c=color[k % len(color)], label=f'Composante GMM {k}', alpha=0.5, s=30)

plt.xlabel(f'Composante Principale 1 ({pca.explained_variance_ratio_[0]*100:.1f} % variance)')
plt.ylabel(f'Composante Principale 2 ({pca.explained_variance_ratio_[1]*100:.1f} % variance)')
plt.title(f'Projection globale GMM sur TOUTES les variables (Plan factoriel ACP - k={optimal_k})')
plt.legend()
plt.grid(True, linestyle='--', alpha=0.5)
plt.show()"""),

    ('code', """# 2. Grille multi-axes de TOUTES les variables
fig, axes = plt.subplots(2, 2, figsize=(14, 10))

for k in range(optimal_k):
    sub = data[data['GMM_cluster'] == k]
    axes[0, 0].scatter(sub['hour'], sub['temp_c'], c=color[k % len(color)], label=f'Cluster {k}', alpha=0.4, s=20)
    axes[0, 1].scatter(sub['hour'], sub['rain_log1p'], c=color[k % len(color)], label=f'Cluster {k}', alpha=0.4, s=20)
    axes[1, 0].scatter(sub['weekday'], sub['hour'], c=color[k % len(color)], label=f'Cluster {k}', alpha=0.4, s=20)
    axes[1, 1].scatter(sub['temp_c'], sub['clouds_all'], c=color[k % len(color)], label=f'Cluster {k}', alpha=0.4, s=20)

axes[0, 0].set_xlabel('Heure')
axes[0, 0].set_ylabel('Température (°C)')
axes[0, 0].set_title('1. Heure vs Température')
axes[0, 0].legend()

axes[0, 1].set_xlabel('Heure')
axes[0, 1].set_ylabel('Pluie (log1p)')
axes[0, 1].set_title('2. Heure vs Précipitations')

axes[1, 0].set_xlabel('Jour de la semaine')
axes[1, 0].set_ylabel('Heure')
axes[1, 0].set_title('3. Jour vs Heure')

axes[1, 1].set_xlabel('Température (°C)')
axes[1, 1].set_ylabel('Nuages (%)')
axes[1, 1].set_title('4. Température vs Nuages')

plt.suptitle('GMM : Croisements de toutes les variables du dataset Metro', fontsize=15, y=0.99)
plt.tight_layout()
plt.show()"""),

    ('markdown', """## 6. Analyse des Paramètres Gaussiens (Moyennes & Covariances)"""),

    ('code', """# Affichage des moyennes et des covariances des lois normales (Lab 3)
print("=== GMM Means (Moyennes standardisées Z - Lab 3) ===")
display(pd.DataFrame(gmm.means_, columns=features))

print("\\n=== GMM Covariances ===")
print(gmm.covariances_)

def summarize_metro_clusters(df, cluster_col):
    rows = []
    weekday_names = {0:'Lundi', 1:'Mardi', 2:'Mercredi', 3:'Jeudi', 4:'Vendredi', 5:'Samedi', 6:'Dimanche'}
    month_names = {1:'Janv', 2:'Févr', 3:'Mars', 4:'Avril', 5:'Mai', 6:'Juin', 7:'Juil', 8:'Août', 9:'Sept', 10:'Oct', 11:'Nov', 12:'Déc'}
    for c in sorted(df[cluster_col].unique()):
        sub = df[df[cluster_col] == c]
        top_main = sub['weather_main'].value_counts()
        main_str = f"{top_main.index[0]} ({top_main.iloc[0]*100/len(sub):.0f}%)" if len(top_main) else "N/A"
        top_desc = sub['weather_description'].value_counts()
        desc_str = f"{top_desc.index[0]} ({top_desc.iloc[0]*100/len(sub):.0f}%)" if len(top_desc) else "N/A"
        w_val = int(round(sub['weekday'].mean()))
        m_val = int(round(sub['month'].mean()))
        c_label = f"Cluster {c}" if c >= 0 else "Bruit / Atypique (-1)"
        rows.append({
            'Cluster': c_label,
            'Effectif': len(sub),
            '% Total': f"{len(sub)*100/len(df):.1f}%",
            'temp (°C)': round(sub['temp_c_real'].mean() if 'temp_c_real' in sub else sub['temp_c'].mean(), 2),
            'temp (K)': round(sub['temp_k'].mean() if 'temp_k' in sub else (sub['temp_c'].mean() + 273.15), 2),
            'rain_1h (mm)': round(sub['rain_1h'].mean(), 3),
            'snow_1h (mm)': round(sub['snow_1h'].mean(), 4),
            'clouds_all (%)': round(sub['clouds_all_real'].mean() if 'clouds_all_real' in sub else sub['clouds_all'].mean(), 1),
            'weather_main': main_str,
            'weather_description': desc_str,
            'hour': f"{sub['hour'].mean():.1f}h",
            'weekday': f"{sub['weekday'].mean():.1f} ({weekday_names.get(w_val, '')})",
            'month': f"{sub['month'].mean():.1f} ({month_names.get(m_val, '')})",
            'Trafic moyen (véh/h)': int(round(sub['target_regression'].mean())) if 'target_regression' in sub else 'N/A'
        })
    return pd.DataFrame(rows)

print("\\n=== Profils Moyens Réels de TOUTES les Variables par Cluster GMM (temp, rain_1h, snow_1h, clouds, météo, horaire) ===")
display(summarize_metro_clusters(data, 'GMM_cluster'))"""),

    ('markdown', """## 7. Table Croisée Métier"""),

    ('code', """# Table croisée avec la charge de trafic
cross_gmm = pd.crosstab(data_Labels, data['GMM_cluster'], rownames=['Charge Réelle'], colnames=['Cluster GMM'])
print("Tableau croisé GMM :")
display(cross_gmm)""")
]

# Write notebooks
create_nb(chicago_kmeans, 'chicago/cluster/clustering_kmeans_chicago.ipynb')
create_nb(metro_kmeans, 'metro/cluster/clustering_kmeans_metro.ipynb')
create_nb(metro_dbscan, 'metro/cluster/clustering_dbscan_metro.ipynb')
create_nb(metro_gmm, 'metro/cluster/clustering_gmm_metro.ipynb')

print("\nNotebooks régénérés avec succès avec l'ensemble des visualisations !")
