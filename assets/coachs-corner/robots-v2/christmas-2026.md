# Don's Christmas wardrobe

The Christmas wardrobe adapts Don Cherry's patchwork suit in the owner's December 21, 2026 reference photograph. It uses red, evergreen, navy and ivory fabric patches with a snowman, stockings, bells, holly and gold snowflakes. Don wears a scarlet tie with the usual white shirt, pocket square and lapel microphone.

The owner approved the pose set on December 21, 2026. Select `christmas-2026` in the episode brief and retain that choice in the handoff.

## Artwork

The 15 art IDs start with `don-christmas-` and use the normal suffixes. The [generation record](prompts-christmas-2026.json) contains the prompts, references and source hashes. All poses use the same clothing reference.

The committed artwork consists of the full-size 1254 × 1254 and 640 × 640 AVIF exports with their immutable public copies. The transparent PNG masters, WebP authoring exports and reference photograph stay local. Run `npm run coachs:assets` to verify and prepare the optimized artwork. Restore the PNG and WebP authoring files from local storage if an export needs regeneration.

## Script use

Set Don's opening wardrobe with `christmas-rest`. Unnamed gestures inherit the current wardrobe. Prefix explicitly named gestures, including inline cues, delivery spans and `then` poses, with `christmas-`.

```text
[don: christmas-rest, ron: rest]
DON (christmas-point): Now there's a Christmas sweater.
RON: That's your jacket, Don.
DON (christmas-thumbs, then christmas-stare): That's a good jacket, too.
```

The Christmas wardrobe has Don's 12 usual gestures, including the three talking pairs for rest, point and thumbs. See [Don's wardrobes](../../../docs/coachs-corner.md#dons-wardrobes).
