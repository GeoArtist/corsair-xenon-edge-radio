# Corsair XENEON EDGE — Radio Internetowe PL (v2)

Natywny, interaktywny widget **Corsair iCUE (`.icuewidget`)** dla ekranu dotykowego **Corsair XENEON EDGE** do słuchania polskich stacji radiowych z equalizerem na żywo, wyborem urządzenia wyjściowego audio oraz dwukierunkową synchronizacją głośności z Windows.

## Funkcje (v2)

- **Logotyp stacji jako dropdown** — kliknięcie loga aktywnej stacji w lewym górnym rogu otwiera menu z logotypami dostępnych stacji (**ESKA Olsztyn**, **RMF FM**, **Radio ZET**) oraz opcją wyłączenia.
- **Equalizer audio na żywo (Web Audio FFT)** — zajmuje główną część widgetu i reaguje w czasie rzeczywistym na aktualnie grający strumień.
- **Nowoczesny ciemny motyw + neonowa zieleń** — czytelne, powiększone czcionki pod ekran dotykowy 14.5", efekty glow, animacje hover/press oraz top-layer popovery.
- **Wybór urządzenia audio i synchronizacja głośności z Windows** — domyślnie używa aktywnego urządzenia Windows; po uruchomieniu lekkiego mostka `companion/start-audio-bridge.bat` suwak głośności i wyciszenie są dwukierunkowo zsynchronizowane z mikserem Windows (Core Audio) dla wybranego urządzenia. Bez mostka widget działa w pełni samodzielnie.
- **Czysty ekran bez paska statusu** — na dole nie ma zbędnych komunikatów; czerwony alert pojawia się wyłącznie w razie realnego błędu.

## Stacje (bezpośrednie strumienie HTTPS MP3 128 kbps z failoverem)

| Stacja | Główny stream | Zapasowe serwery |
|---|---|---|
| **ESKA Olsztyn (89.9 FM)** | `https://ic1.smcdn.pl/2110-1.mp3` | `ic2.smcdn.pl/2110-1.mp3`, `waw.ic.smcdn.pl/2110-1.mp3` |
| **RMF FM** | `https://rs6-krk2.rmfstream.pl/rmf_fm` | `rs201-krk-cyfronet.rmfstream.pl/rmf_fm`, `rs202-krk-cyfronet.rmfstream.pl/rmf_fm` |
| **Radio ZET** | `https://playerservices.streamtheworld.com/api/livestream-redirect/RADIO_ZET.mp3` | `zt01.cdn.eurozet.pl/zet-net.mp3`, `zt02.cdn.eurozet.pl/zet-net.mp3` |

## Instalacja i uruchomienie

### 1. Zbuduj paczkę `.icuewidget`
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\build.ps1
```
Wygeneruje paczkę `dist/xeneon-edge-radio-v2.icuewidget`.

### 2. Zaimportuj do Corsair iCUE
1. Otwórz **Corsair iCUE** → **XENEON EDGE** → sekcja widgetów.
2. Kliknij **`+` (Import Widget)** i wskaż `dist/xeneon-edge-radio-v2.icuewidget` (lub kliknij plik dwukrotnie).
3. Zatwierdź uprawnienia: `speaker`, `127.0.0.1:47821` (opcjonalny mostek Windows Audio) oraz domeny serwerów radiowych (`smcdn.pl`, `rmfstream.pl`, `streamtheworld.com`, `eurozet.pl`).

### 3. Synchronizacja głośności i urządzeń audio z Windows (opcjonalny mostek bez zależności)
Sam sandbox przeglądarkowy w iCUE nie ma dostępu do miksera Windows Core Audio. Aby suwak głośności w widgecie synchronizował się dwukierunkowo z głośnością konkretnego urządzenia w Windows, uruchom dołączony mostek (czysty PowerShell + wbudowane Windows COM API, zero instalacji):

```powershell
.\companion\start-audio-bridge.bat
```

Gdy mostek działa w tle, w widgecie pojawi się zielony znacznik **`WIN`** obok nazwy urządzenia audio, a przesuwanie suwaka w widgecie lub w Windows będzie natychmiast synchronizowane w obie strony.

*(Aby uruchamiać mostek automatycznie ze startem Windows, możesz wrzucić skrót do `companion\start-audio-bridge.bat` do folderu `shell:startup`.)*

## Struktura projektu

```text
├── widget/                  # Źródła widgetu iCUE
│   ├── manifest.json
│   ├── index.html
│   ├── styles/style.css
│   ├── scripts/app.js
│   └── resources/           # Ikona oraz logotypy stacji (SVG)
├── companion/               # Lekki mostek Windows Core Audio (127.0.0.1:47821)
│   ├── audio-bridge.ps1
│   └── start-audio-bridge.bat
├── build.ps1                # Pakowanie widget/ -> dist/xeneon-edge-radio-v2.icuewidget
└── README.md
```
