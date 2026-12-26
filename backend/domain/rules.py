from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

MADRID = ZoneInfo("Europe/Madrid")
STEP = timedelta(minutes=30)
DURATION = 3 * STEP


def slots(day, opening, closing):
    start = datetime.combine(day, opening, MADRID)
    while start + DURATION <= datetime.combine(day, closing, MADRID):
        yield start
        start += STEP


def overlaps(a, b):
    return a < b + DURATION and b < a + DURATION


def level(team, opponents, won, review=3):
    if not 1 <= review <= 5:
        raise ValueError("Valoración fuera de rango")
    expected = 1 / (1 + 10 ** ((sum(opponents) - sum(team)) / 3.2))
    delta = 0.12 * (0.9 * (int(won) - expected) + 0.05 * (review - 3))
    return round(max(0, min(7, team[0] + delta)), 3)


def entry_problem(count, already_playing, rating, minimum, maximum):
    if already_playing:
        return "Ya participas"
    if count >= 4:
        return "Completa"
    if rating is None:
        return "Falta perfil"
    if not minimum <= rating <= maximum:
        return "Fuera de nivel"
    return ""
