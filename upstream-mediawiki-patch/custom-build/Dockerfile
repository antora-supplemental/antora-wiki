# Custom-built MediaWiki with native sticky table headers (T42763)
FROM mediawiki:1.43

LABEL org.opencontainers.image.title="MediaWiki (Sticky Table Headers Patched)"
LABEL org.opencontainers.image.description="Applies native .mw-sticky-header / .sticky-header support and Vector 2022 --mw-sticky-header-offset"

COPY 0001-skinning-add-native-sticky-table-headers.patch /tmp/
COPY 0002-vector-2022-expose-sticky-header-offset.patch /tmp/

RUN apt-get update && apt-get install -y --no-install-recommends patch \
  && cd /var/www/html && patch -p1 --dry-run < /tmp/0001-skinning-add-native-sticky-table-headers.patch \
  && patch -p1 < /tmp/0001-skinning-add-native-sticky-table-headers.patch \
  && cd /var/www/html/skins/Vector && patch -p1 --dry-run < /tmp/0002-vector-2022-expose-sticky-header-offset.patch \
  && patch -p1 < /tmp/0002-vector-2022-expose-sticky-header-offset.patch \
  && rm -f /tmp/*.patch \
  && apt-get purge -y patch && rm -rf /var/lib/apt/lists/*
