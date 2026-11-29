"""REQ-GUI-01: host ICD parse / format helpers."""

from __future__ import annotations

import pytest

from Frontend.protocol import (
    format_open_loop_line,
    format_profile_line,
    label_from_type_id,
    parse_telemetry,
    type_id_from_label,
)


@pytest.mark.parametrize(
    "line,expected",
    [
        (
            "A,12.3,4,5.6,0,1",
            {"angle": 12.3, "detent": 4, "vel": 5.6, "fault": 0, "motor_en": 1},
        ),
        (
            "a,-1.0,0,0.0,1,0",
            {"angle": -1.0, "detent": 0, "vel": 0.0, "fault": 1, "motor_en": 0},
        ),
        (
            "A,90.0,2,10.5,0",
            {"angle": 90.0, "detent": 2, "vel": 10.5, "fault": 0, "motor_en": 0},
        ),
        ("  A,1.0,0,0.0,0,1\r", {"angle": 1.0, "detent": 0, "vel": 0.0, "fault": 0, "motor_en": 1}),
    ],
)
def test_parse_telemetry_accept(line, expected):
    assert parse_telemetry(line) == expected


@pytest.mark.parametrize(
    "line",
    [
        "",
        "B,1,2,3,4,5",
        "A,1,2",
        "A,bad,0,0,0,0",
        "P,3,12,0.08,0.0005,-45,45,0",
        "hello",
    ],
)
def test_parse_telemetry_reject(line):
    assert parse_telemetry(line) is None


def test_format_open_loop_line():
    assert format_open_loop_line(0.08, 30.0) == "O,0.08,30.0"


def test_format_profile_line():
    assert format_profile_line(3, 12, 0.08, 0.0005, -45.0, 45.0, 0.0) == (
        "P,3,12,0.08,0.0005,-45.0,45.0,0.0"
    )


def test_type_label_roundtrip():
    label = label_from_type_id(3)
    assert type_id_from_label(label) == 3
    assert type_id_from_label("not a label") is None
    assert "Detents" in label_from_type_id(1)
