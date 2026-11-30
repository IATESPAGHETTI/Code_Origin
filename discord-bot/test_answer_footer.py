"""The footer under a Discord answer: who answered, or which guardrail stopped the question."""
import answer_footer as af


def test_refused_by_g2_says_no_model_ran_and_suggests_a_rewording():
    f = af.footer({"refused": True, "refusal_type": "insufficient_history"}, {"provider": "deepseek"})
    assert "G2" in f and "before any model ran" in f and "no model answered" in f and "spending limits" in f
    assert "DeepSeek" not in f  # nothing was sent to it


def test_other_refusals_name_their_guardrail():
    assert "G1" in af.footer({"refused": True, "refusal_type": "off_topic"})
    assert "G10" in af.footer({"refused": True, "refusal_type": "unsafe_request"})
    assert "a guardrail" in af.footer({"refused": True, "refusal_type": "something_new"})


def test_answer_names_provider_repo_and_tokens():
    f = af.footer({"refused": False, "repo_used": "me__repo", "tokens": {"in": 1476, "out": 180}}, {"provider": "deepseek"})
    assert f == "answered by DeepSeek (API) · repo: me__repo · 1476 tokens in / 180 out"


def test_local_provider_and_unreachable_router():
    assert "a local model" in af.footer({"refused": False, "tokens": {"in": 5, "out": 5}}, {"provider": "local"})
    assert af.footer({"refused": False, "repo_used": "r"}, None) == "answered · repo: r"
    assert af.provider_label({}) is None
