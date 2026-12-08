"""Elo ability/difficulty with guess correction (05-architecture §5.1).

P = c + (1-c) * sigmoid(theta - b)      c = 1/options (AX: 0.5)
theta += w * K(n; a=0.8, beta=0.06, floor=0.10) * (r - P)
b     -= w * K(m; a=0.4, beta=0.02, floor=0.02) * (r - P)      K(n) = max(floor, a / (1 + beta*n))
w = 1.0 sound-only first try | 0.5 sound-only retest | 0 hint steps
"""
from __future__ import annotations

import math
from dataclasses import dataclass

THETA_K = (0.8, 0.06, 0.10)
B_K = (0.4, 0.02, 0.02)
DIFFICULTY_B0 = {1: -1.5, 2: -0.5, 3: 0.5, 4: 1.5, 5: 2.5}
STEP_WEIGHT = {"SOUND": 1.0, "RETEST": 0.5}


def sigmoid(x: float) -> float:
    if x >= 0:
        return 1.0 / (1.0 + math.exp(-x))
    e = math.exp(x)
    return e / (1.0 + e)


def k_factor(n: int, a: float, beta: float, floor: float) -> float:
    return max(floor, a / (1.0 + beta * n))


def guess_rate(task: str, n_options: int) -> float:
    if task == "ax":
        return 0.5
    return 1.0 / max(1, n_options)


def predict(theta: float, b: float, c: float) -> float:
    return c + (1.0 - c) * sigmoid(theta - b)


def step_weight(step: str) -> float:
    return STEP_WEIGHT.get(step, 0.0)


@dataclass(frozen=True)
class EloUpdate:
    p: float
    theta: float
    n: int
    b: float
    m: int


def update(theta: float, n: int, b: float, m: int, r: float, w: float, c: float, update_b: bool = True) -> EloUpdate:
    """One response. ``update_b`` is False for transfer-check items (they never move b)."""
    p = predict(theta, b, c)
    if w <= 0:
        return EloUpdate(p=p, theta=theta, n=n, b=b, m=m)
    err = r - p
    new_theta = theta + w * k_factor(n, *THETA_K) * err
    if update_b:
        return EloUpdate(p=p, theta=new_theta, n=n + 1, b=b - w * k_factor(m, *B_K) * err, m=m + 1)
    return EloUpdate(p=p, theta=new_theta, n=n + 1, b=b, m=m)


def theta0(band_theta: float, same_task_thetas: list[float]) -> float:
    """Start = 0.5 * band value + 0.5 * mean of the learner's other skills for the same task."""
    if not same_task_thetas:
        return band_theta
    return 0.5 * band_theta + 0.5 * (sum(same_task_thetas) / len(same_task_thetas))


def b0(difficulty: int) -> float:
    return DIFFICULTY_B0[max(1, min(5, int(difficulty)))]
