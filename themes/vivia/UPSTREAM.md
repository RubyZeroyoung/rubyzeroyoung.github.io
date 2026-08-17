# Vivia upstream provenance

- Repository: https://github.com/saicaca/hexo-theme-vivia
- Pinned commit: `330da6f5ce586963659e1b9b3e3531e54f4a7d7a`
- Upstream version: `0.5.0`
- License: MIT (`LICENSE`)

The upstream Hexo theme is no longer actively maintained, so its source is vendored here to keep builds reproducible and allow audited compatibility fixes.

Local changes:

- Replaced `hexo-symbols-count-time` with a local dependency-free word counter because its dependency tree contains known moderate vulnerabilities.
- Added a Vivia-native statistics page for the existing `/stats/` route.
- Site-level images and theme color are configured from `_config.vivia.yml` through the local admin console.
