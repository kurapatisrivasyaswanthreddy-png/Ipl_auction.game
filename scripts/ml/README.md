# AI ranking

Ten models each predict how many runs per match a player adds next season with bat and ball,
compared with an average IPL player (a wicket counts as 6 runs). They are trained on what was
known about a player before a season and how that season went. The app averages the ten.

Ten more models predict how much of the season a player will play. Runs added are multiplied by
that share, so a star who hardly plays any more counts for little.

A team's rating is 85% playing XI and 15% bench. The bench share is measured: in IPL seasons
since 2018, players outside a team's eleven most used faced or bowled about 15% of its balls.

    pip install numpy scipy scikit-learn
    python build_features.py <folder with json/ Cricsheet IPL matches>   # writes data.pkl
    python build_ball_values.py <same folder>                            # writes balls.pkl
    python ensemble.py                                                   # tests the ten player models
    python season_test.py                                                # effect of playing time
    python match_models.py                                               # match-winner test
    python export.py ../../src/data/generated/players.json ../../src/data/generated/ml-impact.json
    python past_players.py <same folder> <player_meta.csv> ../../src/data/generated

The last step adds everyone outside the current pool. They have no next season to predict, so they get
the models' average prediction over the seasons they played.

Every test season is predicted only from earlier seasons.

- **Players:** on 2023-2026 every model beat the app's old ratings (rank correlation, regular
  players). Average of ten: batting 0.28 vs 0.23, bowling 0.32 vs 0.03.
- **Playing time:** rank correlation 0.69. Using it improved whole-season predictions in both test
  periods; on 2023-2026 batting went from 0.24 to 0.29 and bowling from 0.31 to 0.35.
- **Tried and not used:** valuing each ball by the change in expected score (so death overs and
  early wickets are judged fairly). It did not reliably beat the simpler models, and was worse for bowling.
- **Match winners:** no model beat a coin toss reliably, so the app does not show win chances.

Match data: Cricsheet (cricsheet.org), ODC-BY 1.0. `data.pkl` is not committed.
