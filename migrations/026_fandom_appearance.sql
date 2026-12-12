-- Keep the legacy representation so existing published revisions stay compatible.
ALTER TABLE netlore_fandom.revision
    DROP CONSTRAINT revision_accent_check,
    ADD CONSTRAINT revision_accent_check CHECK (accent IN ('auto', 'violet', 'indigo', 'lavender', 'blue', 'sky', 'cyan', 'teal', 'emerald', 'green', 'lime', 'amber', 'gold', 'orange', 'crimson', 'red', 'rose', 'pink', 'silver', 'slate', 'monochrome') OR (length(accent) = 7 AND accent ~ '^#[0-9A-Fa-f]{6}$')),
    DROP CONSTRAINT revision_banner_check,
    ADD CONSTRAINT revision_banner_check CHECK (banner IN ('auto', 'orbit', 'signal', 'atlas', 'minimal', 'gradient', 'network', 'constellation', 'mountains', 'japanese-waves', 'sakura', 'pixel-landscape', 'manga-panels', 'comic-halftone', 'cyber-grid', 'circuit-board', 'retro-terminal', 'abstract-geometry', 'celestial', 'music-waveform', 'film-strip', 'ink-brush', 'paper-texture', 'monochrome')),
    DROP CONSTRAINT revision_icon_check,
    ADD CONSTRAINT revision_icon_check CHECK (
        icon IN ('auto', 'globe', 'activity', 'grid', 'chat', 'flag', 'anime', 'manga', 'sword', 'gaming', 'film', 'music', 'art', 'technology', 'code', 'science', 'sports', 'literature', 'fantasy', 'space', 'meme', 'nature', 'camera')
        OR (left(icon,5) = 'text:' AND char_length(icon) BETWEEN 6 AND 11
            AND substring(icon FROM 6) = normalize(substring(icon FROM 6), NFC)
            AND substring(icon FROM 6) !~ U&'[\0001-\002F\003A-\0040\005B-\0060\007B-\009F\00AD\034F\061C\2000-\200F\2028-\202F\2060-\206F\FE00-\FE0F\FEFF]')),
    DROP CONSTRAINT revision_pattern_check,
    ADD CONSTRAINT revision_pattern_check CHECK (pattern IN ('auto', 'none', 'dots', 'lines', 'square-grid', 'isometric-grid', 'crosshatch', 'halftone', 'stars', 'waves', 'hexagons', 'checkerboard', 'circuit-traces', 'pixel', 'contours', 'rings'));

