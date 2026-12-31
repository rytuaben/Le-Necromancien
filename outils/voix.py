#!/usr/bin/env python3
"""Prépare les enregistrements de Ben : coupe les silences, égalise le volume, convertit en MP3
et écrit voix/voix.json.

Usage : python3 outils/voix.py DOSSIER [DOSSIER…]   (ffmpeg et numpy requis)

« 45.aac », « 45a.aac », « 45b.aac » : versions de la phrase 45, tirées au hasard.
Les autres noms sont dans SPECIAUX ; ceux qui n'y sont pas sont signalés et laissés de côté.
"""
import json, re, subprocess, sys, unicodedata
from pathlib import Path
import numpy as np

# Enregistrements écartés par Ben (mauvaise formulation) : jamais repris.
ECARTES = {'72a'}

SPECIAUX = {
    '01a': 'nuit-1',
    '02 mort pendant la nuit': 'lever-mort',
    'annonce des résultats 1re nuit': 'vote-resultat-1',
    'résultats des votes': 'vote-ecoule',
    'second vote': 'second-vote',
    'résultats vote a': '39b',
    'révélation du choix du maire': '40b',
    '03 suite': 'garde-suite',
    '07 suite fille de joie': 'necromancien-fille',
    '09 suite': 'necromancien-dodo',  # ancienne version commune, voir COMMUN
    '09 suite fille de joie': 'necromancien-dodo-fille',
    '09 suite succube': 'necromancien-dodo-succube',
    '07 suite succube': 'necromancien-succube',
    '10 (1re nuit)': 'ermite-1',
    '10 (2e nuit)': 'ermite-2',
    '14 (1re fois)': 'infectes-1',
    '15 (1re nuit)': 'infectes-bis-1',
    '17 (suite, 1er réveil)': 'tavernier-suite',
    '19 (suite, pour le premier reveil)': 'sorciere-suite',
    '21 (suite première nuit)': 'savant-fou-suite',
    '23 (suite 1er réveil)': 'corbeau-suite',
    '25 (suite 1er réveil)': 'aveugle-suite',
    '70 (si Devo debla servante)': '52b',
    'annonce 2 minutes avant la clôture du vote': 'vote-120',
    'annonce 1 minutes avant la clôture du vote': 'vote-60',
    'annonce 30 secondes avant la clôture du vote': 'vote-30',
    "43 et 44 (à jouer après l'annonce de l'ermite": '43',
}
# Un son commun sert tant que la version propre à chaque cas n'est pas enregistrée.
COMMUN = {'necromancien-dodo': ['necromancien-dodo-fille', 'necromancien-dodo-succube']}
TAUX = 44100
NIVEAU = -18.0  # LUFS


def lire(f):
    brut = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(f), '-ac', '1', '-ar', str(TAUX), '-f', 'f32le', '-'],
                          check=True, capture_output=True).stdout
    return np.frombuffer(brut, np.float32)


def couper(x):
    pas = TAUX // 50  # 20 ms
    n = len(x) // pas
    db = 20 * np.log10(np.sqrt((x[:n * pas].reshape(n, pas) ** 2).mean(1)) + 1e-7)
    fort = db > max(np.percentile(db, 97) - 32, np.percentile(db, 5) + 8)
    # Un clic isolé (moins de 100 ms) n'est pas de la voix.
    suites, i = [], 0
    while i < n:
        k = i
        while k < n and fort[k]:
            k += 1
        if k - i >= 5:
            suites.append((i, k))
        i = max(k, i + 1)
    a = max(0, suites[0][0] * pas - int(.08 * TAUX))
    b = min(len(x), suites[-1][1] * pas + int(.22 * TAUX))
    y = x[a:b].copy()
    d, f = int(.02 * TAUX), int(.08 * TAUX)
    y[:d] *= np.linspace(0, 1, d)
    y[-f:] *= np.linspace(1, 0, f)
    return y


def ecrire(y, sortie):
    brut = ['-f', 'f32le', '-ar', str(TAUX), '-ac', '1', '-i', '-']
    r = subprocess.run(['ffmpeg', '-hide_banner', *brut, '-af', 'apad=pad_dur=1,ebur128', '-f', 'null', '-'], input=y.tobytes(), capture_output=True)
    niveau = float(re.findall(r'I:\s+(-?[\d.]+) LUFS', r.stderr.decode())[-1])
    gain = NIVEAU - niveau
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *brut, '-af', f'volume={gain}dB,alimiter=limit=0.89:level=false',
                    '-b:a', '80k', str(sortie)], input=y.tobytes(), check=True)
    return gain


def main():
    dest = Path(__file__).resolve().parent.parent / 'voix'
    fichiers, sons, inconnus = {}, {}, []
    sources = [f for d in sys.argv[1:] for f in Path(d).iterdir() if f.suffix.lower() in ('.aac', '.m4a', '.mp3', '.ogg', '.wav')]
    for f in sorted(sources, key=lambda f: f.stem):
        nom = unicodedata.normalize('NFC', f.stem)
        if nom in ECARTES:
            continue
        nom_final = SPECIAUX.get(nom, nom)
        m = re.fullmatch(r'(\d\d)([a-z]?)', nom_final)
        cle = m[1] if m else SPECIAUX.get(nom)
        if not cle:
            inconnus.append(nom)
            continue
        sortie = f'{nom_final}.mp3'
        x = lire(f)
        y = couper(x)
        gain = ecrire(y, dest / sortie)
        print(f'{nom:48} {len(x) / TAUX:5.1f} s -> {len(y) / TAUX:5.1f} s  {gain:+5.1f} dB  {sortie}')
        (fichiers if cle.isdigit() else sons).setdefault(cle, []).append(f'voix/{sortie}')
    for commun, cles in COMMUN.items():
        for cle in cles if commun in sons else []:
            sons.setdefault(cle, sons[commun])
        sons.pop(commun, None)
    seul = lambda d: {k: v[0] if len(v) == 1 else v for k, v in sorted(d.items())}
    json_ = {'fichiers': seul(fichiers), 'sons': seul(sons)}
    (dest / 'voix.json').write_text(json.dumps(json_, ensure_ascii=False, indent=1) + '\n')
    print('Laissés de côté :', ', '.join(inconnus) or 'aucun')


main()
