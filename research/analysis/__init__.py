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
- `h1`: the H1 table from a results file whose schema it defines.

Tested on synthetic data with planted effects and nulls in research/tests/test_analysis.py
and research/tests/test_equivalence.py.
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
from analysis.h1 import H1Config, SchemaError, build_h1_table, decide_h1, read_sessions
from analysis.holm import THESIS_FAMILY, HolmResult, holm, holm_thesis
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
    "H1Config",
    "HolmResult",
    "Randomisation",
    "SchemaError",
    "TwoWayDifference",
    "TwoWayRate",
    "acceleration",
    "bca_interval",
    "build_h1_table",
    "cluster_paired",
    "cluster_rate",
    "decide_h1",
    "effective_clusters",
    "holm",
    "holm_thesis",
    "intersection_union_p",
    "item_means",
    "paired_bootstrap",
    "paired_differences",
    "paired_item_differences",
    "randomisation_p",
    "read_sessions",
    "resample_means",
    "tango_interval",
    "tost",
    "two_way_cluster_paired",
    "two_way_cluster_rate",
    "wilson",
]
