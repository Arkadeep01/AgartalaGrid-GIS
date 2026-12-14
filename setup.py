from setuptools import find_packages, setup

setup(
    name="agartala_h3_access",
    version="0.1.0",
    description="H3 hexagonal spatial accessibility and walkability analysis for Agartala",
    author="Arkadeep Baidya",
    packages=find_packages(),
    python_requires=">=3.10",
    install_requires=[
        "geopandas>=1.0.0",
        "shapely>=2.0.0",
        "pyproj>=3.6.0",
        "osmnx>=2.0.0",
        "networkx>=3.2.0",
        "duckdb>=1.1.0",
        "pyarrow>=17.0.0",
        "h3>=4.0.0",
        "scikit-learn>=1.5.0",
        "pandas>=2.2.0",
        "numpy>=2.0.0",
    ],
)