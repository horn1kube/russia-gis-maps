# Как добавить или сменить регион

Для региона нужны четыре вещи: тайлы карты, слой подъездов, граф маршрутов и поисковый индекс. Первые три собираются из одной выгрузки OpenStreetMap (`.osm.pbf`), поисковый индекс скачивается.

Эталонная настройка в репозитории: Санкт-Петербург и Ленинградская область.

> Собирайте тайлы на ту же территорию, что граф маршрутов и поисковый индекс. Поиск и маршруты работают везде, куда доходят их данные, а карта рисуется только там, где есть тайлы: если границы тайлов меньше, адреса и маршруты окажутся на пустом фоне. Для эталонной настройки: `tiles/build.sh data/osm/region.osm.pbf 28.0,58.5,33.2,61.4` (около 190 МБ).

## 1. Выгрузка

Скачайте `.osm.pbf` для своей территории с [Geofabrik](https://download.geofabrik.de/) или из другого источника. Если файл больше нужного, обрежьте его:

```bash
scripts/extract-region.sh data/osm/big.osm.pbf 28.0,58.5,33.2,61.4 data/osm/region.osm.pbf
```

Аргументы: входной файл, прямоугольник `minLon,minLat,maxLon,maxLat`, выходной файл. Скрипт запускает osmium-tool в контейнере Docker.

## 2. Тайлы и подъезды

```bash
tiles/build.sh data/osm/region.osm.pbf 30.20,59.74,30.46,59.93 demo/public/tiles
```

Получатся `region.pmtiles` (схема OpenMapTiles) и `entrances.pmtiles`. Прямоугольник ограничивает область тайлов: берите наименьший, в который попадают места, куда будут смотреть люди. При первом запуске Planetiler докачивает вспомогательные данные (около 1 ГБ).

Раздавайте оба файла как статику (см. [self-hosting.ru.md](self-hosting.ru.md)) и укажите их в SDK:

```js
new RufreegisMap({ container: 'map', tiles: '/tiles/region.pmtiles', entrances: '/tiles/entrances.pmtiles', center: [lon, lat], zoom: 12 });
```

## 3. Граф маршрутов

Valhalla строит граф из всех `.pbf` в `data/valhalla`:

```bash
cp data/osm/region.osm.pbf data/valhalla/
docker compose up -d valhalla
```

Первый старт строит граф (минуты для региона в несколько сотен МБ). В compose задано `use_tiles_ignore_pbf=True`, поэтому **готовый граф сохраняется, даже если вы поменяли pbf**. Чтобы пересобрать граф после добавления или замены региона:

```bash
docker compose stop valhalla
rm -rf data/valhalla/valhalla_tiles data/valhalla/valhalla_tiles.tar data/valhalla/file_hashes.txt
rm -f data/valhalla/traffic.tar data/valhalla/traffic.tar.state.json   # идентификаторы рёбер меняются вместе с графом
docker compose up -d valhalla
scripts/enable-traffic.sh   # после сборки графа, если используете PUT /traffic
```

Несколько `.pbf` в папке дают один граф, покрывающий все. Точки вне графа получают `404 no_route`.

## 4. Поиск

```bash
rm -rf data/photon/photon_data                        # только при смене страны
PHOTON_CONTINENT=europe scripts/photon-setup.sh germany
```

Photon индексирует страну целиком, обрезать его нельзя. Ограничьте результаты своим регионом через `GEOCODE_BBOX` в `.env` (см. `.env.example`) и перезапустите:

```bash
docker compose up -d photon proxy
```

Доступные страны и континенты: <https://download1.graphhopper.com/public/>.

## Чек-лист

- [ ] `region.pmtiles` и `entrances.pmtiles` раздаются, `center` в SDK внутри региона
- [ ] `data/valhalla/*.osm.pbf` покрывает ту же территорию, граф пересобран
- [ ] `GEOCODE_BBOX` соответствует этой территории
- [ ] тестовый маршрут между двумя адресами строится

## Примерные требования к ресурсам

Это оценки, а не замеры, кроме эталонного региона.

| Размер региона | Сборка тайлов | Граф маршрутов | Поисковый индекс |
|----------------|---------------|----------------|------------------|
| Ленобласть (эталон, pbf 175 МБ) | секунды–минуты | 248 МБ, несколько минут | 4,9 ГБ на всю Россию |
| Страна | 1–2 ч, 12–16 ГБ RAM | десятки ГБ диска, часы, 30+ ГБ RAM | один дамп на страну |

Раздача тайлов почти ничего не стоит (статика). Дороже всего маршруты: стройте граф по регионам, а не один на большую страну.
