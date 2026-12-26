"""Importa o "terreno" de cada zona e cidade do Albion a partir dos arquivos públicos do jogo (ao-data/ao-bin-dumps).

Cada zona do jogo é montada com "peças" (templates). Este script lê quais peças cada zona usa e onde ficam, e
transforma o conteúdo delas em dados simples para o site desenhar com o NOSSO estilo:
  - água (rios, lagos, mar), estradas e pontes, relevo (penhascos e planaltos), muralhas;
  - árvores, rochas, pontos de recurso, pontos de pesca, grupos de criaturas;
  - nas cidades: prédios, serviços (banco, mercado...) e os terrenos para construção.
Nada de imagem do jogo é usado: só posições e nomes de peças.

Uso (depois do importar_albion.py):
    python ferramentas/importar_albion_terreno.py            # baixa o que faltar (uns 60 MB, fica em cache)
    python ferramentas/importar_albion_terreno.py --offline  # usa só o cache

Saída: albion/dados/terreno/<id da zona>.json e albion/dados/terreno/resumo.json
Só usa a biblioteca padrão do Python.
"""
import argparse
import hashlib
import collections
import json
import math
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
CACHE = RAIZ / "ferramentas" / ".cache-albion"
DADOS = RAIZ / "albion" / "dados"
SAIDA = DADOS / "terreno"
REPO = "ao-data/ao-bin-dumps"
AGENTE = "asky-albion-importador/1"
PASTA_DA_CATEGORIA = {"azul": "GREEN", "amarela": "GREEN", "cidade": "GREEN", "vermelha": "RED", "preta": "DEAD"}
CELULAS = 120   # a zona vira uma grade de 120 x 120 quadradinhos para água, estradas etc.


# ---------------------------------------------------------------- download com cache

def baixar(url, destino, offline):
    if destino.exists():
        return destino
    if offline:
        raise SystemExit(f"Falta no cache: {destino.relative_to(RAIZ)} (rode sem --offline)")
    destino.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": AGENTE})
    with urllib.request.urlopen(req, timeout=90) as r:
        dados = r.read()
    destino.write_bytes(dados)
    return destino


def lista_de_arquivos(commit, offline):
    destino = CACHE / f"arvore-{commit[:12]}.json"
    url = f"https://api.github.com/repos/{REPO}/git/trees/{commit}?recursive=1"
    baixar(url, destino, offline)
    return {x["path"] for x in json.loads(destino.read_text(encoding="utf-8"))["tree"]}


# ---------------------------------------------------------------- classificação das peças

SAZONAL = re.compile(r"^_?(HALLOWEEN|XMAS|EASTER|ANNIVERSARY|CHRISTMAS)")
MEDIDA = re.compile(r"(\d+)[xX](\d+)")

def tipo_da_peca(nome):
    n = nome.upper()
    if SAZONAL.match(n) or "BLOCKER" in n or "INVISIBLE" in n or "NOCLICK" in n and "GROUND" in n:
        return None
    if "SEALEVEL" in n or "OCEAN" in n:
        return "mar"
    if "BRIDGE" in n:
        return "ponte"
    if "DECO_ISLAND" in n:
        return None
    if re.search(r"WATER|RIVER|FORD|LAKE|POND|SWAMPWATER", n):
        return "agua"
    if re.search(r"ROAD|WALKWAY|BOARDWALK|PLANKS|STREET|PAVEMENT|STAIRS", n) and "RUIN_ROAD" not in n:
        return "estrada"
    if re.search(r"CITYWALL|CITY_WALL|CASTLE_WALL|STOCKADE|FORT_WALL|PALISADE|WALL_STRAIGHT|WALL_CORNER", n) and "PLATEAU" not in n:
        return "muro"
    if re.search(r"PLATEAU|CLIFF|HILL_\d+M|_HILL_|MOUNTAIN_WALL", n):
        return "relevo"
    if re.search(r"CITY_BUILDING|HOUSE|SHANTY|TOWER|HALL_OF|CHURCH|TEMPLE|WINDMILL|BARN|TENT|STALL|STATUE|LIGHTHOUSE|BUILDING", n):
        return "predio"
    if "TREE" in n and "FALLEN" not in n:
        return "arvore"
    if re.search(r"ROCK|BOULDER|STONE_LARGE", n):
        return "rocha"
    return None


def medida(nome, padrao):
    m = MEDIDA.search(nome)
    return (int(m.group(1)), int(m.group(2))) if m else padrao


PADRAO_MEDIDA = {"mar": (30, 30), "agua": (10, 10), "ponte": (10, 10), "estrada": (10, 10)}


# ---------------------------------------------------------------- leitura de um template

_cache_tpl = {}

def ler_template(caminho):
    """Lista de peças do template: (nome, x, z, giro, id_da_camada, camada_sazonal, filhos)."""
    if caminho in _cache_tpl:
        return _cache_tpl[caminho]
    raiz = ET.parse(caminho).getroot()
    pecas = []

    def andar(no, camada, sazonal):
        for filho in no:
            tag = filho.tag
            if tag == "layer":
                andar(filho, filho.get("id"), sazonal or bool(filho.get("flags")))
            elif tag in ("tile", "compoundtile"):
                pos = (filho.get("pos") or "0 0 0").split()
                if len(pos) < 3:
                    continue
                giro = float(filho.get("roty") or 0)
                if filho.get("rot"):
                    giro = float(filho.get("rot").split()[1]) if len(filho.get("rot").split()) == 3 else giro
                pecas.append((filho.get("name") or "", float(pos[0]), float(pos[2]), giro, camada, sazonal, list(filho)))
            else:
                andar(filho, camada, sazonal)

    andar(raiz, None, False)
    _cache_tpl[caminho] = pecas
    return pecas


# ---------------------------------------------------------------- uma zona

class Grade:
    def __init__(self, origem, tamanho):
        self.ox, self.oz = origem
        self.passo = max(tamanho) / CELULAS
        self.camadas = collections.defaultdict(set)

    def marcar(self, camada, x, z, w, h):
        p = self.passo
        i0, i1 = int((x - w / 2 - self.ox) / p), int((x + w / 2 - self.ox) / p)
        j0, j1 = int((z - h / 2 - self.oz) / p), int((z + h / 2 - self.oz) / p)
        for i in range(max(0, i0), min(CELULAS, i1 + 1)):
            for j in range(max(0, j0), min(CELULAS, j1 + 1)):
                self.camadas[camada].add((j, i))

    def corridas(self, camada):
        """[linha, coluna inicial, comprimento, ...] — formato compacto."""
        saida = []
        por_linha = collections.defaultdict(list)
        for j, i in self.camadas[camada]:
            por_linha[j].append(i)
        for j in sorted(por_linha):
            cols = sorted(por_linha[j])
            ini = ant = cols[0]
            for c in cols[1:] + [None]:
                if c is not None and c == ant + 1:
                    ant = c
                    continue
                saida += [j, ini, ant - ini + 1]
                if c is not None:
                    ini = ant = c
        return saida


def poucos(pontos, distancia, maximo):
    """Tira pontos muito próximos e limita a quantidade (para o desenho ficar leve)."""
    vistos, saida = set(), []
    for p in pontos:
        chave = (round(p[0] / distancia), round(p[1] / distancia))
        if chave in vistos:
            continue
        vistos.add(chave)
        saida.append(p)
    if len(saida) > maximo:
        passo = len(saida) / maximo
        saida = [saida[int(k * passo)] for k in range(maximo)]
    return saida


def criatura(nome):
    n = re.sub(r"^SpawnPoint_|_BASE$", "", nome)
    n = re.sub(r"^(RANDOM_)?(STATIC_)?", "", n)
    return n


def agrupar(spawns, raio=22):
    grupos = []
    for x, z, nome in spawns:
        for g in grupos:
            if math.hypot(g["x"] - x, g["z"] - z) < raio:
                g["n"] += 1
                g["tipos"][nome] += 1
                g["sx"] += x
                g["sz"] += z
                g["x"], g["z"] = g["sx"] / g["n"], g["sz"] / g["n"]
                break
        else:
            grupos.append({"x": x, "z": z, "sx": x, "sz": z, "n": 1, "tipos": collections.Counter({nome: 1})})
    return [[round(g["x"]), round(g["z"]), g["n"], [k for k, _ in g["tipos"].most_common(4)]] for g in grupos]


def estradas_do_mundo(no):
    """Estradas da zona como o jogo as liga (nós e ligações), em segmentos [x1, z1, x2, z2]."""
    segs = []
    if no is None:
        return segs
    for r in no.iter("roads"):
        nos = [[float(v) for v in p.split()] for p in (r.get("nodes") or "").split(";") if p.strip()]
        for par in (r.get("links") or "").split(";"):
            a = par.split()
            if len(a) == 2 and int(a[0]) < len(nos) and int(a[1]) < len(nos):
                (x1, z1), (x2, z2) = nos[int(a[0])][:2], nos[int(a[1])][:2]
                segs.append([round(x1), round(z1), round(x2), round(z2)])
    return segs


def montar_zona(zona, cluster, arquivos, base_tpl, no_mundo):
    raiz = ET.parse(cluster).getroot()
    origem = [float(v) for v in (raiz.get("origin") or "-465 -465").split()]
    tam = [float(v) for v in (raiz.get("size") or "930 930").split()]
    grade = Grade(origem, tam)
    pasta = PASTA_DA_CATEGORIA.get(zona["cat"], "GREEN")
    pontos = collections.defaultdict(list)
    tracos = collections.defaultdict(list)
    spawns, acoes, terrenos = [], [], []

    for inst in raiz.iter("templateinstance"):
        ref = inst.get("ref")
        caminho = None
        for p in [pasta, "GREEN", "RED", "DEAD", "NONE"]:
            if f"templates/{p}/{ref}.template.xml" in arquivos:
                caminho = base_tpl / p / f"{ref}.template.xml"
                break
        if caminho is None or not caminho.exists():
            continue
        px, _, pz = [float(v) for v in inst.get("pos", "0 0 0").split()]
        giro_inst = float(inst.get("rot") or 0)
        a = math.radians(giro_inst)
        ca, sa = math.cos(a), math.sin(a)
        ativas = {c.get("id") for c in inst.findall("activelayer")}
        for nome, x, z, giro, camada, sazonal, filhos in ler_template(caminho):
            if sazonal or (camada is not None and camada not in ativas):
                continue
            wx, wz = px + x * ca + z * sa, pz - x * sa + z * ca
            g = (giro + giro_inst) % 360
            tags = {f.tag: f for f in filhos}
            if nome.startswith("FishingZone_"):
                partes = nome.split("_")
                agua = "mar" if "OCEAN" in nome else "doce"
                tipo = "base" if "BASE" in nome else ("tesouro" if "TREASURE" in nome else "chefe" if "BOSS" in nome
                                                      else "cardume" if "SWARM" in nome else "peixe")
                pontos["pesca"].append((wx, wz, agua, tipo))
                continue
            if "resourcenode" in tags:
                r = tags["resourcenode"]
                pontos["recurso"].append((wx, wz, r.get("resourcetype"), r.get("nodetype")))
                continue
            if "mobspawnpoint" in tags and nome.startswith("SpawnPoint_"):
                spawns.append((wx, wz, criatura(nome)))
                continue
            if "realestate" in tags:
                r = tags["realestate"]
                pp = [float(v) for v in r.get("platepos", "0 0 0").split()]
                lx, lz = pp[0], pp[2]
                tx, tz = px + lx * ca + lz * sa, pz - lx * sa + lz * ca
                w, h = [float(v) for v in r.get("size", "20 20").split()]
                if giro_inst % 180:
                    w, h = h, w
                terrenos.append([round(tx, 1), round(tz, 1), w, h, r.get("locationquality") or ""])
                continue
            if "actionbuilding" in tags and re.search(r"FORT_|FWFORT_|CASTLEGATE|FORTIFICATION", nome):
                tracos["muro"].append((wx, wz, g, 10))   # muralhas e portões dos fortes
                continue
            if "actionbuilding" in tags:
                acoes.append([round(wx, 1), round(wz, 1), re.sub(r"^(SWAMP|FOREST|HIGHLAND|MOUNTAIN|STEPPE|MISTS|ROADS)_(GREEN|RED|DEAD)_", "", nome)])
                continue
            tipo = tipo_da_peca(nome)
            if tipo in ("mar", "agua", "ponte", "estrada"):
                w, h = medida(nome, PADRAO_MEDIDA[tipo])
                # placas de água muito grandes ficam por baixo do chão (enchimento): não são rio de verdade
                if tipo == "agua" and max(w, h) >= 40:
                    continue
                if round(g / 90) % 2:
                    w, h = h, w
                grade.marcar("estrada" if tipo == "ponte" else tipo, wx, wz, w, h)
            elif tipo in ("relevo", "muro"):
                comp = max(medida(nome, (10, 10)))
                tracos[tipo].append((wx, wz, g, comp))
            elif tipo == "predio":
                w, h = medida(nome, (14, 10) if "SMALL" not in nome.upper() else (8, 6))
                pontos["predio"].append((wx, wz, g, w, h))
            elif tipo in ("arvore", "rocha"):
                pontos[tipo].append((wx, wz))

    arred = lambda v: round(v)
    saida = {
        "origem": origem, "passo": round(grade.passo, 3), "n": CELULAS,
        "agua": grade.corridas("agua"), "mar": grade.corridas("mar"), "estrada": grade.corridas("estrada"),
        "relevo": [[arred(x), arred(z), arred(g), c] for x, z, g, c in poucos(tracos["relevo"], 5, 1600)],
        "muro": [[arred(x), arred(z), arred(g), c] for x, z, g, c in poucos(tracos["muro"], 4, 1400)],
        "arvore": [[arred(x), arred(z)] for x, z in poucos(pontos["arvore"], 7, 650)],
        "rocha": [[arred(x), arred(z)] for x, z in poucos(pontos["rocha"], 9, 220)],
        "predio": [[arred(x), arred(z), arred(g), w, h] for x, z, g, w, h in poucos(pontos["predio"], 3, 900)],
        "recurso": [[arred(x), arred(z), t, d] for x, z, t, d in pontos["recurso"]],
        "pesca": [[arred(x), arred(z), a, t] for x, z, a, t in poucos([p for p in pontos["pesca"] if p[3] != "base"], 6, 300)],
        "area_pesca": [[arred(x), arred(z), a] for x, z, a, t in poucos([p for p in pontos["pesca"] if p[3] == "base"], 12, 200)],
        "criaturas": agrupar(spawns),
        "servicos": acoes,
        "estradas": estradas_do_mundo(no_mundo),
        "terrenos": terrenos,
    }
    pesca = collections.Counter()
    for _, _, a, t in pontos["pesca"]:
        if t != "base":
            pesca[a] += 1
            if t in ("cardume", "tesouro", "chefe"):
                pesca[t] += 1
    resumo = {
        "pesca_doce": pesca["doce"], "pesca_mar": pesca["mar"], "cardumes": pesca["cardume"],
        "tesouros": pesca["tesouro"] + pesca["chefe"], "agua": len(grade.camadas["agua"]) + len(grade.camadas["mar"]),
        "criaturas": len(spawns), "grupos_criaturas": len(saida["criaturas"]), "terrenos": len(terrenos),
    }
    return saida, resumo


# ---------------------------------------------------------------- principal

def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--offline", action="store_true", help="não baixa nada; usa só o cache")
    args = ap.parse_args()
    meta = json.loads((DADOS / "meta.json").read_text(encoding="utf-8"))
    commit = meta["fonte"]["commit"]
    zonas = json.loads((DADOS / "zonas.json").read_text(encoding="utf-8"))
    world = CACHE / "cluster" / "world.xml"
    if not world.exists():
        raise SystemExit("Rode antes: python ferramentas/importar_albion.py")
    raiz = ET.parse(world).getroot()
    nos_mundo = {c.get("id"): c for c in raiz.find("clusters").findall("cluster")}
    arquivo_de = {k: c.get("file") for k, c in nos_mundo.items()}

    print(f"Fonte: {REPO} @ {commit[:12]}")
    arquivos = lista_de_arquivos(commit, args.offline)
    raw = f"https://raw.githubusercontent.com/{REPO}/{commit}/"

    print("Baixando a planta de cada zona...")
    clusters = {z["id"]: CACHE / "cluster" / arquivo_de[z["id"]] for z in zonas if arquivo_de.get(z["id"])}
    with ThreadPoolExecutor(12) as ex:
        list(ex.map(lambda p: baixar(raw + "cluster/" + p.name, p, args.offline), clusters.values()))

    precisa = set()
    for z in zonas:
        if z["id"] not in clusters:
            continue
        for inst in ET.parse(clusters[z["id"]]).getroot().iter("templateinstance"):
            for p in [PASTA_DA_CATEGORIA.get(z["cat"], "GREEN"), "GREEN", "RED", "DEAD", "NONE"]:
                caminho = f"templates/{p}/{inst.get('ref')}.template.xml"
                if caminho in arquivos:
                    precisa.add(caminho)
                    break
    print(f"Baixando {len(precisa)} peças (fica no cache; só a primeira vez demora)...")
    with ThreadPoolExecutor(12) as ex:
        list(ex.map(lambda c: baixar(raw + c, CACHE / c, args.offline), sorted(precisa)))

    SAIDA.mkdir(parents=True, exist_ok=True)
    resumo = {}
    total = 0
    impressao = hashlib.sha1()
    for k, z in enumerate(zonas, 1):
        if z["id"] not in clusters:
            continue
        dados, resumo[z["id"]] = montar_zona(z, clusters[z["id"]], arquivos, CACHE / "templates", nos_mundo.get(z["id"]))
        texto = json.dumps(dados, ensure_ascii=False, separators=(",", ":"))
        (SAIDA / f"{z['id']}.json").write_text(texto, encoding="utf-8")
        total += len(texto)
        impressao.update(texto.encode("utf-8"))
        if k % 50 == 0:
            print(f"  {k} de {len(zonas)} zonas")
    (SAIDA / "resumo.json").write_text(json.dumps({"fonte": commit, "impressao": impressao.hexdigest()[:12], "zonas": resumo}, ensure_ascii=False,
                                                  separators=(",", ":")), encoding="utf-8")
    com_pesca = sum(1 for r in resumo.values() if r["pesca_doce"] or r["pesca_mar"])
    print(f"Pronto: {len(resumo)} zonas, {total / 1e6:.1f} MB no total; {com_pesca} zonas com pontos de pesca.")


if __name__ == "__main__":
    sys.exit(main())
