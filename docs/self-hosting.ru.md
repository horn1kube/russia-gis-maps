# Самостоятельное развёртывание

## Части

| Часть | Что | Порт |
|-------|-----|------|
| Статика | `region.pmtiles`, `entrances.pmtiles` (и SDK, шрифты, спрайт) | любой веб-сервер |
| `valhalla` | движок маршрутов | 8002 |
| `photon` | поиск по адресу | 2322 |
| `proxy` | API, с которым работает SDK (`server/proxy`) | `PROXY_PORT`, по умолчанию 8090 |

Для простой карты нужна только статика. Маршруты и поиск необязательны.

## Статика

PMTiles читаются HTTP-запросами с диапазоном (`Range`), поэтому сервер должен их поддерживать и, для другого домена, отдавать CORS. Пример для nginx:

```nginx
location /tiles/ {
    root /srv/rufreegis;
    add_header Access-Control-Allow-Origin "*";
    add_header Access-Control-Allow-Headers "Range";
    add_header Access-Control-Expose-Headers "Content-Range, Content-Length, ETag";
    add_header Cache-Control "public, max-age=86400";
}
```

Подойдёт и любое объектное хранилище или CDN с поддержкой диапазонов.

## Запуск API

```bash
cp .env.example .env                 # затем отредактируйте
mkdir -p data/valhalla && cp region.osm.pbf data/valhalla/
scripts/photon-setup.sh russia       # пропустите, если поиск не нужен
docker compose up -d
```

Граф строится при первом старте, следите за `docker compose logs -f valhalla`. API готов, когда отвечает `http://localhost:8090/health`. Для пробок и перекрытий (`PUT /traffic`) после этого один раз выполните `scripts/enable-traffic.sh`, см. [traffic.ru.md](traffic.ru.md).

## Настройки (`.env`)

| Переменная | Смысл |
|------------|-------|
| `CORS_ORIGINS` | сайты, которым разрешено вызывать API, через запятую. В продакшене укажите свои домены. `*` разрешает всем |
| `RATE_LIMIT_PER_MINUTE` | запросов в минуту с одного IP, `0` отключает лимит |
| `GEOCODE_BBOX` | область поиска, см. [geocoding.ru.md](geocoding.ru.md) |
| `PROXY_PORT` | порт API на хосте |
| `TRAFFIC_TOKEN` | Bearer-токен для `PUT` и `DELETE /traffic`; пусто, проверки нет. Задайте, если API публичный |
| `PHOTON_HEAP`, `VALHALLA_THREADS` | память и потоки |

За обратным прокси или балансировщиком лимит видит адрес прокси, а не клиента, в этом случае ограничивайте запросы на границе.

## Встраивание

```html
<div id="map" style="height:400px"></div>
<script src="https://cdn.jsdelivr.net/npm/@rufreegis/map@0.1/dist/rufreegis.iife.js"></script>
<script>
  new Rufreegis.RufreegisMap({ container: 'map', tiles: 'https://example.com/tiles/region.pmtiles',
                               center: [30.32, 59.88], zoom: 15 });
</script>
```

Шрифты и спрайт значков грузятся из папки `assets/` рядом со скриптом (на jsDelivr она идёт в составе пакета). Если хостите файлы сами, держите `dist/` и `assets/` рядом или передайте `glyphs` и `sprite` явно. Через сборщик: `npm i @rufreegis/map` и `import { RufreegisMap } from '@rufreegis/map'`.

## Атрибуция

На карте показано «© OpenStreetMap contributors · OpenMapTiles». Этого требуют лицензии (ODbL, CC-BY 4.0), не скрывайте её.

## Обновление данных

| Данные | Как |
|--------|-----|
| Тайлы, подъезды | пересобрать `tiles/build.sh` на свежей выгрузке, заменить файлы |
| Граф маршрутов | заменить pbf, удалить старый граф вместе с `traffic.tar` и `traffic.tar.state.json` (см. [regions.ru.md](regions.ru.md)), перезапустить `valhalla`, выполнить `scripts/enable-traffic.sh` |
| Поисковый индекс | удалить `data/photon/photon_data`, снова запустить `scripts/photon-setup.sh` |
