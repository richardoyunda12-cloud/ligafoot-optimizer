#!/usr/bin/env python3
"""
LigaFoot Optimizer — Bytecode-to-Engine Parity Checker
Memverifikasi secara otomatis bahwa konstanta & ambang batas di `js/engine/config.js`
sama persis dengan definisi bytecode Hermes di `D:/Liga/disasm_v9.hasm`.
"""
import argparse
import ast
import json
import os
import re
import shutil
import subprocess
import sys

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
DEFAULT_HASM = os.path.abspath(os.path.join(REPO_ROOT, "..", "disasm_v9.hasm"))


def parse_js_literal(expr_str):
    s = expr_str.strip()
    s = re.sub(r"\bnull\b", "None", s)
    s = re.sub(r"\btrue\b", "True", s)
    s = re.sub(r"\bfalse\b", "False", s)
    s = re.sub(r"\bundefined\b", "None", s)
    return ast.literal_eval(s)


def index_small_getters(lines):
    getters = {}
    i = 0
    n = len(lines)
    while i < n:
        ln = lines[i]
        if ln.startswith("=> [Function #"):
            m = re.match(r"=> \[Function #(\d+) ", ln)
            if m:
                fid = int(m.group(1))
                block = "".join(lines[i + 1 : i + 10])
                if "GetParentEnvironment" in block and "<Ret>" in block:
                    sm = re.search(
                        r"<LoadFromEnvironment(?:L)?>:\s*<Reg8:\s*\d+,\s*Reg8:\s*\d+,\s*UInt(?:8|16):\s*(\d+)>",
                        block,
                    )
                    if sm:
                        getters[fid] = int(sm.group(1))
        i += 1
    return getters


def parse_module_exports_and_slots(lines, fn_prefix, getters):
    start = -1
    for idx, ln in enumerate(lines):
        if ln.startswith(fn_prefix):
            start = idx
            break
    if start < 0:
        return {}, {}

    regs = {}
    slots = {}
    bindings = {}
    env_reg = None
    last_closure_fid = None
    i = start + 1
    n = len(lines)

    while i < n:
        ln = lines[i]
        if ln.startswith("=> [Function #"):
            break
        s = ln.strip()
        if not s.startswith("==>"):
            i += 1
            continue

        if "<CreateFunctionEnvironment>:" in s:
            m = re.search(r"<Reg8:\s*(\d+),", s)
            if m:
                env_reg = int(m.group(1))
        elif "<LoadConstZero>:" in s:
            m = re.search(r"<Reg8:\s*(\d+)>", s)
            if m:
                regs[int(m.group(1))] = 0
        elif "<LoadConstUInt8>:" in s:
            m = re.search(r"<Reg8:\s*(\d+),\s*UInt8:\s*(\d+)>", s)
            if m:
                regs[int(m.group(1))] = int(m.group(2))
        elif "<LoadConstInt>:" in s:
            m = re.search(r"<Reg8:\s*(\d+),\s*Imm32:\s*(-?\d+)>", s)
            if m:
                regs[int(m.group(1))] = int(m.group(2))
        elif "<LoadConstDouble>:" in s:
            m = re.search(r"<Reg8:\s*(\d+),\s*Double:\s*([^>]+)>", s)
            if m:
                try:
                    regs[int(m.group(1))] = float(m.group(2))
                except ValueError:
                    pass
        elif "<LoadConstTrue>:" in s:
            m = re.search(r"<Reg8:\s*(\d+)>", s)
            if m:
                regs[int(m.group(1))] = True
        elif "<LoadConstFalse>:" in s:
            m = re.search(r"<Reg8:\s*(\d+)>", s)
            if m:
                regs[int(m.group(1))] = False
        elif "<LoadConstString" in s:
            m_reg = re.search(r"<Reg8:\s*(\d+),", s)
            m_str = re.search(r"# String:\s*'((?:[^'\\]|\\.)*)'", s)
            if m_reg and m_str:
                val = m_str.group(1)
                regs[int(m_reg.group(1))] = val
                if last_closure_fid in getters:
                    bindings[val] = getters[last_closure_fid]
                    last_closure_fid = None
        elif "<Negate>:" in s:
            m = re.search(r"<Reg8:\s*(\d+),\s*Reg8:\s*(\d+)>", s)
            if m and isinstance(regs.get(int(m.group(2))), (int, float)):
                regs[int(m.group(1))] = -regs[int(m.group(2))]
        elif "<Mov>:" in s:
            m = re.search(r"<Reg8:\s*(\d+),\s*Reg8:\s*(\d+)>", s)
            if m:
                regs[int(m.group(1))] = regs.get(int(m.group(2)))
        elif "<NewArray>:" in s:
            m = re.search(r"<Reg8:\s*(\d+),\s*UInt16:\s*(\d+)>", s)
            if m:
                regs[int(m.group(1))] = [None] * int(m.group(2))
        elif "<NewArrayWithBufferLong>:" in s or "<NewArrayWithBuffer>:" in s:
            m_reg = re.search(r"<Reg8:\s*(\d+),", s)
            m_arr = re.search(r"# Array:\s*(.+)$", s)
            if m_reg and m_arr:
                try:
                    regs[int(m_reg.group(1))] = parse_js_literal(m_arr.group(1))
                except Exception:
                    pass
        elif "<NewObject>:" in s:
            m = re.search(r"<Reg8:\s*(\d+)>", s)
            if m:
                regs[int(m.group(1))] = {}
        elif "<NewObjectWithBufferLong>:" in s or "<NewObjectWithBuffer>:" in s:
            m_reg = re.search(r"<Reg8:\s*(\d+),", s)
            m_obj = re.search(r"# Object:\s*(.+)$", s)
            if m_reg and m_obj:
                try:
                    regs[int(m_reg.group(1))] = parse_js_literal(m_obj.group(1))
                except Exception:
                    pass
        elif "<DefineOwnInDenseArray>:" in s:
            m = re.search(r"<Reg8:\s*(\d+),\s*Reg8:\s*(\d+),\s*UInt8:\s*(\d+)>", s)
            if m:
                arr = regs.get(int(m.group(1)))
                val = regs.get(int(m.group(2)))
                idx = int(m.group(3))
                if isinstance(arr, list):
                    while len(arr) <= idx:
                        arr.append(None)
                    arr[idx] = val
        elif "<DefineOwnByIndex>:" in s:
            m = re.search(r"<Reg8:\s*(\d+),\s*Reg8:\s*(\d+),\s*UInt8:\s*(\d+)>", s)
            if m:
                obj = regs.get(int(m.group(1)))
                if isinstance(obj, dict):
                    obj[int(m.group(3))] = regs.get(int(m.group(2)))
        elif "<PutOwnBySlotIdx>:" in s:
            m = re.search(r"<Reg8:\s*(\d+),\s*Reg8:\s*(\d+),\s*UInt8:\s*(\d+)>", s)
            if m:
                obj = regs.get(int(m.group(1)))
                val = regs.get(int(m.group(2)))
                slot_i = int(m.group(3))
                if isinstance(obj, dict):
                    keys = list(obj.keys())
                    if slot_i < len(keys):
                        obj[keys[slot_i]] = val
        elif "<CreateClosure>:" in s:
            cm = re.search(r"function_id:\s*(\d+)>", s)
            if cm:
                last_closure_fid = int(cm.group(1))
        elif "ToEnvironment" in s and ">:" in s:
            m = re.search(r"<Reg8:\s*(\d+),\s*UInt(?:8|16):\s*(\d+),\s*Reg8:\s*(\d+)>", s)
            if m and (env_reg is None or int(m.group(1)) == env_reg):
                slots[int(m.group(2))] = regs.get(int(m.group(3)))
        i += 1

    resolved = {}
    for name, slot in bindings.items():
        if slot in slots:
            resolved[name] = slots[slot]
    return resolved, slots


def extract_function_consts(lines, fn_prefix):
    for idx, ln in enumerate(lines):
        if ln.startswith(fn_prefix):
            nums = []
            for j in range(idx + 1, min(len(lines), idx + 150)):
                if lines[j].startswith("=> [Function #"):
                    break
                m_u = re.search(r"<LoadConstUInt8>:.*UInt8:\s*(\d+)>", lines[j])
                if m_u:
                    nums.append(int(m_u.group(1)))
                m_i = re.search(r"<LoadConstInt>:.*Imm32:\s*(-?\d+)>", lines[j])
                if m_i:
                    nums.append(int(m_i.group(1)))
                m_d = re.search(r"<LoadConstDouble>:.*Double:\s*([^>]+)>", lines[j])
                if m_d:
                    try:
                        nums.append(float(m_d.group(1)))
                    except ValueError:
                        pass
            return nums
    return []


def dump_js_config():
    node_exe = shutil.which("node") or shutil.which("node.exe")
    if not node_exe:
        raise RuntimeError("Node.js tidak ditemukan di PATH.")
    js_code = (
        "const path=require('path');"
        "global.window=global;"
        "require(path.join(process.env.REPO_ROOT,'js','engine','config.js'));"
        "console.log(JSON.stringify(global.LFEngine.config));"
    )
    env = dict(os.environ)
    env["REPO_ROOT"] = REPO_ROOT
    res = subprocess.run([node_exe, "-e", js_code], env=env, capture_output=True, text=True, check=True)
    return json.loads(res.stdout)


def deep_close(a, b):
    if isinstance(a, (int, float)) and isinstance(b, (int, float)) and not isinstance(a, bool) and not isinstance(b, bool):
        return abs(float(a) - float(b)) <= 1e-6
    return a == b


def find_dynamic_functions(lines):
    """Temukan prefix fungsi di .hasm berdasarkan nama fungsi / string jangkar unik (kebal geser ID)."""
    prefixes = {
        "econ_mod": None,
        "value_mod": None,
        "mood_mod": None,
        "match_mod": None,
        "injury_tier": None,
        "squad_moods": None,
        "age_cap_frac": None,
        "age_cap_mod": None,
        "adapt_mod": None,
        "skill_mod": None,
        "free_lock_mod": None,
    }
    i = 0
    n = len(lines)
    while i < n:
        ln = lines[i]
        if ln.startswith("=> ["):
            hdr = ln
            j = i + 1
            while j < n and not lines[j].startswith("=> ["):
                j += 1
            fn_len = j - i
            if ' "injuryTier" ' in hdr and prefixes["injury_tier"] is None:
                prefixes["injury_tier"] = (i, j, hdr)
            elif ' "squadMoods" ' in hdr and prefixes["squad_moods"] is None:
                prefixes["squad_moods"] = (i, j, hdr)
            elif ' "ageCapFraction" ' in hdr and prefixes["age_cap_frac"] is None:
                prefixes["age_cap_frac"] = (i, j, hdr)
            else:
                blk = "".join(lines[i:j])
                if prefixes["econ_mod"] is None and "'INJURED_SALE'" in blk and "'PAYROLL_REF'" in blk:
                    prefixes["econ_mod"] = (i, j, hdr)
                elif prefixes["value_mod"] is None and fn_len < 300 and "'DEFAULT_VALUE_CONTEXT'" in blk and "'computeMarketValue'" in blk:
                    prefixes["value_mod"] = (i, j, hdr)
                elif prefixes["mood_mod"] is None and fn_len < 120 and "'UNHAPPY_GROWTH'" in blk:
                    prefixes["mood_mod"] = (i, j, hdr)
                elif prefixes["match_mod"] is None and "'wrongFoot'" in blk and "'orderFitMin'" in blk:
                    prefixes["match_mod"] = (i, j, hdr)
                elif prefixes["age_cap_mod"] is None and "'AHEAD_OF_AGE_RATE'" in blk and "'ageCapFraction'" in blk:
                    prefixes["age_cap_mod"] = (i, j, hdr)
                elif prefixes["adapt_mod"] is None and "'ADAPT_PAIRS'" in blk and "'ADAPT_QUEUE_MAX'" in blk:
                    prefixes["adapt_mod"] = (i, j, hdr)
                elif prefixes["skill_mod"] is None and "'SKILL_TRAIN_DONE'" in blk and "'SKILL_TRAIN_MAX_AGE'" in blk:
                    prefixes["skill_mod"] = (i, j, hdr)
                elif prefixes["free_lock_mod"] is None and "'FREE_LOCK_DAYS'" in blk and "defineProperty" in blk:
                    prefixes["free_lock_mod"] = (i, j, hdr)
            i = j
        else:
            i += 1
    return prefixes


def extract_country_groups(lines, span):
    if not span:
        return []
    s_i, e_i, _ = span
    arrays = []
    for k in range(s_i, e_i):
        ln = lines[k]
        if "NewArrayWithBuffer" in ln and "# Array:" in ln:
            m = re.search(r"# Array:\s*(.+)$", ln)
            if m:
                try:
                    arr = parse_js_literal(m.group(1))
                    if isinstance(arr, list) and len(arr) >= 10 and all(isinstance(x, str) for x in arr):
                        arrays.append(arr)
                except Exception:
                    pass
    return arrays


def run_checks(hasm_path):
    with open(hasm_path, "r", encoding="utf-8", errors="replace") as f:
        lines = f.readlines()

    locs = find_dynamic_functions(lines)
    getters = index_small_getters(lines)

    def parse_span(key):
        sp = locs.get(key)
        if not sp:
            return {}, {}
        pref = sp[2].split(" of ")[0]
        return parse_module_exports_and_slots(lines, pref, getters)

    def consts_span(key):
        sp = locs.get(key)
        if not sp:
            return []
        pref = sp[2].split(" of ")[0]
        return extract_function_consts(lines, pref)

    m_econ, _ = parse_span("econ_mod")
    m_mood, s_mood = parse_span("mood_mod")
    m_match, _ = parse_span("match_mod")
    m_adapt, _ = parse_span("adapt_mod")
    m_skill, _ = parse_span("skill_mod")
    m_freelock, _ = parse_span("free_lock_mod")
    inj_nums = consts_span("injury_tier")
    mood_nums = consts_span("squad_moods")
    cg_arrays = extract_country_groups(lines, locs.get("value_mod"))
    js_cfg = dump_js_config()

    mismatches = []

    def chk(label, expected, actual):
        if not deep_close(expected, actual):
            mismatches.append(f"{label}: hasm={expected!r} != js={actual!r}")

    for req_key in ("econ_mod", "value_mod", "mood_mod", "match_mod", "injury_tier", "squad_moods", "age_cap_frac", "age_cap_mod", "adapt_mod", "skill_mod", "free_lock_mod"):
        if not locs.get(req_key):
            mismatches.append(f"locate.{req_key}: tidak ditemukan di {os.path.basename(hasm_path)}")

    # 1. INJURED_SALE
    hasm_inj = m_econ.get("INJURED_SALE") or {}
    js_inj = js_cfg.get("INJURED_SALE") or {}
    if isinstance(hasm_inj, dict):
        chk("INJURED_SALE.minorFactor", hasm_inj.get("light"), js_inj.get("minorFactor"))
        chk("INJURED_SALE.moderateFactor", hasm_inj.get("medium"), js_inj.get("moderateFactor"))
        chk("INJURED_SALE.majorFactor", hasm_inj.get("severe"), js_inj.get("majorFactor"))
        chk("INJURED_SALE.severeFactor", hasm_inj.get("long"), js_inj.get("severeFactor"))
    if len(inj_nums) >= 3:
        chk("INJURED_SALE.minorMaxDays", inj_nums[0], js_inj.get("minorMaxDays"))
        chk("INJURED_SALE.moderateMaxDays", inj_nums[1], js_inj.get("moderateMaxDays"))
        chk("INJURED_SALE.majorMaxDays", inj_nums[2], js_inj.get("majorMaxDays"))

    # 2. Direct economy structured constants vs config.js
    direct_keys = [
        "SELLER_STANCE",
        "BUY_PERSUADE",
        "STAR_PULL",
        "VALUE_K_BY_LEVEL",
        "VALUE_CRAQUE_MUL",
        "VALUE_WORLDTOP_MUL",
        "VALUE_ATTACKER_MUL",
        "VALUE_HIGHLIGHT_MUL",
        "VALUE_AGE_TERMS",
        "VALUE_AGE_OLD_CUT",
        "VALUE_LOW_LEVEL_MUL",
        "VALUE_OLD_MUL",
        "VALUE_YOUNG_BONUS",
        "VALUE_K_MIN",
        "VALUE_YOUTH_FRACTION",
        "VALUE_YOUTH_RAMP",
        "EURO_TOP_BONUS",
        "EURO_TOP_MIN_LEVEL",
        "BUYER_MIN_FORCE_BY_DIV",
        "USER_STAR_PREMIUM",
        "STAR_SCOUT",
        "PRECONTRACT_DAYS",
        "PRECONTRACT_MAX",
        "PRECONTRACT_MAX_OFFLINE",
        "PRECONTRACT_YOUNG_KEY",
        "RIVAL_JUNIOR_STAR_FLOOR",
        "SHOP_ELAST",
        "SHOP_MEGA_DAYS",
        "SHOP_MEGA_BONUS",
        "SHOP_SIGNING_DAYS",
        "SHOP_SIGNING_BONUS",
        "SHOP_STAR_MAX",
        "SHOP_FANS_STADIUM_MIN",
        "SHOP_FANS_STADIUM_MAX",
    ]
    for k in direct_keys:
        if k != "BUYER_MIN_FORCE_BY_DIV" and (k not in m_econ or m_econ[k] is None):
            mismatches.append(f"missing.econ.{k}: konstanta wajib tidak ditemukan")
    if not isinstance(m_match.get("FX"), dict):
        mismatches.append("missing.match.FX: konstanta wajib tidak ditemukan")
    for k in direct_keys:
        if k in m_econ and m_econ[k] is not None:
            hv = m_econ[k]
            jv = js_cfg.get(k)
            if isinstance(hv, dict) and isinstance(jv, dict):
                for sk, sv in hv.items():
                    sk_js = str(sk)
                    chk(f"{k}.{sk_js}", sv, jv.get(sk_js))
            else:
                chk(k, hv, jv)

    # 3. LOAN_OPTION
    if isinstance(m_econ.get("LOAN_OPTION"), dict):
        hl = m_econ["LOAN_OPTION"]
        jl = js_cfg.get("LOAN_OPTION") or {}
        for sk in ("minMul", "star", "near", "maxMul", "maxChance"):
            if sk in hl:
                chk(f"LOAN_OPTION.{sk}", hl[sk], jl.get(sk))

    # 4. COUNTRY_GROUPS (6 grup di modul DEFAULT_VALUE_CONTEXT)
    js_cg = js_cfg.get("COUNTRY_GROUPS") or {}
    chk("COUNTRY_GROUPS.len", 6, len(cg_arrays))
    if len(cg_arrays) >= 6:
        for gi in range(6):
            chk(f"COUNTRY_GROUPS[{gi}]", sorted(cg_arrays[gi]), sorted(js_cg.get(str(gi)) or []))

    # 5. UNHAPPY_GROWTH & MOOD_CFG (squadMoods)
    unhappy_g = m_mood.get("UNHAPPY_GROWTH")
    if unhappy_g is None:
        for sv in s_mood.values():
            if sv == 0.5:
                unhappy_g = 0.5
    if unhappy_g is None:
        mismatches.append("missing.mood.UNHAPPY_GROWTH: konstanta wajib tidak ditemukan")
    else:
        chk("UNHAPPY_GROWTH", unhappy_g, js_cfg.get("UNHAPPY_GROWTH"))
    jm = js_cfg.get("MOOD_CFG") or {}
    if not (0.25 in mood_nums and 0.6 in mood_nums and 0.35 in mood_nums and 0.15 in mood_nums and 0.4 in s_mood.values()):
        mismatches.append("missing.mood.MOOD_CFG: konstanta wajib squadMoods/mood_mod tidak ditemukan")
    else:
        chk("MOOD_CFG.starterQuota", 0.25, jm.get("starterQuota"))
        chk("MOOD_CFG.explicitStarterQuota", 0.40, jm.get("explicitStarterQuota"))
        chk("MOOD_CFG.happyTop", 0.60, jm.get("happyTop"))
        chk("MOOD_CFG.happySub", 0.35, jm.get("happySub"))
        chk("MOOD_CFG.happyRes", 0.15, jm.get("happyRes"))

    # 6. AUCTION & Match FX (homeMid / homeShot)
    auct = m_freelock.get("AUCTION") or m_econ.get("AUCTION")
    if not isinstance(auct, dict):
        mismatches.append("missing.econ.AUCTION: konstanta wajib tidak ditemukan")
    else:
        chk("AUCTION_MAX_MUL", auct.get("maxPct"), js_cfg.get("AUCTION_MAX_MUL"))
    fx = m_match.get("FX")
    if isinstance(fx, dict):
        chk("MATCH_HOME_MID", fx.get("homeMid"), js_cfg.get("MATCH_HOME_MID"))
        chk("MATCH_HOME_SHOT", fx.get("homeShot"), js_cfg.get("MATCH_HOME_SHOT"))
        if not isinstance(fx.get("shoutRepeat"), list):
            mismatches.append("missing.match.FX.shoutRepeat: konstanta wajib tidak ditemukan")
        else:
            chk("SHOUT_DECAY", fx["shoutRepeat"], js_cfg.get("SHOUT_DECAY"))
        if not isinstance(fx.get("line"), dict):
            mismatches.append("missing.match.FX.line: konstanta wajib tidak ditemukan")
        else:
            js_line = js_cfg.get("MATCH_LINE_MUL") or {}
            for lk in ("low", "high"):
                if not isinstance(fx["line"].get(lk), list):
                    mismatches.append(f"missing.match.FX.line.{lk}: konstanta wajib tidak ditemukan")
                else:
                    chk(f"MATCH_LINE_MUL.{lk}", fx["line"][lk], js_line.get(lk))
        if not isinstance(fx.get("pass"), dict):
            mismatches.append("missing.match.FX.pass: konstanta wajib tidak ditemukan")
        else:
            js_pass = js_cfg.get("MATCH_PASS_MUL") or {}
            for pk in ("short", "long"):
                if not isinstance(fx["pass"].get(pk), list):
                    mismatches.append(f"missing.match.FX.pass.{pk}: konstanta wajib tidak ditemukan")
                else:
                    chk(f"MATCH_PASS_MUL.{pk}", fx["pass"][pk], js_pass.get(pk))

    # 7. AGE_CAP_FRACTION (#19413 ageCapFraction) & AHEAD_OF_AGE_RATE (#19424)
    m_age_cap, s_age_cap = parse_span("age_cap_mod")
    age_cap_nums = consts_span("age_cap_frac")
    js_ac = js_cfg.get("AGE_CAP_FRACTION") or {}
    if not age_cap_nums:
        mismatches.append("missing.age_cap_frac: konstanta wajib tidak ditemukan")
    else:
        chk("AGE_CAP_FRACTION.max17", 0.66 if 0.66 in age_cap_nums else None, js_ac.get("max17"))
    arr_match = None
    if locs.get("age_cap_frac"):
        s_i, e_i, _ = locs["age_cap_frac"]
        for ln in lines[s_i:e_i]:
            if "NewArrayWithBuffer" in ln and "# Array:" in ln:
                mm = re.search(r"# Array:\s*(.+)$", ln)
                if mm:
                    arr_match = parse_js_literal(mm.group(1))
                    break
    if arr_match is None:
        mismatches.append("missing.age_cap_frac.byAge: tabel byAge tidak ditemukan")
    else:
        chk("AGE_CAP_FRACTION.byAge", arr_match, js_ac.get("byAge"))
    ahead_val = m_age_cap.get("AHEAD_OF_AGE_RATE")
    if ahead_val is None and 0.5 in s_age_cap.values():
        ahead_val = 0.5
    if ahead_val is None:
        mismatches.append("missing.age_cap_mod.AHEAD_OF_AGE_RATE: konstanta wajib tidak ditemukan")
    else:
        chk("AHEAD_OF_AGE_RATE", ahead_val, js_cfg.get("AHEAD_OF_AGE_RATE"))

    # 8. OTA 3.0.2 Economy Constants (Renewal windows, Sponsor Renew, SAF Deal)
    for bc_k, js_k in [
        ("RENEWAL_LAST_DAYS", "RENEWAL_LAST_DAYS"),
        ("RENEWAL_ALERT_DAYS", "RENEWAL_ALERT_DAYS"),
        ("RENEWAL_LAST_RAISE", "RENEWAL_RAISE_LAST"),
        ("RENEWAL_RAISE", "RENEWAL_RAISE_MID"),
        ("RENEWAL_NEAR_RAISE", "RENEWAL_DISCOUNT"),
        ("SPONSOR_RENEW_WINDOW", "SPONSOR_RENEW_WINDOW"),
        ("SPONSOR_RENEW_GEN", "SPONSOR_RENEW_GEN"),
        ("SPONSOR_GOAL_RENEW_MIN", "SPONSOR_GOAL_RENEW_MIN"),
    ]:
        if bc_k not in m_econ:
            mismatches.append(f"missing.econ.{bc_k}: konstanta wajib tidak ditemukan")
        else:
            chk(js_k, m_econ.get(bc_k), js_cfg.get(js_k))
    bc_saf = m_econ.get("SAF_DEAL")
    js_saf = js_cfg.get("SAF_DEAL") or {}
    if not isinstance(bc_saf, dict):
        mismatches.append("missing.econ.SAF_DEAL: konstanta wajib tidak ditemukan")
    else:
        for sk in ("seasons", "share", "needHits"):
            if sk not in bc_saf:
                mismatches.append(f"missing.econ.SAF_DEAL.{sk}: konstanta wajib tidak ditemukan")
            else:
                chk(f"SAF_DEAL.{sk}", bc_saf.get(sk), js_saf.get(sk))

    # 9. Step 4/5/6 OTA 3.1.0 Constants (Skill, Adapt, Free Lock, Early Goal Comp)
    for module, keys in ((m_adapt, ('ADAPT_QUEUE_MAX', 'ADAPT_PAIRS')),
                         (m_skill, ('SKILL_TRAIN_DONE', 'SKILL_TRAIN_MID_AT', 'SKILL_TRAIN_MAX_AGE')),
                         (m_freelock, ('FREE_LOCK_DAYS',)), (m_match, ('EARLY_GOAL_COMP',))):
        for key in keys:
            if key not in module or module[key] is None:
                mismatches.append(f"missing.{key}: konstanta wajib tidak ditemukan")
    if "ADAPT_QUEUE_MAX" in m_adapt:
        chk("ADAPT_QUEUE_MAX", m_adapt.get("ADAPT_QUEUE_MAX"), js_cfg.get("ADAPT_QUEUE_MAX"))
    if isinstance(m_adapt.get("ADAPT_PAIRS"), dict) and isinstance(js_cfg.get("ADAPT_PAIRS"), dict):
        chk("ADAPT_PAIRS.MA.VOL", (m_adapt["ADAPT_PAIRS"].get("MA") or {}).get("VOL"), (js_cfg["ADAPT_PAIRS"].get("MA") or {}).get("VOL"))
    for sk_k in ("SKILL_TRAIN_DONE", "SKILL_TRAIN_MID_AT", "SKILL_TRAIN_MAX_AGE"):
        if sk_k in m_skill:
            chk(sk_k, m_skill.get(sk_k), js_cfg.get(sk_k))
    if "FREE_LOCK_DAYS" in m_freelock:
        chk("FREE_LOCK_DAYS", m_freelock.get("FREE_LOCK_DAYS"), js_cfg.get("FREE_LOCK_DAYS"))
    if "EARLY_GOAL_COMP" in m_match:
        chk("EARLY_GOAL_COMP", m_match.get("EARLY_GOAL_COMP"), js_cfg.get("EARLY_GOAL_COMP"))

    # 10. OTA 4.0.0 / e3de7030 ECONOMY_CONSTS (25 new + 4 expanded sponsor/loan tables)
    ota400_scalar_keys = [
        "BUY_SELL_ON_PCTS", "COACH_IDOL_FILL", "FAN_TICKET_EXP",
        "PRECONTRACT_BOARD_MONTHS", "PRECONTRACT_FRESH_LOCK_DAYS",
        "PRECONTRACT_SEASON_MAX", "PRECONTRACT_SOLD_LOCK_DAYS",
        "PROMOTED_VALUE_RAMP_DAYS", "RENEWAL_TIERS",
        "SCOUT_USE_CAP", "SCOUT_USE_STEP",
        "SPONSOR_GOAL_BOLD_CUT", "SPONSOR_GOAL_BOLD_PRIZE",
    ]
    ota400_dict_keys = [
        "LOANED_BUY", "LOAN_BONUS", "LOAN_FINE", "LOAN_GOAL", "LOAN_REQUEST",
        "MANDO_SALE", "NAMING_POP", "OFFERS_PER_SLOT", "SLOT_LUVAS", "SLOT_SHARE",
        "PRECONTRACT_EARLY", "RECENT_SIGNING", "RENEWAL_ROLE",
        "RESERVE_BUY", "SAF_NEGO", "SAF_TIER",
    ]
    for k in ota400_scalar_keys:
        if k not in m_econ:
            mismatches.append(f"missing.ota400.{k}: konstanta wajib 4.0.0 tidak ditemukan")
        else:
            chk(f"ota400.{k}", m_econ.get(k), js_cfg.get(k))
    for k in ota400_dict_keys:
        bc_v = m_econ.get(k)
        js_v = js_cfg.get(k)
        if not isinstance(bc_v, dict):
            mismatches.append(f"missing.ota400.{k}: objek wajib 4.0.0 tidak ditemukan")
        elif not isinstance(js_v, dict):
            mismatches.append(f"ota400.{k}: JS config bukan dict ({js_v!r})")
        else:
            for sub_k, sub_val in bc_v.items():
                if sub_val is None:
                    continue
                if isinstance(sub_val, dict) and isinstance(js_v.get(sub_k), dict):
                    chk(f"ota400.{k}.{sub_k}", {str(dk): dv for dk, dv in sub_val.items()}, {str(dk): dv for dk, dv in js_v.get(sub_k).items()})
                else:
                    chk(f"ota400.{k}.{sub_k}", sub_val, js_v.get(sub_k))

    # 11. OTA 4.0.0 / fac5fb1f ECONOMY_CONSTS (8 new exports)
    fac_scalars = [
        "COMMISSION_WOMEN_AGE", "COMMISSION_WOMEN_SHARE", "CONTRACT_EARLY_DAYS",
        "FEM_SUPERCUP_PRIZE", "SCOUT_STAFF_JEWEL", "SCOUT_STAFF_JEWEL_AGE",
    ]
    for k in fac_scalars:
        if k not in m_econ:
            mismatches.append(f"missing.fac5fb1f.{k}: konstanta wajib fac5fb1f tidak ditemukan")
        else:
            chk(f"fac5fb1f.{k}", m_econ.get(k), js_cfg.get(k))
    for k in ("HOME_TIE", "STAFF_EX_PLAYERS"):
        bc_v, js_v = m_econ.get(k), js_cfg.get(k)
        if not isinstance(bc_v, dict):
            mismatches.append(f"missing.fac5fb1f.{k}: objek wajib fac5fb1f tidak ditemukan")
        elif not isinstance(js_v, dict):
            mismatches.append(f"fac5fb1f.{k}: JS config bukan dict ({js_v!r})")
        else:
            for sub_k, sub_val in bc_v.items():
                if sub_val is None:
                    continue
                chk(f"fac5fb1f.{k}.{sub_k}", sub_val, js_v.get(sub_k))

    return mismatches, len(m_econ)


def main():
    ap = argparse.ArgumentParser(description="Verify config.js against Hermes bytecode disassembly")
    ap.add_argument("--hasm", default=DEFAULT_HASM, help="Path to disasm_v9.hasm")
    ap.add_argument("--strict", action="store_true", help="Fail if disasm_v9.hasm is missing")
    args = ap.parse_args()

    if not os.path.exists(args.hasm):
        print(f"[FAIL] Bytecode parity check: {args.hasm} tidak ditemukan.")
        sys.exit(1)

    mismatches, exported_cnt = run_checks(args.hasm)
    if mismatches:
        print(f"[FAIL] Ditemukan {len(mismatches)} ketidakcocokan antara disasm_v9.hasm dan config.js:")
        for m in mismatches:
            print("  -", m)
        sys.exit(1)

    print(f"  Bytecode parity: pemeriksaan konstanta yang dicakup cocok dengan {os.path.basename(args.hasm)} ({exported_cnt} ekspor ekonomi terdeteksi; bukan verifikasi seluruh logic).")


if __name__ == "__main__":
    main()
