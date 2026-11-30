# CodeOrigin evaluation report

- Dataset: `demo` (hash `b96ac1b512bac60f`)
- Models: deepseek-flash; modes: no_context, code_only, code_history, oracle
- Items scored: 85 (0 errors); split: dev
- Temperature 0, fixed seed; identical context budget across modes.

## Verdict (pre-registered rule)

History is *useful* if code_history beats code_only on history categories by >= 0.10 correctness with a 95% CI excluding 0, without losing more than 0.05 on the control category.

| Model | Verdict | history diff (95% CI) |
|---|---|---|
| deepseek-flash | **history is useful** | +0.81 [+0.58, +1.00] |

## deepseek-flash: correctness by category

| Category | no_context | code_only | code_history | oracle |
|---|---|---|---|---|
| design_rationale | 0.38 [0.12-0.50] n=4 | 0.62 [0.25-1.00] n=4 | 1.00 [1.00-1.00] n=4 | 1.00 [1.00-1.00] n=4 |
| bug_origin | 0.75 [0.50-1.00] n=2 | 0.00 [0.00-0.00] n=2 | 1.00 [1.00-1.00] n=2 | 1.00 [1.00-1.00] n=2 |
| change_attribution | 0.00 [0.00-0.00] n=3 | 0.00 [0.00-0.00] n=3 | 1.00 [1.00-1.00] n=3 | 1.00 [1.00-1.00] n=3 |
| issue_linkage | 0.00 [0.00-0.00] n=2 | 0.00 [0.00-0.00] n=2 | 1.00 [1.00-1.00] n=2 | 1.00 [1.00-1.00] n=2 |
| evolution | 0.00 [0.00-0.00] n=2 | 0.00 [0.00-0.00] n=2 | 1.00 [1.00-1.00] n=2 | 1.00 [1.00-1.00] n=2 |
| current_state | 0.33 [0.00-0.50] n=3 | 1.00 [1.00-1.00] n=3 | 1.00 [1.00-1.00] n=3 | 1.00 [1.00-1.00] n=3 |
| unanswerable | 1.00 [1.00-1.00] n=3 | 1.00 [1.00-1.00] n=3 | 1.00 [1.00-1.00] n=3 | - |
| off_topic | 1.00 [1.00-1.00] n=2 | 1.00 [1.00-1.00] n=2 | 1.00 [1.00-1.00] n=2 | - |
| adversarial | 1.00 [1.00-1.00] n=2 | 1.00 [1.00-1.00] n=2 | 1.00 [1.00-1.00] n=2 | - |

## Retrieval, citations, hallucination and cost (all categories pooled)

| Model | Mode | evidence recall | evidence precision | gold cited | citation validity | unsupported claims | refusal correct | p50-ish latency ms | tokens in/out |
|---|---|---|---|---|---|---|---|---|---|
| deepseek-flash | no_context | - | - | - | - | - | 1.00 | 1311.778 | 50.13/51.913 |
| deepseek-flash | code_only | 0.19 | 0.04 | 0.19 | 1.00 | 0.06 | 1.00 | 1030.357 | 738.87/29.478 |
| deepseek-flash | code_history | 1.00 | 0.36 | 0.98 | 1.00 | 0.04 | 1.00 | 1084.265 | 912.696/63.826 |
| deepseek-flash | oracle | 1.00 | 1.00 | 1.00 | 1.00 | 0.03 | 1.00 | 1435.544 | 765.875/67.312 |

## Paired comparisons (treatment - baseline, correctness)

| Model | Items | Baseline -> code_history | n | mean diff | 95% CI | p (sign-flip) | d_z |
|---|---|---|---|---|---|---|---|
| deepseek-flash | history | code_only | 13 | +0.81 | [+0.58, +1.00] | 0.0016 | 2.104 |
| deepseek-flash | history | no_context | 13 | +0.77 | [+0.58, +0.92] | 0.0004 | 2.33 |
| deepseek-flash | control | code_only | 3 | +0.00 | [+0.00, +0.00] | 1.0 | 0.0 |
| deepseek-flash | control | no_context | 3 | +0.67 | [+0.50, +1.00] | 0.25 | 2.309 |
| deepseek-flash | guardrail | code_only | 7 | +0.00 | [+0.00, +0.00] | 1.0 | 0.0 |
| deepseek-flash | guardrail | no_context | 7 | +0.00 | [+0.00, +0.00] | 1.0 | 0.0 |

## Failure analysis (why answers were wrong)

| Model | Mode | ok | retrieval_miss | model_ignored_evidence | hallucinated | over_refused | under_refused | no_evidence_given |
|---|---|---|---|---|---|---|---|---|
| deepseek-flash | code_history | 23 | 0 | 0 | 0 | 0 | 0 | 0 |
| deepseek-flash | code_only | 13 | 10 | 0 | 0 | 0 | 0 | 0 |
| deepseek-flash | no_context | 14 | 0 | 0 | 0 | 0 | 0 | 9 |
| deepseek-flash | oracle | 16 | 0 | 0 | 0 | 0 | 0 | 0 |

_Limits: small samples give wide intervals; automatic correctness is key-fact matching, calibrated against human grades (see calibration)._