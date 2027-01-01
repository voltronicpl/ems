# Zmiany EMS

## 0.6.83
- **Poprawka: dzienny limit sprzedaży** odnawiał się przy każdym przeliczeniu planu, więc przy RCE od 1,59 zł EMS mógł sprzedać kilka razy za dużo i opróżnić baterię. Teraz liczy, ile już sprzedał danego dnia (także po restarcie HA), odejmuje to od limitu i po jego wykorzystaniu kończy sprzedaż.
- **Limit liczony z PV całego dnia**: to, co już wyprodukowane, plus prognoza na resztę (dotąd tylko reszta dnia, więc wieczorem limit się zmieniał).
- **Moc sprzedaży jak w planie** (Pmax eksportu), a nie zawsze maksymalna. Limitów twardych EMS nie rusza.
- Progi, cena rekordowa i 10 kWh na okno bez zmian. Sprzedaż ręczna nie wlicza się do limitu.

## 0.6.82
- **Cena rekordowa**: gdy RCE w drogim oknie dojdzie do 2,00 zł, EMS sprzedaje do 10 kWh na to okno (zimą 6–13 i 15–22, każde osobno) zamiast limitu dobowego 1,5 × PV. Dwa rekordy w ciągu dnia = dwie sprzedaże, z doładowaniem w taniej strefie pomiędzy.
- **Najdroższe kwadranse najpierw**; tańsza, wcześniejsza sprzedaż nie zabiera energii droższej.
- **Moc dobierana automatycznie**: do „Max moc sprzedaży” i prądu rozładowania baterii (z zapasem na dom). Limitów twardych EMS nie zmienia, SOC minimalny zostaje.
- EMS liczy, ile już sprzedał w tym oknie, i po dojściu do limitu kończy sprzedaż (działa też po restarcie HA).
- **Ustawienia → Planowanie energii**: nowe pola „Cena rekordowa” i „Sprzedaż przy rekordzie” (0 = wyłączone). Zwykłe progi bez zmian.

## 0.6.81
- **Niższy próg sprzedaży**: tania 1,00 → 0,89 zł, droga 1,70 → 1,59 zł (przy domyślnych sprawnościach, zużyciu baterii i mnożniku depozytu). „Min. zysk ze sprzedaży” zmienia się jednorazowo z 0,20 na 0,10 zł/kWh – tylko jeśli była tam stara wartość domyślna 0,20; własna wartość zostaje.
- **Ustawienia → Planowanie energii – dokupienie pod sprzedaż**: nowe pole „Min. zysk ze sprzedaży”, obok sprawności i kosztu zużycia baterii. Dotąd było tylko jako encja w HA.
- **Podpowiedź przy progu „tania”**: granica straty poprawiona z ~0,9 na ~0,79 zł.

## 0.6.80
- **PGE – poprawka zawyżonego rachunku**: gdy licznik falownika na chwilę pokazał 0 (albo jednorazowo skoczył w górę), EMS doliczał cały jego stan jako nowy pobór i oddanie. Teraz chwilowe zera i skoki ponad to, co może dać przyłącze (30 kW), są ignorowane. Po wymianie lub resecie licznika EMS po 15 minutach stabilnych odczytów liczy dalej od nowego stanu.
- **PGE – jednorazowe przeliczenie grudnia 2026** (ok. minuty po starcie HA): pobór w strefach G12, koszty, eksport po cenach RCE i depozyt liczone od nowa ze stanów licznika na koniec każdej godziny. Tylko jeśli EMS znajdzie fałszywy skok. Przed zmianą zapisuje kopię danych. Listopad i baza HA bez zmian; przebieg jest w Diagnostyce.
- **Wykresy i tabele PGE** pokazują przeliczone wartości zamiast skoku ze statystyk HA.
- **Ten sam filtr** w zakładce Energia, w kaflach energii i rachunku na Przeglądzie, w „Moc i bateria” i w symulacji wstecz.

## 0.6.79
- **Poprawka**: Przegląd nie otwierał się w 0.6.76–0.6.78 („bl is not defined”). Kafelek Bateria z kWh i „Pozostało” bez zmian.

## 0.6.78
- **Przegląd – kafelek Bateria na obrazku**: na dole „Pozostało: xxhxxm” – na ile starczy baterii do „SOC minimalny”. Liczone z prognozy zużycia z nauki (podobne dni, temperatura, pompa ciepła, urządzenia, obecność), prognozy PV i strat baterii; bez planowanego ładowania z sieci i sprzedaży. „>” = starczy dłużej, niż sięga plan. Zastępuje napis „Rozładowanie” / „Postój”; przy ładowaniu dalej „Do pełna”.

## 0.6.77
- **Nowa zakładka „Live”** (między Plan a Nauka, z animowaną ikonką) – wszystkie odczyty falownika na schemacie, każdy przy swoim elemencie:
  - panele PV i magazyn → falownik → porty GRID / LOAD / GEN → sieć PGE i dom; linie ruszają się zgodnie z kierunkiem mocy,
  - napięcia, prądy i moce na fazach, częstotliwości, temperatury, dane BMS, liczniki kWh dziś i łącznie,
  - **bateria Pace L15 i bateria JK** z mostka ESP: 16 cel każda (najwyższa i najniższa zaznaczone), różnica cel, SOC, napięcie, prąd, moc, Ah, temperatury, cykle; w JK także MOSFET-y, balansowanie i alarmy,
  - **mostek ESP**: stan, liczniki i przełączniki „Udawaj baterię” (włączenie pyta o potwierdzenie) oraz „Bluetooth do JK”,
  - gdy mostek nie odpowiada L15, jej karta jest wyszarzona z informacją, z kiedy są dane; brakująca encja = „–”,
  - na telefonie mały schemat u góry, pod nim karty.
- Encje mostka ESP są szukane po końcówce nazwy, więc prefiks może być inny niż `pace_podsluch`.

## 0.6.76
- **Przegląd – kafelek Bateria na obrazku**: pod procentami widać, ile kWh zostało z ilu max (SOC × „Pojemność baterii” z Ustawień). Usunięta stara linia z dzisiejszym ładowaniem / rozładowaniem; encje bez zmian.

## 0.6.75
- **Przegląd – wykresy starych dni**: Home Assistant kasuje dokładną historię po ok. 10 dniach, więc starsze dni miały puste wykresy. Teraz EMS bierze wtedy średnie godzinowe: z dataloggera, ze starego sniffera, a na końcu z liczników kWh (także ze starych encji z Ustawienia → Historia do nauki). Dotyczy Profilu mocy, wykresów PV i Dom, okna „Prognoza vs rzeczywistość” i kafli dnia w Planie. Dopisek „średnie godzinowe” albo „brak danych”.
- **Przegląd – podsumowanie starego dnia**: SOC początek → koniec, min i max, szczyty PV i domu (najwyższa średnia godzinowa; „–” zamiast fałszywego „0,0 kW”). Sumy kWh uzupełniane też ze starego sniffera.
- **Przegląd – kafle na obrazku** w podsumowaniu dnia: teksty w jednej linii, nie wychodzą z ramek.
- **Energia – kalendarz** między strzałkami: Dzień = wybrany dzień, Tydzień = 7 dni do tej daty, Miesiąc = cały miesiąc, Rok = 12 miesięcy do miesiąca tej daty.
- **Nagłówek – „ostatni odczyt”** pokazuje prawdziwy odczyt dataloggera (wcześniej: ostatnią zmianę SOC, więc przy stojącej baterii godzina stała w miejscu).

## 0.6.74
- **Energia – Miesiąc = miesiąc kalendarzowy**: przycisk „Miesiąc” pokazuje bieżący miesiąc od 1. do dziś (np. „Grudzień 2026 (do 13.12)”), a nie ostatnie 30 dni. Strzałki przesuwają o cały miesiąc kalendarzowy.
- **Energia – nowy przycisk „<miesiąc> – poprzedni miesiąc”** w pasku okresu: jednym klikiem cały poprzedni miesiąc.
- **Porównanie w bieżącym miesiącu**: z tymi samymi dniami poprzedniego miesiąca (np. 1–13 grudnia z 1–13 listopada, do tej samej godziny). Pełny miesiąc porównywany z całym poprzednim.
- **Historia**: kliknięcie w miesiąc pokazuje cały ten miesiąc (było: jego ostatnie 30 dni).
- **Woda** liczy dokładnie ten sam okres (suma, średnia na dzień, wykres, podział na urządzenia), więc też działa miesiącami kalendarzowymi i z przyciskiem poprzedniego miesiąca.
- **Poprawka**: przyciski Dzień / Tydzień / Miesiąc / Rok zawsze wracają do dziś. Wcześniej po kliknięciu miesiąca w Historii (np. stycznia) przycisk „Miesiąc” dalej pokazywał tamten miesiąc.
- Tydzień (ostatnie 7 dni) i Rok (ostatnie 12 miesięcy) bez zmian.

## 0.6.73
- **Przegląd – Profil mocy**:
  - **SOC liczony od linii zera** – 0 % na zerze, 100 % na górze wykresu (wcześniej 0 % było na samym dole, a 50 % na zerze),
  - **sieć z odwróconym znakiem** – pobór z sieci nad zerem, oddawanie pod zerem (linia faktyczna, prognoza i dymek),
  - **bez linii „Bateria”** (ładowanie widać po SOC) – zniknęła z wykresu, legendy i dymka,
  - kolumny kupna tylko nad zerem, kolumny sprzedaży tylko pod zerem. Poświaty bez zmian.
- **Energia – Prąd jako wykres liniowy**: zamiast słupków „wg źródła” linie mocy w czasie – Sieć (pobór nad zerem, oddawanie pod zerem), SOC baterii od linii zera (skala po prawej), Dom i PV. Dzień: co 5 minut (ostatnie ok. 9 dni, starsze dni średnie godzinowe), Tydzień / Miesiąc: średnie godzinowe, Rok: średnie dzienne. Dymek po najechaniu / dotknięciu, klik w nazwę chowa linię. Moce ze statystyk czujników falownika; gdy ich nie ma – wyliczone z liczników energii (dopisek „z liczników energii”). Pasek „Z czego żył dom” i tabela kosztów zostają.
- **Energia – duży wykres „Praca urządzeń w czasie”**: jedna linia na urządzenie we wspólnej skali, dymek pokazuje, co o danej porze ile ciągnęło (od największego), klik w nazwę chowa linię. Dzień: moc co 5 minut, dłuższe okresy: kWh na dzień / miesiąc. Małe wykresiki na kartach zostają.
- **Energia – poprawka „Reszta niezmierzona”**: liczba w nagłówku karty to teraz suma tego, co pokazuje wykresik (wcześniej w widoku Rok wychodziło 0,00 kWh, bo miesiące bez danych domu zjadały resztę).

## 0.6.72
- **Energia – okresy liczone wstecz od dziś**: Tydzień = ostatnie 7 dni, Miesiąc = ostatnie 30 dni, Rok = ostatnie 12 miesięcy (wcześniej tydzień / miesiąc / rok kalendarzowy, więc w poniedziałek „Tydzień” pokazywał jeden dzień). Strzałki przesuwają o cały okres.
- **Energia – Urządzenia jako karty z wykresikiem**: każde urządzenie ma własny mały wykres pracy w wybranym okresie (Dzień: co 5 minut dla ostatnich ok. 9 dni, starsze dni co godzinę; dłuższe okresy dzień po dniu / miesiąc po miesiącu), każdy we własnej skali. Klik w wykresik pokazuje wartość z tego miejsca. Zniknęły paski „Kiedy pracowały” i osobny ranking. Urządzenia bez zużycia w okresie są wypisane w jednej linijce pod kartami.
- **Energia – podsumowanie roczne urządzenia** (ostatnie 12 miesięcy): kWh, wartość wg stawek G12 oraz liczba uruchomień ze średnim kWh na jedno albo – dla urządzeń pracujących przez ponad połowę godzin – godziny pracy. Uruchomienie = ciąg godzin z poborem powyżej progu czuwania (liczone z danych godzinowych, więc dwa cykle bez przerwy to jedno uruchomienie). Licznik krótszy niż rok pokazuje „Od <miesiąc>”.
- **Energia – Historia: cała dostępna** – wszystkie miesiące ze statystyk HA, z sumą dla każdego roku.
- **Energia – starsza historia**: dla sieci, PV i baterii stare liczniki z Ustawienia → Historia do nauki uzupełniają okres sprzed pierwszego odczytu nowego licznika (jak w zakładce PGE). Sklejenie co do dnia (w widoku Dzień co do godziny).
- **Ikona i logo EMS** w `custom_components/ems/brand/` – widoczne w Home Assistant 2026.3 i nowszym (Ustawienia → Integracje).

## 0.6.71
- **Nowa zakładka „⚡ Energia”** (między PGE a Plan) – wszystko o energii w jednym miejscu, w stylu EMS:
  - **okres**: Dzień / Tydzień / Miesiąc / Rok, strzałki, porównanie z poprzednim okresem,
  - **podsumowanie**: zużycie domu, z sieci (tania / droga), PV, do sieci, bateria, koszt prądu w G12, woda,
  - **Prąd**: wykres zużycia domu wg źródła (sieć tania, sieć droga, bateria, PV) z paskiem stref G12, „z czego żył dom”, tabela źródeł z kosztem,
  - **Urządzenia**: ranking wszystkich liczników prądu + „reszta niezmierzona”, paski „kiedy pracowały”,
  - **Woda**: zużycie w okresie, średnia, ostatnie 7 dni, podział na urządzenia,
  - **Teraz**: moce na żywo z falownika + urządzenia z czujnikiem mocy,
  - **Historia**: 12 miesięcy (dom, sieć, PV, do sieci, woda, koszt); klik w wiersz otwiera ten miesiąc.
- **Skąd dane**: lista liczników (sieć, PV, bateria, woda, urządzenia) z konfiguracji Energii w Home Assistant (Ustawienia → Dashboardy → Energia), liczby ze statystyk długoterminowych HA. Zakładka niczego nie zapisuje. Brak licznika = podpowiedź, gdzie go dodać.
- Koszt liczony z godzinowego poboru z sieci × stawka G12 (0,61 / 1,25 zł).
- Diagnostyka: odświeżanie logów po przesunięciu zakładek (numer zakładki 5 → 6).

## 0.6.70
- **Przerwy PGE – lista miejscowości**: tylko te, które faktycznie graniczą z Rozalinem (obręby ewidencyjne): **Rozalin, Młochów, Kostowiec, Urzut, Siestrzeń** (gmina Żabia Wola, powiat grodziski). Z listy wypadły Stara Wieś, Krakowiany, Wola Krakowiańska, Parole, Rusiec.
- Nieruszana lista 9 wsi z v0.6.69 zostanie przy starcie podmieniona na nową; lista zmieniona ręcznie w Ustawieniach zostaje bez zmian.

## 0.6.69
- **Planowane wyłączenia prądu z PGE**: EMS co ok. 15 min pobiera z PGE Dystrybucja planowane wyłączenia i awarie dla Rozalina i wsi stycznych (Młochów, Kostowiec, Urzut, Stara Wieś, Krakowiany, Wola Krakowiańska, Parole, Rusiec). Lista miejscowości, powiat i usługa powiadomień: Ustawienia → „⚠ Przerwy PGE” (miejscowość z innego powiatu wpisz jako „Siestrzeń (grodziski)”).
- **Pasek na karcie i w Przeglądzie** (na samej górze, nad domem): „Jutro 11:00–15:00 planowane wyłączenie prądu w okolicy: Rozalin, ul. …”. Pojawia się 48 h przed przerwą, znika po jej końcu. Trwająca awaria wg PGE też jest pokazana.
- **Trzymanie magazynu**: Ustawienia → „Przy planowanej przerwie trzymaj magazyn” (domyślnie włączone) + „Magazyn trzymany na” (domyślnie 80 %). Od końca ostatniej taniej strefy przed przerwą do godziny po jej planowanym końcu magazyn nie schodzi poniżej tej wartości: dom ponad to bierze z sieci, sprzedaży poniżej nie ma. Tania strefa w tym oknie doładowuje do tej wartości pełną mocą; w drogiej strefie EMS nie dokupuje, tylko trzyma to, co jest.
- **Nowe encje**: `sensor.ems_przerwa_planowana` (start najbliższej planowanej przerwy; atrybuty `lista`, `trzymanie`, `blad`), `binary_sensor.ems_awaria_pge`, `number.ems_przerwa_trzymaj`, `number.ems_przerwa_soc`.
- **Powiadomienia**: na 24 h przed przerwą i przy jej starcie – powiadomienie w HA i na telefony z aplikacją HA (albo na usługę wpisaną w Ustawieniach).
- EMS widzi tylko to, co PGE opublikuje – nieogłoszonej awarii nie pokaże. Błąd pobierania widać w Ustawieniach i w logu `[przerwy]`.
- Test `tests/test_przerwa.py`.

## 0.6.68
- **Nowa encja `binary_sensor.ems_g12_tania_strefa`**: tania strefa PGE G12 liczona tak samo jak w planie EMS (czas licznika CET, lato 15–17 / zima 13–15, noc 22–6). Atrybuty: `minut_do_taniej`, `minut_do_konca`, `nastepna_zmiana`, `cena_zl_kwh`, `sezon`. Z niej bierze strefę pakiet pompy ciepła (`ha-karta-pompa-ciepla` v1.51).
- **Rekuperacja jako źródło zużycia**: Ustawienia → Historia do nauki → pole „🌀 Rekuperacja (kWh lub W)”. EMS liczy ją jak urządzenie (profil dzień tygodnia × godzina), odejmuje od bazy domu i dokłada do prognozy. Pole puste = bez zmian.

## 0.6.67
- **Poprawka v0.6.66**: nocne dobicie 05:00–06:00 nie trafiało do falownika (noc potrzebuje 7 punktów, a 7. był ucinany na autokonsumpcję) i punkty 80 % / 98 % sklejały się w jeden (ładował od 03:45 od razu do 98 %).
- **TOU jako lista przesuwana**: w falowniku punkt bieżący + 4 następne + 6. jako autokonsumpcja (bezpiecznik, gdyby EMS padł). Minie punkt → jego miejsce dostaje kolejny z planu (zapis tylko różnic). Dalej: 00:01, nic przez północ, zawsze 6 punktów.
- Slot planu ma `tgt` – cel SOC fazy nocnej (60 / 80 / 98 %); punkt TOU bierze ten cel.
- Test `tests/test_noc.py` (plan nocy → punkty TOU o 23:40 i 03:00).

## 0.6.66
- **Nocna tania strefa (22–6) w trzech fazach** (bez cyklu sprzedaży):
  1. od 22:00 wolne ładowanie 0,2C (~3 kW) do **60 %**, potem trzyma (dom z sieci),
  2. start liczony wstecz tak, żeby o **04:50** było **80 %** (wolno 0,2C),
  3. od 04:50 wolne dobicie do **98 %** przed 06:00 (moc wyliczana z czasu, z zapasem).
- Jak na wolnym ładowaniu nie zdąży – moc rośnie tylko tyle, ile trzeba (z zapasem czasu), nie od razu pełna.
- Noc ze sprzedażą: zostaje szybkie ładowanie pełną mocą (cykl ładuj → sprzedaj → doładuj).
- Nowe parametry: `ladowanie_noc_c` (0,2 C), `ladowanie_noc_soc_1` (60 %), `ladowanie_noc_soc_2` (80 %), `ladowanie_noc_soc_2_godz` (450 = 04:50), `ladowanie_noc_zapas_proc` (10 %) + pola w Ustawieniach.
- TOU: sąsiednie ładowania z innym celem SOC (np. 80 → 98 %) zostają osobnymi punktami.

## 0.6.65
- Nauka: nowy wykres **„🏠 Zużycie domu – prognoza vs realne”**: realne zużycie + prognoza poranna (z początku dnia) + prognoza ostatnia (przed godziną). Dzień = godzinowo, Tydzień / Miesiąc = dziennie, Rok = tygodniowo. Pod wykresem sumy, różnica kWh / %, zaniża / zawyża.
- Archiwum prognoz zużycia godzinowo na 400 dni (`ems_prognozy_arch`) – historia do sprawdzania wstecz (wcześniej prognozy tylko 15 dni).
- Nauka: ◀ / kalendarz / ▶ / Dziś przesunięte na lewo (za Dzień–Rok), data w kalendarzu biała.

## 0.6.64
- Sprzedaż z baterii tylko w cyklu w taniej strefie: ładuj pełną mocą → sprzedaj w najdroższej godzinie → doładuj do 98 % przed końcem tej samej strefy (sprzeda tyle, ile zdąży doładować; jak nie zdąży – nie sprzedaje).
- W drogiej strefie G12 brak sprzedaży z baterii (wyjątek: RCE ≥ próg „droga”); usunięta dosprzedaż (koniec z poranną sprzedażą po ~1,25 i braniem z sieci przed 13:00).
- Zysk liczony z 1 kWh kupionej: (spr. ład. × spr. rozł.)² × RCE × depozyt − tania G12 − zużycie baterii ≥ nowy parametr „Min. zysk ze sprzedaży” (0,20 zł); zawsze RCE ≥ próg „tania”.
- **Progi sprzedaży liczone automatycznie** (encje tylko do podglądu, „(auto)”): RCE ≥ (cena G12 brutto z dystrybucją + zużycie baterii × 0,93⁴ + min. zysk) / (0,93⁴ × depozyt). Przy 0,20 zł zysku: **tania 1,00 zł** (zakup po 0,61), **droga 1,70 zł** (dom dobierze z sieci po 1,25). Powyżej progu „droga” sprzedaje w drogiej strefie także energię domu.
- Moc ładowania w planie slot po slocie: limity prądowe / BMS i przyłącze (`max_pobor_w` − prognoza domu − 300 W).
- Powód w planie: „kup → sprzedaj HH:MM po RCE … → doładuj do 98 %, zysk … zł z 1 kWh, ładowanie … kW”.

## 0.6.63
- TOU: ostatni punkt doby trwa do 23:59, pierwszy punkt nowej doby startuje o **00:01**. Nigdy dwa punkty z tym samym startem (koniec z podwójnym 0000).
- Sprzedaż **nigdy poniżej progu „tania”** (1,10 zł): planer (okna drogie, tania strefa, dosprzedaż – usunięta sprzedaż nadwyżki PV poniżej progu), executor (slot sell z RCE < progu → autokonsumpcja) i ręczna sprzedaż (odrzucona z wpisem w logu).
- Limit dzienny sprzedaży idzie najpierw do **najdroższych slotów doby**; jeśli nie zostanie wykorzystany – **dosprzedaż** w tańszych slotach (od najdroższego, dalej ≥ próg, tylko energia ponad potrzeby domu).
- **Cykl w taniej strefie**: ładowanie pełną mocą → sprzedaż w najdroższych godzinach (≥ próg) tyle, ile da się doładować pełną mocą do 98 % przed końcem tej samej strefy → doładowanie. Sprzedaż i ładowanie w osobnych godzinach (bilansowanie godzinowe).
- Koniec każdej taniej strefy: **zawsze soc_max (98 %)** – priorytet: dom z baterii.
- Falownik odrzuca sprzedaż → sprzedaż wstrzymana (punkt `hold` z bieżącym SOC, Pmax zakupu zaznaczony), ⟳ odczyt wszystkiego, w logu i ostrzeżeniu **który parametr jest zły** (Pmax zakupu, sprzedaj nadwyżkę PV, Pmax sprzedaży, 291, punkty TOU). Wznowienie: zmiana 291, nowa doba, włączenie algorytmu albo ręczna sprzedaż.
- Powód każdej sprzedaży / ładowania w planie (RCE, próg, zysk/kWh, „cykl: ładuj → sprzedaj → doładuj”).

## 0.6.62
- Karta `custom:ems-card` widoczna w wyborze „Dodaj kartę” (window.customCards: „EMS – przepływ energii”, podgląd na żywo).
- Edytor karty w oknie ustawień: urządzenie (datalogger) i przejście po kliknięciu (domyślnie /ems).

## 0.6.61
- Karta `custom:ems-card`: dopisywanie do Zasobów Lovelace przeniesione do startu EMS (każdy start i przeładowanie integracji), próby od razu / po 1 min / po 5 min; `lovelace` w zależnościach. Każda próba w logu: „Karta EMS: …” (jest / dodano / podmieniono / błąd z przyczyną). Panel dalej jako zapas.

## 0.6.60
- Karta `custom:ems-card`: panel EMS (zalogowany admin) przy otwarciu sam sprawdza Zasoby Lovelace i dodaje / podmienia wpis `ems-card.js` na aktualną wersję (WS `lovelace/resources`), duplikaty usuwa.
- Backend: ponowna próba rejestracji zasobu 60 s po starcie HA.
- Diagnostyka: wiersz „Karta EMS – zasób Lovelace” (jest / dodano / podmieniono / błąd – tryb YAML).

## 0.6.59
- Karta `custom:ems-card` rejestrowana automatycznie jako zasób Lovelace z wersją w adresie (HA czeka na nią przed narysowaniem pulpitu – koniec z „Custom element doesn't exist: ems-card” w aplikacji na telefonie). Stare wpisy EMS w zasobach aktualizowane. Ładowanie przez extra_js_url zostaje jako zapas (tryb YAML).
- Karta na telefonie: kafelek Dom nieprzezroczysty (bez podwójnego „Dom”), Import/Eksport w kafelku Sieć mniejszą czcionką, kafelki przycinają nadmiar.

## 0.6.58
- Panel nie zawiesza się przy wczytywaniu: bez top-level await, element rejestrowany od razu („Ładuję EMS…”), zakładki doładowywane osobno (Przegląd pierwszy) z 2 ponownymi próbami i komunikatem błędu zamiast pustej strony.
- Pierwsze rysowanie panelu i karty `ems-card` od razu po otrzymaniu `hass` (bez dławienia 2 s), przerysowanie po konfiguracji panelu.
- Backend: model obecności i symulacja magazynu liczone w wątku (executor); obecność tylko po przeładowaniu historii; symulacja w tle, start ≥ 5 min po uruchomieniu EMS.

## 0.6.57
- Nauka (na dole): 🔋 Symulacja magazynu (`batsim.py`) – brak / obecny (15 kWh) / 2× (30 kWh) na historii godzinowej (dom, PV, G12, RCE × depozyt), ten sam algorytm, SOC min, sprawności, 0,2C, limit przyłącza. Kafelki oszczędności dziennie / miesięcznie / rocznie (15 vs brak, 30 vs 15), wykres dzień po dniu + narastająco, tabela zakup / oddane / koszt.
- Nowy parametr `cena_dokupienia_zl` (number.ems_cena_dokupienia_zl) i zwrot w latach.

## 0.6.56
- Nauka → Obecność vs zużycie: wszystkie wykresy i współczynniki dla całego domu (z pompą ciepła). Prognoza bez zmian (koryguje część bez pompy).

## 0.6.55
- Obecność domowników: Ustawienia → Historia do nauki → 👪 Obecność (person.* / device_tracker.*, „home” = w domu).
- Nauka (`presence.py`): liczba osób w domu (0/1/2) per godzina z historii HA; zużycie domu bez pompy ciepła przy 0/1/2 osobach (współczynniki + per godzina), typowa obecność (dzień tyg. × godzina), starty urządzeń na tydzień przy 0/1/2 osobach. Model od 7 dni danych.
- Prognoza: najbliższe 2 h skorygowane wg liczby osób teraz (dom bez pompy i urządzenia), dalej typowa obecność z historii. Pompa ciepła bez zmian.
- Nauka: nowy kafel „Obecność vs zużycie” (słupki per godzina 0/1/2 os., dzień po dniu osoby vs zużycie, urządzenia vs obecność, typowy tydzień). Przegląd i Plan: plakietka „🏠 w domu: …”.

## 0.6.54
- Przegląd: pasek wyboru dnia (◀ data ▶, Dziś). Dzień miniony = podsumowanie całego dnia (scena i kafle w kWh, bateria SOC start→koniec/min/max, szczyty mocy, energia i handel z `/api/ems/energia?dzien=`, Profil mocy i wykresy PV/dom za cały dzień, „Prognoza vs rzeczywistość” otwiera ten dzień). Dzień przyszły (do +2) = prognoza z planu.
- Po wyjściu na inną zakładkę i powrocie Przegląd zawsze startuje od dziś (na żywo).

## 0.6.53
- Kafel „Szacowana kwota rachunku”: kwota opisana jako „do dziś (1–DD.MM)” + nowa linia „Prognoza na cały miesiąc: ~X zł”.
- Prognoza na cały miesiąc (backend, atrybut forecast_month): reszta dni liczona tempem dziennym energii/dystrybucji/oddania z bieżącego miesiąca (przy <5 dniach mieszane z poprzednim miesiącem), rozliczona depozytem FIFO + opłaty stałe.
- Porównanie % z poprzednim miesiącem liczone z prognozy całego miesiąca; dymek (i) z rozbiciem.

## 0.6.52
- Plan na jutro od razu (wstępny): gdy PSE nie opublikowało jeszcze RCE na jutro, EMS szacuje ją na każdy kwadrans (40 % wczoraj + 30 % ten sam dzień tydzień temu + 30 % średnia dni tego samego typu z 7 dni) i liczy plan do końca jutra. W Planie plakietka „⏳ jutro: plan wstępny – RCE szacowana”, w dymku „RCE – szacowana”.
- Bezpiecznik: sprzedaż zaplanowana na szacowanej RCE NIE trafia do falownika (w TOU jako autokonsumpcja).
- Od 13:30, dopóki brak cen na jutro, EMS pyta PSE przy każdym przeliczeniu (co 15 min); po pobraniu wpis w logu i plan przeliczony na prawdziwe ceny.

## 0.6.51
- „Prognoza vs rzeczywistość”: prognoza na cały dzień – przyszłe godziny na wykresie (przerywana PV / dom do 24:00) i w tabeli („(prognoza)”, fakt „–”); dzisiaj dodatkowy wiersz „Cały dzień – prognoza” (PV, dom, fakt do teraz + reszta wg prognozy). Podsumowanie „do teraz” bez przyszłych godzin.

## 0.6.50
- Podświetlanie z „Energia dziś”: w trakcie podświetlenia znikają zwykłe kolumny kupna / sprzedaży (z planu i ręczne) – jasne zostaje tylko to, czego dotyczy wiersz; reszta wykresu mocniej przygaszona.

## 0.6.49
- Podświetlanie z „Energia dziś”: cały Profil mocy przygasa, jasne zostają tylko kolumny, w których było zdarzenie (biała kreska u góry kolumny), i także **w przyszłości wg planu** (kolumny z kreskowaną ramką). U góry: „było X kWh od–do · plan Y kWh od–do”.

## 0.6.48
- Przegląd: najechanie (na telefonie dotknięcie) wiersza w „Energia dziś” podświetla na Profilu mocy, której energii dotyczy – pasy w tle w minutach, których dotyczy wiersz, wybrane linie mocniej, reszta przygaszona, u góry wykresu „X kWh w oknie wykresu · od–do”. Import (czerwone), Eksport (niebieskie), Bateria (ładowanie pomarańczowe / rozładowanie zielone), PV (żółte), Ręcznie kupione / sprzedane (pasy zleceń), Sprzedane nie z PV (eksport ponad nadwyżkę PV), Sprzedaż łącznie, Zakup pod sprzedaż (ładowanie baterii z sieci), Zysk z handlu (zakup + sprzedaż). W trybie „Miesiąc” wyłączone (wykres pokazuje ±12 h).

## 0.6.47
- Nauka: ramka „🌡 Temperatura zewnętrzna” (Open-Meteo) – Dzień / Tydzień godzinowo (+ wiatr, nasłonecznienie), Miesiąc / Rok dziennie min / średnia / max; w nagłówku średnia, min, max okresu. W okresie Dzień temperatura także na wykresie prognoza vs fakt (druga oś, w dymku). API `temp_h`.

## 0.6.46
- Nauka: wszystkie wykresy interaktywne – pionowa linia za myszą / palcem, kropki na seriach, dymek z datą i wartościami każdej serii (w kolorach), różnica fakt vs prognoza (kWh i %), objaśnienia współczynników („panele dały X % tego, co wynika z pogody”, „prognoza pomyliła się o X %”…).
- Pompa vs temperatura: dymek najbliższej kropki (temperatura, wiatr, kWh/h, model, różnica). Urządzenia: dymki na dniach tygodnia (cykle, %), godzinach startu i kalendarzu.

## 0.6.45
- Plan: przycisk 📅 Kalendarz otwiera wybór daty (`showPicker()`; ukryty input w Chrome nie otwierał się sam) i panel nie przerysowuje się w trakcie wybierania (przerysowanie co 2 s zamykało kalendarz).

## 0.6.44
- Nowe tło użytkownika: `bg.jpg` (wszystkie zakładki) i scena Przeglądu `scene.jpg` (kadr 1672×400), nowe ścieżki linii przesyłu.
- Magazyn w scenie: 6 poprzeczek SOC na ekranie magazynu (od dołu, ~16,7 % każda) – ładowanie pomarańczowe (następna pulsuje), rozładowanie / postój zielone; nad magazynem % + strzałka ↑ pomarańczowa / ↓ zielona, bez ramki.
- Słup w scenie: wypełnia się od dołu wg |moc sieci| / „Max pobór z sieci” – pobór od czerwonego do głęboko czerwonego, oddawanie niebieski; lampka na szczycie (zielona / żółta > 80 % / czerwona ≥ 100 %, miga od 95 %); nad słupem kW · % + wskazówka, bez ramki. Kafelki sceny bez zmian (makieta 9C2VuLtZJwX4JWWGkFsPdn).

## 0.6.43
- Pmax zakupu – zapis ze sprawdzeniem: po przestawieniu od razu odczyt ustawień, po max 40 s porównanie z falownikiem; nie zgadza się → 2. próba, dalej nie → błąd w logu i ⚠ w Ustawieniach → ⚡ Pmax zakupu (bez zapisu w kółko). W logu: `ZAPIS … proba N`, `POTWIERDZONY`, brak przełącznika (YAML v5.7+) zgłaszany raz.

## 0.6.42
- ⟳ w nagłówku: odczyt OD RAZU pomiarów (moce, przepływy, SOC) i ustawień – akcja `esphome.<dev>_odczytaj_wszystko` (YAML v5.8); ze starszym YAML jak dotąd same ustawienia. Przycisk „Odczyt” w ramkach Ustawień bez zmian.

## 0.6.41
- Pmax zakupu sterowany przez EMS (algorytm i ręczne): **odznaczony TYLKO przy sprzedaży (zaznaczony ją blokuje), w każdym innym trybie (kupno, trzymanie, autokonsumpcja, blokada – pobór z sieci) zaznaczony**. Przez `switch.<dev>_pmax_zakupu` z YAML v5.7 (zapis 10H); bez przełącznika nic nie robi. Jeden zapis na zmianę (bez powtarzania w kółko), wpis w logu.

## 0.6.40
- Harmonogram TOU (Ustawienia i Plan): kolumna **„Do”** (start następnego punktu, ostatni do 23:59) + czas trwania, tryb punktu wyliczony z ustawień (Ładowanie / Sprzedaż / Trzymanie / Autokonsumpcja), podświetlony punkt aktywny teraz, ostrzeżenie gdy punkt 1 nie startuje o 00:00 albo start jest po następnym punkcie.

## 0.6.39
- Harmonogram TOU w dobie falownika 00:00–23:59: zawsze punkt o **00:00**, żaden punkt nie przechodzi przez północ (segment trwający przez północ dzielony – ten sam tryb od 00:00); punktu 00:00 nie usuwa scalanie ani obcinanie do 6.
- Po końcu planu (brak cen na dalej) – autokonsumpcja; wcześniej ostatni punkt (np. 22:00 ładowanie) ciągnął się dalej.

## 0.6.38
- Przyczyna „Pmax zakupu nie da się zapisać”: surowy zapis szedł funkcją 06H (write single), a falownik przyjmuje tylko 10H (jak wszystkie zapisy z dataloggera). YAML v5.7: `raw_write` i przełącznik „Pmax zakupu” zapisują 10H.
- Panel: Pmax zakupu znowu jako przełącznik (Ustawienia → ⚡ Pmax zakupu i Inwerter → Tryb pracy), gdy jest `switch.<dev>_pmax_zakupu` (YAML v5.7); bez niego – podgląd. EMS sam go nie przestawia (do decyzji).

## 0.6.37
- Pmax zakupu (rejestr 278) **nie da się zapisać przez Modbus** (tylko LCD) – EMS go NIGDY nie zapisuje (wycofane sterowanie z v0.6.35–0.6.36), bez ostrzeżeń. Panel (Ustawienia → ⚡ Pmax zakupu) pokazuje tylko stan z `binary_sensor.<dev>_pmax_zakupu` (YAML v5.6); limit „Moc szczytowa sieci” (291) dalej do ręcznej zmiany. Usunięty przełącznik z Inwertera.
- Zostaje: poprawka scalania punktów TOU (v0.6.35) i strażnik zgodności z planem.

## 0.6.36
- Pmax zakupu jako przełącznik: `switch.<dev>_pmax_zakupu` (YAML v5.6, rejestr 278 bit 4) – w Ustawieniach (ramka „⚡ Pmax zakupu”, z limitem „Moc szczytowa sieci” 291) i w Inwerterze (Tryb pracy – podstawowe). Można zaznaczyć / odznaczyć ręcznie; EMS przestawia go przy zmianie akcji (sprzedaż = odznaczony, reszta = zaznaczony z limitem = Max pobór z sieci).
- EMS steruje przez encje (switch + number), gdy są; bez YAML v5.6 – jak dotąd surowy zapis rejestru.

## 0.6.35 – PILNA POPRAWKA
- BŁĄD v0.6.30–0.6.34: przy scalaniu punktów TOU (krótkie punkty / więcej niż 6) usuwany punkt autokonsumpcji był doklejany do POPRZEDNIEGO – gdy był to punkt ładowania, falownik ładował z sieci dalej (11.11: „13:00 ładowanie 6000 W” trwało do 22:00 → ~12 kW z sieci w drogiej strefie). Teraz punkt miękki (autokonsumpcja / trzymanie / blokada) jest usuwany tylko, gdy sąsiad też jest miękki (do poprzedniego miękkiego albo następny miękki przejmuje start); ładowanie i sprzedaż NIGDY nie są wydłużane. Gdy dalej > 6 punktów – reszta doby jako autokonsumpcja (jak przed v0.6.30).
- Sąsiednie ładowania z inną mocą scalane w jeden punkt.
- Tania strefa ze sprzedażą w innej godzinie: sloty bez ładowania = „Trzymanie” (bateria nie rozładowuje się, dom z sieci), było „Autokonsumpcja”.
- **Pmax zakupu (rejestr 278) steruje EMS** (decyzja użytkownika, zmienia v0.6.15): sprzedaż (algorytm i ręczna) = odznaczony, wszystko inne (ładowanie, ręczne kupno, autokonsumpcja, trzymanie) = zaznaczony z limitem 291 = „Max pobór z sieci” – pobór z sieci pilnuje falownik. Zapis przez raw_write tylko przy zmianie, odczyt kontrolny, 2 próby, ⚠ przy błędzie. Twoja wartość 278 / 291 zapamiętana przy pierwszym zapisie i przywracana przy wyłączeniu algorytmu. Usunięte liczenie mocy ładowania „limit − dom − 300 W”.
- **Strażnik zgodności z planem**: przy każdym nowym odczycie dataloggera – bateria ładuje z sieci (> 300 W), a plan nie ładuje, albo bateria oddaje do sieci, a plan nie sprzedaje → po 3 odczytach z rzędu nowy plan ze stanu faktycznego + wymuszony pełny zapis wszystkich punktów TOU; po 2 interwencjach bez skutku **wyłącza algorytm** (wracają Twoje ustawienia) i pokazuje 🛡 ostrzeżenie w Przeglądzie. Log `[straznik]`, licznik interwencji w Przeglądzie.

## 0.6.34
- Nauka: pasek okresu przyklejony (jedzie ze stroną, pod nagłówkiem panelu).
- Wszystkie ramki liczone z wybranego okresu (`GET /api/ems/nauka?od=&do=`): kafle (kalibracja PV i pompa z okresu vs poprzedni), „było → jest” tylko ze snapshotów okresu, dni podobne do średniej pogody okresu, pompa – punkty z okresu + model okresu (zielony) obok rocznego, profil dobowy z okresu vs ten sam okres rok temu, kalibracja PV okresu z podświetleniem miesięcy.
- Urządzenia – czego się nauczył (z okresu, strzałka vs poprzedni okres): cykli / rok, cykli / tydz., cykli w okresie, kWh / cykl, kWh / tydz., kWh / rok, co ile dni, dni tygodnia, godziny startu, kalendarz dni okresu (Rok – cykle w miesiącach).

## 0.6.33 – algorytm „per wszystko”
- PV: mnożnik na każdy dzień prognozy z **dni podobnych** (±30 dni roku z każdego roku, zachmurzenie ±20 %, nasłonecznienie ±30 %, T ±5 °C) zmieszany z miesięcznym, a ten z rocznym (waga podobnych n / (n + 5)). W logu `PV <data>: mnoznik xN (dni podobnych: n)`.
- Pompa ciepła: modele miesięczne i sezonowe (min. 168 h) + roczny, mieszane wg ilości danych; bezpiecznik – na ostatnich 14 dniach mieszanka vs sam roczny, gorsza → roczny.
- Wsp. temperatury domu: bieżący miesiąc (min. 14 dni) → sezon → rok.
- Urządzenia: profil 70 % ostatnie 120 dni + 30 % ten sam okres rok temu; cykle / tydz. osobno dla każdego miesiąca.
- Baza domu: 20 % z tego samego okresu rok temu (±30 dni, ten sam typ dnia).
- Nauka: „📅 Współczynniki dzień po dniu” – kalibracja PV dnia, błąd prognozy domu / PV, błąd modelu pompy, kWh pompy na °C chłodu, zużycie; wykres z trendem, tabela początek → koniec okresu, mnożniki PV użyte w bieżącym planie, warstwy pompy.

## 0.6.32 – Nauka
- Nowa zakładka **🧠 Nauka** (między Plan a Ustawienia): okres Dzień / Tydzień / Miesiąc / Rok z ◀ ▶ i kalendarzem; błąd prognozy domu i PV vs poprzedni okres, prognoza vs fakt (godzinowo / dziennie / tygodniowo) z trendem błędu, pogoda okresu (temperatura, wiatr, nasłonecznienie, pompa), współczynniki „było → jest” + wykres historii, dni podobne (temperatura ±3 °C, wiatr ±2 m/s, nasłonecznienie ±30 %, ±30 dni od daty z każdego roku, typ dnia), urządzenia (cykle / tydz., kWh / cykl, co ile dni, dni tygodnia, godziny startu, kalendarz 35 dni), pompa vs temperatura (kolor = wiatr), profil dobowy wg pory roku, kalibracja PV per miesiąc.
- Prognoza zużycia ze składników: baza (dom − pompa − urządzenia) + pompa ciepła `a + b·T + c·wiatr + d·słońce` (bezpiecznik: model uczony na danych sprzed 14 dni, sprawdzany na ostatnich 14 – gdy gorszy od `a + b·T`, zostaje prosty) + urządzenia (średnie kWh w dniu tygodnia i godzinie z 120 dni).
- Prognoza PV: mnożnik kalibracji osobno dla każdego miesiąca (min. 3 kWh prognozy w miesiącu, inaczej roczny). PV do kalibracji z dataloggera, gdy brak starej encji.
- Pogoda: wiatr (m/s) i zachmurzenie (także archiwum roczne), UV w prognozie. Archiwum: kategoria „pochmurno” przy zachmurzeniu ≥ 30 % (wcześniej zawsze „słonecznie”).
- Snapshot współczynników raz na dobę (Store `ems_nauka_<entry>`), API `GET /api/ems/nauka?dzien=`.
- Ustawienia → 📚 Historia do nauki: grupy **⚡ Główne** i **🔌 Urządzenia** (pompa ciepła + „＋ Dodaj urządzenie”: nazwa, ikona, encja mocy W, encja energii kWh; „dane od …”).

## 0.6.31
- Sprzedaż blokami min. „Najkrótszy punkt TOU” (60 min): bliskie kawałki sklejane, krótkie rozszerzane o najdroższe sąsiednie sloty; ta sama energia rozłożona równo (niższa moc, te same kWh). Koniec sprzedaży pojedynczymi kwadransami.

## 0.6.30
- Ładowanie z sieci jednym ciągłym blokiem (0,2C, min. 1 h), który kończy się `Koniec ładowania przed końcem taniej strefy` (domyślnie 120 min; strefa 13–15 – 30 min). Reszta taniej strefy = nowa akcja „Trzymanie”: bateria nie rozładowuje się, dom z sieci; z baterii dopiero w drogiej strefie. Koniec „cykania” ładowania co 15 min.
- Executor: punkt TOU „Trzymanie” (Z sieci OFF, SOC = soc_max), punkt ładowania ma SOC = cel z planu (nie zawsze soc_max), punkty autokonsumpcji / trzymania krótsze niż `Najkrótszy punkt TOU` (60 min) doklejane do poprzedniego, przy > 6 punktach scalane najkrótsze (ładowanie i sprzedaż zostają), ostatni = pierwszy przez północ → jeden punkt.
- Profil mocy (Przegląd): delikatna linia RCE (przycisk „Cena RCE” w legendzie), w dymku RCE i depozyt (zł/kWh), mocniejsze kolumny kupno / sprzedaż (22 %) z paskiem u góry.
- Produkcja PV / Zużycie domu (Przegląd i Plan): w rogu „Do teraz: faktycznie vs prognoza z początku dnia (±%)” (zielony ≤ 10 %, żółty ≤ 25 %, czerwony więcej; przy < 0,2 kWh różnica w kWh), pod spodem reszta okna i całość.

## 0.6.29
- Przybliżanie wykresów (Plan, prognozy PV / domu w Planie i Przeglądzie): Ctrl + kółko albo kliknij wykres i kręć kółkiem (w miejscu kursora, do 1 h), przeciąganie = przesuwanie, dwa palce na telefonie, przyciski 1 / 3 / 6 / 12 h · Całość · ◀ ▶, dwuklik = całość. Oś co 15 / 30 min przy przybliżeniu. Zmiana dnia na pasku wraca do całości.

## 0.6.28
- Log planu: godziny slotów w czasie polskim (było UTC).
- Główna przyczyna: przy oknie „Teraz ±12 h” (np. 20:55 → 20:55) dane dzisiejszego dnia (ceny RCE i zapisany plan: sprzedaż 01:00, ładowanie 02:00…) w ogóle się nie wczytywały – pętla dni startowała od godziny okna zamiast od północy. Poprawione w forecast.js (dotyczy też Profilu mocy).
- Wykres Planu: ceny RCE dla minionych godzin dzisiaj (DayView bierze ceny z planu EMS + PSE dla dziś / jutro, cache 15 min).
- Kolumny kupno / sprzedaż w przeszłości z pomiaru: zielona = faktyczny eksport do sieci (> 0,3 kW), czerwona = ładowanie baterii z sieci; przyszłość z planu.

## 0.6.27
- Podjeżdżanie strony: wysokość panelu w zakładce tylko rośnie, przewinięcie przywracane po wstawieniu całej treści (+ następna klatka), wyłączone scroll anchoring; wpis `[EMS] przewinięcie` w konsoli (debug), gdy coś przesunie stronę.

## 0.6.26
- Panel nie podjeżdża sam do góry: przy przerysowaniu trzyma poprzednią wysokość i przywraca przewinięcie.
- Koszt energii w baterii (batcost.py): średni zł/kWh ważony źródłem ładowania (PV 0 zł / tania / droga G12), zapis w Store.
- Algorytm: energia już w baterii nie jest sprzedawana poniżej (koszt / sprawność + koszt cyklu + min. zysk) / depozyt (próg „drogo” i nadwyżka PV bez zmian).
- Plan: kafelek „Koszt kWh w baterii” z udziałem PV / tanio / drogo i progiem sprzedaży.

## 0.6.25
- Plan: kolumny kupno / sprzedaż mocniej (28 %) z paskiem na górnej krawędzi.
- Przegląd: wykresy „Produkcja PV” i „Zużycie domu” – prognoza i pomiar (teraz ±12 h) pod Energia + Profil mocy.

## 0.6.24
- Nowy parametr „Max pobór z sieci (przyłącze)” (domyślnie 10 000 W, Ustawienia → Limity): przy ładowaniu z sieci moc ładowania = limit − dom − 300 W, kroki 500 W, zmiana najwyżej co 60 s. Algorytm i ręczne Kup.

## 0.6.23
- Przegląd: kafle PGE i depozyt zaraz pod kaflami, potem Energia + Profil mocy, Sterowanie pod wykresem.

## 0.6.22
- Handel: „Zakup pod sprzedaż” jako kWh · zł (na czerwono).
- Kolumny kupno / sprzedaż mocniejsze (16 %).
- Plan: wykresy PV i domu liniami (pomiar ciągły + prognoza przerywana, to samo okno co główny wykres), w nagłówku prognoza i faktycznie.
- Legenda wykresów w wierszach: Faktyczne / Prognozy (każda seria osobno + „Wszystkie”) / Inne (ceny, kupno, sprzedaż); to samo w Profilu mocy.
- Plan: kafelki dnia wybranego na pasku – Produkcja PV, Konsumpcja, Zakup, Sprzedaż, Handel (zakup pod sprzedaż + zysk), Bilans, Zysk dzięki EMS; przeszłe = faktycznie (z „prognoza była”), dziś = dotąd + reszta, jutro = prognoza.

## 0.6.21
- Wykresy (Plan i Profil mocy): SOC w ramce Moc (oś % po prawej), delikatne kolumny przez całą wysokość – czerwone = kupno z sieci, zielone = sprzedaż (plan EMS + ręczne), bez napisów przy osi, cieńsze linie cen, w legendzie „Kupno” / „Sprzedaż”.
- Przegląd: jedna ramka „Sterowanie” (algorytm + ręczne kup / sprzedaj + ostatnie wpisy w 2 kolumnach, puste wyszarzone); bez „Szybkich akcji” i ramki „Autokonsumpcja”.
- Nagłówek panelu: ikonka ⟳ „Odczytaj falownik” i godzina ostatniego zapisu.
- „Energia dziś / Miesiąc” + sekcja Handel: sprzedane nie z PV (kWh, zł), sprzedaż łącznie, zakup pod sprzedaż, zysk z handlu (/api/ems/energia).
- Przegląd: kafle PGE (rachunek, depozyt, bilans) i depozyt miesięcznie.
- PGE: liczniki i moce z dataloggera EMS (stan liczników od nowa), historia wykresów ze starych encji (Historia do nauki) i ze starych sensorów PGE; brakujące miesiące od „Początku rozliczenia” przeliczane wstecz.

## 0.6.20 – PGE w EMS
- Wcielona integracja PGE Net-Billing v1.8.1: rozliczenie G12, depozyt RCE, sensory „EMS – rozliczenie PGE” (pge_*).
- Nowa zakładka **PGE** (między Przegląd a Plan) – cały dawny panel PGE.
- Przegląd: ramka „Rachunek PGE – ten miesiąc” (prognoza faktury, import dzień/noc, eksport, depozyt, opłaty stałe), obok dotychczasowy rachunek EMS.
- Karta ems-card: wiersz z rachunkiem PGE i depozytem.
- Ustawienia → Rozliczenie PGE: stawki, opłaty, liczniki. Przy pierwszym starcie przejmuje ustawienia i dane ze starej integracji (jej nie usuwa).
- API: /api/ems/pge, /api/ems/pge_rce.

## 0.6.19
- Wykres planu: uproszczona legenda – jeden przycisk na wielkość (Dom, PV, Sieć, Bateria, SOC, Ładowanie / sprzedaż (plan), Ceny RCE / G12), włącza pomiar i prognozę naraz; ikonka: ciągła = pomiar, przerywana = prognoza / plan.
- Ładowanie z sieci i sprzedaż z planu jako linie przerywane zamiast słupków.
- Usunięta ramka „Symulacja wstecz – nasz EMS vs stary” z Planu.

## v0.6.18

**Poprawione (sprzedaż – punkt TOU jak przy sprzedaży wyklikanej na falowniku, zrzut rejestrów 10.11)**
- Punkt sprzedaży: **„Z sieci” włączone** (rejestry 272–277 bit0; przy sprzedaży z falownika = 1, EMS dawał 0), „autokonsumpcja do” = rezerwa, **„sprzedaj do” = rezerwa + 1 %** i SOC punktu = rezerwa + 1 % (przy równych wartościach falownik cofał tryb eksportu).
- Punkt ładowania: „sprzedaj do” = cel + 1 % zamiast 100 (jak falownik).
- Rejestr 225 („prąd ładowania z generatora”) – EMS go nie rusza (decyzja użytkownika).

## v0.6.17

**Dodane**
- Diagnostyka: **zrzut wszystkich rejestrów falownika (0–1099)** – przyciski „Zrzut: pusto / sprzedaż / kupno”. Datalogger (pakiet `ems_zrzut.yaml`) czyta 22 bloki po 50 rejestrów (~35 s) i wysyła je zdarzeniami do HA; EMS zapisuje `/config/ems_logs/zrzut-<etykieta>-<czas>.json` i pokazuje tabelę rejestrów, które różnią się między ostatnimi zrzutami (dziesiętnie i hex). Tylko odczyt. API `GET /api/ems/zrzuty`.

## v0.6.16

**Zmienione**
- **Priorytet energii zawsze „Najpierw bateria”** (decyzja użytkownika) – EMS ustawia go przy każdym wykonaniu planu / zlecenia (zapis tylko przy zmianie), jest w snapshocie.
- Koniec „przepychanki” o tryb eksportu: gdy w trakcie sprzedaży falownik **dwa razy sam cofnie** „Sprzedaż włączona” na „Limit wbudowany”, EMS przestaje go przestawiać co minutę i pokazuje ⚠ w Przeglądzie („Falownik odrzuca sprzedaż – sprawdź na LCD Tryb pracy”). Nowe zlecenie / następna sprzedaż próbuje od nowa.
- Sprawdzenie „Pmax zakupu” (tylko odczyt 278) zawsze w logu: wartość i stan.

## v0.6.15

**Zmienione (decyzja użytkownika)**
- **EMS nigdy nie zapisuje „Pmax zakupu”** (rejestr 278) – ani algorytm, ani ręczne zlecenia. Wycofane wyłączanie / przywracanie z v0.6.11–0.6.14.
- Zostaje tylko sprawdzanie: przy sprzedaży EMS czyta 278 (co 5 min) i gdy Pmax zakupu jest włączony – ostrzeżenie w logu, w Przeglądzie i w Ustawieniach („wyłącz na LCD, Tryb pracy”).
- Jeśli wcześniejsza wersja zmieniła 278, w logu pojawi się jednorazowo Twoja poprzednia wartość (bez zapisu).

## v0.6.14

**Poprawione**
- Plan: strona sama przewijała się na środek (przewijanie paska dni do „Teraz” przesuwało całą kartę). Teraz przewija się tylko pasek dni w poziomie, i tylko gdy się nie mieści.

## v0.6.13

**Dodane – sprawdzanie „Pmax zakupu” (rejestr 278)**
- Każdy zapis 278 (wyłączenie na sprzedaż i przywrócenie po) jest sprawdzany odczytem: zgodne bity 5:4 → `POTWIERDZONO` w logu; niezgodne → jedna ponowna próba, potem błąd w logu i ⚠ w Przeglądzie oraz w Ustawieniach.
- W trakcie sprzedaży EMS co 5 min sprawdza, czy Pmax zakupu nie został znowu włączony (np. z LCD) – jeśli tak, wyłącza go ponownie.
- Ustawienia: ramka „Pmax zakupu (Tryb pracy na LCD)” – stan (włączony / wyłączony przez EMS), wartość 278 i godzina odczytu. Atrybut `pmax_zakupu` w `sensor.ems_plan`.

## v0.6.12

**Poprawione**
- „Pmax zakupu”: odczyt rejestru 278 nie działał, gdy wynik był taki sam jak poprzednio (HA nie zmienia stanu przy identycznym tekście `278=10298 (0x283A)`), więc EMS nie wyłączał checkboxa. Teraz akceptuje aktualny wynik po 2 s; gdy checkbox już wyłączony, nie czyta rejestru co cykl.

## v0.6.11

**Poprawione (sprzedaż – znaleziona przyczyna)**
- „Pmax zakupu” z menu Tryb pracy na LCD (Grid Peak Shaving, rejestr 278 bity 5:4, wartość w 291) blokował sprzedaż – falownik sam wracał z „Sprzedaż włączona” na „Limit wbudowany”. EMS na czas sprzedaży (ręcznej i z planu) **wyłącza ten checkbox**, po sprzedaży **przywraca Twoją wartość** (zapamiętaną na dysku – przeżywa restart HA). Odczyt/zapis przez akcje dataloggera `raw_read` / `raw_write`.

**Zmienione**
- Ręczne kupno / sprzedaż mają pierwszeństwo: algorytm czuwa (standby) do końca zlecenia i co cykl pilnuje ustawień zlecenia; w Przeglądzie „Czuwa (ręczne ma pierwszeństwo)”.

## v0.6.10

**Poprawione (sprzedaż)**
- Pole „Max moc sprzedazy z PV” było źle nazwane – ogranicza cały eksport (Deye „Max Sell Power”). Nowa nazwa w panelu: **„Pmax sprzedazy (eksport)”**, poprawiony dymek.
- W slocie sprzedaży (plan i ręczna) EMS ustawia Pmax sprzedaży = moc sprzedaży (max do limitu 🔒 „Max moc sprzedaży”), po sprzedaży przywraca Twoją wartość.

## v0.6.9

**Poprawione (sprzedaż nie szła do sieci)**
- W slocie sprzedaży (plan i ręczna) EMS włącza też **„Sprzedaj nadwyżkę PV”** – główny włącznik eksportu (jak „Solar Sell” w Deye); bez niego falownik nic nie oddaje, także z baterii. Zostaje włączony; jest w snapshocie (przywracany po wyłączeniu algorytmu).
- Tryb limitu eksportu: nazwa opcji dopasowywana do tej z falownika (bez polskich znaków / wielkości liter); gdy brak pasującej – błąd w logu z listą dostępnych opcji (wcześniej zapis cicho się wywalał).
- Ostrzeżenie „SPRZEDAZ nie idzie” w logu zawiera też: Sprzedaj nadwyżkę PV, Max moc sprzedaży, Max moc sprzedaży z PV, Priorytet energii.

## v0.6.8

**Dodane**
- Ustawienia → „📚 Historia do nauki (stare encje)”: wybór encji z HA (liczniki narastające kWh albo moc W): konsumpcja domu łączna, produkcja PV łączna, import, eksport, bateria ładowanie / rozładowanie, pompa ciepła (opcjonalnie). Przy każdej: od kiedy HA ma statystyki. API `GET/POST /api/ems/zrodla`.
- Prognoza zużycia uczy się na historii do 365 dni (stara konsumpcja domu uzupełnia dane dataloggera, datalogger ma pierwszeństwo).
- Pompa ciepła liczona osobno (własny licznik): model kWh/h = a + b × temperatura zewnętrzna, dom bez pompy wg podobnych dni + pompa wg prognozy temperatury.
- Kalibracja prognozy PV: fakt z licznika PV / prognoza z pogody za rok → mnożnik sprawności (0,5–1,5), widoczny w podsumowaniu planu i w logu.
- **Nauka z całego roku wstecz**: historia zużycia (datalogger i stara konsumpcja) 365 dni, model pompy ciepła z 365 dni, kalibracja PV z 365 dni. Pogoda do nauki z archiwum Open-Meteo (temperatura i nasłonecznienie na panele, godzinowo, raz na dobę z cache) – osobno od prognozy do planu.

**Zmienione**
- Harmonogram TOU: start jako godzina „HH:MM” (pole czasu) zamiast liczby HHMM.

## v0.6.7

**Zmienione**
- Prognoza zużycia domu: podobne dni z 56 dni historii – ten sam dzień tygodnia (8 tygodni, nowsze ważniejsze, bez skrajnych wartości) zmieszany 60/40 z tym samym typem dnia (roboczy / weekend) z ostatnich 14 dni, wygładzenie z sąsiednimi godzinami, **święta ustawowe jak niedziela**, korekta bieżąca z 3 ostatnich godzin (fakt / prognoza, 0,7–1,4, wygasa przez 6 h). Historia odświeżana co godzinę (było co 6 h).
- Plan – jeden główny wykres: Dom, PV, Sieć, SOC (i bateria) – **pomiar linią ciągłą, prognoza przerywaną w tym samym kolorze**; nowa przerywana „Sieć (prognoza)” i „SOC (prognoza)”.
- Okno „Prognoza vs rzeczywistość” dostępne także z Planu; porównanie z **prognozą z początku dnia** i ostatnią; nowa tabela **„Błąd wg wyprzedzenia prognozy”** (< 1 h … > 12 h: średni błąd i odchylenie – czy prognoza zaniża czy zawyża).

**Dodane**
- EMS zapisuje prognozę z początku dnia i **każdą aktualizację** w trakcie dnia (zmiana > 3 %, do 40 na slot).
- Plan: kafelek „Bilans energii dziś (kWh)” – PV, zakup, sprzedaż: do teraz i prognoza na koniec dnia; w kafelku zakupu: ile algorytm planuje jeszcze dziś dokupić do baterii.

## v0.6.6

**Dodane**
- Plan: kafelki „Zakup prądu dziś”, „Sprzedaż dziś”, „Bilans dnia” (z wartością energii w baterii) i „Zysk dzięki EMS dziś” (vs dom bez magazynu na G12: PV na bieżąco, reszta z sieci) – „do teraz” z pomiarów i „koniec dnia” z planu, bilansowanie godzinowe.
- Przegląd: ramka „Rachunek – <miesiąc>” (energia od 1. dnia miesiąca: zakup wg G12 godzinowo, depozyt = RCE × mnożnik, rachunek do teraz i prognoza na koniec miesiąca). API `GET /api/ems/rachunek`.
- Log: gdy plan sprzedaje, a po 3 min nic nie idzie do sieci – jeden wpis `[silnik] SPRZEDAZ nie idzie` ze stanem wszystkich punktów TOU i trybu eksportu (do diagnozy). Brak cen RCE dla wykresu też trafia do logu.

**Zmienione**
- Dymek wykresu Planu idzie za myszką w pionie.
- Wykres Planu niższy (420 px).

## v0.6.5

**Zmienione**
- EMS-001: linie przesyłu widoczne już od 5 W (było 20 W); najwolniejsza animacja poniżej 100 W.
- EMS-002: łagodne ładowanie z sieci w algorytmie – parametr „Łagodne ładowanie z sieci” (domyślnie 0,2C ≈ 3 kW przy 15 kWh). Szybciej (do limitów) tylko gdy przy tej mocy nie zdąży do celu przed końcem taniej strefy – powód w dymku planu. Moc punktu TOU z planu (kroki 500 W). Ręczne kupno zawsze pełną mocą.
- EMS-003: Plan po wejściu w zakładkę zawsze na „Teraz” (±12 h, podświetlone).
- EMS-004: konsumpcja domu w pasie Moc – pomiar wypełnioną linią, prognoza przerywaną (ten sam niebieski).
- EMS-005: kolejność pasów w Planie: Moc → SOC → Ceny.
- EMS-006: pasek dni: 3 dni wstecz, Teraz, jutro + 📅 kalendarz.
- EMS-007: przyciski Tydzień (pn–nd, co 15 min) i Miesiąc (co 1 h) – ten sam wykres Planu ze statystyk HA i zapisanych prognoz.

## v0.6.4

**Zmienione**
- Przegląd: nowe tło sceny (grafika użytkownika bez kafelków), kafelki i linie przesyłu ułożone od nowa. Kafelek Sieć: „← Pobór” (czerwony, od słupa do domu), „→ Oddawanie” (niebieski).
- Tło na wszystkich zakładkach: ta sama grafika, przyciemniona i rozmyta, ramki półprzezroczyste.
- Profil mocy (Przegląd) wg wzoru użytkownika: okno teraz ±12 h („teraz” na środku), pomiar co 1 min gładką linią z wypełnieniem, **prognoza linią przerywaną** (PV, dom, bateria, sieć, SOC z planu), oś „Moc [kW]” symetryczna, SOC na osi %, kropki i dymek pod kursorem, klikana legenda, plakietka SOC. Znaki: bateria + = ładowanie, sieć − = pobór.
- Plan: jeden wykres zamiast „Teraz + 24 h” / „Wstecz” – pasek dni na górze (14 dni wstecz, **Teraz**, jutro). „Teraz” = okno ±12 h z „teraz” na środku; inny dzień = 00–24. Przeszłość: pomiar co 1 min + przerywana prognoza, jaką EMS wtedy miał; ceny RCE także wstecz. Symulacja „nasz EMS vs stary” jako ramka pod wykresem.
- Harmonogram TOU także w Ustawieniach (na górze; wspólny kod z Planem).

**Dodane**
- Okno „Prognoza vs rzeczywistość” (klik w Profil mocy albo przycisk): wykres godzinowy fakt / prognoza, tabela godzinowa PV i dom (fakt, prognoza ostatnia i z rana, błąd), ładowanie i sprzedaż plan / fakt, podsumowanie dnia (błąd kWh i %, trafione godziny ±10 %), dni ◀ ▶.
- EMS zapisuje prognozę każdego slotu (pierwsza „z rana” i ostatnia przed slotem; Store `ems_prognozy_<wpis>`, 14 dni). API `GET /api/ems/dzien?day=` (prognozy + ceny RCE dnia).

## v0.6.3

**Poprawione**
- Ręczne kupno / ładowanie z planu nie ładowało baterii: EMS nie ustawiał w punktach TOU „Autokonsumpcja do” (901–906) i „Sprzedaj do” (913–918). Teraz ustawia je w każdym punkcie:
  - ładowanie: „Z sieci” ON, „Autokonsumpcja do” = cel (SOC max), „Sprzedaj do” 100 %,
  - sprzedaż: „Z sieci” OFF, „Autokonsumpcja do” i „Sprzedaj do” = rezerwa SOC,
  - autokonsumpcja: „Z sieci” OFF, „Autokonsumpcja do” = dolny limit (SOC min / burza) – bateria trzyma limit, dom bierze z sieci do taniej strefy; „Sprzedaj do” 100 %.
  Te pola są też w snapshocie (przywracane po wyłączeniu algorytmu).
- Postęp ręcznego kupna liczony z ładowania baterii (licznik dzienny), a nie z importu z sieci (który łapał też zużycie domu).

**Dodane**
- Ręczne zlecenie: po 3 min sprawdzenie, czy falownik faktycznie ładuje / oddaje do sieci – jeśli nie, ostrzeżenie w Przeglądzie, w Planie i w logu `[reczne]`. Zlecenie ręczne nadal ma pierwszeństwo przed algorytmem, a EMS co cykl poprawia wpisy w TOU, jeśli ktoś je zmienił.
- Harmonogram TOU (Plan): „Odczyt” i „Zapisz” zawsze, także przy włączonym algorytmie (informacja, że EMS nadpisze przy następnym zapisie), oraz „Ostatni zapis EMS do TOU”.

## v0.6.2

**Zmienione**
- Plan „Teraz + 24 h” → „Dziś + jutro” na osi minutowej: od 00:00 do teraz pomiary z dataloggera co 1 min (PV, dom, bateria + ładowanie, sieć + pobór, SOC), dalej plan (sloty 15 min rozłożone na minuty). Kursor / dotyk co 1 minutę na całym wykresie; w dymku przed „teraz” pomiar z tej minuty i ręczne kupno / sprzedaż, jeśli trwało. Odświeżane po każdym odczycie pomiarów dataloggera.
- Dane minutowe wspólne dla Profilu mocy i Planu (`frontend/minute.js`) – historia pobierana raz.

## v0.6.1

**Dodane**
- Historia ręcznego kupna / sprzedaży (14 dni, Store `ems_reczne_<wpis>`): od–do, zadane i zrobione kWh, **kwota zł** (kupno: stawka G12 w danej chwili, sprzedaż: RCE × mnożnik depozytu, liczone przyrostowo co cykl), powód końca (cel / granica SOC / limit 4 h / przerwane / zastąpione). API `GET /api/ems/reczne?dni=`.
- Sensory `sensor.ems_reczne_kupione_dzis` i `sensor.ems_reczne_sprzedane_dzis` (kWh, od północy; atrybuty `zl`, `ile_razy`, `wpisy`).
- Przegląd: „Ręcznie teraz” – podsumowanie dnia (kupione / sprzedane, kWh i zł), 3 ostatnie wpisy z godzinami, kliknięcie → okno z pełną listą (dziś / 7 / 14 dni, sumy). Kwota zł także przy zadaniu w toku.
- Przegląd: „Energia dziś” – wiersze „Ręcznie kupione” i „Ręcznie sprzedane” (kWh · zł).
- Wykresy (Profil mocy, Plan „Teraz + 24 h” i „Wstecz”): ręczne kupno / sprzedaż jako zaznaczony pas czasu z opisem (kupno pomarańczowe, sprzedaż niebieska).

**Zmienione**
- Profil mocy (Przegląd): dane co 1 minutę zamiast średnich 15-min, wypełnione linie zamiast słupków, najechanie / dotyk na każdą minutę (godzina, PV, bateria, sieć, dom, SOC, ręczne w tej minucie). Odświeżany po każdym nowym odczycie pomiarów z dataloggera (dociągany tylko nowy kawałek historii).

## v0.6.0

**Dodane**
- Przegląd: animowane linie przesyłu na scenie (PV → dom, bateria ↔ dom, sieć ↔ dom; linia do auta wygaszona). Neon z poświatą i biegnącymi impulsami, kierunek wg znaku mocy, prędkość w 3 progach (< 500 W, < 1500 W, więcej), poniżej 20 W linia gaśnie (szary kabel). Kolory: PV zielony; sieć – pobór czerwony, oddawanie niebieskie; bateria – ładowanie pomarańczowe, rozładowanie zielone. Bez animacji przy „ograniczonym ruchu” w systemie (`frontend/flow.js`).
- Karta na pulpit `custom:ems-card` (mały kafelek: PV, Bateria z SOC/mocą/ład.-rozł./V/°C, Dom, Sieć z importem/eksportem dziś) z tymi samymi animowanymi liniami. Rejestrowana automatycznie przez integrację; opcje `device` (domyślnie `ecobss`) i `navigate` (domyślnie `/ems`, kliknięcie otwiera panel).

**Zmienione**
- Nowe tło sceny Przeglądu (`frontend/scene.jpg`) – grafika użytkownika bez namalowanych linii, czerwone auto; kafelki dopasowane do nowego obrazka.

## v0.5.9

**Dodane**
- Dymek (i) przy każdym polu Części Inwerter (sieć, bateria, port GEN, tryb pracy, czas) – co robi ustawienie, jak działa, na co uważać (`frontend/inverter_tips.js`).
- Nowe logo EMS w nagłówku panelu (`frontend/logo.png`).
- Plan: okienka „Kup energię teraz” / „Sprzedaj teraz” (jak w Przeglądzie) pod wykresem, z postępem i „Przerwij”.
- Przegląd wg wzoru użytkownika: scena (dom, PV, bateria, sieć – obrazek użytkownika `frontend/scene.jpg`) z żywymi kafelkami PV / Bateria (SOC, ład./rozł. dziś, moc, „do pełna”) / Dom / Sieć oraz pogoda, data i godzina; rząd kafelków SOC, Moc baterii, PV, Dom, Sieć, Autokonsumpcja; sterowanie w Przeglądzie (Algorytm z najbliższą akcją, Kup / Sprzedaj z postępem i Przerwij, Szybkie akcje: Przelicz plan, Odczytaj falownik, Ustaw czas + ostatni odczyt/zapis); Energia dziś, Profil mocy (dziś, z historii HA co 15 min), Autokonsumpcja PV → dom / bateria / sieć; Sieć (3F), Przetwornica, PV (stringi).
- Ikony zamiast emoji (`frontend/icons.js`): kolorowe z gradientami i poświatą (słońce, bateria z ogniwami, piorun, dom ze światłem w oknie, słup, liść, monety) na kafelkach, scenie i pasach wykresu planu; liniowe w nagłówkach ramek, przyciskach i pasku pogody.
- Pasek pogody: kolorowa ikona zależna od pogody w HA (słońce, słońce z chmurą, chmura, deszcz, śnieg, burza, księżyc), kalendarz i zegar.
- Plakietka „Tryb: …” w nagłówku panelu (bieżąca akcja planu) na każdej zakładce.

**Zmienione**
- Wykres planu wg wzoru użytkownika: pasy w ramkach z ikoną i opisem po lewej („Ceny energii zł/kWh”, „Moc kW (± sieć / bateria)”, „SOC baterii”), progi i „min 25%” jako kolorowe pigułki po prawej, oś mocy symetryczna (np. ±10 co 2,5), kropki na liniach cen i SOC pod kursorem, dymek obok kursora z kolorowymi kropkami (RCE, G12, ładowanie kW, sprzedaż kW, PV / dom kW, SOC).
- Plan: „Teraz + 24 h” / „Wstecz” i „przeliczono … / Przelicz” w jednym rzędzie, „taryfa: G12” w nagłówku wykresu.

## v0.5.8

**Poprawione**
- „Odczyt” i potwierdzenie zapisu nie widziały odczytu dataloggera, gdy HA nadał encjom ESPHome inne ID niż `sensor.<dev>_ostatni_odczyt_ustawien` (ESP czytał w 3 s, EMS po 25 s „brak odczytu”). EMS szuka teraz encji dataloggera (ostatni odczyt, licznik cykli, interwał) w rejestrze HA po nazwie z ESPHome; znalezione ID w logu.
- Komunikat błędu mówi konkretnie: encja wyłączona w HA / brak encji / brak zmiany.
- Pasek potwierdzeń w Części Inwerter też szuka tych encji po nazwie.

**Dodane**
- Diagnostyka: przycisk „📋 Kopiuj” – kopiuje widoczne linie logu (z filtrem) do schowka (działa też po http), widać 1000 ostatnich linii.
- Więcej debugu przy zapisie i odczycie: co panel wysłał, stan przed zapisem, wysłanie do dataloggera, na co czeka (interwał, limit, licznik, encja odczytu), po ilu sekundach przyszedł odczyt i jakie wartości.

## v0.5.7

**Dodane**
- Przycisk „Odczyt” w grupach naprawdę czyta z falownika: EMS każe dataloggerowi przeczytać ustawienia od razu (akcja `esphome.<dev>_odczytaj_ustawienia`), czeka na odczyt i pokazuje „✅ Odczytano z falownika o HH:MM:SS” z listą wartości; pola dostają świeże wartości. W trakcie „⏳ odczytuję z falownika…”. `POST /api/ems/odczyt`, w logu `[zapis] ODCZYTANO`.

**Zmienione**
- Potwierdzenie zapisu po kilku sekundach: datalogger (`ecobss.yaml` v5.4) czyta ustawienia zaraz po zapisie, EMS porównuje z tym odczytem (wcześniej czekał 2 cykle, przy interwale 60 s ~2 min albo „nie potwierdzono”).
- „Odczyt” obejmuje też przełączniki i listy wyboru grupy.

## v0.5.6

**Dodane**
- Część Inwerter: pasek potwierdzeń z dataloggera – „📥 Pomiary HH:MM:SS”, „📥 Ustawienia HH:MM:SS”, „📤 Ostatni zapis: rej. X o HH:MM:SS”, licznik cykli (wymaga `ecobss.yaml` v5.3).
- Lista encji, których brakuje w HA (zamiast samego „brak encji” w polach).

**Poprawione**
- Pola Inwertera szukają encji także pod innym ID (sufiks `_2`, prefiks urządzenia, ta sama nazwa) – zapis idzie do znalezionej encji.

## v0.5.5

**Zmienione**
- Wykres planu („Teraz + 24 h” i „Wstecz”) rozbity na 3 pasy na wspólnej osi czasu – każdy z jedną osią, bez nachodzących podpisów:
  - **Ceny zł/kWh**: RCE i G12 jako ciągłe schodki (gruba świecąca linia = wtedy kupuje / sprzedaje), progi droga / tania / za bezcen,
  - **Moc kW**: ładowanie z sieci (niebieskie słupki w górę) i sprzedaż (zielone w dół), PV jako schodki z wypełnieniem, dom jako linia; opis „↑ z sieci do baterii / ↓ oddanie do sieci”,
  - **SOC baterii**: osobny pas z linią minimum (`soc_min`),
  - tanie strefy G12 jako pas przez całą wysokość z podpisem „tania G12”, pionowa linia dymka przez wszystkie pasy.

## v0.5.4

**Poprawione**
- Biały ekran panelu po aktualizacji (`core.js doesn't provide an export named 'ui'`): przeglądarka brała stare `core.js` / `tips.js` / zakładki z pamięci podręcznej. Pliki panelu są teraz pod `/ems_static/<wersja>/`, więc każda nowa wersja ładuje się cała od nowa, bez czyszczenia cache.

## v0.5.3

**Dodane**
- Straty baterii w planie: dwa parametry „Sprawność ładowania” i „Sprawność rozładowania” (domyślnie 93% / 93%, razem ≈ 86,5%).
  - do baterii trafia energia × sprawność ładowania (z sieci i z nadwyżki PV) – 1 kWh z sieci = 0,93 kWh w baterii,
  - z baterii ubywa energia / sprawność rozładowania (dom, sprzedaż) – 1 kWh do domu = 1,075 kWh z baterii,
  - cel ładowania, energia „ponad potrzeby domu” i sprzedaż w taniej strefie liczone po stratach, pobór z sieci przy ładowaniu ze stratami,
  - symulacja wstecz liczy z tym samym modelem.
- Zapis z panelu tylko przy zmianie: jeśli falownik już ma tę wartość, EMS nic nie wysyła – „✅ Bez zmian – falownik już ma …”, w logu `[zapis] BEZ ZMIAN`.

**Zmienione**
- Próg opłacalności dokupienia: 0,61 / (sprawność ładowania × rozładowania) + zużycie + zysk (przy 93 × 93 ≈ 0,78 zł – praktycznie jak dotąd).

**Usunięte**
- Parametr „Sprawność baterii” (`number.ems_sprawnosc_baterii`) – zastąpiony dwoma powyżej. Starą encję można usunąć w HA (Ustawienia → Encje).

## v0.5.2

**Dodane**
- Zapis ze sprawdzeniem w falowniku: „Zapisz”, przełączniki i listy wyboru w panelu idą przez `POST /api/ems/zapis` – EMS zapisuje, czeka na pełny cykl odczytu dataloggera **po** zapisie i porównuje z tym, co wysłałeś.
  - pole w trakcie: żółte, „⏳ sprawdzam w falowniku…”, przycisk „Sprawdzam…”,
  - potwierdzone: komunikat „✅ Zapisano – falownik potwierdził” z listą wartości,
  - nie przyjęte: pole czerwone, komunikat „❌ falownik ma X, a nie Y” albo „brak nowego odczytu – nie potwierdzono”; wpisana wartość zostaje do poprawki,
  - każdy wynik w logu dnia (znacznik `[zapis]`: ZAPISANO / NIE ZAPISANO).
- Szybsze potwierdzanie, jeśli ESP ma licznik cykli odczytu `sensor.<datalogger>_licznik_odczytow` (2 cykle po zapisie). Bez niego: 2 × interwał odczytu + 3 s.

**Zmienione**
- Przełączniki „dokupienie pod sprzedaż” / „sprzedaż w taniej strefie” też z komunikatem „Zapisano”.

## v0.5.1

**Dodane**
- Panel na telefon (≤ 700 px, też Galaxy Fold złożony i rozłożony):
  - przycisk ☰ – otwiera menu Home Assistant (wcześniej na telefonie nie dało się wyjść z panelu),
  - nagłówek z zakładkami przyklejony u góry, zakładki przewijane w bok,
  - wykresy skalowane do szerokości ekranu (czytelne podpisy, mniej etykiet godzin),
  - dotyk na wykresach: dotknij albo przesuń palcem – szczegóły slotu pod wykresem (zostają po puszczeniu palca i po odświeżeniu),
  - dymki (i) jako plansza na dole ekranu,
  - tabele (przeliczniki lato/zima, dokupienie pod sprzedaż, TOU, zaplanowane akcje, miesiące) jako karty; „Dzień po dniu” przewijana w bok z podpowiedzią,
  - kafelki 2 w rzędzie, większe przyciski i pola (16 px – bez przybliżania przy wpisywaniu),
  - przerysowanie przy złożeniu / rozłożeniu telefonu.

**Zmienione**
- Siatki kafelków i ramek nie wychodzą poza ekran na wąskich telefonach (< 360 px).
- Kup / Sprzedaj teraz, filtr logów i surowy rejestr bez stałych szerokości na telefonie.

## v0.5.0

**Dodane**
- Ustawienia → nowa rubryka „⚡ Planowanie energii – dokupienie pod sprzedaż” (☀ lato / ❄ zima): limit sprzedaży × PV, losowy limit dnia bez PV (od–do Wh), dokupienie pod sprzedaż wł./wył., sprzedaż w taniej strefie (noc) wł./wył., min. zysk; wspólne: sprawność baterii, koszt zużycia baterii. Pod spodem wyliczony próg RCE, od którego się opłaca.
- Algorytm: dokupienie w taniej strefie pod sprzedaż w następnym drogim oknie, gdy RCE × depozyt − (0,61 / sprawność + zużycie) ≥ min. zysk. Liczy realną moc ładowania w taniej strefie.
- Algorytm: sprzedaż z baterii w samej taniej strefie (noc / 13–15) w godzinach z najwyższym RCE, ładowanie w innych godzinach (bilansowanie godzinowe).
- Wszystko mieści się w dziennym limicie sprzedaży (PV × mnożnik, dzień bez PV losowo od–do).
- Symulacja wstecz: bilansowanie godzinowe (pobór i oddanie w tej samej godzinie się znoszą) i wycena energii w baterii na koniec dnia (kolumna „Bateria”, SOC start → koniec).
- `docs/SESJA.md` aktualizowany przy każdej wersji – notatka dla nowej sesji.

**Zmienione**
- Dzień bez PV: losowy limit 1–4 kWh → 2000–4567 Wh (ustawiane).
- Domyślny limit sprzedaży zimą 2,0× → 1,5× PV (zapisana już wartość w HA zostaje – przestaw ręcznie).
- „Limit sprzedaży” przeniesiony z przeliczników do nowej rubryki.

## v0.4.1

**Zmienione**
- Wykresy planu w stylu „Moc i bateria” z PGE Net-Billing: jeden duży wykres zamiast kilku – schodki mocy (kW) z wypełnieniem, neonowe ceny (turkus = RCE, róż = G12; gruba świecąca linia = wtedy kupuje / sprzedaje), SOC na osi %, tania strefa G12 jako niebieski pas, klikane pigułki legendy.
- Plan „Teraz + 24 h”: ładowanie, sprzedaż, PV, dom, SOC planu, ceny i progi na jednym wykresie.
- Plan „Wstecz”: nasz EMS (ładowanie, sprzedaż, SOC) i stary EMS (sieć, SOC) na jednym wykresie.

## v0.4.0

**Dodane**
- Panel w stylu PGE Net-Billing: zakładki Przegląd | Plan | Ustawienia | Diagnostyka.
- Plan „Teraz + 24 h”: wykres 15 min (ładowanie, sprzedaż, PV, dom, cena RCE z progami, strefy G12, kursor z powodem decyzji), SOC, kafelki, tabela akcji z kolumną „dlaczego”, osobne prognozy PV i zużycia z faktem, harmonogram TOU falownika.
- Plan „Wstecz”: symulacja naszego EMS na całej historii (stary sniffer + datalogger) i bilans w zł vs poprzedni EMS – dzień po dniu, miesiące, razem.
- Ustawienia: część EMS (lato | zima, odpytywanie i przeliczanie, bateria, PV, prognozy), 🔒 limity twarde edytowalne wszędzie, część Inwerter (cały Modbus w grupach jak w PowerWallet), surowy rejestr po odblokowaniu.
- Dymki ⓘ przy wszystkim: co to / jak działa / ➕ / ➖.
- Opis algorytmu i encji: docs/ALGORYTM.md.

**Zmienione**
- Wartości wpisywane w jednostkach bazowych: Moc PV w Wp, pojemność w Wh, kup/sprzedaj w Wh.
- Bilans z mnożnikiem depozytu 1,23 (parametr).
- Zmienione ID encji: number.ems_pv_moc_w, number.ems_pojemnosc_wh, number.ems_kup_wh, number.ems_sprzedaj_wh (stare *_kwh / pv_kwp można usunąć).

**Usunięte**
- Stary jasny wygląd panelu, osobne zakładki „Parametry EMS” i „Konfiguracja inwertera”.

**Wymaga**: datalogger ecobss.yaml v5.1.

## v0.3.0
- Algorytm (prognozy PV i zużycia, ceny RCE, ładowanie w taniej strefie, sprzedaż w najdroższych slotach, burza, blokada eksportu), wyłącznik algorytmu ze snapshotem ustawień, Kup/Sprzedaj teraz, zakładka Diagnostyka z logami, kod w modułach.

## v0.2.0
- Panel EMS w pasku bocznym HA.

## v0.1.0
- Integracja z 84 odczytami falownika z dataloggera ESPHome i interwałem odczytu.
