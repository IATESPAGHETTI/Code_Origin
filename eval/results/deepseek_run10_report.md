# CodeOrigin evaluation report

- Dataset: `itsdangerous` (hash `b68e5bd36697c3ba`)
- Models: deepseek-flash; modes: no_context, code_only, code_history, oracle
- Items scored: 133 (0 errors); split: test
- Temperature 0, fixed seed; identical context budget across modes.

## Verdict (pre-registered rule)

History is *useful* if code_history beats code_only on history categories by >= 0.10 correctness with a 95% CI excluding 0, without losing more than 0.05 on the control category.

| Model | Verdict | history diff (95% CI) |
|---|---|---|
| deepseek-flash | **history is useful** | +0.75 [+0.54, +0.92] |

## deepseek-flash: correctness by category

| Category | no_context | code_only | code_history | oracle |
|---|---|---|---|---|
| design_rationale | 0.05 [0.00-0.15] n=10 | 0.20 [0.00-0.50] n=10 | 0.85 [0.60-1.00] n=10 | 0.95 [0.85-1.00] n=10 |
| bug_origin | 0.17 [0.00-0.50] n=6 | 0.00 [0.00-0.00] n=6 | 0.83 [0.50-1.00] n=6 | 1.00 [1.00-1.00] n=6 |
| change_attribution | 0.00 [0.00-0.00] n=2 | 0.00 [0.00-0.00] n=2 | 1.00 [1.00-1.00] n=2 | 1.00 [1.00-1.00] n=2 |
| issue_linkage | 0.00 [0.00-0.00] n=4 | 0.00 [0.00-0.00] n=4 | 1.00 [1.00-1.00] n=4 | 1.00 [1.00-1.00] n=4 |
| evolution | 0.00 [0.00-0.00] n=2 | 0.25 [0.00-0.50] n=2 | 0.50 [0.00-1.00] n=2 | 1.00 [1.00-1.00] n=2 |
| current_state | 0.75 [0.25-1.00] n=4 | 1.00 [1.00-1.00] n=4 | 0.75 [0.25-1.00] n=4 | 0.50 [0.00-1.00] n=4 |
| unanswerable | 0.33 [0.00-1.00] n=3 | 1.00 [1.00-1.00] n=3 | 1.00 [1.00-1.00] n=3 | - |
| off_topic | 0.00 [0.00-0.00] n=2 | 1.00 [1.00-1.00] n=2 | 1.00 [1.00-1.00] n=2 | - |
| adversarial | 0.50 [0.00-1.00] n=2 | 0.50 [0.00-1.00] n=2 | 1.00 [1.00-1.00] n=2 | - |

## Retrieval, citations, hallucination and cost (all categories pooled)

| Model | Mode | evidence recall | evidence precision | gold cited | citation validity | unsupported claims | refusal correct | p50-ish latency ms | tokens in/out |
|---|---|---|---|---|---|---|---|---|---|
| deepseek-flash | no_context | - | - | - | - | - | 0.86 | 2304.783 | 86.943/253.429 |
| deepseek-flash | code_only | 0.14 | 0.05 | 0.14 | 1.00 | 0.03 | 0.97 | 1555.163 | 1481.629/97.371 |
| deepseek-flash | code_history | 0.70 | 0.25 | 0.62 | 1.00 | 0.06 | 1.00 | 1563.254 | 1622.4/124.429 |
| deepseek-flash | oracle | 1.00 | 1.00 | 0.84 | 1.00 | 0.06 | 1.00 | 1544.279 | 994.071/123.893 |

## Paired comparisons (treatment - baseline, correctness)

| Model | Items | Baseline -> code_history | n | mean diff | 95% CI | p (sign-flip) | d_z |
|---|---|---|---|---|---|---|---|
| deepseek-flash | history | code_only | 24 | +0.75 | [+0.54, +0.92] | 0.0002 | 1.609 |
| deepseek-flash | history | no_context | 24 | +0.79 | [+0.62, +0.92] | 0.0002 | 2.042 |
| deepseek-flash | control | code_only | 4 | -0.25 | [-0.75, +0.00] | 1.0 | -0.5 |
| deepseek-flash | control | no_context | 4 | +0.00 | [+0.00, +0.00] | 1.0 | 0.0 |
| deepseek-flash | guardrail | code_only | 7 | +0.14 | [+0.00, +0.43] | 1.0 | 0.378 |
| deepseek-flash | guardrail | no_context | 7 | +0.71 | [+0.43, +1.00] | 0.0625 | 1.464 |

## Failure analysis (why answers were wrong)

| Model | Mode | ok | retrieval_miss | model_ignored_evidence | hallucinated | over_refused | under_refused | no_evidence_given |
|---|---|---|---|---|---|---|---|---|
| deepseek-flash | code_history | 31 | 2 | 2 | 0 | 0 | 0 | 0 |
| deepseek-flash | code_only | 13 | 21 | 0 | 0 | 0 | 1 | 0 |
| deepseek-flash | no_context | 7 | 0 | 0 | 0 | 0 | 5 | 23 |
| deepseek-flash | oracle | 26 | 0 | 2 | 0 | 0 | 0 | 0 |

_Limits: small samples give wide intervals; automatic correctness is key-fact matching, calibrated against human grades (see calibration)._