-- 0008_morphology_schema: документация схемы морфологии (шаг 38).
-- Колонки pos и morphology существуют с 0001_init — здесь фиксируем контракт.

comment on column words.pos is
  'Часть речи: noun | verb | adjective | adverb | pronoun | numeral | preposition | conjunction | particle | phrase';

comment on column words.morphology is
  'Парадигма словоформ (см. docs/database.md). '
  'Существительные/прилагательные: <число>_<падеж>, число: vns (ед.) | dgs (мн.); '
  'падеж: kas (vardininkas) | ko (kilmininkas) | kam (naudininkas) | ka (galininkas) | '
  'kuo (inagininkas) | kur (vietininkas) | sauksm (sauksmininkas). '
  'Пример: {"vns_kas": "namas", "dgs_ko": "namu", ...}. '
  'Глаголы: <время>_<лицо>, время: es (esamasis) | but (butasis) | bus (busimasis); '
  'лицо: 1sg 2sg 3sg 1pl 2pl 3pl. Пример: {"es_1sg": "einu", "but_3pl": "ejo", ...}.';
