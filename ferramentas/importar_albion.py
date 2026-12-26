"""Importa os dados do mundo do Albion Online para a seção Albion do site.

Lê os arquivos do jogo publicados em github.com/ao-data/ao-bin-dumps, transforma e grava em albion/dados/.
Quando o Albion lançar uma atualização, rode de novo:

    python ferramentas/importar_albion.py            # baixa só o que mudou e regenera os dados
    python ferramentas/importar_albion.py --offline  # usa os arquivos já baixados
    python ferramentas/importar_albion.py --fonte C:/caminho/ao-bin-dumps   # usa uma cópia local

Regra: nada aqui é inventado. Todo número sai dos arquivos do jogo. O que depende de interpretação vai para
"a_confirmar" no meta.json, e o site mostra isso.
"""
import argparse
import collections
import datetime
import hashlib
import math
import json
import sys
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

VERSAO_SCRIPT = 1
REPO = "ao-data/ao-bin-dumps"
RAMO = "master"
RAW = f"https://raw.githubusercontent.com/{REPO}/{RAMO}/"
AGENTE = "asky-albion-importador/1"

RAIZ = Path(__file__).resolve().parent.parent
CACHE = Path(__file__).resolve().parent / ".cache-albion"
SAIDA = RAIZ / "albion" / "dados"

ARQUIVOS = [
    "cluster/world.xml",
    "resourcedistpresets.json",
    "rareresourcedistribution.json",
    "craftingmodifiers.json",
    "factionwarfare.json",
]

# Códigos que aparecem no nome dos arquivos das zonas (ex.: 0201_WRL_SW_AUTO_T5_KPR_ROY.cluster.xml).
BIOMAS = {"SW": "pantano", "FR": "floresta", "HL": "terras_altas", "MN": "montanha", "ST": "estepe",
          "MI": "nevoas", "RO": "estradas"}
# Nos modelos de recursos a montanha é "MT"; nos arquivos das zonas, "MN".
BIOMA_MODELO = {"MN": "MT"}
MONSTROS = {"KPR": "guardioes", "MOR": "morgana", "UND": "mortos_vivos", "HER": "hereges", "AVA": "avalonianos"}
FACCOES = {"Highland": "terras_altas", "Steppe": "estepe", "Forest": "floresta", "Mountain": "montanha",
           "Swamp": "pantano", "Caerleon": "caerleon"}
RECURSOS = {"fiber": "fibra", "hide": "couro", "wood": "madeira", "ore": "minerio", "rock": "pedra"}

# Marcadores do mapa que viram informação da zona. Os demais são contados em meta.json.
MARCADORES = {
    "Castle": "castelo", "Castle_Outpost": "posto_castelo", "Bank": "banco", "Blackmarket_Bank": "banco",
    "LevelMarker_Outland_Bank": "banco", "Marketplace": "mercado", "smuggler_marketplace": "mercado_contrabandista",
    "Blackmarket": "mercado_negro", "Harbor": "porto", "Expedition": "expedicao", "Arena": "arena",
    "LevelMarker_Smugglers_Den": "covil_contrabandistas", "WORLDMAP_MARKER_SMUGGLERS_DEN": "covil_contrabandistas",
    "outlands_teleportation_portal": "portal_teleporte", "hell_hellden_portal": "portal_inferno",
    "IslandMerchant": "mercador_ilhas", "Icon_Gvg_Seasons": "temporada_gvg",
}
CIDADES_REFINO = None
# Marcadores que viram ícone no mapa (os castelos vêm dos territórios, com nome).
PONTOS_NO_MAPA = {"posto_castelo", "portal_teleporte", "portal_inferno", "covil_contrabandistas"}
# As coordenadas de dentro de cada zona ficam giradas em relação ao mapa do mundo (câmera do jogo).
# Calibrado comparando as saídas de cada zona com a direção das vizinhas: ~317°, erro médio ~23°.
GIRO_LOCAL = 317.5  # preenchido com as cidades que têm bônus em craftingmodifiers


def categoria(tipo):
    """Cor da zona pelo tipo que o jogo dá a ela."""
    if tipo.startswith("PLAYERCITY") or tipo == "STARTINGCITY":
        return "cidade"
    if tipo.startswith("OPENPVP_YELLOW"):
        return "amarela"
    if tipo.startswith("OPENPVP_RED"):
        return "vermelha"
    if tipo.startswith("OPENPVP_BLACK"):
        return "preta"
    if tipo.startswith("SAFEAREA") or tipo == "TUTORIAL":
        return "azul"
    return None


# ---------------------------------------------------------------- download com cache

def baixar(caminho, offline, avisos):
    """Baixa um arquivo do repositório, só se ele mudou (ETag). Devolve o caminho local."""
    local = CACHE / caminho
    etag_arq = local.with_name(local.name + ".etag")
    if offline:
        if not local.exists():
            sys.exit(f"Sem cópia local de {caminho}. Rode sem --offline uma vez.")
        return local
    local.parent.mkdir(parents=True, exist_ok=True)
    pedido = urllib.request.Request(RAW + caminho, headers={"User-Agent": AGENTE})
    if local.exists() and etag_arq.exists():
        pedido.add_header("If-None-Match", etag_arq.read_text().strip())
    try:
        with urllib.request.urlopen(pedido, timeout=120) as resp:
            dados = resp.read()
            local.write_bytes(dados)
            if resp.headers.get("ETag"):
                etag_arq.write_text(resp.headers["ETag"])
            print(f"  baixado  {caminho} ({len(dados) // 1024} KB)")
    except urllib.error.HTTPError as erro:
        if erro.code == 304:
            print(f"  igual    {caminho}")
        elif local.exists():
            avisos.append(f"Não consegui baixar {caminho} ({erro.code}); usei a cópia anterior.")
        else:
            sys.exit(f"Erro {erro.code} ao baixar {caminho}.")
    return local


def versao_da_fonte(offline):
    """Commit e data da última atualização do repositório de dados (1 consulta à API do GitHub)."""
    salvo = CACHE / "commit.json"
    if not offline:
        try:
            pedido = urllib.request.Request(f"https://api.github.com/repos/{REPO}/commits/{RAMO}",
                                            headers={"User-Agent": AGENTE, "Accept": "application/vnd.github+json"})
            with urllib.request.urlopen(pedido, timeout=30) as resp:
                c = json.load(resp)
            info = {"commit": c["sha"], "data": c["commit"]["committer"]["date"]}
            CACHE.mkdir(parents=True, exist_ok=True)
            salvo.write_text(json.dumps(info))
            return info
        except (urllib.error.URLError, KeyError, ValueError):
            pass
    if salvo.exists():
        return json.loads(salvo.read_text())
    return {"commit": None, "data": None}


# ---------------------------------------------------------------- leitura

def lista(valor):
    if valor is None or valor == "":
        return []
    return valor if isinstance(valor, list) else [valor]


def ler_encantamento(caminho):
    """Chance de recurso encantado (.0 a .3) por distribuição e tier, em %."""
    dados = json.loads(caminho.read_text(encoding="utf-8"))
    saida = {}
    for dist in lista(dados["RareResourceDistributions"]["RareResourceDistribution"]):
        tiers = {}
        for t in lista(dist.get("Tier")):
            pesos = [int(s["@weight"]) for s in sorted(lista(t["RareState"]), key=lambda s: int(s["@state"]))]
            total = sum(pesos)
            tiers[t.get("@value", "demais")] = [round(p * 100 / total, 2) for p in pesos]
        saida[dist["@name"]] = tiers
    return saida


def ler_modelos(caminho):
    """Modelos de recursos: para cada (tier, bioma, continente, tipo), os recursos e criaturas por faixa."""
    modelos = {}
    for p in json.loads(caminho.read_text(encoding="utf-8"))["presets"]["preset"]:
        recursos = collections.defaultdict(set)
        criaturas = {}
        for faixa in ("high", "medium", "low"):
            bloco = p.get(faixa) or {}
            if not isinstance(bloco, dict):
                continue
            for nome, v in bloco.items():
                for item in lista(v):
                    if nome in RECURSOS and int(item.get("@amount", "0")) > 0:
                        recursos[RECURSOS[nome]].add(int(item["@tier"]))
                    elif nome in ("mobcamp", "roamingmob") and int(item.get("@amount", "0")) > 0:
                        chave = "acampamentos" if nome == "mobcamp" else "errantes"
                        criaturas[chave] = max(criaturas.get(chave, 0), int(item["@tier"]))
        modelos[p["@name"]] = {
            "recursos": {r: sorted(t) for r, t in sorted(recursos.items())},
            "criaturas": criaturas,
        }
    return modelos


def ler_bonus(caminho):
    """Bônus de refino e de fabricação por cidade, pela Zona Preta (bioma + qualidade) e por estrada de Avalon."""
    locais = json.loads(caminho.read_text(encoding="utf-8"))["craftingmodifiers"]["craftinglocation"]
    por_zona, zona_preta = {}, {}
    for loc in locais:
        item = {
            "refino": float(loc.get("refiningbonus", {}).get("@value", 0)),
            "fabricacao": float(loc.get("craftingbonus", {}).get("@value", 0)),
            "especial": {m["@name"]: float(m["@value"]) for m in lista(loc.get("craftingmodifier"))},
        }
        if "@clusterid" in loc:
            por_zona[loc["@clusterid"]] = item
        elif loc.get("@continent") == "OUTLANDS":
            zona_preta.setdefault(loc["@biome"].lower(), {})[loc["@clusterquality"]] = item
    return por_zona, zona_preta


def ler_faccoes(caminho):
    dados = json.loads(caminho.read_text(encoding="utf-8"))["factionwarfare"]
    saida = []
    for f in lista(dados["factions"]["faction"]):
        logo = f.get("logo", {})
        cor = "#{:02x}{:02x}{:02x}".format(int(logo.get("@symbol_r", 0)), int(logo.get("@symbol_g", 0)),
                                           int(logo.get("@symbol_b", 0)))
        saida.append({"id": FACCOES.get(f["@flagging"], f["@flagging"].lower()), "cidade": f["@city"], "cor": cor})
    return saida


def partes_arquivo(arquivo):
    """'0201_WRL_SW_AUTO_T5_KPR_ROY_Q1.cluster.xml' -> dicionário com os códigos."""
    p = arquivo.replace(".cluster.xml", "").split("_")
    info = {"tipo_arq": p[1] if len(p) > 1 else "", "bioma": p[2] if len(p) > 2 else ""}
    for parte in p[3:]:
        if len(parte) == 2 and parte[0] == "T" and parte[1].isdigit():
            info["tier"] = int(parte[1])
        elif parte == "AVA":  # estradas de Avalon: "..._AVA_AVA" (monstros e continente)
            info["monstros"] = info["continente"] = parte
        elif parte in MONSTROS:
            info["monstros"] = parte
        elif parte in ("ROY", "OUT"):
            info["continente"] = parte
        elif len(parte) == 2 and parte[0] == "Q" and parte[1].isdigit():
            info["qualidade"] = parte
    return info



# ---------------------------------------------------------------- mini mapa de cada zona (coordenadas internas)

MINI_MARCADORES = {
    "Bank": "banco", "Blackmarket_Bank": "banco", "LevelMarker_Outland_Bank": "banco",
    "Marketplace": "mercado", "Blackmarket": "mercado_negro", "Harbor": "porto", "Arena": "arena",
    "Expedition": "expedicao", "IslandMerchant": "mercador_ilhas", "Icon_Gvg_Seasons": "temporada_gvg",
    "Castle_Outpost": "posto_castelo", "outlands_teleportation_portal": "portal_teleporte",
    "hell_gate": "portal_inferno", "hell_hellden_portal": "portal_inferno", "hell_dungeon_entrance": "portal_inferno",
    "hell_corrupted_dungeon": "dungeon_corrompida", "dungeon_group": "dungeon_grupo", "dungeon_solo": "dungeon_solo",
    "dungeon_elite": "dungeon_elite", "smuggler_marketplace": "contrabandista", "smuggler_trader": "contrabandista",
    "LevelMarker_Smugglers_Den": "contrabandista", "WORLDMAP_MARKER_SMUGGLERS_DEN": "contrabandista",
    "Ore": "recurso", "Hide": "recurso", "Wood": "recurso", "Fiber": "recurso", "Stone": "recurso",
}
MINI_PREFIXOS = [("Portal_Entrance_", "portal_cidade"), ("Portal_Exit_", "portal_cidade"),
                 ("LevelMarker_Portal_", "portal_cidade"), ("fw_travel_", "viagem_faccao"), ("Outpost_", "posto_faccao"),
                 ("LevelMarker_SR_", "recurso_estatico")]
MINI_MUROS = {"TERRITORY_CASTLE_WALLS": "muro", "FW_TERRITORY_CASTLE_WALLS": "muro",
              "TERRITORY_CASTLE_GATE": "portao", "FW_TERRITORY_CASTLE_GATE": "portao"}
MINI_NPCS = [("FACTIONSTORE_", "loja_faccao"), ("TRADING_OUTPOST_SMUGGLER", "contrabandista"),
             ("COMBATAGENT", "recrutador")]


def minimapa(c, por_id, ignorados):
    """Pontos dentro da zona, nas coordenadas do próprio jogo: [tipo, x, y, detalhe]."""
    def xy(pos):
        a = pos.split()
        return round(float(a[0]), 1), round(float(a[1]), 1)
    pontos, vistos = [], set()

    def por(tipo, pos, detalhe=None, extra=None):
        if not pos:
            return
        x, y = xy(pos)
        chave = (tipo, round(x / 4), round(y / 4))   # evita o mesmo ícone repetido no mesmo lugar
        if chave in vistos:
            return
        vistos.add(chave)
        pontos.append([tipo, x, y] + ([detalhe] if detalhe or extra else []) + ([extra] if extra else []))

    saidas = c.find("exits")
    for e in (saidas if saidas is not None else []):
        alvo = (e.get("targetid") or "").split("@")[-1]
        tt = e.get("targettype")
        if tt == "Cluster" and alvo in por_id:
            por("saida", e.get("pos"), alvo)
        elif tt == "DungeonGroup":
            por("dungeon_grupo", e.get("pos"))
        elif tt == "DungeonSolo":
            por("dungeon_solo", e.get("pos"))
    for m in c.iter("marker"):
        t = m.get("type") or ""
        tipo = MINI_MARCADORES.get(t) or MINI_MUROS.get(t)
        detalhe = None
        if not tipo:
            for pre, nome in MINI_PREFIXOS:
                if t.startswith(pre):
                    tipo, detalhe = nome, t[len(pre):].lower()
                    break
        elif tipo == "recurso":
            detalhe = RECURSOS.get(t.lower().replace("stone", "rock"), t.lower())
        if tipo:
            por(tipo, m.get("pos"), detalhe)
    for t in c.iter("territory"):
        uso = {"Resource": "recurso", "Farm": "fazenda"}.get(t.get("resourcetype"))
        por("castelo" if t.get("territorytype") == "CASTLE" else "torre", t.get("center"), t.get("name"), uso)
    for q in c.iter("questgiver"):
        for pre, nome in MINI_NPCS:
            if (q.get("type") or "").startswith(pre):
                por(nome, q.get("pos"), (q.get("type") or "")[len(pre):].strip("_").lower() or None)
                break
    for o in c.iter("outpost"):
        tipo_posto = o.get("type") or ""
        por("posto", o.get("pos"), "letal" if "LETHAL" in tipo_posto else "seguro" if "SAFE" in tipo_posto else None)
    for mp in c.iter("marketplace"):
        por("mercado", mp.get("pos"))

    def par(nome, padrao):
        return [float(v) for v in (c.get(nome) or padrao).split()]
    return {"min": par("minimapBoundsMin", "-415 -415"), "max": par("minimapBoundsMax", "415 415"), "p": pontos}


# ---------------------------------------------------------------- transformação

def montar(pasta, avisos, a_confirmar):
    enc = ler_encantamento(pasta["rareresourcedistribution.json"])
    modelos = ler_modelos(pasta["resourcedistpresets.json"])
    bonus, bonus_preta = ler_bonus(pasta["craftingmodifiers.json"])
    faccoes = ler_faccoes(pasta["factionwarfare.json"])
    raiz = ET.parse(pasta["cluster/world.xml"]).getroot()
    todos = raiz.find("clusters").findall("cluster")
    por_id = {c.get("id"): c for c in todos}

    zonas, avalon = [], []
    minimapas = {}
    ignorados = collections.Counter()
    sem_modelo, tipos_novos = [], collections.Counter()

    for c in todos:
        tipo = c.get("type", "")
        arq = partes_arquivo(c.get("file", ""))

        if tipo.startswith("TUNNEL") and arq.get("continente") == "AVA":
            b = bonus.get(c.get("id"))
            avalon.append({
                "id": c.get("id"), "nome": c.get("displayname"), "tipo": tipo, "tier": arq.get("tier"),
                "encantamento": c.get("rareresourcedistribution"),
                "bonus": b,
            })
            continue

        if not c.get("worldmapposition"):
            continue
        cat = categoria(tipo)
        if cat is None:
            tipos_novos[tipo] += 1
            continue
        x, y = (float(v) for v in c.get("worldmapposition").split())

        continente = {"ROY": "real", "OUT": "preta"}.get(arq.get("continente"))
        if continente is None:
            continente = "preta" if tipo in ("PLAYERCITY_BLACK_REST", "PLAYERCITY_BLACK_PORTALCITY_NOFURNITURE") \
                else "real"

        zona = {
            "id": c.get("id"), "nome": c.get("displayname"), "cat": cat, "tipo": tipo,
            "tier": arq.get("tier"), "bioma": BIOMAS.get(arq["bioma"]), "continente": continente,
            "qualidade": arq.get("qualidade"), "monstros": MONSTROS.get(arq.get("monstros")),
            "dona": FACCOES.get(c.get("defaultfaction")) if c.get("defaultfaction") else None,
            "x": x, "y": y, "encantamento": c.get("rareresourcedistribution"),
            "tamanho": round(math.sqrt(math.prod(float(v) for v in (c.get("size") or "930 930").split()))),
        }

        # Recursos e criaturas: modelo pelo tier, bioma, continente e tipo da zona.
        tipo_modelo = {"WRL": "WLD", "HBS": "HBS"}.get(arq["tipo_arq"])
        if tipo_modelo and arq.get("tier") and arq.get("continente") in ("ROY", "OUT"):
            nome_modelo = "T{}_{}_{}_{}".format(arq["tier"], BIOMA_MODELO.get(arq["bioma"], arq["bioma"]),
                                                arq["continente"], tipo_modelo)
            if arq.get("qualidade"):
                nome_modelo += "_" + arq["qualidade"]
            modelo = modelos.get(nome_modelo)
            if modelo:
                zona["modelo"] = nome_modelo
                zona["recursos"] = modelo["recursos"]
                zona["criaturas"] = modelo["criaturas"]
            else:
                sem_modelo.append(f"{zona['nome']} ({nome_modelo})")

        # Saídas: zonas vizinhas e entradas de dungeon.
        vizinhas, dungeons = [], collections.Counter()
        ox, oy = (float(v) for v in (c.get("origin") or "-465 -465").split())
        sx, sy = (float(v) for v in (c.get("size") or "930 930").split())

        def local(pos):
            """Posição dentro da zona -> (-1..1, -1..1) a partir do centro."""
            px, py = (float(v) for v in pos.split()[:2])
            return ((px - (ox + sx / 2)) / (max(sx, sy) / 2), (py - (oy + sy / 2)) / (max(sx, sy) / 2))

        pontos = []
        saidas = c.find("exits")
        for e in (saidas if saidas is not None else []):
            alvo = (e.get("targetid") or "").split("@")[-1]
            tt = e.get("targettype")
            if e.get("pos"):
                if tt == "Cluster" and alvo in por_id and por_id[alvo].get("worldmapposition"):
                    pontos.append(("saida", local(e.get("pos")), None))
                elif tt in ("DungeonGroup", "DungeonSolo"):
                    pontos.append(("dungeon_grupo" if tt == "DungeonGroup" else "dungeon_solo", local(e.get("pos")), None))
            if tt == "Cluster" and alvo in por_id and por_id[alvo].get("worldmapposition"):
                if alvo not in vizinhas:
                    vizinhas.append(alvo)
            elif tt == "DungeonGroup":
                dungeons["grupo"] += 1
            elif tt == "DungeonSolo":
                dungeons["solo"] += 1
        zona["vizinhas"] = vizinhas
        if dungeons:
            zona["dungeons"] = dict(dungeons)

        # Marcadores: castelos, bancos, mercados, portais etc.
        marc = collections.Counter()
        recurso_estatico = set()
        for m in c.iter("marker"):
            t = m.get("type")
            if not t:
                continue
            if t in MARCADORES:
                marc[MARCADORES[t]] += 1
                if MARCADORES[t] in PONTOS_NO_MAPA and m.get("pos"):
                    pontos.append((MARCADORES[t], local(m.get("pos")), None))
            elif t.startswith("LevelMarker_SR_"):
                # ex.: LevelMarker_SR_T56_Ore -> área de recurso estático T5–T6 de minério
                _, _, faixa, rec = t.split("_", 3)
                recurso_estatico.add(f"{faixa}:{rec.lower()}")
            else:
                ignorados[t] += 1
        if marc:
            zona["locais"] = dict(sorted(marc.items()))
        if recurso_estatico:
            zona["recurso_estatico"] = sorted(recurso_estatico)

        terr = [{"nome": t.get("name"), "tipo": t.get("territorytype")} for t in c.iter("territory")]
        for t in c.iter("territory"):
            if t.get("center"):
                tipo_t = "castelo" if t.get("territorytype") == "CASTLE" else "torre"
                pontos.append((tipo_t, local(t.get("center")), t.get("name")))
        zona["_pontos"] = pontos
        if terr:
            zona["territorios"] = terr
        if c.get("id") in bonus:
            zona["bonus"] = bonus[c.get("id")]
        minimapas[c.get("id")] = minimapa(c, por_id, ignorados)
        zonas.append(zona)

    # Distância (em zonas) até cada cidade que tem bônus de refino, pelas saídas.
    ids = {z["id"] for z in zonas}
    grafo = {z["id"]: set(z["vizinhas"]) for z in zonas}
    for z in zonas:  # garante ida e volta
        for v in z["vizinhas"]:
            grafo.setdefault(v, set()).add(z["id"])
    cidades_refino = [i for i in bonus if i in ids]
    dist = {}
    for cid in cidades_refino:
        vistos, fila = {cid: 0}, collections.deque([cid])
        while fila:
            atual = fila.popleft()
            for v in grafo.get(atual, ()):
                if v not in vistos:
                    vistos[v] = vistos[atual] + 1
                    fila.append(v)
        dist[cid] = vistos
    for z in zonas:
        d = {cid: dist[cid][z["id"]] for cid in cidades_refino if z["id"] in dist[cid]}
        if d:
            z["distancia_cidades"] = d

    cidades = []
    for cid, b in bonus.items():
        if cid.startswith("TNL-"):
            continue
        c = por_id.get(cid)
        if c is None:
            avisos.append(f"Cidade {cid} tem bônus mas não está no mapa.")
            continue
        arq = partes_arquivo(c.get("file", ""))
        cidades.append({
            "id": cid, "nome": c.get("displayname"), "tipo": c.get("type"), "bioma": BIOMAS.get(arq["bioma"]),
            "no_mapa": bool(c.get("worldmapposition")), "bonus": b,
            "faccao": next((f["id"] for f in faccoes if f["cidade"] == cid), None),
        })

    # Facções: territórios que cada uma tem por padrão nos dados do jogo.
    donos = collections.Counter(z["dona"] for z in zonas if z.get("dona"))
    for f in faccoes:
        f["territorios_padrao"] = donos.get(f["id"], 0)
        f["cidade_nome"] = por_id[f["cidade"]].get("displayname") if f["cidade"] in por_id else None

    # Validações e transparência.
    if sem_modelo:
        avisos.append(f"{len(sem_modelo)} zonas sem modelo de recursos: " + ", ".join(sem_modelo[:10]))
    if tipos_novos:
        avisos.append("Tipos de zona novos (não mostrados, a classificar): " +
                      ", ".join(f"{t} ({n})" for t, n in tipos_novos.most_common()))
    abertas = [z for z in zonas if z["cat"] in ("azul", "amarela", "vermelha", "preta")]
    sem_rec = [z["nome"] for z in abertas if "recursos" not in z and z["cat"] != "azul"]
    if sem_rec:
        avisos.append(f"{len(sem_rec)} zonas abertas sem recursos: " + ", ".join(sem_rec[:10]))

    a_confirmar.extend([
        "Chance de encantado: nas tabelas do jogo, a linha sem número de tier foi tratada como a regra dos "
        "tiers que não aparecem listados.",
        "Bioma 'MN' no nome dos arquivos das zonas tratado como Montanha (os modelos de recursos usam 'MT').",
        "Formato das zonas no mapa: o jogo só informa o centro e o tamanho de cada zona; o contorno e a costa são desenhados pelo site.",
        "Baús: os arquivos do mundo não dizem onde ficam os baús de cada zona.",
        "Bônus da Zona Preta por bioma e qualidade: o arquivo do jogo não diz a quem se aplica; o site mostra como "
        "bônus de refúgios (hideouts) construídos na zona.",
        "Mini mapa das cidades: enquadrado só na parte com pontos, porque a área informada pelo jogo é bem maior.",
        "Terreno dos mini mapas (água, estradas, prédios, pesca, criaturas): montado a partir das peças de cada zona nos "
        "arquivos do jogo. Árvores e relevo pintados direto no chão do jogo não vêm nesses arquivos, então parte do enfeite é desenhada pelo site.",
        "Posição de castelos, torres, dungeons, portais e estradas dentro de cada zona: aproximada. O jogo dá a "
        "posição dentro da zona; o giro até o mapa do mundo foi calibrado pelas saídas (erro médio de ~23°).",
    ])

    return {
        "zonas": zonas, "avalon": avalon, "cidades": cidades, "faccoes": faccoes,
        "encantamento": enc, "bonus_zona_preta": bonus_preta,
        "marcadores_ignorados": dict(ignorados.most_common()),
        "minimapas": {
            "zonas": minimapas,
            # nome de todo lugar para onde alguma saída leva (inclusive mercados, salões e covis fora do mapa)
            "nomes": {p[3]: por_id[p[3]].get("displayname") for m in minimapas.values() for p in m["p"]
                      if p[0] == "saida" and p[3] in por_id},
        },
    }


# ---------------------------------------------------------------- contorno das zonas no mapa

RAIO_ZONA = 13.5   # alcance máximo de uma zona de tamanho comum a partir do centro (unidades do mapa do jogo)
TAMANHO_COMUM = 930.0  # lado (em metros do jogo) da zona mais comum; zonas maiores ganham célula maior


def recortar(poligono, ponto, normal):
    """Mantém a parte do polígono onde (v - ponto) · normal <= 0 (Sutherland–Hodgman)."""
    def lado(v):
        return (v[0] - ponto[0]) * normal[0] + (v[1] - ponto[1]) * normal[1]
    saida = []
    for i, atual in enumerate(poligono):
        anterior = poligono[i - 1]
        la, lb = lado(anterior), lado(atual)
        if lb <= 0:
            if la > 0:
                t = la / (la - lb)
                saida.append((anterior[0] + t * (atual[0] - anterior[0]), anterior[1] + t * (atual[1] - anterior[1])))
            saida.append(atual)
        elif la <= 0:
            t = la / (la - lb)
            saida.append((anterior[0] + t * (atual[0] - anterior[0]), anterior[1] + t * (atual[1] - anterior[1])))
    return saida


def desenhar_formas(zonas):
    """Célula de cada zona, encostada nas vizinhas, com o tamanho proporcional ao da zona no jogo.

    É um diagrama de potência (Voronoi com pesos): a divisa entre duas zonas fica mais perto da menor.
    Nas bordas do continente a célula termina num arco, formando a costa. O jogo só informa o centro e o
    tamanho de cada zona; o contorno é nosso."""
    lados = 32
    for z in zonas:
        z["_r"] = RAIO_ZONA * min(max(z.get("tamanho", TAMANHO_COMUM) / TAMANHO_COMUM, 0.8), 1.25)
    for z in zonas:
        x, y, r = z["x"], z["y"], z["_r"]
        poligono = [(x + r * math.cos(2 * math.pi * i / lados), y + r * math.sin(2 * math.pi * i / lados))
                    for i in range(lados)]
        for o in zonas:
            if o is z:
                continue
            dx, dy = o["x"] - x, o["y"] - y
            d = math.hypot(dx, dy)
            if d == 0 or d > r + o["_r"]:
                continue
            a = (d * d + r * r - o["_r"] ** 2) / (2 * d)   # distância do centro até a divisa
            poligono = recortar(poligono, (x + dx / d * a, y + dy / d * a), (dx, dy))
            if not poligono:
                break
        z["forma"] = [[round(px, 1), round(py, 1)] for px, py in poligono]
        posicionar_pontos(z, poligono)
    for z in zonas:
        del z["_r"]


def dentro(poligono, px, py):
    """Ponto dentro do polígono (raio cruzando as arestas)."""
    d = False
    for i, (ax, ay) in enumerate(poligono):
        bx, by = poligono[i - 1]
        if (ay > py) != (by > py) and px < (bx - ax) * (py - ay) / (by - ay) + ax:
            d = not d
    return d


def posicionar_pontos(z, poligono):
    """Leva castelos, dungeons, portais e saídas de estrada para o mapa do mundo (posição aproximada)."""
    giro = math.radians(GIRO_LOCAL)
    cg, sg = math.cos(giro), math.sin(giro)
    alcance = z["_r"] * 0.82
    saida = []
    for tipo, (lx, ly), nome in z.pop("_pontos", []):
        wx, wy = lx * cg - ly * sg, lx * sg + ly * cg
        f = 1.0
        while f > 0.2 and not dentro(poligono, z["x"] + wx * alcance * f, z["y"] + wy * alcance * f):
            f -= 0.08   # se cair fora da célula, puxa para dentro
        ponto = {"t": tipo, "x": round(z["x"] + wx * alcance * f, 1), "y": round(z["y"] + wy * alcance * f, 1)}
        if nome:
            ponto["nome"] = nome
        saida.append(ponto)
    if saida:
        z["pontos"] = saida


def gravar(nome, dados):
    caminho = SAIDA / nome
    texto = json.dumps(dados, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    caminho.write_text(texto, encoding="utf-8")
    print(f"  gravado  albion/dados/{nome} ({len(texto.encode()) // 1024} KB)")
    return texto


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--offline", action="store_true", help="não baixa nada, usa a cópia em cache")
    ap.add_argument("--fonte", help="pasta com uma cópia local do ao-bin-dumps")
    args = ap.parse_args()

    avisos, a_confirmar = [], []
    print("Lendo os arquivos do jogo...")
    if args.fonte:
        base = Path(args.fonte)
        pasta = {a: base / a for a in ARQUIVOS}
        faltando = [a for a, p in pasta.items() if not p.exists()]
        if faltando:
            sys.exit("Faltam arquivos na pasta: " + ", ".join(faltando))
        fonte = {"commit": None, "data": None}
    else:
        pasta = {a: baixar(a, args.offline, avisos) for a in ARQUIVOS}
        fonte = versao_da_fonte(args.offline)

    print("Transformando...")
    dados = montar(pasta, avisos, a_confirmar)

    desenhar_formas(dados["zonas"])

    SAIDA.mkdir(parents=True, exist_ok=True)
    textos = [
        gravar("zonas.json", dados["zonas"]),
        gravar("avalon.json", dados["avalon"]),
        gravar("cidades.json", {"cidades": dados["cidades"], "bonus_zona_preta": dados["bonus_zona_preta"]}),
        gravar("faccoes.json", dados["faccoes"]),
        gravar("encantamento.json", dados["encantamento"]),
        gravar("minimapas.json", dados["minimapas"]),
    ]

    # A data de importação só muda quando algum dado mudou de verdade.
    impressao = hashlib.sha256("".join(textos).encode()).hexdigest()[:16]
    gerado_em = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
    anterior = SAIDA / "meta.json"
    if anterior.exists():
        try:
            velho = json.loads(anterior.read_text(encoding="utf-8"))
            if velho.get("impressao") == impressao:
                gerado_em = velho["gerado_em"]
                print("  (nenhum dado mudou desde a última importação)")
        except (ValueError, KeyError):
            pass

    contagem = collections.Counter(z["cat"] for z in dados["zonas"])
    meta = {
        "versao_script": VERSAO_SCRIPT,
        "impressao": impressao,
        "gerado_em": gerado_em,
        "fonte": {"repositorio": REPO, **fonte},
        "contagem": {**dict(contagem), "avalon": len(dados["avalon"]), "cidades_com_bonus": len(dados["cidades"])},
        "a_confirmar": a_confirmar,
        "avisos": avisos,
        "marcadores_ignorados": dados["marcadores_ignorados"],
    }
    gravar("meta.json", meta)

    print("\nResumo:", ", ".join(f"{k}: {v}" for k, v in meta["contagem"].items()))
    for a in avisos:
        print("  AVISO:", a)
    print("Pronto. Dados do jogo de", fonte.get("data") or "data desconhecida")


if __name__ == "__main__":
    main()
