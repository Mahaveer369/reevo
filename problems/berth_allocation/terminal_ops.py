"""
Production Terminal Operations Extensions for the Python Research Engine.

Mirrors the 6 real-world maritime terminal constraints natively in Python without
breaking backward compatibility with `problems/berth_allocation/model.py` or the
existing 7-solver academic benchmark suite:
  1. Non-crossing quay crane rail geometry (monotonic contiguous QC-01..QC-|Q|)
  2. Water depth (draft) + under-keel clearance (UKC) + semi-diurnal tide windows
  3. Discrete mooring bollards & curved-quay knuckle joint non-straddle
  4. Scheduled crane maintenance outage windows
  5. Stevedore shift gang caps & union overtime cost multipliers
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple


@dataclass(frozen=True)
class DepthSegment:
    segment_id: str
    start_m: int
    end_m: int
    depth_m: float


@dataclass(frozen=True)
class CurvedQuayJoint:
    joint_id: str
    pos_m: int
    buffer_m: int = 15


@dataclass(frozen=True)
class CraneMaintenanceWindow:
    crane_id: int
    start_hour: int
    end_hour: int
    reason: str = "Scheduled Maintenance"


@dataclass(frozen=True)
class StevedoreShift:
    shift_id: str
    start_mod24: int
    end_mod24: int
    max_gangs: int
    overtime_multiplier: float = 1.0


@dataclass
class TerminalPhysicalSpec:
    quay_length: int = 1200
    num_cranes: int = 16
    bollard_spacing_m: int = 25
    ukc_m: float = 1.5
    tide_mean_m: float = 1.1
    tide_amplitude_m: float = 1.0
    tide_period_h: float = 12.4
    tide_phase_h: float = 2.0
    crane_max_reach_m: float = 320.0
    depth_segments: List[DepthSegment] = field(
        default_factory=lambda: [
            DepthSegment("ZONE-A", 0, 400, 12.0),
            DepthSegment("ZONE-B", 400, 800, 14.5),
            DepthSegment("ZONE-C", 800, 1200, 17.0),
        ]
    )
    curved_joints: List[CurvedQuayJoint] = field(
        default_factory=lambda: [CurvedQuayJoint("CORNER-1", 600, 15)]
    )
    maintenance_windows: List[CraneMaintenanceWindow] = field(default_factory=list)
    shifts: List[StevedoreShift] = field(
        default_factory=lambda: [
            StevedoreShift("DAY", 6, 14, 14, 1.0),
            StevedoreShift("SWING", 14, 22, 12, 1.35),
            StevedoreShift("NIGHT", 22, 6, 9, 1.8),
        ]
    )


def tide_height(spec: TerminalPhysicalSpec, hour: int) -> float:
    return round(
        spec.tide_mean_m
        + spec.tide_amplitude_m
        * math.sin((2.0 * math.pi * (hour + spec.tide_phase_h)) / spec.tide_period_h),
        2,
    )


def min_depth_for_span(spec: TerminalPhysicalSpec, berth_pos: int, length_m: int) -> float:
    end_pos = berth_pos + length_m
    depths = [
        seg.depth_m
        for seg in spec.depth_segments
        if berth_pos < seg.end_m and end_pos > seg.start_m
    ]
    return min(depths) if depths else 0.0


def verify_water_depth_and_tide(
    spec: TerminalPhysicalSpec,
    draft_m: float,
    berth_pos: int,
    length_m: int,
    start_hour: int,
    end_hour: int,
) -> Tuple[bool, str]:
    min_d = min_depth_for_span(spec, berth_pos, length_m)
    required = draft_m + spec.ukc_m
    for h in range(start_hour, end_hour):
        avail = min_d + tide_height(spec, h)
        if avail + 1e-6 < required:
            return (
                False,
                f"Depth+tide {avail:.2f}m < required {required:.2f}m at berth {berth_pos}m hour {h}",
            )
    return True, "OK"


def verify_bollard_and_curved_quay(
    spec: TerminalPhysicalSpec, berth_pos: int, length_m: int
) -> Tuple[bool, str]:
    if berth_pos % spec.bollard_spacing_m != 0:
        return False, f"Berth {berth_pos}m not aligned to {spec.bollard_spacing_m}m bollards"
    end_pos = berth_pos + length_m
    for j in spec.curved_joints:
        if berth_pos < j.pos_m + j.buffer_m and end_pos > j.pos_m - j.buffer_m:
            return False, f"Hull [{berth_pos}, {end_pos}] straddles curved joint {j.joint_id}"
    return True, "OK"


def get_shift_for_hour(spec: TerminalPhysicalSpec, hour: int) -> StevedoreShift:
    m = hour % 24
    for s in spec.shifts:
        if s.start_mod24 < s.end_mod24:
            if s.start_mod24 <= m < s.end_mod24:
                return s
        else:
            if m >= s.start_mod24 or m < s.end_mod24:
                return s
    return spec.shifts[0]


def verify_non_crossing_crane_rails_hour(
    spec: TerminalPhysicalSpec,
    hour: int,
    active_assignments: List[Tuple[str, int, int, int, int]],
) -> Tuple[bool, str]:
    """
    Validates strict spatial non-crossing crane rails for a single hour.

    `active_assignments` is a list of `(vessel_id, berth_pos, length_m, c_start, c_end)`.
    """
    offline = {
        m.crane_id
        for m in spec.maintenance_windows
        if m.start_hour <= hour < m.end_hour
    }
    shift = get_shift_for_hour(spec, hour)
    ordered = sorted(active_assignments, key=lambda x: (x[1], x[0]))
    prev_end = 0
    total_gangs = 0
    spacing = spec.quay_length / max(1, spec.num_cranes)

    for vid, bpos, length_m, c_start, c_end in ordered:
        if c_start < 1 or c_end > spec.num_cranes or c_start > c_end:
            return False, f"{vid} invalid crane range [{c_start}, {c_end}]"
        if c_start <= prev_end:
            return (
                False,
                f"Crane crossing at hour {hour}: {vid} QC-{c_start} <= prev QC-{prev_end}",
            )
        for c in range(c_start, c_end + 1):
            if c in offline:
                return False, f"Offline maintenance crane QC-{c} assigned to {vid} at hour {hour}"
            c_pos = (c - 0.5) * spacing
            if c_pos < bpos - spec.crane_max_reach_m or c_pos > bpos + length_m + spec.crane_max_reach_m:
                return False, f"QC-{c} out of reach for {vid} at berth {bpos}m"
        total_gangs += c_end - c_start + 1
        prev_end = c_end

    if total_gangs > shift.max_gangs:
        return False, f"Hour {hour} ({shift.shift_id}) gangs {total_gangs} > cap {shift.max_gangs}"
    return True, "OK"
