# Rufreegis

Свободная карта для сайтов, которую можно развернуть у себя: векторные тайлы (схема OpenMapTiles), названия улиц, номера домов, роутинг и поиск по адресу. Встраивается одним `<script>` и одним `<div>`.

> Статус: ранняя версия. Готово: тайлы, слой подъездов, стиль, JS SDK, роутинг с остановками и оптимизацией порядка (Valhalla), поиск по адресу (Photon), прокси API, CI. English: [README.md](README.md).

Быстрый старт и пример встраивания: см. английскую версию, команды те же.

## Для AI-агентов

Установить навык одной командой:

```bash
npx skills add horn1kube/russia-gis-maps          # любой агент, который поддерживает skills CLI
claude plugin marketplace add horn1kube/russia-gis-maps && claude plugin install rufreegis@rufreegis   # Claude Code
```

Агенты могут пользоваться API, не читая код: [llms.txt](llms.txt), навык в [skills/rufreegis](skills/rufreegis/SKILL.md) (скопируйте папку в `.claude/skills/` или в каталог навыков вашего агента), [справочник API](skills/rufreegis/reference.md) и [OpenAPI](docs/openapi.yaml). Для работы над самим репозиторием: [AGENTS.md](AGENTS.md).

## Документация

- [Геокодирование и поиск](docs/geocoding.ru.md)
- [Как добавить регион](docs/regions.ru.md)
- [Самостоятельное развёртывание](docs/self-hosting.ru.md)
- [Пробки и перекрытия (`PUT /traffic`)](docs/traffic.ru.md)
- [API (OpenAPI)](docs/openapi.yaml)

Лицензия кода Apache-2.0. Данные © участники OpenStreetMap (ODbL), схема © OpenMapTiles. Атрибуция вшита в виджет и должна оставаться видимой.
