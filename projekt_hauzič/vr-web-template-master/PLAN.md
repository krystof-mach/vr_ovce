# PLAN – Ovčí louka (WebXR VR/AR: Meta Quest 2 + mobil)

## 1. Cíl
Hráč stojí v low-poly krajině v inverzních barvách (v AR bez země a oblohy) a kolem něj se pasou ovce. Může je hladit, dělat s nimi „techtle mechtle“ (hravý taneček se srdíčky, +1 bod) nebo je zabíjet (−1 bod). Cílem je nasbírat co nejvíc bodů za techtle mechtle; před hrou si zvolí lokaci a během hry má panel nastavení.

## 2. Scéna (primitiva, inverzní barvy, metrické měřítko)
- Země `#lokace-zem` (`hide-on-enter-ar`): a-circle r=25, fialová `#b040c0`, y=0.
- Obloha (`hide-on-enter-ar`): a-sky oranžová `#d08030`.
- Stromy (6 ks): a-cylinder kmen `#4080b0` + a-cone koruna `#c050d0` (nízké segmenty), kruh 4–7 m od hráče.
- Hory (3 ks, jen lokace „Hory“): a-cone `#7090a0`, 14–22 m ve směru −Z.
- Ovce (5 ks, `.ovce clickable`, `grabbable`, `dotyk`): tělo a-box `#202020`, hlava a-box `#e0e0e0`, 4 nohy a-cylinder; pohybují se v dosahu 0.6–3.5 m před hráčem (y=0).
- Start menu (z=−0.45, y=0.85): a-text „Vyber lokaci“ (z=−1.5, y=1.4, width=3) + 2 tlačítka `tlacitko` „Louka“ a „Hory“.
- Panel akcí a nastavení (vlevo/vpravo 0.45 m před hráčem, y=0.78): tlačítka `tlacitko` pro režim („Techtle“ / „Hladit“ / „Zabít“) a nastavení („Třes“, „FPS“, „Zvuk“).
- Skóre a FPS: a-text (width=3) nad scénou v z=−2.2, y=2.1.

## 3. Interakce (Quest 2 ruce + mobil dotyk + PC myš)
- Výběr lokace: zmáčknutí tlačítka `tlacitko` (prstem, paprskem se štípnutím nebo klepnutím na mobilu) skryje menu a spustí zvolenou lokaci.
- Ovce na blízko v brýlích (Quest 2): dotek prstem (`dotyk`) = pohlazení (kývnutí + srdce); chycení rukou (`uchopeno`) = techtle mechtle (2 s taneček, srdíčka, +1 bod).
- Ovce na dálku / na mobilu a PC: namíření paprskem + štípnutí nebo klepnutí (`click`) provede zvolený režim z panelu (výchozí „Techtle“ = +1 bod, „Hladit“ = srdce, „Zabít“ = převrácení, −1 bod, respawn za 3 s).
- Nastavení (`tlacitko`): „Třes“ přepíná jemný třes `#hrac` (výchozí vypnuto), „FPS“ zobrazí snímkovou frekvenci, „Zvuk“ přepíná Web Audio zvuky.
- AR mód (Quest 2 passthrough / Android WebXR AR): `hide-on-enter-ar` automaticky skryje zem i oblohu.

## 4. Komponenty (js/main.js)
- `vyber-lokace`: přepne ze start menu do lokace Louka nebo Hory a odemkne herní prvky.
- `ovce`: pomalý pohyb ovcí a reakce na `click`, `dotyk` (jen v brýlích) a `uchopeno` podle aktivního režimu.
- `skore`: počítá body z techtle mechtle / zabití a aktualizuje a-text.
- `nastaveni`: přepíná režim akce, jemný třes `#hrac`, ukazatel FPS a jednoduché Web Audio zvuky.

## 5. Kroky implementace
1. V `index.html` (část SCÉNA) vytvořit zem a oblohu s `hide-on-enter-ar`, stromy, skryté hory a texty.
2. Přidat start menu s tlačítky `tlacitko` a implementovat `vyber-lokace`.
3. Vytvořit 5 low-poly ovcí z primitiv a komponentu `ovce` (pohyb, hlazení, taneček, zabití + respawn).
4. Implementovat komponentu `skore` a propojit ji s událostmi ovcí.
5. Přidat panel režimu a nastavení (třes, FPS, Web Audio zvuk) a komponentu `nastaveni`.
6. Otestovat přes HTTPS na mobilu (dotyk + WebXR AR) a na Meta Quest 2 (hand tracking, VR i passthrough AR, 72 FPS).

## 6. Předpoklady
- Standardy WebXR (A-Frame 1.8.0): metrické měřítko, `hide-on-enter-ar` pro AR passthrough, žádný umělý pohyb kamery v základu (komfort proti nevolnosti).
- Přepínač režimu akce řeší konflikt `click`/`dotyk` na mobilu a umožňuje na Questu 2 hrát i bez ovladačů na dálku.
- „Techtle mechtle“ = nevinný taneček se srdíčky; „inverzní barvy“ + low-poly primitiva s nízkým počtem segmentů pro plynulých 72 FPS na Quest 2 i mobilu.
- Zvuky jsou generované přes Web Audio API (bez externích souborů); spuštění v brýlích/mobilu vyžaduje HTTPS.

## 7. Mimo rozsah
- Dynamické přepínání počtu polygonů za běhu (optimalizace je pevná pro Quest 2/mobil).
- Vlastní/stažené 3D modely, textury, stíny, krev, gravitace a ukládání skóre.
- Víc než 2 lokace, časomíra a podpora ovladačů (používá se hand tracking a dotyk).
