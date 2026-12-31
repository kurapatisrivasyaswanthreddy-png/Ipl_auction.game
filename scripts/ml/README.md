# AI ranking

Ten models each predict how many runs per match a player adds next season with bat and ball,
compared with an average IPL player (a wicket counts as 6 runs). They are trained on what was
known about a player before a season and how that season went. The app averages the ten.

A team's rating is 85% playing XI and 15% bench. The bench share is measured: in IPL seasons
since 2018, players outside a team's eleven most used faced or bowled about 15% of its balls.

    pip install numpy scipy scikit-learn
    python build_features.py <folder with json/ Cricsheet IPL matches>   # writes data.pkl
    python ensemble.py                                                   # tests the ten player models
    python match_models.py                                               # match-winner test
    python export.py ../../src/data/generated/players.json ../../src/data/generated/ml-impact.json

Every test season is predicted only from earlier seasons.

- **Players:** on 2023-2026 every model beat the app's old ratings (rank correlation, regular
  players). Average of ten: batting 0.28 vs 0.23, bowling 0.32 vs 0.03.
- **Match winners:** no model beat a coin toss reliably, so the app does not show win chances.

Match data: Cricsheet (cricsheet.org), ODC-BY 1.0. `data.pkl` is not committed.
