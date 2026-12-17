# Audit 001 Follow-up

## Status

1. **Fixed.** Added a `<main>` landmark to the public landing content, with the
   existing header and footer outside it.
2. **Deferred.** The supplied PageSpeed report does not include a bundle
   treemap identifying the 48 KiB unused JavaScript or the 14 KiB legacy
   JavaScript. A direct PageSpeed API request was rate-limited, so no additional
   bundle evidence was available.
3. **Deferred.** The report identifies one long task but provides no trace or
   task attribution. TBT was 80 ms, so no speculative code split was made.
4. **Fixed.** Removed unused symbols and stale component props while retaining
   the program response's explicit exclusion of nested relations. CI lint now
   fails on any warning.
5. **Fixed for lint and image layout.** Replaced the flagged `<img>` elements
   with `next/image`. Signed URLs and local Blob previews use `unoptimized` to
   preserve direct loading without remote host configuration. This does not
   claim image-byte reduction.
6. **Fixed.** Hook effects now depend on stable program and survey IDs rather
   than object references.

## Verification

- `npm run lint -- --max-warnings=0`: passed with zero warnings.
- `npx tsc --noEmit`: passed.
- `npm test`: 47 files and 534 tests passed.
- `npm run build` with CI placeholder environment: passed.
- PageSpeed was not remeasured; the API request returned HTTP 429.
