// Auto-generated from stations.json by build.ps1. Edit stations.json instead.
window.RADIO_STATIONS = [
    {
        "id":  "eska-olsztyn",
        "name":  "ESKA Olsztyn",
        "meta":  "89.9 FM",
        "logo":  "resources/logo-eska.svg",
        "streams":  [
                        "https://ic1.smcdn.pl/2110-1.mp3",
                        "https://ic2.smcdn.pl/2110-1.mp3",
                        "https://waw.ic.smcdn.pl/2110-1.mp3"
                    ],
        "nowPlaying":  {
                           "type":  "eska",
                           "url":  "https://www.eska.pl/api/mobile/station/2110/now_playing/",
                           "fallbackUrl":  "https://api.allorigins.win/raw?url=https%3A%2F%2Fwww.eska.pl%2Fapi%2Fmobile%2Fstation%2F2110%2Fnow_playing%2F"
                       }
    },
    {
        "id":  "rmf-fm",
        "name":  "RMF FM",
        "meta":  "MP3 128k",
        "logo":  "resources/logo-rmf.svg",
        "streams":  [
                        "https://rs6-krk2.rmfstream.pl/rmf_fm",
                        "https://rs201-krk-cyfronet.rmfstream.pl/rmf_fm",
                        "https://rs202-krk-cyfronet.rmfstream.pl/rmf_fm"
                    ],
        "nowPlaying":  {
                           "type":  "rmfon",
                           "url":  "https://www.rmfon.pl/stacje/playlista_5.json.txt"
                       }
    },
    {
        "id":  "radio-zet",
        "name":  "Radio ZET",
        "meta":  "MP3 128k",
        "logo":  "resources/logo-zet.svg",
        "streams":  [
                        "https://playerservices.streamtheworld.com/api/livestream-redirect/RADIO_ZET.mp3",
                        "https://zt01.cdn.eurozet.pl/zet-net.mp3",
                        "https://zt02.cdn.eurozet.pl/zet-net.mp3"
                    ],
        "nowPlaying":  {
                           "type":  "eurozet",
                           "url":  "https://rds.eurozet.pl/reader/var/radiozet.json"
                       }
    }
];
