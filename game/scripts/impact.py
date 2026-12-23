"""Calibrate normal impulses for the rook's hammer against a shield.

Run with Python 3.12, numpy and physika==0.2.1.  The two free rigid bodies
represent the striking head with the effective mass of the hammer, and the
shield with part of the bracing fighter's mass.  A sphere against a box gives
a single centred contact.  This local 25 ms test deliberately excludes arm
constraints, gravity and tangential loading.  The game supplies the hand
response and subsequent flight.  The inputs are synthetic, not sensor data.
"""
import json
from importlib.metadata import version
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import physika as pk

ROOT = Path(__file__).resolve().parents[1]
MASS, TARGET = 2.7, 18.0
RADIUS, GAP = .125, .030
SHIELD = (.060, .72, 1.34)
# All first contacts are within 15 ms. Stop at 25 ms so even the fastest
# shield centre stays in the original 60 mm plate bounds. Longer runs flag
# 'outside' after its centre drifts by 30 mm, well after separation.
RATE, FRAMES, ITERATIONS = 2000, 51, 24
STEPS = (8, 16)
SPEEDS = dict(rest=0., light=2.08, medium=4.58, heavy=10.)
MATERIAL = dict(friction=.61, restitution=.15, linear_damping=0., angular_damping=0.)
# Maximum centre travel per coarse substep is 0.625 mm vs a 60 mm plate.
LIMITS = dict(rest_drift_m=1e-6, penetration_m=.001, balance_Ns=.002,
              convergence_Ns=.003, onset_s=.0005, centre_delta_m=.001)


def check(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def slopes(x):
    """Least-squares velocities from a free interval, both bodies in XYZ."""
    t = np.arange(len(x)) / RATE
    t -= t.mean()
    return np.tensordot(t, x - x.mean(axis=0), axes=(0, 0)) / (t @ t)


def measure(speed, steps):
    scene = pk.Scene(fps=RATE, gravity=(0., 0., 0.), substeps=steps, iterations=ITERATIONS)
    material = pk.Material(**MATERIAL)
    scene.sphere("head", RADIUS, position=(-GAP-RADIUS, 0., 0.),
                 velocity=(speed, 0., 0.), mass=MASS, material=material)
    scene.box("shield", SHIELD, position=(SHIELD[0]/2, 0., 0.), mass=TARGET, material=material)
    with TemporaryDirectory() as tmp:
        result = scene.bake(Path(tmp)/"impact.vsim", frames=FRAMES, threads=1)
        report = result.inspect()["report"]
        flags = {k: report[k] for k in ("outside", "fast", "capped", "warnings",
                                        "surface_recoveries", "cancelled")}
        check(report["ok"] and not any(flags.values()), f"Solver diagnostics: {flags}")
        check(report["steps_per_frame"] == steps, "Unexpected solver rate")
        trace = []
        for tick, born, poses, _ in result.frames():
            if tick == 0:
                ids = {row[0]: key for key, row in born.items()}
            check(tick == len(trace), "Missing or duplicated sample")
            trace.append([poses[ids[name]][0] for name in ("head", "shield")])
    pos = np.asarray(trace, dtype=float)
    check(pos.shape == (FRAMES, 2, 3) and np.isfinite(pos).all(), "Invalid position trace")
    # First 2 ms precede the earliest possible contact at 3 ms. The final
    # 7.5 ms follow even the slowest contact. No game keyframes are used.
    incoming, outgoing = slopes(pos[:5]), slopes(pos[-16:])
    check(abs(incoming[0, 0] - speed) < .001 and np.linalg.norm(incoming[1]) < 1e-5,
          "Unexpected approach speed")
    check(np.max(abs(np.r_[incoming[:, 1:], outgoing[:, 1:]])) < 1e-5, "Off-axis impact")
    delta_p = (outgoing - incoming) * np.array([[MASS], [TARGET]])
    balance = np.linalg.norm(delta_p.sum(axis=0))
    check(balance < LIMITS["balance_Ns"], "Impulse balance outside tolerance")
    gap = pos[:, 1, 0] - SHIELD[0]/2 - pos[:, 0, 0] - RADIUS
    check(gap.min() >= -LIMITS["penetration_m"], "Shield penetration")
    moved = np.flatnonzero(pos[:, 1, 0] - pos[0, 1, 0] > 1e-7)
    onset = int(moved[0]) / RATE if moved.size else None
    if speed:
        check(onset is not None and abs(onset - GAP/speed) <= LIMITS["onset_s"] + 1e-9,
              "Contact time not consistent with starting gap")
        check(gap.min() < .001 and gap[-1] > gap.min(), "Missed contact or no separation")
        check(delta_p[1, 0] > 0 and delta_p[0, 0] < 0, "Wrong impulse direction")
        check(outgoing[1, 0] > outgoing[0, 0], "Bodies still approaching")
        check((np.array([MASS, TARGET]) @ (outgoing ** 2).sum(axis=1)) <= MASS*speed**2,
              "Spurious kinetic energy")
    else:
        check(onset is None and np.linalg.norm(pos-pos[0], axis=2).max() < LIMITS["rest_drift_m"],
              "Spontaneous drift in control")
    return pos, dict(substeps=steps, first_shield_motion_s=onset, min_sampled_gap_mm=gap.min()*1000,
                     input_velocity_m_s=incoming[:, 0].tolist(), output_velocity_m_s=outgoing[:, 0].tolist(),
                     hammer_impulse_Ns=delta_p[0, 0], shield_impulse_Ns=delta_p[1, 0],
                     momentum_error_Ns=balance, flags=flags)


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n", encoding="utf-8")


def main():
    engine = version("physika")
    check(engine == "0.2.1", f"Expected Physika 0.2.1, got {engine}")
    presets = dict(source=f"Physika {engine} / scripts/impact.py", units=dict(impulse="N s", speed="m/s"),
                   hammerKg=MASS, shieldEffectiveKg=TARGET, synthetic=True)
    audit = dict(source=presets["source"], axes="X normal from striking head to shield, Z up",
                 interval_s=(FRAMES-1)/RATE, sample_rate_Hz=RATE, iterations=ITERATIONS,
                 mass_kg=[MASS, TARGET], radius_m=RADIUS, shield_size_m=SHIELD,
                 initial_clearance_m=GAP, gravity_m_s2=[0, 0, 0], material=MATERIAL,
                 bounds=LIMITS, cases={})
    for name, speed in SPEEDS.items():
        (coarse, a), (fine, b) = [measure(speed, n) for n in STEPS]
        change = abs(a["shield_impulse_Ns"] - b["shield_impulse_Ns"])
        delta = np.linalg.norm(coarse - fine, axis=2)
        check(change <= LIMITS["convergence_Ns"], "Unstable impulse under step refinement")
        check(delta.max() <= LIMITS["centre_delta_m"], "Unstable trajectory under step refinement")
        onset_delta = abs((a["first_shield_motion_s"] or 0.) - (b["first_shield_motion_s"] or 0.))
        check(onset_delta <= LIMITS["onset_s"] + 1e-9, "Unstable time of contact")
        audit["cases"][name] = dict(speed_m_s=speed, samples=[a, b], delta_impulse_Ns=change,
                                    delta_onset_s=onset_delta, max_centre_delta_mm=delta.max()*1000,
                                    final_centre_delta_mm=delta[-1].max()*1000,
                                    control_drift_mm=np.linalg.norm(fine-fine[0], axis=2).max()*1000
                                    if speed == 0 else None)
        presets[name] = dict(impulse=round(float(b["shield_impulse_Ns"]), 6), speed=speed,
                             momentumError=round(float(b["momentum_error_Ns"]), 7),
                             stepDelta=round(float(change), 7))
        print(name, presets[name])
    values = [presets[name]["impulse"] for name in SPEEDS]
    check(values[0] == 0 and all(a < b for a, b in zip(values, values[1:])),
          "Unexpected control or unordered impact levels")
    write(ROOT/"review"/"impact-audit.json", audit)
    write(ROOT/"src"/"impact.json", presets)


if __name__ == "__main__":
    main()
