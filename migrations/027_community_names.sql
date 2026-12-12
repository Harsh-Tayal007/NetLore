-- Slugs keep their ASCII contract. Search aliases share the existing reserved namespace.
ALTER TABLE netlore_fandom.community ADD CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
ALTER TABLE netlore_fandom.category ADD CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
ALTER TABLE netlore_fandom.tag ADD CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

ALTER DOMAIN netlore_fandom.slug DROP CONSTRAINT slug_check;
ALTER DOMAIN netlore_fandom.slug ADD CHECK (
    length(VALUE) BETWEEN 1 AND 80
    AND VALUE = normalize(btrim(VALUE), NFC)
    AND VALUE !~ '[[:cntrl:]<>/\\]'
    AND VALUE !~ U&'[\200B-\200F\202A-\202E\2060-\206F\FEFF]'
);

CREATE UNIQUE INDEX fandom_normalized_name_key ON netlore_fandom.name_key (lower(regexp_replace(key, ' +', ' ', 'g')));
CREATE UNIQUE INDEX fandom_normalized_category_name ON netlore_fandom.category (lower(normalize(regexp_replace(name, ' +', ' ', 'g'), NFC)));
CREATE UNIQUE INDEX fandom_normalized_tag_name ON netlore_fandom.tag (lower(normalize(regexp_replace(name, ' +', ' ', 'g'), NFC)));

