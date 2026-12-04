"""Builds data/pokedex.json and data/moves.json from PokeAPI's CSV dump.

Usage:
    python scripts/build_data.py [csv_dir]

If csv_dir is omitted, the CSVs are downloaded from the PokeAPI GitHub repo
into a temporary folder. Only the Python standard library is needed.
"""
import csv
import json
import os
import sys
import tempfile
import urllib.request
from collections import defaultdict

BASE = "https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/"
FILES = [
    "pokemon", "pokemon_types", "pokemon_stats", "pokemon_abilities", "ability_names",
    "pokemon_species", "pokemon_species_names", "pokemon_forms", "pokemon_form_names",
    "moves", "move_names", "types", "pokemon_moves",
    "move_meta", "move_meta_stat_changes", "move_flag_map",
]

# ---- move effects ------------------------------------------------------------
# Every move effect in PokeAPI (move_effect_prose, ~450 effects) was reviewed; the ones that change
# whether you should stay in, set up or switch get a tag here. js/movefx.js turns tags into advice.
EFFECT_TAGS = {
    39: "ohko", 88: "fixed", 42: "fixed", 131: "fixed", 89: "fixed", 41: "halve", 413: "halve",
    190: "endeavor", 321: "gambit",
    197: "lowkick", 292: "heavyslam", 298: "foul", 466: "bodypress", 283: "psyshock",
    249: "sucker", 229: "pivot", 347: "pivot", 128: "pivot", 154: "pivot", 129: "pursuit",
    267: "sr", 113: "spikes", 250: "tspikes", 341: "web",
    29: "phaze", 314: "phaze", 26: "haze", 305: "haze", 410: "haze", 348: "haze",
    176: "taunt", 91: "encore", 178: "trick", 87: "disable",
    90: "counter", 145: "mirrorcoat", 228: "metalburst",
    43: "trap", 107: "trap", 262: "trap", 374: "trap", 385: "trap", 445: "trap", 452: "trap",
    115: "perish", 260: "trickroom", 226: "tailwind",
    137: "rain", 138: "sun", 116: "sand", 165: "snow",
    369: "eterrain", 352: "gterrain", 353: "mterrain", 395: "pterrain",
    66: "reflect", 36: "lightscreen", 407: "veil",
    33: "heal", 133: "heal", 215: "heal", 382: "heal", 38: "heal", 180: "heal", 92: "heal", 163: "heal",
    388: "strengthsap", 99: "destinybond", 80: "sub",
    112: "protect", 356: "protect", 362: "protect", 384: "protect", 472: "protect",
    289: "crit", 486: "crit", 304: "ignorestat", 411: "moldbreak",
    8: "explode", 169: "explode", 189: "knock", 85: "leechseed", 188: "yawn",
    401: "revdance", 204: "weatherball", 480: "terrainpulse", 448: "tarshot", 468: "aurawheel",
}
# Gen 9 moves have no effect id in PokeAPI yet — tagged by hand.
MANUAL_TAGS = {
    "stone-axe": ["sr"], "ceaseless-edge": ["spikes"], "ruination": ["halve"], "salt-cure": ["saltcure"],
    "shed-tail": ["pivot"], "chilly-reception": ["pivot", "snow"], "snowscape": ["snow"],
    "flower-trick": ["crit"], "tera-blast": ["terablast"], "silk-trap": ["protect"],
    "burning-bulwark": ["protect"], "lunar-blessing": ["heal"], "life-dew": ["heal"],
    "jungle-healing": ["heal"], "thunderclap": ["sucker"], "comeuppance": ["metalburst"],
    "raging-bull": ["ragingbull"], "ivy-cudgel": ["ivy"], "hydro-steam": ["hydrosteam"],
    "photon-geyser": ["moldbreak"], "bitter-blade": ["drain"], "matcha-gotcha": ["drain"],
    "mortal-spin": ["spin"], "rapid-spin": ["spin"], "defog": ["spin"], "tidy-up": ["spin"],
    "collision-course": ["se133"], "electro-drift": ["se133"], "fake-out": ["fakeout"],
    "first-impression": ["fakeout"], "upper-hand": ["fakeout"],
}
# Status chance for Gen 9 moves missing from move_meta: (ailment, chance)
MANUAL_AIL = {
    "dire-claw": ("mix", 50), "malignant-chain": ("tox", 50), "barb-barrage": ("psn", 50),
    "infernal-parade": ("brn", 30), "wildbolt-storm": ("par", 20), "sandsear-storm": ("brn", 20),
    "matcha-gotcha": ("brn", 20), "mortal-spin": ("psn", 100), "blazing-torque": ("brn", 30),
    "wicked-torque": ("slp", 10), "noxious-torque": ("psn", 30), "combat-torque": ("par", 30),
    "shell-side-arm": ("psn", 20), "bleakwind-storm": None,
}
MANUAL_BOOST = {"victory-dance": 3, "take-heart": 2, "fillet-away": 6, "tidy-up": 2, "no-retreat": 5,
                "clangorous-soul": 5, "geomancy": 6, "shell-smash": 6, "torch-song": 1}
AIL = {"1": "par", "2": "slp", "3": "frz", "4": "brn", "5": "psn", "6": "conf"}
TOXIC_EFFECTS = {34, 203}
FLAGS = {"1": "c", "8": "u", "9": "s", "15": "p", "16": "i", "17": "l", "18": "b"}  # contact punch sound powder bite pulse ball
EN = "9"
TYPES = ["normal", "fire", "water", "electric", "grass", "ice", "fighting", "poison", "ground",
         "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy"]

# Moves that are a poor representation of "what this Pokemon will click" (recharge,
# self-KO, charge turns, gimmicks). They are still selectable in the move picker.
COVERAGE_EXCLUDE = {
    "hyper-beam", "giga-impact", "explosion", "self-destruct", "blast-burn", "frenzy-plant",
    "hydro-cannon", "rock-wrecker", "roar-of-time", "prismatic-laser", "eternabeam",
    "meteor-assault", "focus-punch", "sky-attack", "solar-beam", "solar-blade", "dream-eater",
    "belch", "synchronoise", "last-resort", "future-sight", "doom-desire", "skull-bash",
    "razor-wind", "freeze-shock", "ice-burn", "mind-blown", "misty-explosion", "steel-beam",
    "fly", "dig", "dive", "bounce", "shadow-force", "phantom-force", "sky-drop", "snore",
    "fake-out", "first-impression", "natural-gift", "fling", "spit-up", "judgment",
    "multi-attack", "techno-blast", "revelation-dance", "head-smash", "self-destruct",
    "outrage", "thrash", "petal-dance", "dynamax-cannon", "behemoth-blade", "behemoth-bash",
    "hyperspace-fury", "light-of-ruin", "max-strike", "struggle", "burn-up", "double-shock",
    "meteor-beam", "electro-shot", "temper-flare", "chloroblast", "clangorous-soulblaze",
}


def load(csv_dir, name):
    with open(os.path.join(csv_dir, name + ".csv"), encoding="utf-8") as f:
        return list(csv.DictReader(f))


def download(csv_dir):
    for name in FILES:
        path = os.path.join(csv_dir, name + ".csv")
        if not os.path.exists(path):
            print("downloading", name)
            urllib.request.urlretrieve(BASE + name + ".csv", path)


def main():
    csv_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.join(tempfile.gettempdir(), "pokeapi_csv")
    os.makedirs(csv_dir, exist_ok=True)
    download(csv_dir)
    out_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
    os.makedirs(out_dir, exist_ok=True)

    type_id = {r["id"]: r["identifier"] for r in load(csv_dir, "types")}
    species_name = {r["pokemon_species_id"]: r["name"] for r in load(csv_dir, "pokemon_species_names")
                    if r["local_language_id"] == EN}
    ability_name = {r["ability_id"]: r["name"] for r in load(csv_dir, "ability_names")
                    if r["local_language_id"] == EN}
    move_name = {r["move_id"]: r["name"] for r in load(csv_dir, "move_names") if r["local_language_id"] == EN}

    # ---- moves ----
    moves = {}
    for r in load(csv_dir, "moves"):
        mid = int(r["id"])
        if mid >= 10000 or r["type_id"] not in type_id:
            continue
        t = type_id[r["type_id"]]
        if t not in TYPES:
            continue
        cls = {"1": "X", "2": "P", "3": "S"}.get(r["damage_class_id"], "X")
        moves[mid] = {
            "id": mid,
            "k": r["identifier"],
            "n": move_name.get(r["id"], r["identifier"].replace("-", " ").title()),
            "t": t,
            "p": int(r["power"]) if r["power"] else 0,
            "c": cls,
            "a": int(r["accuracy"]) if r["accuracy"] else 0,
            "pr": int(r["priority"]) if r["priority"] else 0,
        }
        eff = int(r["effect_id"]) if r["effect_id"] else 0
        tags = ([EFFECT_TAGS[eff]] if eff in EFFECT_TAGS else []) + MANUAL_TAGS.get(r["identifier"], [])
        if tags:
            moves[mid]["fx"] = sorted(set(tags))
        moves[mid]["_eff"], moves[mid]["_tgt"] = eff, r["target_id"]

    # status ailments, self stat boosts (setup) and flags
    meta = {int(r["move_id"]): r for r in load(csv_dir, "move_meta")}
    boosts = defaultdict(int)
    for r in load(csv_dir, "move_meta_stat_changes"):
        if int(r["change"]) > 0:
            boosts[int(r["move_id"])] += int(r["change"])
    flags = defaultdict(str)
    for r in load(csv_dir, "move_flag_map"):
        if r["move_flag_id"] in FLAGS:
            flags[int(r["move_id"])] += FLAGS[r["move_flag_id"]]
    for mid, m in moves.items():
        mm = meta.get(mid)
        ail = None
        if m["k"] in MANUAL_AIL:
            ail = MANUAL_AIL[m["k"]]
        elif mm and mm["meta_ailment_id"] in AIL:
            chance = int(mm["ailment_chance"] or 0) or 100
            kind = "tox" if m["_eff"] in TOXIC_EFFECTS else AIL[mm["meta_ailment_id"]]
            ail = (kind, chance)
        elif mm and mm["meta_ailment_id"] == "-1":  # tri-attack
            ail = ("mix", int(mm["ailment_chance"] or 20))
        if ail:
            m["ail"] = ail[0]
            if ail[1] < 100:
                m["ac"] = ail[1]
        cat = mm["meta_category_id"] if mm else ""
        self_target = m["_tgt"] in ("7", "13", "15")
        sb = MANUAL_BOOST.get(m["k"])
        sure = not mm or mm["stat_chance"] in ("0", "100", "")
        if sb is None and boosts.get(mid) and sure and (self_target or cat in ("7", "13")):
            sb = boosts[mid]
        if sb and m["k"] not in ("swagger", "flatter", "decorate", "coaching", "spicy-extract"):
            m["sb"] = sb
        if flags.get(mid):
            m["f"] = flags[mid]
        del m["_eff"], m["_tgt"]

    # ---- learnsets (union across all games) ----
    learn = defaultdict(set)
    for r in load(csv_dir, "pokemon_moves"):
        mid = int(r["move_id"])
        if mid in moves:
            learn[int(r["pokemon_id"])].add(mid)
    used_moves = set()
    for s in learn.values():
        used_moves |= s

    # ---- pokemon ----
    types = defaultdict(list)
    for r in sorted(load(csv_dir, "pokemon_types"), key=lambda r: int(r["slot"])):
        types[int(r["pokemon_id"])].append(type_id[r["type_id"]])
    stats = defaultdict(lambda: [0] * 6)
    for r in load(csv_dir, "pokemon_stats"):
        sid = int(r["stat_id"])
        if 1 <= sid <= 6:
            stats[int(r["pokemon_id"])][sid - 1] = int(r["base_stat"])
    abilities = defaultdict(list)
    for r in sorted(load(csv_dir, "pokemon_abilities"), key=lambda r: int(r["slot"])):
        abilities[int(r["pokemon_id"])].append((ability_name.get(r["ability_id"], "?"), r["is_hidden"] == "1"))

    form_names = {r["pokemon_form_id"]: r for r in load(csv_dir, "pokemon_form_names") if r["local_language_id"] == EN}
    default_form = {}
    for r in load(csv_dir, "pokemon_forms"):
        if r["is_default"] == "1":
            default_form[int(r["pokemon_id"])] = r

    pokemon_rows = load(csv_dir, "pokemon")
    default_of_species = {int(r["species_id"]): int(r["id"]) for r in pokemon_rows if r["is_default"] == "1"}

    def display_name(pid, species_id):
        base = species_name.get(str(species_id), "?")
        form = default_form.get(pid)
        if not form:
            return base
        fn = form_names.get(form["id"])
        if fn and fn["pokemon_name"]:
            return fn["pokemon_name"]
        if fn and fn["form_name"] and fn["form_name"] != base:
            return f"{base} ({fn['form_name']})"
        return base

    def coverage(pid, species_id, st):
        pool = set(learn.get(pid, set())) | set(learn.get(default_of_species.get(species_id, -1), set()))
        prefer = "P" if st[1] >= st[3] else "S"
        best = {}
        for mid in pool:
            m = moves[mid]
            if m["c"] == "X" or m["p"] < 50 or m["k"] in COVERAGE_EXCLUDE:
                continue
            acc = (m["a"] or 100) / 100
            score = m["p"] * acc * (1.0 if m["c"] == prefer else 0.8)
            cur = best.get(m["t"])
            if cur is None or score > cur[0]:
                best[m["t"]] = (score, mid)
        return {t: v[1] for t, v in sorted(best.items(), key=lambda kv: TYPES.index(kv[0]))}

    dex = []
    seen_sig = set()
    skip_words = ("-totem", "-cap", "-cosplay", "-rock-star", "-belle", "-pop-star", "-phd", "-libre",
                  "-starter", "-eternamax")
    for r in sorted(pokemon_rows, key=lambda r: (int(r["species_id"]), int(r["id"]))):
        pid, sid, ident = int(r["id"]), int(r["species_id"]), r["identifier"]
        if any(w in ident for w in skip_words) or not types.get(pid):
            continue
        st = stats[pid]
        ab = abilities.get(pid) or abilities.get(default_of_species.get(sid, -1), [])
        sig = (sid, tuple(types[pid]), tuple(st), tuple(ab))
        if "gmax" not in ident and sig in seen_sig:
            continue  # cosmetic duplicate (colours, patterns, ...)
        seen_sig.add(sig)
        entry = {
            "id": pid,
            "k": ident,
            "sp": sid,
            "n": display_name(pid, sid),
            "t": types[pid],
            "b": st,
            "a": [a for a, hidden in ab if not hidden],
            "ha": next((a for a, hidden in ab if hidden), None),
            "cv": coverage(pid, sid, st),
            "w": round(int(r["weight"]) / 10, 1),  # kg (Low Kick, Heavy Slam, ...)
        }
        tags = []
        if "-mega" in ident:
            tags.append("mega")
        if "-gmax" in ident:
            tags.append("gmax")
        if "-primal" in ident:
            tags.append("primal")
        if tags:
            entry["tag"] = tags
        if entry["ha"] is None:
            del entry["ha"]
        dex.append(entry)

    # dedupe identical display names (e.g. forms PokeAPI doesn't label)
    counts = defaultdict(int)
    for e in dex:
        counts[e["n"]] += 1
    for e in dex:
        if counts[e["n"]] > 1 and e["id"] >= 10000:
            ident = next(r["identifier"] for r in pokemon_rows if int(r["id"]) == e["id"])
            e["n"] = f"{e['n']} ({ident.split('-', 1)[-1].replace('-', ' ').title()})"

    move_list = [
        {k: v for k, v in m.items() if k != "k" and not (k == "pr" and v == 0)} | {"k": m["k"]}
        for mid, m in sorted(moves.items()) if mid in used_moves
    ]

    with open(os.path.join(out_dir, "pokedex.json"), "w", encoding="utf-8") as f:
        json.dump(dex, f, separators=(",", ":"), ensure_ascii=False)
    with open(os.path.join(out_dir, "moves.json"), "w", encoding="utf-8") as f:
        json.dump(move_list, f, separators=(",", ":"), ensure_ascii=False)
    print(f"pokemon: {len(dex)}  moves: {len(move_list)}")


if __name__ == "__main__":
    main()
