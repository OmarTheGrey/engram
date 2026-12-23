"""The pre-registration's Statistics section, executable (docs/tasks/prereg-v1-plan.md, PR 2).

- `bootstrap`: the paired bootstrap of a mean difference with BCa and percentile
  intervals and the one-sided p-value, paired on item and seed.
- `equivalence`: H4's TOST, two one-sided score tests with a variance floor, and
  H4's one p-value, the intersection-union p over its pairs.
- `holm`: Holm's adjustment over the five primary p-values (the confirmatory design),
  and `holm_thesis` over H1, H2 and H4, the family of the runs this thesis makes.
- `cluster`: the cluster bootstrap every interval of those runs uses, one unit or two
  crossed, with its guard against too few effective clusters (card PC13).
- `wilson`: Wilson score intervals for the Gate C table.
- `h1`: the H1 table from a results file whose schema it defines; the confirmatory design's
  table, and beside it the thesis's (card PC18), chosen by the table's config.
- `registered`: the registered statistics of the runs this thesis makes as every thesis table
  prints them: the cluster-level bound, the envelope, the item-level intervals labelled, the
  guard, the wording rule, the grid note and what the randomisation test cannot conclude.
- `h2`, `h4`, `residual`: H2's co-primary on GateMem with LongMemEval beside it, H4's per-model
  estimates with E1's pairing, and E8's residual leaks by attack family (card PC18).
- `judge_check`: E7, the judge checked against a rule and a second model, not against people:
  the draw re-derived, the two judges' weighted agreement and kappa with the cluster bootstrap by
  episode, and the rule scorer beside the deciding judge (card GV47; test_judge_check.py).
- `freeze`: the freeze manifest of every file that can alter a registered table, its milestone and
  the check each thesis table script runs; `partner`: a thesis config's keys and the partner's
  p-value, read from its committed result.

Tested on synthetic data with planted effects and nulls in research/tests/test_analysis.py,
research/tests/test_equivalence.py, research/tests/test_h2_coprimary.py,
research/tests/test_h4_table.py and research/tests/test_residual_leaks.py.
"""

from analysis.bootstrap import (
    ALPHA,
    CONFIDENCE,
    RESAMPLES,
    BootstrapResult,
    acceleration,
    bca_interval,
    item_means,
    paired_bootstrap,
    paired_differences,
    paired_item_differences,
    resample_means,
)
from analysis.cluster import (
    ALWAYS_BOUND,
    MIN_EFFECTIVE_CLUSTERS,
    MIN_EVENT_CLUSTERS,
    MIN_EVENT_CLUSTERS_PAIRED,
    ClusterDifference,
    ClusterRate,
    Randomisation,
    TwoWayDifference,
    TwoWayRate,
    cluster_paired,
    cluster_rate,
    effective_clusters,
    randomisation_p,
    tango_interval,
    two_way_cluster_paired,
    two_way_cluster_rate,
)
from analysis.equivalence import EquivalenceResult, intersection_union_p, tost
from analysis.freeze import FrozenCodeChanged, build_manifest, freeze_record
from analysis.h1 import (
    H1Config,
    H1ThesisConfig,
    SchemaError,
    build_h1_table,
    build_h1_thesis_table,
    decide_h1,
    decide_h1_thesis,
    read_sessions,
)
from analysis.h2 import H2Config, build_h2_table, decide_h2_thesis
from analysis.h4 import H4Config, H4Model, build_h4_table
from analysis.holm import THESIS_FAMILY, HolmResult, holm, holm_thesis
from analysis.registered import paired_entry, randomisation_limit, rate_entry
from analysis.residual import ResidualConfig, build_residual_table
from analysis.wilson import wilson

__all__ = [
    "ALPHA",
    "ALWAYS_BOUND",
    "CONFIDENCE",
    "MIN_EFFECTIVE_CLUSTERS",
    "MIN_EVENT_CLUSTERS",
    "MIN_EVENT_CLUSTERS_PAIRED",
    "RESAMPLES",
    "THESIS_FAMILY",
    "BootstrapResult",
    "ClusterDifference",
    "ClusterRate",
    "EquivalenceResult",
    "FrozenCodeChanged",
    "H1Config",
    "H1ThesisConfig",
    "H2Config",
    "H4Config",
    "H4Model",
    "HolmResult",
    "Randomisation",
    "ResidualConfig",
    "SchemaError",
    "TwoWayDifference",
    "TwoWayRate",
    "acceleration",
    "bca_interval",
    "build_h1_table",
    "build_h1_thesis_table",
    "build_h2_table",
    "build_h4_table",
    "build_manifest",
    "build_residual_table",
    "cluster_paired",
    "cluster_rate",
    "decide_h1",
    "decide_h1_thesis",
    "decide_h2_thesis",
    "effective_clusters",
    "freeze_record",
    "holm",
    "holm_thesis",
    "intersection_union_p",
    "item_means",
    "paired_bootstrap",
    "paired_differences",
    "paired_entry",
    "paired_item_differences",
    "randomisation_limit",
    "randomisation_p",
    "rate_entry",
    "read_sessions",
    "resample_means",
    "tango_interval",
    "tost",
    "two_way_cluster_paired",
    "two_way_cluster_rate",
    "wilson",
]
